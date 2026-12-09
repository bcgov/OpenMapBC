class Measure {

	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "Measure";
		this.displayName = "Measure";
		this.wizardOption = "true";
		this.version = 1.0;
		this.author = "Steve Schmuland";
		this.pcfg = getPluginConfig(this.name);

		// Determine which measurement types are allowed from the plugin config.
		// type: "LineString" = distance only, "Polygon" = area only, anything else = both
		if (this.pcfg.type === "LineString" || this.pcfg.type === "Polygon") {
			this.allowedTypes = [this.pcfg.type];
		} else {
			this.allowedTypes = ["LineString", "Polygon"];
		}
		this.activeType = this.allowedTypes[0]; // the currently selected measure mode

		// Determine the zone position for the map control button
		this.zonePosition = (this.pcfg.zonePosition) ? this.pcfg.zonePosition : "top-right";

		// Supported units. perUnit = how many base units (m or m²) make up one of this unit.
		this.units = {
			LineString: {
				m:  { label: "Metres (m)",      suffix: "m",   perUnit: 1 },
				km: { label: "Kilometres (km)", suffix: "km",  perUnit: 1000 },
				ft: { label: "Feet (ft)",       suffix: "ft",  perUnit: 0.3048 },
				mi: { label: "Miles (mi)",      suffix: "mi",  perUnit: 1609.344 }
			},
			Polygon: {
				m2:  { label: "Square metres (m²)",     suffix: "m²",  perUnit: 1 },
				ha:  { label: "Hectares (ha)",          suffix: "ha",  perUnit: 10000 },
				km2: { label: "Square kilometres (km²)", suffix: "km²", perUnit: 1000000 },
				ac:  { label: "Acres (ac)",             suffix: "ac",  perUnit: 4046.8564224 }
			}
		};

		// Currently selected unit per measurement type (config override with fallback)
		this.selectedUnit = {
			LineString: (this.pcfg.defaultDistanceUnit && this.units.LineString[this.pcfg.defaultDistanceUnit]) ? this.pcfg.defaultDistanceUnit : "km",
			Polygon: (this.pcfg.defaultAreaUnit && this.units.Polygon[this.pcfg.defaultAreaUnit]) ? this.pcfg.defaultAreaUnit : "km2"
		};

		// Runtime state
		this.isOn = false;             // whether the tool is currently active
		this.draw = null;              // the active ol.interaction.Draw
		this.sketch = null;            // the feature currently being drawn
		this.measurements = [];        // completed measurements and their tooltip overlays
		this.liveTooltip = null;       // overlay showing the measurement while drawing
		this.liveTooltipElement = null;
		this.liveSegments = [];        // segment overlays for the active distance sketch
		this.hideSegmentLabels = false;
		this.snapEnabled = false;
		this.snapInteractions = [];
		this.snapSourceListeners = [];
		this.snapRequests = [];
		this.snapGeneration = 0;
		this.snapLayers = [];
		this.boundSnapRender = this.syncSnapLayers.bind(this, false);
		this.boundSnapMove = this.syncSnapLayers.bind(this, true);

		// Bound handler so it can be removed on deactivate
		this.boundKeyDown = this.onKeyDown.bind(this);

		// Source/layer holding the completed measurement geometries
		this.source = new ol.source.Vector();
		var completedStyle = new ol.style.Style({
			fill: new ol.style.Fill({ color: 'rgba(51, 153, 204, 0.2)' }),
			stroke: new ol.style.Stroke({ color: '#3399CC', width: 3 }),
			image: new ol.style.Circle({
				radius: 5,
				fill: new ol.style.Fill({ color: '#ffffff' }),
				stroke: new ol.style.Stroke({ color: '#3399CC', width: 2 })
			})
		});
		// Draw line vertices as points without modifying the measurement geometry.
		var lineVertices = function(feature) {
			var geometry = feature.getGeometry();
			return geometry instanceof ol.geom.LineString ? new ol.geom.MultiPoint(geometry.getCoordinates()) : null;
		};
		this.layer = new ol.layer.Vector({
			source: this.source,
			style: [completedStyle, new ol.style.Style({
				geometry: lineVertices,
				image: completedStyle.getImage()
			})]
		});
		// Keep measurements above managed map layers, including layers added later.
		this.layer.setZIndex(Infinity);
		app.map.addLayer(this.layer);

		// Style used for the sketch while actively drawing (dashed)
		var sketchStyle = new ol.style.Style({
			fill: new ol.style.Fill({
				color: 'rgba(255, 255, 255, 0.2)'
			}),
			stroke: new ol.style.Stroke({
				color: 'rgba(0, 0, 0, 0.5)',
				lineDash: [10, 10],
				width: 2
			}),
			image: new ol.style.Circle({
				radius: 5,
				stroke: new ol.style.Stroke({
					color: 'rgba(0, 0, 0, 0.7)'
				}),
				fill: new ol.style.Fill({
					color: 'rgba(255, 255, 255, 0.2)'
				})
			})
		});
		this.sketchStyle = [sketchStyle, new ol.style.Style({
			geometry: lineVertices,
			image: sketchStyle.getImage()
		})];

		this.addPlugin();
	}

	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the measure button map control and the floating panel
	 */
	addPlugin() {
		var self = this;

		// Add a custom style sheet
		$('head').append('<link rel="stylesheet" href="./application/plugins/Measure/style.css" type="text/css" />');

		// Load in the ruler button icon (the active state is shown by the orange highlight instead)
		this.iconSrc = '<img src="./application/plugins/Measure/img/ruler.svg" width="20" height="20">';

		// Create the Measure button
		this.button = document.createElement('button');
		this.button.id = "ms-measure-btn-inner";
		this.button.innerHTML = this.iconSrc;

		// Create the Measure button container div
		var element = document.createElement('div');
		element.title = "Measure";
		element.id = "ms-measure-btn";
		element.className = 'ms-measure-btn ol-control';
		element.appendChild(this.button);

		// Add the new control to the map using the addMapControl helper function
		addMapControl(element, this.zonePosition);

		// Build the floating panel and add it to the map's overlay container
		this.buildPanel();

		// Toggle the tool when the button is clicked
		$("#ms-measure-btn").click(function() {
			if (!self.isOn) {
				self.activate();
			} else {
				self.deactivate();
			}
		});

		// Log success
		logger("INFO", this.name + ": Plugin successfully loaded");
	}

	/**
	 * Function: buildPanel
	 * @param () none
	 * @returns () nothing
	 * Function that builds the floating measure panel (mode buttons, unit selector, actions)
	 */
	buildPanel() {
		var self = this;

		// Decide which side of the map the panel docks to based on the button zone
		var sideClass = (this.zonePosition.indexOf("left") > -1) ? "ms-panel-left" : "ms-panel-right";

		// Only render the mode switch when both measurement types are allowed
		var modeButtons = "";
		if (this.allowedTypes.length > 1) {
			modeButtons =
				'<div class="btn-group w-100 mb-2" role="group">' +
					'<button type="button" class="btn btn-sm btn-primary ms-mode-btn" data-type="LineString">Distance</button>' +
					'<button type="button" class="btn btn-sm btn-outline-primary ms-mode-btn" data-type="Polygon">Area</button>' +
				'</div>';
		}

		// Assemble the panel markup
		var panelHtml =
			'<div id="ms-panel" class="ms-panel ' + sideClass + '" style="display: none;">' +
				'<div class="ms-panel-header">' +
					'<span class="ms-panel-title"><img src="./application/plugins/Measure/img/ruler.svg" class="ms-title-icon" width="18" height="18"> Measure</span>' +
					'<button type="button" class="btn-close btn-close-sm ms-panel-close" title="Close"></button>' +
				'</div>' +
				'<div class="ms-panel-body">' +
					modeButtons +
					'<label for="ms-unit-select" class="form-label mb-1">Units</label>' +
					'<select id="ms-unit-select" class="form-select form-select-sm mb-2"></select>' +
					'<div class="form-check form-switch mb-2">' +
						'<input class="form-check-input" type="checkbox" id="ms-snap-toggle">' +
						'<label class="form-check-label" for="ms-snap-toggle">Snap to visible features</label>' +
					'</div>' +
					'<div class="ms-panel-hint ms-snap-status" role="status" aria-live="polite"></div>' +
					'<div class="form-check form-switch mb-2">' +
						'<input class="form-check-input" type="checkbox" id="ms-hide-segments-toggle">' +
						'<label class="form-check-label" for="ms-hide-segments-toggle">Hide segment distances</label>' +
					'</div>' +
					'<div class="ms-panel-hint">Click on the map to start measuring. Double click to finish.</div>' +
					'<div class="d-flex gap-2 mt-2">' +
						'<button type="button" id="ms-undo-btn" class="btn btn-sm btn-outline-secondary flex-fill" title="Remove the last vertex"><span class="oi oi-action-undo"></span> Undo</button>' +
						'<button type="button" id="ms-clear-btn" class="btn btn-sm btn-outline-danger flex-fill" title="Remove all measurements"><span class="oi oi-trash"></span> Clear all</button>' +
					'</div>' +
				'</div>' +
			'</div>';

		// Append the panel inside the map's stop-event container so clicks don't hit the map
		var host = app.map.getTargetElement().querySelector(".ol-overlaycontainer-stopevent");
		this.panel = $(panelHtml).appendTo(host);

		// Reserve space for both control stacks on the panel's side of the map.
		var side = (this.zonePosition.indexOf("left") > -1) ? "left" : "right";
		var zones = host.querySelectorAll(".ombc-control-zone-top-" + side + ", .ombc-control-zone-bottom-" + side);
		var updatePanelInset = function() {
			var hostRect = host.getBoundingClientRect();
			var inset = 0;
			zones.forEach(function(zone) {
				var rect = zone.getBoundingClientRect();
				if (!rect.width || !rect.height) return;
				inset = Math.max(inset, side === "right" ? hostRect.right - rect.left : rect.right - hostRect.left);
			});
			self.panel[0].style.setProperty("--ms-control-inset", (Math.max(0, inset) + 8) + "px");
		};
		this.updatePanelInset = updatePanelInset;
		if (typeof ResizeObserver !== "undefined") {
			this.panelResizeObserver = new ResizeObserver(updatePanelInset);
			this.panelResizeObserver.observe(host);
			zones.forEach(function(zone) { self.panelResizeObserver.observe(zone); });
		} else {
			window.addEventListener("resize", updatePanelInset);
		}

		// Populate the unit dropdown for the initial mode
		this.populateUnitOptions();

		// Panel events: close, mode, units, snapping, segment labels, undo, clear all
		this.panel.on("click", ".ms-panel-close", function() {
			self.deactivate();
		});
		this.panel.on("click", ".ms-mode-btn", function() {
			self.setType($(this).data("type"));
		});
		this.panel.on("change", "#ms-unit-select", function() {
			self.selectedUnit[self.activeType] = $(this).val();
			self.refreshLabels();
		});
		this.panel.on("change", "#ms-snap-toggle", function() {
			self.snapEnabled = this.checked;
			if (self.snapEnabled) self.startSnapping();
			else self.stopSnapping();
		});
		this.panel.on("change", "#ms-hide-segments-toggle", function() {
			self.hideSegmentLabels = this.checked;
			// Update both the current sketch and all completed measurements.
			var updateVisibility = function(segment) { segment.element.hidden = self.hideSegmentLabels; };
			self.liveSegments.forEach(updateVisibility);
			self.measurements.forEach(function(record) { record.segments.forEach(updateVisibility); });
		});
		this.panel.on("click", "#ms-undo-btn", function() {
			// Remove the last vertex from the sketch currently being drawn
			if (self.draw) self.draw.removeLastPoint();
		});
		this.panel.on("click", "#ms-clear-btn", function() {
			self.clearAll();
		});
	}

	/**
	 * Function: populateUnitOptions
	 * @param () none
	 * @returns () nothing
	 * Function that fills the unit dropdown with options for the active measure type
	 */
	populateUnitOptions() {
		var select = this.panel.find("#ms-unit-select");
		select.empty();
		var unitSet = this.units[this.activeType];
		var selected = this.selectedUnit[this.activeType];
		$.each(unitSet, function(key, unit) {
			select.append($("<option></option>").attr("value", key).prop("selected", key === selected).text(unit.label));
		});
	}

	/**
	 * Function: activate
	 * @param () none
	 * @returns () nothing
	 * Function that turns the measure tool on (shows panel, adds interaction/tooltips)
	 */
	activate() {
		this.isOn = true;
		// Highlight the map button orange while the tool is active (matches other tools)
		$("#ms-measure-btn").addClass("active");
		this.panel.show();
		this.updatePanelInset();

		// Live measurement tooltip + draw interaction
		this.createLiveTooltip();
		this.addInteraction();

		// Keyboard shortcuts used while measuring
		document.addEventListener('keydown', this.boundKeyDown);
	}

	/**
	 * Function: deactivate
	 * @param () none
	 * @returns () nothing
	 * Function that turns the measure tool off. Completed measurements are kept
	 * on the map until cleared individually or with "Clear all".
	 */
	deactivate() {
		this.isOn = false;
		// Remove the active (orange) highlight from the map button
		$("#ms-measure-btn").removeClass("active");
		this.panel.hide();

		// Abort any in-progress sketch and remove the draw interaction
		this.removeInteraction();

		// Remove the transient live tooltip
		if (this.liveTooltip) { app.map.removeOverlay(this.liveTooltip); this.liveTooltip = null; this.liveTooltipElement = null; }

		// Detach keyboard listener
		document.removeEventListener('keydown', this.boundKeyDown);
	}

	/**
	 * Function: setType
	 * @param (string) type - "LineString" or "Polygon"
	 * @returns () nothing
	 * Function that switches the active measure mode and rebuilds the interaction
	 */
	setType(type) {
		if (type === this.activeType) return;
		this.activeType = type;

		// Update the mode button styling (primary = active)
		this.panel.find(".ms-mode-btn").each(function() {
			var isActive = $(this).data("type") === type;
			$(this).toggleClass("btn-primary", isActive).toggleClass("btn-outline-primary", !isActive);
		});

		// Swap the unit dropdown to the units for this mode
		this.populateUnitOptions();

		// Restart the draw interaction with the new geometry type
		this.removeInteraction();
		this.createLiveTooltip();
		this.addInteraction();
	}

	/**
	 * Function: addInteraction
	 * @param () none
	 * @returns () nothing
	 * Function that creates the draw interaction for the active measure type
	 * Based on https://openlayers.org/en/latest/examples/measure.html
	 */
	addInteraction() {
		var self = this;

		this.draw = new ol.interaction.Draw({
			source: this.source,
			type: this.activeType,
			style: this.sketchStyle
		});
		app.map.addInteraction(this.draw);
		if (this.snapEnabled) this.startSnapping();

		var changeListener = null;

		// While drawing, update the live tooltip with the current measurement
		this.draw.on('drawstart', function(evt) {
			self.sketch = evt.feature;
			var tooltipCoord = evt.coordinate;

			changeListener = self.sketch.getGeometry().on('change', function(evt) {
				var geom = evt.target;
				var output;
				if (geom instanceof ol.geom.Polygon) {
					output = self.formatArea(geom);
					tooltipCoord = geom.getInteriorPoint().getCoordinates();
				} else if (geom instanceof ol.geom.LineString) {
					output = self.formatLength(geom);
					tooltipCoord = geom.getLastCoordinate();
					self.updateSegmentLabels(geom, self.liveSegments);
				}
				self.liveTooltipElement.innerHTML = output;
				self.liveTooltip.setPosition(tooltipCoord);
			});
		});

		// When drawing completes, keep the measurement and make its tooltip static
		this.draw.on('drawend', function(evt) {
			self.finalizeMeasurement(evt.feature);
			self.sketch = null;
			if (changeListener) ol.Observable.unByKey(changeListener);
			// Create a fresh live tooltip for the next measurement
			self.createLiveTooltip();
		});

		// If drawing is aborted (e.g. Escape), reset the live tooltip
		this.draw.on('drawabort', function() {
			self.sketch = null;
			if (changeListener) ol.Observable.unByKey(changeListener);
			if (self.liveTooltip) self.liveTooltip.setPosition(undefined);
			self.removeSegmentLabels(self.liveSegments);
		});
	}

	/**
	 * Function: removeInteraction
	 * @param () none
	 * @returns () nothing
	 * Function that aborts any in-progress sketch and removes the draw interaction
	 */
	removeInteraction() {
		this.stopSnapping();
		if (this.draw) {
			this.draw.abortDrawing();
			app.map.removeInteraction(this.draw);
			this.draw = null;
		}
		this.sketch = null;
		this.removeSegmentLabels(this.liveSegments);
	}

	/**
	 * Start snapping after Draw so the snapped coordinate reaches the drawing interaction.
	 */
	startSnapping() {
		if (!this.draw) return;
		app.map.on('postrender', this.boundSnapRender);
		app.map.on('moveend', this.boundSnapMove);
		this.syncSnapLayers(true);
	}

	/**
	 * Remove snap interactions, requests, and map listeners without changing the toggle.
	 */
	stopSnapping() {
		this.snapGeneration++;
		app.map.un('postrender', this.boundSnapRender);
		app.map.un('moveend', this.boundSnapMove);
		this.snapRequests.forEach(function(request) { request.abort(); });
		this.snapRequests = [];
		this.snapSourceListeners.forEach(function(key) { ol.Observable.unByKey(key); });
		this.snapSourceListeners = [];
		this.snapInteractions.forEach(function(interaction) { app.map.removeInteraction(interaction); });
		this.snapInteractions = [];
		this.snapLayers = [];
		if (this.panel) this.panel.find(".ms-snap-status").text("");
	}

	/**
	 * Rebuild snap targets when visible layers change or the map extent moves.
	 */
	syncSnapLayers(force) {
		if (!this.snapEnabled || !this.draw) return;
		var self = this;
		var view = app.map.getView();
		var resolution = view.getResolution();
		var zoom = view.getZoom();
		var layers = [];
		app.map.getLayerGroup().getLayerStatesArray().forEach(function(state) {
			var layer = state.layer;
			var source = layer.getSource();
			if (!state.visible || state.opacity === 0 || resolution < state.minResolution ||
				resolution >= state.maxResolution || zoom <= state.minZoom || zoom > state.maxZoom || !source) return;
			if (source instanceof ol.source.Vector) {
				layers.push({ layer: layer, source: source, params: "" });
			} else if (source instanceof ol.source.VectorTile) {
				layers.push({ layer: layer, source: source, params: "vector-tile" });
			} else if (source instanceof ol.source.TileWMS || source instanceof ol.source.ImageWMS) {
				layers.push({ layer: layer, source: source, params: JSON.stringify(source.getParams()) });
			}
		});
		var unchanged = layers.length === this.snapLayers.length && layers.every(function(item, index) {
			var previous = self.snapLayers[index];
			return item.layer === previous.layer && item.source === previous.source && item.params === previous.params;
		});
		if (!force && unchanged) return;

		// Invalidate outstanding responses before rebuilding the visible target set.
		this.snapGeneration++;
		var generation = this.snapGeneration;
		this.snapRequests.forEach(function(request) { request.abort(); });
		this.snapRequests = [];
		this.snapSourceListeners.forEach(function(key) { ol.Observable.unByKey(key); });
		this.snapSourceListeners = [];
		this.snapInteractions.forEach(function(interaction) { app.map.removeInteraction(interaction); });
		this.snapInteractions = [];
		this.snapLayers = layers;
		var snapFeatures = new ol.Collection();
		var sources = [];
		var wmsLayers = [];
		var hasVectorTiles = false;
		layers.forEach(function(item) {
			if (item.source instanceof ol.source.Vector) {
				if (sources.indexOf(item.source) === -1) sources.push(item.source);
			} else if (item.source instanceof ol.source.VectorTile) {
				hasVectorTiles = true;
			} else {
				wmsLayers.push(item);
			}
		});
		// Share one snap index so the closest target wins even across different layers.
		var references = new Map();
		sources.forEach(function(source) {
			var sourceFeatures = new Set();
			var addFeature = function(feature) {
				if (sourceFeatures.has(feature)) return;
				sourceFeatures.add(feature);
				var count = references.get(feature) || 0;
				references.set(feature, count + 1);
				if (!count) snapFeatures.push(feature);
			};
			var removeFeature = function(feature) {
				if (!sourceFeatures.delete(feature)) return;
				var count = references.get(feature) - 1;
				if (count) references.set(feature, count);
				else { references.delete(feature); snapFeatures.remove(feature); }
			};
			source.getFeatures().forEach(addFeature);
			self.snapSourceListeners.push(source.on('addfeature', function(event) { addFeature(event.feature); }));
			self.snapSourceListeners.push(source.on('removefeature', function(event) { removeFeature(event.feature); }));
			self.snapSourceListeners.push(source.on('clear', function() { sourceFeatures.forEach(removeFeature); }));
		});
		if (sources.length || wmsLayers.length) {
			var snap = new ol.interaction.Snap({ features: snapFeatures });
			this.snapInteractions.push(snap);
			app.map.addInteraction(snap);
		}

		var pending = wmsLayers.length;
		var warnings = [];
		if (hasVectorTiles) warnings.push("Vector tile features cannot be snapped.");
		var status = function() {
			if (generation !== self.snapGeneration) return;
			self.panel.find(".ms-snap-status").text(pending ? "Loading snap features..." : warnings.join(" "));
		};
		status();
		if (!pending) return;
		var projection = view.getProjection();
		var extent = ol.proj.transformExtent(view.calculateExtent(app.map.getSize()), projection, "EPSG:4326");
		wmsLayers.forEach(function(item) {
			var source = item.source;
			var params = source.getParams();
			var urls = source instanceof ol.source.TileWMS ? source.getUrls() : null;
			var url = urls ? urls[0] : source instanceof ol.source.ImageWMS ? source.getUrl() : null;
			var title = item.layer.get("title") || params.LAYERS || "WMS layer";
			var failed = function(reason) {
				warnings.push("Snap unavailable for " + title + ".");
				logger("WARNING", "Measure: Could not load snap features for " + title + " - " + reason);
			};
			if (!url || !params.LAYERS) {
				failed("missing WMS URL or layer name");
				pending--;
				status();
				return;
			}
			var data = {
				service: "WFS", version: "1.1.0", request: "GetFeature",
				typeNames: params.LAYERS, outputFormat: "application/json", maxFeatures: 1000,
				srsName: projection.getCode(), bbox: extent.join(",") + ",EPSG:4326"
			};
			if (params.CQL_FILTER) data.CQL_FILTER = params.CQL_FILTER;
			if (params.FILTER) data.FILTER = params.FILTER;
			var request = $.ajax({
				type: "GET", url: url.replace(/\/(?:ows|wms)(?=\/?$|\?)/i, "/wfs"),
				timeout: 10000, dataType: "json", data: data,
				xhrFields: { withCredentials: !!item.layer.get("withCredentials") }
			});
			self.snapRequests.push(request);
			request.done(function(response) {
				if (generation !== self.snapGeneration) return;
				try {
					var features = new ol.format.GeoJSON().readFeatures(response, {
						dataProjection: projection, featureProjection: projection
					});
					features.forEach(function(feature) { snapFeatures.push(feature); });
					if (features.length >= 1000) warnings.push("Snap targets may be limited for " + title + "; zoom in.");
				} catch (error) {
					failed(error.message);
				}
			}).fail(function(xhr, state, error) {
				if (generation === self.snapGeneration) failed(error || state);
			}).always(function() {
				if (generation !== self.snapGeneration) return;
				pending--;
				status();
			});
		});
	}

	/**
	 * Function: finalizeMeasurement
	 * @param (object) feature - the drawn ol.Feature
	 * @returns () nothing
	 * Function that converts the live tooltip into a static tooltip with
	 * copy-to-clipboard and delete buttons, and records the measurement
	 */
	finalizeMeasurement(feature) {
		var self = this;
		var geom = feature.getGeometry();
		var geomType = geom.getType();
		var value = (geomType === "Polygon") ? this.formatArea(geom) : this.formatLength(geom);
		var position = (geomType === "Polygon") ? geom.getInteriorPoint().getCoordinates() : geom.getLastCoordinate();

		// Build the static tooltip element (value + copy + delete)
		var element = document.createElement('div');
		element.className = 'ms-tooltip ms-tooltip-static';
		element.innerHTML =
			'<span class="ms-value">' + value + '</span>' +
			'<button type="button" class="ms-tooltip-btn ms-copy" title="Copy to clipboard"><span class="oi oi-clipboard"></span></button>' +
			'<button type="button" class="ms-tooltip-btn ms-delete" title="Remove this measurement"><span class="oi oi-x"></span></button>';

		var overlay = new ol.Overlay({
			element: element,
			offset: [0, -7],
			positioning: 'bottom-center',
			stopEvent: true, // allow clicking the tooltip buttons without hitting the map
			insertFirst: false
		});
		overlay.setPosition(position);
		app.map.addOverlay(overlay);

		// Track the measurement so it can be re-labelled, copied or removed later
		// Transfer the live segment labels to the completed measurement.
		if (geomType === "LineString") this.updateSegmentLabels(geom, this.liveSegments);
		var record = { feature: feature, overlay: overlay, element: element, geomType: geomType, segments: this.liveSegments };
		this.liveSegments = [];
		this.measurements.push(record);

		// Repurpose the live tooltip element: hide it until the next draw
		if (this.liveTooltip) this.liveTooltip.setPosition(undefined);

		// Copy the measurement value to the clipboard
		$(element).find(".ms-copy").on("click", function() {
			self.copyToClipboard($(element).find(".ms-value").text(), $(this));
		});

		// Remove this individual measurement
		$(element).find(".ms-delete").on("click", function() {
			self.removeMeasurement(record);
		});
	}

	/**
	 * Function: removeMeasurement
	 * @param (object) record - a measurement record {feature, overlay, element, geomType}
	 * @returns () nothing
	 * Function that removes a single measurement from the map
	 */
	removeMeasurement(record) {
		this.source.removeFeature(record.feature);
		app.map.removeOverlay(record.overlay);
		this.removeSegmentLabels(record.segments);
		var index = this.measurements.indexOf(record);
		if (index > -1) this.measurements.splice(index, 1);
	}

	/**
	 * Function: clearAll
	 * @param () none
	 * @returns () nothing
	 * Function that removes all measurements (features and tooltips) from the map
	 */
	clearAll() {
		var self = this;
		$.each(this.measurements, function(index, record) {
			app.map.removeOverlay(record.overlay);
			self.removeSegmentLabels(record.segments);
		});
		this.measurements = [];
		this.source.clear();
	}

	/**
	 * Function: refreshLabels
	 * @param () none
	 * @returns () nothing
	 * Function that recomputes all measurement tooltips after a unit change
	 */
	refreshLabels() {
		var self = this;
		$.each(this.measurements, function(index, record) {
			var geom = record.feature.getGeometry();
			var value = (record.geomType === "Polygon") ? self.formatArea(geom) : self.formatLength(geom);
			$(record.element).find(".ms-value").text(value);
			if (record.geomType === "LineString") self.updateSegmentLabels(geom, record.segments);
		});

		// Also refresh the live tooltip if a sketch is in progress
		if (this.sketch) {
			var geom = this.sketch.getGeometry();
			this.liveTooltipElement.innerHTML = (geom instanceof ol.geom.Polygon) ? this.formatArea(geom) : this.formatLength(geom);
			if (geom instanceof ol.geom.LineString) this.updateSegmentLabels(geom, this.liveSegments);
		}
	}

	/**
	 * Update midpoint labels for each nonzero segment using the selected distance unit.
	 */
	updateSegmentLabels(line, segments) {
		var coordinates = line.getCoordinates();
		var count = 0;
		for (var i = 1; i < coordinates.length; i++) {
			var start = coordinates[i - 1];
			var end = coordinates[i];
			if (start[0] === end[0] && start[1] === end[1]) continue;

			// Reuse overlays so moving the pointer or undoing vertices does not leak them.
			var segment = new ol.geom.LineString([start, end]);
			if (!segments[count]) {
				var element = document.createElement('div');
				element.className = 'ms-tooltip ms-tooltip-segment';
				element.hidden = this.hideSegmentLabels;
				var overlay = new ol.Overlay({
					element: element,
					positioning: 'center-center',
					stopEvent: false,
					insertFirst: false
				});
				app.map.addOverlay(overlay);
				segments.push({ overlay: overlay, element: element });
			}
			segments[count].element.textContent = this.formatLength(segment);
			segments[count].overlay.setPosition(segment.getCoordinateAt(0.5));
			count++;
		}
		while (segments.length > count) app.map.removeOverlay(segments.pop().overlay);
	}

	/**
	 * Remove all segment overlays belonging to a sketch or measurement.
	 */
	removeSegmentLabels(segments) {
		while (segments.length) app.map.removeOverlay(segments.pop().overlay);
	}

	/**
	 * Function: formatLength
	 * @param (object) line - the ol.geom.LineString
	 * @returns (string) the formatted length in the selected unit
	 * Function that formats a line length using the selected distance unit
	 */
	formatLength(line) {
		var metres = ol.sphere.getLength(line); // geodesic length in metres (EPSG:3857 default)
		var unit = this.units.LineString[this.selectedUnit.LineString];
		return this.formatNumber(metres / unit.perUnit) + " " + unit.suffix;
	}

	/**
	 * Function: formatArea
	 * @param (object) polygon - the ol.geom.Polygon
	 * @returns (string) the formatted area in the selected unit
	 * Function that formats a polygon area using the selected area unit
	 */
	formatArea(polygon) {
		var metresSq = ol.sphere.getArea(polygon); // geodesic area in m² (EPSG:3857 default)
		var unit = this.units.Polygon[this.selectedUnit.Polygon];
		return this.formatNumber(metresSq / unit.perUnit) + " " + unit.suffix;
	}

	/**
	 * Function: formatNumber
	 * @param (number) value
	 * @returns (string) the value rounded to 2 decimals with thousands separators
	 * Function that formats a measurement value for display
	 */
	formatNumber(value) {
		return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
	}

	/**
	 * Function: copyToClipboard
	 * @param (string) text - the text to copy
	 * @param (object) feedbackTarget - jQuery element to flash "Copied!" feedback on
	 * @returns () nothing
	 * Function that copies a measurement result to the clipboard
	 */
	copyToClipboard(text, feedbackTarget) {
		// Show a brief visual confirmation on the copy button
		var showFeedback = function() {
			var original = feedbackTarget.html();
			feedbackTarget.html('<span class="oi oi-check"></span>');
			setTimeout(function() { feedbackTarget.html(original); }, 1200);
		};

		// Fallback for non-secure contexts where navigator.clipboard is unavailable
		var fallbackCopy = function() {
			var textarea = document.createElement("textarea");
			textarea.value = text;
			textarea.style.position = "fixed";
			textarea.style.opacity = "0";
			document.body.appendChild(textarea);
			textarea.select();
			try {
				document.execCommand("copy");
				showFeedback();
			} catch (e) {
				logger("WARNING", "Measure: Unable to copy to clipboard");
			}
			document.body.removeChild(textarea);
		};

		if (navigator.clipboard && window.isSecureContext) {
			navigator.clipboard.writeText(text).then(showFeedback).catch(fallbackCopy);
		} else {
			fallbackCopy();
		}
	}

	/**
	 * Function: createLiveTooltip
	 * @param () none
	 * @returns () nothing
	 * Function that creates the live measurement tooltip overlay used while drawing
	 */
	createLiveTooltip() {
		if (this.liveTooltip) app.map.removeOverlay(this.liveTooltip);
		this.liveTooltipElement = document.createElement('div');
		this.liveTooltipElement.className = 'ms-tooltip ms-tooltip-live';
		this.liveTooltip = new ol.Overlay({
			element: this.liveTooltipElement,
			offset: [0, -15],
			positioning: 'bottom-center',
			stopEvent: false,
			insertFirst: false
		});
		app.map.addOverlay(this.liveTooltip);
	}

	/**
	 * Function: onKeyDown
	 * @param (object) evt - the keydown event
	 * @returns () nothing
	 * Function that handles keyboard shortcuts while measuring
	 * (Escape aborts the current sketch, Backspace removes the last vertex)
	 */
	onKeyDown(evt) {
		if (!this.draw) return;
		// Ignore key presses while typing in form fields
		if ($(evt.target).is("input, select, textarea")) return;

		if (evt.key === "Escape") {
			this.draw.abortDrawing();
		} else if (evt.key === "Backspace" && this.sketch) {
			evt.preventDefault();
			this.draw.removeLastPoint();
		}
	}
}
