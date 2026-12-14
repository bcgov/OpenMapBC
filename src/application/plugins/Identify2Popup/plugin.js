class Identify2Popup {

	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "Identify2Popup";
		this.displayName = "Identify (Popup)";
		this.wizardOption = "true";
		this.version = 1.0;
		this.author = "Volker Schunicht";
		this.pcfg = getPluginConfig(this.name);
		this.featureTemplateFile = "application/plugins/Identify2Popup/feature-template.html";
		this.featureTemplate = "";
		this.featureStore = [];
		this.popupContent = $("<div></div>");
		this.addPlugin();
		this.identifyInProgress = false;
		this.clickEventCoordinate;
	}
	
	/**
	 * Function: resultsAggregator
	 * @param (object) layer
	 * @param (object) features
	 * @returns () nothing
	 * Function that aggregates the results from each layer searched
	 */
	resultsAggregator(layer, features) {
			
		// Iterate through features
		$.each(features, function(index, feature) {
			// bail if feature has no geometry
			if (feature.geometry === null) return;
			
			// Get the geometry field name
			var geometryFieldName = (feature.hasOwnProperty("geometry_name")) ? feature.geometry_name : "";
			
			// Create and add the feature to the feature store
			var olFeature = convertToOpenLayersFeature("GeoJSON", feature);
			olFeature.setId(feature.id); // Set the OpenLayers feature ID to match the GeoJSON feature ID
			app.plugins.Identify2Popup.featureStore.push(olFeature);
			var featureStoreId = app.plugins.Identify2Popup.featureStore.length - 1;
			
			// Build the feature title and append the keyField value if configured and it exists
			var featureTitle = layer.get("title");
			if (layer.get("fields")) {
				$.each(layer.get("fields"), function(index, configField) {
					if (configField.name) {
						$.each(feature.properties, function(fieldName, fieldValue) {
							if (configField.name == fieldName) {
								if (configField.title) {
									featureTitle += " - <i>"+fieldValue+"</i>";
								} 
							}
						});
					}
				});
			} else {
				featureTitle += " [" + (index + 1) + "]";
			}

			// Make a clone of the feature template
			var clone = app.plugins.Identify2Popup.featureTemplate.clone(true);
			
			// Link (attribute) the feature ID to the table
			clone.attr("featureStoreId", featureStoreId);
			
			// Insert feature title into the clone
			clone.find(".i2p-feature-title").append(featureTitle);
			
			// Hide feature table (clone) if its not the first one
			if (featureStoreId > 0 ) clone.hide();
			
			// Enable the navigate to button if the plugin exists
			if (app.plugins.DynamicRouter) clone.find(".Identify2PopupNavigateTo").show();
			if (app.plugins.SelectTool) clone.find(".Identify2PopupAddFeatureToSelect").show();
			if (app.plugins.ImageTimelapse) clone.find(".Identify2PopupAddFeatureToTimelapse").show();


			if(app.plugins.ImageTimelapse){
				// If the feature has an image_url, inject a play overlay over the rendered image
				$.each(feature.properties, function(fieldName, fieldValue) {
					if (fieldName.toLowerCase() == "image_url" && fieldValue) {
						// Hide the header button — the overlay replaces it
						clone.find(".Identify2PopupAddFeatureToTimelapse").hide();
						// After the clone is appended, wrap the img and inject overlay
						setTimeout(function() {
							var $td = clone.find("td").filter(function() {
								return $(this).find("img[src]").length > 0;
							}).first();
							if ($td.length && !$td.find(".i2p-play-overlay").length) {
								$td.css("position", "relative");
								$td.find("img").css({ width: "100%", display: "block" });
								$td.append(`
									<div class="i2p-play-overlay" style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); cursor:pointer; background:rgba(0,0,0,0.45); border-radius:50%; width:56px; height:56px; display:flex; align-items:center; justify-content:center;">
										<span class="oi oi-media-play" style="color:#fff; font-size:1.6rem; margin-left:4px;"></span>
									</div>
								`);
							}
						}, 0);
					}
				});
			}

			
			//If edit layer plugin is active and current layer is editable, show edit button
			if (app.plugins.LayerEditor){
				const editableLayer = layer.get("title") === app.plugins.LayerEditor.editableLayer?.get("title");
				if (editableLayer) clone.find(".Identify2PopupEditFeature").show();
			}
			
			// If the layer fields ARE NOT configured, add them in raw
			if (!layer.get("fields")) {
				$.each(feature.properties, function(fieldName, fieldValue) {
					if (!["BBOX", geometryFieldName.toUpperCase()].includes(fieldName.toUpperCase())) { 
						clone.find("tbody").first().append("<tr><td class='i2p-feature-field-name'>"+fieldName+":</td><td>"+urlify(fieldValue)+"</td></tr>");
					}
				});
			}
			
			// If the layer fields ARE configured, honour the settings
			if (layer.get("fields")) {
				$.each(layer.get("fields"), function(index, configField) {
					// Build the fieldIndex
					var fieldValueIndex = featureStoreId + "-" + configField.name + "-value";
					
					// Get the field name and field value
					var fieldName = configField.name;
					var fieldValue = feature.properties[configField.name];
									
					// Apply custom field name and field value transforms (if configured)
					if (configField.nameTransform) fieldName = configField.nameTransform(fieldName);
					if (configField.valueTransform) fieldValue = configField.valueTransform(fieldValue, feature);
		
					// If fieldValue is a boolean false, then don't show field record at all
					if (fieldValue === false) return;
					
					// If visible property is a boolean false, then don't show field record at all
					if(configField.visible === false) return;
					
					// Convert null field value to blank (visually better)
					if (fieldValue === null) fieldValue = "";
						
					// Append field value to existing field record (if configured)
					if (configField.appendToField) {
						var appendToFieldIndex = featureStoreId + "-" + configField.appendToField + "-value";
						var target = clone.find("[fieldIndex='"+appendToFieldIndex+"']")
						target.append(fieldValue);
					
					// Add field name and/or value as configured
					} else {
						// If fieldName is a boolean false, then don't show field name
						if (fieldName === false) {
							clone.find("tbody").first().append("<tr><td fieldIndex='"+fieldValueIndex+"' colspan='2'>"+fieldValue+"</td></tr>");
						} else {
							clone.find("tbody").first().append("<tr><td class='i2p-feature-field-name'>"+fieldName+"</td><td fieldIndex='"+fieldValueIndex+"'>"+fieldValue+"</td></tr>");
						}
					}
				
				});
			}
			
			// Append clone to the popup content
			app.plugins.Identify2Popup.popupContent.append(clone);
		});
	}

	/**
	 * Function: registerResultEventHandlers
	 * @param () none
	 * @returns () nothing
	 * Function that registers each result's event handlers
	 */
	registerResultEventHandlers() {
		
		// Register the click event to send the highlighed feature to the select tool
		$(".Identify2PopupAddFeatureToSelect").on("click", function(e) {
			var featureData = app.highlightLayer.getSource().getFeatures()[0];
			if (!featureData || !app.plugins.SelectTool) return;

			var geomType = featureData.getGeometry().getType();
			var featureClone = new ol.Feature({ geometry: featureData.getGeometry().clone() });

			// Clear all draw sources
			app.plugins.SelectTool.drawPoint.getSource().clear();
			app.plugins.SelectTool.drawLine.getSource().clear();
			app.plugins.SelectTool.drawPolygon.getSource().clear();
			app.plugins.SelectTool.routePathLayer.getSource().clear();

			// Add to the appropriate source and set the active tool
			if (geomType === "Point" || geomType === "MultiPoint") {
				app.plugins.SelectTool.drawPoint.getSource().addFeature(featureClone);
				app.plugins.SelectTool.setActiveMapGeometryTool("Point");
			} else if (geomType === "LineString" || geomType === "MultiLineString") {
				app.plugins.SelectTool.drawLine.getSource().addFeature(featureClone);
				app.plugins.SelectTool.setActiveMapGeometryTool("LineString");
			} else if (geomType === "Polygon" || geomType === "MultiPolygon") {
				app.plugins.SelectTool.drawPolygon.getSource().addFeature(featureClone);
				app.plugins.SelectTool.setActiveMapGeometryTool("Polygon");
			}

			if (typeof app.plugins.SelectTool.syncMapToolboxSettings === "function") {
				app.plugins.SelectTool.syncMapToolboxSettings();
			}
			app.plugins.SelectTool.registerSearchRadius();
			$("#st-resultAccordian").empty();
			app.plugins.SelectTool.findFeatures();

			// Activate the Select Tool sidebar tab
			activateSidebarTab(app.plugins.SelectTool.tabNav);
		})

		// Register the click event to send the highlighed webcam to the timelapse plugin
		$(".Identify2PopupAddFeatureToTimelapse").on("click", function (e) {
			var feature = app.highlightLayer.getSource().getFeatures()[0];
			if (!feature) {
				console.log("Identify2Popup: No feature found");
				return;
			}
			// Flatten values_.properties into values_
			if (feature.values_ && feature.values_.properties) {
				feature.values_ = {
					geometry: feature.values_.geometry,
					...feature.values_.properties
				};
			}
			var featureDataList = [feature];
			app.plugins.ImageTimelapse.addImagesFromFeatureList(featureDataList);

			// Show timelapse tab
			activateSidebarTab(app.plugins.ImageTimelapse.tabNav);
		});

		// Play overlay click (delegated — overlay is injected dynamically)
		$(document).on("click", ".i2p-play-overlay", function () {
			var feature = app.highlightLayer.getSource().getFeatures()[0];
			if (!feature) return;
			if (feature.values_ && feature.values_.properties) {
				feature.values_ = {
					geometry: feature.values_.geometry,
					...feature.values_.properties
				};
			}
			app.plugins.ImageTimelapse.addImagesFromFeatureList([feature]);
			activateSidebarTab(app.plugins.ImageTimelapse.tabNav);

			var props = feature.getProperties();
			var camId = props.id;
			var camKey = "wc-" + camId;
			var $item = $("#IT-accordian-" + camKey).closest(".accordion-item");

			if ($item.length) {
				$item[0].scrollIntoView({ behavior: "smooth", block: "nearest" });
				setTimeout(function () {
					app.plugins.ImageTimelapse.playCamera(camId);
				}, 250);
			} else {
				app.plugins.ImageTimelapse.playCamera(camId);
			}
		});

		
		// Register the click event to send the highlighed feature to the layer editor
		$(".Identify2PopupEditFeature").on("click", function(e) {
			$(".le-edit-btn[data-action=modify]").trigger("click");
			const feature = app.plugins.Identify2Popup.featureStore[0];
			zoomToFeature(feature);
			activateSidebarTab(app.plugins.LayerEditor.tabNav);
			app.plugins.LayerEditor.populateFeatureEditorSelector([feature]);

		})

		// Register all of the navigate to click event handlers
		$("#Identify2PopupNavigateTo").on("click", function(e) {
			
			// Remove all pre-existing way points
			$(".dr-way-point").remove();
			
			// Define the start and end elements
			var locationStartInput = $("#dr-start-point .dr-location-input");
			var locationEndInput = $("#dr-end-point .dr-location-input");
			
			// Clear both the start and end elements
			locationStartInput.val("");
			locationStartInput.attr("longitude", null);
			locationStartInput.attr("latitude", null);
			locationEndInput.val("");
			locationEndInput.attr("longitude", null);
			locationEndInput.attr("latitude", null);
			
			// Add device current location into the start location input
			app.plugins.DynamicRouter.registerDeviceLocation(locationStartInput);
			
			// Add current feature location into the end location input
			var featureStoreId = $(this).closest("table").attr("featureStoreId");
			app.plugins.DynamicRouter.registerFeatureLocation(locationEndInput, app.plugins.Identify2Popup.featureStore[featureStoreId]);
			
			// Close the popup
			closePopup();
			
			// Show the router tab
			activateSidebarTab(app.plugins.DynamicRouter.tabNav);

			// Show sidebar immediately if desktop
			if (!isMobile()) showSidebar();
		});

		
		
	}
	
	/**
	 * Function: showResult
	 * @param () none
	 * @returns () nothing
	 * Function that shows the result (in a paginated popup if required)
	 */
	showResult() {
		// Reset identify progress status
		app.plugins.Identify2Popup.identifyInProgress = false;
		
		// Bail if no results
		if (app.plugins.Identify2Popup.featureStore.length == 0) return;
				
		// Add paging div if required	
		if (app.plugins.Identify2Popup.featureStore.length > 1) {
			var pager = $("<div onselectstart='return false'></div>");
			pager.attr("id", "i2p-paging");
			pager.attr("currentFeatureStoreId", 0);
			pager.attr("maxFeatureStoreId", (app.plugins.Identify2Popup.featureStore.length - 1));
			pager.append("<span class='oi oi-chevron-left i2p-page-left' title='Previous' onclick='app.plugins.Identify2Popup.switchPage(-1)'></span>");
			pager.append("<span id='i2p-paging-text'>1 of " + app.plugins.Identify2Popup.featureStore.length + "</span>");
			pager.append("<span class='oi oi-chevron-right i2p-page-right' title='Next' onclick='app.plugins.Identify2Popup.switchPage(1)'></span>");
			app.plugins.Identify2Popup.popupContent.append(pager);
		}
		
		// Get the first feature (this is to base the highlight and popup location on)
		var feature = app.plugins.Identify2Popup.featureStore[0];
		
		// Define popup location on map
		var popupLocation = app.plugins.Identify2Popup.clickEventCoordinate;
		
		// Highlight the current feature
		highlightFeature(feature);
		
		// Adjust popup content dimensions
		app.plugins.Identify2Popup.adjustPopupContent();
			
		// Show the popup
		showPopup(popupLocation, app.plugins.Identify2Popup.popupContent);
		
		// Register button handlers
		app.plugins.Identify2Popup.registerResultEventHandlers();
	}
	
	/**
	 * Function: switchPage
	 * @param (integer) direction
	 * @returns () nothing
	 * Function that switches
	 */
	switchPage(direction) {
		// Determine which record to switch to
		var currentFeatureStoreId = parseInt($("#i2p-paging").attr("currentFeatureStoreId"));
		var maxFeatureStoreId = parseInt($("#i2p-paging").attr("maxFeatureStoreId"));
		var newCurrentFeatureStoreId = currentFeatureStoreId + direction;
		if (newCurrentFeatureStoreId > maxFeatureStoreId) newCurrentFeatureStoreId = 0;
		if (newCurrentFeatureStoreId < 0) newCurrentFeatureStoreId = (app.plugins.Identify2Popup.featureStore.length - 1);
		
		// Update the new current record
		$("#i2p-paging").attr("currentFeatureStoreId", newCurrentFeatureStoreId);
		
		// Update display
		$("#i2p-paging-text").html((newCurrentFeatureStoreId + 1) + " of " + app.plugins.Identify2Popup.featureStore.length);
		
		// Get the feature
		var feature = app.plugins.Identify2Popup.featureStore[newCurrentFeatureStoreId];
		
		// Define popup location on map
		var popupLocation = app.plugins.Identify2Popup.clickEventCoordinate;
		
		// Highlight the current feature
		highlightFeature(feature);
		
		// Reposition popup to feature center
		setTimeout(function(){
			app.popupOverlay.setPosition(undefined);
			app.popupOverlay.setPosition(popupLocation);
			doLayout();
		}, 50);
		
		// Loop through all of the feature tables.  Show the active one, hide the rest.
		$.each($('.i2p-feature-table'), function(index, element) { 
			if ($(element).attr("featureStoreId") == newCurrentFeatureStoreId) {
				$(element).show();
			} else {
				$(element).hide();
			}
		});
	}
	
	/**
	 * Function: clear
	 * @param () none
	 * @returns () nothing
	 * Function that clears any previous results
	 */
	clear() {
		// Reset the popup content
		app.plugins.Identify2Popup.popupContent = $("<div></div>");
		
		// Reset the feature store
		app.plugins.Identify2Popup.featureStore = [];
	}
	
	/**
	 * Function: identify
	 * @param (object) event
	 * @returns () nothing
	 * Function that searches for features under click location
	 */
	identify(event) {
		if (app.map.get("printLocationPicking")) return;

		// Measuring uses map clicks for vertices, not feature identification.
		if (app.plugins.Measure && app.plugins.Measure.isOn) return;

		// Bail if another identify is in progress
		if (app.plugins.Identify2Popup.identifyInProgress) return;
		
		// Store the click event coordinate for later use
		app.plugins.Identify2Popup.clickEventCoordinate = event.coordinate;
		if (event && event.coordinate) {
			var coord4326 = ol.proj.transform(event.coordinate, app.map.getView().getProjection(), "EPSG:4326");
			var wktPoint = "POINT(" + coord4326[0] + " " + coord4326[1] + ")";
			trackAnalyticsEvent("Application", "Map Click", null, null, wktPoint);
		}

		// Close existing popup if exists
		closePopup();
		
		// Clear any previous results
		app.plugins.Identify2Popup.clear();
		
		// Define misc variables
		var layersToSearchCount = 0;
		var layerSearchCompletedCount = 0;
		
		// Define the callback function that runs the aggregator after each layer returns a result
		var callback = function(layer, features){
			layerSearchCompletedCount++;
			if (features.length > 0) app.plugins.Identify2Popup.resultsAggregator(layer, features);
			if (layerSearchCompletedCount >= layersToSearchCount) 
				app.plugins.Identify2Popup.showResult();
		}

		var mapArcGISIdentifyResults = function(response) {
			if (!response || !response.results || !Array.isArray(response.results)) return [];

			var convertGeometry = function(geometry) {
				if (!geometry) return null;
				if (typeof geometry.x === "number" && typeof geometry.y === "number") {
					return {
						type: "Point",
						coordinates: [geometry.x, geometry.y]
					};
				}
				if (Array.isArray(geometry.points)) {
					return {
						type: "MultiPoint",
						coordinates: geometry.points
					};
				}
				if (Array.isArray(geometry.paths)) {
					return {
						type: (geometry.paths.length > 1) ? "MultiLineString" : "LineString",
						coordinates: (geometry.paths.length > 1) ? geometry.paths : geometry.paths[0]
					};
				}
				if (Array.isArray(geometry.rings)) {
					return {
						type: "Polygon",
						coordinates: geometry.rings
					};
				}
				return null;
			};

			return response.results.map(function(result, index) {
				var geoJsonGeometry = convertGeometry(result.geometry);
				return {
					type: "Feature",
					id: (result.attributes && (result.attributes.OBJECTID || result.attributes.OBJECTID_1)) ? (result.attributes.OBJECTID || result.attributes.OBJECTID_1) : index,
					geometry_name: "geometry",
					geometry: geoJsonGeometry,
					properties: result.attributes || {}
				};
			}).filter(function(feature) {
				return feature.geometry !== null;
			});
		};

		var ensureArcGISFeatureInfoUrl = function(layer) {
			if (!layer || !layer.getSource || layer.get("visible") !== true) return;

			var source = layer.getSource();
			if (!(source instanceof ol.source.ImageArcGISRest)) return;
			if (typeof source.getFeatureInfoUrl == "function") return;

			source.getFeatureInfoUrl = function(coordinate, resolution, projection) {
				var mapSize = app.map.getSize();
				var mapExtent = app.map.getView().calculateExtent(mapSize);
				var sr = parseInt(String(projection).split(":")[1], 10) || 3857;
				var params = (typeof source.getParams == "function") ? source.getParams() : {};
				var layerIds = String(params.layers || "show:0").replace(/^show:/i, "");
				var mapServerUrl = (typeof source.getUrl == "function") ? source.getUrl() : source.url_;

				var identifyParams = {
					f: "pjson",
					geometryType: "esriGeometryPoint",
					geometry: coordinate[0] + "," + coordinate[1],
					sr: sr,
					layers: "all:" + layerIds,
					tolerance: 6,
					mapExtent: mapExtent.join(","),
					imageDisplay: mapSize[0] + "," + mapSize[1] + ",96",
					returnGeometry: true
				};

				return mapServerUrl + "/identify?" + $.param(identifyParams);
			};
		};
		
		// Determine how many layers there are to search
		$.each(app.map.getLayers().getArray(), function(index, layer) {
			// Determine if layer has a "prevent identify" configured
			var preventIdentify = layer.get("preventIdentify") ? layer.get("preventIdentify") : false;
			ensureArcGISFeatureInfoUrl(layer);
			
			// Special case for identifying vector tile baselayer
			if (layer.get("allowVectorFeaturesToBeIdentified") === true) {
				layersToSearchCount++;
			}			
			
			// Vector layers
			if (layer.get("visible") === true && preventIdentify === false && layer.get("title") && layer instanceof ol.layer.Vector ) {
				layersToSearchCount++;
			}
			
			// WMS layers
			if (layer.get("visible") === true && preventIdentify === false && typeof layer.getSource().getFeatureInfoUrl == "function") {
				layersToSearchCount++;
			}
		});
		
		// If there are no layers to search, run the result compiler to show no results
		if (layersToSearchCount == 0) {
			callback({}, []);
			return;
		}
		
		// Toggle that identify is in progress
		app.plugins.Identify2Popup.identifyInProgress = true;

		// Loop through all of the map layers
		$.each(app.map.getLayers().getArray(), function(index, layer) {
			
			// Determine if layer has a "prevent identify" configured.  If so, skip layer.
			var preventIdentify = layer.get("preventIdentify") ? layer.get("preventIdentify") : false;
			if (preventIdentify) return;
			ensureArcGISFeatureInfoUrl(layer);
			
			// Special case for identifying vector tile baselayer
			if (layer.get("allowVectorFeaturesToBeIdentified") === true) {
				// Get all vector tile features close to click
				var pixel = app.map.getEventPixel(event.originalEvent);
				var foundFeatures = app.map.getFeaturesAtPixel(pixel,{
					hitTolerance: 10, 
					layerFilter: function(l) { 
						return (ol.util.getUid(l) == ol.util.getUid(layer));
					}
				});

				// Convert vector tile features into openlayers features
				var cf = [];
				$.each(foundFeatures, function(index, feature) {
					var f = {};
					f.type = "Feature";
					f.id = (feature.getId()) ? feature.getId() : index;
					f.geometry_name = "geometry";
					f.geometry = {};
					f.geometry.type = feature.type_;
					var x = null;
					var y = null;
					var pairComplete = false;
					var coordinates = [];
					$.each(feature.flatCoordinates_, function(index, coord) {
						if ((index & 1) === 0) {
							x = coord;
						} else {
							y = coord;
							pairComplete = true;
						}
						if (pairComplete) {
							coordinates.push([x,y]);
							pairComplete = false;
						}
					});
					f.geometry.coordinates = [coordinates];
					f.properties = feature.getProperties();
					cf.push(f);
				});
				callback(layer, cf);
			}
			 
			// Vector :: Perform a GetFeature
			if (layer.get("visible") === true && layer.get("title") && layer instanceof ol.layer.Vector) {
				// Get all vector features close to click
				var pixel = app.map.getEventPixel(event.originalEvent);
				var foundFeatures = app.map.getFeaturesAtPixel(pixel,{
					hitTolerance: 10, 
					layerFilter: function(l) { 
						if (ol.util.getUid(l) == ol.util.getUid(layer)) return true; else return false;
					}
				});

				// Convert returned features into a format similar to what GetFeatureInfo returns (so we can use the same aggregator function)
				var cf = [];
				$.each(foundFeatures, function(index, feature) {
					
					// Cluster vector layer
					if (feature.get("features")) {
						$.each(feature.get("features"), function(index2, clusterFeature) {
							var f = {};
							f.type = "Feature";
							f.id = clusterFeature.getId();
							f.geometry_name = clusterFeature.getGeometryName();
							f.geometry = {};
							f.geometry.type = clusterFeature.getGeometry().getType();
							f.geometry.coordinates = clusterFeature.getGeometry().getCoordinates();
							f.properties = clusterFeature.getProperties();
							cf.push(f);
						});
					
					// Non cluster vector layer
					} else {
						var f = {};
						f.type = "Feature";
						f.id = feature.getId();
						f.geometry_name = feature.getGeometryName();
						f.geometry = {};
						f.geometry.type = feature.getGeometry().getType();
						
						// Some KML/KMZ (especially those produced from GeoServer) have multi-geometry.  If this is the case, get the first feature (TODO: Improve)
						if (typeof feature.getGeometry().getGeometries === "function") {
							f.geometry.coordinates = feature.getGeometry().getGeometries()[0].getCoordinates();
						
						// Fallback to the generic
						} else {
							f.geometry.coordinates = feature.getGeometry().getCoordinates();
						}
						
						f.properties = feature.getProperties();
						cf.push(f);
					}

				});
				callback(layer, cf);
			}
			
			// WMS :: Perform a GetFeatureInfo
			if (layer.get("visible") === true && typeof layer.getSource().getFeatureInfoUrl == "function") {
				// Build the request url
				// some layers have overrides to deal with ESRI shortcomings
				var infoFormat = (layer.infoFormat) ? layer.infoFormat : "application/json";
				var xslTemplate = (layer.xslTemplate) ? layer.xslTemplate: "";
				var gfiUrl = layer.getSource().getFeatureInfoUrl(
					event.coordinate,
					app.map.getView().getResolution(),
					app.map.getView().getProjection().getCode(),
					{
						"INFO_FORMAT": infoFormat,
						"xsl_template": xslTemplate,
						"FEATURE_COUNT": app.plugins.Identify2Popup.pcfg.maxResults
					}
				);
						
				// Define request timeout
				var requestTimeout = (app.plugins.Identify2Popup.pcfg.requestTimeout) ? app.plugins.Identify2Popup.pcfg.requestTimeout : 5000;
						
				// Issue the request
				$.ajax({
					type: "GET",
					url: gfiUrl,
					dataType: "json",
					timeout: requestTimeout,
					xhrFields: {
						withCredentials: (layer.get("withCredentials")) ? layer.get("withCredentials") : false
					}
				})
				
				// Handle the response
				.done(function(response) {
					var features = (response && Array.isArray(response.features)) ? response.features : mapArcGISIdentifyResults(response);
					callback(layer, features);
				})
				
				// Handle a failure
				.fail(function(jqxhr, settings, exception) {
					callback(layer, []);
					logger("ERROR", "I2P: Error querying " + layer.get("title") + " - " + exception);
				});
			}
			
		});
	}

	/**
	 * Function: adjustPopupContent
	 * @param () none
	 * @returns () nothing
	 * Function to adjust popup content dimensions
	 */
	adjustPopupContent() {
		app.plugins.Identify2Popup.popupContent.find(".i2p-feature-table tbody").css("max-height", (app.popupMaxHeight - 95)+"px");
	}
		
	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {
		// Define Callback
		var callback = function(success, content){
			// Bail if failed
			if (!success) {
				logger("ERROR", app.plugins.Identify2Popup.name + ": Plugin failed to initialize");
				return;
			}

			// Set the feature template variable to the returned html content
			app.plugins.Identify2Popup.featureTemplate = $(content);

			// Register window height listener that makes adjustments popup content dimensions
			$(window).resize(function() {
				app.plugins.Identify2Popup.adjustPopupContent();
			});
		
			// Register this plugin as the default map single click function
			registerDefaultMapSingleClickFunction("default", app.plugins.Identify2Popup.identify);

			// Log success
			logger("INFO", app.plugins.Identify2Popup.name + ": Plugin successfully loaded");
		}
		
		// Load the feature template
		loadTemplate(this.featureTemplateFile, callback);
	}
}