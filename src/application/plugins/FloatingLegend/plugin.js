class FloatingLegend {
	
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "FloatingLegend";
		this.version = 1.1;
		this.author = "Jas Dhaul";
		this.featureTemplateFile = "application/plugins/FloatingLegend/feature-template.html";
		this.featureTemplate = "";
		this.pcfg = getPluginConfig(this.name);
		this.zonePosition = (this.pcfg.zonePosition) ? this.pcfg.zonePosition : "bottom-left";
		this.refreshTimerId = null;
		this.refreshCounter = 0;
		this.lastSignature = null;
		this.legendSpinner = null;
		this.boundLayerIds = {};
		this.boundSourceIds = {};
		this.collapsedLayers = new Set();
		this.addPlugin();
	}

	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {
		
		/**
		 * Function: isLegendOpen
		 * @param () none
		 * @returns (boolean) whether the legend window is currently open
		 */
		function isLegendOpen() {
			return $("#fl-legend-container").css("display") == "flex";
		}

		/**
		* Function: showLegendSpinner
 		* @param () none
 		* @returns () nothing
 		* Function that shows the legend spinner
 		*/
		function showLegendSpinner() {
			
			// Don't show legend spinner if legend is not open
			if (!isLegendOpen()) {return};

			if (app.plugins.FloatingLegend.legendSpinner) {
				app.plugins.FloatingLegend.legendSpinner.spin($("#fl-legend-body")[0]);
			} else {
				app.plugins.FloatingLegend.legendSpinner = new Spinner(app.spinnerOptionsMedium).spin($("#fl-legend-body")[0]);
			}
			
		}
		
		/**
 		* Function: hideLegendSpinner
 		* @param () none
 		* @returns () nothing
 		* Function that hides the Legend spinner
 		*/
		function hideLegendSpinner() {
			if (app.plugins.FloatingLegend.legendSpinner) app.plugins.FloatingLegend.legendSpinner.stop();
		}

		/**
		 * Function: lockUnlock
		 * @param () none
		 * @returns () nothing
		 * Function to lock/unlock floating window from being respawned in it's default location and size
	 	*/
		function lockUnlock() {
			if ($("#fl-legend-container").data("window-state") == "unlocked") {
				$("#fl-legend-container .fl-lock-btn span").removeClass("oi-lock-unlocked").addClass("oi-lock-locked").addClass("fl-lock-btn-locked");
				$("#fl-legend-container").data("window-state", "locked");
				$("#fl-legend-container .fl-lock-btn").attr("aria-pressed", "true");
			} else {
				$("#fl-legend-container .fl-lock-btn span").removeClass("oi-lock-locked").removeClass("fl-lock-btn-locked").addClass("oi-lock-unlocked");
				$("#fl-legend-container").data("window-state", "unlocked");
				$("#fl-legend-container .fl-lock-btn").attr("aria-pressed", "false");
			}
		}

		/**
		 * Function: getRawSource
		 * @param (object) layer
		 * @returns (object) the layer source (unwrapped if clustered)
		 */
		function getRawSource(layer) {
			var source = layer.getSource();
			if (source instanceof ol.source.Cluster) source = source.getSource();
			return source;
		}

		/**
		 * Function: getVisibleOverlayLayers
		 * @param () none
		 * @returns (array) the visible overlay layers, topmost first
		 * Collects visible overlay layers, honouring the configured filteredLayers
		 * list, ordered by stacking order (zIndex) to match the layer controller.
		 */
		function getVisibleOverlayLayers() {
			const filteredLayers = app.plugins.FloatingLegend.pcfg.filteredLayers || [];
			const filterLayers = filteredLayers.length != 0;
			const visibleLayers = [];
			app.map.getLayers().getArray().forEach(function(layer) {
				if (layer.get("type") == "overlay" && layer.get("visible")){
					if (!filterLayers || filteredLayers.indexOf(layer.get("title")) >= 0){
						visibleLayers.push(layer);
					}
				}
			});
			visibleLayers.sort(function(a, b) {
				return (b.getZIndex() || 0) - (a.getZIndex() || 0);
			});
			return visibleLayers;
		}

		/**
		 * Function: resolveLegendUrl
		 * @param (object) layer
		 * @returns (string|null) the legend image URL for the layer, or null
		 * Resolves the legend URL using the same priority as the LayerController
		 * and Print plugins: an explicit "legendImageUrl" property, then a WMS
		 * GetLegendGraphic request that includes the layer's currently active
		 * STYLES parameter (so styles picked in the layer adder or changed in the
		 * layer properties dialog are reflected), then the "wmsLegend" fallback.
		 */
		function resolveLegendUrl(layer) {
			if (layer.get("legendImageUrl")) return layer.get("legendImageUrl");

			var source = getRawSource(layer);
			if (!source) return null;

			if (typeof source.getLegendUrl === "function") {
				var params = (typeof source.getParams === "function") ? source.getParams() : {};
				var legendUrl = source.getLegendUrl(
					app.map.getView().getResolution(),
					{
						legend_options: "fontName:Arial;fontAntiAliasing:true;fontColor:0x000033;fontSize:7;dpi:140",
						STYLE: params.STYLES || ""
					}
				);
				if (legendUrl) return legendUrl;
			}

			// GeoServer WMS legend fallback for vector layers that advertise one
			if (layer.get("wmsLegend") && source.layerUrl && source.layerNamespace && source.layerName) {
				try {
					var url = new URL(source.layerUrl, document.baseURI);
					var wmsParams = {
						SERVICE: "WMS",
						REQUEST: "GetLegendGraphic",
						FORMAT: "image/png",
						LAYER: source.layerNamespace + ":" + source.layerName,
						SCALE: app.map.getView().getResolution(),
						LEGEND_OPTIONS: "fontName:Arial;fontAntiAliasing:true;fontColor:0x000033;fontSize:7;dpi:140"
					};
					// Replace request parameters without losing authentication or other URL options
					Array.from(url.searchParams.keys()).forEach(function(key) {
						if (Object.keys(wmsParams).indexOf(key.toUpperCase()) >= 0) url.searchParams.delete(key);
					});
					Object.keys(wmsParams).forEach(function(key) {
						url.searchParams.set(key, wmsParams[key]);
					});
					return url.href;
				} catch (error) {
					return null;
				}
			}

			return null;
		}

		/**
		 * Function: makeSampleGeometry
		 * @param (string) geometryType ("Point", "LineString" or "Polygon")
		 * @param (number) size of the swatch canvas in pixels
		 * @returns (object) an ol.geom geometry positioned within the swatch
		 */
		function makeSampleGeometry(geometryType, size) {
			const inset = 3;
			if (geometryType == "Point") return new ol.geom.Point([size / 2, size / 2]);
			if (geometryType == "LineString") return new ol.geom.LineString([[inset, size - inset], [size - inset, inset]]);
			return new ol.geom.Polygon([[
				[inset, inset],
				[size - inset, inset],
				[size - inset, size - inset],
				[inset, size - inset],
				[inset, inset]
			]]);
		}

		/**
		 * Function: renderSwatchSymbol
		 * @param (object) layer
		 * @param (string) geometryType ("Point", "LineString" or "Polygon")
		 * @returns (object|null) a DOM element depicting the layer's style for that geometry
		 * Renders a small swatch using the layer's *current* style (via its style
		 * function), so changes made in the layer properties styler show up here.
		 */
		function renderSwatchSymbol(layer, geometryType) {
			const size = 18;
			try {
				const styleFunction = layer.getStyleFunction();
				if (!styleFunction) return null;
				const feature = new ol.Feature(makeSampleGeometry(geometryType, size));
				let styles = styleFunction(feature, app.map.getView().getResolution());
				if (!styles) return null;
				if (!Array.isArray(styles)) styles = [styles];

				// Icon-based point styles: show the icon image directly (handles async image loading)
				if (geometryType == "Point") {
					for (const style of styles) {
						const imageStyle = (style && style.getImage) ? style.getImage() : null;
						if (imageStyle instanceof ol.style.Icon && imageStyle.getSrc()) {
							const iconElement = new Image(14, 14);
							iconElement.className = "fl-legend-swatch";
							iconElement.src = imageStyle.getSrc();
							return iconElement;
						}
					}
				}

				// Everything else renders synchronously onto a small canvas
				const canvas = document.createElement("canvas");
				canvas.className = "fl-legend-swatch";
				const vectorContext = ol.render.toContext(canvas.getContext("2d"), { size: [size, size], pixelRatio: 1 });
				let drewSomething = false;
				styles.forEach(function(style) {
					if (!style) return;
					if (geometryType == "Point" && !style.getImage()) return;
					vectorContext.setStyle(style);
					vectorContext.drawGeometry(feature.getGeometry());
					drewSomething = true;
				});
				return drewSomething ? canvas : null;
			} catch (error) {
				return null;
			}
		}

		/**
		 * Function: createVectorLegendRows
		 * @param (object) layer
		 * @returns (array|null) swatch row elements for each geometry type in the layer
		 */
		function createVectorLegendRows(layer) {
			const source = getRawSource(layer);
			if (!source || typeof source.getFeatures !== "function") return null;

			// Determine which geometry types are present in the layer
			const geometryTypes = [];
			source.getFeatures().forEach(function(feature) {
				const geometry = feature.getGeometry();
				if (!geometry) return;
				const type = geometry.getType().replace("Multi", "");
				if (["Point", "LineString", "Polygon"].indexOf(type) >= 0 && geometryTypes.indexOf(type) < 0) {
					geometryTypes.push(type);
				}
			});

			const rows = [];
			geometryTypes.forEach(function(geometryType) {
				const symbolElement = renderSwatchSymbol(layer, geometryType);
				if (!symbolElement) return;
				const rowElement = document.createElement("div");
				rowElement.className = "fl-legend-swatch-row";
				rowElement.appendChild(symbolElement);
				rows.push(rowElement);
			});
			return rows.length > 0 ? rows : null;
		}

		/**
		 * Function: appendLegendContent
		 * @param (array) visibleLayers
		 * @returns (promise) resolves when all legend entries have loaded (or failed)
		 * This function loads in the legend images/swatches and appends the content
		 * to the legend body container
		*/
		async function appendLegendContent(visibleLayers){

			const promiseArray = [];
			let previousGroup = "";

			visibleLayers.forEach(function(layer) {

				const group = layer.get("group") || "";
				if (group && group !== previousGroup) {
					const groupElement = document.createElement("h5");
					groupElement.className = "fl-legend-group";
					groupElement.textContent = group;
					$("#fl-legend-body").append(groupElement);
				}
				previousGroup = group;

				const layerId = ol.util.getUid(layer);
				const containerElement = document.createElement("details");
				const textElement = document.createElement("summary");
				const symbolsElement = document.createElement("div");
				containerElement.className = "fl-legend-image-container";
				containerElement.dataset.layerId = layerId;
				containerElement.open = !app.plugins.FloatingLegend.collapsedLayers.has(layerId);
				textElement.className = "fl-legend-body-text";
				textElement.textContent = layer.get("title");
				textElement.title = layer.get("title");
				symbolsElement.className = "fl-legend-symbols";
				containerElement.appendChild(textElement);
				containerElement.appendChild(symbolsElement);
				containerElement.addEventListener("toggle", function() {
					if (!containerElement.isConnected) return;
					if (containerElement.open) {
						app.plugins.FloatingLegend.collapsedLayers.delete(layerId);
					} else {
						app.plugins.FloatingLegend.collapsedLayers.add(layerId);
					}
				});
				$("#fl-legend-body").append(containerElement);

				// Vector layers: render swatches straight from the layer's current style
				if (getRawSource(layer) instanceof ol.source.Vector && !layer.get("legendImageUrl") && !layer.get("wmsLegend")) {
					const vectorRows = createVectorLegendRows(layer);
					if (vectorRows) {
						vectorRows.forEach(function(rowElement) {
							symbolsElement.appendChild(rowElement);
						});
					} else {
						// Nothing loaded in the source (yet); a refresh fires once features arrive
						containerElement.remove();
					}
					return;
				}

				// Image based legends (WMS GetLegendGraphic / explicit legend image)
				const legendUrl = resolveLegendUrl(layer);
				promiseArray.push(new Promise(function(resolve){
					const imgElement = new Image();
					imgElement.className = "fl-legend-body-img";
					imgElement.alt = layer.get("title") + " legend";

					// Append content only if the size of the image is valid
					imgElement.onload = function(){
						if (this.width > 2 && this.height > 1){
							symbolsElement.appendChild(imgElement);
						}else{
							containerElement.remove();
						}
						resolve();
					};

					// Never let a broken legend URL hang the refresh
					imgElement.onerror = function(){
						if (imgElement.src.indexOf("no-legend-available.png") < 0) {
							imgElement.src = "application/img/no-legend-available.png";
							return;
						}
						containerElement.remove();
						resolve();
					};

					imgElement.src = legendUrl ? legendUrl : "application/img/no-legend-available.png";
				}));
			});

			await Promise.all(promiseArray);
			$("#fl-legend-body .fl-legend-group").each(function() {
				if (!this.nextElementSibling || !this.nextElementSibling.matches("details")) this.remove();
			});
		}

		/**
		 * Function: displayError
		 * @param () none
		 * @returns () none
		 * Display an error message if legend content does not load
		*/
		function displayError() {
			// Empty the child nodes that were displayed previously
			$("#fl-legend-body").empty();

			// Update the legend body classname and add the error message.
			$("#fl-legend-body").attr('class', 'fl-legend-body-error');
			var textElement = document.createElement("h4");
			textElement.className = "fl-legend-body-error";
			textElement.innerHTML = "No Legend To Display";
			$("#fl-legend-body").append(textElement);

		}

		/**
		 * Function: computeLegendSignature
		 * @param (array) visibleLayers
		 * @returns (string) a signature of the current legend-relevant state
		 * Used to skip DOM rebuilds when nothing legend-related actually changed.
		 */
		function computeLegendSignature(visibleLayers) {
			return visibleLayers.map(function(layer) {
				const parts = [ol.util.getUid(layer), layer.get("title"), layer.get("group"), resolveLegendUrl(layer) || ""];
				const source = getRawSource(layer);
				if (source instanceof ol.source.Vector) {
					// Vector styles are mutated in place; revisions change when the
					// styler commits (layer.changed()) or features load
					parts.push(layer.getRevision(), source.getRevision());
				}
				return parts.join("|");
			}).join("~");
		}

		/**
		 * Function: refreshLegend
		 * @param (boolean) force - rebuild even if nothing appears to have changed
		 * @returns () none
		 * This function refreshes the legend content
		*/
		async function refreshLegend(force) {

			// Only refresh while the legend is open (it is rebuilt on open anyway)
			if (!isLegendOpen()) return;

			const visibleLayers = getVisibleOverlayLayers();

			// Skip the rebuild if the legend-relevant state hasn't changed
			const signature = computeLegendSignature(visibleLayers);
			if (!force && signature === app.plugins.FloatingLegend.lastSignature) return;
			app.plugins.FloatingLegend.lastSignature = signature;

			// Track this refresh so an overlapping refresh can supersede it
			const refreshToken = ++app.plugins.FloatingLegend.refreshCounter;

			// Remove potential error class and empty old content
			$("#fl-legend-body").attr('class', 'fl-legend-body');
			const legendBody = $("#fl-legend-body")[0];
			const scrollTop = legendBody.scrollTop;
			// Capture native disclosure state before replacing nodes, including pending toggle events.
			legendBody.querySelectorAll("details[data-layer-id]").forEach(function(entry) {
				if (entry.open) {
					app.plugins.FloatingLegend.collapsedLayers.delete(entry.dataset.layerId);
				} else {
					app.plugins.FloatingLegend.collapsedLayers.add(entry.dataset.layerId);
				}
			});
			$("#fl-legend-body").empty();

			// Show spinner while legend content loads.
			showLegendSpinner();
			await appendLegendContent(visibleLayers);

			// Bail if another refresh has started in the meantime
			if (refreshToken !== app.plugins.FloatingLegend.refreshCounter) return;

			hideLegendSpinner();
			legendBody.scrollTop = scrollTop;

			// Show error message if the legend body is empty
			if ($("#fl-legend-body").children().length == 0){
				displayError();
			}

		}

		/**
		 * Function: scheduleRefresh
		 * @param (boolean) force
		 * @returns () none
		 * Debounced refresh so bursts of map/layer events trigger a single rebuild
		*/
		function scheduleRefresh(force) {
			clearTimeout(app.plugins.FloatingLegend.refreshTimerId);
			app.plugins.FloatingLegend.refreshTimerId = setTimeout(function() {
				refreshLegend(force === true);
			}, 300);
		}

		// Event-listener-safe wrapper (ignores event arguments)
		const requestLegendRefresh = function() { scheduleRefresh(); };

		/**
		 * Function: bindSourceListeners
		 * @param (object) layer
		 * @returns () none
		 * Listens to source changes: updateParams (WMS style changes), refreshes
		 * and vector feature loads all fire the source "change" event.
		*/
		function bindSourceListeners(layer) {
			const source = layer.getSource();
			if (!source) return;
			const sourceId = ol.util.getUid(source);
			if (app.plugins.FloatingLegend.boundSourceIds[sourceId]) return;
			app.plugins.FloatingLegend.boundSourceIds[sourceId] = true;
			source.on("change", requestLegendRefresh);
			if (source instanceof ol.source.Cluster && source.getSource()) {
				source.getSource().on("change", requestLegendRefresh);
			}
		}

		/**
		 * Function: bindLayerListeners
		 * @param (object) layer
		 * @returns () none
		 * Wires up all legend-relevant OpenLayers events for an overlay layer so the
		 * legend tracks layers/styles added or modified at any point in the session.
		*/
		function bindLayerListeners(layer) {
			if (!layer || layer.get("type") != "overlay") return;
			const layerId = ol.util.getUid(layer);
			if (app.plugins.FloatingLegend.boundLayerIds[layerId]) return;
			app.plugins.FloatingLegend.boundLayerIds[layerId] = true;

			layer.on("change:visible", requestLegendRefresh);
			layer.on("propertychange", requestLegendRefresh);
			layer.on("change", requestLegendRefresh);
			layer.on("change:source", function() { bindSourceListeners(layer); requestLegendRefresh(); });
			bindSourceListeners(layer);
		}

		// Define Callback
		var callback = function(success, content){

			// Set default legend properties
			var defaultLegendWidth = 340;
			var defaultLegendHeight = 500;

			// These variables will reflect the legend positioning as the user changes them
			var legendWidth = defaultLegendWidth;
			var legendHeight = defaultLegendHeight;
			var legendTop = -1;
			var legendLeft = -1;
			var isLocked = false;

			if (!success) {
				logger("ERROR", app.plugins.FloatingLegend.name + ": Plugin failed to initialize");
				return;
			}

			// Add content to the html body.
			$("body").append($(content));

			// Add legend icon to the legend button
			var iconSrc = '<img src="./application/plugins/FloatingLegend/img/icon.svg" width="20" height="20">';
			$("#fl-legend-btn").html(iconSrc);

			// Add legend control features to the map
			addMapControl("fl-legend-btn-div", app.plugins.FloatingLegend.zonePosition);
			// Keep the panel out of the bottom-anchored control stack when resizing.
			$(app.map.getViewport()).find(".ol-overlaycontainer-stopevent").append($("#fl-legend-container"));

			// jQuery UI handles mouse input; use captured pointers for touch and pen.
			const legendPanel = document.getElementById("fl-legend-container");
			let pointerGesture = null;
			legendPanel.addEventListener("pointerdown", function(event) {
				if (event.pointerType === "mouse" || !event.isPrimary || event.button !== 0 || pointerGesture) return;
				if (event.target.closest("button")) return;
				const handle = event.target.closest(".ui-resizable-handle");
				if (!handle && !event.target.closest("#fl-legend-header")) return;

				const panelRect = legendPanel.getBoundingClientRect();
				const mapRect = document.getElementById("map").getBoundingClientRect();
				pointerGesture = {
					id: event.pointerId,
					x: event.clientX,
					y: event.clientY,
					left: legendPanel.offsetLeft,
					top: legendPanel.offsetTop,
					width: panelRect.width,
					height: panelRect.height,
					mapWidth: mapRect.width,
					mapHeight: mapRect.height,
					resize: !!handle,
					east: !!handle && (handle.classList.contains("ui-resizable-e") || handle.classList.contains("ui-resizable-se")),
					south: !!handle && (handle.classList.contains("ui-resizable-s") || handle.classList.contains("ui-resizable-se"))
				};
				legendPanel.setPointerCapture(event.pointerId);
				event.preventDefault();
				event.stopPropagation();
			});
			legendPanel.addEventListener("pointermove", function(event) {
				const gesture = pointerGesture;
				if (!gesture || event.pointerId !== gesture.id) return;
				const dx = event.clientX - gesture.x;
				const dy = event.clientY - gesture.y;
				if (gesture.resize) {
					const options = $(legendPanel).resizable("option");
					if (gesture.east) {
						const maxWidth = Math.min(gesture.mapWidth - 24, gesture.mapWidth - gesture.left);
						legendPanel.style.width = Math.min(maxWidth, Math.max(options.minWidth, gesture.width + dx)) + "px";
					}
					if (gesture.south) {
						const maxHeight = Math.min(gesture.mapHeight - 24, gesture.mapHeight - gesture.top);
						legendPanel.style.height = Math.min(maxHeight, Math.max(options.minHeight, gesture.height + dy)) + "px";
					}
				} else {
					legendPanel.style.left = Math.max(0, Math.min(gesture.mapWidth - gesture.width, gesture.left + dx)) + "px";
					legendPanel.style.top = Math.max(0, Math.min(gesture.mapHeight - gesture.height, gesture.top + dy)) + "px";
				}
				event.preventDefault();
				event.stopPropagation();
			});
			function endPointerGesture(event) {
				if (!pointerGesture || event.pointerId !== pointerGesture.id) return;
				pointerGesture = null;
				if (legendPanel.hasPointerCapture(event.pointerId)) legendPanel.releasePointerCapture(event.pointerId);
			}
			legendPanel.addEventListener("pointerup", endPointerGesture);
			legendPanel.addEventListener("pointercancel", endPointerGesture);
			legendPanel.addEventListener("lostpointercapture", endPointerGesture);
			
			// Legend button event click
			$("#fl-legend-btn-div").click(function(){
				
				// Check if legend is already open.
				let isOpen = isLegendOpen();
				
				if (isOpen)	{
					if ($("#fl-legend-container").data("window-state") == "locked") {
						isLocked = true;
						legendWidth = $("#fl-legend-container").css("width");
						legendHeight = $("#fl-legend-container").css("height");
						legendTop = $("#fl-legend-container").css("top");
						legendLeft = $("#fl-legend-container").css("left");
					}else{
						isLocked = false;
						legendWidth = defaultLegendWidth;
						legendTop = -1;
						legendLeft = -1;
					}
					
					$("#fl-legend-btn").html(iconSrc);
					$("#fl-legend-container").fadeOut();
					return;
				} 
				
				// Calculations for the default legend position
				var mapWidth = $("#map").width();
				var mapHeight = $("#map").height();
				var fittedWidth = Math.min(defaultLegendWidth, mapWidth - 24);
				var fittedHeight = Math.min(defaultLegendHeight, mapHeight - 24);
				var buttonOffset = $("#fl-legend-btn-div").offset();
				var mapOffset = $("#map").offset();
				var buttonPosition = {
					left: buttonOffset.left - mapOffset.left,
					top: buttonOffset.top - mapOffset.top
				};
				var leftPosition = Math.max(12, Math.min(buttonPosition.left + $("#fl-legend-btn").outerWidth() + 10, mapWidth - fittedWidth - 12));
				var topPosition = Math.max(12, Math.min(buttonPosition.top - fittedHeight + 28, mapHeight - fittedHeight - 12));
				
				// Adjust default top position value for mobile devices.
				if (isMobile()) topPosition = Math.min(topPosition + 6, mapHeight - fittedHeight - 12);

				// Display legend using default positioning.
				if (!isLocked || isMobile()){
		
					// Set up legend position and functionality
					$("#fl-legend-container").css("left", leftPosition);
					$("#fl-legend-container").css("top", topPosition);
					$("#fl-legend-container").css("width", fittedWidth);
					$("#fl-legend-container").css("height", fittedHeight);
					$("#fl-legend-container").fadeIn();
					$("#fl-legend-container").css("display", "flex");
					$("#fl-legend-container").draggable({
						containment: "#map",
						handle: "#fl-legend-header",
					});
				
				// Display legend using previous "locked" properties.
				}else{
					
					// Set up legend position and functionality
					$("#fl-legend-container").css("left", legendLeft);
					$("#fl-legend-container").css("top", legendTop);
					$("#fl-legend-container").css("width", legendWidth);
					$("#fl-legend-container").css("height", legendHeight);
					$("#fl-legend-container").fadeIn();
					$("#fl-legend-container").css("display", "flex");
					$("#fl-legend-container").draggable({
						containment: "#map",
						handle: "#fl-legend-header",
					});

				}
				
				$("#fl-legend-container").resizable({
					containment: "#map",
					handles: "e,s,se",
					minWidth: Math.min(240, mapWidth - 24),
					minHeight: Math.min(180, mapHeight - 24)
				});
				
				// Change legend button icon when the legend is enabled
				$("#fl-legend-btn").html("«");

				// Always rebuild on open
				refreshLegend(true);
			});

			// Lock/Unlock event listener
			$(".fl-lock-btn").click(function(){
				lockUnlock();
			});

			// Close legend by clicking the "X" symbol on the legend.
			$("#fl-legend-exit-btn").click(function(){
				if ($("#fl-legend-container").data("window-state") == "locked") {
					isLocked = true;
					legendWidth = $("#fl-legend-container").css("width");
					legendHeight = $("#fl-legend-container").css("height");
					legendTop = $("#fl-legend-container").css("top");
					legendLeft = $("#fl-legend-container").css("left");
				}else{
					isLocked = false;
					legendWidth = defaultLegendWidth;
					legendHeight = defaultLegendHeight;
					legendTop = -1;
					legendLeft = -1;
				}
				$("#fl-legend-container").fadeOut();
				$("#fl-legend-btn").html(iconSrc);
			});

			/**
			 * Robust refresh triggers: rather than relying on DOM elements of other
			 * plugins (which change over time), listen to the map itself.  This
			 * covers layer visibility toggles, layers added/removed via the layer
			 * adder, WMS style changes and vector style changes from the layer
			 * properties dialog, and zoom changes (scale-dependent legends).
			 */
			app.map.getLayers().getArray().forEach(bindLayerListeners);
			app.map.getLayers().on("add", function(e) {
				bindLayerListeners(e.element);
				requestLegendRefresh();
			});
			app.map.getLayers().on("remove", requestLegendRefresh);
			app.map.on("moveend", requestLegendRefresh);

			// Hide the lock button on the legend if user is on a mobile device
			if (isMobile()) $("#fl-legend-container .fl-lock-btn").hide();
				
			logger("INFO", app.plugins.FloatingLegend.name + ": Plugin successfully loaded");
		};

		
		loadTemplate(this.featureTemplateFile, callback);
		
	}
} 
