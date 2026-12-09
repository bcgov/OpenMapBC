class PASportAddPoint {
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "PASportAddPoint";
		this.version = 1.0;
		this.author = "Peter Spry";
		this.pcfg = getPluginConfig(this.name);
		this.zonePosition = (this.pcfg.zonePosition) ? this.pcfg.zonePosition : "top-right";
		this.templateFile = "application/plugins/PASportAddPoint/content-template.html";
		this.template = "";
		this.launchImport = false;
		this.devTech = false;
		this.existingPoints = {};
			
		// Determine how the map was called 
		try {
			this.devTech = isDevTech();
			if (getSite()=='applicant')  {
				hightlightAndZoomApplicant();
			} else if ( this.devTech ) {	// Opened as pasportDT
				if (openedWithLocObjId()) {
					// highlight the point of interest
					highlightAndZoom("CQL_FILTER=LOCATION_POSSE_OBJECTID%3D"+getLocObjId());
				} else if (openedWithAppObjId()) {
					// highlight all points for this application
					highlightAndZoom("CQL_FILTER=APPLICATION_POSSE_OBJECTID%3D"+getAppObjId());
				} else if (opendWithMultipleAppObjIds()) {
					// highlight all points for this application
					highlightAndZoom("CQL_FILTER=APPLICATION_POSSE_OBJECTID IN ("+getMultipleAppObjIds()+")");
				}
			}
		} catch (err) {
			logger("ERROR","PASportAddPoint: Error getting calling parameters "+err);
		}		
	
		
		// Define style for added points
		this.AddedPointStyle = new ol.style.Style({
				image: new ol.style.Circle({
					radius: 8,
					stroke: new ol.style.Stroke({
						color: "rgba(0, 255, 0, 1)",
						width: 3
					}),
					fill: new ol.style.Fill({
						color: "rgba(0, 255, 0, 0.5)"
					})
				})
			})
		
		// Define and add the new points layer
		var source = new ol.source.Vector({});
		this.AddedPointsLayer = new ol.layer.Vector({
			source: source,
			style: this.AddedPointStyle
		});
		this.AddedPointsLayer.setZIndex(nextAvailableOverlayLayerZIndex());
		app.map.addLayer(this.AddedPointsLayer);
		// Define style for point being added
		this.PointStyle = new ol.style.Style({
				image: new ol.style.Circle({
					radius: 8,
					stroke: new ol.style.Stroke({
						color: "rgba(35, 119, 16, 1)",
						width: 3
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 1)"
					})
				})
			})
		
		// Define and add the new points layer
		var source = new ol.source.Vector({});
		this.PointsLayer = new ol.layer.Vector({
			source: source,
			style: this.PointStyle
		});
		this.PointsLayer.setZIndex(nextAvailableOverlayLayerZIndex());
		app.map.addLayer(this.PointsLayer);
		
		/* Make points draggable--disabled to minimize clutter in ConfirmPoint function
		var modify = new ol.interaction.Modify({
			source: source,
			deleteCondition: function () { return false },
			insertVertexCondition: function () { return false },
		});
		modify.on("modifyend",function(evt) { 
			app.plugins.PASportAddPoint.confirmPoint(app.plugins.PASportAddPoint.PointsLayer.getSource().getFeatures()[0].getGeometry().getCoordinates());
		});	
		app.map.addInteraction(modify);		
		*/
		
		// Add popup to map as confirmation of point added
		var popup = $("#popup");
		$("#map").append(popup);	

		// be able to show existing points
		this.existingPoints = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: getHighlightStyle
		});
		app.map.addLayer(this.existingPoints);

		this.addPlugin();

	}


	/*
	* Function: openImageWindow()
	* Displays an image in a modal box
	* @param (string) winTitle: text to display above the image 
	* @param (string)imageURL: location of image
	* @returns () none
	*/

	openImageWindow(winTitle, imageURL) {
		bootbox.dialog({
			title: winTitle,
			size: 'extra-large',
			message: "<img src='"+imageURL+"'>"
			});
		
	}	

	/**
	 * Function: confirmPoint2
	 * @param () none
	 * @returns () nothing
	 * Function to prompt to send point and pid/legal or dismiss 
	 */
	confirmPoint2(pt,propertyFeatures) {
		const windowId = "PASportAddPointConfirm";
		var pid = null;
		var legal = null;
		var foundProperties = 0;
		if (propertyFeatures) {
			foundProperties = propertyFeatures.length;
		}
		let coords = pt.getGeometry().getCoordinates();
		let displayXY = ol.proj.transform(coords, app.map.getView().getProjection(), "EPSG:4326");
		let thisPoint = app.plugins.PASportAddPoint.PointsLayer.getSource().getFeatures()[0];
		let friendlyPoint = displayXY[1].toFixed(5) + "&deg;, " + displayXY[0].toFixed(5) + "&deg;"

		function openCallback() { 
			// populate controls
			// only Dev Techs import features
			if (app.plugins.PASportAddPoint.devTech) {
				$("#dag-add-pt-forDevTech").show();
			} else {
				$("#dag-add-pt-forDevTech").hide();
			}
			if (foundProperties > 1) { // populate PID Legal list if there are some
				propertyFeatures.forEach(function(feat) {
					document.querySelector("#dag-addPointSelect").append(new Option(feat.properties.PID + " | " + feat.properties.LEGAL_DESCRIPTION));
					
				});
				$("#dag-pidLegalSingle").hide();
				$("#dag-pidLegal").show();
			} else if (foundProperties == 1){ // show the single property pid and legal
				pid = propertyFeatures[0].properties.PID;
				legal = propertyFeatures[0].properties.LEGAL_DESCRIPTION;
				$("#dag-pidLegal").hide();
				$("#dag-pidLegalSingle")
					.html(`PID: ${pid} <br>${legal}`)
					.show();
			} else { // no property info to show
				$("#dag-pidLegalSingle").hide();
				$("#dag-pidLegal").hide();
			}
			// set checkbox to last value
			$("#dag-add-pt-launchImport")
				.prop('checked', app.plugins.PASportAddPoint.launchImport)
				.change(function() {
					app.plugins.PASportAddPoint.launchImport = this.checked;
				})
			// enable buttons
			$("#dag-addPointYes").on("click",function(){
				// set pid and legal if there was a choice
				if (foundProperties > 1) {
					var pidLegal = document.querySelector("#dag-addPointSelect").value.split(" | ");
					pid = pidLegal[0];
					legal = pidLegal[1];
				}
				theySaidYes();
				app.plugins.MultiFloatingWindow.close(windowId);
			});
			$("#dag-addPointNo").on("click",function(){
				app.plugins.MultiFloatingWindow.close(windowId);
				closingDialog();
			});
			app.plugins.MultiFloatingWindow.resetHeight(windowId); // adjust for current content
		}
		function theySaidYes() {
			// Post this point and pid/legal if there is one
			var albersXY = ol.proj.transform(coords, app.map.getView().getProjection(), "EPSG:3005");
			var lonA = albersXY[0].toFixed();
			var latA = albersXY[1].toFixed();
			try {
				var message = ["DAPNewLocation",lonA,latA,pid,legal];
				window.parent.postMessage(message, "*");
				$("#popup-content").html(`Sending ${friendlyPoint} PID: ${pid} Legal: ${legal}... `);
				$("#popup").css({left: 0, position:'absolute'}); // adjust popup to be visible
				$("#map #popup").show().delay(3000).fadeOut();				

				setTimeout(() => {
				// delayed so the Sending... message is shown
					if ( app.plugins.PASportAddPoint.launchImport )  {
						app.plugins.PASportAddPoint.launchImport = true;
						let clickPt = ol.proj.transform(coords, app.map.getView().getProjection(), "EPSG:4326");
						if (app.plugins.PASportAddPoint.launchImport) {
							$(".dag-search-point .dag-location-input").attr("longitude",clickPt[0]);
							$(".dag-search-point .dag-location-input").attr("latitude",clickPt[1]);
							// open the Import Features tab with the default radius
							app.plugins.PASport.registerSearchRadius();
							$(".nav-link").removeClass("active");
							$(".tab-pane").removeClass("active");
							$(".tab-pane").removeClass("show");
							$("#ImportFeatures-tab-nav").addClass("active");
							$("#ImportFeatures-tab-content").addClass("active");
							$("#ImportFeatures-tab-content").addClass("show");
							$(".dag-location-input").prop("value",friendlyPoint.replaceAll("&deg;",""));
						}						
					}
				}, 3000);
			} catch (err) {
				logger("ERROR","PASportAddPoint: Error communicating with Posse");
			}		
			// show the added point
			app.plugins.PASportAddPoint.AddedPointsLayer.getSource().addFeature(app.plugins.PASportAddPoint.PointsLayer.getSource().getFeatures()[0]);
			closingDialog();
		}
		
		function closingDialog() {
		// Reset the map's single click function to default "move" point to added layer
			resetDefaultMapSingleClickFunction();
			app.plugins.PASportAddPoint.PointsLayer.getSource().removeFeature(thisPoint);			
		}
			
		function callback(success, content) {
			// Add content to the html body.
			$("body").append($(content));
			var windowTitle = "Confirm point: "+friendlyPoint;
			var windowContent = content;
			var initialWidth=400;
			var initialHeight=400;
			var location='left';
			var closeCallback=null;
			app.plugins.MultiFloatingWindow.open(windowId, windowTitle, windowContent, initialWidth, initialHeight, location, openCallback, closeCallback);

		}
		
		loadTemplate(this.templateFile, callback);
	
	}

	/**
	* Function getPropertyInfo
	* @ param (point)
	* @ returns object or null if unsuccessful
	* Function to query PMBC for feature to extract PID and LEGAL_DESCRIPTION. 
	**/
	getPropertyInfo(pt) {
		
		// Transform the search polygon (circle) into the current layer's native projection and then convert into WKT
		var searchInLayerNativeProj = transformFeature(pt, app.map.getView().getProjection().getCode(),"EPSG:3005"); 
		var wktFormat = new ol.format.WKT();
		var searchWKT = wktFormat.writeGeometry(searchInLayerNativeProj.getGeometry());
		var cqlFilter = "INTERSECTS(SHAPE, "+searchWKT+")";
		var feat;	
		// Build the request options
		var options = {
			service: "WFS",
			version: "2.0.0",
			request: "GetFeature", 
			typeNames: "WHSE_CADASTRE.PMBC_PARCEL_FABRIC_POLY_FA_SVW",
			outputFormat: "application/json",
			count: 1000,
			srsName: app.map.getView().getProjection().getCode(),
			cql_filter: cqlFilter
		}
	
		// Issue the request
		$.ajax({
			type: "GET",
			url: returnEnvironmentUrl("bcgw-internal-prd"),
			dataType: "json",
			data: options,
			async: false,
			xhrFields: {
				withCredentials: true
			}
		})		
		// Handle the response
		.done(function(response) {
			var feat = response.features[0];
			app.plugins.PASportAddPoint.confirmPoint2(pt,response.features);
		})
		
		// Handle a failure
		.fail(function(jqxhr, settings, exception) {
			logger("ERROR", app.plugins.PASportAddPoint.name + ": Error querying features");
			app.plugins.PASportAddPoint.confirmPoint2(pt,null);
		});
	}
	
    /**
	 * Function: mapClickFunction
	 * @param () none
	 * @returns () nothing
	 * Function that registers the map click and opens google maps street view
	 */
	mapClickFunction(e){
		// mark the map with a point
		var pointGeometry = new ol.geom.Point(e.coordinate);
		var pointFeature = new ol.Feature({geometry: pointGeometry});
		app.plugins.PASportAddPoint.PointsLayer.getSource().addFeature(pointFeature);
		
		// Grab PID and Legal Description of any property under this point
		// ConfirmPoint called from this function
		var propertyFeat = app.plugins.PASportAddPoint.getPropertyInfo(pointFeature);	
		
	}

	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {	
		// Bail if map not allowed to update or opened incorrectly
		if (!allowUpdate()) {
			logger("INFO", this.name + ": no updates allowed");
			return;
		} else {
				// Load in the button icon
				var iconSrc = '<img src="./application/plugins/PASportAddPoint/img/map-marker-8x.png" width="20" height="20">';
				
				// Create the addPoint button
				var button = document.createElement('button');
				button.id = "dag-addPoint-btn";
				button.innerHTML = iconSrc; // locate point icon
		
				// Create the addPoint location div
				var element = document.createElement('div');
				element.title = "Add a Point";
				element.id = "dag-location-btn";
				element.className = 'addPoint-location-btn ol-control';
				element.appendChild(button);
				
				// Create a new open layers control for the addPoint location button
				var addPoint = new ol.control.Control({
					element: element    
				});
				
				// Add the new control to the map and set location of map control element
				addMapControl(element, this.zonePosition);
			
				// Add the click event to the addPoint location button
				$("#dag-location-btn").click(function() {
					clearHighlightedFeatures(); 
					// Redirect the map's single click function to this mapClickFunction\
					redirectMapSingleClickFunction("crosshair", app.plugins.PASportAddPoint.mapClickFunction);
				});
		
				// Log success
				logger("INFO", this.name + ": Plugin successfully loaded");

		}

	}
}