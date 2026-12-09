class ChartPlugin_V2 {
	
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "ChartPlugin_V2";
		this.version = 1.0;
		this.author = "Stephen Schmuland";
		this.pcfg = getPluginConfig(this.name);
		this.zonePosition = (this.pcfg && this.pcfg.zonePosition) ? this.pcfg.zonePosition : "top-left";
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
		var destCtx = destinationCanvas.getContext('2d');
		
		//create a rectangle with the desired color
		destCtx.fillStyle = "#FFFFFF";
		destCtx.fillRect(0,0,srcCanvas.width,srcCanvas.height);
		
		//draw the original canvas onto the destination canvas
		destCtx.drawImage(srcCanvas, 0, 0);
			
		var link = document.createElement('a');
		link.setAttribute('download', 'chart.png');
		link.setAttribute('href', destinationCanvas.toDataURL("image/png").replace("image/png", "image/octet-stream"));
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
	createChart(canvas, labels, data, title, chartColours, type, clickedFunction){
		// Create a new chart with the specificed label and data values
		var newChart = new Chart(canvas, {
			type: type,
			data: {
				labels: labels,
				datasets: [{
					data: data,
					backgroundColor: chartColours,
					borderWidth: 1
				}]
			},
			options: {
				onClick(e) {
					const activePoints = newChart.getElementsAtEventForMode(e, 'nearest', {
					  intersect: true
					}, false)
					if (activePoints.length && clickedFunction) {
						const firstPoint = activePoints[0];
						const label = newChart.data.labels[firstPoint.index];
						const value = newChart.data.datasets[firstPoint.datasetIndex].data[firstPoint.index];
						clickedFunction(label, value);
					}
				  
				},	
				plugins:{	
					legend: {
						display: (type == "pie" || type =="doughnut") ? true : false,
					},
					title: {
						display: true,
						text: title
					},
					subtitle: {
						display: true,
						text: ''
					},
					datalabels: {
						anchor: 'end',
						align: 'end',
						offset: 2,
						display: 'auto',
						
					}
				},
				
			},
			
		});

		return newChart
	}

	
	summarizeData(data,sumType){
		const summarizedData = {};
			data.forEach(item => {
				console.log(item)

			
				const key = item[sumType] || "Unknown";
				console.log(key)
		
				summarizedData[key] = (summarizedData[key] || 0) + 1;
			});
			var chartLabels = Object.keys(summarizedData);
			var chartData = Object.values(summarizedData);
		
			this.chartData = chartData;
			this.chartLabels = chartLabels
			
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
	open(title, data, clickedFunction, width, height, location, openCallback, closeCallback, chartTypes,summarySelectDropdown,summaryBy,chartTypeSelectDropdown,chartDownloadButton ) {
		
		console.log(title)
		console.log(data)
		console.log(width)
		console.log(height)
		console.log(location)
		console.log(chartTypes)
		console.log("summarySelect",summarySelectDropdown)
		console.log("summaryBy",summaryBy)
		console.log("chartTypeSelect",chartTypeSelectDropdown)
		console.log(chartDownloadButton)

		
		// Create a new canvas element
		var canvas = document.createElement("canvas");
		// Set the class of the canvas to "chart-canvas"
		canvas.className = "chart-canvas";
		// Get the number of canvas elements
		var canvasNumber = document.getElementsByClassName("chart-canvas").length + 1;

		// Set the id of the canvas to "chart-canvas" + the number of canvas elements
		canvas.id = "chart-canvas-" + canvasNumber;
		





		
		this.chartData = data;
		
		
		
		
		
		/* this.chartData = data;
		this.chartLabels = labels;

		//if ChartTypeDefault is not null, set chart type to that value
		if (ChartTypeDefault) {
			this.chartType = ChartTypeDefault
			
		} */
		
		
		// Check for multi floating window plugin
		if (!app.plugins.MultiFloatingWindow) {
			logger("ERROR", app.plugins.ChartPlugin_V2.name + ": Plugin failed to initialize. MultiFloatingWindow plugin dependency not found.");
			return;
		}

		// Optional parameters (set default if not specified)
		openCallback = openCallback || function () {};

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
		var chartTypes;
		var types = ["bar","line","pie","doughnut","radar"];
		//if (chartTypes !== undefined) {
		//	types = chartTypes;
		//}
		
		// Create chart options
		types.forEach(function(type){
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
		button.onclick = function() {
			app.plugins.ChartPlugin_V2.saveChart(canvas.id);
		}





		//Hide Summarize Select Dropdown if set to false or null
		if(summarySelectDropdown !=true){
			summarizeDiv.style.display = "none";
		}


		//Hide Chart type select dropdown
		if(chartTypeSelectDropdown !=true){
			select.style.display = "none";
		}

		//Hide download button
		if(chartDownloadButton !=true){
			button.style.display = "none";
		}

		
		
		app.plugins.ChartPlugin_V2.summarizeData(data, summaryBy)
		
		console.log("DAata",this.chartData)
		console.log("labels",this.chartLabels)
	/* 	// Populate the dropdown with summarize options
		if (summarizeOptions && summarizeOptions.length > 0) {
			summarizeOptions.forEach(option => {
				const opt = document.createElement("option");
				opt.value = option.name;
				opt.text = option.nameTransformed
				summarizeSelect.appendChild(opt);
			});
		} else {
			// Hide the "Summarize By" dropdown if no options are provided
			summarizeDiv.style.display = "none";
		}

		const selectedSummarizeBy = summarizeSelect.value;
		app.plugins.ChartPlugin_V2.summarizeData(data, selectedSummarizeBy); */

		

		/* // If summarizeOptionDefault is not null, summarize data on load
		if (summarizeOptionDefault) {
			summarizeSelect.value = summarizeOptionDefault
		
			const selectedSummarizeBy = summarizeSelect.value;	
			// Summarize the data by count based on the selected field
			const summarizedData = {};
			data.forEach(item => {
			
				const key = item[selectedSummarizeBy] || "Unknown";
		
				summarizedData[key] = (summarizedData[key] || 0) + 1;
			});

			// Extract new labels and data
			chartData = Object.keys(summarizedData);
			chartLabels = Object.values(summarizedData);
			console.log("Sum Data",chartData)
			console.log("sum lables",chartLabels)

		} */

		// Append the dropdown to the summarize div
		summarizeDiv.appendChild(summarizeLabel);
		summarizeDiv.appendChild(summarizeSelect);
		div.appendChild(summarizeDiv);

		/* //if summarizeOptionDefault is not null take that value passed and set the Summarize By dropdown
		if (summarizeOptionDefault) {
			summarizeSelect.value = summarizeOptionDefault;
		} else {
			summarizeOptionDefault = summarizeSelect.value;
			
		} */
		
		// Create a new canvas element
		var canvas = document.createElement("canvas");

		// Set the class of the canvas to "chart-canvas"
		canvas.className = "chart-canvas";

		// Get the number of canvas elements
		var canvasNumber = document.getElementsByClassName("chart-canvas").length + 1;

		// Set the id of the canvas to "chart-canvas" + the number of canvas elements
		canvas.id = "chart-canvas-" + canvasNumber;
		
		// Append a canvas element to the div
		div.appendChild(canvas);
		var chartColours = [];
		this.chartData.forEach(function(row,i) {
			chartColours.push("#"+Math.floor(Math.random()*16777215).toString(16)); // random colour assigment
		}); 

		

		
		
		
		select.onchange = function() {
			var chartType = select.options[select.selectedIndex].value;
			myChart.destroy();
			myChart = app.plugins.ChartPlugin_V2.createChart(canvas, app.plugins.ChartPlugin_V2.chartLabels, app.plugins.ChartPlugin_V2.chartData, title, chartColours, chartType, clickedFunction);
			fixChartSize();
		}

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
		const canvasId = "chart-"+canvasNumber;



		
		// Define the function that fixes the chart size
		function fixChartSize() {
			app.plugins.MultiFloatingWindow.resetHeight(canvasId);
		}

	

		// Create a new chart with the specificed label and data values
		var myChart = app.plugins.ChartPlugin_V2.createChart(canvas, null, null, title, chartColours, null, clickedFunction);

		// Refresh the chart when the summarize option changes
		summarizeSelect.onchange = function () {
			var chartType = select.options[select.selectedIndex].value;
			const selectedSummarizeBy = summarizeSelect.value;
			app.plugins.ChartPlugin_V2.summarizeData(data, selectedSummarizeBy);
			
			// Update the chart with the summarized data
			myChart.destroy();
			myChart = app.plugins.ChartPlugin_V2.createChart(
				canvas,
				app.plugins.ChartPlugin_V2.chartLabels,
				app.plugins.ChartPlugin_V2.chartData,
				title,
				chartColours,
				chartType,
				clickedFunction
			);
		};

		

		// If summarizeOptionDefault is not null, summarize data on load
		/* if (summarizeOptionDefault) {
			summarizeSelect.value = summarizeOptionDefault

			// Update the chart with the summarized data
			myChart.destroy();
			myChart = app.plugins.ChartPlugin_V2.createChart(
				canvas,
				chartLabels,
				chartData,
				title,
				chartColours,
				types[0],
				clickedFunction
			);
		} */

		// Create a new multifloating window

		app.plugins.MultiFloatingWindow.open(canvasId, title, div, width, null, location, fixChartSize, closeCallback);

		// Close the sidebar panel if the user is on mobile
		if (isMobile()) hideSidebar();
		
		// Run the callback function (after short delay)
		setTimeout(openCallback, 250);

		// Return the the Id value created by the MultiFloatingWindow function
		return "#mfw-"+canvasId;
	}

	/**
	 * Function: ensureToolbarStyles
	 * @param () none
	 * @returns () nothing
	 * Function that appends toolbar CSS only once
	 */
	ensureToolbarStyles() {
		if (document.getElementById("cpv2-toolbar-style")) return;

		var style = document.createElement("style");
		style.id = "cpv2-toolbar-style";
		style.textContent = ""
			+ "#cpv2-map-toolbar{display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:auto;z-index:1000;position:relative;}"
			+ "#cpv2-map-toolbar.ol-control{background:transparent;border-radius:0;padding:0;box-shadow:none;overflow:visible;}"
			+ ".cpv2-maptool-btn-grp{display:flex;flex-direction:column;border-radius:12px;overflow:visible;border:1px solid rgba(255,255,255,0.22);background-color:rgba(255,255,255,0.16);}"
			+ ".cpv2-maptool-btn{display:flex;width:32px;height:32px;border:1px solid rgba(255,255,255,0.28);background:linear-gradient(160deg,rgba(18,72,156,0.9),rgba(13,50,110,0.88));color:#f6f9ff;transition:transform .15s ease,box-shadow .2s ease,background .2s ease;cursor:pointer;justify-content:center;align-items:center;border-radius:8px;}"
			+ ".cpv2-maptool-btn:hover,.cpv2-maptool-btn:focus{background:linear-gradient(160deg,rgba(34,104,214,0.95),rgba(18,72,156,0.92));box-shadow:inset 0 0 0 1px rgba(255,255,255,0.12),0 6px 16px rgba(10,32,73,0.35);transform:translateY(-1px);outline:none;}"
			+ ".cpv2-maptool-btn.active,.cpv2-maptool-btn.active:hover,.cpv2-maptool-btn.active:focus{background:rgba(220,100,0,0.9);transition:none;}"
			+ ".cpv2-maptool-btn-img{width:20px;height:20px;pointer-events:none;}"
			+ ".cpv2-builder{display:grid;grid-template-columns:280px 1fr;gap:12px;height:100%;min-height:560px;}"
			+ ".cpv2-builder-panel{border:1px solid #dde3ea;border-radius:8px;background:#f8fafc;padding:12px;}"
			+ ".cpv2-builder-main{border:1px solid #dde3ea;border-radius:8px;background:#ffffff;padding:12px;display:flex;flex-direction:column;min-width:0;}"
			+ ".cpv2-builder-title{font-size:20px;font-weight:600;margin:0 0 8px 0;color:#1f2937;}"
			+ ".cpv2-builder-subtitle{margin:0 0 14px 0;color:#4b5563;font-size:13px;}"
			+ ".cpv2-builder-label{display:block;font-size:12px;font-weight:600;color:#374151;margin-bottom:6px;}"
			+ ".cpv2-builder-control{margin-bottom:12px;}"
			+ ".cpv2-builder-actions{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;}"
			+ ".cpv2-builder-status{font-size:12px;color:#1d4ed8;min-height:18px;margin-bottom:8px;}"
			+ ".cpv2-builder-canvas-wrap{position:relative;flex:1;min-height:320px;border:1px solid #eef2f7;border-radius:8px;padding:8px;background:#fff;}"
			+ ".cpv2-builder-empty{display:flex;align-items:center;justify-content:center;height:100%;color:#6b7280;font-size:13px;text-align:center;padding:20px;}"
			+ ".cpv2-layer-meta{font-size:12px;color:#4b5563;margin-bottom:10px;}"
			+ ".cpv2-chart-list{display:flex;flex-direction:column;gap:6px;margin-bottom:10px;max-height:180px;overflow:auto;}"
			+ ".cpv2-chart-list-item{display:flex;justify-content:space-between;align-items:center;border:1px solid #d7e0eb;background:#fff;border-radius:6px;padding:6px 8px;font-size:12px;}"
			+ ".cpv2-chart-list-title{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px;}"
			+ ".cpv2-config-section{border-top:1px solid #e5e7eb;padding-top:10px;margin-top:10px;}"
			+ ".cpv2-config-title{font-size:14px;font-weight:700;margin-bottom:8px;color:#111827;}"
			+ ".cpv2-type-buttons{display:flex;gap:8px;flex-wrap:wrap;}"
			+ ".cpv2-type-btn{flex:1 1 calc(50% - 4px);border:1px solid #cdd6e1;background:#fff;border-radius:6px;padding:8px;font-size:12px;font-weight:600;color:#374151;cursor:pointer;}"
			+ ".cpv2-type-btn.active{border-color:#3b82f6;color:#1d4ed8;background:#eff6ff;}"
			+ ".cpv2-config-filters{display:flex;flex-direction:column;gap:6px;margin-top:6px;}"
			+ ".cpv2-active-chip{display:inline-block;padding:2px 6px;border-radius:999px;background:#dbeafe;color:#1e40af;font-size:11px;font-weight:700;}"
			+ ".cpv2-card{border:1px solid #d7e0eb;border-radius:8px;background:#fff;padding:10px;}"
			+ ".cpv2-card.active{border-color:#3b82f6;box-shadow:0 0 0 2px rgba(59,130,246,0.15);}"
			+ ".cpv2-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}"
			+ ".cpv2-card-title-input{border:0;background:transparent;font-size:16px;font-weight:700;min-width:240px;outline:none;color:#1f2937;}"
			+ ".cpv2-card-tools{display:flex;gap:6px;}"
			+ ".cpv2-icon-btn{border:1px solid #d1d5db;background:#fff;border-radius:6px;padding:3px 8px;font-size:11px;cursor:pointer;}"
			+ ".cpv2-icon-btn:hover{background:#f9fafb;}"
			+ ".cpv2-cards{display:flex;flex-direction:column;gap:10px;overflow:auto;padding-right:4px;}"
			+ ".cpv2-card-title{font-size:14px;font-weight:600;flex:1;min-width:160px;}"
			+ ".cpv2-card-actions{display:flex;gap:6px;flex-wrap:wrap;}"
			+ ".cpv2-card-grid{display:grid;grid-template-columns:minmax(280px,1fr) 320px;gap:10px;}"
			+ ".cpv2-card-canvas-wrap{border:1px solid #eef2f7;border-radius:6px;padding:8px;min-height:240px;display:flex;align-items:center;justify-content:center;}"
			+ ".cpv2-card-canvas{max-height:320px;width:100%;}"
			+ ".cpv2-card-config{display:flex;flex-direction:column;gap:8px;}"
			+ ".cpv2-card-row{display:flex;gap:8px;}"
			+ ".cpv2-card-row > *{flex:1;}"
			+ ".cpv2-filter-list{display:flex;flex-direction:column;gap:6px;}"
			+ ".cpv2-filter-row{display:grid;grid-template-columns:1fr 110px 1fr 32px;gap:6px;align-items:center;}"
			+ ".cpv2-card-foot{margin-top:6px;font-size:12px;color:#4b5563;min-height:16px;}"
			+ "@media (max-width: 1100px){.cpv2-card-grid{grid-template-columns:1fr;}.cpv2-card-config{order:-1;}}"
			+ "@media (max-width: 900px){.cpv2-builder{grid-template-columns:1fr;}.cpv2-builder-main{min-height:420px;}}";

		document.head.appendChild(style);
	}

	/**
	 * Function: getChartableLayers
	 * @param () none
	 * @returns ([object]) chartable layer descriptors
	 * Function that returns loaded map layers suitable for charting
	 */
	getChartableLayers() {
		var list = [];
		$.each(app.map.getLayers().getArray(), function(i, layer) {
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
				sourceType: isVector ? "Vector" : (isCluster ? "Cluster" : (isImageWms ? "ImageWMS" : "TileWMS"))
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
			var urls = source.getUrls();
			baseUrl = (urls && urls.length > 0) ? urls[0] : null;
		} else if (source instanceof ol.source.ImageWMS) {
			baseUrl = source.getUrl();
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
			srsName: app.map.getView().getProjection().getCode()
		};

		var joiner = (String(baseUrl).indexOf("?") >= 0) ? "&" : "?";
		return baseUrl + joiner + $.param(query);
	}

	/**
	 * Function: extractRecordsFromFeatures
	 * @param ([object]) features
	 * @returns ([object]) normalized records
	 * Function that normalizes OL and GeoJSON features into plain objects
	 */
	extractRecordsFromFeatures(features) {
		var records = [];
		$.each(features || [], function(i, feature) {
			if (!feature) return;

			if (feature instanceof ol.Feature) {
				var props = $.extend({}, feature.getProperties());
				delete props.geometry;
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
	 * Function: loadVectorSourceFeatures
	 * @param (object) vectorSource
	 * @returns (Promise<[object]>) features
	 * Function that forces vector source loading when features are not yet available
	 */
	loadVectorSourceFeatures(vectorSource) {
		if (!vectorSource || typeof vectorSource.getFeatures !== "function") {
			return Promise.resolve([]);
		}

		var existing = vectorSource.getFeatures() || [];
		if (existing.length > 0) {
			return Promise.resolve(existing);
		}

		return new Promise(function(resolve) {
			var resolved = false;

			var finalize = function() {
				if (resolved) return;
				resolved = true;
				resolve(vectorSource.getFeatures() || []);
			};

			var onLoadEnd = function() {
				vectorSource.un("featuresloadend", onLoadEnd);
				vectorSource.un("featuresloaderror", onLoadError);
				finalize();
			};

			var onLoadError = function() {
				vectorSource.un("featuresloadend", onLoadEnd);
				vectorSource.un("featuresloaderror", onLoadError);
				finalize();
			};

			vectorSource.on("featuresloadend", onLoadEnd);
			vectorSource.on("featuresloaderror", onLoadError);

			try {
				var view = app.map.getView();
				var mapSize = app.map.getSize();
				var extent = (view && mapSize) ? view.calculateExtent(mapSize) : undefined;
				var resolution = view ? view.getResolution() : undefined;
				var projection = view ? view.getProjection() : undefined;
				if (typeof vectorSource.loadFeatures === "function") {
					vectorSource.loadFeatures(extent, resolution, projection);
				}
			} catch (err) {
				// Fall back to timeout-based resolve below.
			}

			setTimeout(function() {
				vectorSource.un("featuresloadend", onLoadEnd);
				vectorSource.un("featuresloaderror", onLoadError);
				finalize();
			}, 2500);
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
		var cacheKey = String(layerId);
		if (this.builderLayerRecordCache[cacheKey]) {
			return Promise.resolve(this.builderLayerRecordCache[cacheKey]);
		}

		var layer = getLayerById(layerId);
		if (!layer || !layer.getSource) {
			return Promise.resolve([]);
		}

		var source = layer.getSource();
		if (source instanceof ol.source.Cluster) {
			var clusteredVectorSource = source.getSource();
			return this.loadVectorSourceFeatures(clusteredVectorSource).then(function(features) {
				var clusterRecords = that.extractRecordsFromFeatures(features || []);
				if (clusterRecords.length === 0) {
					var clusteredUrl = clusteredVectorSource && clusteredVectorSource.getUrl ? clusteredVectorSource.getUrl() : null;
					if (clusteredUrl) {
						return new Promise(function(resolve) {
							$.ajax({
								type: "GET",
								url: clusteredUrl,
								dataType: "json",
								timeout: 15000
							})
							.done(function(response) {
								var geojsonFeatures = (response && response.features) ? response.features : [];
								var fetchedRecords = that.extractRecordsFromFeatures(geojsonFeatures);
								that.builderLayerRecordCache[cacheKey] = fetchedRecords;
								resolve(fetchedRecords);
							})
							.fail(function() {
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
			return this.loadVectorSourceFeatures(source).then(function(vectorFeatures) {
				var vectorRecords = that.extractRecordsFromFeatures(vectorFeatures || []);
				if (vectorRecords.length === 0) {
					var vectorUrl = source.getUrl ? source.getUrl() : null;
					if (vectorUrl) {
						return new Promise(function(resolve) {
							$.ajax({
								type: "GET",
								url: vectorUrl,
								dataType: "json",
								timeout: 15000
							})
							.done(function(response) {
								var geojsonFeatures = (response && response.features) ? response.features : [];
								var fetchedRecords = that.extractRecordsFromFeatures(geojsonFeatures);
								that.builderLayerRecordCache[cacheKey] = fetchedRecords;
								resolve(fetchedRecords);
							})
							.fail(function() {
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
			var maxFeatures = (this.pcfg && this.pcfg.maxFeatures) ? this.pcfg.maxFeatures : 2000;
			var wfsUrl = this.buildWfsUrlForLayer(layer, maxFeatures);
			if (!wfsUrl) return Promise.resolve([]);

			return new Promise(function(resolve) {
				$.ajax({
					type: "GET",
					url: wfsUrl,
					dataType: "json",
					timeout: 15000
				})
				.done(function(response) {
					var geojsonFeatures = (response && response.features) ? response.features : [];
					var wmsRecords = that.extractRecordsFromFeatures(geojsonFeatures);
					that.builderLayerRecordCache[cacheKey] = wmsRecords;
					resolve(wmsRecords);
				})
				.fail(function() {
					logger("WARN", that.name + ": Could not load records for layer '" + layer.get("title") + "'");
					resolve([]);
				});
			});
		}

		return Promise.resolve([]);
	}

	/**
	 * Function: getRecordFields
	 * @param ([object]) records
	 * @returns ([string]) fields
	 * Function that returns fields available for chart grouping
	 */
	getRecordFields(records) {
		var fields = {};
		$.each(records || [], function(i, row) {
			$.each(row || {}, function(key, value) {
				if (key == null) return;
				if (typeof value === "object") return;
				fields[key] = true;
			});
		});
		return Object.keys(fields).sort();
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
		$.each(configured, function(i, fieldDef) {
			if (!fieldDef || !fieldDef.name) return;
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
		var appName = (app && app.config && app.config.name) ? app.config.name : "default";
		return "cpv2-layout-" + appName;
	}

	/**
	 * Function: getDefaultBuilderCard
	 * @param () none
	 * @returns (object) default chart card state
	 */
	getDefaultBuilderCard() {
		var chartableLayers = this.getChartableLayers();
		var defaultLayerId = (chartableLayers.length > 0) ? String(chartableLayers[0].id) : "";
		this.builderCardCounter++;
		return {
			id: "card-" + this.builderCardCounter,
			title: "Chart " + this.builderCardCounter,
			layerId: defaultLayerId,
			chartType: "bar",
			dimensionField: "",
			measureField: "",
			aggregation: "count",
			topN: 12,
			showLegend: true,
			showGridlines: true,
			filters: []
		};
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
		$.each(fields || [], function(i, field) {
			var sel = (field === selected) ? " selected" : "";
			html += "<option value='" + field + "'" + sel + ">" + field + "</option>";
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
		$.each(this.getChartableLayers(), function(i, layerInfo) {
			var value = String(layerInfo.id);
			var sel = (value === String(selected || "")) ? " selected" : "";
			var vis = layerInfo.visible ? "" : " (hidden)";
			html += "<option value='" + value + "'" + sel + ">" + layerInfo.title + vis + "</option>";
		});
		return html;
	}

	/**
	 * Function: getChartBuilderContent
	 * @param () none
	 * @returns (object) jQuery content
	 */
	getChartBuilderContent() {
		var content = $(
			"<div id='cpv2-chart-builder' class='cpv2-builder'>"
				+ "<div class='cpv2-builder-panel'>"
				+ "<div class='cpv2-builder-title'>Chart Builder</div>"
				+ "<p class='cpv2-builder-subtitle'>Create one or more charts from loaded map layers.</p>"
				+ "<div id='cpv2-layer-meta' class='cpv2-layer-meta'>No chart selected.</div>"
				+ "<div class='cpv2-config-section'>"
				+ "<div class='cpv2-config-title'>Configuration</div>"
				+ "<div class='cpv2-builder-control'>"
				+ "<label class='cpv2-builder-label'>Map Layer</label>"
				+ "<select id='cpv2-config-layer' class='form-select form-select-sm'></select>"
				+ "</div>"
				+ "<div class='cpv2-builder-control'>"
				+ "<label class='cpv2-builder-label'>Filter (optional)</label>"
				+ "<button id='cpv2-config-add-filter-btn' type='button' class='btn btn-outline-secondary btn-sm'>+ Add Filter</button>"
				+ "<div id='cpv2-config-filters' class='cpv2-config-filters'></div>"
				+ "</div>"
				+ "</div>"
				+ "<div class='cpv2-config-section'>"
				+ "<div class='cpv2-config-title'>Chart Type</div>"
				+ "<div class='cpv2-type-buttons'>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='bar'>Bar</button>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='line'>Line</button>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='pie'>Pie</button>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='doughnut'>Doughnut</button>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='polarArea'>Polar Area</button>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='radar'>Radar</button>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='scatter'>Scatter</button>"
				+ "<button type='button' class='cpv2-type-btn' data-chart-type='bubble'>Bubble</button>"
				+ "</div>"
				+ "<input type='hidden' id='cpv2-config-chart-type' value='bar'>"
				+ "</div>"
				+ "<div class='cpv2-config-section'>"
				+ "<div class='cpv2-builder-control'><label class='cpv2-builder-label'>X-Axis (Dimension)</label><select id='cpv2-config-dimension' class='form-select form-select-sm'></select></div>"
				+ "<div class='cpv2-builder-control'><label class='cpv2-builder-label'>Y-Axis (Measure)</label><select id='cpv2-config-measure' class='form-select form-select-sm'></select></div>"
				+ "<div class='cpv2-builder-control'><label class='cpv2-builder-label'>Aggregation</label><select id='cpv2-config-aggregation' class='form-select form-select-sm'><option value='count'>Count</option><option value='sum'>Sum</option><option value='avg'>Average</option><option value='min'>Min</option><option value='max'>Max</option></select></div>"
				+ "<div class='cpv2-builder-control'><label class='cpv2-builder-label'>Top N</label><input id='cpv2-config-topn' type='number' min='0' step='1' value='12' class='form-control form-control-sm'></div>"
				+ "<div class='form-check'><input class='form-check-input' id='cpv2-config-legend' type='checkbox' checked><label class='form-check-label' for='cpv2-config-legend'>Show Legend</label></div>"
				+ "<div class='form-check'><input class='form-check-input' id='cpv2-config-gridlines' type='checkbox' checked><label class='form-check-label' for='cpv2-config-gridlines'>Show Gridlines</label></div>"
				+ "</div>"
				+ "<div class='cpv2-builder-actions'>"
				+ "<button id='cpv2-config-build-btn' type='button' class='btn btn-primary btn-sm'>Build Chart</button>"
				+ "<button id='cpv2-config-reset-btn' type='button' class='btn btn-outline-secondary btn-sm'>Reset</button>"
				+ "</div>"
				+ "<div class='cpv2-config-section'>"
				+ "<div class='cpv2-builder-label'>Charts</div>"
				+ "<div id='cpv2-chart-list' class='cpv2-chart-list'></div>"
				+ "<div class='cpv2-builder-actions'>"
				+ "<button id='cpv2-add-chart-btn' type='button' class='btn btn-primary btn-sm'>+ Add Chart</button>"
				+ "<button id='cpv2-clear-all-charts-btn' type='button' class='btn btn-outline-danger btn-sm'>Clear All</button>"
				+ "<button id='cpv2-save-layout-btn' type='button' class='btn btn-outline-secondary btn-sm'>Save Layout</button>"
				+ "</div>"
				+ "</div>"
				+ "</div>"
				+ "<div class='cpv2-builder-main'>"
				+ "<div id='cpv2-builder-status' class='cpv2-builder-status'></div>"
				+ "<div id='cpv2-chart-cards' class='cpv2-cards'></div>"
				+ "</div>"
				+ "</div>"
		);
		return content;
	}

	/**
	 * Function: applyFiltersToRecords
	 * @param ([object]) records
	 * @param ([object]) filters
	 * @returns ([object]) filtered records
	 */
	applyFiltersToRecords(records, filters) {
		if (!filters || filters.length === 0) return records;

		return (records || []).filter(function(row) {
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

				var leftStr = (left == null) ? "" : String(left).toLowerCase();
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

		$.each(records || [], function(i, row) {
			var dimVal = (row && row[dimensionField] != null && row[dimensionField] !== "") ? row[dimensionField] : "Unknown";
			var key = String(dimVal);
			if (!groups[key]) {
				groups[key] = { key: key, count: 0, sum: 0, min: null, max: null, numericCount: 0 };
			}

			var bucket = groups[key];
			bucket.count++;

			if (agg !== "count") {
				var num = parseFloat(row[measureField]);
				if (!isNaN(num)) {
					bucket.sum += num;
					bucket.numericCount++;
					if (bucket.min == null || num < bucket.min) bucket.min = num;
					if (bucket.max == null || num > bucket.max) bucket.max = num;
				}
			}
		});

		var items = [];
		$.each(groups, function(k, v) {
			var y;
			switch (agg) {
				case "sum":
					y = v.sum;
					break;
				case "avg":
					y = (v.numericCount > 0) ? (v.sum / v.numericCount) : 0;
					break;
				case "min":
					y = (v.min != null) ? v.min : 0;
					break;
				case "max":
					y = (v.max != null) ? v.max : 0;
					break;
				default:
					y = v.count;
			}
			items.push({ key: v.key, value: y });
		});

		items.sort(function(a, b) { return b.value - a.value; });
		var topN = parseInt(card.topN, 10);
		if (!isNaN(topN) && topN > 0) {
			items = items.slice(0, topN);
		}

		return {
			labels: items.map(function(i) { return i.key; }),
			data: items.map(function(i) { return i.value; })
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
				fields: []
			});
		}
		if (forceRefresh) {
			delete this.builderLayerRecordCache[String(layerId)];
		}
		this.setBuilderStatus("Loading layer data...");
		return this.getLayerRecords(layerId).then(function(records) {
			var fields = that.getRecordFields(records || []);
			if (fields.length === 0) {
				var layer = getLayerById(layerId);
				fields = that.getConfiguredLayerFields(layer);
			}
			that.setBuilderStatus("Layer data loaded.");
			return {
				records: records || [],
				fields: fields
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
		$("#cpv2-chart-cards .cpv2-card").each(function() {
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
		$.each(this.builderCards, function(i, c) {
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
		$.each((card && card.filters) ? card.filters : [], function(i, f) {
			list.append(
				"<div class='cpv2-filter-row'>"
					+ "<select class='form-select form-select-sm cpv2-config-filter-field'>" + app.plugins.ChartPlugin_V2.getFieldOptionsHtml(fields, f.field, true) + "</select>"
					+ "<select class='form-select form-select-sm cpv2-config-filter-operator'><option value='eq'" + (f.operator === "eq" ? " selected" : "") + ">=</option><option value='neq'" + (f.operator === "neq" ? " selected" : "") + ">!=</option><option value='contains'" + (f.operator === "contains" ? " selected" : "") + ">contains</option><option value='gt'" + (f.operator === "gt" ? " selected" : "") + ">&gt;</option><option value='gte'" + (f.operator === "gte" ? " selected" : "") + ">&gt;=</option><option value='lt'" + (f.operator === "lt" ? " selected" : "") + ">&lt;</option><option value='lte'" + (f.operator === "lte" ? " selected" : "") + ">&lt;=</option></select>"
					+ "<input type='text' class='form-control form-control-sm cpv2-config-filter-value' value='" + app.plugins.ChartPlugin_V2.escapeHtml(f.value) + "'>"
					+ "<button type='button' class='btn btn-outline-danger btn-sm cpv2-config-remove-filter-btn' title='Remove Filter'>x</button>"
				+ "</div>"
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
		$("#cpv2-config-filters .cpv2-filter-row").each(function() {
			filters.push({
				field: $(this).find(".cpv2-config-filter-field").val() || "",
				operator: $(this).find(".cpv2-config-filter-operator").val() || "eq",
				value: $(this).find(".cpv2-config-filter-value").val() || ""
			});
		});
		return filters;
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
		$.each(chartableLayers, function(i, layerInfo) {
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

		$("#cpv2-config-layer").html(this.getLayerOptionsHtml(card.layerId, true)).val(card.layerId || "");
		$("#cpv2-config-aggregation").val(card.aggregation || "count");
		$("#cpv2-config-topn").val(card.topN || 12);
		$("#cpv2-config-legend").prop("checked", card.showLegend !== false);
		$("#cpv2-config-gridlines").prop("checked", card.showGridlines !== false);
		$("#cpv2-config-chart-type").val(card.chartType || "bar");
		this.updateConfigTypeButtons(card.chartType || "bar");

		var that = this;
		return this.loadBuilderLayerData(card.layerId, !!forceRefresh).then(function(payload) {
			var fields = payload.fields || [];
			$("#cpv2-config-dimension").html(that.getFieldOptionsHtml(fields, card.dimensionField, true));
			$("#cpv2-config-measure").html(that.getFieldOptionsHtml(fields, card.measureField, true));
			that.renderConfigFilters(card, fields);
			var layer = getLayerById(card.layerId);
			var layerTitle = (layer && layer.get("title")) ? layer.get("title") : "Unknown Layer";
			$("#cpv2-layer-meta").html("<span class='cpv2-active-chip'>Active Chart</span> " + that.escapeHtml(card.title) + " | " + that.escapeHtml(layerTitle));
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
		$.each(this.builderCards, function(i, card) {
			list.append(
				"<div class='cpv2-chart-list-item'>"
					+ "<span class='cpv2-chart-list-title'>" + (i + 1) + ". " + card.title + "</span>"
					+ "<span class='text-muted'>" + card.chartType + "</span>"
				+ "</div>"
			);
		});
	}

	/**
	 * Function: restoreRenderedChartsAfterCardRender
	 * @param () none
	 * @returns () nothing
	 */
	restoreRenderedChartsAfterCardRender() {
		var that = this;
		var chartIdsToRestore = [];

		$.each(this.builderCharts, function(cardId, chart) {
			if (!that.getCardById(cardId)) {
				if (chart && typeof chart.destroy === "function") {
					chart.destroy();
				}
				delete that.builderCharts[cardId];
				return;
			}
			chartIdsToRestore.push(cardId);
		});

		$.each(chartIdsToRestore, function(i, cardId) {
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

		$.each(this.builderCards, function(index, card) {
			if (!card.layerId) {
				var layers = that.getChartableLayers();
				card.layerId = (layers.length > 0) ? String(layers[0].id) : "";
			}

			container.append(
				"<div class='cpv2-card" + ((that.activeCardId === card.id) ? " active" : "") + "' data-card-id='" + card.id + "'>"
					+ "<div class='cpv2-card-head'>"
						+ "<input type='text' class='cpv2-card-title-input' value='" + that.escapeHtml(card.title) + "'>"
						+ "<div class='cpv2-card-tools'>"
							+ "<button type='button' class='cpv2-icon-btn cpv2-card-select-btn'>Edit</button>"
							+ "<button type='button' class='cpv2-icon-btn cpv2-build-card-btn'>Build</button>"
							+ "<button type='button' class='cpv2-icon-btn cpv2-duplicate-card-btn'>Copy</button>"
							+ "<button type='button' class='cpv2-icon-btn cpv2-delete-card-btn'>Delete</button>"
						+ "</div>"
					+ "</div>"
					+ "<div class='cpv2-card-canvas-wrap'>"
						+ "<canvas id='cpv2-card-canvas-" + card.id + "' class='cpv2-card-canvas'></canvas>"
					+ "</div>"
					+ "<div class='cpv2-card-foot'></div>"
				+ "</div>"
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

		this.loadBuilderLayerData(card.layerId, false).then(function(payload) {
			var records = payload.records || [];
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
				that.builderCharts[card.id].destroy();
				delete that.builderCharts[card.id];
			}

			var colors = that.generateChartColors(summary.data.length);
			var layer = getLayerById(card.layerId);
			var layerTitle = (layer && layer.get("title")) ? layer.get("title") : "Layer";
			var yLabel = (card.aggregation === "count") ? "Count" : (card.aggregation.toUpperCase() + " of " + card.measureField);
			var chartType = card.chartType || "bar";

			var dataset = {
				label: yLabel,
				data: summary.data,
				backgroundColor: colors,
				borderColor: colors,
				borderWidth: 1
			};

			if (chartType === "line") {
				dataset.fill = false;
				dataset.tension = 0.15;
			}

			if (chartType === "scatter" || chartType === "bubble") {
				dataset.data = $.map(summary.data, function(yVal, i) {
					var parsedX = parseFloat(summary.labels[i]);
					var xVal = isNaN(parsedX) ? (i + 1) : parsedX;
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
				plugins: {
					title: {
						display: true,
						text: card.title + " (" + layerTitle + ")"
					},
					legend: {
						display: card.showLegend
					},
					datalabels: {
						display: false
					}
				}
			};

			if (chartType === "radar") {
				chartOptions.scales = {
					r: {
						grid: {
							display: card.showGridlines
						}
					}
				};
			} else if (chartType === "scatter" || chartType === "bubble") {
				chartOptions.scales = {
					x: {
						title: {
							display: true,
							text: card.dimensionField
						},
						grid: {
							display: card.showGridlines
						}
					},
					y: {
						title: {
							display: true,
							text: yLabel
						},
						grid: {
							display: card.showGridlines
						}
					}
				};

				chartOptions.plugins.tooltip = {
					callbacks: {
						title: function(items) {
							if (!items || items.length === 0 || !items[0].raw) return "";
							return items[0].raw._label || "";
						}
					}
				};
			} else if (["pie", "doughnut", "polarArea"].indexOf(chartType) === -1) {
				chartOptions.scales = {
					x: {
						title: {
							display: true,
							text: card.dimensionField
						},
						grid: {
							display: card.showGridlines
						}
					},
					y: {
						title: {
							display: true,
							text: yLabel
						},
						grid: {
							display: card.showGridlines
						}
					}
				};
			}

			that.builderCharts[card.id] = new Chart(canvas, {
				type: chartType,
				data: {
					labels: summary.labels,
					datasets: [dataset]
				},
				options: chartOptions
			});

			footer.text("Rendered " + summary.labels.length + " categories from " + filtered.length + " filtered records.");

			setTimeout(function() {
				var windowId = (that.pcfg && that.pcfg.windowId) ? that.pcfg.windowId : "chart-plugin-v2-toolbar";
				app.plugins.MultiFloatingWindow.resetHeight(windowId);
			}, 20);
		});
	}

	/**
	 * Function: saveBuilderLayout
	 * @param () none
	 * @returns () nothing
	 */
	saveBuilderLayout() {
		this.collectBuilderStateFromDom();
		var layout = {
			cards: this.builderCards,
			cardCounter: this.builderCardCounter
		};
		try {
			localStorage.setItem(this.getBuilderLayoutStorageKey(), JSON.stringify(layout));
			this.setBuilderStatus("Layout saved.");
		} catch (err) {
			this.setBuilderStatus("Could not save layout: " + err);
		}
	}

	/**
	 * Function: loadBuilderLayout
	 * @param () none
	 * @returns (object|null) saved layout
	 */
	loadBuilderLayout() {
		try {
			var raw = localStorage.getItem(this.getBuilderLayoutStorageKey());
			if (!raw) return null;
			return JSON.parse(raw);
		} catch (err) {
			return null;
		}
	}

	/**
	 * Function: bindBuilderEvents
	 * @param () none
	 * @returns () nothing
	 */
	bindBuilderEvents() {
		var that = this;

		$(document).off("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-card-select-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-card-select-btn", function() {
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			that.collectBuilderStateFromDom();
			that.setActiveCard(cardId);
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-card");
		$(document).on("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-card", function(e) {
			if ($(e.target).closest(".cpv2-card-tools").length > 0) return;
			var cardId = $(this).data("card-id");
			that.collectBuilderStateFromDom();
			that.setActiveCard(cardId);
		});

		$(document).off("change.chartpluginv2builder", "#cpv2-config-layer");
		$(document).on("change.chartpluginv2builder", "#cpv2-config-layer", function() {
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

				that.loadBuilderLayerData(selectedLayerId, true).then(function(payload) {
					var fields = payload.fields || [];
					$("#cpv2-config-dimension").html(that.getFieldOptionsHtml(fields, "", true));
					$("#cpv2-config-measure").html(that.getFieldOptionsHtml(fields, "", true));
					that.renderConfigFilters({ filters: [] }, fields);
					var layer = getLayerById(selectedLayerId);
					var layerTitle = (layer && layer.get("title")) ? layer.get("title") : "Unknown Layer";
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

		$(document).off("click.chartpluginv2builder", ".cpv2-type-btn");
		$(document).on("click.chartpluginv2builder", ".cpv2-type-btn", function() {
			var type = $(this).data("chart-type") || "bar";
			$("#cpv2-config-chart-type").val(type);
			that.updateConfigTypeButtons(type);
			that.applyConfigPanelToActiveCard();
			that.renderChartList();
		});

		$(document).off("change.chartpluginv2builder", "#cpv2-config-dimension, #cpv2-config-measure, #cpv2-config-aggregation, #cpv2-config-topn, #cpv2-config-legend, #cpv2-config-gridlines");
		$(document).on("change.chartpluginv2builder", "#cpv2-config-dimension, #cpv2-config-measure, #cpv2-config-aggregation, #cpv2-config-topn, #cpv2-config-legend, #cpv2-config-gridlines", function() {
			that.applyConfigPanelToActiveCard();
			that.renderChartList();
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-config-add-filter-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-config-add-filter-btn", function() {
			var active = that.getCardById(that.activeCardId);
			if (!active) return;
			var cache = that.builderLayerRecordCache[String(active.layerId)] || [];
			var fields = that.getRecordFields(cache);
			$("#cpv2-config-filters").append(
				"<div class='cpv2-filter-row'>"
					+ "<select class='form-select form-select-sm cpv2-config-filter-field'>" + that.getFieldOptionsHtml(fields, "", true) + "</select>"
					+ "<select class='form-select form-select-sm cpv2-config-filter-operator'><option value='eq'>=</option><option value='neq'>!=</option><option value='contains'>contains</option><option value='gt'>&gt;</option><option value='gte'>&gt;=</option><option value='lt'>&lt;</option><option value='lte'>&lt;=</option></select>"
					+ "<input type='text' class='form-control form-control-sm cpv2-config-filter-value'>"
					+ "<button type='button' class='btn btn-outline-danger btn-sm cpv2-config-remove-filter-btn' title='Remove Filter'>x</button>"
				+ "</div>"
			);
			that.applyConfigPanelToActiveCard();
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-config-filters .cpv2-config-remove-filter-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-config-filters .cpv2-config-remove-filter-btn", function() {
			$(this).closest(".cpv2-filter-row").remove();
			that.applyConfigPanelToActiveCard();
		});

		$(document).off("change.chartpluginv2builder", "#cpv2-config-filters .cpv2-config-filter-field, #cpv2-config-filters .cpv2-config-filter-operator, #cpv2-config-filters .cpv2-config-filter-value");
		$(document).on("change.chartpluginv2builder", "#cpv2-config-filters .cpv2-config-filter-field, #cpv2-config-filters .cpv2-config-filter-operator, #cpv2-config-filters .cpv2-config-filter-value", function() {
			that.applyConfigPanelToActiveCard();
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-config-build-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-config-build-btn", function() {
			that.applyConfigPanelToActiveCard();
			if (that.activeCardId) that.renderCardChart(that.activeCardId);
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-config-reset-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-config-reset-btn", function() {
			var active = that.getCardById(that.activeCardId);
			if (!active) return;
			var reset = that.getDefaultBuilderCard();
			active.layerId = active.layerId || reset.layerId;
			active.chartType = "bar";
			active.dimensionField = "";
			active.measureField = "";
			active.aggregation = "count";
			active.topN = 12;
			active.showLegend = true;
			active.showGridlines = true;
			active.filters = [];
			that.syncConfigPanelFromActiveCard();
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-add-chart-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-add-chart-btn", function() {
			var hasActive = !!that.getCardById(that.activeCardId);
			if (hasActive) {
				that.collectBuilderStateFromDom();
			}

			var c = that.getDefaultBuilderCard();
			if (!hasActive) {
				c.layerId = $("#cpv2-config-layer").val() || c.layerId;
				c.chartType = $("#cpv2-config-chart-type").val() || c.chartType;
				c.dimensionField = $("#cpv2-config-dimension").val() || "";
				c.measureField = $("#cpv2-config-measure").val() || "";
				c.aggregation = $("#cpv2-config-aggregation").val() || "count";
				c.topN = parseInt($("#cpv2-config-topn").val(), 10) || 12;
				c.showLegend = $("#cpv2-config-legend").is(":checked");
				c.showGridlines = $("#cpv2-config-gridlines").is(":checked");
				c.filters = that.collectConfigFilters();
			}
			that.builderCards.push(c);
			that.renderBuilderCards();
			that.setActiveCard(c.id);
			that.setBuilderStatus("Added chart card.");
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-clear-all-charts-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-clear-all-charts-btn", function() {
			that.destroyBuilderCharts();
			that.builderCards = [];
			that.activeCardId = null;
			that.renderBuilderCards();
			that.setActiveCard(null);
			that.setBuilderStatus("All charts cleared. Click Add Chart to start.");
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-save-layout-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-save-layout-btn", function() {
			that.saveBuilderLayout();
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-build-card-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-build-card-btn", function() {
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			if (that.activeCardId === cardId) that.applyConfigPanelToActiveCard();
			that.renderCardChart(cardId);
			that.collectBuilderStateFromDom();
			that.renderChartList();
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-delete-card-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-delete-card-btn", function() {
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			that.collectBuilderStateFromDom();
			that.builderCards = that.builderCards.filter(function(c) { return c.id !== cardId; });
			if (that.builderCharts[cardId]) {
				that.builderCharts[cardId].destroy();
				delete that.builderCharts[cardId];
			}
			that.renderBuilderCards();
			if (that.builderCards.length > 0) {
				that.activeCardId = that.builderCards[0].id;
				that.setActiveCard(that.activeCardId);
			} else {
				that.activeCardId = null;
				that.setActiveCard(null);
				that.setBuilderStatus("No charts left. Click Add Chart to create one.");
			}
		});

		$(document).off("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-duplicate-card-btn");
		$(document).on("click.chartpluginv2builder", "#cpv2-chart-cards .cpv2-duplicate-card-btn", function() {
			var cardId = $(this).closest(".cpv2-card").data("card-id");
			that.collectBuilderStateFromDom();
			var sourceCard = null;
			$.each(that.builderCards, function(i, c) {
				if (c.id === cardId) sourceCard = c;
			});
			if (!sourceCard) return;
			var newCard = $.extend(true, {}, sourceCard);
			that.builderCardCounter++;
			newCard.id = "card-" + that.builderCardCounter;
			newCard.title = sourceCard.title + " Copy";
			that.builderCards.push(newCard);
			that.renderBuilderCards();
			that.setActiveCard(newCard.id);
		});

		$(document).off("change.chartpluginv2builder input.chartpluginv2builder", "#cpv2-chart-cards .cpv2-card-title-input");
		$(document).on("change.chartpluginv2builder input.chartpluginv2builder", "#cpv2-chart-cards .cpv2-card-title-input", function() {
			that.collectBuilderStateFromDom();
			if (that.activeCardId) that.syncConfigPanelFromActiveCard();
			that.renderChartList();
		});
	}

	/**
	 * Function: initChartBuilderUi
	 * @param () none
	 * @returns () nothing
	 */
	initChartBuilderUi() {
		var that = this;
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
		$.each(this.builderCards, function(i, card) {
			if (!card.layerId) {
				card.layerId = defaultLayerId;
			}
		});

		this.bindBuilderEvents();
		this.renderBuilderCards();

		if (this.builderCards.length > 0) {
			this.activeCardId = this.builderCards[0].id;
			this.setActiveCard(this.activeCardId).then(function() {
				that.setBuilderStatus(saved ? "Loaded saved layout." : "Ready. Configure cards and click Build.");
			});
		} else {
			this.activeCardId = null;
			this.setActiveCard(null);
			this.setBuilderStatus("No charts yet. Click Add Chart to create your first chart.");
		}
	}

	/**
	 * Function: destroyBuilderCharts
	 * @param () none
	 * @returns () nothing
	 */
	destroyBuilderCharts() {
		var that = this;
		$.each(this.builderCharts, function(cardId, chart) {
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
	generateChartColors(count) {
		var palette = [
			"#2563eb", "#059669", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2", "#4f46e5", "#ea580c", "#16a34a", "#be185d",
			"#1d4ed8", "#0f766e", "#b45309", "#b91c1c", "#6d28d9", "#0e7490", "#4338ca", "#c2410c", "#15803d", "#9d174d"
		];
		var colors = [];
		for (var i = 0; i < count; i++) {
			colors.push(palette[i % palette.length]);
		}
		return colors;
	}

	/**
	 * Function: openChartBuilderWindow
	 * @param () none
	 * @returns () nothing
	 * Function that opens the chart builder in MultiFloatingWindow
	 */
	openChartBuilderWindow() {
		var cfg = this.pcfg || {};
		var windowId = cfg.windowId || "chart-plugin-v2-toolbar";
		var windowTitle = cfg.windowTitle || "Chart Builder";
		var windowWidth = cfg.windowWidth || 1100;
		var windowHeight = cfg.windowHeight || 740;
		var windowLocation = cfg.windowLocation || "left";

		if (app.plugins.MultiFloatingWindow.isOpen(windowId)) {
			$("#mfw-" + windowId).trigger("click");
			return;
		}

		this.destroyBuilderCharts();

		this.builderLayerRecordCache = {};
		this.builderRecords = [];
		this.builderFields = [];
		this.activeCardId = null;
		var content = this.getChartBuilderContent();
		app.plugins.MultiFloatingWindow.open(windowId, windowTitle, content, windowWidth, windowHeight, windowLocation, function() {
			app.plugins.ChartPlugin_V2.initChartBuilderUi();
		}, function() {
			$(document).off(".chartpluginv2builder");
			app.plugins.ChartPlugin_V2.destroyBuilderCharts();
		});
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

		this.openChartBuilderWindow();
	}
	
	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {
		if ($("#cpv2-map-toolbar").length > 0) {
			logger("INFO", this.name + ": Plugin already initialized");
			return;
		}

		this.ensureToolbarStyles();

		var toolbar = $(
			"<div id='cpv2-map-toolbar' class='ombc-zone-control ol-control'>"
				+ "<div class='cpv2-maptool-btn-grp'>"
				+ "<button type='button' class='cpv2-maptool-btn' data-action='open' title='Open Chart Window'>"
				+ "<img class='cpv2-maptool-btn-img' src='application/plugins/ChartPlugin_V2/img/chart-toolbar.png' alt='Chart'>"
				+ "</button>"
				+ "</div>"
				+ "</div>"
		);

		addMapControl(toolbar[0], this.zonePosition);

		$(document).off("click.chartpluginv2", "#cpv2-map-toolbar .cpv2-maptool-btn");
		$(document).on("click.chartpluginv2", "#cpv2-map-toolbar .cpv2-maptool-btn", function(e) {
			e.preventDefault();
			e.stopPropagation();

			var btn = $(this);
			btn.addClass("active");
			setTimeout(function() {
				btn.removeClass("active");
			}, 250);

			$(document).trigger("ombc:map-toolbar-opened", ["ChartPlugin_V2"]);

			app.plugins.ChartPlugin_V2.triggerMultiFloatingWindowFromToolbar();
		});

		// Log success
		logger("INFO", this.name + ": Plugin successfully loaded");

		/* // Attach a change event listener to the dropdown with jQuery
		$(document).on('change', '.chart-select', function () {
			const chartType = $(this).val(); // Get the selected chart type
			this.chartType = chartType
		})	 */
			
	}
}