class ChartPlugin {
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "ChartPlugin";
		this.displayName = "Chart Plugin";
		this.wizardOption = "true";
		this.version = 2.0;
		this.author = "Stephen Schmuland";
		this.pcfg = getPluginConfig(this.name);
		this.zonePosition = this.pcfg && this.pcfg.zonePosition ? this.pcfg.zonePosition : "top-right";
		this.addPlugin();
		this.chartType;
		this.chartData = [];
		this.chartLabels = [];
		this.builderCharts = {};
		this.builderLayerRecordCache = {};
		this.builderRecords = [];
		this.builderFields = [];
		this.builderCards = [];
		this.builderCardCounter = 0;
		this.activeCardId = null;
		this.builderPanelExpanded = true;
		this.selectedRecordsByLayerId = {};
		this.selectedFeaturesByLayerId = {};
		this.builderSpatialFeaturesByCardId = {};
		this.builderSpatialDataByCardId = {};
		this.builderRenderRequests = {};
		this.builderHoverKeyByCardId = {};
		this.chartJsPluginsRegistered = false;
		this.layerSyncCollectionKeys = [];
		this.layerSyncKeysByLayerId = {};
		this.mapExtentSyncKey = null;
		this.lastBuilderExtentCacheKey = null;
		this.draggingChartListCardId = null;
		this.touchDraggingChartListCardId = null;
		this.touchListOrderChanged = false;
	}

	/**
	 * Function: saveChart
	 * @param nothing
	 * @returns nothing
	 * Function to save the chart canvas as an image
	 */
	saveChart(id) {
		var srcCanvas = document.getElementById(id);

		//create a dummy CANVAS
		var destinationCanvas = document.createElement("canvas");
		destinationCanvas.width = srcCanvas.width;
		destinationCanvas.height = srcCanvas.height;
		var destCtx = destinationCanvas.getContext("2d");

		//create a rectangle with the desired color
		destCtx.fillStyle = "#FFFFFF";
		destCtx.fillRect(0, 0, srcCanvas.width, srcCanvas.height);

		//draw the original canvas onto the destination canvas
		destCtx.drawImage(srcCanvas, 0, 0);

		var link = document.createElement("a");
		link.setAttribute("download", "chart.png");
		link.setAttribute("href", destinationCanvas.toDataURL("image/png").replace("image/png", "image/octet-stream"));
		link.click();
	}

	/**
	 *
	 * @param {*} canvas
	 * @param {*} labels
	 * @param {*} data
	 * @param {*} title
	 * @param {*} chartColours
	 * @param {*} type
	 * @returns
	 * Function that creates a new chart given the chart parameters
	 */
	createChart(canvas, labels, data, title, chartColours, type, clickedFunction, hoverFunction, datasets) {
		this.ensureChartJsPluginsRegistered();
		var chartDatasets = datasets || [
			{
				data: data,
				backgroundColor: chartColours,
				borderColor: type === "line" ? chartColours && chartColours[0] : undefined,
				borderWidth: type === "line" ? 3 : 1,
			},
		];
		// Create a new chart with the specificed label and data values
		var newChart = new Chart(canvas, {
			type: type,
			data: {
				labels: labels,
				datasets: chartDatasets,
			},
			options: {
				onHover(e, activePoints) {
					if (hoverFunction) {
						var firstPoint = activePoints && activePoints.length ? activePoints[0] : null;
						hoverFunction(firstPoint ? newChart.data.labels[firstPoint.index] : null);
					}
				},
				onClick(e) {
					const activePoints = newChart.getElementsAtEventForMode(
						e,
						"nearest",
						{
							intersect: true,
						},
						false,
					);
					if (activePoints.length && clickedFunction) {
						const firstPoint = activePoints[0];
						const label = newChart.data.labels[firstPoint.index];
						const value = newChart.data.datasets[firstPoint.datasetIndex].data[firstPoint.index];
						clickedFunction(label, value);
					}
				},
				plugins: {
					legend: {
						display: type == "pie" || type == "doughnut" || chartDatasets.length > 1 ? true : false,
					},
					title: {
						display: true,
						text: title,
					},
					subtitle: {
						display: true,
						text: "",
					},
					datalabels: {
						anchor: "end",
						align: "end",
						offset: 2,
						display: "auto",
					},
				},
			},
		});

		return newChart;
	}

	summarizeData(data, sumType) {
		const summarizedData = {};
		data.forEach((item) => {
			const key = item[sumType] || "Unknown";

			summarizedData[key] = (summarizedData[key] || 0) + 1;
		});
		var chartLabels = Object.keys(summarizedData);
		var chartData = Object.values(summarizedData);

		this.chartData = chartData;
		this.chartLabels = chartLabels;
	}

	/**
	 * Function: open
	 * @param (string) title
	 * @param ([string]) labels
	 * @param ([number]) data
	 * @param (function) clicked Data Point callback - OPTIONAL
	 * @param (integer) width - OPTIONAL - DEFAULT 300px
	 * @param (integer) height - IGNORED
	 * @param (string) location ('left', 'right', 'middle')- OPTIONAL - DEFAULT 'left'
	 * @param (function) openCallback - OPTIONAL
	 * @param (function) closeCallback - OPTIONAL
	 * @param ([string]) chartTypes - OPTIONAL
	 * @param ([object]) summarizeOptions - OPTIONAL
	 * @param ([string]) summarizeOptionDefault - OPTIONAL
	 * @returns (string) div id of floating window
	 * Function that opens the chart in a floating window to a specified width, height is calculated
	 */
	open(title, data, clickedFunction, width, height, location, openCallback, closeCallback, chartTypes, summarySelectDropdown, summaryBy, chartTypeSelectDropdown, chartDownloadButton) {
		var legacyLabels = null;
		var legacySeriesMode = Array.isArray(data) && Array.isArray(clickedFunction);
		if (legacySeriesMode) {
			legacyLabels = data;
			data = clickedFunction;
			clickedFunction = width;
			width = height;
			height = location;
			location = openCallback;
			openCallback = closeCallback;
			closeCallback = chartTypes;
			chartTypes = summarySelectDropdown;
			summarySelectDropdown = false;
			summaryBy = null;
			chartTypeSelectDropdown = true;
			chartDownloadButton = true;
		}

		// Prepare ids for the chart created in this window.
		var canvasNumber = document.getElementsByClassName("chart-canvas").length + 1;
		var canvas;
		this.chartData = Array.isArray(data) ? data : [];

		// Check for multi floating window plugin
		if (!app.plugins.MultiFloatingWindow) {
			logger("ERROR", app.plugins.ChartPlugin.name + ": Plugin failed to initialize. MultiFloatingWindow plugin dependency not found.");
			return;
		}

		// Optional parameters (set default if not specified)
		openCallback = openCallback || function () {};
		closeCallback = closeCallback || function () {};
		location = location || "left";

		// Create a new div element
		var div = document.createElement("div");
		div.className = "chart-container";
		div.style.display = "inline";

		// Create a control div
		var controlDiv = document.createElement("div");
		controlDiv.className = "chart-control-div";
		controlDiv.style.display = "flex";
		controlDiv.style.justifyContent = "center";
		controlDiv.style.alignItems = "center";
		controlDiv.style.gap = "15px";
		controlDiv.style.marginTop = "5px";

		// Create a "Summarize By" dropdown
		const summarizeDiv = document.createElement("div");
		summarizeDiv.className = "chart-summarize-div";
		summarizeDiv.style.display = "flex";
		summarizeDiv.style.justifyContent = "flex-start";
		summarizeDiv.style.marginBottom = "10px";

		const summarizeLabel = document.createElement("label");
		summarizeLabel.innerHTML = "Summarize By: ";
		summarizeLabel.style.marginRight = "10px";

		const summarizeSelect = document.createElement("select");
		summarizeSelect.className = "form-select form-select-sm chart-summarize-select";
		summarizeSelect.style = "width: max-content;margin-right: 10px;";

		// Add a dropdown to the bottom of the div so that user's can select
		// between bar, line, and pie charts
		var select = document.createElement("select");
		select.className = "form-select form-select-sm chart-select"; // Updated to use Bootstrap classes
		select.id = "chart-select-" + canvasNumber;

		// determine chart types
		var types = Array.isArray(chartTypes) && chartTypes.length > 0 ? chartTypes : ["bar", "line", "pie", "doughnut", "radar"];

		// Create chart options
		types.forEach(function (type) {
			var option = document.createElement("option");
			option.value = type;
			option.text = type.charAt(0).toUpperCase() + type.slice(1) + " Chart";
			select.appendChild(option);
		});

		// Add a button to the bottom of the div that will allow user's to download the chart as an image
		var button = document.createElement("button");
		button.className = "btn btn-outline-secondary btn-sm";
		button.id = "chart-button-" + canvasNumber;
		button.innerHTML = "Download";
		button.onclick = function () {
			app.plugins.ChartPlugin.saveChart(canvas.id);
		};

		//Hide Summarize Select Dropdown if set to false or null
		if (summarySelectDropdown != true) {
			summarizeDiv.style.display = "none";
		}

		//Hide Chart type select dropdown
		if (chartTypeSelectDropdown != true) {
			select.style.display = "none";
		}

		//Hide download button
		if (chartDownloadButton != true) {
			button.style.display = "none";
		}

		if (legacySeriesMode) {
			app.plugins.ChartPlugin.chartLabels = legacyLabels;
			app.plugins.ChartPlugin.chartData = Array.isArray(data) ? data : [];
		} else if (summaryBy) {
			app.plugins.ChartPlugin.summarizeData(data, summaryBy);
		} else {
			app.plugins.ChartPlugin.chartLabels = app.plugins.ChartPlugin.chartData.map(function (v, idx) {
				return String(idx + 1);
			});
		}

		// Append the dropdown to the summarize div
		summarizeDiv.appendChild(summarizeLabel);
		summarizeDiv.appendChild(summarizeSelect);
		div.appendChild(summarizeDiv);

		// Create a new canvas element
		canvas = document.createElement("canvas");

		// Set the class of the canvas to "chart-canvas"
		canvas.className = "chart-canvas";

		// Set the id of the canvas to "chart-canvas" + the number of canvas elements
		canvas.id = "chart-canvas-" + canvasNumber;

		// Append a canvas element to the div
		div.appendChild(canvas);
		var chartColours = [];
		this.chartData.forEach(function (row, i) {
			chartColours.push("#" + Math.floor(Math.random() * 16777215).toString(16)); // random colour assigment
		});
		if (chartColours.length === 0) {
			chartColours.push("#2563eb");
		}

		select.onchange = function () {
			var chartType = select.options[select.selectedIndex].value;
			myChart.destroy();
			myChart = app.plugins.ChartPlugin.createChart(canvas, app.plugins.ChartPlugin.chartLabels, app.plugins.ChartPlugin.chartData, title, chartColours, chartType, clickedFunction);
			fixChartSize();
		};

		// Append the select element to the div
		controlDiv.appendChild(select);

		// Append the button to the div
		controlDiv.appendChild(button);
		div.appendChild(controlDiv);

		// If the width and height are not specified, add some default values
		if (width == null) {
			width = "300px";
		}

		// Define the canvas ID
		const canvasId = "chart-" + canvasNumber;

		// Define the function that fixes the chart size
		function fixChartSize() {
			app.plugins.MultiFloatingWindow.resetHeight(canvasId);
		}

		// Create a new chart with the specificed label and data values
		var initialChartType = select.options.length > 0 ? select.options[0].value : "bar";
		var myChart = app.plugins.ChartPlugin.createChart(canvas, app.plugins.ChartPlugin.chartLabels, app.plugins.ChartPlugin.chartData, title, chartColours, initialChartType, clickedFunction);

		// Refresh the chart when the summarize option changes
		summarizeSelect.onchange = function () {
			if (!summaryBy || legacySeriesMode) {
				return;
			}
			var chartType = select.options[select.selectedIndex].value;
			const selectedSummarizeBy = summarizeSelect.value;
			app.plugins.ChartPlugin.summarizeData(data, selectedSummarizeBy);

			// Update the chart with the summarized data
			myChart.destroy();
			myChart = app.plugins.ChartPlugin.createChart(canvas, app.plugins.ChartPlugin.chartLabels, app.plugins.ChartPlugin.chartData, title, chartColours, chartType, clickedFunction);
		};

		// Create a new multifloating window

		app.plugins.MultiFloatingWindow.open(canvasId, title, div, width, null, location, fixChartSize, closeCallback);

		// Close the sidebar panel if the user is on mobile
		if (isMobile()) hideSidebar();

		// Run the callback function (after short delay)
		setTimeout(openCallback, 250);

		// Return the the Id value created by the MultiFloatingWindow function
		return "#mfw-" + canvasId;
	}

	/**
	 * Function: ensureToolbarStyles
	 * @param () none
	 * @returns () nothing
	 * Function that appends toolbar CSS only once
	 */
	ensureToolbarStyles() {
		if ($('head link[href="./application/plugins/ChartPlugin/styles.css"]').length === 0) {
			$("head").append('<link rel="stylesheet" href="./application/plugins/ChartPlugin/styles.css" type="text/css" />');
		}
	}

	/**
	 * Function: getChartableLayers
	 * @param () none
	 * @returns ([object]) chartable layer descriptors
	 * Function that returns loaded map layers suitable for charting
	 */
	getChartableLayers() {
		var list = [];
		$.each(app.map.getLayers().getArray(), function (i, layer) {
			if (!layer || !layer.getSource) return;
			if (!layer.get("title")) return;

			var src = layer.getSource();
			var isVector = src instanceof ol.source.Vector;
			var isCluster = src instanceof ol.source.Cluster;
			var isImageWms = src instanceof ol.source.ImageWMS;
			var isTileWms = src instanceof ol.source.TileWMS;

			if (!(isVector || isCluster || isImageWms || isTileWms)) return;

			list.push({
				id: ol.util.getUid(layer),
				title: layer.get("title"),
				type: layer.get("type") || "overlay",
				visible: layer.getVisible(),
				sourceType: isVector ? "Vector" : isCluster ? "Cluster" : isImageWms ? "ImageWMS" : "TileWMS",
			});
		});

		return list;
	}

	/**
	 * Function: buildWfsUrlForLayer
	 * @param (object) layer
	 * @param (integer) maxFeatures
	 * @returns (string|null) WFS URL
	 * Function that attempts to derive a WFS GetFeature URL from a WMS layer
	 */
	buildWfsUrlForLayer(layer, maxFeatures) {
		if (!layer || !layer.getSource) return null;

		var source = layer.getSource();
		var baseUrl = null;
		if (source instanceof ol.source.TileWMS) {
			var urls = source.getUrls ? source.getUrls() : null;
			baseUrl = urls && urls.length > 0 ? urls[0] : null;
		} else if (source instanceof ol.source.ImageWMS) {
			baseUrl = source.getUrl ? source.getUrl() : null;
		}
		if (!baseUrl) return null;

		var params = source.getParams ? source.getParams() : {};
		var typeNames = params.LAYERS || params.layers || params.layer;
		if (!typeNames) return null;

		var query = {
			service: "WFS",
			version: "1.0.0",
			request: "GetFeature",
			typeName: typeNames,
			outputFormat: "application/json",
			maxFeatures: maxFeatures || 2000,
			srsName: app.map.getView().getProjection().getCode(),
		};

		var extentInfo = this.getCurrentMapExtentInfo();
		if (extentInfo && extentInfo.bboxParam) {
			query.bbox = extentInfo.bboxParam;
		}

		var joiner = String(baseUrl).indexOf("?") >= 0 ? "&" : "?";
		return baseUrl + joiner + $.param(query);
	}

	/**
	 * Function: isWmsSource
	 * @param (object) source
	 * @returns (boolean) true when source is WMS
	 */
	isWmsSource(source) {
		return source instanceof ol.source.ImageWMS || source instanceof ol.source.TileWMS;
	}

	/**
	 * Function: getCurrentMapExtentInfo
	 * @param () none
	 * @returns (object|null) extent metadata for WMS/WFS bbox queries
	 */
	getCurrentMapExtentInfo() {
		if (!app || !app.map || !app.map.getView) return null;

		var view = app.map.getView();
		var mapSize = app.map.getSize ? app.map.getSize() : null;
		if (!view || !mapSize) return null;

		var extent = view.calculateExtent(mapSize);
		if (!extent || extent.length !== 4) return null;

		var projection = view.getProjection ? view.getProjection() : null;
		var projectionCode = projection ? projection.getCode() : "";
		if (!projectionCode) return null;

		var rounded = [];
		for (var i = 0; i < 4; i++) {
			var value = parseFloat(extent[i]);
			if (isNaN(value) || !isFinite(value)) return null;
			rounded.push(value.toFixed(6));
		}

		return {
			projectionCode: projectionCode,
			bboxParam: rounded.join(",") + "," + projectionCode,
			cacheKey: rounded.join(",") + "|" + projectionCode,
		};
	}

	/**
	 * Function: getLayerRecordCacheKey
	 * @param (integer|string) layerId
	 * @param (object) layer
	 * @returns (string) cache key
	 */
	getLayerRecordCacheKey(layerId, layer) {
		var base = String(layerId);
		if (!layer || !layer.getSource) return base;

		var source = layer.getSource();
		if (!this.isWmsSource(source)) {
			return base;
		}

		var extentInfo = this.getCurrentMapExtentInfo();
		if (!extentInfo || !extentInfo.cacheKey) {
			return base;
		}

		return base + "::bbox::" + extentInfo.cacheKey;
	}

	/**
	 * Function: clearLayerRecordCache
	 * @param (integer|string) layerId
	 * @returns () nothing
	 */
	clearLayerRecordCache(layerId) {
		var base = String(layerId);
		var prefix = base + "::";
		delete this.builderLayerRecordCache[base];

		$.each(Object.keys(this.builderLayerRecordCache || {}), function (i, cacheKey) {
			if (String(cacheKey).indexOf(prefix) === 0) {
				delete app.plugins.ChartPlugin.builderLayerRecordCache[cacheKey];
			}
		});
	}

	/**
	 * Function: getWmsCards
	 * @param () none
	 * @returns ([object]) chart cards targeting WMS layers
	 */
	getWmsCards() {
		var cards = [];
		$.each(this.builderCards || [], function (i, card) {
			if (!card || !card.layerId) return;
			var layer = getLayerById(card.layerId);
			var intersectLayer = getLayerById(card.intersectLayerId);
			if ((layer && app.plugins.ChartPlugin.isWmsSource(layer.getSource())) ||
				(intersectLayer && app.plugins.ChartPlugin.isWmsSource(intersectLayer.getSource()))) {
				cards.push(card);
			}
		});
		return cards;
	}

	/**
	 * Function: bindMapExtentSyncEvents
	 * @param () none
	 * @returns () nothing
	 */
	bindMapExtentSyncEvents() {
		this.unbindMapExtentSyncEvents();
		if (!app || !app.map || !app.map.on) return;

		var extentInfo = this.getCurrentMapExtentInfo();
		this.lastBuilderExtentCacheKey = extentInfo ? extentInfo.cacheKey : null;

		this.mapExtentSyncKey = app.map.on("moveend", function () {
			app.plugins.ChartPlugin.onMapExtentChanged();
		});
	}

	/**
	 * Function: unbindMapExtentSyncEvents
	 * @param () none
	 * @returns () nothing
	 */
	unbindMapExtentSyncEvents() {
		if (this.mapExtentSyncKey) {
			ol.Observable.unByKey(this.mapExtentSyncKey);
			this.mapExtentSyncKey = null;
		}
		this.lastBuilderExtentCacheKey = null;
	}

	/**
	 * Function: onMapExtentChanged
	 * @param () none
	 * @returns () nothing
	 */
	onMapExtentChanged() {
		if ($("#cpv2-chart-builder").length === 0) return;

		var extentInfo = this.getCurrentMapExtentInfo();
		if (!extentInfo || !extentInfo.cacheKey) return;

		if (extentInfo.cacheKey === this.lastBuilderExtentCacheKey) {
			return;
		}

		this.lastBuilderExtentCacheKey = extentInfo.cacheKey;

		var wmsCards = this.getWmsCards();
		if (wmsCards.length === 0) return;

		var that = this;
		var refreshedLayerIds = {};
		$.each(wmsCards, function (i, card) {
			if (!card || !card.layerId) return;
			var layerId = String(card.layerId);
			if (!refreshedLayerIds[layerId]) {
				that.clearLayerRecordCache(layerId);
				refreshedLayerIds[layerId] = true;
			}
			that.renderCardChart(card.id);
		});

		this.setBuilderStatus("Map extent changed. Updated WMS charts for current bounding box.");
	}

	/**
	 * Function: extractRecordsFromFeatures
	 * @param ([object]) features
	 * @returns ([object]) normalized records
	 * Function that normalizes OL and GeoJSON features into plain objects
	 */
	extractRecordsFromFeatures(features) {
		var records = [];
		$.each(features || [], function (i, feature) {
			if (!feature) return;

			if (feature instanceof ol.Feature) {
				var props = $.extend({}, feature.getProperties());
				delete props.geometry;
				props.__cpvFeatureUid = String(ol.util.getUid(feature));
				records.push(props);
				return;
			}

			if (feature.properties) {
				records.push($.extend({}, feature.properties));
			}
		});
		return records;
	}

	/**
	 * Function: updateSelectedRecordsFromSelectTool
	 * @param ([object]) featureStore
	 * @returns () nothing
	 * Function that consumes SelectTool selections and refreshes matching charts.
	 */
	updateSelectedRecordsFromSelectTool(featureStore) {
		var selectedByLayerId = {};
		var selectedFeaturesByLayerId = {};
		$.each(featureStore || [], function (i, layerSelection) {
			if (!layerSelection || !layerSelection.Layer) return;
			var layer = getLayerByTitle(layerSelection.Layer);
			if (!layer || layer.getVisible() !== true) return;
			selectedByLayerId[String(ol.util.getUid(layer))] = app.plugins.ChartPlugin.extractRecordsFromFeatures(layerSelection.Features || []);
			selectedFeaturesByLayerId[String(ol.util.getUid(layer))] = layerSelection.Features || [];
		});

		this.selectedRecordsByLayerId = selectedByLayerId;
		this.selectedFeaturesByLayerId = selectedFeaturesByLayerId;

		// Re-render all visible chart cards so selected data is reflected immediately.
		$.each(this.builderCards || [], function (i, card) {
			app.plugins.ChartPlugin.renderCardChart(card.id);
		});
	}

	/**
	 * Function: loadVectorSourceFeatures
	 * @param (object) vectorSource
	 * @returns (Promise<[object]>) features
	 * Function that forces vector source loading when features are not yet available
	 */
	loadVectorSourceFeatures(vectorSource, strict) {
		if (!vectorSource || typeof vectorSource.getFeatures !== "function") {
			return Promise.resolve([]);
		}

		var existing = vectorSource.getFeatures() || [];
		if (existing.length > 0) {
			return Promise.resolve(existing);
		}

		return new Promise(function (resolve, reject) {
			var resolved = false;
			var timer;

			var finalize = function (error) {
				if (resolved) return;
				resolved = true;
				clearTimeout(timer);
				vectorSource.un("featuresloadend", onLoadEnd);
				vectorSource.un("featuresloaderror", onLoadError);
				if (error && strict) {
					reject(error);
					return;
				}
				resolve(vectorSource.getFeatures() || []);
			};

			var onLoadEnd = function () {
				vectorSource.un("featuresloadend", onLoadEnd);
				vectorSource.un("featuresloaderror", onLoadError);
				finalize();
			};

			var onLoadError = function () {
				vectorSource.un("featuresloadend", onLoadEnd);
				vectorSource.un("featuresloaderror", onLoadError);
				finalize(new Error("Could not load vector features for spatial analysis."));
			};

			vectorSource.on("featuresloadend", onLoadEnd);
			vectorSource.on("featuresloaderror", onLoadError);
			timer = setTimeout(function () {
				finalize(strict ? new Error("Timed out loading vector features for spatial analysis.") : null);
			}, strict ? 15000 : 2500);

			try {
				var view = app.map.getView();
				var mapSize = app.map.getSize();
				var extent = view && mapSize ? view.calculateExtent(mapSize) : undefined;
				var resolution = view ? view.getResolution() : undefined;
				var projection = view ? view.getProjection() : undefined;
				if (typeof vectorSource.loadFeatures === "function") {
					vectorSource.loadFeatures(extent, resolution, projection);
				}
				if (strict && !vectorSource.loading) finalize();
			} catch (err) {
				if (strict) finalize(err);
			}
		});
	}

	/**
	 * Function: getLayerRecords
	 * @param (integer|string) layerId
	 * @returns (Promise<[object]>) records
	 * Function that returns chartable records for the selected layer
	 */
	getLayerRecords(layerId) {
		var that = this;
		var layer = getLayerById(layerId);
		if (!layer || !layer.getSource) {
			return Promise.resolve([]);
		}

		var cacheKey = this.getLayerRecordCacheKey(layerId, layer);
		if (Object.prototype.hasOwnProperty.call(this.builderLayerRecordCache, cacheKey)) {
			return Promise.resolve(this.builderLayerRecordCache[cacheKey]);
		}

		var source = layer.getSource();
		if (source instanceof ol.source.Cluster) {
			var clusteredVectorSource = source.getSource();
			return this.loadVectorSourceFeatures(clusteredVectorSource).then(function (features) {
				var clusterRecords = that.extractRecordsFromFeatures(features || []);
				if (clusterRecords.length === 0) {
					var clusteredUrl = clusteredVectorSource && clusteredVectorSource.getUrl ? clusteredVectorSource.getUrl() : null;
					if (clusteredUrl) {
						return new Promise(function (resolve) {
							$.ajax({
								type: "GET",
								url: clusteredUrl,
								dataType: "json",
								timeout: 15000,
							})
								.done(function (response) {
									var geojsonFeatures = response && response.features ? response.features : [];
									var fetchedRecords = that.extractRecordsFromFeatures(geojsonFeatures);
									that.builderLayerRecordCache[cacheKey] = fetchedRecords;
									resolve(fetchedRecords);
								})
								.fail(function () {
									that.builderLayerRecordCache[cacheKey] = [];
									resolve([]);
								});
						});
					}
				}
				that.builderLayerRecordCache[cacheKey] = clusterRecords;
				return clusterRecords;
			});
		}

		if (source instanceof ol.source.Vector) {
			return this.loadVectorSourceFeatures(source).then(function (vectorFeatures) {
				var vectorRecords = that.extractRecordsFromFeatures(vectorFeatures || []);
				if (vectorRecords.length === 0) {
					var vectorUrl = source.getUrl ? source.getUrl() : null;
					if (vectorUrl) {
						return new Promise(function (resolve) {
							$.ajax({
								type: "GET",
								url: vectorUrl,
								dataType: "json",
								timeout: 15000,
							})
								.done(function (response) {
									var geojsonFeatures = response && response.features ? response.features : [];
									var fetchedRecords = that.extractRecordsFromFeatures(geojsonFeatures);
									that.builderLayerRecordCache[cacheKey] = fetchedRecords;
									resolve(fetchedRecords);
								})
								.fail(function () {
									that.builderLayerRecordCache[cacheKey] = [];
									resolve([]);
								});
						});
					}
				}
				that.builderLayerRecordCache[cacheKey] = vectorRecords;
				return vectorRecords;
			});
		}

		if (source instanceof ol.source.ImageWMS || source instanceof ol.source.TileWMS) {
			var maxFeatures = this.pcfg && this.pcfg.maxFeatures ? this.pcfg.maxFeatures : 2000;
			var wfsUrl = this.buildWfsUrlForLayer(layer, maxFeatures);
			if (!wfsUrl) return Promise.resolve([]);

			return new Promise(function (resolve) {
				$.ajax({
					type: "GET",
					url: wfsUrl,
					dataType: "json",
					timeout: 15000,
				})
					.done(function (response) {
						var geojsonFeatures = response && response.features ? response.features : [];
						var wmsRecords = that.extractRecordsFromFeatures(geojsonFeatures);
						that.builderLayerRecordCache[cacheKey] = wmsRecords;
						resolve(wmsRecords);
					})
					.fail(function () {
						logger("WARN", that.name + ": Could not load records for layer '" + layer.get("title") + "'");
						resolve([]);
					});
			});
		}

		return Promise.resolve([]);
	}

	getSpatialQueryError(xhr, layer) {
		var message = "Could not load spatial features for '" + layer.get("title") + "'.";
		if (xhr && xhr.status) message += " HTTP " + xhr.status + ".";
		if (xhr && xhr.status === 502) message += " The upstream service or proxy failed; try fewer search features or a smaller map extent.";
		if (xhr && xhr.responseText) {
			var xml = new DOMParser().parseFromString(xhr.responseText, "text/xml");
			var exceptions = xml.getElementsByTagNameNS("*", "ExceptionText");
			if (exceptions.length) message += " " + exceptions[0].textContent;
		}
		return new Error(message);
	}

	getSpatialWfsRequestOptions(layer, url, parameters) {
		var endpoint = new URL(url, window.location.href);
		// Keep the complete KVP operation in one form body, as SelectTool does.
		var operationKeys = Object.keys(parameters).map(function (key) { return key.toLowerCase(); })
			.concat(["service", "version", "request", "typename", "typenames"]);
		Array.from(endpoint.searchParams.keys()).forEach(function (key) {
			if (operationKeys.indexOf(key.toLowerCase()) !== -1) endpoint.searchParams.delete(key);
		});
		return {
			type: "POST",
			url: endpoint.href,
			contentType: "application/x-www-form-urlencoded",
			dataType: "json",
			timeout: 30000,
			xhrFields: { withCredentials: layer.get("withCredentials") || false },
			data: $.param(parameters),
		};
	}

	getSpatialSortBy(layer, url, typeName) {
		var that = this;
		var configuredSort = layer.get("spatialSortBy");
		if (typeof configuredSort === "string" && configuredSort.trim()) {
			return Promise.resolve(configuredSort.trim());
		}
		return new Promise(function (resolve, reject) {
			$.ajax(that.getSpatialWfsRequestOptions(layer, url, {
				service: "WFS", version: "2.0.0", request: "DescribeFeatureType",
				typeNames: typeName, outputFormat: "application/json",
			})).done(function (schema) {
				var types = schema && schema.featureTypes;
				if (!Array.isArray(types) || types.length !== 1 || !Array.isArray(types[0].properties)) {
					reject(new Error("Could not determine attributes for spatial result paging."));
					return;
				}
				var fields = types[0].properties.filter(function (property) {
					var type = String(property.type || "").replace(/^.*:/, "").toLowerCase();
					return property.name && /^(string|boolean|byte|short|int|integer|long|float|double|decimal|date|datetime|time|nonnegativeinteger|positiveinteger|unsignedbyte|unsignedshort|unsignedint|unsignedlong)$/.test(type);
				});
				if (!fields.length) {
					reject(new Error("This layer has no sortable attributes for spatial result paging. Publish a primary key or a sortable attribute in GeoServer."));
					return;
				}
				var rank = function (property) {
					var type = String(property.type || "").replace(/^.*:/, "").toLowerCase();
					var numeric = /^(byte|short|int|integer|long|float|double|decimal|nonnegativeinteger|positiveinteger|unsignedbyte|unsignedshort|unsignedint|unsignedlong)$/.test(type);
					var identifier = /(^id$|^fid$|^objectid$|^object_id$|^gid$|^globalid$|_id$)/i.test(property.name);
					if (numeric && identifier) return 0;
					if (numeric) return 1;
					if (/^(date|datetime|time)$/.test(type)) return 2;
					if (identifier) return 3;
					return 4;
				};
				fields.sort(function (a, b) {
					return rank(a) - rank(b) || a.name.localeCompare(b.name);
				});
				// Some Oracle LOB-backed fields are advertised as strings; never sort every attribute.
				resolve(fields[0].name + " A");
			}).fail(function (xhr) {
				reject(that.getSpatialQueryError(xhr, layer));
			});
		});
	}

	async forEachSpatialItem(items, callback) {
		await new Promise(function (resolve) { setTimeout(resolve, 0); });
		var deadline = Date.now() + 8;
		for (var i = 0; i < items.length; i++) {
			callback(items[i], i);
			if (Date.now() >= deadline) {
				await new Promise(function (resolve) { setTimeout(resolve, 0); });
				deadline = Date.now() + 8;
			}
		}
	}

	async getSpatialLayerFeatures(layerId, searchFeatures) {
		var that = this;
		var layer = getLayerById(layerId);
		if (!layer || !layer.getSource) {
			return Promise.reject(new Error("A spatial analysis layer is no longer available."));
		}
		var source = layer.getSource();
		if (source instanceof ol.source.Cluster) source = source.getSource();
		if (source instanceof ol.source.Vector) {
			return this.loadVectorSourceFeatures(source, true).then(function (features) {
				return features.filter(function (feature) {
					if (layer.get("filterRows") && layer.get("filterRows").length &&
						typeof feature.getStyle === "function" && typeof feature.getStyle() !== "undefined") return false;
					return !!feature.getGeometry();
				});
			});
		}
		if (!this.isWmsSource(source)) {
			return Promise.reject(new Error("This layer does not support spatial analysis."));
		}
		var selectTool = app.plugins.SelectTool;
		if (!selectTool || !selectTool.buildSpatialIntersectsFilter) {
			return Promise.reject(new Error("The Select Tool is required for WMS spatial analysis."));
		}
		var url = source instanceof ol.source.TileWMS ? (source.getUrls() || [])[0] : source.getUrl();
		var params = source.getParams() || {};
		var typeName;
		var existingFilter;
		$.each(params, function (key, value) {
			if (key.toUpperCase() === "LAYERS") typeName = value;
			if (key.toUpperCase() === "CQL_FILTER") existingFilter = value;
		});
		if (!url || !typeName) return Promise.reject(new Error("Could not determine the layer's WFS endpoint."));
		var geometryField = layer.get("geometryName") || layer.get("geometryField") || "the_geom";
		$.each(layer.get("attributes") || [], function (i, attribute) {
			if (attribute && String(attribute.type).indexOf("gml:") === 0) geometryField = attribute.name;
		});
		var mapProjection = app.map.getView().getProjection().getCode();
		var projection = selectTool.resolveLayerProjection(layer);
		var filters = [];
		var spatialBatches = [];
		if (searchFeatures) {
			if (!searchFeatures.length) return Promise.resolve([]);
			var batch = [];
			var batchLength = 0;
			await this.forEachSpatialItem(searchFeatures, function (feature) {
				var nativeFeature = feature.clone();
				nativeFeature.getGeometry().transform(mapProjection, projection);
				var clause = selectTool.buildSpatialIntersectsFilter(geometryField, nativeFeature, projection);
				var length = encodeURIComponent(clause).length;
				if (batch.length && (batch.length >= 10 || batchLength + length > 24000)) {
					spatialBatches.push("(" + batch.join(" OR ") + ")");
					batch = [];
					batchLength = 0;
				}
				batch.push(clause);
				batchLength += length + 8;
			});
			if (batch.length) spatialBatches.push("(" + batch.join(" OR ") + ")");
			filters.push(spatialBatches[0]);
		} else {
			var extentInfo = this.getCurrentMapExtentInfo();
			if (!extentInfo) return Promise.reject(new Error("The map extent is not available for spatial analysis."));
			var extent = app.map.getView().calculateExtent(app.map.getSize());
			var extentFeature = new ol.Feature(ol.geom.Polygon.fromExtent(extent));
			extentFeature.getGeometry().transform(mapProjection, projection);
			filters.push(selectTool.buildSpatialIntersectsFilter(geometryField, extentFeature, projection));
		}
		var stack = layer.get("cqlFilterStack");
		if (stack) {
			Object.values(stack).forEach(function (filter) {
				if (filter) filters.push("(" + filter + ")");
			});
		} else if (existingFilter) {
			filters.push("(" + existingFilter + ")");
		}
		var pageSize = Number(this.pcfg && this.pcfg.maxFeatures) || 2000;
		if (!Number.isFinite(pageSize) || pageSize < 1) {
			return Promise.reject(new Error("ChartPlugin maxFeatures must be a positive page size."));
		}
		pageSize = Math.min(Math.floor(pageSize), 500);
		var features = [];
		var allFeatures = [];
		var allIds = new Set();
		var seenIds = new Set();
		var lastPageSignature = null;
		var matchedCount = null;
		var sortBy;
		var loadPage = function (startIndex) {
			return new Promise(function (resolve, reject) {
				$.ajax(that.getSpatialWfsRequestOptions(layer, url, {
					service: "WFS", version: "2.0.0", request: "GetFeature",
					typeNames: typeName, outputFormat: "application/json",
					srsName: projection, count: pageSize, startIndex: startIndex,
					sortBy: sortBy,
					cql_filter: filters.join(" AND "),
				})).done(function (response) {
				try {
					if (!response || !Array.isArray(response.features)) throw new Error("The spatial query did not return a feature collection.");
					var total = response.numberMatched != null ? response.numberMatched : response.totalFeatures;
					if (total != null && total !== "" && Number.isFinite(Number(total)) && Number(total) >= 0) {
						if (matchedCount !== null && matchedCount !== Number(total)) {
							throw new Error("Spatial results changed while paging. Please retry the analysis.");
						}
						matchedCount = Number(total);
					}
					var page = response.features;
					if (!page.length) {
						if (matchedCount !== null && startIndex < matchedCount) {
							throw new Error("The WFS server stopped before returning all spatial results. Narrow the layer filters or check server paging support.");
						}
						resolve(false);
						return;
					}
					var signature = JSON.stringify(page.map(function (feature) {
						return feature.id == null ? feature : feature.id;
					}));
					if (lastPageSignature === signature) throw new Error("The WFS server repeated a spatial result page. Check WFS 2.0 paging support or narrow the layer filters.");
					lastPageSignature = signature;
					page.forEach(function (feature) {
						if (feature.id == null) return;
						var id = String(feature.id);
						if (seenIds.has(id)) throw new Error("The WFS server returned overlapping spatial result pages. Please retry or narrow the layer filters.");
						seenIds.add(id);
					});
					var parsed = new ol.format.GeoJSON().readFeatures(response, {
						dataProjection: projection, featureProjection: mapProjection,
					});
					parsed.forEach(function (feature, index) {
						features.push(feature);
						var id = page[index].id;
						if (spatialBatches.length > 1 && id == null) {
							throw new Error("Chunked spatial analysis requires stable WFS feature IDs to merge overlapping results safely.");
						}
						if (id == null || !allIds.has(String(id))) {
							allFeatures.push(feature);
							if (id != null) allIds.add(String(id));
						}
					});
					if (matchedCount !== null && features.length > matchedCount) {
						throw new Error("The WFS spatial result count is inconsistent. Please retry the analysis.");
					}
					resolve(matchedCount === null || features.length < matchedCount);
				} catch (error) {
					reject(error);
				}
			}).fail(function (xhr) {
				reject(that.getSpatialQueryError(xhr, layer));
			});
			}).then(function (hasMore) {
				return hasMore ? loadPage(features.length) : features;
			});
		};
		var loadBatch = function (index) {
			if (spatialBatches.length) filters[0] = spatialBatches[index];
			features = [];
			seenIds = new Set();
			lastPageSignature = null;
			matchedCount = null;
			return loadPage(0).then(function () {
				if (index + 1 >= spatialBatches.length) return allFeatures;
				return new Promise(function (resolve) { setTimeout(resolve, 150); }).then(function () {
					return loadBatch(index + 1);
				});
			});
		};
		return this.getSpatialSortBy(layer, url, typeName).then(function (value) {
			sortBy = value;
			return loadBatch(0);
		});
	}

	loadCardData(card, forceRefresh, runIntersect) {
		if (!card.intersectLayerId) return this.loadBuilderLayerData(card.layerId, forceRefresh);
		var cache = this.builderSpatialDataByCardId;
		var key = String(card.layerId) + "::" + String(card.intersectLayerId);
		var entry = cache[card.id];
		if (runIntersect) {
			entry = { key: key, promise: this.loadCardSpatialData(card) };
			cache[card.id] = entry;
		}
		if (entry && entry.key === key) return entry.promise;
		return Promise.resolve({
			records: [], fields: this.getSpatialFields([], [], card), features: [],
			requiresSpatialSelection: true,
		});
	}

	loadCardSpatialData(card) {
		var that = this;
		var sourceId = String(card.layerId);
		var targetId = String(card.intersectLayerId);
		if (sourceId === targetId) return Promise.reject(new Error("Choose a different layer to intersect."));
		var sourceLayer = getLayerById(sourceId);
		var selected = sourceLayer && sourceLayer.getVisible() &&
			Object.prototype.hasOwnProperty.call(this.selectedFeaturesByLayerId, sourceId);
		var searchFeatures;
		return Promise.resolve().then(function () {
			return selected ? that.selectedFeaturesByLayerId[sourceId] : that.getSpatialLayerFeatures(sourceId);
		}).then(function (features) {
			searchFeatures = features.filter(function (feature) { return !!feature.getGeometry(); });
			if (!searchFeatures.length) return [];
			var targetLayer = getLayerById(targetId);
			if (!targetLayer) throw new Error("The intersect layer is no longer available.");
			if (that.isWmsSource(targetLayer.getSource())) return that.getSpatialLayerFeatures(targetId, searchFeatures);
			return that.getSpatialLayerFeatures(targetId);
		}).then(function (features) {
			return that.joinSpatialFeatures(searchFeatures, features, card);
		});
	}

	qualifySpatialField(field) {
		if (!field || /^(source|target)::/.test(field)) return field;
		return "target::" + field;
	}

	getSpatialFields(sourceRecords, targetRecords, card) {
		var sourceFields = this.getRecordFields(sourceRecords);
		var targetFields = this.getRecordFields(targetRecords);
		if (!sourceFields.length) sourceFields = this.getConfiguredLayerFields(getLayerById(card.layerId));
		if (!targetFields.length) targetFields = this.getConfiguredLayerFields(getLayerById(card.intersectLayerId));
		return sourceFields.map(function (field) { return "source::" + field; })
			.concat(targetFields.map(function (field) { return "target::" + field; }));
	}

	async joinSpatialFeatures(searchFeatures, targetFeatures, card) {
		var that = this;
		var sourceRecords = [];
		var targetRecords = [];
		await this.forEachSpatialItem(searchFeatures, function (feature) {
			sourceRecords.push(that.extractRecordsFromFeatures([feature])[0]);
		});
		await this.forEachSpatialItem(targetFeatures, function (feature) {
			targetRecords.push(that.extractRecordsFromFeatures([feature])[0]);
		});
		var fields = this.getSpatialFields(sourceRecords, targetRecords, card);
		var records = [];
		var matches = [];
		if (searchFeatures.length && targetFeatures.length) {
			if (typeof turf === "undefined") throw new Error("Turf is required to join attributes from both spatial layers.");
			var projection = app.map.getView().getProjection().getCode();
			var format = new ol.format.GeoJSON();
			var searchGeometries = [];
			await this.forEachSpatialItem(searchFeatures, function (feature) {
				searchGeometries.push(format.writeFeatureObject(feature, { featureProjection: projection, dataProjection: "EPSG:4326" }));
			});
			var deadline = Date.now() + 8;
			for (var targetIndex = 0; targetIndex < targetFeatures.length; targetIndex++) {
				var feature = targetFeatures[targetIndex];
				var candidate = format.writeFeatureObject(feature, { featureProjection: projection, dataProjection: "EPSG:4326" });
				for (var sourceIndex = 0; sourceIndex < searchGeometries.length; sourceIndex++) {
					if (Date.now() >= deadline) {
						await new Promise(function (resolve) { setTimeout(resolve, 0); });
						deadline = Date.now() + 8;
					}
					var sourceFeature = searchFeatures[sourceIndex];
					if (feature.getGeometry && sourceFeature.getGeometry &&
						!ol.extent.intersects(feature.getGeometry().getExtent(), sourceFeature.getGeometry().getExtent())) continue;
					var search = searchGeometries[sourceIndex];
					var intersects = candidate.geometry.type === "Point" &&
						(search.geometry.type === "Polygon" || search.geometry.type === "MultiPolygon") ?
						turf.booleanPointInPolygon(candidate, search) : turf.booleanIntersects(candidate, search);
					if (!intersects) continue;
					var row = {};
					Object.keys(sourceRecords[sourceIndex]).forEach(function (field) {
						if (field.indexOf("__cpv") !== 0) row["source::" + field] = sourceRecords[sourceIndex][field];
					});
					Object.keys(targetRecords[targetIndex]).forEach(function (field) {
						if (field.indexOf("__cpv") !== 0) row["target::" + field] = targetRecords[targetIndex][field];
					});
					row.__cpvFeatureUid = targetRecords[targetIndex].__cpvFeatureUid;
					records.push(row);
					matches.push(feature);
					break;
				}
			}
		}
		// Older spatial charts stored unqualified target attribute names.
		card.dimensionField = this.qualifySpatialField(card.dimensionField);
		card.measureField = this.qualifySpatialField(card.measureField);
		(card.filters || []).forEach(function (filter) {
			filter.field = that.qualifySpatialField(filter.field);
		});
		return { records: records, fields: fields, features: matches };
	}

	/**
	 * Function: getRecordFields
	 * @param ([object]) records
	 * @returns ([string]) fields
	 * Function that returns fields available for chart grouping
	 */
	getRecordFields(records) {
		var fields = {};
		$.each(records || [], function (i, row) {
			$.each(row || {}, function (key, value) {
				if (key == null) return;
				if (String(key).indexOf("__cpv") === 0) return;
				if (typeof value === "object") return;
				fields[key] = true;
			});
		});
		return Object.keys(fields).sort();
	}

	/**
	 * Function: getLayerHoverableFeatures
	 * @param (integer|string) layerId
	 * @returns ([object]) OL features
	 * Function that returns currently loaded vector features usable for highlight.
	 */
	getLayerHoverableFeatures(layerId) {
		var layer = getLayerById(layerId);
		if (!layer || !layer.getSource) return [];

		var source = layer.getSource();
		if (source instanceof ol.source.Cluster) {
			var clusteredSource = source.getSource();
			return clusteredSource && clusteredSource.getFeatures ? clusteredSource.getFeatures() || [] : [];
		}

		if (source instanceof ol.source.Vector) {
			return source.getFeatures ? source.getFeatures() || [] : [];
		}

		return [];
	}

	/**
	 * Function: clearBuilderChartHoverHighlight
	 * @param (string) cardId
	 * @returns () nothing
	 */
	clearBuilderChartHoverHighlight(cardId) {
		if (cardId) {
			delete this.builderHoverKeyByCardId[String(cardId)];
		}
		clearHighlightedFeatures();
	}

	/**
	 * Function: applyBuilderChartHoverHighlight
	 * @param (object) card
	 * @param (string) hoveredLabel
	 * @param (object) featureUidsByLabel
	 * @returns () nothing
	 */
	applyBuilderChartHoverHighlight(card, hoveredLabel, featureUidsByLabel) {
		var cardId = card && card.id ? String(card.id) : "";
		if (!cardId || hoveredLabel == null) {
			this.clearBuilderChartHoverHighlight(cardId);
			return;
		}

		var normalizedLabel = String(hoveredLabel);
		var hoverKey = cardId + "::" + normalizedLabel;
		if (this.builderHoverKeyByCardId[cardId] === hoverKey) {
			return;
		}

		var wantedUids = featureUidsByLabel && featureUidsByLabel[normalizedLabel] ? featureUidsByLabel[normalizedLabel] : [];
		if (!wantedUids || wantedUids.length === 0) {
			this.clearBuilderChartHoverHighlight(cardId);
			return;
		}

		var wantedSet = {};
		$.each(wantedUids, function (i, uid) {
			if (uid == null) return;
			wantedSet[String(uid)] = true;
		});

		var sourceFeatures = card.intersectLayerId ? this.builderSpatialFeaturesByCardId[card.id] :
			this.getLayerHoverableFeatures(card.layerId);
		if (!sourceFeatures || sourceFeatures.length === 0) {
			this.clearBuilderChartHoverHighlight(cardId);
			return;
		}

		var matches = [];
		$.each(sourceFeatures, function (i, feature) {
			if (!feature) return;
			var uid = String(ol.util.getUid(feature));
			if (wantedSet[uid]) {
				matches.push(feature);
			}
		});

		if (matches.length === 0) {
			this.clearBuilderChartHoverHighlight(cardId);
			return;
		}

		clearHighlightedFeatures();
		$.each(matches, function (i, feature) {
			highlightFeature(feature, i > 0);
		});

		this.builderHoverKeyByCardId[cardId] = hoverKey;
	}

	/**
	 * Function: getConfiguredLayerFields
	 * @param (object) layer
	 * @returns ([string]) fields from layer config metadata
	 */
	getConfiguredLayerFields(layer) {
		var fields = [];
		if (!layer || !layer.get) return fields;

		var configured = layer.get("fields") || [];
		configured = configured.concat(layer.get("attributes") || []);
		$.each(configured, function (i, fieldDef) {
			if (!fieldDef || !fieldDef.name) return;
			if (String(fieldDef.type).indexOf("gml:") === 0) return;
			if (fields.indexOf(fieldDef.name) === -1) {
				fields.push(fieldDef.name);
			}
		});

		fields.sort();
		return fields;
	}

	/**
	 * Function: getBuilderLayoutStorageKey
	 * @param () none
	 * @returns (string) layout storage key
	 */
	getBuilderLayoutStorageKey() {
		var appName = app && app.config && app.config.name ? app.config.name : "default";
		return "cpv2-layout-" + appName;
	}

	/**
	 * Function: getDefaultBuilderCard
	 * @param () none
	 * @returns (object) default chart card state
	 */
	getDefaultBuilderCard() {
		var chartableLayers = this.getChartableLayers();
		var defaultLayerId = chartableLayers.length > 0 ? String(chartableLayers[0].id) : "";
		this.builderCardCounter++;
		return {
			id: "card-" + this.builderCardCounter,
			title: "Chart " + this.builderCardCounter,
			layerId: defaultLayerId,
			intersectLayerId: "",
			chartType: "bar",
			dimensionField: "",
			measureField: "",
			xAxisLabel: "",
			yAxisLabel: "",
			aggregation: "count",
			topN: 12,
			sortMode: "value_desc",
			xLabelRotation: 0,
			decimalPlaces: 0,
			stacked: false,
			showDataLabels: false,
			colorPalette: "default",
			lineTension: 0.15,
			nullHandling: "include",
			showLegend: true,
			showGridlines: true,
			filters: [],
			customClassesEnabled: false,
			customClasses: [],
		};
	}

	/**
	 * Function: clampNumber
	 * @param (number|string) value
	 * @param (number) min
	 * @param (number) max
	 * @param (number) fallback
	 * @returns (number) clamped number
	 */
	clampNumber(value, min, max, fallback) {
		var parsed = parseFloat(value);
		if (isNaN(parsed)) parsed = fallback;
		if (parsed < min) parsed = min;
		if (parsed > max) parsed = max;
		return parsed;
	}

	/**
	 * Function: formatChartNumber
	 * @param (number|string) value
	 * @param (object) card
	 * @returns (string) formatted value
	 */
	formatChartNumber(value, card) {
		var num = parseFloat(value);
		if (isNaN(num)) return String(value == null ? "" : value);

		var decimals = parseInt(card && card.decimalPlaces, 10);
		if (isNaN(decimals) || decimals < 0) decimals = 0;
		if (decimals > 6) decimals = 6;

		return new Intl.NumberFormat(undefined, {
			minimumFractionDigits: decimals,
			maximumFractionDigits: decimals,
		}).format(num);
	}

	/**
	 * Function: ensureChartJsPluginsRegistered
	 * @param () none
	 * @returns () nothing
	 */
	ensureChartJsPluginsRegistered() {
		if (this.chartJsPluginsRegistered) return;
		if (typeof Chart === "undefined" || typeof Chart.register !== "function") return;

		if (typeof ChartDataLabels !== "undefined") {
			Chart.register(ChartDataLabels);
		}

		this.chartJsPluginsRegistered = true;
	}

	/**
	 * Function: setBuilderStatus
	 * @param (string) message
	 * @returns () nothing
	 */
	setBuilderStatus(message) {
		$("#cpv2-builder-status").text(message || "");
	}

	/**
	 * Function: escapeHtml
	 * @param (string) value
	 * @returns (string) escaped html
	 */
	escapeHtml(value) {
		return String(value || "")
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/\"/g, "&quot;")
			.replace(/'/g, "&#039;");
	}

	/**
	 * Function: getFieldOptionsHtml
	 * @param ([string]) fields
	 * @param (string) selected
	 * @param (boolean) includeBlank
	 * @returns (string) options html
	 */
	getFieldOptionsHtml(fields, selected, includeBlank) {
		var html = "";
		if (includeBlank) {
			html += "<option value=''>-- Select --</option>";
		}
		$.each(fields || [], function (i, field) {
			var sel = field === selected ? " selected" : "";
			var label = field.replace(/^source::/, "Map Layer: ").replace(/^target::/, "Intersect Layer: ");
			html += "<option value='" + app.plugins.ChartPlugin.escapeHtml(field) + "'" + sel + ">" +
				app.plugins.ChartPlugin.escapeHtml(label) + "</option>";
		});
		return html;
	}

	/**
	 * Function: getLayerOptionsHtml
	 * @param (string) selected
	 * @param (boolean) includeBlank
	 * @returns (string) options html
	 */
	getLayerOptionsHtml(selected, includeBlank) {
		var html = "";
		if (includeBlank) {
			html += "<option value=''>-- Select Layer --</option>";
		}
		$.each(this.getChartableLayers(), function (i, layerInfo) {
			var value = String(layerInfo.id);
			var sel = value === String(selected || "") ? " selected" : "";
			var vis = layerInfo.visible ? "" : " (hidden)";
			html += "<option value='" + value + "'" + sel + ">" + layerInfo.title + vis + "</option>";
		});
		return html;
	}

	/**
	 * Function: refreshBuilderLayerDropdowns
	 * @param () none
	 * @returns () nothing
	 * Keep chart layer dropdowns in sync with current map layers.
	 */
	refreshBuilderLayerDropdowns() {
		if ($("#cpv2-chart-builder").length === 0) return;

		var that = this;
		var applyOptions = function ($select, includeBlank) {
			if (!$select || $select.length === 0) return;
			var currentValue = $select.val() || "";
			$select.html(that.getLayerOptionsHtml(currentValue, includeBlank));
			if ($select.find("option[value='" + currentValue + "']").length === 0) {
				$select.val(includeBlank ? "" : $select.find("option:first").val() || "");
			}
		};

		applyOptions($("#cpv2-config-layer"), true);
		$("#cpv2-chart-cards .cpv2-back-layer").each(function () {
			applyOptions($(this), true);
		});
		$("#cpv2-chart-cards .cpv2-back-intersect-layer").each(function () {
			applyOptions($(this), true);
			$(this).find("option[value='']").text("None - chart Map Layer directly");
		});
	}

	/**
	 * Function: bindLayerSyncEvents
	 * @param () none
	 * @returns () nothing
	 */
	bindLayerSyncEvents() {
		this.unbindLayerSyncEvents();
		if (!app || !app.map || !app.map.getLayers) return;

		var that = this;
		var layers = app.map.getLayers();
		var bindLayerVisibilityListener = function (layer) {
			if (!layer || !layer.on) return;
			var id = String(ol.util.getUid(layer));
			if (that.layerSyncKeysByLayerId[id]) return;

			that.layerSyncKeysByLayerId[id] = layer.on("change:visible", function () {
				that.refreshBuilderLayerDropdowns();
			});
		};

		$.each(layers.getArray() || [], function (i, layer) {
			bindLayerVisibilityListener(layer);
		});

		this.layerSyncCollectionKeys.push(
			layers.on("add", function (evt) {
				bindLayerVisibilityListener(evt.element);
				that.refreshBuilderLayerDropdowns();
			}),
		);

		this.layerSyncCollectionKeys.push(
			layers.on("remove", function (evt) {
				if (evt && evt.element) {
					var id = String(ol.util.getUid(evt.element));
					if (that.layerSyncKeysByLayerId[id]) {
						ol.Observable.unByKey(that.layerSyncKeysByLayerId[id]);
						delete that.layerSyncKeysByLayerId[id];
					}
				}
				that.refreshBuilderLayerDropdowns();
			}),
		);
	}

	/**
	 * Function: unbindLayerSyncEvents
	 * @param () none
	 * @returns () nothing
	 */
	unbindLayerSyncEvents() {
		if (this.layerSyncCollectionKeys && this.layerSyncCollectionKeys.length > 0) {
			$.each(this.layerSyncCollectionKeys, function (i, key) {
				ol.Observable.unByKey(key);
			});
		}
		this.layerSyncCollectionKeys = [];

		var byId = this.layerSyncKeysByLayerId || {};
		$.each(byId, function (id, key) {
			ol.Observable.unByKey(key);
		});
		this.layerSyncKeysByLayerId = {};
	}

	/**
	 * Function: getChartBuilderContent
	 * @param () none
	 * @returns (object) jQuery content
	 */
	getChartBuilderContent() {
		var content = $(
			"<div id='cpv2-chart-builder' class='cpv2-builder'>" +
				"<div class='cpv2-builder-panel'>" +
				"<button id='cpv2-builder-panel-toggle' type='button' class='cpv2-builder-panel-toggle' title='Collapse builder panel' aria-expanded='true'><span class='oi oi-chevron-left'></span></button>" +
				"<div class='cpv2-builder-panel-body'>" +
				"<div class='cpv2-builder-title'>Chart Builder</div>" +
				"<p class='cpv2-builder-subtitle'>Edit each chart by flipping its card (Edit button).</p>" +
				"<div id='cpv2-layer-meta' class='cpv2-layer-meta'>No chart selected. Click Add Chart, then Edit.</div>" +
				"<div class='cpv2-config-section'>" +
				"<div class='cpv2-builder-label'>Charts</div>" +
				"<div id='cpv2-chart-list' class='cpv2-chart-list'></div>" +
				"<div class='cpv2-builder-actions'>" +
				"<button id='cpv2-add-chart-btn' type='button' class='btn btn-primary btn-sm'>+ Add Chart</button>" +
				"<button id='cpv2-clear-all-charts-btn' type='button' class='btn btn-outline-danger btn-sm'>Clear All</button>" +
				"<div id='cpv2-data-menu' class='dropdown cpv2-builder-dropdown'>" +
				"<button id='cpv2-data-menu-btn' type='button' class='btn btn-outline-secondary btn-sm dropdown-toggle cpv2-builder-gear-btn' aria-expanded='false' title='Chart data options'><span class='oi oi-cog'></span></button>" +
				"<div class='dropdown-menu dropdown-menu-end'>" +
				"<button id='cpv2-save-chart-data-btn' type='button' class='dropdown-item'>Save Chart Configuration</button>" +
				"<button id='cpv2-import-chart-data-btn' type='button' class='dropdown-item'>Import Chart Configuration</button>" +
				"</div>" +
				"<input id='cpv2-import-chart-data-input' type='file' accept='.json,application/json' style='display:none;'>" +
				"</div>" +
				"</div>" +
				"</div>" +
				"</div>" +
				"</div>" +
				"<div class='cpv2-builder-main'>" +
				"<div id='cpv2-builder-status' class='cpv2-builder-status'></div>" +
				"<div id='cpv2-chart-cards' class='cpv2-cards'></div>" +
				"</div>" +
				"</div>",
		);
		return content;
	}

	/**
	 * Function: setBuilderPanelExpanded
	 * @param (boolean) expanded
	 * @returns () nothing
	 */
	setBuilderPanelExpanded(expanded) {
		this.builderPanelExpanded = !!expanded;
		var builder = $("#cpv2-chart-builder");
		if (builder.length === 0) return;

		builder.toggleClass("is-panel-collapsed", !this.builderPanelExpanded);
		var toggle = builder.find("#cpv2-builder-panel-toggle");
		toggle.attr("aria-expanded", this.builderPanelExpanded ? "true" : "false");
		toggle.attr("title", this.builderPanelExpanded ? "Collapse builder panel" : "Expand builder panel");
		toggle.find(".oi").toggleClass("oi-chevron-left", this.builderPanelExpanded).toggleClass("oi-chevron-right", !this.builderPanelExpanded);
	}

	/**
	 * Function: toggleBuilderPanel
	 * @param () none
	 * @returns () nothing
	 */
	toggleBuilderPanel() {
		this.setBuilderPanelExpanded(!this.builderPanelExpanded);
	}

	/**
	 * Function: applyFiltersToRecords
	 * @param ([object]) records
	 * @param ([object]) filters
	 * @returns ([object]) filtered records
	 */
	applyFiltersToRecords(records, filters) {
		if (!filters || filters.length === 0) return records;

		return (records || []).filter(function (row) {
			for (var i = 0; i < filters.length; i++) {
				var f = filters[i];
				if (!f || !f.field || !f.operator) continue;
				if (f.value == null || String(f.value).trim() === "") continue;

				var left = row[f.field];
				var right = f.value;
				var op = f.operator;

				var leftNum = parseFloat(left);
				var rightNum = parseFloat(right);
				var isNumericCompare = ["gt", "gte", "lt", "lte"].indexOf(op) >= 0;
				if (isNumericCompare && (isNaN(leftNum) || isNaN(rightNum))) return false;

				var leftStr = left == null ? "" : String(left).toLowerCase();
				var rightStr = String(right).toLowerCase();

				switch (op) {
					case "eq":
						if (leftStr !== rightStr) return false;
						break;
					case "neq":
						if (leftStr === rightStr) return false;
						break;
					case "contains":
						if (leftStr.indexOf(rightStr) === -1) return false;
						break;
					case "gt":
						if (!(leftNum > rightNum)) return false;
						break;
					case "gte":
						if (!(leftNum >= rightNum)) return false;
						break;
					case "lt":
						if (!(leftNum < rightNum)) return false;
						break;
					case "lte":
						if (!(leftNum <= rightNum)) return false;
						break;
				}
			}
			return true;
		});
	}

	/**
	 * Function: aggregateRecords
	 * @param ([object]) records
	 * @param (object) card
	 * @returns (object) labels and values
	 */
	aggregateRecords(records, card) {
		var groups = {};
		var dimensionField = card.dimensionField;
		var measureField = card.measureField;
		var agg = (card.aggregation || "count").toLowerCase();
		var nullHandling = (card.nullHandling || "include").toLowerCase();

		// Build class definitions with rule-based matchers (exact or numeric comparison)
		var classDefs = [];
		if (card.customClassesEnabled && Array.isArray(card.customClasses) && card.customClasses.length > 0) {
			$.each(card.customClasses, function (i, cls) {
				if (!cls || !cls.label) return;
				var matchers = [];
				$.each((cls.values || "").split(","), function (j, token) {
					var t = token.trim();
					if (!t) return;
					var cmp = t.match(/^(>=|<=|>|<)\s*(-?\d+(\.\d+)?)$/);
					if (cmp) {
						matchers.push({ type: "cmp", op: cmp[1], num: parseFloat(cmp[2]) });
					} else {
						matchers.push({ type: "exact", val: t.toLowerCase() });
					}
				});
				if (matchers.length > 0) classDefs.push({ label: String(cls.label), matchers: matchers });
			});
		}
		var useClassMap = classDefs.length > 0;

		// A class matches a value when:
		//   - Any exact token matches (OR logic), OR
		//   - All comparison tokens pass (AND logic, enabling ranges like >=100, <=500)
		// Exact and comparison groups are OR'd against each other.
		var testClassMatch = function (def, rawVal) {
			var strVal = String(rawVal).toLowerCase();
			var numVal = parseFloat(rawVal);
			var exactMatchers = [],
				cmpMatchers = [];
			$.each(def.matchers, function (i, m) {
				if (m.type === "exact") exactMatchers.push(m);
				else cmpMatchers.push(m);
			});

			// Check exact tokens (OR)
			for (var ei = 0; ei < exactMatchers.length; ei++) {
				if (strVal === exactMatchers[ei].val) return true;
			}

			// Check comparison tokens (AND — all must pass)
			if (cmpMatchers.length > 0) {
				if (isNaN(numVal)) return false;
				for (var ci = 0; ci < cmpMatchers.length; ci++) {
					var m = cmpMatchers[ci];
					if (m.op === ">" && !(numVal > m.num)) return false;
					if (m.op === ">=" && !(numVal >= m.num)) return false;
					if (m.op === "<" && !(numVal < m.num)) return false;
					if (m.op === "<=" && !(numVal <= m.num)) return false;
				}
				return true;
			}

			return false;
		};

		$.each(records || [], function (i, row) {
			var hasDimensionValue = row && row[dimensionField] != null && row[dimensionField] !== "";
			if (!hasDimensionValue && nullHandling === "exclude") {
				return;
			}

			var dimVal = hasDimensionValue ? row[dimensionField] : "Unknown";
			var key = String(dimVal);
			if (useClassMap) {
				var matched = false;
				for (var ci = 0; ci < classDefs.length; ci++) {
					if (testClassMatch(classDefs[ci], dimVal)) {
						key = classDefs[ci].label;
						matched = true;
						break;
					}
				}
				if (!matched) key = "Other";
			}
			if (!groups[key]) {
				groups[key] = {
					key: key,
					count: 0,
					sum: 0,
					min: null,
					max: null,
					numericCount: 0,
					featureUids: [],
					numericFeatureUids: [],
					minFeatureUids: [],
					maxFeatureUids: [],
				};
			}

			var bucket = groups[key];
			bucket.count++;

			var uid = row && row.__cpvFeatureUid != null ? String(row.__cpvFeatureUid) : null;
			if (uid) {
				bucket.featureUids.push(uid);
			}

			if (agg !== "count") {
				var num = parseFloat(row[measureField]);
				if (!isNaN(num)) {
					bucket.sum += num;
					bucket.numericCount++;
					if (uid) {
						bucket.numericFeatureUids.push(uid);
					}
					if (bucket.min == null || num < bucket.min) {
						bucket.min = num;
						bucket.minFeatureUids = uid ? [uid] : [];
					} else if (num === bucket.min && uid) {
						bucket.minFeatureUids.push(uid);
					}
					if (bucket.max == null || num > bucket.max) {
						bucket.max = num;
						bucket.maxFeatureUids = uid ? [uid] : [];
					} else if (num === bucket.max && uid) {
						bucket.maxFeatureUids.push(uid);
					}
				}
			}
		});

		var items = [];
		$.each(groups, function (k, v) {
			var y;
			var featureUids;
			switch (agg) {
				case "sum":
					y = v.sum;
					featureUids = v.numericFeatureUids;
					break;
				case "avg":
					y = v.numericCount > 0 ? v.sum / v.numericCount : 0;
					featureUids = v.numericFeatureUids;
					break;
				case "min":
					y = v.min != null ? v.min : 0;
					featureUids = v.minFeatureUids;
					break;
				case "max":
					y = v.max != null ? v.max : 0;
					featureUids = v.maxFeatureUids;
					break;
				default:
					y = v.count;
					featureUids = v.featureUids;
			}
			items.push({
				key: v.key,
				value: y,
				featureUids: $.grep(featureUids || [], function (uid) {
					return uid != null && uid !== "";
				}),
			});
		});

		var sortMode = (card.sortMode || "value_desc").toLowerCase();
		switch (sortMode) {
			case "value_asc":
				items.sort(function (a, b) {
					return a.value - b.value;
				});
				break;
			case "label_asc":
				items.sort(function (a, b) {
					return String(a.key).localeCompare(String(b.key));
				});
				break;
			case "label_desc":
				items.sort(function (a, b) {
					return String(b.key).localeCompare(String(a.key));
				});
				break;
			default:
				items.sort(function (a, b) {
					return b.value - a.value;
				});
		}
		var topN = parseInt(card.topN, 10);
		if (!isNaN(topN) && topN > 0) {
			items = items.slice(0, topN);
		}

		var featureUidsByLabel = {};
		$.each(items, function (i, item) {
			featureUidsByLabel[item.key] = item.featureUids || [];
		});

		return {
			labels: items.map(function (i) {
				return i.key;
			}),
			data: items.map(function (i) {
				return i.value;
			}),
			featureUidsByLabel: featureUidsByLabel,
		};
	}

	/**
	 * Function: loadBuilderLayerData
	 * @param (integer|string) layerId
	 * @param (boolean) forceRefresh
	 * @returns (Promise<[object]>) records
	 */
	loadBuilderLayerData(layerId, forceRefresh) {
		var that = this;
		if (!layerId) {
			return Promise.resolve({
				records: [],
				fields: [],
			});
		}
		if (forceRefresh) {
			this.clearLayerRecordCache(layerId);
		}
		this.setBuilderStatus("Loading layer data...");
		return this.getLayerRecords(layerId).then(function (records) {
			var fields = that.getRecordFields(records || []);
			if (fields.length === 0) {
				var layer = getLayerById(layerId);
				fields = that.getConfiguredLayerFields(layer);
			}
			that.setBuilderStatus("Layer data loaded.");
			return {
				records: records || [],
				fields: fields,
			};
		});
	}

	/**
	 * Function: collectCardStateFromDom
	 * @param (object) cardEl
	 * @returns (object) card state
	 */
	collectCardStateFromDom(cardEl) {
		var $card = $(cardEl);
		var id = $card.data("card-id");
		var existing = this.getCardById(id) || this.getDefaultBuilderCard();
		existing.id = id;
		existing.title = $card.find(".cpv2-card-title-input").val() || existing.title || "Chart";
		return existing;
	}

	/**
	 * Function: collectBuilderStateFromDom
	 * @param () none
	 * @returns () nothing
	 */
	collectBuilderStateFromDom() {
		var that = this;
		var cards = [];
		$("#cpv2-chart-cards .cpv2-card").each(function () {
			cards.push(that.collectCardStateFromDom(this));
		});
		this.builderCards = cards;
	}

	/**
	 * Function: getCardById
	 * @param (string) cardId
	 * @returns (object|null) card object
	 */
	getCardById(cardId) {
		var result = null;
		$.each(this.builderCards, function (i, c) {
			if (c.id === cardId) {
				result = c;
				return false;
			}
		});
		return result;
	}

	/**
	 * Function: updateConfigTypeButtons
	 * @param (string) chartType
	 * @returns () nothing
	 */
	updateConfigTypeButtons(chartType) {
		$(".cpv2-type-btn").removeClass("active");
		$(".cpv2-type-btn[data-chart-type='" + chartType + "']").addClass("active");
	}

	/**
	 * Function: renderConfigFilters
	 * @param (object) card
	 * @param ([string]) fields
	 * @returns () nothing
	 */
	renderConfigFilters(card, fields) {
		var list = $("#cpv2-config-filters");
		list.empty();
		$.each(card && card.filters ? card.filters : [], function (i, f) {
			list.append(
				"<div class='cpv2-filter-row'>" +
					"<select class='form-select form-select-sm cpv2-config-filter-field'>" +
					app.plugins.ChartPlugin.getFieldOptionsHtml(fields, f.field, true) +
					"</select>" +
					"<select class='form-select form-select-sm cpv2-config-filter-operator'><option value='eq'" +
					(f.operator === "eq" ? " selected" : "") +
					">=</option><option value='neq'" +
					(f.operator === "neq" ? " selected" : "") +
					">!=</option><option value='contains'" +
					(f.operator === "contains" ? " selected" : "") +
					">contains</option><option value='gt'" +
					(f.operator === "gt" ? " selected" : "") +
					">&gt;</option><option value='gte'" +
					(f.operator === "gte" ? " selected" : "") +
					">&gt;=</option><option value='lt'" +
					(f.operator === "lt" ? " selected" : "") +
					">&lt;</option><option value='lte'" +
					(f.operator === "lte" ? " selected" : "") +
					">&lt;=</option></select>" +
					"<input type='text' class='form-control form-control-sm cpv2-config-filter-value' value='" +
					app.plugins.ChartPlugin.escapeHtml(f.value) +
					"'>" +
					"<button type='button' class='btn btn-outline-danger btn-sm cpv2-config-remove-filter-btn' title='Remove Filter'>x</button>" +
					"</div>",
			);
		});
	}

	/**
	 * Function: collectConfigFilters
	 * @param () none
	 * @returns ([object]) filters
	 */
	collectConfigFilters() {
		var filters = [];
		$("#cpv2-config-filters .cpv2-filter-row").each(function () {
			filters.push({
				field: $(this).find(".cpv2-config-filter-field").val() || "",
				operator: $(this).find(".cpv2-config-filter-operator").val() || "eq",
				value: $(this).find(".cpv2-config-filter-value").val() || "",
			});
		});
		return filters;
	}

	/**
	 * Function: getChartTypeOptionsHtml
	 * @param (string) selected
	 * @returns (string) options html
	 */
	getChartTypeOptionsHtml(selected) {
		var types = ["bar", "line", "pie", "doughnut", "polarArea", "radar", "scatter", "bubble"];
		var html = "";
		$.each(types, function (i, type) {
			var sel = type === selected ? " selected" : "";
			html += "<option value='" + type + "'" + sel + ">" + type + "</option>";
		});
		return html;
	}

	/**
	 * Function: getCardCachedFields
	 * @param (object) card
	 * @returns ([string]) fields
	 */
	getCardCachedFields(card) {
		if (!card) return [];
		if (card.intersectLayerId) return this.getSpatialFields([], [], card);
		var cached = this.builderLayerRecordCache[String(card.layerId)] || [];
		var fields = this.getRecordFields(cached);
		if (fields.length === 0) {
			fields = this.getConfiguredLayerFields(getLayerById(card.layerId));
		}
		return fields;
	}

	/**
	 * Function: populateCardBackConfig
	 * @param (string) cardId
	 * @param (boolean) forceRefresh
	 * @returns (Promise) async task
	 */
	populateCardBackConfig(cardId, forceRefresh, runIntersect) {
		var card = this.getCardById(cardId);
		var $card = $("#cpv2-chart-cards .cpv2-card[data-card-id='" + cardId + "']");
		if (!card || $card.length === 0) return Promise.resolve();

		$card
			.find(".cpv2-back-layer")
			.html(this.getLayerOptionsHtml(card.layerId, true))
			.val(card.layerId || "");
		$card.find(".cpv2-back-intersect-layer")
			.html(this.getLayerOptionsHtml(card.intersectLayerId, true))
			.val(card.intersectLayerId || "");
		$card.find(".cpv2-back-intersect-layer option[value='']").text("None - chart Map Layer directly");
		$card
			.find(".cpv2-back-chart-type")
			.html(this.getChartTypeOptionsHtml(card.chartType || "bar"))
			.val(card.chartType || "bar");
		$card.find(".cpv2-back-aggregation").val(card.aggregation || "count");
		$card.find(".cpv2-back-topn").val(card.topN || 12);
		$card.find(".cpv2-back-sort").val(card.sortMode || "value_desc");
		$card.find(".cpv2-back-x-axis-label").val(card.xAxisLabel || "");
		$card.find(".cpv2-back-y-axis-label").val(card.yAxisLabel || "");
		$card.find(".cpv2-back-x-rotation").val(this.clampNumber(card.xLabelRotation, 0, 90, 0));
		$card.find(".cpv2-back-x-rotation-value").text(this.clampNumber(card.xLabelRotation, 0, 90, 0) + "deg");
		$card.find(".cpv2-back-decimals").val(this.clampNumber(card.decimalPlaces, 0, 6, 0));
		$card.find(".cpv2-back-datalabels").prop("checked", !!card.showDataLabels);
		$card.find(".cpv2-back-palette").val(card.colorPalette || "default");
		$card.find(".cpv2-back-line-tension").val(this.clampNumber(card.lineTension, 0, 0.5, 0.15));
		$card.find(".cpv2-back-line-tension-value").text(this.clampNumber(card.lineTension, 0, 0.5, 0.15).toFixed(2));
		$card.find(".cpv2-back-null-handling").val(card.nullHandling || "include");
		$card.find(".cpv2-back-legend").prop("checked", card.showLegend !== false);
		$card.find(".cpv2-back-gridlines").prop("checked", card.showGridlines !== false);

		// Custom classes state (toggled outside the async load)
		$card.find(".cpv2-back-classes-enabled").prop("checked", !!card.customClassesEnabled);
		$card.find(".cpv2-classes-body").toggleClass("is-active", !!card.customClassesEnabled);
		var classesBody = $card.find(".cpv2-classes-body");
		classesBody.find(".cpv2-class-row").remove();
		var that = this;
		$.each(card.customClasses || [], function (ci, cls) {
			classesBody.append(
				"<div class='cpv2-class-row'>" +
					"<input type='text' class='form-control form-control-sm cpv2-class-label-input' placeholder='Class name' value='" +
					that.escapeHtml(cls.label || "") +
					"'>" +
					"<input type='text' class='form-control form-control-sm cpv2-class-values-input' placeholder='value1, value2, ...' value='" +
					that.escapeHtml(cls.values || "") +
					"'>" +
					"<button type='button' class='cpv2-class-remove-btn' title='Remove'>x</button>" +
					"</div>",
			);
		});

		var request = ($card.data("spatial-request") || 0) + 1;
		$card.data("spatial-request", request);
		var spatialStatus = $card.find(".cpv2-back-spatial-status");
		spatialStatus.attr("aria-busy", card.intersectLayerId ? "true" : "false");
		if (card.intersectLayerId) {
			spatialStatus.html("<span class='spinner-border spinner-border-sm text-primary me-2' aria-hidden='true'></span><span>Finding intersecting features...</span>");
		} else {
			spatialStatus.empty();
		}
		$card.find(".cpv2-back-dimension, .cpv2-back-measure, .cpv2-card-back-apply-btn").prop("disabled", true);
		return this.loadCardData(card, !!forceRefresh, !!runIntersect).then(function (payload) {
			if ($card.data("spatial-request") !== request) return;
			var fields = payload && payload.fields ? payload.fields : [];
			$card.find(".cpv2-back-dimension").html(that.getFieldOptionsHtml(fields, card.dimensionField, true));
			$card.find(".cpv2-back-measure").html(that.getFieldOptionsHtml(fields, card.measureField, true));
			$card.find(".cpv2-back-spatial-status").text(payload.requiresSpatialSelection ?
				"Select an intersect layer to run analysis. To rerun, choose None, then select the layer again." : card.intersectLayerId ?
				payload.records.length + " intersecting target features. Source attributes use the first matching Map Layer feature." : "");
			$card.find(".cpv2-back-dimension, .cpv2-back-measure, .cpv2-card-back-apply-btn").prop("disabled", false);
		}).catch(function (error) {
			if ($card.data("spatial-request") !== request) return;
			$card.find(".cpv2-back-dimension, .cpv2-back-measure").html(that.getFieldOptionsHtml([], "", true));
			$card.find(".cpv2-back-spatial-status").text(error.message);
			that.setBuilderStatus(error.message);
			logger("ERROR", that.name + ": " + error.message);
		}).finally(function () {
			if ($card.data("spatial-request") !== request) return;
			spatialStatus.attr("aria-busy", "false");
		});
	}

	/**
	 * Function: applyCardBackConfig
	 * @param (string) cardId
	 * @returns (object|null) updated card
	 */
	applyCardBackConfig(cardId) {
		var card = this.getCardById(cardId);
		var $card = $("#cpv2-chart-cards .cpv2-card[data-card-id='" + cardId + "']");
		if (!card || $card.length === 0) return null;

		card.layerId = $card.find(".cpv2-back-layer").val() || "";
		card.intersectLayerId = $card.find(".cpv2-back-intersect-layer").val() || "";
		card.chartType = $card.find(".cpv2-back-chart-type").val() || "bar";
		card.dimensionField = $card.find(".cpv2-back-dimension").val() || "";
		card.measureField = $card.find(".cpv2-back-measure").val() || "";
		card.xAxisLabel = $card.find(".cpv2-back-x-axis-label").val().trim();
		card.yAxisLabel = $card.find(".cpv2-back-y-axis-label").val().trim();
		card.aggregation = $card.find(".cpv2-back-aggregation").val() || "count";
		card.topN = parseInt($card.find(".cpv2-back-topn").val(), 10) || 12;
		card.sortMode = $card.find(".cpv2-back-sort").val() || "value_desc";
		card.xLabelRotation = this.clampNumber($card.find(".cpv2-back-x-rotation").val(), 0, 90, 0);
		card.decimalPlaces = this.clampNumber($card.find(".cpv2-back-decimals").val(), 0, 6, 0);
		card.showDataLabels = $card.find(".cpv2-back-datalabels").is(":checked");
		card.colorPalette = $card.find(".cpv2-back-palette").val() || "default";
		card.lineTension = this.clampNumber($card.find(".cpv2-back-line-tension").val(), 0, 0.5, 0.15);
		card.nullHandling = $card.find(".cpv2-back-null-handling").val() || "include";
		card.showLegend = $card.find(".cpv2-back-legend").is(":checked");
		card.showGridlines = $card.find(".cpv2-back-gridlines").is(":checked");
		card.customClassesEnabled = $card.find(".cpv2-back-classes-enabled").is(":checked");
		var customClasses = [];
		$card.find(".cpv2-class-row").each(function () {
			var lbl = $(this).find(".cpv2-class-label-input").val().trim();
			var vals = $(this).find(".cpv2-class-values-input").val().trim();
			if (lbl) customClasses.push({ label: lbl, values: vals });
		});
		card.customClasses = customClasses;
		return card;
	}

	/**
	 * Function: resetConfigPanel
	 * @param () none
	 * @returns () nothing
	 */
	resetConfigPanel() {
		$("#cpv2-config-layer").html(this.getLayerOptionsHtml("", true)).val("");
		$("#cpv2-config-dimension").html(this.getFieldOptionsHtml([], "", true));
		$("#cpv2-config-measure").html(this.getFieldOptionsHtml([], "", true));
		$("#cpv2-config-aggregation").val("count");
		$("#cpv2-config-topn").val(12);
		$("#cpv2-config-legend").prop("checked", true);
		$("#cpv2-config-gridlines").prop("checked", true);
		$("#cpv2-config-chart-type").val("bar");
		this.updateConfigTypeButtons("bar");
		$("#cpv2-config-filters").empty();
		$("#cpv2-layer-meta").text("No chart selected.");
	}

	/**
	 * Function: syncConfigPanelFromActiveCard
	 * @param (boolean) forceRefresh
	 * @param () none
	 * @returns (Promise) async sync task
	 */
	syncConfigPanelFromActiveCard(forceRefresh) {
		var card = this.getCardById(this.activeCardId);
		if (!card) return Promise.resolve();

		var chartableLayers = this.getChartableLayers();
		var hasCardLayer = false;
		$.each(chartableLayers, function (i, layerInfo) {
			if (String(layerInfo.id) === String(card.layerId || "")) {
				hasCardLayer = true;
				return false;
			}
		});

		if ((!card.layerId || !hasCardLayer) && chartableLayers.length > 0) {
			card.layerId = String(chartableLayers[0].id);
			card.dimensionField = "";
			card.measureField = "";
			card.filters = [];
		}

		$("#cpv2-config-layer")
			.html(this.getLayerOptionsHtml(card.layerId, true))
			.val(card.layerId || "");
		$("#cpv2-config-aggregation").val(card.aggregation || "count");
		$("#cpv2-config-topn").val(card.topN || 12);
		$("#cpv2-config-legend").prop("checked", card.showLegend !== false);
		$("#cpv2-config-gridlines").prop("checked", card.showGridlines !== false);
		$("#cpv2-config-chart-type").val(card.chartType || "bar");
		this.updateConfigTypeButtons(card.chartType || "bar");

		var that = this;
		return this.loadCardData(card, !!forceRefresh).then(function (payload) {
			var fields = payload.fields || [];
			$("#cpv2-config-dimension").html(that.getFieldOptionsHtml(fields, card.dimensionField, true));
			$("#cpv2-config-measure").html(that.getFieldOptionsHtml(fields, card.measureField, true));
			that.renderConfigFilters(card, fields);
			var layer = getLayerById(card.intersectLayerId || card.layerId);
			var layerTitle = layer && layer.get("title") ? layer.get("title") : "Unknown Layer";
			$("#cpv2-layer-meta").html("<span class='cpv2-active-chip'>Active Chart</span> " + that.escapeHtml(card.title) + " | " + that.escapeHtml(layerTitle));
		}).catch(function (error) {
			that.setBuilderStatus(error.message);
			logger("ERROR", that.name + ": " + error.message);
		});
	}

	/**
	 * Function: applyConfigPanelToActiveCard
	 * @param () none
	 * @returns () nothing
	 */
	applyConfigPanelToActiveCard() {
		var card = this.getCardById(this.activeCardId);
		if (!card) return;

		// Global config panel may be intentionally hidden when using per-card flip editing only.
		if ($("#cpv2-config-layer").length === 0) {
			return;
		}

		card.layerId = $("#cpv2-config-layer").val() || card.layerId;
		card.chartType = $("#cpv2-config-chart-type").val() || card.chartType;
		card.dimensionField = $("#cpv2-config-dimension").val() || "";
		card.measureField = $("#cpv2-config-measure").val() || "";
		card.aggregation = $("#cpv2-config-aggregation").val() || "count";
		card.topN = parseInt($("#cpv2-config-topn").val(), 10) || 12;
		card.showLegend = $("#cpv2-config-legend").is(":checked");
		card.showGridlines = $("#cpv2-config-gridlines").is(":checked");
		card.filters = this.collectConfigFilters();
	}

	/**
	 * Function: setActiveCard
	 * @param (string) cardId
	 * @returns (Promise) async activation task
	 */
	setActiveCard(cardId) {
		if (!cardId) {
			this.activeCardId = null;
			$("#cpv2-chart-cards .cpv2-card").removeClass("active");
			this.resetConfigPanel();
			return Promise.resolve();
		}

		if (!this.getCardById(cardId)) {
			this.activeCardId = null;
			$("#cpv2-chart-cards .cpv2-card").removeClass("active");
			this.resetConfigPanel();
			return Promise.resolve();
		}

		this.activeCardId = cardId;
		$("#cpv2-chart-cards .cpv2-card").removeClass("active");
		$("#cpv2-chart-cards .cpv2-card[data-card-id='" + cardId + "']").addClass("active");
		return this.syncConfigPanelFromActiveCard();
	}

	/**
	 * Function: renderChartList
	 * @param () none
	 * @returns () nothing
	 */
	renderChartList() {
		var list = $("#cpv2-chart-list");
		list.empty();
		$.each(this.builderCards, function (i, card) {
			list.append(
				"<div class='cpv2-chart-list-item' data-card-id='" +
					card.id +
					"' draggable='true'>" +
					"<span class='cpv2-chart-list-title'>" +
					(i + 1) +
					". " +
					card.title +
					"</span>" +
					"<span class='text-muted'>" +
					card.chartType +
					"</span>" +
					"</div>",
			);
		});
	}

	/**
	 * Function: syncBuilderOrderFromChartListDom
	 * @param () none
	 * @returns () nothing
	 * Sync chart card order from the draggable chart list order.
	 */
	syncBuilderOrderFromChartListDom() {
		var that = this;
		var activeCardId = this.activeCardId;
		var flippedCardIds = [];

		$("#cpv2-chart-cards .cpv2-card.is-flipped").each(function () {
			flippedCardIds.push($(this).data("card-id"));
		});

		this.collectBuilderStateFromDom();

		var cardsById = {};
		$.each(this.builderCards, function (i, card) {
			cardsById[String(card.id)] = card;
		});

		var reordered = [];
		$("#cpv2-chart-list .cpv2-chart-list-item").each(function () {
			var cardId = String($(this).data("card-id") || "");
			if (cardsById[cardId]) {
				reordered.push(cardsById[cardId]);
			}
		});

		if (reordered.length !== this.builderCards.length) {
			return;
		}

		this.builderCards = reordered;
		this.renderBuilderCards();

		$.each(flippedCardIds, function (i, cardId) {
			$("#cpv2-chart-cards .cpv2-card[data-card-id='" + cardId + "']").addClass("is-flipped");
		});

		if (activeCardId && this.getCardById(activeCardId)) {
			this.setActiveCard(activeCardId);
		} else if (this.builderCards.length > 0) {
			this.setActiveCard(this.builderCards[0].id);
		}

		this.saveBuilderLayout(false);
		this.setBuilderStatus("Chart order updated.");
	}

	/**
	 * Function: restoreRenderedChartsAfterCardRender
	 * @param () none
	 * @returns () nothing
	 */
	restoreRenderedChartsAfterCardRender() {
		var that = this;
		var chartIdsToRestore = [];

		$.each(this.builderCharts, function (cardId, chart) {
			if (!that.getCardById(cardId)) {
				if (chart && typeof chart.destroy === "function") {
					chart.destroy();
				}
				delete that.builderCharts[cardId];
				return;
			}
			chartIdsToRestore.push(cardId);
		});

		$.each(chartIdsToRestore, function (i, cardId) {
			if (that.builderCharts[cardId] && typeof that.builderCharts[cardId].destroy === "function") {
				that.builderCharts[cardId].destroy();
				delete that.builderCharts[cardId];
			}
			that.renderCardChart(cardId);
		});
	}

	/**
	 * Function: renderBuilderCards
	 * @param () none
	 * @returns () nothing
	 */
	renderBuilderCards() {
		var that = this;
		var container = $("#cpv2-chart-cards");
		container.empty();

		if (!this.builderCards || this.builderCards.length === 0) {
			this.renderChartList();
			return;
		}

		$.each(this.builderCards, function (index, card) {
			if (!card.layerId) {
				var layers = that.getChartableLayers();
				card.layerId = layers.length > 0 ? String(layers[0].id) : "";
			}
			var fields = that.getCardCachedFields(card);

			container.append(
				"<div class='cpv2-card" +
					(that.activeCardId === card.id ? " active" : "") +
					"' data-card-id='" +
					card.id +
					"'>" +
					"<div class='cpv2-card-loading'><div class='cpv2-card-spinner'></div><div class='cpv2-card-loading-text'>Loading...</div></div>" +
					"<div class='cpv2-card-flip'>" +
					"<div class='cpv2-card-face cpv2-card-front'>" +
					"<div class='cpv2-card-head'>" +
					"<input type='text' class='cpv2-card-title-input' value='" +
					that.escapeHtml(card.title) +
					"'>" +
					"<div class='cpv2-card-tools'>" +
					"<button type='button' class='cpv2-icon-btn cpv2-card-select-btn'>Edit</button>" +
					"<button type='button' class='cpv2-icon-btn cpv2-save-image-card-btn'>Download</button>" +
					"<button type='button' class='cpv2-icon-btn cpv2-delete-card-btn'>Delete</button>" +
					"</div>" +
					"</div>" +
					"<div class='cpv2-card-canvas-wrap'>" +
					"<canvas id='cpv2-card-canvas-" +
					card.id +
					"' class='cpv2-card-canvas'></canvas>" +
					"</div>" +
					"<div class='cpv2-card-foot'></div>" +
					"</div>" +
					"<div class='cpv2-card-face cpv2-card-back'>" +
					"<div class='cpv2-card-head'>" +
					"<div class='cpv2-card-title'>Chart Settings</div>" +
					"<div class='cpv2-card-tools'>" +
					"<button type='button' class='cpv2-icon-btn cpv2-card-back-apply-btn'>Update & Back</button>" +
					"</div>" +
					"</div>" +
					"<div class='cpv2-back-grid'>" +
					"<div class='cpv2-back-wide'><label class='cpv2-builder-label'>Map Layer</label><select class='form-select form-select-sm cpv2-back-layer'>" +
					that.getLayerOptionsHtml(card.layerId, true) +
					"</select></div>" +
					"<div class='cpv2-back-wide cpv2-spatial-section'>" +
					"<label class='cpv2-builder-label'>Spatial Analysis - Intersect</label>" +
					"<p class='cpv2-spatial-help'>Use Map Layer features (or its Select Tool selection) to find intersecting features in another layer. Choose X/Y attributes from either layer. Each target feature is one chart record; source attributes come from its first matching Map Layer feature. WMS search layers use the current map extent.</p>" +
					"<label class='cpv2-builder-label'>Layer to intersect and chart</label>" +
					"<select class='form-select form-select-sm cpv2-back-intersect-layer'>" +
					that.getLayerOptionsHtml(card.intersectLayerId, true).replace("-- Select Layer --", "None - chart Map Layer directly") +
					"</select><div class='cpv2-back-spatial-status' role='status' aria-live='polite'></div></div>" +
					"<div><label class='cpv2-builder-label'>Chart Type</label><select class='form-select form-select-sm cpv2-back-chart-type'>" +
					that.getChartTypeOptionsHtml(card.chartType || "bar") +
					"</select></div>" +
					"<div><label class='cpv2-builder-label'>Aggregation</label><select class='form-select form-select-sm cpv2-back-aggregation'><option value='count'" +
					(card.aggregation === "count" ? " selected" : "") +
					">Count</option><option value='sum'" +
					(card.aggregation === "sum" ? " selected" : "") +
					">Sum</option><option value='avg'" +
					(card.aggregation === "avg" ? " selected" : "") +
					">Average</option><option value='min'" +
					(card.aggregation === "min" ? " selected" : "") +
					">Min</option><option value='max'" +
					(card.aggregation === "max" ? " selected" : "") +
					">Max</option></select></div>" +
					"<div><label class='cpv2-builder-label'>X-Axis (Dimension)</label><select class='form-select form-select-sm cpv2-back-dimension'>" +
					that.getFieldOptionsHtml(fields, card.dimensionField, true) +
					"</select></div>" +
					"<div><label class='cpv2-builder-label'>Y-Axis (Measure)</label><select class='form-select form-select-sm cpv2-back-measure'>" +
					that.getFieldOptionsHtml(fields, card.measureField, true) +
					"</select></div>" +
					"<div><label class='cpv2-builder-label'>X-Axis Label (Custom)</label><input type='text' class='form-control form-control-sm cpv2-back-x-axis-label' value='" +
					that.escapeHtml(card.xAxisLabel || "") +
					"' placeholder='Defaults to dimension field'></div>" +
					"<div><label class='cpv2-builder-label'>Y-Axis Label (Custom)</label><input type='text' class='form-control form-control-sm cpv2-back-y-axis-label' value='" +
					that.escapeHtml(card.yAxisLabel || "") +
					"' placeholder='Defaults to aggregation label'></div>" +
					"<div><label class='cpv2-builder-label'>Top N</label><input type='number' min='0' step='1' value='" +
					(card.topN || 12) +
					"' class='form-control form-control-sm cpv2-back-topn'></div>" +
					"<div><label class='cpv2-builder-label'>Sort</label><select class='form-select form-select-sm cpv2-back-sort'><option value='value_desc'" +
					(card.sortMode === "value_desc" || !card.sortMode ? " selected" : "") +
					">Value (High-Low)</option><option value='value_asc'" +
					(card.sortMode === "value_asc" ? " selected" : "") +
					">Value (Low-High)</option><option value='label_asc'" +
					(card.sortMode === "label_asc" ? " selected" : "") +
					">Label (A-Z)</option><option value='label_desc'" +
					(card.sortMode === "label_desc" ? " selected" : "") +
					">Label (Z-A)</option></select></div>" +
					"<div><label class='cpv2-builder-label'>Decimals</label><input type='number' min='0' max='6' step='1' value='" +
					that.clampNumber(card.decimalPlaces, 0, 6, 0) +
					"' class='form-control form-control-sm cpv2-back-decimals'></div>" +
					"<div><label class='cpv2-builder-label'>Palette</label><select class='form-select form-select-sm cpv2-back-palette'><option value='default'" +
					((card.colorPalette || "default") === "default" ? " selected" : "") +
					">Default</option><option value='muted'" +
					(card.colorPalette === "muted" ? " selected" : "") +
					">Muted</option><option value='high_contrast'" +
					(card.colorPalette === "high_contrast" ? " selected" : "") +
					">High Contrast</option><option value='color_blind_safe'" +
					(card.colorPalette === "color_blind_safe" ? " selected" : "") +
					">Color Blind Safe</option></select></div>" +
					"<div><label class='cpv2-builder-label'>Null Dimensions</label><select class='form-select form-select-sm cpv2-back-null-handling'><option value='include'" +
					((card.nullHandling || "include") === "include" ? " selected" : "") +
					">Include as Unknown</option><option value='exclude'" +
					(card.nullHandling === "exclude" ? " selected" : "") +
					">Exclude</option></select></div>" +
					"<div><label class='cpv2-builder-label'>X Label Rotation</label><input type='range' min='0' max='90' step='5' value='" +
					that.clampNumber(card.xLabelRotation, 0, 90, 0) +
					"' class='form-range cpv2-back-x-rotation'><div class='cpv2-back-range-value cpv2-back-x-rotation-value'>" +
					that.clampNumber(card.xLabelRotation, 0, 90, 0) +
					"deg</div></div>" +
					"<div><label class='cpv2-builder-label'>Line Smoothness</label><input type='range' min='0' max='0.5' step='0.05' value='" +
					that.clampNumber(card.lineTension, 0, 0.5, 0.15) +
					"' class='form-range cpv2-back-line-tension'><div class='cpv2-back-range-value cpv2-back-line-tension-value'>" +
					that.clampNumber(card.lineTension, 0, 0.5, 0.15).toFixed(2) +
					"</div></div>" +
					"<div class='cpv2-back-wide cpv2-back-toggle-row'><label class='form-check-label me-3'><input class='form-check-input cpv2-back-legend' type='checkbox'" +
					(card.showLegend !== false ? " checked" : "") +
					"> Show Legend</label><label class='form-check-label me-3'><input class='form-check-input cpv2-back-gridlines' type='checkbox'" +
					(card.showGridlines !== false ? " checked" : "") +
					"> Show Gridlines</label><label class='form-check-label me-3'><input class='form-check-input cpv2-back-datalabels' type='checkbox'" +
					(card.showDataLabels ? " checked" : "") +
					"> Show Data Labels</label></div>" +
					"<div class='cpv2-back-wide cpv2-classes-section'>" +
					"<div class='cpv2-classes-header'>" +
					"<input class='form-check-input cpv2-back-classes-enabled' type='checkbox'" +
					(card.customClassesEnabled ? " checked" : "") +
					">" +
					"<label class='cpv2-builder-label mb-0'>Custom Classes (group X values)</label>" +
					"<button type='button' class='cpv2-classes-add-btn'>+ Add Class</button>" +
					"</div>" +
					"<div class='cpv2-classes-body" +
					(card.customClassesEnabled ? " is-active" : "") +
					"'>" +
					"<div class='cpv2-classes-hint'>Separate rules with commas. Text values match any listed value (OR), while numeric comparisons are combined (AND). Example: <code>Active, Pending</code> matches either value; <code>&gt;=100, &lt;=500</code> means between 100 and 500.</div>" +
					(function () {
						var rowsHtml = "";
						$.each(card.customClasses || [], function (ci, cls) {
							rowsHtml +=
								"<div class='cpv2-class-row'>" +
								"<input type='text' class='form-control form-control-sm cpv2-class-label-input' placeholder='Class name' value='" +
								that.escapeHtml(cls.label || "") +
								"'>" +
								"<input type='text' class='form-control form-control-sm cpv2-class-values-input' placeholder='value1, value2, ...' value='" +
								that.escapeHtml(cls.values || "") +
								"'>" +
								"<button type='button' class='cpv2-class-remove-btn' title='Remove'>x</button>" +
								"</div>";
						});
						return rowsHtml;
					})() +
					"</div>" +
					"</div>" +
					"</div>" +
					"</div>" +
					"</div>" +
					"</div>",
			);
		});

		this.renderChartList();
		this.restoreRenderedChartsAfterCardRender();
	}

	/**
	 * Function: renderCardChart
	 * @param (string) cardId
	 * @returns () nothing
	 */
	renderCardChart(cardId) {
		var cardEl = $("#cpv2-chart-cards .cpv2-card[data-card-id='" + cardId + "']");
		if (cardEl.length === 0) return;

		var card = this.collectCardStateFromDom(cardEl);
		var footer = cardEl.find(".cpv2-card-foot");
		var that = this;
		var request = (this.builderRenderRequests[cardId] || 0) + 1;
		this.builderRenderRequests[cardId] = request;
		var clearChart = function () {
			if (that.builderCharts[cardId]) {
				that.clearBuilderChartHoverHighlight(cardId);
				that.builderCharts[cardId].destroy();
				delete that.builderCharts[cardId];
			}
			delete that.builderSpatialFeaturesByCardId[cardId];
		};
		clearChart();

		if (!card.layerId) {
			footer.text("Select a map layer.");
			return;
		}

		if (!card.dimensionField) {
			footer.text("Select a dimension field.");
			return;
		}

		if (card.aggregation !== "count" && !card.measureField) {
			footer.text("Select a numeric Y-axis field for " + card.aggregation.toUpperCase() + ".");
			return;
		}

		footer.text(card.intersectLayerId ? "Finding intersecting features..." : "Loading layer data...");
		return this.loadCardData(card, false).then(function (payload) {
			if (that.builderRenderRequests[cardId] !== request || !cardEl[0].isConnected) return;
			if (payload.requiresSpatialSelection) {
				footer.text("Select an intersect layer in Chart Settings to run analysis.");
				return;
			}
			that.ensureChartJsPluginsRegistered();
			var records = payload.records || [];
			var layer = getLayerById(card.intersectLayerId || card.layerId);
			var selectionKey = String(card.layerId);
			if (!card.intersectLayerId && layer && layer.getVisible() === true && Object.prototype.hasOwnProperty.call(that.selectedRecordsByLayerId, selectionKey)) {
				records = that.selectedRecordsByLayerId[selectionKey] || [];
			}
			if (card.intersectLayerId) that.builderSpatialFeaturesByCardId[card.id] = payload.features || [];
			var filtered = that.applyFiltersToRecords(records, card.filters);
			var summary = that.aggregateRecords(filtered, card);
			if (!summary.labels || summary.labels.length === 0) {
				footer.text("No results. Try adjusting filters or fields.");
				return;
			}

			var canvasId = "cpv2-card-canvas-" + card.id;
			var canvas = document.getElementById(canvasId);
			if (!canvas) return;

			if (that.builderCharts[card.id]) {
				that.clearBuilderChartHoverHighlight(card.id);
				that.builderCharts[card.id].destroy();
				delete that.builderCharts[card.id];
			}

			var colors = that.generateChartColors(summary.data.length);
			colors = that.generateChartColors(summary.data.length, card.colorPalette);
			var layerTitle = layer && layer.get("title") ? layer.get("title") : "Layer";
			var yLabel = card.aggregation === "count" ? "Count" : card.aggregation.toUpperCase() + " of " + card.measureField;
			var xAxisTitle = card.xAxisLabel || card.dimensionField;
			var yAxisTitle = card.yAxisLabel || yLabel;
			var chartType = card.chartType || "bar";
			var xLabelRotation = that.clampNumber(card.xLabelRotation, 0, 90, 0);
			var lineTension = that.clampNumber(card.lineTension, 0, 0.5, 0.15);

			var dataset = {
				label: yAxisTitle,
				data: summary.data,
				backgroundColor: colors,
				borderColor: colors,
				borderWidth: 1,
			};

			if (chartType === "line") {
				dataset.fill = false;
				dataset.tension = lineTension;
			}

			if (chartType === "scatter" || chartType === "bubble") {
				dataset.data = $.map(summary.data, function (yVal, i) {
					var parsedX = parseFloat(summary.labels[i]);
					var xVal = isNaN(parsedX) ? i + 1 : parsedX;
					var point = { x: xVal, y: yVal, _label: summary.labels[i] };
					if (chartType === "bubble") {
						point.r = Math.max(4, Math.min(24, Math.abs(yVal) / 3));
					}
					return point;
				});
				dataset.backgroundColor = "rgba(59,130,246,0.35)";
				dataset.borderColor = "rgba(37,99,235,0.95)";
			}

			var chartOptions = {
				responsive: true,
				maintainAspectRatio: false,
				onHover: function (evt, activeElements, chartInstance) {
					if (!activeElements || activeElements.length === 0) {
						that.clearBuilderChartHoverHighlight(card.id);
						return;
					}

					var active = activeElements[0];
					var hoveredLabel = null;
					if ((chartType === "scatter" || chartType === "bubble") && chartInstance && chartInstance.data && chartInstance.data.datasets) {
						var rawPoint = chartInstance.data.datasets[active.datasetIndex] && chartInstance.data.datasets[active.datasetIndex].data ? chartInstance.data.datasets[active.datasetIndex].data[active.index] : null;
						hoveredLabel = rawPoint && rawPoint._label != null ? String(rawPoint._label) : null;
					} else if (chartInstance && chartInstance.data && chartInstance.data.labels) {
						hoveredLabel = chartInstance.data.labels[active.index] != null ? String(chartInstance.data.labels[active.index]) : null;
					}

					that.applyBuilderChartHoverHighlight(card, hoveredLabel, summary.featureUidsByLabel);
				},
				plugins: {
					title: {
						display: true,
						text: card.title + " (" + layerTitle + ")",
					},
					legend: {
						display: card.showLegend,
					},
					tooltip: {
						callbacks: {
							label: function (context) {
								var value = null;
								if (typeof context.raw === "number") {
									value = context.raw;
								} else if (context.raw && typeof context.raw === "object" && context.raw.y != null) {
									value = context.raw.y;
								} else if (context.parsed && typeof context.parsed === "number") {
									value = context.parsed;
								} else if (context.parsed && typeof context.parsed === "object" && context.parsed.y != null) {
									value = context.parsed.y;
								}

								if (value == null) {
									return context.dataset && context.dataset.label ? context.dataset.label + ":" : "";
								}

								var formatted = that.formatChartNumber(value, card);
								return (context.dataset && context.dataset.label ? context.dataset.label + ": " : "") + formatted;
							},
						},
					},
					datalabels: {
						display: !!card.showDataLabels,
						anchor: "end",
						align: ["pie", "doughnut", "polarArea", "radar"].indexOf(chartType) >= 0 ? "end" : "top",
						offset: 6,
						clamp: true,
						formatter: function (value) {
							var labelValue = value;
							if (value && typeof value === "object" && value.y != null) {
								labelValue = value.y;
							}
							return that.formatChartNumber(labelValue, card);
						},
					},
				},
			};

			if (chartType === "radar") {
				chartOptions.scales = {
					r: {
						ticks: {
							callback: function (value) {
								return that.formatChartNumber(value, card);
							},
						},
						grid: {
							display: card.showGridlines,
						},
					},
				};
			} else if (chartType === "scatter" || chartType === "bubble") {
				chartOptions.scales = {
					x: {
						title: {
							display: true,
							text: xAxisTitle,
						},
						grid: {
							display: card.showGridlines,
						},
					},
					y: {
						title: {
							display: true,
							text: yAxisTitle,
						},
						ticks: {
							callback: function (value) {
								return that.formatChartNumber(value, card);
							},
						},
						grid: {
							display: card.showGridlines,
						},
					},
				};

				chartOptions.plugins.tooltip = {
					callbacks: {
						title: function (items) {
							if (!items || items.length === 0 || !items[0].raw) return "";
							return items[0].raw._label || "";
						},
					},
				};
			} else if (["pie", "doughnut", "polarArea"].indexOf(chartType) === -1) {
				chartOptions.scales = {
					x: {
						title: {
							display: true,
							text: xAxisTitle,
						},
						ticks: {
							maxRotation: xLabelRotation,
							minRotation: xLabelRotation,
						},
						grid: {
							display: card.showGridlines,
						},
					},
					y: {
						beginAtZero: true,
						title: {
							display: true,
							text: yAxisTitle,
						},
						ticks: {
							stepSize: card.aggregation === "count" ? 1 : undefined,
							precision: card.aggregation === "count" ? 0 : undefined,
							callback: function (value) {
								// Count charts should only show whole numbers.
								if (card.aggregation === "count" && Math.floor(value) !== value) {
									return "";
								}
								return that.formatChartNumber(value, card);
							},
						},
						grid: {
							display: card.showGridlines,
						},
					},
				};
			}

			that.builderCharts[card.id] = new Chart(canvas, {
				type: chartType,
				data: {
					labels: summary.labels,
					datasets: [dataset],
				},
				options: chartOptions,
			});

			$(canvas)
				.off("mouseleave.cpv2hover")
				.on("mouseleave.cpv2hover", function () {
					that.clearBuilderChartHoverHighlight(card.id);
				});

			footer.text("Rendered " + summary.labels.length + " categories from " + filtered.length +
				(card.intersectLayerId ? " intersecting target features (source attributes: first match)." : " filtered records."));

			setTimeout(function () {
				var windowId = that.pcfg && that.pcfg.windowId ? that.pcfg.windowId : "chart-plugin-toolbar";
				app.plugins.MultiFloatingWindow.resetHeight(windowId);
			}, 20);
		}).catch(function (error) {
			if (that.builderRenderRequests[cardId] !== request || !cardEl[0].isConnected) return;
			clearChart();
			footer.text(error.message);
			that.setBuilderStatus(error.message);
			logger("ERROR", that.name + ": " + error.message);
		});
	}

	/**
	 * Function: saveBuilderLayout
	 * @param () none
	 * @returns () nothing
	 */
	saveBuilderLayout(showStatus, collectFromDom) {
		showStatus = typeof showStatus === "boolean" ? showStatus : true;
		collectFromDom = typeof collectFromDom === "boolean" ? collectFromDom : true;
		if (collectFromDom) {
			this.collectBuilderStateFromDom();
		}
		var layout = {
			cards: this.builderCards,
			cardCounter: this.builderCardCounter,
		};
		if (!layout.cards || layout.cards.length === 0) {
			var removeSuccess = lsRemoveItem(this.getBuilderLayoutStorageKey());
			if (showStatus) {
				this.setBuilderStatus(removeSuccess ? "Layout cleared." : "Could not clear layout.");
			}
			return removeSuccess;
		}

		var success = lsStoreItem(this.getBuilderLayoutStorageKey(), layout);
		if (showStatus) {
			this.setBuilderStatus(success ? "Layout saved." : "Could not save layout.");
		}
		return success;
	}

	/**
	 * Function: clearBuilderLayout
	 * @param (boolean) showStatus
	 * @returns (boolean) success
	 */
	clearBuilderLayout(showStatus) {
		showStatus = typeof showStatus === "boolean" ? showStatus : true;
		var success = lsRemoveItem(this.getBuilderLayoutStorageKey());
		if (showStatus) {
			this.setBuilderStatus(success ? "Layout cleared." : "Could not clear layout.");
		}
		return success;
	}

	/**
	 * Function: loadBuilderLayout
	 * @param () none
	 * @returns (object|null) saved layout
	 */
	loadBuilderLayout() {
		var defaultLayout = this.getDefaultConfigBuilderLayout();
		if (defaultLayout && defaultLayout.cards && defaultLayout.cards.length > 0) {
			return defaultLayout;
		}

		var layout = lsRetrieveItem(this.getBuilderLayoutStorageKey());
		if (!layout || typeof layout !== "object") return null;
		if (!Array.isArray(layout.cards)) return null;
		return layout;
	}

	/**
	 * Function: resolveDefaultConfigLayerId
	 * @param (object) rawCard
	 * @returns (string) layer id
	 * Resolve a stable layer id for app-config defaults.
	 */
	resolveDefaultConfigLayerId(rawCard) {
		if (!rawCard || typeof rawCard !== "object") return "";

		if (rawCard.layerId != null && String(rawCard.layerId) !== "") {
			return String(rawCard.layerId);
		}

		if (rawCard.layerTitle != null && String(rawCard.layerTitle).trim() !== "") {
			var wantedTitle = String(rawCard.layerTitle).trim().toLowerCase();
			var layers = this.getChartableLayers();
			for (var i = 0; i < layers.length; i++) {
				var layerTitle = String(layers[i].title || "")
					.trim()
					.toLowerCase();
				if (layerTitle === wantedTitle) {
					return String(layers[i].id);
				}
			}
		}

		return "";
	}

	/**
	 * Function: getDefaultConfigBuilderLayout
	 * @param () none
	 * @returns (object|null) normalized default layout from app config
	 * Supports:
	 * - defaultChartConfig: { cards: [...] }
	 * - defaultChartConfig: [ ...cards ]
	 */
	getDefaultConfigBuilderLayout() {
		if (!this.pcfg) {
			return null;
		}
		var candidate = null;
		//
		// New preferred format
		//
		if (Array.isArray(this.pcfg.cards)) {
			candidate = {
				cards: this.pcfg.cards,
				cardCounter: this.pcfg.cards.length,
			};
		} else if (this.pcfg.defaultChartConfig) {
			//
			// Legacy defaultChartConfig support
			//
			var raw = this.pcfg.defaultChartConfig;
			if (Array.isArray(raw)) {
				candidate = {
					cards: raw,
					cardCounter: raw.length,
				};
			} else if (raw && typeof raw === "object" && Array.isArray(raw.cards)) {
				candidate = {
					cards: raw.cards,
					cardCounter: raw.cardCounter || raw.cards.length,
				};
			}
		}
		if (!candidate || !candidate.cards || candidate.cards.length === 0) {
			return null;
		}
		var that = this;
		var mapped = {
			cards: $.map(candidate.cards, function (card) {
				if (!card || typeof card !== "object") {
					return null;
				}
				var cardClone = $.extend(true, {}, card);
				//
				// Resolve layerTitle -> layerId
				//
				cardClone.layerId = that.resolveDefaultConfigLayerId(cardClone);
				cardClone.intersectLayerId = that.resolveDefaultConfigLayerId({
					layerId: cardClone.intersectLayerId,
					layerTitle: cardClone.intersectLayerTitle,
				});
				return cardClone;
			}),
			cardCounter: candidate.cardCounter,
		};
		var normalized = this.normalizeImportedBuilderLayout(mapped);
		if (!normalized || !normalized.cards || normalized.cards.length === 0) {
			return null;
		}
		return normalized;
	}

	/**
	 * Function: normalizeImportedBuilderLayout
	 * @param (object) layout
	 * @returns (object|null) normalized layout
	 */
	normalizeImportedBuilderLayout(layout) {
		if (!layout || typeof layout !== "object") return null;
		if (!Array.isArray(layout.cards)) return null;

		var validChartTypes = ["bar", "line", "pie", "doughnut", "polarArea", "radar", "scatter", "bubble"];
		var validAgg = ["count", "sum", "avg", "min", "max"];
		var validSortMode = ["value_desc", "value_asc", "label_asc", "label_desc"];
		var validPalettes = ["default", "muted", "high_contrast", "color_blind_safe"];
		var validNullHandling = ["include", "exclude"];
		var normalizedCards = [];
		var usedIds = {};
		var maxIdCounter = 0;

		$.each(layout.cards, function (index, rawCard) {
			if (!rawCard || typeof rawCard !== "object") return;

			var idBase = rawCard.id ? String(rawCard.id) : "card-" + (index + 1);
			var id = idBase;
			var dedupeCounter = 1;
			while (usedIds[id]) {
				dedupeCounter++;
				id = idBase + "-" + dedupeCounter;
			}
			usedIds[id] = true;

			var idMatch = /^card-(\d+)$/.exec(id);
			if (idMatch) {
				maxIdCounter = Math.max(maxIdCounter, parseInt(idMatch[1], 10));
			}

			var chartType = rawCard.chartType ? String(rawCard.chartType) : "bar";
			if (validChartTypes.indexOf(chartType) === -1) chartType = "bar";

			var aggregation = rawCard.aggregation ? String(rawCard.aggregation) : "count";
			if (validAgg.indexOf(aggregation) === -1) aggregation = "count";

			var topN = parseInt(rawCard.topN, 10);
			if (isNaN(topN) || topN <= 0) topN = 12;

			var sortMode = rawCard.sortMode ? String(rawCard.sortMode) : "value_desc";
			if (validSortMode.indexOf(sortMode) === -1) sortMode = "value_desc";

			var xLabelRotation = parseInt(rawCard.xLabelRotation, 10);
			if (isNaN(xLabelRotation)) xLabelRotation = 0;
			xLabelRotation = Math.max(0, Math.min(90, xLabelRotation));

			var decimalPlaces = parseInt(rawCard.decimalPlaces, 10);
			if (isNaN(decimalPlaces)) decimalPlaces = 0;
			decimalPlaces = Math.max(0, Math.min(6, decimalPlaces));

			var lineTension = parseFloat(rawCard.lineTension);
			if (isNaN(lineTension)) lineTension = 0.15;
			lineTension = Math.max(0, Math.min(0.5, lineTension));

			var colorPalette = rawCard.colorPalette ? String(rawCard.colorPalette) : "default";
			if (validPalettes.indexOf(colorPalette) === -1) colorPalette = "default";

			var nullHandling = rawCard.nullHandling ? String(rawCard.nullHandling) : "include";
			if (validNullHandling.indexOf(nullHandling) === -1) nullHandling = "include";

			var filters = [];
			if (Array.isArray(rawCard.filters)) {
				$.each(rawCard.filters, function (i, f) {
					if (!f || typeof f !== "object") return;
					filters.push({
						field: f.field == null ? "" : String(f.field),
						operator: f.operator == null ? "eq" : String(f.operator),
						value: f.value == null ? "" : String(f.value),
					});
				});
			}

			var customClasses = [];
			if (Array.isArray(rawCard.customClasses)) {
				$.each(rawCard.customClasses, function (i, cls) {
					if (!cls || typeof cls !== "object") return;
					var lbl = cls.label != null ? String(cls.label).trim() : "";
					if (!lbl) return;
					customClasses.push({
						label: lbl,
						values: cls.values != null ? String(cls.values) : "",
					});
				});
			}

			normalizedCards.push({
				id: id,
				title: rawCard.title ? String(rawCard.title) : "Chart " + (index + 1),
				layerId: rawCard.layerId == null ? "" : String(rawCard.layerId),
				intersectLayerId: rawCard.intersectLayerId == null ? "" : String(rawCard.intersectLayerId),
				chartType: chartType,
				dimensionField: rawCard.dimensionField == null ? "" : String(rawCard.dimensionField),
				measureField: rawCard.measureField == null ? "" : String(rawCard.measureField),
				xAxisLabel: rawCard.xAxisLabel == null ? "" : String(rawCard.xAxisLabel),
				yAxisLabel: rawCard.yAxisLabel == null ? "" : String(rawCard.yAxisLabel),
				aggregation: aggregation,
				topN: topN,
				sortMode: sortMode,
				xLabelRotation: xLabelRotation,
				decimalPlaces: decimalPlaces,
				showDataLabels: !!rawCard.showDataLabels,
				colorPalette: colorPalette,
				lineTension: lineTension,
				nullHandling: nullHandling,
				showLegend: rawCard.showLegend !== false,
				showGridlines: rawCard.showGridlines !== false,
				filters: filters,
				customClassesEnabled: !!rawCard.customClassesEnabled,
				customClasses: customClasses,
			});
		});

		if (normalizedCards.length === 0) return null;

		var importedCounter = parseInt(layout.cardCounter, 10);
		if (isNaN(importedCounter)) importedCounter = 0;

		return {
			cards: normalizedCards,
			cardCounter: Math.max(importedCounter, maxIdCounter, normalizedCards.length),
		};
	}

	/**
	 * Function: bindBuilderEvents
	 * @param () none
	 * @returns () nothing
	 */
	bindBuilderEvents() {
		var that = this;

		$(document).off("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card-select-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card-select-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			var cardEl = $(this).closest(".cpv2-card");
			var cardId = cardEl.data("card-id");
			that.collectBuilderStateFromDom();
			cardEl.addClass("is-loading");

			Promise.resolve(that.setActiveCard(cardId))
				.then(function () {
					return that.populateCardBackConfig(cardId, true);
				})
				.then(function () {
					$("#cpv2-chart-cards .cpv2-card").removeClass("is-flipped");
					$("#cpv2-chart-cards .cpv2-card[data-card-id='" + cardId + "']").addClass("is-flipped");
					that.setBuilderStatus("Editing chart settings on back side.");
				})
				.catch(function () {
					that.setBuilderStatus("Could not load chart settings for editing.");
				})
				.finally(function () {
					cardEl.removeClass("is-loading");
				});
		});

		$(document).off("change.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-layer, #cpv2-chart-cards .cpv2-back-intersect-layer");
		$(document).on("change.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-layer, #cpv2-chart-cards .cpv2-back-intersect-layer", function () {
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			var card = that.applyCardBackConfig(cardId);
			if (!card) return;
			card.dimensionField = "";
			card.measureField = "";
			card.filters = [];
			delete that.builderSpatialDataByCardId[cardId];
			that.renderCardChart(cardId);
			that.populateCardBackConfig(cardId, true, !!card.intersectLayerId);
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card-back-apply-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card-back-apply-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			that.applyCardBackConfig(cardId);
			that.renderChartList();
			that.renderCardChart(cardId);
			$("#cpv2-chart-cards .cpv2-card[data-card-id='" + cardId + "']").removeClass("is-flipped");
			if (that.activeCardId === cardId) {
				that.syncConfigPanelFromActiveCard();
			}
			that.saveBuilderLayout(false);
			that.setBuilderStatus("Chart settings updated.");
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card", function (e) {
			if ($(e.target).closest(".cpv2-card-tools").length > 0) return;
			var cardId = $(this).data("card-id");
			that.collectBuilderStateFromDom();
			that.setActiveCard(cardId);
		});

		$(document).off("change.chartpluginbuilder", "#cpv2-config-layer");
		$(document).on("change.chartpluginbuilder", "#cpv2-config-layer", function () {
			var selectedLayerId = $(this).val() || "";
			var active = that.getCardById(that.activeCardId);

			if (!active) {
				if (!selectedLayerId) {
					$("#cpv2-config-dimension").html(that.getFieldOptionsHtml([], "", true));
					$("#cpv2-config-measure").html(that.getFieldOptionsHtml([], "", true));
					$("#cpv2-layer-meta").text("No chart selected.");
					that.setBuilderStatus("Select a layer, then click Add Chart.");
					return;
				}

				that.loadBuilderLayerData(selectedLayerId, true).then(function (payload) {
					var fields = payload.fields || [];
					$("#cpv2-config-dimension").html(that.getFieldOptionsHtml(fields, "", true));
					$("#cpv2-config-measure").html(that.getFieldOptionsHtml(fields, "", true));
					that.renderConfigFilters({ filters: [] }, fields);
					var layer = getLayerById(selectedLayerId);
					var layerTitle = layer && layer.get("title") ? layer.get("title") : "Unknown Layer";
					$("#cpv2-layer-meta").html("<span class='cpv2-active-chip'>Draft</span> No chart card yet | " + that.escapeHtml(layerTitle));
					that.setBuilderStatus("Layer loaded. Choose X/Y fields, then click Add Chart.");
				});
				return;
			}

			active.layerId = selectedLayerId;
			active.dimensionField = "";
			active.measureField = "";
			active.filters = [];
			that.syncConfigPanelFromActiveCard(true);
			that.renderChartList();
		});

		$(document).off("click.chartpluginbuilder", ".cpv2-type-btn");
		$(document).on("click.chartpluginbuilder", ".cpv2-type-btn", function () {
			var type = $(this).data("chart-type") || "bar";
			$("#cpv2-config-chart-type").val(type);
			that.updateConfigTypeButtons(type);
			that.applyConfigPanelToActiveCard();
			that.renderChartList();
		});

		$(document).off("change.chartpluginbuilder", "#cpv2-config-dimension, #cpv2-config-measure, #cpv2-config-aggregation, #cpv2-config-topn, #cpv2-config-legend, #cpv2-config-gridlines");
		$(document).on("change.chartpluginbuilder", "#cpv2-config-dimension, #cpv2-config-measure, #cpv2-config-aggregation, #cpv2-config-topn, #cpv2-config-legend, #cpv2-config-gridlines", function () {
			that.applyConfigPanelToActiveCard();
			that.renderChartList();
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-config-add-filter-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-config-add-filter-btn", function () {
			var active = that.getCardById(that.activeCardId);
			if (!active) return;
			var fields = that.getCardCachedFields(active);
			$("#cpv2-config-filters").append(
				"<div class='cpv2-filter-row'>" +
					"<select class='form-select form-select-sm cpv2-config-filter-field'>" +
					that.getFieldOptionsHtml(fields, "", true) +
					"</select>" +
					"<select class='form-select form-select-sm cpv2-config-filter-operator'><option value='eq'>=</option><option value='neq'>!=</option><option value='contains'>contains</option><option value='gt'>&gt;</option><option value='gte'>&gt;=</option><option value='lt'>&lt;</option><option value='lte'>&lt;=</option></select>" +
					"<input type='text' class='form-control form-control-sm cpv2-config-filter-value'>" +
					"<button type='button' class='btn btn-outline-danger btn-sm cpv2-config-remove-filter-btn' title='Remove Filter'>x</button>" +
					"</div>",
			);
			that.applyConfigPanelToActiveCard();
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-config-filters .cpv2-config-remove-filter-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-config-filters .cpv2-config-remove-filter-btn", function () {
			$(this).closest(".cpv2-filter-row").remove();
			that.applyConfigPanelToActiveCard();
		});

		$(document).off("change.chartpluginbuilder", "#cpv2-config-filters .cpv2-config-filter-field, #cpv2-config-filters .cpv2-config-filter-operator, #cpv2-config-filters .cpv2-config-filter-value");
		$(document).on("change.chartpluginbuilder", "#cpv2-config-filters .cpv2-config-filter-field, #cpv2-config-filters .cpv2-config-filter-operator, #cpv2-config-filters .cpv2-config-filter-value", function () {
			that.applyConfigPanelToActiveCard();
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-config-build-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-config-build-btn", function () {
			that.applyConfigPanelToActiveCard();
			if (that.activeCardId) that.renderCardChart(that.activeCardId);
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-config-reset-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-config-reset-btn", function () {
			var active = that.getCardById(that.activeCardId);
			if (!active) return;
			var reset = that.getDefaultBuilderCard();
			active.layerId = active.layerId || reset.layerId;
			active.chartType = "bar";
			active.dimensionField = "";
			active.measureField = "";
			active.xAxisLabel = "";
			active.yAxisLabel = "";
			active.aggregation = "count";
			active.topN = 12;
			active.sortMode = reset.sortMode;
			active.xLabelRotation = reset.xLabelRotation;
			active.decimalPlaces = reset.decimalPlaces;
			active.showDataLabels = reset.showDataLabels;
			active.colorPalette = reset.colorPalette;
			active.lineTension = reset.lineTension;
			active.nullHandling = reset.nullHandling;
			active.showLegend = true;
			active.showGridlines = true;
			active.filters = [];
			that.syncConfigPanelFromActiveCard();
		});

		$(document).off("input.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-x-rotation");
		$(document).on("input.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-x-rotation", function () {
			var rotation = that.clampNumber($(this).val(), 0, 90, 0);
			$(this)
				.siblings(".cpv2-back-x-rotation-value")
				.text(rotation + "deg");
		});

		$(document).off("input.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-line-tension");
		$(document).on("input.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-line-tension", function () {
			var tension = that.clampNumber($(this).val(), 0, 0.5, 0.15);
			$(this).siblings(".cpv2-back-line-tension-value").text(tension.toFixed(2));
		});

		// Custom classes: toggle section visibility
		$(document).off("change.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-classes-enabled");
		$(document).on("change.chartpluginbuilder", "#cpv2-chart-cards .cpv2-back-classes-enabled", function () {
			var enabled = $(this).is(":checked");
			$(this).closest(".cpv2-classes-section").find(".cpv2-classes-body").toggleClass("is-active", enabled);
		});

		// Custom classes: add a new class row
		$(document).off("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-classes-add-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-classes-add-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			$(this)
				.closest(".cpv2-classes-section")
				.find(".cpv2-classes-body")
				.append(
					"<div class='cpv2-class-row'>" +
						"<input type='text' class='form-control form-control-sm cpv2-class-label-input' placeholder='Class name' value=''>" +
						"<input type='text' class='form-control form-control-sm cpv2-class-values-input' placeholder='value1, value2, ...' value=''>" +
						"<button type='button' class='cpv2-class-remove-btn' title='Remove'>x</button>" +
						"</div>",
				);
		});

		// Custom classes: remove a class row
		$(document).off("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-class-remove-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-class-remove-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			$(this).closest(".cpv2-class-row").remove();
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-add-chart-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-add-chart-btn", function () {
			var hasActive = !!that.getCardById(that.activeCardId);
			if (hasActive) {
				that.collectBuilderStateFromDom();
			}

			var c = that.getDefaultBuilderCard();
			var layers = that.getChartableLayers();
			if (!c.layerId && layers.length > 0) {
				c.layerId = String(layers[0].id);
			}
			var shouldOpenEditSide = that.builderCards.length === 0;
			that.builderCards.push(c);
			that.renderBuilderCards();
			that.setActiveCard(c.id).then(function () {
				if (shouldOpenEditSide) {
					that.populateCardBackConfig(c.id, true).then(function () {
						$("#cpv2-chart-cards .cpv2-card[data-card-id='" + c.id + "']").addClass("is-flipped");
						that.setBuilderPanelExpanded(false);
						that.setBuilderStatus("Editing chart settings on back side.");
						that.saveBuilderLayout(false);
					});
				} else {
					that.setBuilderPanelExpanded(false);
					that.setBuilderStatus("Added chart card.");
					that.saveBuilderLayout(false);
				}
			});
			// Collapse immediately, then re-assert in async callbacks above.
			that.setBuilderPanelExpanded(false);
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-data-menu-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-data-menu-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			var menu = $("#cpv2-data-menu");
			var isOpen = menu.hasClass("show");
			menu.toggleClass("show", !isOpen);
			menu.find(".dropdown-menu").toggleClass("show", !isOpen);
			$(this).attr("aria-expanded", !isOpen ? "true" : "false");
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-chart-builder");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-builder", function (e) {
			if ($(e.target).closest("#cpv2-data-menu").length === 0) {
				$("#cpv2-data-menu").removeClass("show");
				$("#cpv2-data-menu .dropdown-menu").removeClass("show");
				$("#cpv2-data-menu-btn").attr("aria-expanded", "false");
			}
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-save-chart-data-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-save-chart-data-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			that.collectBuilderStateFromDom();

			var payload = {
				version: 1,
				exportedAt: new Date().toISOString(),
				cards: that.builderCards,
				cardCounter: that.builderCardCounter,
			};

			var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
			var link = document.createElement("a");
			var appName = app && app.config && app.config.name ? String(app.config.name) : "app_name";
			var safeAppName = appName
				.trim()
				.replace(/\s+/g, "_")
				.replace(/[^a-zA-Z0-9_\-]/g, "_");
			if (!safeAppName) safeAppName = "app_name";
			var objectUrl = URL.createObjectURL(blob);
			link.href = objectUrl;
			link.download = safeAppName + "_ChartConfig.json";
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			setTimeout(function () {
				URL.revokeObjectURL(objectUrl);
			}, 1000);

			$("#cpv2-data-menu").removeClass("show");
			$("#cpv2-data-menu .dropdown-menu").removeClass("show");
			$("#cpv2-data-menu-btn").attr("aria-expanded", "false");
			that.setBuilderStatus("Chart data exported.");
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-import-chart-data-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-import-chart-data-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			$("#cpv2-data-menu").removeClass("show");
			$("#cpv2-data-menu .dropdown-menu").removeClass("show");
			$("#cpv2-data-menu-btn").attr("aria-expanded", "false");
			$("#cpv2-import-chart-data-input").trigger("click");
		});

		$(document).off("change.chartpluginbuilder", "#cpv2-import-chart-data-input");
		$(document).on("change.chartpluginbuilder", "#cpv2-import-chart-data-input", function () {
			var input = this;
			if (!input.files || input.files.length === 0) return;

			var file = input.files[0];
			var reader = new FileReader();

			reader.onload = function (evt) {
				try {
					var raw = JSON.parse(String(evt.target.result || ""));
					var normalized = that.normalizeImportedBuilderLayout(raw);
					if (!normalized || !normalized.cards || normalized.cards.length === 0) {
						that.setBuilderStatus("Import failed: invalid chart data file.");
						return;
					}

					that.destroyBuilderCharts();
					that.builderCards = normalized.cards;
					that.builderCardCounter = normalized.cardCounter;
					that.activeCardId = normalized.cards.length > 0 ? normalized.cards[0].id : null;

					that.renderBuilderCards();
					if (that.activeCardId) {
						that.setActiveCard(that.activeCardId).then(function () {
							$.each(that.builderCards, function (i, card) {
								that.renderCardChart(card.id);
							});
							that.saveBuilderLayout(false, false);
							that.setBuilderStatus("Chart data imported and saved.");
						});
					} else {
						that.setActiveCard(null);
						that.saveBuilderLayout(false, false);
						that.setBuilderStatus("Chart data imported.");
					}
				} catch (err) {
					that.setBuilderStatus("Import failed: could not parse JSON file.");
				}
				$(input).val("");
			};

			reader.onerror = function () {
				that.setBuilderStatus("Import failed: could not read file.");
				$(input).val("");
			};

			reader.readAsText(file);
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-builder-panel-toggle");
		$(document).on("click.chartpluginbuilder", "#cpv2-builder-panel-toggle", function () {
			that.toggleBuilderPanel();
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-clear-all-charts-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-clear-all-charts-btn", function () {
			that.destroyBuilderCharts();
			that.builderCards = [];
			that.activeCardId = null;
			that.renderBuilderCards();
			that.setActiveCard(null);
			that.setBuilderPanelExpanded(true);
			that.clearBuilderLayout(false);
			that.setBuilderStatus("All charts cleared. Click Add Chart to start.");
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-save-image-card-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-save-image-card-btn", function () {
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			var canvasId = "cpv2-card-canvas-" + cardId;
			var canvas = document.getElementById(canvasId);
			if (!canvas || !that.builderCharts[cardId]) {
				that.setBuilderStatus("Render the chart before saving it as an image.");
				return;
			}
			that.saveChart(canvasId);
			that.setBuilderStatus("Saved chart image.");
		});

		$(document).off("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-delete-card-btn");
		$(document).on("click.chartpluginbuilder", "#cpv2-chart-cards .cpv2-delete-card-btn", function () {
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			that.collectBuilderStateFromDom();
			that.builderCards = that.builderCards.filter(function (c) {
				return c.id !== cardId;
			});
			if (that.builderCharts[cardId]) {
				that.builderCharts[cardId].destroy();
				delete that.builderCharts[cardId];
			}
			that.renderBuilderCards();
			if (that.builderCards.length > 0) {
				that.activeCardId = that.builderCards[0].id;
				that.setActiveCard(that.activeCardId);
				that.saveBuilderLayout(false);
			} else {
				that.activeCardId = null;
				that.setActiveCard(null);
				that.setBuilderPanelExpanded(true);
				that.clearBuilderLayout(false);
				that.setBuilderStatus("No charts left. Click Add Chart to create one.");
			}
		});

		$(document).off("change.chartpluginbuilder input.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card-title-input");
		$(document).on("change.chartpluginbuilder input.chartpluginbuilder", "#cpv2-chart-cards .cpv2-card-title-input", function () {
			that.collectBuilderStateFromDom();
			if (that.activeCardId) that.syncConfigPanelFromActiveCard();
			that.renderChartList();
			that.saveBuilderLayout(false);
		});

		$(document).off("dragstart.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item");
		$(document).on("dragstart.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item", function (e) {
			var item = $(this);
			var cardId = String(item.data("card-id") || "");
			if (!cardId) return;
			that.draggingChartListCardId = cardId;
			item.addClass("is-dragging");
			if (e.originalEvent && e.originalEvent.dataTransfer) {
				e.originalEvent.dataTransfer.effectAllowed = "move";
				e.originalEvent.dataTransfer.setData("text/plain", cardId);
			}
		});

		$(document).off("dragend.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item");
		$(document).on("dragend.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item", function () {
			that.draggingChartListCardId = null;
			$("#cpv2-chart-list .cpv2-chart-list-item").removeClass("is-dragging cpv2-drop-target");
		});

		$(document).off("dragover.chartpluginbuilder", "#cpv2-chart-list");
		$(document).on("dragover.chartpluginbuilder", "#cpv2-chart-list", function (e) {
			e.preventDefault();
			if (e.originalEvent && e.originalEvent.dataTransfer) {
				e.originalEvent.dataTransfer.dropEffect = "move";
			}
		});

		$(document).off("dragover.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item");
		$(document).on("dragover.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item", function (e) {
			e.preventDefault();
			$("#cpv2-chart-list .cpv2-chart-list-item").removeClass("cpv2-drop-target");
			$(this).addClass("cpv2-drop-target");
		});

		$(document).off("dragleave.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item");
		$(document).on("dragleave.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item", function () {
			$(this).removeClass("cpv2-drop-target");
		});

		$(document).off("drop.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item");
		$(document).on("drop.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item", function (e) {
			e.preventDefault();
			e.stopPropagation();

			var targetItem = $(this);
			targetItem.removeClass("cpv2-drop-target");

			var draggedId = that.draggingChartListCardId;
			if (!draggedId && e.originalEvent && e.originalEvent.dataTransfer) {
				draggedId = e.originalEvent.dataTransfer.getData("text/plain");
			}
			draggedId = String(draggedId || "");
			var targetId = String(targetItem.data("card-id") || "");

			if (!draggedId || !targetId || draggedId === targetId) {
				return;
			}

			var draggedItem = $("#cpv2-chart-list .cpv2-chart-list-item[data-card-id='" + draggedId + "']");
			if (draggedItem.length === 0) {
				return;
			}

			var midpoint = targetItem.offset().top + targetItem.outerHeight() / 2;
			var mouseY = e.originalEvent && typeof e.originalEvent.clientY !== "undefined" ? e.originalEvent.clientY : midpoint;
			if (mouseY >= midpoint) {
				draggedItem.insertAfter(targetItem);
			} else {
				draggedItem.insertBefore(targetItem);
			}

			that.syncBuilderOrderFromChartListDom();
		});

		$(document).off("drop.chartpluginbuilder", "#cpv2-chart-list");
		$(document).on("drop.chartpluginbuilder", "#cpv2-chart-list", function (e) {
			e.preventDefault();

			var draggedId = that.draggingChartListCardId;
			if (!draggedId && e.originalEvent && e.originalEvent.dataTransfer) {
				draggedId = e.originalEvent.dataTransfer.getData("text/plain");
			}
			draggedId = String(draggedId || "");
			if (!draggedId) {
				return;
			}

			var draggedItem = $("#cpv2-chart-list .cpv2-chart-list-item[data-card-id='" + draggedId + "']");
			if (draggedItem.length === 0) {
				return;
			}

			draggedItem.appendTo("#cpv2-chart-list");
			that.syncBuilderOrderFromChartListDom();
		});

		$(document).off("touchstart.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item");
		$(document).on("touchstart.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item", function (e) {
			var touch = e.originalEvent && e.originalEvent.touches && e.originalEvent.touches[0] ? e.originalEvent.touches[0] : null;
			if (!touch) return;

			var item = $(this);
			var cardId = String(item.data("card-id") || "");
			if (!cardId) return;

			that.touchDraggingChartListCardId = cardId;
			that.touchListOrderChanged = false;
			$("#cpv2-chart-list .cpv2-chart-list-item").removeClass("is-dragging cpv2-drop-target");
			item.addClass("is-dragging");
		});

		$(document).off("touchmove.chartpluginbuilder", "#cpv2-chart-list");
		$(document).on("touchmove.chartpluginbuilder", "#cpv2-chart-list", function (e) {
			if (!that.touchDraggingChartListCardId) return;

			var touch = e.originalEvent && e.originalEvent.touches && e.originalEvent.touches[0] ? e.originalEvent.touches[0] : null;
			if (!touch) return;

			var draggedItem = $("#cpv2-chart-list .cpv2-chart-list-item[data-card-id='" + that.touchDraggingChartListCardId + "']");
			if (draggedItem.length === 0) return;

			var elementAtPoint = document.elementFromPoint(touch.clientX, touch.clientY);
			var targetItem = $(elementAtPoint).closest("#cpv2-chart-list .cpv2-chart-list-item");

			$("#cpv2-chart-list .cpv2-chart-list-item").removeClass("cpv2-drop-target");
			if (targetItem.length === 0) {
				e.preventDefault();
				return;
			}

			var targetId = String(targetItem.data("card-id") || "");
			if (!targetId || targetId === that.touchDraggingChartListCardId) {
				e.preventDefault();
				return;
			}

			targetItem.addClass("cpv2-drop-target");
			var midpoint = targetItem.offset().top + targetItem.outerHeight() / 2;
			if (touch.clientY >= midpoint) {
				draggedItem.insertAfter(targetItem);
			} else {
				draggedItem.insertBefore(targetItem);
			}

			that.touchListOrderChanged = true;
			e.preventDefault();
		});

		$(document).off("touchend.chartpluginbuilder touchcancel.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item");
		$(document).on("touchend.chartpluginbuilder touchcancel.chartpluginbuilder", "#cpv2-chart-list .cpv2-chart-list-item", function () {
			if (!that.touchDraggingChartListCardId) return;

			that.touchDraggingChartListCardId = null;
			$("#cpv2-chart-list .cpv2-chart-list-item").removeClass("is-dragging cpv2-drop-target");

			if (that.touchListOrderChanged) {
				that.syncBuilderOrderFromChartListDom();
			}

			that.touchListOrderChanged = false;
		});
	}

	/**
	 * Function: initChartBuilderUi
	 * @param () none
	 * @returns () nothing
	 */
	initChartBuilderUi() {
		var that = this;
		this.bindLayerSyncEvents();
		this.bindMapExtentSyncEvents();
		this.refreshBuilderLayerDropdowns();
		var layers = this.getChartableLayers();
		if (layers.length === 0) {
			this.setBuilderStatus("No chartable layers are currently loaded on the map.");
			return;
		}

		var saved = this.loadBuilderLayout();

		if (saved && saved.cards && saved.cards.length > 0) {
			this.builderCards = saved.cards;
			this.builderCardCounter = saved.cardCounter || saved.cards.length;
		} else {
			this.builderCards = [];
		}

		var defaultLayerId = String(layers[0].id);
		$.each(this.builderCards, function (i, card) {
			if (!card.layerId) {
				card.layerId = defaultLayerId;
			}
		});

		var shouldOpenInitialEditCard = false;
		if (this.builderCards.length === 0) {
			var initialCard = this.getDefaultBuilderCard();
			initialCard.layerId = defaultLayerId;
			this.builderCards.push(initialCard);
			shouldOpenInitialEditCard = true;
		}

		// Keep the left rail collapsed on startup (both saved-state and initial-card flows).
		this.setBuilderPanelExpanded(false);

		this.bindBuilderEvents();
		this.renderBuilderCards();

		if (this.builderCards.length > 0) {
			this.activeCardId = this.builderCards[0].id;
			this.setActiveCard(this.activeCardId).then(function () {
				if (shouldOpenInitialEditCard) {
					that.populateCardBackConfig(that.activeCardId, true).then(function () {
						$("#cpv2-chart-cards .cpv2-card[data-card-id='" + that.activeCardId + "']").addClass("is-flipped");
						that.setBuilderStatus("Editing chart settings on back side.");
						that.saveBuilderLayout(false);
					});
				} else {
					$.each(that.builderCards, function (i, card) {
						that.renderCardChart(card.id);
					});
					that.setBuilderStatus(saved ? "Loaded saved layout." : "Ready. Configure cards and click Build.");
				}
			});
		}
	}

	/**
	 * Function: destroyBuilderCharts
	 * @param () none
	 * @returns () nothing
	 */
	destroyBuilderCharts() {
		var that = this;
		this.builderSpatialDataByCardId = {};
		$.each(this.builderCharts, function (cardId, chart) {
			if (chart && typeof chart.destroy === "function") {
				chart.destroy();
			}
			delete that.builderCharts[cardId];
		});
	}

	/**
	 * Function: generateChartColors
	 * @param (integer) count
	 * @returns ([string]) colors
	 * Function that generates deterministic chart color palette
	 */
	generateChartColors(count, paletteName) {
		var palettes = {
			default: ["#2563eb", "#059669", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2", "#4f46e5", "#ea580c", "#16a34a", "#be185d", "#1d4ed8", "#0f766e", "#b45309", "#b91c1c", "#6d28d9", "#0e7490", "#4338ca", "#c2410c", "#15803d", "#9d174d"],
			muted: ["#4f6d7a", "#6c8a96", "#9aa6b2", "#7f8b5a", "#8d6e63", "#6f7f93", "#8a9a5b", "#857f74", "#7a8f8f", "#9381a1"],
			high_contrast: ["#0057ff", "#00a651", "#ff7a00", "#e60000", "#6a00ff", "#00a0dc", "#ff1493", "#1f2937", "#4b0082", "#0d9488"],
			color_blind_safe: ["#0072B2", "#E69F00", "#009E73", "#D55E00", "#56B4E9", "#CC79A7", "#F0E442", "#000000"],
		};

		var chosen = palettes[paletteName] || palettes["default"];
		var colors = [];
		for (var i = 0; i < count; i++) {
			colors.push(chosen[i % chosen.length]);
		}
		return colors;
	}

	/**
	 * Function: getBuilderWindowId
	 * @param () none
	 * @returns (string) MultiFloatingWindow id
	 */
	getBuilderWindowId() {
		var cfg = this.pcfg || {};
		return cfg.windowId || "chart-plugin-toolbar";
	}

	/**
	 * Function: syncToolbarButtonActiveState
	 * @param () none
	 * @returns () nothing
	 */
	syncToolbarButtonActiveState() {
		var isBuilderOpen = false;
		if (app.plugins.MultiFloatingWindow) {
			isBuilderOpen = app.plugins.MultiFloatingWindow.isOpen(this.getBuilderWindowId());
		}

		$("#cpv2-map-toolbar .cpv2-maptool-btn").toggleClass("active", isBuilderOpen);
	}

	/**
	 * Function: closeChartBuilderWindow
	 * @param () none
	 * @returns () nothing
	 */
	closeChartBuilderWindow() {
		if (!app.plugins.MultiFloatingWindow) {
			return;
		}

		var windowId = this.getBuilderWindowId();
		if (app.plugins.MultiFloatingWindow.isOpen(windowId)) {
			app.plugins.MultiFloatingWindow.close(windowId);
		}

		this.syncToolbarButtonActiveState();
	}

	/**
	 * Function: openChartBuilderWindow
	 * @param () none
	 * @returns () nothing
	 * Function that opens the chart builder in MultiFloatingWindow
	 */
	openChartBuilderWindow() {
		var cfg = this.pcfg || {};
		var windowId = this.getBuilderWindowId();
		var windowTitle = cfg.windowTitle || "Chart Builder";
		var windowWidth = cfg.windowWidth || 1100;
		var windowHeight = cfg.windowHeight || 740;
		var windowLocation = cfg.windowLocation || "left";

		if (app.plugins.MultiFloatingWindow.isOpen(windowId)) {
			$("#mfw-" + windowId).trigger("click");
			this.syncToolbarButtonActiveState();
			return;
		}

		this.destroyBuilderCharts();

		this.builderLayerRecordCache = {};
		this.builderRecords = [];
		this.builderFields = [];
		this.activeCardId = null;
		var content = this.getChartBuilderContent();
		app.plugins.MultiFloatingWindow.open(
			windowId,
			windowTitle,
			content,
			windowWidth,
			windowHeight,
			windowLocation,
			function () {
				app.plugins.ChartPlugin.initChartBuilderUi();
				app.plugins.ChartPlugin.syncToolbarButtonActiveState();
			},
			function () {
				app.plugins.ChartPlugin.saveBuilderLayout(false, false);
				app.plugins.ChartPlugin.unbindLayerSyncEvents();
				app.plugins.ChartPlugin.unbindMapExtentSyncEvents();
				$(document).off(".chartpluginbuilder");
				app.plugins.ChartPlugin.destroyBuilderCharts();
				app.plugins.ChartPlugin.syncToolbarButtonActiveState();
			},
		);

		this.syncToolbarButtonActiveState();
	}

	/**
	 * Function: triggerMultiFloatingWindowFromToolbar
	 * @param () none
	 * @returns () nothing
	 * Function that opens a MultiFloatingWindow when the toolbar button is clicked
	 */
	triggerMultiFloatingWindowFromToolbar() {
		if (!app.plugins.MultiFloatingWindow) {
			logger("ERROR", this.name + ": MultiFloatingWindow plugin dependency not found");
			return;
		}

		var windowId = this.getBuilderWindowId();
		if (app.plugins.MultiFloatingWindow.isOpen(windowId)) {
			this.closeChartBuilderWindow();
			return;
		}

		this.openChartBuilderWindow();
	}

	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {
		var hideMapControls = !!(this.pcfg && this.pcfg.hideMapControls === true);

		if ($("#cpv2-map-toolbar").length > 0) {
			if (hideMapControls) {
				$("#cpv2-map-toolbar").hide();
				$(document).off("click.chartplugin", "#cpv2-map-toolbar .cpv2-maptool-btn");
			}
			logger("INFO", this.name + ": Plugin already initialized");
			return;
		}

		this.ensureToolbarStyles();

		$(document).off("st:selection-updated.chartplugin");
		$(document).on("st:selection-updated.chartplugin", function (e, featureStore) {
			app.plugins.ChartPlugin.updateSelectedRecordsFromSelectTool(featureStore || []);
		});

		// If chart state exists, keep the builder window closed during app load.
		var savedLayout = this.loadBuilderLayout();
		if (savedLayout && savedLayout.cards && savedLayout.cards.length > 0) {
			var cfg = this.pcfg || {};
			var windowId = cfg.windowId || "chart-plugin-toolbar";
			setTimeout(function () {
				if (app.plugins.MultiFloatingWindow && app.plugins.MultiFloatingWindow.isOpen(windowId)) {
					app.plugins.MultiFloatingWindow.close(windowId);
				}
			}, 250);
		}

		if (hideMapControls) {
			logger("INFO", this.name + ": Map control hidden by configuration (hideMapControls=true)");
			return;
		}

		var toolbar = $(
			"<div id='cpv2-map-toolbar' class='ombc-zone-control ol-control'>" +
				"<div class='cpv2-maptool-btn-grp'>" +
				"<button type='button' class='cpv2-maptool-btn' data-action='open' title='Open Chart Window'>" +
				"<img class='cpv2-maptool-btn-img' src='application/plugins/ChartPlugin/img/bar-chart.png' alt='Chart'>" +
				"</button>" +
				"</div>" +
				"</div>",
		);

		addMapControl(toolbar[0], this.zonePosition);

		$(document).off("click.chartplugin", "#cpv2-map-toolbar .cpv2-maptool-btn");
		$(document).on("click.chartplugin", "#cpv2-map-toolbar .cpv2-maptool-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();

			$(document).trigger("ombc:map-toolbar-opened", ["ChartPlugin"]);

			app.plugins.ChartPlugin.triggerMultiFloatingWindowFromToolbar();
			app.plugins.ChartPlugin.syncToolbarButtonActiveState();
			trackAnalyticsEvent(app.plugins.ChartPlugin.name, "Open Chart Plugin", null, null);
		});

		// Log success
		logger("INFO", this.name + ": Plugin successfully loaded");
	}
}
