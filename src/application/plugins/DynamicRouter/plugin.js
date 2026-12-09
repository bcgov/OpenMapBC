class DynamicRouter {

	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "DynamicRouter";
		this.displayName = "BC Route Planner";
		this.wizardOption = "true";
		this.version = 2.0;
		this.author = "MoTT Spatial Team";
		this.pcfg = getPluginConfig(this.name);
		this.tabName = (this.pcfg.tabName) ? this.pcfg.tabName : "Router";
		this.tabContentFile = "application/plugins/DynamicRouter/tab-content.html";
		this.tabNav; // jQuery element
		this.tabContent // jQuery element
		this.points = [];
		this.summaryStatistics = {};
		this.route;
		this.waitingForMapClick = false;
		this.recentRoutesCookieName = "dr_recent_routes";
		this.recentRoutesLimit = 5;
		this.selectedRecentRouteId = null;

		// Define route point styles
		this.pointStyles = {
			start: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 5,
					stroke: new ol.style.Stroke({
						color: "rgba(35, 119, 16, 1)",
						width: 2
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 1)"
					})
				})
			}),
			waypoint: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 5,
					stroke: new ol.style.Stroke({
						color: "rgba(0, 0, 255, 1)",
						width: 2
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 1)"
					})
				})
			}),
			end: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 5,
					stroke: new ol.style.Stroke({
						color: "rgba(255, 0, 0, 1)",
						width: 2
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 1)"
					})
				})
			})
		}

		// Define and add the route points layer
		var source = new ol.source.Vector({});
		this.routePointsLayer = new ol.layer.Vector({
			source: source,
			style: this.getPointStyle
		});
		this.routePointsLayer.setZIndex(607);
		app.map.addLayer(this.routePointsLayer);

		// Make route points draggable
		var modify = new ol.interaction.Modify({
			source: source,
			deleteCondition: function () { return false },
			insertVertexCondition: function () { return false },
		}); 
		modify.on("modifyend",function(evt) {
			var modifiedPoint = null;
			// For each point modified (should only be 1), update it's corresponding input
			$.each(evt.features.getArray(), function(index, feature) {
				var feature4326 = transformFeature(feature, app.map.getView().getProjection(), "EPSG:4326")
				var centreLL = getFeatureCentre(feature4326);
				modifiedPoint = centreLL;
				var inputId = feature.get("routePointId");
				$("#"+inputId).val(formatCoordinateAsString(centreLL, 4326));
				$("#"+inputId).attr("longitude", centreLL[0]);
				$("#"+inputId).attr("latitude", centreLL[1]);
			});
			var modifiedGeometry = modifiedPoint ? "POINT(" + modifiedPoint[0] + " " + modifiedPoint[1] + ")" : null;
			trackAnalyticsEvent(app.plugins.DynamicRouter.name, "Route Modified", null, null, modifiedGeometry);
			app.plugins.DynamicRouter.findRoute();
		});
		app.map.addInteraction(modify);
		
		// Define and add the route path points hover layer
		this.routePathPointHoverLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 4,
					stroke: new ol.style.Stroke({
						color: "rgba(128, 128, 128, 0.7)",
						width: 2
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 0.7)"
					})
				})
			})
		});
		this.routePathPointHoverLayer.setZIndex(606);
		app.map.addLayer(this.routePathPointHoverLayer);
				
		// Define and add the route path layer
		this.routePathLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: [
				new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "rgba(43, 115, 218, 1)",
						width: 7
					})
				}),
				new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "rgba(102, 157, 246, 1)",
						width: 2
					})
				})
			]
		});
		this.routePathLayer.setZIndex(605);
		app.map.addLayer(this.routePathLayer);
		
		this.enableRouteDragging(modify);
		
		// Highlight various elements as the mouse is moved
		app.map.on("pointermove", function(e) {
			// Clear any highlighting
			$(".dr-location-input").css("background-color", "transparent");
			app.plugins.DynamicRouter.routePathPointHoverLayer.getSource().clear();
			if (app.plugins.DynamicRouter.routeDrag) return;
			
			// Find features currently at the mouse pointer
			var pixel = app.map.getEventPixel(e.originalEvent);
			app.map.forEachFeatureAtPixel(pixel, function(feature, layer) {
				// Highlight route points
				if (feature.get("routePoint")) {
					var locationInputId = feature.get("routePointId");
					$("#"+locationInputId).css("background-color", "rgba(255,255,0,0.4)");
				}
				
				// Show a point snapped to the route path (ux feature that shows user that route can be dragged)
				if (feature.get("routePath")) {
					// Define GeoJSON formatter
					var gjFormat = new ol.format.GeoJSON();
					
					// Convert the OpenLayers route path into GeoJSON 4326
					var routePathGeoJSON = gjFormat.writeFeaturesObject(app.plugins.DynamicRouter.routePathLayer.getSource().getFeatures(), { dataProjection: "EPSG:4326", featureProjection: app.map.getView().getProjection()});
					
					// Snap the current mouse location to the path
					var routePathPointFeature = new ol.Feature({geometry: new ol.geom.Point(e.coordinate)});
					var routePathPointFeature4326 = transformFeature(routePathPointFeature, app.map.getView().getProjection(), "EPSG:4326");
					var routePathPointGeoJSON = turf.point(routePathPointFeature4326.getGeometry().getCoordinates());
					var routePathPointSnappedGeoJSON = turf.nearestPointOnLine(routePathGeoJSON, routePathPointGeoJSON, {units: "kilometers"});

					// Transform that snapped location to the map projection and show it
					var routePathPointFeatures = gjFormat.readFeatures(routePathPointSnappedGeoJSON, { dataProjection: "EPSG:4326", featureProjection: app.map.getView().getProjection()});
					var firstRoutePathPointFeature = routePathPointFeatures[0]; // should only be 1
					firstRoutePathPointFeature.set("routePathHoverPoint", true);
					app.plugins.DynamicRouter.routePathPointHoverLayer.getSource().addFeature(firstRoutePathPointFeature);
				}
			});
		});

		// Add the plugin
		this.addPlugin();
	}

	enableRouteDragging(modify) {
		var self = this;
		this.routeDragPreviewLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: this.routePathLayer.getStyle()
		});
		this.routeDragPreviewLayer.setZIndex(606);
		app.map.addLayer(this.routeDragPreviewLayer);

		app.map.addInteraction(new ol.interaction.Pointer({
			handleDownEvent: function(e) {
				if (self.waitingForMapClick || self.routeDrag || !ol.events.condition.primaryAction(e)) return false;
				var feature = app.map.forEachFeatureAtPixel(e.pixel, function(feature) {
					if (feature.get("routePointId")) return feature;
				}, {
					layerFilter: function(layer) { return layer === self.routePointsLayer; }
				});
				if (!feature && self.pcfg.allowWayPoints) {
					feature = app.map.forEachFeatureAtPixel(e.pixel, function(feature) {
						if (feature.get("routePath")) return feature;
					}, {
						layerFilter: function(layer) { return layer === self.routePathLayer; }
					});
				}
				if (!feature) return false;

				var inputs = $("#simple-router-form .dr-location-input").filter(function() {
					return isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"));
				});
				var points = inputs.map(function() {
					return [[Number($(this).attr("longitude")), Number($(this).attr("latitude"))]];
				}).get();
				if (points.length < 2) return false;
				var inputId = feature.get("routePointId");
				var coordinate = ol.proj.transform(e.coordinate, app.map.getView().getProjection(), "EPSG:4326");
				var insertAfter = inputId ? null : self.getRoutePointInsertionElement(coordinate);
				// Keep the insertion position fixed while the preview changes the route shape.
				var insertionIndex = inputId ? inputs.index($("#" + inputId)) : (insertAfter ? inputs.index(insertAfter.find(".dr-location-input")) + 1 : 1);
				if (inputId && insertionIndex < 0) return false;
				if (!inputId) insertionIndex = Math.max(1, Math.min(points.length - 1, insertionIndex));
				self.routeDrag = {
					points: points,
					insertionIndex: insertionIndex,
					inputId: inputId,
					pointFeature: inputId ? feature : null,
					originalGeometry: inputId ? feature.getGeometry().clone() : null,
					insertAfter: inputId ? null : inputs.eq(insertionIndex - 1).parent(),
					modify: modify,
					modifyActive: modify.getActive(),
					cursor: app.map.getTargetElement().style.cursor
				};
				modify.setActive(false);
				self.routePathPointHoverLayer.getSource().clear();
				app.map.getTargetElement().style.cursor = "grabbing";
				return true;
			},
			handleDragEvent: function(e) {
				var drag = self.routeDrag;
				if (!drag) return;
				if (!drag.routeFeature) {
					var routeFeature = self.routePathLayer.getSource().getFeatures()[0];
					drag.routeFeature = new ol.Feature({
						geometry: routeFeature ? routeFeature.getGeometry().clone() : new ol.geom.LineString([])
					});
					self.routeDragPreviewLayer.getSource().addFeature(drag.routeFeature);
					drag.routeVisible = self.routePathLayer.getVisible();
					self.routePathLayer.setVisible(false);
				}
				drag.coordinate = ol.proj.transform(e.coordinate, app.map.getView().getProjection(), "EPSG:4326");
				if (drag.pointFeature) {
					drag.pointFeature.getGeometry().setCoordinates(e.coordinate.slice());
				} else if (!drag.marker) {
					drag.marker = new ol.Feature({ geometry: new ol.geom.Point(e.coordinate.slice()) });
					drag.marker.setStyle(self.pointStyles.waypoint);
					self.routeDragPreviewLayer.getSource().addFeature(drag.marker);
				} else {
					drag.marker.getGeometry().setCoordinates(e.coordinate.slice());
				}
				self.queueRouteDragPreview(drag);
			},
			handleUpEvent: function(e) {
				self.finishRouteDrag(e.originalEvent.type !== "pointercancel", e.coordinate);
				return false;
			},
			stopDown: function(handled) { return handled; }
		}));
		window.addEventListener("blur", function() {
			self.finishRouteDrag(false);
		});
	}

	queueRouteDragPreview(drag) {
		drag.previewPending = true;
		if (drag.timer || drag.request) return;
		var self = this;
		drag.timer = setTimeout(function() {
			drag.timer = null;
			if (self.routeDrag !== drag) return;
			drag.previewPending = false;
			var points = drag.points.slice();
			points.splice(drag.insertionIndex, drag.inputId ? 1 : 0, drag.coordinate.slice());
			// Serialize previews so an older response cannot overwrite a newer route.
			drag.request = $.ajax(self.getRouteRequestOptions(points))
				.done(function(data) {
					if (self.routeDrag !== drag) return;
					if (!data.routeFound) {
						$("#dr-message").html("A route could not be found").show();
						return;
					}
					$("#dr-message").hide();
					drag.routeFeature.setGeometry(new ol.geom.LineString(data.route).transform("EPSG:" + data.srsCode, app.map.getView().getProjection()));
				})
				.fail(function(jqxhr, status) {
					if (self.routeDrag !== drag || status === "abort") return;
					logger("ERROR", self.name + ": Error previewing route (" + jqxhr.responseText + ")");
					$("#dr-message").html("Unable to preview the route. Release to try the final location.").show();
				})
				.always(function() {
					drag.request = null;
					if (self.routeDrag === drag && drag.previewPending) self.queueRouteDragPreview(drag);
				});
		}, 200);
	}

	finishRouteDrag(commit, coordinate) {
		var drag = this.routeDrag;
		if (!drag) return;
		this.routeDrag = null;
		clearTimeout(drag.timer);
		if (drag.request) drag.request.abort();
		this.routeDragPreviewLayer.getSource().clear();
		if (drag.routeFeature) this.routePathLayer.setVisible(drag.routeVisible);
		if (drag.pointFeature) drag.pointFeature.setGeometry(drag.originalGeometry);
		drag.modify.setActive(drag.modifyActive);
		app.map.getTargetElement().style.cursor = drag.cursor;
		if (!drag.coordinate) return;
		$("#dr-message").hide();
		if (commit) {
			var finalCoordinate = ol.proj.transform(coordinate, app.map.getView().getProjection(), "EPSG:4326");
			if (drag.inputId) {
				$("#" + drag.inputId)
					.val(formatCoordinateAsString(finalCoordinate, 4326))
					.attr("longitude", finalCoordinate[0])
					.attr("latitude", finalCoordinate[1]);
			} else {
				this.addRoutePoint(finalCoordinate, drag.insertAfter);
			}
			this.findRoute();
			trackAnalyticsEvent(this.name, "Route Modified", null, null, "POINT(" + finalCoordinate[0] + " " + finalCoordinate[1] + ")");
		}
	}
	
	/**
	 * Function: getPointStyle
	 * @param (object) feature
	 * @returns (object) style
	 * Function that returns a style based on the passed feature's point type.
	 */
	getPointStyle(feature) {
		return app.plugins.DynamicRouter.pointStyles[feature.get("pointStyle")];
	};
	
	/**
	 * Function: addRoutePoint
	 * @param (array) coordinate (optional) - should be in 4326
	 * @param (object) insertAfter (optional) - null appends without route-path ordering
	 * @returns () nothing
	 * Function that adds a route point
	 */
	addRoutePoint(coordinate, insertAfter) {
		// Optional params
		coordinate = coordinate || null;
		
		// Define some defaults
		var elementToAddNewRoutePointAfter = insertAfter === undefined ? null : insertAfter;
		
		// Get the route point template, clone it, and add/remove classes/ids
		var clone = $(".dr-route-point-template").clone(true);
		var uniqueId = Date.now() + "-" + Math.floor(Math.random() * 100000);
		clone.attr("id", "dr-route-point-" + uniqueId);
		clone.find(".dr-location-input").attr("id", "dr-route-point-input-" + uniqueId);
		clone.removeClass("dr-route-point-template");
		
		// If a coordinate was passed, then register that coordinate with the route point input
		if (coordinate) {
			clone.find(".dr-location-input").val(formatCoordinateAsString(coordinate, 4326));
			clone.find(".dr-location-input").attr("longitude", coordinate[0]);
			clone.find(".dr-location-input").attr("latitude", coordinate[1]);
		}
		
		if (insertAfter === undefined && coordinate) {
			elementToAddNewRoutePointAfter = this.getRoutePointInsertionElement(coordinate);
		}
		
		// Add the route point input to the appropriate position and show it
		if (elementToAddNewRoutePointAfter == null) {
			$("#dr-route-points").append(clone);
		} else {
			elementToAddNewRoutePointAfter.after(clone);
		}
		clone.show();
		
		// Add location event handlers to the route point input
		app.plugins.DynamicRouter.addLocationInputEventHandlers("dr-route-point-" + uniqueId);
		
		// If a coordinate was passed, update the route points
		if (coordinate) app.plugins.DynamicRouter.updateRoutePointsOnMap();
	}

	getRoutePointInsertionElement(coordinate) {
		var elementToAddNewRoutePointAfter = null;
		if (this.routePathLayer.getSource().getFeatures().length == 1) {
			
			// Define GeoJSON formatter
			var gjFormat = new ol.format.GeoJSON();
			
			// Convert the OpenLayers route path into GeoJSON 4326
			var routePathGeoJSON = gjFormat.writeFeaturesObject(app.plugins.DynamicRouter.routePathLayer.getSource().getFeatures(), { dataProjection: "EPSG:4326", featureProjection: app.map.getView().getProjection()});
			
			// Find the distance along the route path (offset) where the new route point is closest to
			var newRoutePoint = turf.point(coordinate);
			var newRoutePointSnapped = turf.nearestPointOnLine(routePathGeoJSON, newRoutePoint, {units: "kilometers"});
			var newRoutePointOffset = newRoutePointSnapped.properties.location;
			
			// Loop through the existing router point inputs to find where to place the new route point
			$("#simple-router-form").find(".dr-location-input").each(function(index) {
				if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
					var routePoint = turf.point([$(this).attr("longitude"), $(this).attr("latitude")]);
					var routePointSnapped = turf.nearestPointOnLine(routePathGeoJSON, routePoint, {units: "kilometers"});
					var routePointOffset = routePointSnapped.properties.location;
					if (newRoutePointOffset > routePointOffset) elementToAddNewRoutePointAfter = $(this).parent();
				}
			});			
		}
		
		return elementToAddNewRoutePointAfter;
	}
	
	/**
	 * Function: removeRoutePoint
	 * @param (object) route point element
	 * @returns () nothing
	 * Function that removes a route point input element.  Clears is if there are only 2 remaining.
	 */
	removeRoutePoint(rpElement) {
		if ($("#dr-route-points").find(".dr-route-point").length > 2) {
			rpElement.remove();
		} else {
			rpElement.find(".dr-location-input").val("");
			rpElement.find(".dr-location-input").attr("longitude", null);
			rpElement.find(".dr-location-input").attr("latitude", null);
		}
		app.plugins.DynamicRouter.findRoute();
	}

	/**
	 * Function: search
	 * @param (string) request
	 * @param (function) callback
	 * @param (array) options
	 * @returns (array) results
	 * Function that executes the search (may use several providers)
	 */
	search(request, callback, options) {
		// Setup variables
		var completeResultsList = [];
		var providersToSearchCount = 0;
		var providerSearchCompletedCount = 0;
		
		// Define the callback function that will handle all of the search results
		var overallResultsAggregator = function(list) {
			// Merge result to master list
			$.merge(completeResultsList, list);
			
			// Increment the completion count
			providerSearchCompletedCount++;

			// Return complete list if all providers have completed
			if (providerSearchCompletedCount >= providersToSearchCount) {
				callback(completeResultsList);
			}
		}
		
		// Search for a "coordinate pattern" within user input
		var outputSRS = app.map.getView().getProjection().getCode().split(":")[1];
		var location = convertStringToCoordinate(request.term, outputSRS);
		if (location.hasOwnProperty("category")) {
			overallResultsAggregator([{
				value: request.term,
				category: location.category,
				data: {
					type: "Feature",
					geometry: {
						type: "Point",
						crs: {
							type: "EPSG",
							properties: {
								code: location.epsg
							}
						},
						coordinates: location.coordinate
					}
				}
			}]);
		} else {
			overallResultsAggregator([]);
		}
		
		// Search BC GeoCoder if configured
		if (app.plugins.DynamicRouter.pcfg.geoCoderEnabled) {
			providersToSearchCount++;
			app.plugins.DynamicRouter.searchBcGeoCoder(request, overallResultsAggregator, options);
		}
		
		// Search visible (and configured) layers if configured
		if (app.plugins.DynamicRouter.pcfg.visibleLayerSearchEnabled) {
			providersToSearchCount++;
			app.plugins.DynamicRouter.searchLayers(request, overallResultsAggregator, options);
		}
		
	}
	
	/**
	 * Function: searchBcGeoCoder
	 * @param (string) request
	 * @param (function) callback
	 * @param (array) options
	 * @returns (array) results
	 * Function that executes the search agains the BC geoCoder
	 */
	searchBcGeoCoder(request, callback, options) {
		// Get the map's projection 
		var outputSRS = app.map.getView().getProjection().getCode().split(":")[1];
		
		// Define the parameters
		var params = {
			minScore: 50,
			maxResults: app.plugins.DynamicRouter.pcfg.geoCoderMaxResults,
			echo: 'false',
			brief: true,
			autoComplete: true,
			locationDescriptor: "accessPoint", // forces geocoder to snap to road (or with 3 meters)																			   
			outputSRS: outputSRS,
			addressString: request.term,
			apikey: app.plugins.DynamicRouter.pcfg.geoCoderApiKey
		};
		$.extend(params, options);
		
		// Query the CSBC GeoCoder
		$.ajax({
			url: returnEnvironmentUrl("bc-geocoder"),
			data: params
		})
		
		// Handle a successful result
		.done(function(data) {
			var list = [];
			if(data.features && data.features.length > 0) {
				list = data.features.map(function(item) {
					return {
						value: item.properties.fullAddress,
						category: "BC Places",
						data: item
					}
				});
			}
			callback(list);
		})
		
		// Handle a failure
		.fail(function(jqxhr, settings, exception) {
			callback([]);
		}); 
	}
	
	/**
	 * Function: searchLayers
	 * @param (string) request
	 * @param (function) callback
	 * @param (array) options
	 * @returns (array) results
	 * Function that executes the search on layers
	 */
	searchLayers(request, callback, options) {
		// Setup variables
		var completeLayerResultsList = [];
		var layersToSearchCount = 0;
		var layerSearchCompletedCount = 0;
		var layerIDsToSearch = [];
		
		// Define the callback function that will handle all of the layer search results
		var layerResultsAggregator = function(list) {
			// Merge result to master list
			$.merge(completeLayerResultsList, list);
			
			// Increment the completion count
			layerSearchCompletedCount++;

			// Return complete list if all layers have completed
			if (layerSearchCompletedCount >= layersToSearchCount) {
				callback(completeLayerResultsList);
			}
		}
		
		// Determine how many layers will be searched
		$.each(app.map.getLayers().getArray(), function(index, layer) {
			// Default is to assume layer type is not searchable
			var layerTypeIsSearchable = false;
			
			// Determine if layer should be skipped based on visibility (or override)
			if (layer.get("routerSearchableWhenNotVisible") !== true) {
				if (layer.get("visible") === false) {
					return true;
				}
			}
			
			// Determine if layer should be skipped based presence of a title
			if (!layer.get("title")) {
				return true;
			}
			
			// Vector layers & WMS Layers
			if (layer instanceof ol.layer.Vector || typeof layer.getSource().getFeatureInfoUrl == "function") {
				layerTypeIsSearchable = true;
			}
			
			// If layer type is searchable, see if it's visible and configured
			if (layerTypeIsSearchable) {
				var layerIsSearchable = false;
				if (layer.get("visible")) {
					if (layer.get("fields")) {
						$.each(layer.get("fields"), function(index, configField) {
							if (configField.searchable) {
								layerIsSearchable = true;
								layerIDsToSearch.push(layer.ol_uid);
							}
						});
					}
				}
				if (layerIsSearchable) layersToSearchCount++;
			}
		});
		
		// If no searchable layers are configured or visible, return an empty result
		if (layerSearchCompletedCount >= layersToSearchCount) {
			callback(completeLayerResultsList);
		}

		// Iterate through each map layer
		$.each(app.map.getLayers().getArray(), function(index, layer) {
			// Skip current layer if its not in layerIDsToSearch array
			if (!layerIDsToSearch.includes(layer.ol_uid)) return true;
			
			// Get the searchable fields and the fields that make up the title for this layer
			var searchableFields = [];
			var titleFields = [];
			if (layer.get("fields")) {
				$.each(layer.get("fields"), function(index, configField) {
					if (configField.searchable) {
						searchableFields.push(configField.name);
					}
					if (configField.title) {
						titleFields.push(configField.name);
					}
				});
			}			
			
			// Skip current layer if no searchable fields exist
			if (searchableFields.length == 0) return true;
			
			// Vector :: Perform a GetFeature
			if (layer instanceof ol.layer.Vector) {
				// Get all of the layers features
				var features = layer.getSource().getFeatures();
				
				// Loop through the features and searchable fields to find matches
				var matchedFeatures = [];
				$.each(features, function(index, feature) {
					if (matchedFeatures.length < app.plugins.DynamicRouter.pcfg.visibleLayerSearchMaxResults) {
						var properties = feature.getProperties();
						$.each(searchableFields, function(index, searchableField) {
							var searchableFieldValue = properties[searchableField];
							if (searchableFieldValue) {
								if (searchableFieldValue.toLowerCase().indexOf(request.term.toLowerCase()) != -1) {
									matchedFeatures.push(feature);
								}
							}
						});
					}
				});

				// Define an empty list
				var list = [];
					
				// Process results if any
				if(matchedFeatures.length > 0) {
					
					// Map results
					list = matchedFeatures.map(function(feature) {
						
						// Build the title (value)
						var value = "";
						$.each(titleFields, function(index, titleField) {
							if (value != "") value += " - ";
							value += feature.getProperties()[titleField];
						});
						
						// Build the data object (format similar to what GetFeatureInfo returns)
						var data = {};
						data.type = "Feature";
						data.id = feature.getId();
						data.geometry_name = feature.getGeometryName();
						data.geometry = {};
						data.geometry.type = feature.getGeometry().getType();
						data.geometry.coordinates = feature.getGeometry().getCoordinates();
						data.properties = feature.getProperties();
						
						// Map
						return {
							value: value,
							category: layer.get("title"),
							data: data
						}
					});
				}

				// Sort the list based on value
				list.sort(function(a, b){
					var a1 = a.value, b1 = b.value;
					if(a1 == b1) return 0;
					return a1 > b1 ? 1 : -1;
				});

				// Send to aggregator
				layerResultsAggregator(list);
			}
			
			// WMS :: Perform a GetFeatureInfo
			if (typeof layer.getSource().getFeatureInfoUrl == "function") {
			
				// ImageWMS layers have a single url in their source, TileWMS have multiple
				var url = "";
				if (layer.get("source").urls) {
					url = layer.getSource().getUrls()[0];
				} else {
					url = layer.getSource().getUrl();
				}
				
				// Get layer details
				var layers;
				$.each(layer.getSource().getParams(), function(parameterName, parameterValue) {
					if (parameterName.toUpperCase() == "LAYERS") layers = parameterValue;
				});
				
				// Build the CQL filter statement
				var cqlFilter = "";
				$.each(searchableFields, function(index, searchField) {
					if (cqlFilter != "") cqlFilter += " OR ";
					cqlFilter += searchField + " ilike '%" + request.term + "%'";
				});
	
				// Define the parameters
				var params = {
					service: "WFS",
					version: "2.0.0",
					request: "GetFeature",
					typeNames: layers,
					outputFormat: "json",
					count: app.plugins.DynamicRouter.pcfg.visibleLayerSearchMaxResults,
					srsName: app.map.getView().getProjection().getCode(),
					cql_filter: cqlFilter
				};
				$.extend(params, options);
								
				// Issue the request (async)
				$.ajax({
					type: "GET",
					url: url,
					timeout: 5000,
					data: params
				})
				
				// Handle the response
				.done(function(data) {
					// Define an empty list
					var list = [];
					
					// Process results if any
					if(data.features && data.features.length > 0) {
						
						// Map results
						list = data.features.map(function(item) {
							
							// Build the title (value)
							var value = "";
							$.each(titleFields, function(index, titleField) {
								if (value != "") value += " - ";
								value += item.properties[titleField];
							});
							
							// Map
							return {
								value: value,
								category: layer.get("title"),
								data: item
							}
						});
					}
					
					// Send to aggregator
					layerResultsAggregator(list);
				})
				
				// Handle a failure
				.fail(function(jqxhr, settings, exception) {
					layerResultsAggregator([]);
				}); 
			}
			
		});
	}
	
	/**
	 * Function: registerMapClickLocation
	 * @param (object) target
	 * @returns () nothing
	 * Function that gets and registers where the user clicked on the map
	 */
	registerMapClickLocation(target) {
		// Define function that handles the get map click location
		var mapClickFunction = function(e){
			// Get the click coordinate in EPSG:4326
			var centreLL = ol.proj.transform(e.coordinate, app.map.getView().getProjection(), "EPSG:4326");

			// Toggle function as inactive
			app.plugins.DynamicRouter.waitingForMapClick = false;
			
			// Reset the map's single click function to default
			resetDefaultMapSingleClickFunction();
			
			// Set the input's lon/lat attributes (and display value)
			target.val(formatCoordinateAsString(centreLL, 4326));
			target.attr("longitude", centreLL[0]);
			target.attr("latitude", centreLL[1]);
			
			// If mobile and there is no valid route, show sidebar
			if (isMobile()) {
				if (app.plugins.DynamicRouter.routePathLayer.getSource().getFeatures().length == 0) showSidebar();
			}
			
			// Find Route
			app.plugins.DynamicRouter.findRoute();
		}
		
		// Toggle function as active
		app.plugins.DynamicRouter.waitingForMapClick = true;
		
		// Redirect the map's single click function to this mapClickFunction (temporary)
		redirectMapSingleClickFunction("crosshair", mapClickFunction);
		
		// If mobile, hide sidebar
		if (isMobile()) hideSidebar();
	}
	
	/**
	 * Function: registerDeviceLocation
	 * @param (object) target
	 * @returns () nothing
	 * Function that gets and registers the user's device location
	 */
	registerDeviceLocation(target) {
		// Get current location if possible
		if (navigator.geolocation) {
			var options = {
				enableHighAccuracy: true,
				timeout: 5000,
				maximumAge: 0
			};
			var geoLocationSuccess = function(position) {
				// Set the input's lon/lat attributes (and display value) based on geolocation
				target.val(formatCoordinateAsString([position.coords.longitude,position.coords.latitude], 4326));
				target.attr("longitude", position.coords.longitude);
				target.attr("latitude", position.coords.latitude);
				
				// Find Route
				app.plugins.DynamicRouter.findRoute();
			}
			var geoLocationError = function(error) {
				// Display error/suggestion
				var errorNotice = bootbox.dialog({
					title: "Error",
					message: "<p class='text-center'>Cannot determine your current location.<br><br>Please turn on location services.<br></p>",
					closeButton: true,
					centerVertical: true
				});
			}
			navigator.geolocation.getCurrentPosition(geoLocationSuccess, geoLocationError, options);
		}
	}
	
	/**
	 * Function: registerSearchSelectionLocation
	 * @param (object) target
	 * @param (object) selection
	 * @returns () nothing
	 * Function that registers the user's search selection
	 */
	registerSearchSelectionLocation(target, selection) {
		// Transform the selection into a feature and get it's centre in Lon/Lat
		var olFeature = convertToOpenLayersFeature("GeoJSON", selection.data);
		var olFeature4326 = transformFeature(olFeature, "EPSG:3857", "EPSG:4326")
		var centreLL = getFeatureCentre(olFeature4326);
			
		// Use the selected result as the input text before routing captures the route point name
		if (selection.value) target.val(selection.value);

		// Set the input's lon/lat attributes based on user selection
		target.attr("longitude", centreLL[0]);
		target.attr("latitude", centreLL[1]);
		
		// Find Route
		app.plugins.DynamicRouter.findRoute();
	}
	
	/**
	 * Function: registerFeatureLocation
	 * @param (object) target
	 * @param (object) feature
	 * @returns () nothing
	 * Function that gets and registers a features location
	 */
	registerFeatureLocation(target, feature) {
		// Get the feature's centre in Lon/Lat
		var feature4326 = transformFeature(feature, "EPSG:3857", "EPSG:4326")
		var centreLL = getFeatureCentre(feature4326);

		// Set the input's lon/lat attributes based on user selection
		target.val(formatCoordinateAsString(centreLL, 4326));
		target.attr("longitude", centreLL[0]);
		target.attr("latitude", centreLL[1]);
		
		// Find Route
		app.plugins.DynamicRouter.findRoute();
	}
	
	/**
	 * Function: updateRoutePointsOnMap
	 * @param () none
	 * @returns () nothing
	 * Function that shows valid route points on the map
	 */
	updateRoutePointsOnMap() {
		// Clear existing route points
		app.plugins.DynamicRouter.routePointsLayer.getSource().clear();
				
		// Determine what the index is of the first and last valid route points
		var firstRoutePointIndex;
		var lastRoutePointIndex;
		$("#simple-router-form").find(".dr-location-input").each(function(routePointIndex, inputElement) {
			if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
				if (firstRoutePointIndex == null) firstRoutePointIndex = routePointIndex;
				lastRoutePointIndex = routePointIndex;
			}
		});
		
		// Add the valid route points to the route points layer
		$("#simple-router-form").find(".dr-location-input").each(function(routePointIndex, inputElement) {
			
			// Remove the color from the map marker
			$(inputElement).parent().find(".oi-map-marker").removeClass("text-success text-primary text-danger");
			
			// Only process valid route points
			if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
				// Build a feature from the route point
				var pointGeometry = new ol.geom.Point([$(this).attr("longitude"), $(this).attr("latitude")]);
				var pointGeometryInMapProjection = pointGeometry.transform("EPSG:4326", app.map.getView().getProjection());
				var pointFeature = new ol.Feature({geometry: pointGeometryInMapProjection});
				
				// Determine which point style to apply
				switch (routePointIndex) {
					case firstRoutePointIndex:
						pointFeature.set("pointStyle", "start");
						$(inputElement).parent().find(".oi-map-marker").addClass("text-success");
						break;
					case lastRoutePointIndex:
						pointFeature.set("pointStyle", "end");
						$(inputElement).parent().find(".oi-map-marker").addClass("text-danger");
						break;
					default:
						pointFeature.set("pointStyle", "waypoint");
						$(inputElement).parent().find(".oi-map-marker").addClass("text-primary");
				}

				// Set a few point properties (for use in misc functions)
				pointFeature.set("routePoint", true);
				pointFeature.set("routePointId", $(this).attr("id"));
				
				// Add the styled feature to the points layer
				app.plugins.DynamicRouter.routePointsLayer.getSource().addFeature(pointFeature);
			}
		});	
	}
	
	/**
	 * Function: findRoute
	 * @param () none
	 * @returns () nothing
	 * Function that attempts to find a route and display it on the map
	 */
	findRoute(options) {
		options = options || {};
		this.finishRouteDrag(false);
		// Clear existing route path
		app.plugins.DynamicRouter.routePathLayer.getSource().clear();
		
		// Hide messages
		$("#dr-message").hide();
		
		// Clear summary
		app.plugins.DynamicRouter.summaryStatistics = {};
		app.plugins.DynamicRouter.updateSummary();
		
		// Show the route points on the map
		app.plugins.DynamicRouter.updateRoutePointsOnMap();
		
		// Determine if reverse route button should be enabled
		if (app.plugins.DynamicRouter.routePointsLayer.getSource().getFeatures().length > 1) {
			$("#dr-reverse-route-btn").prop("disabled", false);
		} else {
			$("#dr-reverse-route-btn").prop("disabled", true);
		}

		// Get the route points as a 2d array
		var points = [];
		$.each(app.plugins.DynamicRouter.routePointsLayer.getSource().getFeatures(), function(index, feature) {
			var feature4326 = transformFeature(feature, app.map.getView().getProjection(), "EPSG:4326");
			points.push(feature4326.getGeometry().getCoordinates());
		});
		// Bail if there are not enough points
		if (points.length < 2) return;

		// Capture start/end/waypoints once so both the success and failure handlers can log the same route attempt
		var routeLocations = [];
		$("#simple-router-form").find(".dr-location-input").each(function() {
			var longitude = Number($(this).attr("longitude"));
			var latitude = Number($(this).attr("latitude"));
			if (isLongitude(longitude) && isLatitude(latitude)) {
				routeLocations.push({
					text: $(this).val() || formatCoordinateAsString([longitude, latitude], 4326),
					coordinate: [longitude, latitude]
				});
			}
		});
		var routeAnalyticsMeta = {
			start: routeLocations[0],
			end: routeLocations[routeLocations.length - 1],
			waypoints: routeLocations.slice(1, -1)
		};
		
		// Add the tab spinner
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.DynamicRouter.tabContent)[0]);
			
		// Query the CSBC Router
		$.ajax(this.getRouteRequestOptions(points))
		
		// Handle a successful result
		.done(function(data) {
			// Stop the tab spinner
			spinner.stop();
			
			// Bail if a route was not found
			if (!data.routeFound) {
				$("#dr-message").html("A route could not be found");
				$("#dr-message").show();
				return;
			}

			// Get, transform, and display route geometry on map
			var routeGeometry = new ol.geom.LineString(data.route);
			var routeGeometryInMapProjection = routeGeometry.transform("EPSG:"+data.srsCode, app.map.getView().getProjection());
			var routeFeature = new ol.Feature({geometry: routeGeometryInMapProjection});
			routeFeature.set("routePath", true);
			app.plugins.DynamicRouter.routePathLayer.getSource().addFeature(routeFeature);
			
			//Add routeFeature to global variable
			app.plugins.DynamicRouter.route = routeFeature;
			if (!options.skipRecentRouteSave) app.plugins.DynamicRouter.saveRecentRoute(routeLocations);

			// Zoom to the route (only if 2 points were defined, or after loading a recent route)
			if (points.length == 2 || app.plugins.DynamicRouter.zoomToLoadedRoute === true) zoomToFeature(routeFeature);
			app.plugins.DynamicRouter.zoomToLoadedRoute = false;
			
			// Update summary
			app.plugins.DynamicRouter.summaryStatistics.travelDirections = data.directions;
			app.plugins.DynamicRouter.summaryStatistics.routeDistance = data.distance.toFixed() + " " + data.distanceUnit;
			app.plugins.DynamicRouter.updateSummary();
			
			var routeWkt = (data.route && Array.isArray(data.route)) ? "LINESTRING(" + data.route.map(function(pt) { var pt4326 = ol.proj.transform(pt, "EPSG:" + data.srsCode, "EPSG:4326"); return pt4326[0] + " " + pt4326[1]; }).join(", ") + ")" : null;
			trackAnalyticsEvent(app.plugins.DynamicRouter.name, "Find Route", null, $.extend({success: true}, routeAnalyticsMeta), routeWkt);
		})
		
		// Handle a failure
		.fail(function(jqxhr, settings, exception) {
			spinner.stop();
			$("#dr-message").html("A route could not be found");
			$("#dr-message").show();
			logger("ERROR", app.plugins.DynamicRouter.name + ": Router Error");
			
		}); 
	}
	
	getRouteRequestOptions(points) {
		return {
			url: returnEnvironmentUrl("bc-route-planner"),
			data: {
				points: points.map(function(point) { return point.join(","); }).join(","),
				criteria: "fastest",
				roundTrip: false,
				correctSide: false,
				apikey: this.pcfg.routerApiKey
			},
			timeout: 7500
		};
	}

	/**
	 * Function: addLocationInputEventHandlers
	 * @param (string) parentId
	 * @returns () nothing
	 * Function that adds misc event handlers to specified location input
	 */
	addLocationInputEventHandlers(parentId) {
		// Register the get location from map buttons
		$("#" + parentId + " .dr-get-location-from-map-btn").click(function(){ 
			var associatedInput = $(this).parent().find(".dr-location-input");
			app.plugins.DynamicRouter.registerMapClickLocation(associatedInput);
		});
		
		// Register the category autocompletes
		$("#" + parentId + " .dr-location-input").catcomplete({
			minLength: 3,
			source: this.search,
			autoFocus: true,
			select: function(event, selection) {
				app.plugins.DynamicRouter.registerSearchSelectionLocation($(this), selection.item);
			}
		});
		
		// Register the geolocator buttons
		$("#" + parentId + " .dr-get-geolocation-btn").click(function(){ 
			var associatedInput = $(this).parent().find(".dr-location-input");
			app.plugins.DynamicRouter.registerDeviceLocation(associatedInput);
		});

		// Register the delete route point button
		$("#" + parentId + " .dr-delete-route-point-btn").click(function(){ 
			app.plugins.DynamicRouter.removeRoutePoint($(this).parent());
		});
	}
		
	/**
	 * Function: reverseRoute
	 * @param () none
	 * @returns () nothing
	 * Function that reverse the route (if possible)
	 */
	reverseRoute() {
		// Define the array that will house the route point data
		var routePointData = [];
		
		// Loop through the existing location inputs (route points)
		$("#simple-router-form").find('.dr-location-input').each(function(index) {
			
			// Process location input if coords are valid
			if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
				
				// Create a location input object and populate it
				var inputLocation = new Object();
				inputLocation.longitude = $(this).attr("longitude");
				inputLocation.latitude = $(this).attr("latitude");
				inputLocation.text = $(this).val();
				
				// Add the location input object to the route point array
				routePointData.push(inputLocation);
				
			// Remove any route points that have invalid coordinates
			} else {
				if ($(this).parent().hasClass("dr-route-point")) $(this).parent().remove();
			}
		});
		
		// Reverse the route point data array
		var routePointDataReversed = routePointData.reverse();
		
		// Loop through the existing location inputs (route points) and add the reverse route point data
		$("#simple-router-form").find('.dr-location-input').each(function(index) {
			
			// Get the corresponding route point object
			var inputLocation = routePointDataReversed[index];
			
			// Set the input location attributes
			$(this).attr("longitude", inputLocation.longitude);
			$(this).attr("latitude", inputLocation.latitude);
			$(this).val(inputLocation.text);
			
		});

		// Re-run the Route
		app.plugins.DynamicRouter.findRoute();
	}

	getRecentRoutes() {
		var prefix = this.recentRoutesCookieName + "=";
		var cookie = document.cookie.split(";").map(function(value) { return value.trim(); }).find(function(value) {
			return value.indexOf(prefix) === 0;
		});
		if (!cookie) return [];
		try {
			var routes = JSON.parse(decodeURIComponent(cookie.substring(prefix.length)));
			if (!Array.isArray(routes)) return [];
			return routes.filter(function(route) {
				return route && route.id && Array.isArray(route.p) && route.p.length >= 2 && route.p.every(function(point) {
					return Array.isArray(point) && isLongitude(Number(point[0])) && isLatitude(Number(point[1]));
				});
			});
		} catch (e) {
			return [];
		}
	}

	setRecentRoutes(routes) {
		var routesToSave = routes.slice(0, this.recentRoutesLimit);
		var value = encodeURIComponent(JSON.stringify(routesToSave));
		// Keep the cookie within common browser limits by dropping older routes first.
		while (value.length > 3800 && routesToSave.length > 1) {
			routesToSave.pop();
			value = encodeURIComponent(JSON.stringify(routesToSave));
		}
		if (value.length > 3800) return false;
		var path = window.location.pathname.replace(/[^/]*$/, "") || "/";
		var secure = window.location.protocol === "https:" ? "; Secure" : "";
		document.cookie = this.recentRoutesCookieName + "=" + value + "; max-age=31536000; path=" + path + "; SameSite=Lax" + secure;
		return this.getRecentRoutes().length === routesToSave.length;
	}

	saveRecentRoute(routeLocations) {
		var points = routeLocations.map(function(location) {
			return [Number(location.coordinate[0].toFixed(6)), Number(location.coordinate[1].toFixed(6)), String(location.text || "").substring(0, 80)];
		});
		if (points.length < 2) return;
		var key = points.map(function(point) { return point[0].toFixed(5) + "," + point[1].toFixed(5); }).join(";");
		var routes = this.getRecentRoutes().filter(function(route) {
			return route.k !== key;
		});
		routes.unshift({
			id: Date.now().toString(36) + Math.random().toString(36).substring(2, 7),
			k: key,
			u: Date.now(),
			p: points
		});
		this.setRecentRoutes(routes);
		if ($("#dr-recent-routes-panel").hasClass("show")) this.renderRecentRoutes();
	}

	getRecentRouteName(route) {
		var names = [route.p[0], route.p[route.p.length - 1]].map(function(point) {
			var text = String(point[2] || "").trim();
			if (!text || /^-?\d/.test(text)) return formatCoordinateAsString([Number(point[0]), Number(point[1])], 4326);
			return text.split(",")[0].trim();
		});
		return names[0] + " \u2192 " + names[1];
	}

	getRecentRouteTime(timestamp) {
		var minutes = Math.max(0, Math.floor((Date.now() - Number(timestamp)) / 60000));
		if (minutes < 1) return "Used just now";
		if (minutes < 60) return "Used " + minutes + " minute" + (minutes === 1 ? "" : "s") + " ago";
		var hours = Math.floor(minutes / 60);
		if (hours < 24) return "Used " + hours + " hour" + (hours === 1 ? "" : "s") + " ago";
		var days = Math.floor(hours / 24);
		return "Used " + days + " day" + (days === 1 ? "" : "s") + " ago";
	}

	renderRecentRoutes() {
		var self = this;
		var routes = this.getRecentRoutes();
		var list = $("#dr-recent-routes-list").empty();
		if (!routes.some(function(route) { return route.id === self.selectedRecentRouteId; })) {
			this.selectedRecentRouteId = routes.length ? routes[0].id : null;
		}
		$.each(routes, function(index, route) {
			var details = [self.getRecentRouteTime(route.u)];
			if (route.p.length > 2) details.push((route.p.length - 2) + " waypoint" + (route.p.length === 3 ? "" : "s"));
			var selected = route.id === self.selectedRecentRouteId;
			var item = $('<div class="dr-recent-route" role="option" tabindex="0"></div>')
				.attr("data-route-id", route.id)
				.attr("aria-selected", selected ? "true" : "false")
				.toggleClass("selected", selected);
			var text = $('<div class="dr-recent-route-text"></div>');
			text.append($('<div class="dr-recent-route-name"></div>').text(self.getRecentRouteName(route)));
			text.append($('<div class="dr-recent-route-meta"></div>').text(details.join(" \u2022 ")));
			item.append('<span class="oi oi-map-marker dr-recent-route-icon"></span>', text);
			item.append($('<button type="button" class="btn btn-sm btn-link dr-recent-route-remove-btn" title="Remove from recent routes"><span class="oi oi-trash"></span></button>'));
			list.append(item);
		});
		$("#dr-recent-routes-empty").toggle(routes.length === 0);
		$("#dr-recent-routes-clear-btn, #dr-use-recent-route-btn").prop("disabled", routes.length === 0);
	}

	useRecentRoute(routeId) {
		var route = this.getRecentRoutes().find(function(recentRoute) {
			return recentRoute.id === routeId;
		});
		if (!route) {
			this.renderRecentRoutes();
			return;
		}
		$("#dr-route-points .dr-route-point").not(".dr-route-point-template").remove();
		var self = this;
		$.each(route.p, function(index, point) {
			self.addRoutePoint([Number(point[0]), Number(point[1])], null);
			if (point[2]) {
				$("#dr-route-points .dr-route-point").not(".dr-route-point-template").last().find(".dr-location-input").val(point[2]);
			}
		});
		this.zoomToLoadedRoute = true;
		this.findRoute({ skipRecentRouteSave: true });
		trackAnalyticsEvent(this.name, "Use Recent Route", null, null);
	}

	clearRecentRoutes() {
		var path = window.location.pathname.replace(/[^/]*$/, "") || "/";
		document.cookie = this.recentRoutesCookieName + "=; max-age=0; path=" + path + "; SameSite=Lax";
		this.selectedRecentRouteId = null;
		this.renderRecentRoutes();
	}
	
	/**
	 * Function: updateSummary
	 * @param () none
	 * @returns () nothing
	 * Function that shows/hides the route summary
	 */
	updateSummary() {
		// Defaults
		var showSummary = false;
		
		// Show route distance
		if (this.summaryStatistics.hasOwnProperty("routeDistance")) {
			$("#dr-directions-title").html("Travel Directions (" + this.summaryStatistics.routeDistance + ")<span class='oi oi-chevron-bottom'>");
			showSummary = true;
		} else {
			$("#dr-directions-title").html("Travel Directions<span class='oi oi-chevron-bottom'>");
		}
		
		// Show travel directions
		$("#dr-directions").html("");
		if (this.summaryStatistics.hasOwnProperty("travelDirections")) {
			// Build the directions table
			var directionsTable = $("<table class='table table-sm dr-directions-table'><tbody></tbody></table>");

			// Loop thru each direction leg
			$.each(this.summaryStatistics.travelDirections, function(index, leg) {
				if(leg.type != "STOPOVER"){ //Remove Stopovers from travelDirection
					// Determine which icon to use
					var navIcon;
					switch(leg.type) {
						case "START":
						case "FINISH":
							navIcon = "application/plugins/DynamicRouter/img/navigation-start-end.png";
							break;
						case "CONTINUE":
							navIcon = "application/plugins/DynamicRouter/img/navigation-continue.png";
							break;
						case "TURN_LEFT":
						case "TURN_SHARP_LEFT":
							navIcon = "application/plugins/DynamicRouter/img/navigation-turn-left.png";
							break;
						case "TURN_RIGHT":
						case "TURN_SHARP_RIGHT":
							navIcon = "application/plugins/DynamicRouter/img/navigation-turn-right.png";
							break;
						case "TURN_SLIGHT_LEFT":
							navIcon = "application/plugins/DynamicRouter/img/navigation-turn-slight-left.png";
							break;
						case "TURN_SLIGHT_RIGHT":
							navIcon = "application/plugins/DynamicRouter/img/navigation-turn-slight-right.png";
							break;
						case "FERRY":
							navIcon = "application/plugins/DynamicRouter/img/navigation-ferry.png";
							break;
						default:
							navIcon = "application/plugins/DynamicRouter/img/navigation-unknown.png";
					}
					
					// Get and cleanup the direct leg text
					var directionText = leg.text;
					var deletePos = directionText.indexOf(" for "); 
					if (deletePos != -1) directionText = directionText.substring(0, deletePos);
					
					// Build the direction leg (append the leg as data)
					var direction = $(`<tr><td><img src="${navIcon}"></td><td>${directionText}</td></tr>`).data(leg);
					
					// Add the event handlers
					direction.hover(
						function(){
							var directionPoint4326 = $(this).data().point;
							var directionGeometry = new ol.geom.Point(directionPoint4326);
							var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
							var directionFeature = new ol.Feature({geometry: directionGeometryInMapProjection});
							highlightFeature(directionFeature);
						},
						clearHighlightedFeatures
					);
					direction.click(function(){
						var directionPoint4326 = $(this).data().point;
						var directionGeometry = new ol.geom.Point(directionPoint4326);
						var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
						var directionFeature = new ol.Feature({geometry: directionGeometryInMapProjection});
						zoomToFeature(directionFeature);
						highlightFeature(directionFeature);
					});
					
					// Append leg to overall directions
					directionsTable.append(direction);
				}
			});
			
			// Add the directions table to the direction dropdown
			$("#dr-directions").append(directionsTable);
			showSummary = true;
		}
		
		// Show/hide summary
		if (showSummary) {
			$("#dr-summary").show();
		} else {
			$("#dr-summary").hide();
		}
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
				logger("ERROR", app.plugins.DynamicRouter.name + ": Plugin failed to initialize");
				return;
			}
			
			// Set class variables
			app.plugins.DynamicRouter.tabNav = tabNav;
			app.plugins.DynamicRouter.tabContent = tabContent;
			
			// Allow adding of route points if so configured
			if (app.plugins.DynamicRouter.pcfg.allowWayPoints) {
				$("#dr-route-point-add-div").show();
				$("#dr-route-point-add-instructions").show();
				$("#simple-router-form #dr-route-point-add-btn").click(function(){ 
					app.plugins.DynamicRouter.addRoutePoint();
				});
			}
			
			// Add 2 route point inputs to start with
			app.plugins.DynamicRouter.addRoutePoint();
			app.plugins.DynamicRouter.addRoutePoint();
			
			// Register Reverse Route button
			$("#dr-reverse-route-btn").click(function(){ 
				app.plugins.DynamicRouter.reverseRoute();
			});

			// Register Recent Routes controls
			$(".dr-recent-routes-info").each(function() {
				bootstrap.Tooltip.getOrCreateInstance(this);
			});
			$("#dr-recent-routes-btn").click(function() {
				var panel = $("#dr-recent-routes-panel");
				if (!panel.hasClass("show")) app.plugins.DynamicRouter.renderRecentRoutes();
				panel.collapse("toggle");
			});
			$("#dr-recent-routes-panel")
				.on("shown.bs.collapse", function() {
					$("#dr-recent-routes-btn").addClass("active").attr("aria-expanded", "true");
				})
				.on("hidden.bs.collapse", function() {
					$("#dr-recent-routes-btn").removeClass("active").attr("aria-expanded", "false");
				});
			$("#dr-recent-routes-list")
				.on("click", ".dr-recent-route", function() {
					app.plugins.DynamicRouter.selectedRecentRouteId = $(this).attr("data-route-id");
					app.plugins.DynamicRouter.renderRecentRoutes();
					$('#dr-recent-routes-list .dr-recent-route[data-route-id="' + app.plugins.DynamicRouter.selectedRecentRouteId + '"]').trigger("focus");
				})
				.on("dblclick", ".dr-recent-route", function() {
					app.plugins.DynamicRouter.useRecentRoute($(this).attr("data-route-id"));
				})
				.on("keydown", ".dr-recent-route", function(event) {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						$(this).trigger("click");
					}
				})
				.on("click", ".dr-recent-route-remove-btn", function(event) {
					event.stopPropagation();
					var routeId = $(this).closest(".dr-recent-route").attr("data-route-id");
					app.plugins.DynamicRouter.setRecentRoutes(app.plugins.DynamicRouter.getRecentRoutes().filter(function(route) {
						return route.id !== routeId;
					}));
					app.plugins.DynamicRouter.renderRecentRoutes();
				});
			$("#dr-recent-routes-clear-btn").click(function() {
				app.plugins.DynamicRouter.clearRecentRoutes();
			});
			$("#dr-use-recent-route-btn").click(function() {
				app.plugins.DynamicRouter.useRecentRoute(app.plugins.DynamicRouter.selectedRecentRouteId);
			});

			// Make the route points sortable (so user can change the order)
			$("#dr-route-points").sortable({
				update: function (event, ui) {
					app.plugins.DynamicRouter.findRoute();
				}
			});
			
			// Register Navigate Route button
			$("#dr-navigate-route-btn").click(function(){ 
				app.plugins.DynamicRouter.navigateRoute();
			});


			// Register send to select tool button
			$("#dr-add-route-to-select-btn").click(function(){ 
				var route = app.plugins.DynamicRouter.route;
				if (!route || !app.plugins.SelectTool) return;

				// Send route into Select Tool as a line geometry so shared line
				// distance settings are used by the standard line search flow.
				var routeLineFeature = new ol.Feature({
					geometry: route.getGeometry().clone()
				});
				app.plugins.SelectTool.drawPoint.getSource().clear();
				app.plugins.SelectTool.drawPolygon.getSource().clear();
				app.plugins.SelectTool.routePathLayer.getSource().clear();
				app.plugins.SelectTool.drawLine.getSource().clear();
				app.plugins.SelectTool.drawLine.getSource().addFeature(routeLineFeature);
				$("#st-search-distance-input").val(0.1);
				$("#st-lineString-search-distance-input").val(0.1);
				$("#st-maptool-distance-input").val(0.1);
				if (typeof app.plugins.SelectTool.setActiveMapGeometryTool === "function") {
					app.plugins.SelectTool.setActiveMapGeometryTool("LineString");
				}
				if (typeof app.plugins.SelectTool.syncMapToolboxSettings === "function") {
					app.plugins.SelectTool.syncMapToolboxSettings();
				}
				app.plugins.SelectTool.registerSearchRadius();
				$("#st-resultAccordian").empty();
				app.plugins.SelectTool.findFeatures();

				// Clear existing route path
				app.plugins.DynamicRouter.routePathLayer.getSource().clear();
		
				// Hide messages
				$("#dr-message").hide();
		
				// Clear summary
				app.plugins.DynamicRouter.summaryStatistics = {};
				app.plugins.DynamicRouter.updateSummary();

				// Activate the Select Tool tab
				activateSidebarTab(app.plugins.SelectTool.tabNav);
				setTimeout(() => {
					const $lineTab = $("#st-line-tab");
					if ($lineTab.length) {
						// Scroll the tab into view if needed
						$lineTab[0].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
						// Click the tab
						$lineTab.click();
					}
				}, 500);

				if (app.plugins.ImageTimelapse && app.plugins.ImageTimelapse.tabNav) {
					setTimeout(() => {
						activateSidebarTab(app.plugins.ImageTimelapse.tabNav);
					}, 900);
				}
				
			});

			const source = app.plugins.DynamicRouter.routePathLayer.getSource();
			//Add watcher to routePathLayer, if added route, show select tool, else hide
			if (source) {
			// When a feature is added
			source.on('addfeature', function (event) {
				if (app.plugins.SelectTool) {
					$(".dr-route-select-container").show();		
					}
			});

			// When a feature is removed
			source.on('removefeature', function (event) {
				if (app.plugins.SelectTool) {
					$(".dr-route-select-container").hide();		
					}
			});
			}


			// Log success
			logger("INFO", app.plugins.DynamicRouter.name + ": Plugin successfully loaded");
		}
			
		// Add the tab
		addSideBarTab(this.tabName, this.tabContentFile, callback);
	}
}