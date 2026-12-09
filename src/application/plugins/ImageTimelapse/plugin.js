class ImageTimelapse {
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "ImageTimelapse";
		this.displayName = "Image Timelapse";
		this.wizardOption = "false";
		this.version = 2.0;
		this.author = "MoTT Spatial Team";
		this.pcfg = getPluginConfig(this.name);
		this.tabName = this.pcfg.tabName ? this.pcfg.tabName : "Image Timelapse";
		this.tabContentFile = "application/plugins/ImageTimelapse/tab-content.html";
		this.tabNav; // jQuery element
		this.tabContent; // jQuery element
		this.syncMap = true; // Default to syncing map with image location
		this.keepPlayingVideo = false; // Flag to control video playback
		this.imageRouteRepository = []; // Repository to store image data
		this.hoveredCamId = null; // Tracks webcam currently hovered in the accordion
		this.selectionHighlightLayer = null; // Persistent orange highlights for selected webcams

		// Add the plugin
		this.addPlugin();
	}

	/**
	 * Function: getWebcamFeatureByCamId
	 * @param (camId) webcam ID
	 * @returns (ol.Feature|null) matching webcam feature or null
	 */
	getWebcamFeatureByCamId(camId) {
		var match = null;
		var targetCamId = String(camId);

		app.map.getLayers().forEach(function (layer) {
			if (match) return;
			if (layer.get("title") !== "DriveBC Webcams") return;

			var src = layer.getSource();
			if (typeof src.getSource === "function") src = src.getSource();
			if (!src || typeof src.getFeatures !== "function") return;

			var features = src.getFeatures();
			$.each(features, function (i, feature) {
				if (!feature || match) return;
				var props = feature.getProperties ? feature.getProperties() : null;
				if (!props || props.id === undefined || props.id === null) return;
				if (String(props.id) === targetCamId) {
					match = feature;
				}
			});
		});

		return match;
	}

	/**
	 * Function: highlightWebcamFeatureByCamId
	 * @param (camId) webcam ID
	 * @returns () nothing
	 */
	highlightWebcamFeatureByCamId(camId) {
		var feature = this.getWebcamFeatureByCamId(camId);
		if (!feature) return;
		highlightFeature(feature);
	}

	/**
	 * Function: ensureSelectionHighlightLayer
	 * @returns (ol.layer.Vector) map layer used for selected webcam highlights
	 */
	ensureSelectionHighlightLayer() {
		if (this.selectionHighlightLayer) return this.selectionHighlightLayer;

		this.selectionHighlightLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 10,
					stroke: new ol.style.Stroke({
						color: "rgba(255, 140, 0, 1)",
						width: 4,
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 165, 0, 0.35)",
					}),
				}),
			}),
		});

		this.selectionHighlightLayer.setZIndex(700);
		app.map.addLayer(this.selectionHighlightLayer);
		return this.selectionHighlightLayer;
	}

	/**
	 * Function: refreshSelectedWebcamHighlights
	 * @returns () nothing
	 * Rebuilds orange map highlights from currently checked webcam rows
	 */
	refreshSelectedWebcamHighlights() {
		var layer = this.ensureSelectionHighlightLayer();
		var source = layer.getSource();
		source.clear();

		var selectedCamIds = [];
		$("#IT-year-accordion .it-webcam-checkbox:checked").each(function () {
			var camId = $(this).data("cam-id");
			if (camId === undefined || camId === null) return;
			selectedCamIds.push(String(camId));
		});

		if (selectedCamIds.length === 0) return;

		var addedByCamId = {};
		$.each(selectedCamIds, function (index, camId) {
			if (addedByCamId[camId]) return;
			addedByCamId[camId] = true;

			var feature = app.plugins.ImageTimelapse.getWebcamFeatureByCamId(camId);
			if (!feature || typeof feature.getGeometry !== "function") return;

			var geometry = feature.getGeometry();
			if (!geometry || typeof geometry.clone !== "function") return;

			var highlightFeature = new ol.Feature({
				geometry: geometry.clone(),
				camId: camId,
			});

			source.addFeature(highlightFeature);
		});
	}

	/**
	 * Function: buildWebcamAccordionItem
	 * @param (props) webcam properties
	 * @returns (string) accordion item markup
	 */
	buildWebcamAccordionItem(props) {
		var camId = "wc-" + props.id;
		var imgUrl = props.image_url || "";
		var camName = props.name || ("Webcam " + props.id);
		var isStale = this.isTrueFlag(props.marked_stale) ||
			this.isTrueFlag(props.marked_delayed) ||
			this.isTrueFlag(props.image_stale) ||
			this.isTrueFlag(props.image_delayed);
		var statusText = isStale ? "Stale" : "Online";
		var statusClass = isStale ? "IT-webcam-status-stale" : "IT-webcam-status-online";
		var dotClass = isStale ? "IT-dot-stale" : "IT-dot-online";

		return `
			<div class="accordion-item" data-cam-id="${props.id}">
				<h2 class="accordion-header d-flex align-items-center" id="IT-accordian-${camId}">
					<div class="form-check ms-2 me-1 mb-0 d-flex align-items-center" style="flex-shrink:0;">
						<input class="form-check-input it-webcam-checkbox" type="checkbox" id="chk-${camId}" data-cam-id="${props.id}" value="${props.id}" style="width:1rem;height:1rem;">
					</div>
					<button class="accordion-button collapsed w-100 IT-webcam-row" type="button" data-bs-toggle="collapse" data-bs-target="#collapse-${camId}" aria-expanded="false" aria-controls="collapse-${camId}">
						<span class="IT-webcam-thumb"><img src="${imgUrl}" alt="${camName}" onerror="this.style.display='none'"></span>
						<span class="IT-webcam-meta">
							<span class="IT-webcam-name">${camName}</span>
							<span class="IT-webcam-status ${statusClass}"><span class="${dotClass}"></span>${statusText}</span>
						</span>
					</button>
				</h2>
				<div id="collapse-${camId}" class="accordion-collapse collapse" aria-labelledby="IT-accordian-${camId}" data-bs-parent="#IT-year-accordion">
					<div class="accordion-body">
						<div class="it-image-wrapper" style="position:relative; display:inline-block; width:100%;">
							<img style="width:100%; display:block;" src="${imgUrl}" onerror="this.style.display='none'">
							<div class="it-play-overlay" data-cam-id="${props.id}" style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); cursor:pointer; background:rgba(0,0,0,0.45); border-radius:50%; width:56px; height:56px; display:flex; align-items:center; justify-content:center;">
								<span class="oi oi-media-play" style="color:#fff; font-size:1.6rem; margin-left:4px;"></span>
							</div>
						</div>
						<div class="IT-image-controls mb-2">
							<div class="control-group-1">
								<a title="Play" data-cam-id="${props.id}" id="btn-it-play-video-forward-${camId}" class="btn-it-play-video btn btn-outline-secondary btn-sm">
									<span class="oi oi-media-play" style="color: green;"></span>
								</a>
								<a title="Back One Image" id="btn-it-back-one-${camId}" class="btn btn-outline-secondary btn-sm btn-it-step" data-cam-id="${props.id}" data-direction="reverse">
									<span class="oi oi-media-step-backward"></span>
								</a>
								<a title="Forward One Image" id="btn-it-forward-one-${camId}" class="btn btn-outline-secondary btn-sm btn-it-step" data-cam-id="${props.id}" data-direction="forward">
									<span class="oi oi-media-step-forward"></span>
								</a>
								<a title="Play Video Backward" id="btn-it-play-video-backward-${camId}" class="btn btn-outline-secondary btn-sm btn-it-play-video-backward" data-cam-id="${props.id}">
									<span class="oi oi-loop" style="transform: scaleX(-1); display: inline-block;"></span>
								</a>
								<a title="Download Timelapse" id="btn-it-download-${camId}" class="btn-it-download btn btn-outline-secondary btn-sm" data-cam-id="${props.id}">
									<span class="oi oi-data-transfer-download"></span>
								</a>
							</div>
							<div class="control-group-2">
								<div class="d-flex align-items-center" style="gap: 0.5rem;">
									<span>Slow</span>
									<input type="range" class="form-range" min="1" max="3" value="2" id="playback-speed-${camId}" style="width: 40px;">
									<span>Fast</span>
								</div>
							</div>
							<div class="control-group-3">
								<input type="range" class="form-range it-scrub-bar" min="0" max="0" value="0" id="scrub-bar-${camId}" data-cam-id="${props.id}" disabled>
								<span class="it-scrub-label" id="scrub-label-${camId}">0 / 0</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		`;
	}

	/**
	 * Function: isTrueFlag
	 * @param (value) status value that may be bool/string/number
	 * @returns (boolean) normalized flag state
	 */
	isTrueFlag(value) {
		return value === true || value === "true" || value === 1 || value === "1";
	}

	/**
	 * Function: normalizeCameraNameForDownload
	 * @param (rawName) camera display name
	 * @param (camId) webcam ID
	 * @returns (string) clean, filesystem-safe camera name
	 */
	normalizeCameraNameForDownload(rawName, camId) {
		var name = rawName === undefined || rawName === null ? "" : String(rawName);

		// Remove status suffixes and collapse unusual spacing/underscore runs
		name = name.replace(/\b(Online|Stale)\b$/i, "");
		name = name.replace(/_+/g, " ");
		name = name.replace(/\s+/g, " ").trim();

		// Strip filesystem-invalid characters
		name = name.replace(/[/\\?%*:|"<>]/g, "-").trim();

		if (!name) name = "cam-" + camId;
		return name;
	}

	/**
	 * Function: updateWebcamAccordionItem
	 * @param (props) webcam properties
	 * @returns () nothing
	 * Updates status/name/image for an already-rendered webcam row
	 */
	updateWebcamAccordionItem(props) {
		var camId = "wc-" + props.id;
		var $row = $("#IT-accordian-" + camId);
		if ($row.length === 0) return;

		var isStale = this.isTrueFlag(props.marked_stale) ||
			this.isTrueFlag(props.marked_delayed) ||
			this.isTrueFlag(props.image_stale) ||
			this.isTrueFlag(props.image_delayed);
		var statusText = isStale ? "Stale" : "Online";
		var statusClass = isStale ? "IT-webcam-status-stale" : "IT-webcam-status-online";
		var dotClass = isStale ? "IT-dot-stale" : "IT-dot-online";

		if (props.name) {
			$row.find(".IT-webcam-name").text(props.name);
		}

		if (props.image_url) {
			$row.find(".IT-webcam-thumb img").attr("src", props.image_url);
			$("#collapse-" + camId + " .it-image-wrapper img").attr("src", props.image_url);
		}

		var $status = $row.find(".IT-webcam-status");
		$status
			.removeClass("IT-webcam-status-online IT-webcam-status-stale")
			.addClass(statusClass)
			.html('<span class="' + dotClass + '"></span>' + statusText);
	}

	/**
	 * Function: updateSelectionState
	 * @returns () nothing
	 * Syncs selected counter and toolbox button states
	 */
	updateSelectionState() {
		var $accordion = $("#IT-year-accordion");
		var totalCount = $accordion.find(".it-webcam-checkbox").length;
		var selectedCount = $accordion.find(".it-webcam-checkbox:checked").length;

		$("#IT-selected-count").text(selectedCount + " selected");
		$("#IT-download-selected-btn").prop("disabled", selectedCount === 0);
		$("#IT-select-all-btn").prop("disabled", totalCount === 0);
		$("#IT-clear-selection-btn").prop("disabled", selectedCount === 0);
		$("#IT-remove-selected-btn").prop("disabled", selectedCount === 0);
		$("#IT-remove-all-btn").prop("disabled", totalCount === 0);

		this.refreshSelectedWebcamHighlights();
	}

	/**
	 * Function: downloadMultipleVideos
	 * @param (imageList)
	 * @returns () nothing
	 * Function to download multipe videos from the imageList
	 */
	/* downloadMultipleVideos(imageList, traversalCode) {
		let zip = new JSZip();
		let imgFolder = zip.folder("images");
		let completed = 0;

		$.each(imageList, function (index, url) {
			var url = "api/proxy?src=" + Base64.encode(url);
			fetch(url)
				.then((response) => response.blob())
				.then((blob) => {
					imgFolder.file(`image${index + 1}.jpg`, blob);
					completed++;

					// After all images are fetched
					if (completed === imageList.length) {
						zip.generateAsync({ type: "blob" }).then(function (content) {
							let link = document.createElement("a");
							link.href = URL.createObjectURL(content);
							link.download = "" + traversalCode + ".zip";
							link.click();
						});
					}
				});
		});
	} */

	/**
	 * Function: getTimelapseImage
	 * @param (imageUrl)
	 * @param (filename)
	 * @returns () nothing
	 * Function to download a single image
	 */
	getTimelapseImage(webcamID) {
		// Optional: use proxy if required
		let url = "api/proxy?src=" + Base64.encode(imageUrl);

		fetch(url)
			.then((response) => response.blob())
			.then((blob) => {
				let link = document.createElement("a");
				link.href = URL.createObjectURL(blob);
				link.download = filename;
				document.body.appendChild(link);
				link.click();
				link.remove();
			})
			.catch((error) => console.error("Image download failed:", error));
	}

	/**
	 * Function: registerMapClickLocation
	 * @param (object) target
	 * @returns () nothing
	 * Function that registers where the user clicked on the map
	 */
	registerMapClickLocation() {
		// Define function that handles the get map click location
		const callback = function (layer, features) {
			//Build Year Accordians
			var yearList = [];
			$.each(features, function (index, feature) {
				var year = feature.properties.YEAR;
				if (year !== undefined && !yearList.includes(year)) {
					yearList.push(year);
				}
			});

			// Sort the year list if needed
			yearList.sort(function (a, b) {
				return b - a;
			});

			$.each(yearList, function (index, year) {
				var accordionItem = `
				<div class="accordion-item">
					<h2 class="accordion-header" id="IT-accordian-${year}">
						<button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#collapse${year}" aria-expanded="false" aria-controls="collapse${year}">
							Year ${year}
						</button>
					</h2>
					<div id="collapse${year}" class="accordion-collapse collapse" aria-labelledby="IT-accordian-${year}" data-bs-parent="#IT-year-accordion">
						<div class="accordion-body" id="IT-accordian-body-${year}">
							Content for ${year}
						</div>
					</div>
				</div>
			`;
				$("#IT-year-accordion").append(accordionItem);
			});
		};

		const mapClickFunction = function (event) {
			$(".sp-content-container").css("visibility", "hidden");
			app.mapSpinner = new Spinner(app.spinnerOptionsMedium).spin($(".sp-tab-container")[0]);

			const coord = event.coordinate;
			const lonLat = ol.proj.toLonLat(coord); // [lon, lat] in degrees
			const lon = lonLat[0];
			const lat = lonLat[1];

			// Determine the search radius (based on current map res)
			var searchRadius = 50;

			// Toggle function as inactive
			app.plugins.ImageTimelapse.waitingForMapClick = false;

			$(".sp-selection-tree-container").empty();

			app.plugins.ImageTimelapse.findImagePointsWithinDistanceOfXY(lon, lat, searchRadius);

			// If mobile, show sidebar
			if (isMobile()) showSidebar();
		};

		// Toggle function as active
		app.plugins.ImageTimelapse.waitingForMapClick = true;

		// Redirect the map's single click function to this mapClickFunction (temporary)
		redirectMapSingleClickFunction(null, mapClickFunction);

		// If mobile, hide sidebar
		if (isMobile()) hideSidebar();
	}

	/**
	 * Function: findImagePointsWithinDistanceOfXY
	 * @param (x) target
	 * @param (y) target
	 * @param (searchRadius) target
	 * @returns () nothing
	 * Function that finds the features from the click on the map
	 */
	findImagePointsWithinDistanceOfXY(x, y, searchRadius) {
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($("#sidebar-tab-content")[0]);

		activateSidebarTab(app.plugins.ImageTimelapse.tabNav);
		//$("PhotologImages-tab-content").empty();
		$("#IT-year-accordion").empty();

		/// Transform from EPSG:4326 to EPSG:3005 (BC Albers)
		const albersCoords = ol.proj.transform([x, y], "EPSG:4326", "EPSG:3005");

		// Create a Point geometry in Albers
		const queryPoint = new ol.geom.Point(albersCoords);

		// Create a regular polygon (circle approximation) around the point
		const sRadius = 500; // meters
		const queryPolygon = ol.geom.Polygon.fromCircle(
			new ol.geom.Circle(albersCoords, sRadius),
			20, // number of sides
		);

		// Create a feature from the polygon
		const queryCircle = new ol.Feature(queryPolygon);

		// Get the coordinates for the polygon (returns [ [ [x1, y1], [x2, y2], ... ] ])
		const coordinates = queryCircle.getGeometry().getCoordinates();
		const vertices = coordinates[0]; // Outer ring

		// Build the CQL query statement
		let polyCoords = "";
		$.each(vertices, function (i, vertex) {
			if (polyCoords !== "") polyCoords += ",";
			polyCoords += vertex[0] + " " + vertex[1];
		});
		// Close the polygon by repeating the first vertex
		polyCoords += "," + vertices[0][0] + " " + vertices[0][1];

		// Find webcams already loaded on the map that fall within the search polygon
		var matchedWebcams = [];
		var mapProjection = app.map.getView().getProjection().getCode();

		app.map.getLayers().forEach(function (layer) {
			if (layer.get("title") === "DriveBC Webcams") {
				// Bypass the cluster source to get the raw features
				var src = layer.getSource();
				if (typeof src.getSource === "function") src = src.getSource();
				var features = src.getFeatures();
				$.each(features, function (i, feature) {
					var geom = feature.getGeometry();
					if (!geom) return;
					// Transform webcam coordinate from map projection to EPSG:3005 (Albers) to match queryPolygon
					var coord = geom.getCoordinates();
					var albersCoord = ol.proj.transform(coord, mapProjection, "EPSG:3005");
					if (queryPolygon.intersectsCoordinate(albersCoord)) {
						matchedWebcams.push(feature);
					}
				});
			}
		});

		// Render matched webcams in the sidebar accordion
		spinner.stop();
		if (matchedWebcams.length === 0) {
			$("#IT-year-accordion").append('<p class="p-2">No webcams found within the search area.</p>');
		} else {
			$.each(matchedWebcams, function (index, feature) {
				var props = feature.getProperties();
				$("#IT-year-accordion").append(app.plugins.ImageTimelapse.buildWebcamAccordionItem(props));
			});
		}
		app.plugins.ImageTimelapse.updateSelectionState();
	}

		/**
	 * Function: addImagesFromFeatureList
	 * @param (x) target
	 * @param (y) target
	 * @param () features - list of features with image data to add to the accordion
	 * @returns () nothing
	 * Function that adds webcams to accordian list from a list of webcam features provided
	 */
	addImagesFromFeatureList(features) {
		var addedCount = 0;
		// Render matched webcams in the sidebar accordion
		if (features.length === 0) {
			$("#IT-year-accordion").append('<p class="p-2">No webcams found within the search area.</p>');
		} else {
			$.each(features, function (index, feature) {
				var props = typeof feature.getProperties === "function" ? feature.getProperties() : feature;
				var camId = "wc-" + props.id;
				if ($("#IT-accordian-" + camId).length > 0) {
					app.plugins.ImageTimelapse.updateWebcamAccordionItem(props);
					return;
				}
				$("#IT-year-accordion").append(app.plugins.ImageTimelapse.buildWebcamAccordionItem(props));
				addedCount++;
			});
		}

		if (addedCount > 0) {
			app.plugins.ImageTimelapse.stopAllPlayback();
		}

		app.plugins.ImageTimelapse.updateSelectionState();
	}

	/**
	 * Function: stopAllPlayback
	 * @returns () nothing
	 * Stops all active timelapse playback loops and resets control button states
	 */
	stopAllPlayback() {
		$("#IT-year-accordion .accordion-collapse").each(function () {
			var $collapse = $(this);
			var $wrapper = $collapse.find(".it-image-wrapper");

			var existingTimeout = $wrapper.data("it-timeout");
			if (existingTimeout) clearTimeout(existingTimeout);
			$wrapper.data("it-timeout", null);

			var spinner = $wrapper.data("it-spinner");
			if (spinner) spinner.stop();
			$wrapper.data("it-spinner", null);

			var $playBtn = $collapse.find(".btn-it-play-video");
			$playBtn.removeClass("it-playing").attr("title", "Play");
			$playBtn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");

			var $backBtn = $collapse.find(".btn-it-play-video-backward");
			$backBtn.removeClass("it-playing-backward").attr("title", "Play Video Backward");
			$backBtn.find("span").css("color", "");
		});
	}

	/**
	 * Function: applyFilterToAccordionItems
	 * @returns () nothing
	 * Reloads timelapse frames only for currently open webcams in the accordion
	 */
	applyFilterToAccordionItems() {
		var camIds = [];
		var seen = {};

		$("#IT-year-accordion .accordion-collapse.show").each(function () {
			var collapseId = $(this).attr("id") || "";
			if (collapseId.indexOf("collapse-wc-") !== 0) return;
			var camId = collapseId.replace("collapse-wc-", "");
			if (camId === undefined || camId === null) return;
			camId = String(camId);
			if (seen[camId]) return;
			seen[camId] = true;
			camIds.push(camId);
		});

		if (camIds.length === 0) return;

		this.stopAllPlayback();
		$.each(camIds, function (index, camId) {
			app.plugins.ImageTimelapse.getTimeLapseImages(camId, { autoPlay: false });
		});
	}

	/**
	 * Function: clearImageList
	 * @returns () nothing
	 * Function that clears the webcam list from the accordion
	 */
	clearImageList() {
		// Clear the sidebar accordion
		$("#IT-year-accordion").empty();
		this.updateSelectionState();
	}

	/**
	 * Function: playCamera
	 * @param (camId) webcam ID
	 * @returns () nothing
	 * Opens the accordion for the given camera and starts timelapse playback
	 */
	playCamera(camId) {
		var camKey = "wc-" + camId;
		var $collapseEl = $("#collapse-" + camKey);

		function startPlay() {
			$collapseEl.find(".it-play-overlay").hide();
			app.plugins.ImageTimelapse.getTimeLapseImages(camId);
		}

		if ($collapseEl.hasClass("show")) {
			startPlay();
		} else {
			$collapseEl.one("shown.bs.collapse", function () {
				startPlay();
			});
			$collapseEl.collapse("show");
		}
	}

	/**
	 * Function: downloadTimelapse
	 * @param (camId) webcam ID
	 * @returns () nothing
	 * Downloads a ZIP of timelapse images for the given camera via the API
	 */
	downloadTimelapse(camId, camName) {
		const baseUrl = returnEnvironmentUrl('DBC-Images-API');
		const safeCamName = this.normalizeCameraNameForDownload(camName, camId);
		const filename = safeCamName + ".zip";

		// Build query parameters from the date/time filter inputs
		var params = new URLSearchParams();
		var startVal = $("#IT-start-datetime").val(); // e.g. "2026-04-20T00:00"
		var endVal = $("#IT-end-datetime").val();     // e.g. "2026-04-20T14:35"
		if (startVal) {
			var startParts = startVal.split("T");
			params.append("from", startParts[0]);
			if (startParts[1]) params.append("time_from", startParts[1]);
		}
		if (endVal) {
			var endParts = endVal.split("T");
			params.append("to", endParts[0]);
			if (endParts[1]) params.append("time_to", endParts[1]);
		}
		params.append("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone);

		const downloadUrl = "api/proxy?src=" + Base64.encode(`${baseUrl}/api/webcams/${camId}/timelapse/download/?${params.toString()}`);

		fetch(downloadUrl)
		.then(function(response) {
			if (!response.ok) throw new Error("HTTP " + response.status);
			return response.blob();
		})
		.then(function(blob) {
			var link = document.createElement("a");
			link.href = URL.createObjectURL(blob);
			link.download = filename;
			document.body.appendChild(link);
			link.click();
			link.remove();
		})
		.catch(function(err) {
			console.error("Timelapse download failed for cam " + camId + ":", err);
		});
	}

	/**
	 * Function: downloadMultipleTimelapse
	 * @returns () nothing
	 * Fetches timelapse images for every checked webcam in the accordion,
	 * adds them into a single ZIP (each camera in its own sub-folder),
	 * and triggers a single download.
	 */
	downloadMultipleTimelapse() {
		const baseUrl = returnEnvironmentUrl('DBC-Images-API');
		var plugin = this;

		// Collect checked cam IDs and their display names
		var selected = [];
		$("#IT-year-accordion .it-webcam-checkbox:checked").each(function () {
			var camId = $(this).data("cam-id");
			if (camId === undefined || camId === null) return;
			camId = String(camId);
			var camKey = "wc-" + camId;
			var camName = $("#IT-accordian-" + camKey + " .IT-webcam-name").first().text().trim();
			if (!camName) camName = $("#IT-accordian-" + camKey + " .accordion-button").first().text().trim();
			selected.push({ camId: camId, camName: camName });
		});

		if (selected.length === 0) {
			alert("Please check at least one webcam to download.");
			return;
		}

		// Build shared date/time query params
		var params = new URLSearchParams();
		var startVal = $("#IT-start-datetime").val();
		var endVal = $("#IT-end-datetime").val();
		if (startVal) {
			var startParts = startVal.split("T");
			params.append("from", startParts[0]);
			if (startParts[1]) params.append("time_from", startParts[1]);
		}
		if (endVal) {
			var endParts = endVal.split("T");
			params.append("to", endParts[0]);
			if (endParts[1]) params.append("time_to", endParts[1]);
		}
		params.append("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone);

		var masterZip = new JSZip();
		var hasFiles = false;

		// Show spinner next to the download button while working
		var $dlBtn = $("#IT-download-selected-btn");
		$dlBtn.prop("disabled", true);
		var $spinner = $("#IT-download-spinner").show();

		// Fetch each camera's timelapse images and place them into the master ZIP
		var fetchPromises = selected.map(function (cam) {
			var safeName = plugin.normalizeCameraNameForDownload(cam.camName, cam.camId);
			var folder = masterZip.folder(safeName);
			var listUrl = "api/proxy?src=" + Base64.encode(baseUrl + "/api/webcams/" + cam.camId + "/timelapse/?" + params.toString());

			return fetch(listUrl)
			.then(function (response) {
				if (!response.ok) throw new Error("HTTP " + response.status + " for cam " + cam.camId);
				return response.json();
			})
			.then(function (imageIds) {
				if (!Array.isArray(imageIds) || imageIds.length === 0) return;

				var imagePromises = imageIds.map(function (imageId, index) {
					var imageUrl = baseUrl + "/api/webcams/" + cam.camId + "/timelapse/" + imageId + "/";
					var proxyUrl = "api/proxy?src=" + Base64.encode(imageUrl);
					return fetch(proxyUrl)
					.then(function (response) {
						if (!response.ok) throw new Error("HTTP " + response.status + " for image " + imageId + " (cam " + cam.camId + ")");
						return response.blob();
					})
					.then(function (blob) {
						var filePrefix = String(index + 1).padStart(4, "0");
						folder.file(filePrefix + "-" + imageId + ".jpg", blob);
						hasFiles = true;
					})
					.catch(function (err) {
						console.error("Timelapse image fetch failed for cam " + cam.camId + ", image " + imageId + ":", err);
					});
				});

				return Promise.all(imagePromises);
			})
			.catch(function (err) {
				console.error("Timelapse list fetch failed for cam " + cam.camId + ":", err);
			});
		});

		Promise.all(fetchPromises).then(function () {
			if (!hasFiles) {
				alert("No timelapse images were found for the selected webcams and current filter.");
				return;
			}

			return masterZip.generateAsync({ type: "blob" }).then(function (content) {
				var timestamp = new Date().toISOString().slice(0, 10);
				var link = document.createElement("a");
				link.href = URL.createObjectURL(content);
				link.download = "timelapse-" + timestamp + ".zip";
				document.body.appendChild(link);
				link.click();
				link.remove();
			});
		}).catch(function (err) {
			console.error("Multi-timelapse download error:", err);
		}).then(function () {
			$spinner.hide();
			$dlBtn.prop("disabled", false);
		});
	}

	/**
	 * Function: getTimeLapseImages
	 * @param (camId) webcam ID
	 * @param ($container) jQuery element to render results into
	 * @returns () nothing
	 * Fetches the timelapse image ID list for a camera then renders each image
	 * using /api/webcams/{CamID}/timelapse/{TimelapseImage}/
	 */
getTimeLapseImages(camId, options) {
    const baseUrl = returnEnvironmentUrl('DBC-Images-API');
	const opts = options || {};
	const autoPlay = opts.autoPlay !== false;

    const camKey = "wc-" + camId;
    const $wrapper = $(`#collapse-${camKey} .it-image-wrapper`);

    // Prevent concurrent loads for the same camera
    if ($wrapper.data("it-loading")) return;
    $wrapper.data("it-loading", true);

    // Stop any existing playback timeout
    var existingTimeout = $wrapper.data("it-timeout");
    if (existingTimeout) clearTimeout(existingTimeout);
    $wrapper.data("it-timeout", null);

    // Stop any existing spinner before creating a new one
    var existingSpinner = $wrapper.data("it-spinner");
    if (existingSpinner) existingSpinner.stop();

    // Build query parameters from the date/time filter inputs
    var params = new URLSearchParams();
    var startVal = $("#IT-start-datetime").val(); // e.g. "2026-04-20T00:00"
    var endVal = $("#IT-end-datetime").val();     // e.g. "2026-04-20T14:35"
    if (startVal) {
        var startParts = startVal.split("T");
        params.append("from", startParts[0]);
        if (startParts[1]) params.append("time_from", startParts[1]);
    }
    if (endVal) {
        var endParts = endVal.split("T");
        params.append("to", endParts[0]);
        if (endParts[1]) params.append("time_to", endParts[1]);
    }
    params.append("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone);

	const listUrl = "api/proxy?src=" + Base64.encode(`${baseUrl}/api/webcams/${camId}/timelapse/?${params.toString()}`);

    // Show spinner over the image while loading
    var spinner = new Spinner(app.spinnerOptionsMedium).spin($wrapper[0]);
    $wrapper.data("it-spinner", spinner);

    $.ajax({
        url: listUrl,
        type: "GET",
        dataType: "json",

        success: function(data) {
            const requests = data.map(function(item) {
                const imageUrl = `${baseUrl}/api/webcams/${camId}/timelapse/${item}/`;
                const proxyUrl = "api/proxy?src=" + Base64.encode(imageUrl);
                return fetch(proxyUrl)
                .then(function(response) {
                    if (!response.ok) throw new Error("HTTP " + response.status);
                    return response.blob();
                })
                .then(function(blob) {
                    return URL.createObjectURL(blob);
                })
                .catch(function(err) {
                    console.error("Error fetching image " + item + ":", err);
                    return null;
                });
            });

            Promise.all(requests).then(function(urls) {
                var s = $wrapper.data("it-spinner"); if (s) s.stop();
                $wrapper.data("it-spinner", null);
                $wrapper.data("it-loading", false);
                const frames = urls.filter(function(u) { return u !== null; });
				if (frames.length === 0) {
					$wrapper.data("it-frames", []);
					$wrapper.data("it-frame-index", 0);
					var $scrubEmpty = $("#scrub-bar-" + camKey);
					$scrubEmpty.attr("max", 0).val(0).prop("disabled", true);
					$("#scrub-label-" + camKey).text("0 / 0");
					return;
				}

                $wrapper.data("it-frames", frames);
                $wrapper.data("it-frame-index", 0);
                $wrapper.find("img").attr("src", frames[0]);

                // Init scrub bar
                var $scrub = $("#scrub-bar-" + camKey);
                $scrub.attr("max", frames.length - 1).val(0).prop("disabled", false);
                $("#scrub-label-" + camKey).text("1 / " + frames.length);

                var $playBtn = $("#collapse-" + camKey + " .btn-it-play-video");
				var $backBtn = $("#collapse-" + camKey + " .btn-it-play-video-backward");

				if (!autoPlay) {
					$wrapper.data("it-timeout", null);
					$playBtn.removeClass("it-playing").attr("title", "Play");
					$playBtn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");
					$backBtn.removeClass("it-playing-backward").attr("title", "Play Video Backward");
					$backBtn.find("span").css("color", "");
					return;
				}

				// Clear any existing playback loop before starting
				var existing = $wrapper.data("it-timeout");
				if (existing) clearTimeout(existing);

				var idx = 0;
				function playNextFrame() {
					idx = (idx + 1) % frames.length;
					$wrapper.data("it-frame-index", idx);
					$wrapper.find("img").attr("src", frames[idx]);
					$("#scrub-bar-" + camKey).val(idx);
					$("#scrub-label-" + camKey).text((idx + 1) + " / " + frames.length);

					// Re-read slider each frame so speed changes take effect immediately
					const currentSpeed = parseInt($("#playback-speed-" + camKey).val()) || 2;
					const speedMap = { 1: 600, 2: 300, 3: 150 };
					const delay = speedMap[currentSpeed] || 300;

					var timeoutId = setTimeout(playNextFrame, delay);
					$wrapper.data("it-timeout", timeoutId);
				}

				const currentSpeed = parseInt($("#playback-speed-" + camKey).val()) || 2;
				const speedMap = { 1: 600, 2: 300, 3: 150 };
				var timeoutId = setTimeout(playNextFrame, speedMap[currentSpeed] || 300);
				$wrapper.data("it-timeout", timeoutId);

				// Switch play button to stop icon
				$playBtn.addClass("it-playing").attr("title", "Stop");
				$playBtn.find("span").removeClass("oi-media-play").addClass("oi-media-stop").css("color", "red");
            });
        },

        error: function(jqXHR, textStatus, errorThrown) {
            var s = $wrapper.data("it-spinner"); if (s) s.stop();
            $wrapper.data("it-spinner", null);
            $wrapper.data("it-loading", false);
            console.error("Response:", jqXHR.responseText);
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
		var callback = function (success, tabNav, tabContent) {
			// Bail if failed
			if (!success) {
				logger("ERROR", app.plugins.ImageTimelapse.name + ": Plugin failed to initialize");
				return;
			}

			/* const waitForImageTimelapse = setInterval(function () {
				if (app?.plugins?.ImageTimelapse?.registerMapClickLocation) {
					app.plugins.ImageTimelapse.registerMapClickLocation();
					clearInterval(waitForImageTimelapse);
				}
			}, 200); // checks every 200ms */

			// Set class variables
			app.plugins.ImageTimelapse.tabNav = tabNav;
			app.plugins.ImageTimelapse.tabContent = tabContent;

			// Set default date/time filter values
			var now = new Date();
			var midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
			var pad = (n) => String(n).padStart(2, "0");
			var toDateTimeLocal = (d) =>
				d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
				"T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
			tabContent.find("#IT-start-datetime").val(toDateTimeLocal(midnight));
			tabContent.find("#IT-end-datetime").val(toDateTimeLocal(now));

			// Toolbox: Select All
			tabContent.on("click", "#IT-select-all-btn", function () {
				$("#IT-year-accordion .it-webcam-checkbox").prop("checked", true);
				app.plugins.ImageTimelapse.updateSelectionState();
			});

			// Toolbox: Clear Selection
			tabContent.on("click", "#IT-clear-selection-btn", function () {
				$("#IT-year-accordion .it-webcam-checkbox").prop("checked", false);
				app.plugins.ImageTimelapse.updateSelectionState();
			});

			// Toolbox: Remove Selected
			tabContent.on("click", "#IT-remove-selected-btn", function () {
				$("#IT-year-accordion .it-webcam-checkbox:checked").each(function () {
					$(this).closest(".accordion-item").remove();
				});
				app.plugins.ImageTimelapse.updateSelectionState();
			});

			// Toolbox: Remove All
			tabContent.on("click", "#IT-remove-all-btn", function () {
				$("#IT-year-accordion").empty();
				app.plugins.ImageTimelapse.updateSelectionState();
			});

			// Individual checkbox change
			tabContent.on("change", ".it-webcam-checkbox", function () {
				app.plugins.ImageTimelapse.updateSelectionState();
			});

			// Toolbox: Download Selected Timelapses as one ZIP
			tabContent.on("click", "#IT-download-selected-btn", function () {
				app.plugins.ImageTimelapse.downloadMultipleTimelapse();
			});

			// Filter: Reset date/time filters to default values
			tabContent.on("click", "#IT-clear-filter-btn", function () {
				var now = new Date();
				var midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
				var pad = (n) => String(n).padStart(2, "0");
				var toDateTimeLocal = (d) =>
					d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
					"T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
				tabContent.find("#IT-start-datetime").val(toDateTimeLocal(midnight));
				tabContent.find("#IT-end-datetime").val(toDateTimeLocal(now));
			});

			// Filter: Apply date/time filters to all webcams currently in the accordion
			tabContent.on("click", "#IT-apply-filter-btn", function () {
				app.plugins.ImageTimelapse.applyFilterToAccordionItems();
			});

			// Stop any running playback when a new accordion item is opened
			tabContent.on("show.bs.collapse", ".accordion-collapse", function () {
				var $opening = $(this);
				tabContent.find(".accordion-collapse.show").each(function () {
					if ($(this).is($opening)) return;
					var $wrapper = $(this).find(".it-image-wrapper");
					var existing = $wrapper.data("it-timeout");
					if (existing) clearTimeout(existing);
					$wrapper.data("it-timeout", null);
					var $playBtn = $(this).find(".btn-it-play-video");
					$playBtn.removeClass("it-playing").attr("title", "Play");
					$playBtn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");
					var $backBtn = $(this).find(".btn-it-play-video-backward");
					$backBtn.removeClass("it-playing-backward").attr("title", "Play Video Backward");
					$backBtn.find("span").css("color", "");
				});
			});

			// Download timelapse ZIP
			tabContent.on("click", ".btn-it-download", function () {
				var camId = $(this).data("cam-id");
				var camName = tabContent.find("#IT-accordian-wc-" + camId + " .IT-webcam-name").first().text().trim();
				if (!camName) camName = tabContent.find("#IT-accordian-wc-" + camId + " .accordion-button").first().text().trim();
				app.plugins.ImageTimelapse.downloadTimelapse(camId, camName);
			});

			// Play overlay: start timelapse
			tabContent.on("click", ".it-play-overlay", function () {
				var camId = $(this).data("cam-id");
				var $body = tabContent.find("#collapse-wc-" + camId + " .accordion-body");
				$body.find(".it-play-overlay").hide();
				app.plugins.ImageTimelapse.getTimeLapseImages(camId);
			});

			// Play button: start timelapse or stop if already playing
			tabContent.on("click", ".btn-it-play-video", function () {
				var camId = $(this).data("cam-id");
				var $btn = $(this);
				var $wrapper = tabContent.find("#collapse-wc-" + camId + " .it-image-wrapper");

				if ($btn.hasClass("it-playing")) {
					// Stop playback
					var existing = $wrapper.data("it-timeout");
					if (existing) clearTimeout(existing);
					$wrapper.data("it-timeout", null);
					$btn.removeClass("it-playing").attr("title", "Play");
					$btn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");
				} else {
					var frames = $wrapper.data("it-frames");
					if (frames && frames.length > 0) {
						// Frames already loaded — resume playback from current position
						var camKey = "wc-" + camId;
						$btn.addClass("it-playing").attr("title", "Stop");
						$btn.find("span").removeClass("oi-media-play").addClass("oi-media-stop").css("color", "red");
						function resumePlay() {
							var idx = (($wrapper.data("it-frame-index") || 0) + 1) % frames.length;
							$wrapper.data("it-frame-index", idx);
							$wrapper.find("img").attr("src", frames[idx]);						$("#scrub-bar-" + camKey).val(idx);
						$("#scrub-label-" + camKey).text((idx + 1) + " / " + frames.length);							var currentSpeed = parseInt($("#playback-speed-" + camKey).val()) || 2;
							var speedMap = { 1: 600, 2: 300, 3: 150 };
							var timeoutId = setTimeout(resumePlay, speedMap[currentSpeed] || 300);
							$wrapper.data("it-timeout", timeoutId);
						}
						var currentSpeed = parseInt($("#playback-speed-" + camKey).val()) || 2;
						var speedMap = { 1: 600, 2: 300, 3: 150 };
						var timeoutId = setTimeout(resumePlay, speedMap[currentSpeed] || 300);
						$wrapper.data("it-timeout", timeoutId);
					} else {
						// First time — fetch images
						var $body = tabContent.find("#collapse-wc-" + camId + " .accordion-body");
						$body.find(".it-play-overlay").hide();
						app.plugins.ImageTimelapse.getTimeLapseImages(camId);
					}
				}
			});

			// Step forward one image
			tabContent.on("click", ".btn-it-step[data-direction='forward']", function () {
				var camId = $(this).data("cam-id");
				var camKey = "wc-" + camId;
				var $wrapper = tabContent.find("#collapse-wc-" + camId + " .it-image-wrapper");
				var frames = $wrapper.data("it-frames");
				if (!frames || frames.length === 0) return;
				// Stop any active playback
				var existing = $wrapper.data("it-timeout");
				if (existing) clearTimeout(existing);
				$wrapper.data("it-timeout", null);
				var $playBtn = tabContent.find("#collapse-wc-" + camId + " .btn-it-play-video");
				$playBtn.removeClass("it-playing").attr("title", "Play");
				$playBtn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");
				var idx = (($wrapper.data("it-frame-index") || 0) + 1) % frames.length;
				$wrapper.data("it-frame-index", idx);
				$wrapper.find("img").attr("src", frames[idx]);
				$("#scrub-bar-" + camKey).val(idx);
				$("#scrub-label-" + camKey).text((idx + 1) + " / " + frames.length);
			});

			// Step back one image
			tabContent.on("click", ".btn-it-step[data-direction='reverse']", function () {
				var camId = $(this).data("cam-id");
				var camKey = "wc-" + camId;
				var $wrapper = tabContent.find("#collapse-wc-" + camId + " .it-image-wrapper");
				var frames = $wrapper.data("it-frames");
				if (!frames || frames.length === 0) return;
				// Stop any active playback
				var existing = $wrapper.data("it-timeout");
				if (existing) clearTimeout(existing);
				$wrapper.data("it-timeout", null);
				var $playBtn = tabContent.find("#collapse-wc-" + camId + " .btn-it-play-video");
				$playBtn.removeClass("it-playing").attr("title", "Play");
				$playBtn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");
				var idx = ($wrapper.data("it-frame-index") || 0) - 1;
				if (idx < 0) idx = frames.length - 1;
				$wrapper.data("it-frame-index", idx);
				$wrapper.find("img").attr("src", frames[idx]);
				$("#scrub-bar-" + camKey).val(idx);
				$("#scrub-label-" + camKey).text((idx + 1) + " / " + frames.length);
			});

			// Play backward (loop in reverse)
			tabContent.on("click", ".btn-it-play-video-backward", function () {
				var camId = $(this).data("cam-id");
				var $btn = $(this);
				var $wrapper = tabContent.find("#collapse-wc-" + camId + " .it-image-wrapper");
				var frames = $wrapper.data("it-frames");
				if (!frames || frames.length === 0) return;

				if ($btn.hasClass("it-playing-backward")) {
					// Stop reverse playback
					var existing = $wrapper.data("it-timeout");
					if (existing) clearTimeout(existing);
					$wrapper.data("it-timeout", null);
					$btn.removeClass("it-playing-backward").attr("title", "Play Video Backward");
					$btn.find("span").css("color", "");
				} else {
					// Stop any forward playback first
					var existingFwd = $wrapper.data("it-timeout");
					if (existingFwd) clearTimeout(existingFwd);
					var $playBtn = tabContent.find("#collapse-wc-" + camId + " .btn-it-play-video");
					$playBtn.removeClass("it-playing").attr("title", "Play");
					$playBtn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");

					$btn.addClass("it-playing-backward").attr("title", "Stop");
					$btn.find("span").css("color", "red");

					var camKey = "wc-" + camId;
					function playPrevFrame() {
						var idx = ($wrapper.data("it-frame-index") || 0) - 1;
						if (idx < 0) idx = frames.length - 1;
						$wrapper.data("it-frame-index", idx);
						$wrapper.find("img").attr("src", frames[idx]);
						$("#scrub-bar-" + camKey).val(idx);
						$("#scrub-label-" + camKey).text((idx + 1) + " / " + frames.length);
						var currentSpeed = parseInt($("#playback-speed-" + camKey).val()) || 2;
						var speedMap = { 1: 600, 2: 300, 3: 150 };
						var timeoutId = setTimeout(playPrevFrame, speedMap[currentSpeed] || 300);
						$wrapper.data("it-timeout", timeoutId);
					}
					var currentSpeed = parseInt($("#playback-speed-" + camKey).val()) || 2;
					var speedMap = { 1: 600, 2: 300, 3: 150 };
					var timeoutId = setTimeout(playPrevFrame, speedMap[currentSpeed] || 300);
					$wrapper.data("it-timeout", timeoutId);
				}
			});

			// Search: live filter from map layer features
			tabContent.on("input", "#IT-webcam-search", function () {
				var query = $(this).val().trim().toLowerCase();
				var $results = tabContent.find("#IT-webcam-search-results");
				$results.empty();

				if (query.length === 0) {
					$results.hide();
					return;
				}

				var matches = [];
				app.map.getLayers().forEach(function (layer) {
					if (layer.get("title") === "DriveBC Webcams") {
						var src = layer.getSource();
						if (typeof src.getSource === "function") src = src.getSource();
						var features = src.getFeatures();
						$.each(features, function (i, feature) {
							var props = feature.getProperties();
							if (props.name && props.name.toLowerCase().indexOf(query) !== -1) {
								matches.push({ name: props.name, feature: feature });
							}
						});
					}
				});

				if (matches.length === 0) {
					$results.append('<div class="IT-search-no-results">No matching webcams</div>');
				} else {
					$.each(matches, function (i, match) {
						var $row = $('<div class="IT-search-result-item"></div>').text(match.name);
						$row.on("click", function () {
							app.plugins.ImageTimelapse.addImagesFromFeatureList([match.feature]);
							var camId = "wc-" + match.feature.getProperties().id;
							var $item = tabContent.find("#IT-accordian-" + camId).closest(".accordion-item");
							if ($item.length) {
								var $btn = $item.find(".accordion-button");
								if ($btn.hasClass("collapsed")) $btn.trigger("click");
								$item[0].scrollIntoView({ behavior: "smooth", block: "nearest" });
							}
							$results.hide();
							tabContent.find("#IT-webcam-search").val("");
						});
						$results.append($row);
					});
				}

				$results.show();
			});

			// Search: clear button
			tabContent.on("click", "#IT-webcam-search-clear", function () {
				tabContent.find("#IT-webcam-search").val("");
				tabContent.find("#IT-webcam-search-results").hide().empty();
			});

			// Search: hide results when clicking outside
			$(document).on("click.IT-search", function (e) {
				if (!$(e.target).closest(".IT-webcam-search-wrapper").length) {
					tabContent.find("#IT-webcam-search-results").hide();
				}
			});

			// Hover webcam accordion item: highlight matching webcam feature on map
			tabContent.on("mouseenter", "#IT-year-accordion .accordion-item[data-cam-id]", function () {
				var camId = $(this).data("cam-id");
				if (camId === undefined || camId === null) return;
				app.plugins.ImageTimelapse.hoveredCamId = String(camId);
				app.plugins.ImageTimelapse.highlightWebcamFeatureByCamId(camId);
			});

			// Clear highlight when pointer leaves the webcam accordion item
			tabContent.on("mouseleave", "#IT-year-accordion .accordion-item[data-cam-id]", function () {
				var camId = $(this).data("cam-id");
				if (camId === undefined || camId === null) return;
				if (app.plugins.ImageTimelapse.hoveredCamId !== String(camId)) return;
				clearHighlightedFeatures();
				app.plugins.ImageTimelapse.hoveredCamId = null;
			});

			// Scrub bar: jump to a specific frame
			tabContent.on("input", ".it-scrub-bar", function () {
				var camId = $(this).data("cam-id");
				var camKey = "wc-" + camId;
				var $wrapper = tabContent.find("#collapse-" + camKey + " .it-image-wrapper");
				var frames = $wrapper.data("it-frames");
				if (!frames || frames.length === 0) return;
				// Stop playback while scrubbing
				var existing = $wrapper.data("it-timeout");
				if (existing) clearTimeout(existing);
				$wrapper.data("it-timeout", null);
				var $playBtn = tabContent.find("#collapse-" + camKey + " .btn-it-play-video");
				$playBtn.removeClass("it-playing").attr("title", "Play");
				$playBtn.find("span").removeClass("oi-media-stop").addClass("oi-media-play").css("color", "green");
				var idx = parseInt($(this).val());
				$wrapper.data("it-frame-index", idx);
				$wrapper.find("img").attr("src", frames[idx]);
				$("#scrub-label-" + camKey).text((idx + 1) + " / " + frames.length);
			});

			// Sort: reorder accordion items when sort select changes
			tabContent.on("change", "#IT-sort-select", function () {
				var order = $(this).val();
				var $accordion = tabContent.find("#IT-year-accordion");
				var $items = $accordion.find(".accordion-item").toArray();
				$items.sort(function (a, b) {
					var nameA = $(a).find(".accordion-button").text().trim().toLowerCase();
					var nameB = $(b).find(".accordion-button").text().trim().toLowerCase();
					return order === "za" ? nameB.localeCompare(nameA) : nameA.localeCompare(nameB);
				});
				$.each($items, function (i, item) { $accordion.append(item); });
			});

			app.plugins.ImageTimelapse.updateSelectionState();

			// Log success
			logger("INFO", app.plugins.ImageTimelapse.name + ": Plugin successfully loaded");
		};

		// Add the tab
		addSideBarTab(this.tabName, this.tabContentFile, callback);
	}
}
