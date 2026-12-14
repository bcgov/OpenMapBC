class Identify2Tab {

	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "Identify2Tab";
		this.displayName = "Identify (Tab)";
		this.wizardOption = "true";
		this.version = 1.0;
		this.author = "Volker Schunicht";
		this.pcfg = getPluginConfig(this.name);
		this.tabName = (this.pcfg.tabName) ? this.pcfg.tabName : "Identify";
		this.tabContentFile = "application/plugins/Identify2Tab/tab-content.html";
		this.tabNav; // jQuery element
		this.tabContent // jQuery element
		this.featureStore = [];
		this.addPlugin();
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
			app.plugins.Identify2Tab.featureStore.push(olFeature);
			var featureStoreId = app.plugins.Identify2Tab.featureStore.length - 1;
			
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
			}
			
			// Make a clone of the feature template
			var clone = $(".i2t-feature-table-template").clone(true);
			clone.removeClass("i2t-feature-table-template");
			clone.show();
			
			// Link (attribute) the feature ID to the table
			clone.attr("featureStoreId", featureStoreId);
			
			// Link (attribute) the layer ID to the table. Used for sorting feature results
			clone.attr("layerId", layer.ol_uid);
			
			// Insert feature title into the clone
			clone.find(".i2t-feature-title").append(featureTitle);
			
			// Enable the navigate to button if the plugin exists
			if (app.plugins.DynamicRouter) clone.find(".Identify2TabNavigateTo").show();
			if (app.plugins.SelectTool) clone.find(".Identify2TabAddFeatureToSelect").show();
			
			//If edit layer plugin is active and current layer is editable, show edit button
			if (app.plugins.LayerEditor){
				const editableLayer = layer.get("title") === app.plugins.LayerEditor.editableLayer?.get("title");
				if (editableLayer) clone.find(".Identify2TabEditFeature").show();
			}

			// If the layer fields ARE NOT configured, add them in raw
			if (!layer.get("fields")) {
				$.each(feature.properties, function(fieldName, fieldValue) {
					if (!["BBOX", geometryFieldName.toUpperCase()].includes(fieldName.toUpperCase())) { 
						clone.find("tbody").first().append("<tr><td class='i2t-feature-field-name'>"+fieldName+"</td><td>"+fieldValue+"</td></tr>");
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
							clone.find("tbody").first().append("<tr><td class='i2t-feature-field-name'>"+fieldName+"</td><td fieldIndex='"+fieldValueIndex+"'>"+fieldValue+"</td></tr>");
						}
					}
				
				});
			} 

			// Add the clone to the results div in layer order
			var isAdded = false;
			$(".i2t-feature-table").each(function (index) {
				if (!isAdded) {
					if ( parseInt(layer.ol_uid) <= parseInt($(this).attr("layerId")) ) {
						(clone).insertBefore($(this));
						isAdded = true;
					} 
				}
			});
			if (!isAdded) {
				$("#i2t-results").append(clone);
			}
			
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
		$(".Identify2TabAddFeatureToSelect").on("click", function(e) {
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

		// Register the click event to send the highlighed feature to the layer editor
		$(".Identify2TabEditFeature").on("click", function(e) {
			$(".le-edit-btn[data-action=modify]").trigger("click");
			const feature = app.plugins.Identify2Tab.featureStore[0];
			zoomToFeature(feature);
			activateSidebarTab(app.plugins.LayerEditor.tabNav);
			app.plugins.LayerEditor.populateFeatureEditorSelector([feature]);

		})

		// Register all of the zoom to extent click event handlers
		$(".Identify2TabZoomTo").on("click", function(e) {
			var featureStoreId = $(this).closest("table").attr("featureStoreId");
			if (isMobile()) hideSidebar();
			zoomToFeature(app.plugins.Identify2Tab.featureStore[featureStoreId])
		});
		
		// Register all of the navigate to click event handlers
		$(".Identify2TabNavigateTo").on("click", function(e) {
			// Remove all pre existing way points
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
			app.plugins.DynamicRouter.registerFeatureLocation(locationEndInput, app.plugins.Identify2Tab.featureStore[featureStoreId]);
			
			// Show the router tab
			activateSidebarTab(app.plugins.DynamicRouter.tabNav);

			// Show sidebar immediately if desktop
			if (!isMobile()) showSidebar();
		});
		
		// Register all of the highlight feature event handlers
		$(".i2t-feature-table").mouseenter(function() {
			var featureStoreId = $(this).attr("featureStoreId");
			highlightFeature(app.plugins.Identify2Tab.featureStore[featureStoreId]);
			$(this).css("background-color", "rgba(0, 255, 255, 0.3)");
		});
		$(".i2t-feature-table").mouseleave(function() {
			clearHighlightedFeatures();
			$(this).css("background-color", "");
		});
	}
	
	/**
	 * Function: clear
	 * @param (object) event
	 * @returns () nothing
	 * Function that clears any previous results
	 */
	clear() {
		// Clear the identify tab
		$("#i2t-instructions").hide();
		$("#i2t-no-results").hide();
		$("#i2t-results").hide();
		$("#i2t-results").html("");
		
		// Show the identify tab
		activateSidebarTab(app.plugins.Identify2Tab.tabNav);
		
		// Show sidebar immediately if desktop
		if (!isMobile()) showSidebar();
		
		// Reset the feature store
		app.plugins.Identify2Tab.featureStore = [];
	}
	
	/**
	 * Function: showResult
	 * @param (object) event
	 * @returns () nothing
	 * Function that shows the result (if any)
	 */
	showResult() {
		// If no results found
		if ($("#i2t-results").html() == "") {
			// Let user know that nothing was found
			$("#i2t-no-results").show();
		
		// If results found
		} else {
			// Show the results
			$("#i2t-results").show();
			
			// Register event handlers
			app.plugins.Identify2Tab.registerResultEventHandlers();
			
			// Show the sidebar (if hidden)
			showSidebar();
		}	
	}
	
	/**
	 * Function: identify
	 * @param (object) event
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	identify(event) {
		if (app.map.get("printLocationPicking")) return;

		// Measuring uses map clicks for vertices, not feature identification.
		if (app.plugins.Measure && app.plugins.Measure.isOn) return;

		// Clear any previous results
		app.plugins.Identify2Tab.clear();
		
		// Add the tab spinner
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.Identify2Tab.tabContent)[0]);
		
		// Define misc variables
		var layersToSearchCount = 0;
		var layerSearchCompletedCount = 0;


		//Pass along map click analytics with coordiante
		if (event && event.coordinate) {
			var coord4326 = ol.proj.transform(event.coordinate, app.map.getView().getProjection(), "EPSG:4326");
			var coordStr = formatCoordinateAsString(coord4326, 4326);
			trackAnalyticsEvent("Application", "Map Click", null, null, coordStr);
		}
		
		// Define the callback function that runs the aggregator after each layer returns a result
		var callback = function(layer, features){
			layerSearchCompletedCount++;
			if (features.length > 0) app.plugins.Identify2Tab.resultsAggregator(layer, features);
			if (layerSearchCompletedCount >= layersToSearchCount) {
				spinner.stop();
				app.plugins.Identify2Tab.showResult();				
			}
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
			
			// Count Vector layers
			if (layer.get("visible") === true && preventIdentify === false && layer.get("title") && layer instanceof ol.layer.Vector) {
				layersToSearchCount++;
			}
			
			// Count WMS layers
			if (layer.get("visible") === true && preventIdentify === false && typeof layer.getSource().getFeatureInfoUrl == "function") {
				layersToSearchCount++;
			}
		});
		
		// If there are no layers to search, run the result compiler to show no results
		if (layersToSearchCount == 0) callback({}, []);

		// Loop through all of the map layers
		$.each(app.map.getLayers().getArray(), function(index, layer) {
			
			// Determine if layer has a "prevent identify" configured.  If so, skip layer.
			var preventIdentify = layer.get("preventIdentify") ? layer.get("preventIdentify") : false;
			if (preventIdentify) return;
			ensureArcGISFeatureInfoUrl(layer);
			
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
							// Prefer .getProperties()['properties'] or fallback to .values_
							const props = clusterFeature.get("properties") || clusterFeature.values_ || {};
							f.properties = { ...props };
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
				var infoFormat = (layer.get("infoFormat")) ? layer.get("infoFormat") : "application/json";
				var xslTemplate = (layer.get("xslTemplate")) ? layer.get("xslTemplate"): "";
				var gfiUrl = layer.getSource().getFeatureInfoUrl(
					event.coordinate,
					app.map.getView().getResolution(),
					app.map.getView().getProjection().getCode(),
					{
						"INFO_FORMAT": infoFormat,
						"xsl_template": xslTemplate,
						"FEATURE_COUNT": app.plugins.Identify2Tab.pcfg.maxResults
					}
				);
				
				// Define request timeout
				var requestTimeout = (app.plugins.Identify2Tab.pcfg.requestTimeout) ? app.plugins.Identify2Tab.pcfg.requestTimeout : 5000;
				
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
					logger("ERROR", "I2T: Error querying " + layer.get("title"));
				});
			}
		});
	}
	
	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {
		// Define Callback
		var callback = function(success, tabNav, tabContent){
			// Bail if failed
			if (!success) {
				logger("ERROR", app.plugins.Identify2Tab.name + ": Plugin failed to initialize");
				return;
			}
			
			// Set class variables
			app.plugins.Identify2Tab.tabNav = tabNav;
			app.plugins.Identify2Tab.tabContent = tabContent;
						
			// Register this plugin as the default map single click function
			registerDefaultMapSingleClickFunction("default", app.plugins.Identify2Tab.identify);

			// Log success
			logger("INFO", app.plugins.Identify2Tab.name + ": Plugin successfully loaded");			
		}
		
		// Add the tab
		addSideBarTab(this.tabName, this.tabContentFile, callback);
	}
}