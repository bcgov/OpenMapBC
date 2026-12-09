/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 *
 *          File: init.js
 *       Creator: Volker Schunicht
 *       Purpose: 
 *	    Required: 
 *       Changes: 
 *		   Notes: Houses the globals & initialization functions of OMBC.
 *
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

/**
 * GLOBALS
 * Variables/objects required in a global context.
 */
app.log = [];
app.StartIndexForBaseLayers = 400; // 400 to 499 reserved for base layers
app.StartIndexForOverlayLayers = 500; // 500 to 599 reserved for overlay layers
app.config = new Object(); // Defined by whatever application config was requested/loaded
app.plugins = new Object();
app.eventKeys = new Object(); // Used to store the keys of map events (so we can destroy them if required)
app.defaultMapCursor = "default";
app.defaultMapSingleClickFunction = function(){};
app.currentMapZoom = 0;
app.environmentUrlCache = {}; // Cache for environment URL substitutions
app.environmentKeyCache = {}; // Cache for environment key substitutions

// Keep initialization resilient if common.js fails to expose this helper.
if (typeof recordStatistic !== "function") {
	window.recordStatistic = function() {};
}
app.customWizardStoragePrefix = "ombc-wizard-config-";
app.customWizardMeta = null;
app.customWizardEnabled = false;

/**
 * Function: Document onReady
 * @param () none
 * @returns () nothing
 * Function that runs when the document is ready
 */
$(document).ready(function() {
	// Record statistic
	recordStatistic("session-start-time");
	
	// Add log entry
	logger("INFO", "-------------------------------------------------------------------------------------------------------------");
	logger("INFO", "Beginning OMBC Session");
	
	// Check if Internet Explorer
	var ua = window.navigator.userAgent;
	if (/MSIE|Trident/.test(ua)) {
		// Set title/header to default
		document.title = "OpenMapBC";
		if (isMobile()) { $("#appTitle").text("TWA"); } else { $("#appTitle").text("OpenMapBC"); }
		
		// Display error/suggestion
		var errorNotice = bootbox.dialog({
			title: "Compatibility Issue",
			message: "<p class='text-center'>Your browser is not compatible with this application.<br><br>Please use a modern Browser.<br></p>",
			closeButton: false
		});
		
		// Bail
		return;
	}
	
	// Load the core application scripts
	var scripts = [
		"application/inc/projections.js",
		"application/inc/definitions.js",
		"application/inc/extensions.js",
		"application/inc/classes.js"
	];
	if (app.customWizardEnabled) {
		scripts.push("application/inc/wizard-runtime.js", "application/inc/wizard-builder.js");
	}
	var loadedScriptCount = 0;
	$.each(scripts, function(index, script) {
		$.ajax({
			url: script + "?v=" + app.revision,
			cache: true,
			dataType: "script"
		})
		.done(function(response) {
			loadedScriptCount++;
			logger("INFO", "Successfully loaded " + script);
			
			// When all of the scripts are loaded, load the config
			if (loadedScriptCount >= scripts.length) {
				var configName = getUrlParameterByName("c");
				loadConfig(configName, 0);
			}
		})
		.fail(function(jqxhr, settings, exception) {
			logger("ERROR", "Error loading " + script);
			return;
		}); 
	});
});

/**
 * Function: loadConfig
 * @param (string) config name
 * @param (integer) attempt count
 * @returns () nothing
 * Function that checks application status before loading a config, showing advertised applications when disabled
 */
function loadConfig(name, attemptCount) {
	if (name === null) {
		showAdvertisedApplications();
		return;
	}

	if (name === "wizard") {
		if (!app.customWizardEnabled) {
			showAdvertisedApplications();
			return;
		}
		loadWizardConfiguration(getUrlParameterByName("base"), getUrlParameterByName("w"));
		return;
	}

	attemptCount++;
	$.getJSON("api/application-status/" + encodeURIComponent(name))
	.done(function(status) {
		if (!status || typeof status.registered !== "boolean" || typeof status.enabled !== "boolean") {
			showConfigLoadMessage("Could not verify whether this application is enabled. Please try again.");
			logger("ERROR", "Received an invalid enabled status for application '" + name + "'");
			return;
		}
		if (status.registered && !status.enabled) {
			logger("WARN", "Application '" + name + "' is disabled.  Showing Advertised Applications");
			showAdvertisedApplications();
			return;
		}
		if (status.registered && (!status.metadata || typeof status.metadata.name !== "string" ||
			typeof status.metadata.shortName !== "string" ||
			typeof status.metadata.description !== "string" || typeof status.metadata.author !== "string")) {
			showConfigLoadMessage("Could not load application metadata. Please try again.");
			logger("ERROR", "Received invalid metadata for application '" + name + "'");
			return;
		}
		loadConfigScript(name, status.registered ? status.metadata : null);
	})
	.fail(function() {
		showConfigLoadMessage("Could not verify whether this application is enabled. Please try again.");
		logger("ERROR", "Could not verify whether application '" + name + "' is enabled");
	});
}

/**
 * Function: loadConfigScript
 * @param (string) name - config name
 * @param (object|null) metadata - registered application metadata, if available
 * @returns () nothing
 * Function that loads an application configuration script
 */
function loadConfigScript(name, metadata) {
	$.getScript("configuration/" + name + "/app-config.js")
	.done(function(script, textStatus) {
		app.config.name = name;
		if (metadata) {
			app.config.title = app.config.title || {};
			app.config.title.desktop = metadata.name;
			app.config.title.mobile = metadata.shortName;
			app.config.meta = app.config.meta || {};
			app.config.meta.description = metadata.description;
			app.config.meta.author = metadata.author;
		}
		app.customWizardMeta = null;
		logger("INFO", "'" + app.config.name + "' OMBC configuration loaded successfully");
		loadCustomCss();
	})
	.fail(function(jqxhr, settings, exception) {
		logger("WARN", "Attempt to load '" + name + "' OMBC configuration failed.  Showing Advertised Applications");
		showAdvertisedApplications();
	}); 
}

/**
 * Function: showConfigLoadMessage
 * @param (string) message
 * @returns () nothing
 * Function that displays a configuration loading status message
 */
function showConfigLoadMessage(message) {
	$("#ombc-content").empty().append(
		$("<div>", { class: "m-3 alert alert-warning", role: "alert" }).text(message)
	);
}

/**
 * Function: loadCustomCss
 * @param () none
 * @returns () nothing
 * Function that loads config specific css
 */
function loadCustomCss() {
	showMapSpinner();
	if (app.config.overrideStyle) {
		var appCssUrl = "configuration/" + app.config.name + "/" + app.config.overrideStyle;
		$.ajax({
			url: appCssUrl
		})
		.done(function(response) {
			logger("INFO", "Successfully loaded " + appCssUrl);
			$("<link/>", {
				rel: "stylesheet",
				type: "text/css",
				href: appCssUrl
			}).appendTo("head");
			loadCustomAppLogo();
		})
		.fail(function(jqxhr, settings, exception) {
			loadCustomAppLogo();
		});
	} else {
		loadCustomAppLogo();
	}
}

/**
 * Function: loadCustomAppLogo
 * @param () none
 * @returns () nothing
 * Function that loads config specific css
 */
function loadCustomAppLogo() {
	var defaultLogoUrl = "application/img/header-logo.png?v=" + app.revision;
	// Always start from the default logo unless this app explicitly overrides it.
	$("#appImage")
		.attr("src", defaultLogoUrl)
		.attr("onerror", "this.onerror=null;this.src='application/img/header-logo.png?v=" + app.revision + "';");

	if (app.config.overrideLogo) {
		var appLogoUrl = "configuration/" + app.config.name + "/" + app.config.overrideLogo;
		$.ajax({
			url: appLogoUrl
		})
		.done(function(response) {
			logger("INFO", "Successfully loaded " + appLogoUrl);
			$("#appImage").attr("src", appLogoUrl); // Point to new image
			$("#appImage").on("load", doLayout); // Redo app layout in case image is bigger than normal
			buildApplication();
		})
		.fail(function(jqxhr, settings, exception) {
			buildApplication();
		}); 
	} else {
		buildApplication();
	}
}

/**
 * Function: buildApplication
 * @param () none
 * @returns () nothing
 * Function that builds the application components
 */
function buildApplication() {
	// Capture this before sidebar state restoration can rewrite the URL.
	app.focusParameter = getUrlParameterByName("focus");

	// Set page meta tags
	if (app.config.meta) {
		if (app.config.meta.description) $('meta[name="description"]').attr('content', app.config.meta.description);
		if (app.config.meta.author) $('meta[name="author"]').attr('content', app.config.meta.author);
	}

	// Instantiate the Uber Search Class
	app.uberSearch = new UberSearch();
		
	// Get the map defaults from the config fileCreatedDate
	var mapInitialCentreLon = app.config.map.default.centre.longitude;
	var mapInitialCentreLat = app.config.map.default.centre.latitude;
	var mapInitialZoom = app.config.map.default.zoom;
	var mapMinZoom = app.config.map.zoom.min;
	var mapMaxZoom = app.config.map.zoom.max;
	var mapEnableRotation = app.config.map.enableRotation || false;
	
	// Use URL query parameters to override default variables (if specified)
	if (isNumeric(getUrlParameterByName("z"))) {
		mapInitialZoom = getUrlParameterByName("z");
		if (mapInitialZoom > mapMaxZoom) mapInitialZoom = mapMaxZoom;
		if (mapInitialZoom < mapMinZoom) mapInitialZoom = mapMinZoom;
	}
	if (isLongitude(getUrlParameterByName("lon"))) mapInitialCentreLon = getUrlParameterByName("lon");
	if (isLatitude(getUrlParameterByName("lat"))) mapInitialCentreLat = getUrlParameterByName("lat");
	
	// Build the map
	app.map = new ol.Map({
		target: "map",
		controls: ol.control.defaults.defaults({
			zoom: false,
			rotate: false
		}),
		view: new ol.View({
			projection: "EPSG:3857",
			constrainResolution: false,
			center: ol.proj.fromLonLat([mapInitialCentreLon, mapInitialCentreLat]),
			zoom: mapInitialZoom,
			minZoom: mapMinZoom,
			maxZoom: mapMaxZoom,
			enableRotation: mapEnableRotation
		})
	});

	// Build 4 control zones that stack controls without overlap.
	var mapControlZones = {
		"top-left": null,
		"top-right": null,
		"bottom-left": null,
		"bottom-right": null
	};

	/**
	 * Function: createMapControlZones
	 * @param () none
	 * @returns () nothing
	 * Function that creates the map control zones for stacking controls
	 */
	function createMapControlZones() {
		var zoneHost = app.map.getTargetElement().querySelector(".ol-overlaycontainer-stopevent");
		if (!zoneHost) return;

		$.each(Object.keys(mapControlZones), function(index, zoneName) {
			var zoneElement = document.createElement("div");
			zoneElement.className = "ombc-control-zone ombc-control-zone-" + zoneName;
			zoneHost.appendChild(zoneElement);
			mapControlZones[zoneName] = zoneElement;
		});
	}

	/**
	 * Function: inferMapControlZone
	 * @param (object) control
	 * @returns (string) zone name
	 * Function that infers the appropriate map control zone for a given control
	 */
	function inferMapControlZone(control) {
		if (!control || !control.element) return "top-right";
		if (isFunction(control.get) && control.get("ombcControlZone")) return control.get("ombcControlZone");

		var element = control.element;
		if (element.dataset && element.dataset.ombcZone) return element.dataset.ombcZone;

		if (element.classList.contains("ol-scale-line")) return "bottom-left";
		if (element.classList.contains("ol-zoom")) return "top-right";
		if (element.classList.contains("ol-attribution")) return "bottom-right";

		var hasTop = !!element.style.top;
		var hasBottom = !!element.style.bottom;
		var hasLeft = !!element.style.left;
		var hasRight = !!element.style.right;

		if (hasTop && hasLeft) return "top-left";
		if (hasTop && hasRight) return "top-right";
		if (hasBottom && hasLeft) return "bottom-left";
		if (hasBottom && hasRight) return "bottom-right";

		return "top-right";
	}

	/**
	 * Function: placeControlInZone
	 * @param (object) control
	 * @param (string) requestedZone
	 * @returns () nothing
	 * Function that places a map control in the appropriate control zone
	 */
	function placeControlInZone(control, requestedZone) {
		if (!control || !control.element) return;

		var zoneName = requestedZone || inferMapControlZone(control);
		if (!mapControlZones[zoneName]) zoneName = "top-right";

		var element = control.element;
		element.classList.add("ombc-zone-control");
		element.style.top = "";
		element.style.right = "";
		element.style.bottom = "";
		element.style.left = "";

		var zoneElement = mapControlZones[zoneName];
		if (zoneName.indexOf("bottom-") === 0 && zoneElement.firstChild) {
			zoneElement.insertBefore(element, zoneElement.firstChild);
		} else if (zoneName === "top-right") {
			var zoomElement = zoneElement.querySelector(".ol-zoom");

			// Keep zoom at the top of the stack and append other controls below it.
			if (element.classList.contains("ol-zoom")) {
				zoneElement.insertBefore(element, zoneElement.firstChild);
			} else if (zoomElement && zoomElement !== element) {
				if (zoomElement.nextSibling) {
					zoneElement.insertBefore(element, zoomElement.nextSibling);
				} else {
					zoneElement.appendChild(element);
				}
			} else {
				zoneElement.appendChild(element);
			}
		} else {
			zoneElement.appendChild(element);
		}
	}

	// Create the map control zones in the DOM before adding controls to them.
	createMapControlZones();

	// Ensure map control zones are created before any controls are added.
	app.mapControlGroups = {
		TOP_LEFT: "top-left",
		TOP_RIGHT: "top-right",
		BOTTOM_LEFT: "bottom-left",
		BOTTOM_RIGHT: "bottom-right",
		addControl: function(control, zoneName) {
			if (control && zoneName && isFunction(control.set)) control.set("ombcControlZone", zoneName);
			app.map.addControl(control);
			return control;
		}
	};

	// Override the default map addControl method to place controls in the appropriate zones.
	var originalMapAddControl = app.map.addControl.bind(app.map);
	app.map.addControl = function(control) {
		originalMapAddControl(control);
		placeControlInZone(control);
		return app.map;
	};

	// Route controls that were created during map initialization (for example attribution).
	app.map.getControls().forEach(function(control) {
		placeControlInZone(control);
	});

	// Default map control group items.
	var zoomControl = new ol.control.Zoom({});
	zoomControl.set("ombcControlZone", app.mapControlGroups.TOP_RIGHT);
	app.map.addControl(zoomControl);

	// Add the rotation dial above the zoom buttons (only useful when rotation is enabled)
	if (mapEnableRotation) {
		var rotationDial = new RotationDial();
		rotationDial.set("ombcControlZone", app.mapControlGroups.TOP_RIGHT);
		app.map.addControl(rotationDial);
	}
	
	// Add the zoom control to the appropriate zone.
	if (app.config.scaleline === false) {
		app.scaleLine = null;
	} else {
		app.scaleLine = new ol.control.ScaleLine(
			app.config.scaleline ? {
				bar: app.config.scaleline.bar || false,
				text: app.config.scaleline.text || true,
				units: app.config.scaleline.units || "metric",
				steps: app.config.scaleline.steps || 4,
				minWidth: app.config.scaleline.minWidth || 64
			} : {
				bar: false,
				text: true
			}
		);
		app.scaleLine.set("ombcControlZone", app.mapControlGroups.BOTTOM_LEFT);
		app.map.addControl(app.scaleLine);
	}

	// Define the current map zoom level
	app.currentMapZoom = app.map.getView().getZoom();
	
	// Add all of the base layers (in reverse of config)
	// Baselayer zIndexes start what app.StartIndexForBaseLayers is defined at
	var zIndex = app.StartIndexForBaseLayers;
	$.each(app.config.map.layers.reverse(), function(index, layer) {
		if (layer.get("type") == "base") {
			// Add the layer to the map
			app.map.addLayer(layer);
			
			// Set the layer zIndex and increment
			layer.setZIndex(zIndex);
			zIndex++;
			
			// If current layer is a VectorTile layer, apply the assoc style
			if (layer instanceof ol.layer.VectorTile) {
				var styleUrl = layer.get("styleUrl");
				var styleKey = layer.get("styleKey");
				if (styleUrl && styleKey) {
					fetch(styleUrl).then(function(response) {
						response.json().then(function(glStyle) {
							// Apply ol font override for newer ESRI tilesets cuz mapbox-style can't use pbf embedded styles
							if (glStyle.hasOwnProperty("metadata")) {
								glStyle.metadata["ol:webfonts"] = "application/font/{font-family}/{fontweight}{-fontstyle}.css";
							}
							
							// If layer config contains a layer style override url, then fetch and apply the override
							if (layer.get("layerStyleOverrideUrl")) {
								fetch(layer.get("layerStyleOverrideUrl")).then(function(response) {
									response.json().then(function(overrides) {
										for (const layer of glStyle.layers) {
											mergeObjects(layer, overrides[layer.id] || {});
										}
										olms.applyStyle(layer, glStyle, styleKey);
									});
								});
								
							// No layer override configured, so apply the style
							} else {
								olms.applyStyle(layer, glStyle, styleKey);
							}
						});
					});
				} else {
					logger("ERROR", "Style could not be applied to Vector Tile layer named '"+layer.get("title")+"'");
				}
			}
			
			// Temporary statistic counter
			layer.getSource().on("tileloadend", function(e){
				recordStatistic("base-map-tile-load", [layer.get("title")]);
			});
			
		}
	});
	app.config.map.layers.reverse(); // Reset the array to original
	
	// Add all of the overlay layers (in reverse of config)
	// Overlay layer zIndexes start what app.StartIndexForOverlayLayers is defined at
	var zIndex = app.StartIndexForOverlayLayers;
	$.each(app.config.map.layers.reverse(), function(index, layer) {
		if (layer.get("type") == "overlay") {
			// Add the layer to the map
			app.map.addLayer(layer);
			
			// Set the layer zIndex and increment
			layer.setZIndex(zIndex);
			zIndex++;
			
			// Register the overlay layer with OMBC after a short delay
			setTimeout(function(){ registerOverlayWithOMBC(layer); }, 25);
		}
	});
	app.config.map.layers.reverse(); // Reset the array to original
	
	// Define and add an current location layer
	app.currentLocationLayer = new ol.layer.Vector({
		source: new ol.source.Vector({}),
		style: app.currentLocationStyle
	});
	app.map.addLayer(app.currentLocationLayer);
	app.currentLocationLayer.setZIndex(649);
	
	// Define and add an empty highlight layer
	app.highlightLayer = new ol.layer.Vector({
		source: new ol.source.Vector({}),
		style: getHighlightStyle
	});
	app.map.addLayer(app.highlightLayer);
	app.highlightLayer.setZIndex(650);
	
	// Define and add the popup overlay
	app.popupOverlay = new ol.Overlay({
		element: document.getElementById("popup"),
		autoPan: {
			animation: {
				duration: 750
			},
			margin: 10
		},
		offset: [0, -4]
	});
	app.map.addOverlay(app.popupOverlay);
	
	// Build the menu
	buildMenu();

	//Build Notification Centre
	buildNotificationCentre();

	// Load enabled plugins >>> runs init() when complete
	loadPlugins(init);
}

/**
 * Function: init
 * @param () none
 * @returns () nothing
 * Function that initializes the application
 */
function init() {
	// Check if the OMBC revision in the "saved state" matches the current OMBC revision.
	// If not clear the state.
	if (lsRetrieveItem("ombc-revision")) {
		if (lsRetrieveItem("ombc-revision") != app.revision) lsClearLocalStorage();
	}
	
	// Restore Application State
	restoreState();

	// Register the collapse/expand sidebar buttons
	$(".sidebar-collapse-btn").click(function(){
		hideSidebar();
	});
	$(".sidebar-expand-btn").click(function(){
		showSidebar();
	});
	
	// Register the collapse/expand bottom bar buttons
	$(".bottom-bar-expand-btn").click(function(){
		showBottomBar();
	});

	$("#bottom-bar-close").click(function(){
		hideBottomBar();
	});
	
	// Register window resize listener
	$(window).resize(function() {
		doLayout();
	});
		
	// Register map events
	$(app.map).on("moveend", function(e) {
		// Handle move or zoom changes
		rewriteUrl();
		rememberState();
		
		// Handle zoom changes
		var newZoom = app.map.getView().getZoom();
		if (app.currentMapZoom != newZoom) {
			app.currentMapZoom = newZoom;
			
			// Custom funcs
			closePopup();
		}
	});

	// Set navbar environment badge
	switch (app.environment) {
		case "DEV":
			$(".navbar-brand").append(" <span class='badge' style='background-color: rgb(13, 104, 1); position:relative; top:-10px; font-size:12px; font-style:italic;'>Development</span>");
			break;
		case "TST":
			$(".navbar-brand").append(" <span class='badge' style='background-color: rgb(246, 83, 25); position:relative; top:-10px; font-size:12px; font-style:italic;'>Test</span>");
			break;
		case "STG":
			$(".navbar-brand").append(" <span class='badge' style='background-color: rgb(89, 3, 138); position:relative; top:-10px; font-size:12px; font-style:italic;'>Staging</span>");
			break;
	}
	
	// Register popup closer
	$("#popup-closer").click(closePopup);
	
	// Set up tabs for scrolling (& add override styling)
	$(".sidebar-tabs").scrollingTabs({
		bootstrapVersion: 5,
		cssClassLeftArrow: "oi oi-chevron-left",
		cssClassRightArrow: "oi oi-chevron-right",
		disableScrollArrowsOnFullyScrolled: true,
		scrollToTabEdge: true,
		enableSwiping: true,
		tabClickHandler: function (e) {
			setTimeout(function(){
				$(".sidebar-tabs").scrollingTabs("scrollToActiveTab");
			}, 150);	
		}
	});

	
	// event handles and settings for the bottom bar drag handle
    const bottomBar = document.getElementById("bottom-bar");
    const map = document.getElementById("map");
    const handle = bottomBar.querySelector(".bottom-bar-drag-handle");

    let startY = 0;
    let startHeight = 0;
    let dragging = false;

    const MIN_HEIGHT = 60;       // px
    const MAX_HEIGHT_RATIO = 1; // 60% viewport
    const CLOSE_THRESHOLD = 80;  // px from bottom â†’ hide

    handle.addEventListener("pointerdown", (e) => {
        dragging = true;
        startY = e.clientY;
        startHeight = bottomBar.offsetHeight;

        handle.setPointerCapture(e.pointerId);
        document.body.style.userSelect = "none";
    });

    handle.addEventListener("pointermove", (e) => {
        if (!dragging) return;

        const deltaY = startY - e.clientY;
        const viewportHeight = window.innerHeight;

        let newHeight = startHeight + deltaY;
        const maxHeight = viewportHeight * MAX_HEIGHT_RATIO;

        // Dragged down far enough â†’ close
        if (newHeight < CLOSE_THRESHOLD) {
            hideBottomBar();
            dragging = false;
            return;
        }

        newHeight = Math.max(MIN_HEIGHT, Math.min(newHeight, maxHeight));

        bottomBar.style.height = newHeight + "px";
        map.style.height = (viewportHeight - newHeight) + "px";

        doLayout();
    });

    handle.addEventListener("pointerup", stopDrag);
    handle.addEventListener("pointercancel", stopDrag);

    function stopDrag() {
        dragging = false;
        document.body.style.userSelect = "";
    }

	// Register hidden function to open log file
	$("#appImage").dblclick(function() {
		showLog();
	});
		
	// Report local storage size to logger
	if (lsIsAvailable) {
		var lsReport = lsSizeReport();
		logger("INFO", "Local Storage Total Size: " + lsReport.size.toFixed() + lsReport.units);
		$.each(lsReport.items, function(index, item) {
			logger("INFO", " - Local Storage Item '" + item.key + "' Size: " + item.size.toFixed(1) + lsReport.units);
		});
	}
	
	// Watch for sidebar width changes and make layout adjustments if required
	setInterval(function(){
		if (!isMobile() && $("#sidebar").is(":visible")) {
			if ($("#sidebar").outerWidth() != app.config.sidebar.width) {
				app.config.sidebar.width = $("#sidebar").outerWidth();
				doLayout();
			}
		}
	}, 20);
	
	// Track session
	setInterval(function(){
		recordStatistic("session-track-duration");
	}, 1000);
	
	// Execute config specific init (if it exists)
	if ("init" in app.config && isFunction(app.config.init)) {
		app.config.init();
	}
	
	// Register escape key
	$(document).on("keydown", function(event) {
		if (event.key == "Escape") resetDefaultMapSingleClickFunction();
	});
	
	// Redo the layout after a short delay
	setTimeout(function(){
		doLayout();
	}, 500);
	
	// Store the OMBC revision
	lsStoreItem("ombc-revision", app.revision);
	// Focus from URL if the focus parameter is set
	if (app.focusParameter !== null) focusFromUrl(app.focusParameter);
	
	// Finish loading
	hideMapSpinner();
}
