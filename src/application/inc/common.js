/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 *
 *          File: common.js
 *       Creator: Volker Schunicht
 *       Purpose: 
 *	    Required: 
 *       Changes: 
 *		   Notes: Houses reusable functions.
 *
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

/**
 * Object: Base64
 * Functions: Base64.encode() & Base64.decode()
 * @params (string) string to encode or decode
 * @returns (string) encoded or decoded string
 * Function to encode or decode string to/from base64
 */
var Base64 = {
	_keyStr:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=",
	encode:function(e){var t="";var n,r,i,s,o,u,a;var f=0;e=Base64._utf8_encode(e);while(f<e.length){n=e.charCodeAt(f++);r=e.charCodeAt(f++);i=e.charCodeAt(f++);s=n>>2;o=(n&3)<<4|r>>4;u=(r&15)<<2|i>>6;a=i&63;if(isNaN(r)){u=a=64}else if(isNaN(i)){a=64}t=t+this._keyStr.charAt(s)+this._keyStr.charAt(o)+this._keyStr.charAt(u)+this._keyStr.charAt(a)}return t},
	decode:function(e){var t="";var n,r,i;var s,o,u,a;var f=0;e=e.replace(/[^A-Za-z0-9\+\/\=]/g,"");while(f<e.length){s=this._keyStr.indexOf(e.charAt(f++));o=this._keyStr.indexOf(e.charAt(f++));u=this._keyStr.indexOf(e.charAt(f++));a=this._keyStr.indexOf(e.charAt(f++));n=s<<2|o>>4;r=(o&15)<<4|u>>2;i=(u&3)<<6|a;t=t+String.fromCharCode(n);if(u!=64){t=t+String.fromCharCode(r)}if(a!=64){t=t+String.fromCharCode(i)}}t=Base64._utf8_decode(t);return t},_utf8_encode:function(e){e=e.replace(/\r\n/g,"\n");var t="";for(var n=0;n<e.length;n++){var r=e.charCodeAt(n);if(r<128){t+=String.fromCharCode(r)}else if(r>127&&r<2048){t+=String.fromCharCode(r>>6|192);t+=String.fromCharCode(r&63|128)}else{t+=String.fromCharCode(r>>12|224);t+=String.fromCharCode(r>>6&63|128);t+=String.fromCharCode(r&63|128)}}return t},_utf8_decode:function(e){var t="";var n=0;var r=c1=c2=0;while(n<e.length){r=e.charCodeAt(n);if(r<128){t+=String.fromCharCode(r);n++}else if(r>191&&r<224){c2=e.charCodeAt(n+1);t+=String.fromCharCode((r&31)<<6|c2&63);n+=2}else{c2=e.charCodeAt(n+1);c3=e.charCodeAt(n+2);t+=String.fromCharCode((r&15)<<12|(c2&63)<<6|c3&63);n+=3}}return t}
}

/**
 * Create a map style while preserving its optional legend metadata.
 */
function createMapStyle(options) {
	var styleOptions = Object.assign({}, options);
	// Icon options create an OpenLayers image style; existing image styles remain supported.
	if (Object.prototype.hasOwnProperty.call(options, "icon")) {
		if (!options.icon || typeof options.icon !== "object" || Array.isArray(options.icon)) {
			throw new TypeError("createMapStyle icon must be an options object");
		}
		if (options.image !== undefined) throw new Error("createMapStyle cannot use both icon and image");
		styleOptions.image = new ol.style.Icon(options.icon);
		delete styleOptions.icon;
	}
	var style = new ol.style.Style(styleOptions);
	style.legendTitle = options.legendTitle;
	style.legendIgnore = options.legendIgnore;
	return style;
}

/**
 * Render configured or feature-derived vector symbols for map legends.
 */
function renderMapVectorLegend(layer, legend, onEmpty) {
	const resolution = app.map.getView().getResolution();
	const entries = new Map();
	// The bundled OpenLayers build does not export its image-state enum.
	const imageState = { IDLE: 0, LOADED: 2, ERROR: 3 };
	const geometryTypes = (geometry) => {
		if (geometry.getType() === "GeometryCollection") {
			return geometry.getGeometries().flatMap(geometryTypes);
		}
		const type = geometry.getType().replace(/^Multi/, "");
		return ["Point", "LineString", "Polygon"].includes(type) ? [type] : [];
	};
	const fillKey = (fill) => fill ? fill.getColor() : null;
	const strokeKey = (stroke) => stroke ? [
		stroke.getColor(), stroke.getWidth(), stroke.getLineDash(),
		stroke.getLineCap(), stroke.getLineJoin()
	] : null;
	const imageKey = (image) => {
		const src = image.getSrc ? image.getSrc() : null;
		const canvas = image.getImage(1);
		// Canvas-backed icons have unique OpenLayers IDs even when their pixels match.
		if (canvas && typeof canvas.toDataURL === "function") {
			try {
				return canvas.toDataURL();
			} catch (error) {
				if (error.name !== "SecurityError") throw error;
				logger("WARN", "Vector legend: Unable to compare cross-origin legend icons");
			}
		}
		return src;
	};
	const styleKey = (style, type) => {
		const image = type === "Point" ? style.getImage() : null;
		return [
			type === "Polygon" ? fillKey(style.getFill()) : null,
			type !== "Point" ? strokeKey(style.getStroke()) : null,
			image ? [
				imageKey(image),
				image.getColor ? image.getColor() : null,
				image.getRadius ? image.getRadius() : null,
				image.getFill ? fillKey(image.getFill()) : null,
				image.getStroke ? strokeKey(image.getStroke()) : null,
				image.getScale(), image.getRotation(), image.getOpacity()
			] : null
		];
	};
	const styleTitle = (styles, type) => {
		for (const style of styles) {
			const image = type === "Point" ? style.getImage() : null;
			if (type === "Point" ? !image :
				type === "LineString" ? !style.getStroke() : !style.getFill() && !style.getStroke()) continue;
			const title = style.legendTitle || (image && image.legendTitle);
			if (typeof title === "string" && title.trim()) {
				return title.trim();
			}
		}
		return null;
	};

	const source = layer.getSource();
	const features = source.getFeatures();
	const configuredLegend = layer.get("legendStyle");
	const clustered = source instanceof ol.source.Cluster;
	// Feature-level styles take precedence over the layer's default style.
	if (!configuredLegend) features.forEach((feature) => {
		if (clustered && entries.size) return;
		const geometry = feature.getGeometry();
		if (!geometry) return;
		const styleFunction = feature.getStyleFunction() || layer.getStyleFunction();
		if (!styleFunction) return;
		const result = styleFunction(feature, resolution);
		const styles = result ? (Array.isArray(result) ? result : [result]).filter((style) => !style.legendIgnore) : [];
		if (!styles.length) return;
		geometryTypes(geometry).forEach((type) => {
			const visible = styles.some((style) => type === "Point" ? style.getImage() :
				type === "LineString" ? style.getStroke() : style.getFill() || style.getStroke());
			if (!visible) return;
			// Group matching symbols even when features use different style objects.
			const label = styleTitle(styles, type);
			const key = JSON.stringify([type, label, styles.map((style) => styleKey(style, type))]);
			if (!entries.has(key)) entries.set(key, { type: type, styles: styles, label: label });
		});
	});

	// A configured legend style is independent of clustering and feature loading.
	if (configuredLegend || (!features.length && !layer.dropped)) {
		const configured = configuredLegend || layer.getStyle();
		const styles = Array.isArray(configured) ? configured : [configured];
		if (styles.length && styles.every((style) => style instanceof ol.style.Style)) {
			if (styles.some((style) => style.getImage())) {
				entries.set("fixed-point", { type: "Point", styles: styles, label: styleTitle(styles, "Point") });
			}
			if (!clustered && styles.some((style) => style.getFill() || style.getStroke())) {
				const type = styles.some((style) => style.getFill()) ? "Polygon" : "LineString";
				entries.set("fixed-style", { type: type, styles: styles, label: styleTitle(styles, type) || "Style" });
			}
		} else if (configuredLegend) {
			logger("ERROR", "Vector legend: Invalid legendStyle for " + layer.get("title"));
		}
	}

	legend.empty();
	if (!entries.size) {
		legend.text("No visible styles available");
		return false;
	}
	const counts = {};
	const indexes = {};
	entries.forEach((entry) => { counts[entry.type] = (counts[entry.type] || 0) + 1; });
	entries.forEach((entry) => {
		indexes[entry.type] = (indexes[entry.type] || 0) + 1;
		const label = entry.label || (entry.type === "LineString" ? "Line" : entry.type);
		const row = $("<div>").css({ display: "flex", alignItems: "center", gap: "6px" });
		const canvas = document.createElement("canvas");
		canvas.width = 40;
		canvas.height = 28;
		row.append(canvas).append($("<span>").text(
			label + (!entry.label && counts[entry.type] > 1 ? " " + indexes[entry.type] : "")
		));
		legend.append(row);

		const draw = () => {
			const context = canvas.getContext("2d");
			context.clearRect(0, 0, canvas.width, canvas.height);
			const renderer = ol.render.toContext(context, { pixelRatio: 1 });
			entry.styles.forEach((original) => {
				const style = original.clone();
				style.setText(undefined);
				let geometry;
				if (entry.type === "Point") {
					const image = style.getImage();
					if (!image || image.getImageState() !== imageState.LOADED) return;
					const size = image.getSize();
					const scale = image.getScaleArray();
					const factor = size ? Math.min(1, 24 / (size[0] * Math.abs(scale[0])), 24 / (size[1] * Math.abs(scale[1]))) : 1;
					image.setScale([scale[0] * factor, scale[1] * factor]);
					const anchor = image.getAnchor();
					geometry = new ol.geom.Point(size && anchor ? [
						20 + (anchor[0] - size[0] / 2) * scale[0] * factor,
						14 + (anchor[1] - size[1] / 2) * scale[1] * factor
					] : [20, 14]);
				} else if (entry.type === "LineString") {
					geometry = new ol.geom.LineString([[4, 14], [36, 14]]);
				} else {
					geometry = new ol.geom.Polygon([[[5, 5], [35, 5], [35, 23], [5, 23], [5, 5]]]);
				}
				renderer.setStyle(style);
				renderer.drawGeometry(geometry);
			});
		};
		// Icons can still be loading when the legend is opened.
		const images = entry.type === "Point"
			? entry.styles.map((style) => style.getImage()).filter(Boolean) : [];
		images.forEach((image) => {
			if (image.getImageState() === imageState.IDLE) image.load();
		});
		draw();
		Promise.all(images.map((image) => image.ready())).then(() => {
			if (images.some((image) => image.getImageState() === imageState.ERROR)) {
				logger("WARN", "Vector legend: Unable to load an icon");
			}
			if (images.length && images.every((image) => image.getImageState() === imageState.ERROR)) {
				// Ignore results for a legend that has since been replaced.
				if (row[0].parentNode === legend[0]) {
					row.remove();
					if (!legend.children().length) {
						legend.hide();
						if (onEmpty) onEmpty();
					}
				}
				return;
			}
			draw();
		}).catch((error) => {
			logger("ERROR", "Vector legend: Unable to render - " + error.message);
		});
	});
	return true;
}

/**
 * Function: showMapSpinner
 * @param () none
 * @returns () nothing
 * Function that shows the map spinner
 */
function showMapSpinner() {
	if (isMobile() && $("#sidebar").is(":visible")) {
		// do nothing when mobile and sidebar is visible
	} else {
		if (app.mapSpinner) {
			app.mapSpinner.spin($("#map")[0]);
		} else {
			app.mapSpinner = new Spinner(app.spinnerOptionsMedium).spin($("#map")[0]);
		}
	}
}

/**
 * Function: hideMapSpinner
 * @param () none
 * @returns () nothing
 * Function that hides the map spinner
 */
function hideMapSpinner() {
	setTimeout(function(){ app.mapSpinner.stop(); }, 300);
}

/**
 * Function: logger
 * @param (string) type (one of ERROR, WARNING, INFO)
 * @param (string) message
 * @returns () nothing
 * Function that creates/appends to a simple runtime application log
 */
function logger(type, message) {
	var entry = {
		type: type,
		message: "[" + formatTimestamp(new Date()) + "] " + message
	}
	if (lsIsAvailable) {
		var log = lsRetrieveArray("log");
		if (log.length >= 500) log.shift(); // Never allow more than 500 log items in local storage
		log.push(entry);
		lsStoreItem("log", log);
	} else {
		app.log.push(entry);
	}
}

/**
 * Function: addMapControl
 * @param (string|Element|jQuery) element - An element ID string, DOM element, or jQuery object
 * @param (string) zone - The zone to which the control belongs
 * @returns (ol.control.Control) The created OpenLayers control
 * Function that adds a control to the map
 */
function addMapControl(element, zone) {
  var el = (typeof element === "string") ? document.getElementById(element) : (element instanceof $ ? element[0] : element);
  var control = new ol.control.Control({ element: el });
  control.set("ombcControlZone", zone);
  app.map.addControl(control);
  return control;
}




/**
 * Function: convertUTCToDeviceTime
 * @param (string) utcString - UTC timestamp or timestamp with an explicit offset
 * @returns (string) device-local date and time (YYYY-MM-DDTHH:MM:SS)
 * Function converts a UTC date using the device's timezone rules
 */
function convertUTCToDeviceTime(utcString) {
	const timestamp = typeof utcString === "string" ? utcString.trim() : utcString;
	const normalizedTimestamp = typeof timestamp === "string" && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp)
		? timestamp.replace(" ", "T") + "Z"
		: timestamp;
	const utcDate = new Date(normalizedTimestamp);
	if (Number.isNaN(utcDate.getTime())) return utcString;

	const pad = function(value) { return value < 10 ? "0" + value : String(value); };
	return `${utcDate.getFullYear()}-${pad(utcDate.getMonth() + 1)}-${pad(utcDate.getDate())}T${pad(utcDate.getHours())}:${pad(utcDate.getMinutes())}:${pad(utcDate.getSeconds())}`;
}


/**
 * Function: showLog
 * @param () none
 * @returns () nothing
 * Function that shows the application log
 */
function showLog() {
	// Get log from local storage or app array
	if (lsIsAvailable) {
		var log = lsRetrieveArray("log");
	} else {
		var log = app.log;
	}
	
	// Build the content
	var content = " ";
	$.each(log, function(index, entry) {
		switch (entry.type) {
			case "ERROR":
				content += "<span class='logger-error'>" + entry.type + ": " + entry.message + "</span><br>";
				break;
			case "WARN":
				content += "<span class='logger-warn'>" + entry.type + ": " + entry.message + "</span><br>";
				break;
			default:
				content += "<span class='logger-info'>" + entry.type + ": " + entry.message + "</span><br>";
		}
	});
	
	// If statistics are available, append them
	if (app.hasOwnProperty("statistics")) {
		var statistics = JSON.stringify(app.statistics, null, 2);
		content += "<span class='logger-info'>STATISTICS: " + statistics + "</span><br>";
	}
	
	// Show the log window
	var appLogDialog = bootbox.dialog({
		title: "Application Log",
		message: content,
		size: "extra-large",
		closeButton: true,
		centerVertical: true,
		buttons: {
			clearAppCache: {
				label: "Reset Application",
				className: 'btn-danger',
				callback: function(){
					if (lsIsAvailable) {
						lsClearLocalStorage();
						window.location = window.location.href.split("?")[0]+"?c="+app.config.name;
					} 
				}
			},
			downloadLog: {
				label: "Download Log",
				className: 'btn-info',
				callback: function(){
					downloadLog(log);
					return false;
				}
			}
		}
	});
	
	// Adjust window size and dialog styling behaviour
	$(appLogDialog).find(".bootbox-body").css("overflow-y", "auto"); 
	$(appLogDialog).find(".bootbox-body").css("overflow-x", "auto");
	$(appLogDialog).find(".bootbox-body").css("white-space", "nowrap");
	$(appLogDialog).find(".bootbox-body").height(($(window).height() - 250));
	
	// Hide session buttons if disabled in the config
	if (app.config.rememberState === false) {
		$(appLogDialog).find(".btn-load-session").hide();
		$(appLogDialog).find(".btn-download-session").hide();
	}
}

/**
 * Function: downloadLog
 * @param (object) log object
 * @returns () nothing
 * Function that downloads the application log
 */
function downloadLog(log) {
	// Convert the passed log into a content string
	var content = "";
	$.each(log, function(index, entry) {
		content += entry.type + " - " + entry.message + "\n";
	});
	
	// If statistics are available, append them
	if (app.hasOwnProperty("statistics")) {
		var statistics = JSON.stringify(app.statistics, null, 2);
		content += "SESSION STATISTICS:\n" + statistics + "\n";
	}
	
	// Create a hidden download link and click it
	var link = document.createElement("a");
	link.download = "OMBC-" + window.location.hostname + ".log";
	link.href = "data:text/html;charset=utf-8," + encodeURIComponent(content);
	link.click();
}

/**
 * Function: downloadSession
 * @param () none
 * @returns () nothing
 * Function that downloads the session (state) file
 */
function downloadSession() {
	// Get the application state object from local storage
	var state = lsRetrieveObject("state-"+app.config.name);

	// Convert json state into a string
	var content = JSON.stringify(state, null, "\t");
		
	// Create a hidden download link and click it
	var link = document.createElement("a");
	link.download = "OMBC-" + app.config.name + ".json";
	link.href = "data:application/json;charset=utf-8," + encodeURIComponent(content);
	link.click();
}

/**
 * Function: loadSessionFromFile
 * @param () none
 * @returns () nothing
 * Function that upload a session (state) file and applies it
 */
function loadSessionFromFile() {
	$("<input type='file' accept='application/json'>").on('change', function () {
		// If a file was selected, then engage the FileReader
		if (this.files && this.files[0]) {
			var fileReader = new FileReader();
			fileReader.onload = function(evt) {
				if (evt && evt.target && evt.target.result) {
					showMapSpinner();
					try {
						// Create a state object from the loaded file
						var state = JSON.parse(evt.target.result);
						
						// Write the newly created state object to the local storage state
						lsStoreItem("state-"+app.config.name, state);
					
						// Reload the page
						location.reload();
						
					} catch(err) {
						hideMapSpinner();
						logger("ERROR", "Cannot read session file - "+err);
						var errorNotice = bootbox.dialog({
							title: "Error",
							message: "<p class='text-center'>Cannot read session file<br></p>",
							closeButton: true,
							centerVertical: true
						});
					}
				}
			}
			fileReader.readAsText(this.files[0]);
		}
	}).click();
}

/**
 * Function: showAdvertisedApplications
 * @param (string) initialMinistryKey - optional ministry key to preselect
 * @returns () nothing
 * Function that shows the OpenMapBC landing page with the advertised applications grouped by ministry and section
 */
function showAdvertisedApplications(initialMinistryKey) {
	var brandTitleHtml = "OpenMap<span class='ombc-brand-accent'>BC</span>";

	function escapeHtml(value) {
		return String(value || "").replace(/[&<>'"]/g, function(character) {
			return {
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				"'": "&#39;",
				'"': "&quot;"
			}[character];
		});
	}

	function slugify(value) {
		return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
	}

	// Strips the legacy "#SYMBOL:" marker prefix that may still exist in registered metadata values
	function cleanMetaText(value) {
		var text = String(value || "").trim();
		var markerMatch = text.match(/^#([^:\s]{1,10})\s*:\s*([\s\S]*)$/);
		return markerMatch ? String(markerMatch[2] || "").trim() : text;
	}

	function formatAppCount(count) {
		if (!count) return "No applications";
		return count + " application" + (count === 1 ? "" : "s");
	}

	var configMetaOverrides = {};
	var advertisedApplications = [];

	function getLandingMetaForConfig(configName) {
		if (!configName || configName === "__custom_builder__") return {};

		if (configMetaOverrides.hasOwnProperty(configName)) {
			return configMetaOverrides[configName];
		}

		var match = advertisedApplications.find(a => a.config === configName);
		var parsedMeta = match && match.meta ? match.meta : {};

		configMetaOverrides[configName] = parsedMeta;
		return parsedMeta;
	}

	function openConfig(configName) {
		window.open(window.location.href.split("?")[0] + "?c=" + configName, "_blank");
	}

	// Get the advertised applications config
	$.ajax({
		type: "GET",
		url: "api/registered-applications.json",
		cache: false,
		dataType: "json"
	})

	// Handle success
	.done(function(response) {
		var content = $("<div>", {class: "content"});
		content.css("overflow-y", "auto");
		$("body").addClass("ombc-landing-mode");
		configMetaOverrides = {};

		$.each(response && response.applications ? response.applications : [], function(index, registeredApplication) {
			if (!app.customWizardEnabled && registeredApplication && registeredApplication.config === "__custom_builder__") return;
			if (registeredApplication && registeredApplication.advertised === true) advertisedApplications.push(registeredApplication);
		});

		// Placeholder for wizard tool
		if (app.customWizardEnabled && typeof showCustomConfigurationWizard === "function") {
			advertisedApplications.push({
				name: "Build Custom App",
				config: "__custom_builder__",
				advertised: true
			});
		}
		if (advertisedApplications.length === 0) {
			content.append("<div class='m-3'><h5 class='mb-2'>No advertised applications found</h5><div class='text-muted'>Update dbo.REGISTERED_APPLICATIONS rows to publish apps on this page.</div></div>");
			$("#ombc-content").html(content);
			document.title = "OpenMapBC";
			$("#appTitle").html(brandTitleHtml);
			$("#appTitle").addClass("ombc-brand-title");
			return;
		}

		// Scan each registered config and cache its landing metadata.
		$.each(response && response.applications ? response.applications : [], function(index, registeredApplication) {
			if (!registeredApplication || !registeredApplication.config) return;
			getLandingMetaForConfig(registeredApplication.config);
		});

		var applications = [];
		var customBuilderApplication = null;
		$.each(advertisedApplications, function(index, registeredApplication) {
			//placeholder for wizard tool
			if (registeredApplication.config === "__custom_builder__") {
				if (!app.customWizardEnabled) return;
				customBuilderApplication = {
					config: registeredApplication.config,
					name: registeredApplication.name,
					description: "Create a browser-side custom OMBC session with your own title, colours, and plugin selection.",
					customBuilder: true,
					coverImage: "configuration/" + registeredApplication.config + "/app-cover-image.png"
				};
				return;
			}
			var appMeta = getLandingMetaForConfig(registeredApplication.config);
			if (!app.customWizardEnabled && appMeta.customBuilder === true) return;
			var ministryLabel = cleanMetaText(appMeta.group);
			var ministryKey = slugify(ministryLabel) || "general";
			var sectionLabel = cleanMetaText(appMeta.subGroup) || "General";
			var sectionKey = slugify(sectionLabel) || "general";
			applications.push({
				config: registeredApplication.config,
				name: registeredApplication.name,
				description: cleanMetaText(appMeta.description) || "Explore ministry application tools and resources.",
				ministryKey: ministryKey,
				ministryLabel: ministryLabel,
				sectionKey: sectionKey,
				sectionLabel: sectionLabel,
				customBuilder: appMeta.customBuilder === true,
				coverImage: "configuration/" + registeredApplication.config + "/app-cover-image.png"
			});
		});

		//Placeholder for wizard tool
		// Load saved custom apps from localStorage and inject them as a "My Apps" ministry
		var savedCustomApps = [];
		var savedCustomJson = null;
		try {
			if (app.customWizardEnabled) savedCustomJson = localStorage.getItem("ombc-custom-apps");
		} catch(error) {
			logger("WARN", "Unable to read saved custom applications from browser storage: " + error.message);
		}
		if (savedCustomJson) {
			try {
				var parsedCustomApps = JSON.parse(savedCustomJson);
				if ($.isArray(parsedCustomApps)) {
					savedCustomApps = parsedCustomApps;
				} else {
					logger("ERROR", "Saved custom applications data is not a list");
				}
			} catch(error) {
				logger("ERROR", "Saved custom applications data is invalid: " + error.message);
			}
		}
		$.each(savedCustomApps, function(i, savedApp) {
			var createdDate = "";
			try { createdDate = savedApp.created ? new Date(savedApp.created).toLocaleDateString() : ""; } catch(e) {}
			applications.push({
				config: "__custom_saved__",
				name: savedApp.name || "Custom App",
				description: "Custom-built OMBC application" + (createdDate ? " created " + createdDate : "") + ".",
				ministryKey: "custom",
				ministryLabel: "My Apps",
				sectionKey: "saved-applications",
				sectionLabel: "Saved Applications",
				customBuilder: false,
				customSaved: true,
				sessionId: savedApp.sessionId,
				appImageUrl: savedApp.appImageUrl || "",
				coverImage: savedApp.appImageUrl || "application/img/app-cover-image-default.png"
			});
		});

		// Group the applications by ministry, then by section within each ministry
		var ministries = {};
		var ministryOrder = [];
		$.each(applications, function(index, appItem) {
			if (!ministries[appItem.ministryKey]) {
				ministries[appItem.ministryKey] = {
					key: appItem.ministryKey,
					label: appItem.ministryLabel,
					blurb: "Explore mapping applications and tools from " + appItem.ministryLabel + ".",
					sections: {},
					sectionOrder: [],
					appCount: 0
				};
				ministryOrder.push(appItem.ministryKey);
			}
			var ministry = ministries[appItem.ministryKey];
			if (!ministry.sections[appItem.sectionKey]) {
				ministry.sections[appItem.sectionKey] = {
					key: appItem.sectionKey,
					label: appItem.sectionLabel,
					apps: []
				};
				ministry.sectionOrder.push(appItem.sectionKey);
			}
			ministry.sections[appItem.sectionKey].apps.push(appItem);
			ministry.appCount++;
		});
		if (ministries["custom"]) {
			ministries["custom"].blurb = "Your saved custom-built applications.";
		}

		var selectedMinistryKey = "";
		var searchTerm = "";

		var landingShell = $("<div class='ombc-landing-shell'></div>");
		var landingTop = $("<div class='ombc-landing-top'></div>");
		var introPanel = $("<section class='ombc-landing-intro'></section>");
		introPanel.append("<h1>OpenMap<span class='ombc-brand-accent'>BC</span></h1>");
		introPanel.append("<span class='ombc-landing-accent'></span>");
		introPanel.append("<p>Explore mapping applications and geospatial tools across the Government of British Columbia.</p>");

		var ministrySelector = $("<section class='ombc-ministry-selector'></section>");
		ministrySelector.append("<h2>Select a Ministry</h2>");
		var ministryRail = $("<div class='ombc-ministry-rail' role='tablist' aria-label='Ministry selection'></div>");

		$.each(ministryOrder, function(index, ministryKey) {
			var ministry = ministries[ministryKey];
			var ministryTile = $("<button type='button' class='ombc-ministry-tile' role='tab'></button>");
			ministryTile.attr("data-ministry-key", ministry.key);
			ministryTile.attr("aria-selected", "false");
			ministryTile.append("<span class='ombc-ministry-name'>" + escapeHtml(ministry.label) + "</span>");
			ministryTile.append("<span class='ombc-ministry-meta'>" + formatAppCount(ministry.appCount) + "</span>");
			ministryRail.append(ministryTile);
		});

		ministrySelector.append(ministryRail);
		landingTop.append(introPanel);
		landingTop.append(ministrySelector);
		landingShell.append(landingTop);

		var ministryStage = $("<section class='ombc-ministry-stage'></section>");

		// Keyword filter that narrows the visible applications by title
		var searchSection = $("<section class='ombc-landing-filter'></section>");
		var searchInput = $("<input type='search' class='ombc-landing-filter-input' placeholder='Filter applications by title...' aria-label='Filter applications by title'>");
		var searchClear = $("<button type='button' class='ombc-landing-filter-clear' aria-label='Clear filter' title='Clear filter'>&times;</button>");
		searchInput.on("input", function() {
			searchTerm = String($(this).val() || "").toLowerCase().trim();
			searchClear.toggle(searchTerm.length > 0);
			renderMinistryView(selectedMinistryKey);
		});
		searchClear.on("click", function() {
			searchInput.val("");
			searchInput.trigger("input");
			searchInput.trigger("focus");
		});
		searchClear.hide();
		searchSection.append("<span class='oi oi-magnifying-glass' aria-hidden='true'></span>");
		searchSection.append(searchInput);
		searchSection.append(searchClear);

		function filterAppsByKeyword(apps) {
			if (!searchTerm) return apps;
			return $.grep(apps, function(appItem) {
				return String(appItem.name || "").toLowerCase().indexOf(searchTerm) !== -1;
			});
		}

		function buildAppCard(appItem) {
			var appCard = $("<article class='ombc-landing-card'></article>");
			if (appItem.customBuilder) appCard.addClass("ombc-landing-card-builder");
			appCard.attr("data-config", appItem.config);
			appCard.attr("role", "button");
			appCard.attr("tabindex", "0");

			if (!appItem.customBuilder) {
				var cardMedia = $("<div class='ombc-landing-card-media'></div>");
				var coverImage = $("<img>")
					.attr("src", appItem.customSaved ? appItem.coverImage : "configuration/" + encodeURIComponent(appItem.config) + "/app-cover-image.png")
					.attr("alt", appItem.name)
					.on("error", function() {
						$(this).off("error").attr("src", "application/img/app-cover-image-default.png");
					});
				cardMedia.append(coverImage);
				appCard.append(cardMedia);
			}

			var cardCopy = $("<div class='ombc-landing-card-copy'></div>");
			cardCopy.append("<h4>" + escapeHtml(appItem.name) + "</h4>");
			if (!appItem.customBuilder) {
				cardCopy.append("<button type='button' class='ombc-card-info-trigger' aria-label='Show description' title='Show description'><span class='oi oi-info'></span></button>");
				cardCopy.append("<div class='ombc-card-info-popover'>" + escapeHtml(appItem.description) + "</div>");
				}
				appCard.append(cardCopy);

			var infoTrigger = cardCopy.find(".ombc-card-info-trigger");
			if (infoTrigger.length) {
				infoTrigger.on("click", function(event) {
					event.preventDefault();
					event.stopPropagation();
					appCard.toggleClass("ombc-card-info-open");
				});
				infoTrigger.on("mouseenter focus", function(event) {
					event.stopPropagation();
					appCard.addClass("ombc-card-info-open");
				});
				infoTrigger.on("mouseleave blur", function() {
					if (!infoTrigger.is(":focus")) appCard.removeClass("ombc-card-info-open");
				});
				appCard.on("mouseleave", function() {
					appCard.removeClass("ombc-card-info-open");
				});
			}

			//placeholder for wizard tool
			if (appItem.customSaved && appItem.sessionId) {
				var deleteBtn = $("<button type='button' class='ombc-card-delete' aria-label='Delete custom app' title='Remove from Custom'>&times;</button>");
				deleteBtn.on("click", function(event) {
					event.preventDefault();
					event.stopPropagation();
					var sessionIdToDelete = appItem.sessionId;
					bootbox.confirm("Remove \"" + appItem.name + "\" from your Custom apps?", function(result) {
						if (!result) return;
						try {
							var catalog = JSON.parse(localStorage.getItem("ombc-custom-apps") || "[]");
							catalog = $.grep(catalog, function(e) { return e.sessionId !== sessionIdToDelete; });
							localStorage.setItem("ombc-custom-apps", JSON.stringify(catalog));
							try { localStorage.removeItem("ombc-wizard-payload-" + sessionIdToDelete); } catch(e) {}
						} catch(e) {}
						showAdvertisedApplications();
					});
				});
				appCard.append(deleteBtn);
			}

			appCard.on("click", function() {
				//placeholder for wizard tool
				if (appItem.customSaved && appItem.sessionId) {
					window.open(window.location.href.split("?")[0] + "?c=wizard&w=" + encodeURIComponent(appItem.sessionId), "_blank");
					return;
				}
				if (appItem.customBuilder && typeof showCustomConfigurationWizard === "function") {
					showCustomConfigurationWizard(advertisedApplications);
					return;
				}
				openConfig(appItem.config);
			});

			appCard.on("keydown", function(event) {
				if (event.target !== this) return;
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					$(this).trigger("click");
				}
			});

			return appCard;
		}
		//placeholder for wizard tool
		if (customBuilderApplication) {
			var introCustomSlot = $("<div class='ombc-intro-custom-slot'></div>");
			var customBuilderButton = $("<button type='button' class='ombc-intro-custom-button' aria-label='Build Custom App' title='Build Custom App'><span aria-hidden='true'>+</span><span>Build Custom App</span></button>");
			customBuilderButton.on("click", function() {
				if (typeof showCustomConfigurationWizard === "function") {
					showCustomConfigurationWizard(advertisedApplications);
				}
			});
			introCustomSlot.append(customBuilderButton);
			introPanel.append(introCustomSlot);
		}

		function buildAppSection(sectionLabel, sectionApps) {
			var appSection = $("<section class='ombc-app-section'></section>");
			var sectionHeader = $("<div class='ombc-app-section-header'></div>");
			sectionHeader.append("<h4>" + escapeHtml(sectionLabel) + "</h4>");
			sectionHeader.append("<span class='ombc-section-count'>" + formatAppCount(sectionApps.length) + "</span>");
			appSection.append(sectionHeader);

			var appGrid = $("<div class='ombc-app-grid'></div>");
			$.each(sectionApps, function(index, appItem) {
				appGrid.append(buildAppCard(appItem));
			});
			appSection.append(appGrid);
			return appSection;
		}

		function renderMinistryView(ministryKey) {
			var isAllMinistriesView = !ministryKey || !ministries[ministryKey];
			selectedMinistryKey = isAllMinistriesView ? "" : ministryKey;
			var selectedMinistry = isAllMinistriesView ? null : ministries[ministryKey];

			ministryRail.find(".ombc-ministry-tile").each(function() {
				var isActive = $(this).attr("data-ministry-key") === selectedMinistryKey;
				$(this).toggleClass("active", isActive);
				$(this).attr("aria-selected", isActive ? "true" : "false");
			});

			ministryStage.empty();

			var stageBody = $("<div class='ombc-ministry-body'></div>");
			var visibleAppCount = 0;

			if (isAllMinistriesView) {
				// One section per ministry, listing all of its applications that match the keyword filter
				$.each(ministryOrder, function(index, key) {
					var ministry = ministries[key];
					var ministryApps = [];
					$.each(ministry.sectionOrder, function(sectionIndex, sectionKey) {
						ministryApps = ministryApps.concat(ministry.sections[sectionKey].apps);
					});
					var visibleApps = filterAppsByKeyword(ministryApps);
					visibleAppCount += visibleApps.length;
					if (visibleApps.length) stageBody.append(buildAppSection(ministry.label, visibleApps));
				});
			} else {
				$.each(selectedMinistry.sectionOrder, function(index, sectionKey) {
					var section = selectedMinistry.sections[sectionKey];
					var visibleApps = filterAppsByKeyword(section.apps);
					visibleAppCount += visibleApps.length;
					if (visibleApps.length) stageBody.append(buildAppSection(section.label, visibleApps));
				});
			}

			if (visibleAppCount === 0) {
				if (searchTerm) {
					stageBody.append("<article class='ombc-empty-state'><h4>No Matching Applications</h4><p>No application titles match \"" + escapeHtml(searchTerm) + "\". Try a different keyword.</p></article>");
				} else {
					stageBody.append("<article class='ombc-empty-state'><h4>Applications Coming Soon</h4><p>No advertised applications are assigned to this ministry yet.</p></article>");
				}
			}

			var stageHeader = $("<header class='ombc-ministry-header'></header>");
			var headerTitle = isAllMinistriesView ? "All Ministries" : selectedMinistry.label;
			var headerBlurb = isAllMinistriesView ? "Explore mapping applications and geospatial tools across the Government of British Columbia." : selectedMinistry.blurb;
			var headerCount = searchTerm ? visibleAppCount : (isAllMinistriesView ? applications.length : selectedMinistry.appCount);
			stageHeader.append("<div class='ombc-ministry-header-copy'><h3>" + escapeHtml(headerTitle) + "</h3><p>" + escapeHtml(headerBlurb) + "</p></div>");
			stageHeader.append("<span class='ombc-ministry-header-count'>" + formatAppCount(headerCount) + "</span>");
			ministryStage.append(stageHeader);
			ministryStage.append(stageBody);
		}

		ministryRail.on("click", ".ombc-ministry-tile", function() {
			var clickedMinistryKey = $(this).attr("data-ministry-key");
			renderMinistryView(selectedMinistryKey === clickedMinistryKey ? "" : clickedMinistryKey);
		});

		landingShell.append(searchSection);
		landingShell.append(ministryStage);
		content.append(landingShell);

		// Default to the All Ministries view unless a valid ministry key was requested
		var startingMinistryKey = initialMinistryKey && ministries[initialMinistryKey] ? initialMinistryKey : "";
		renderMinistryView(startingMinistryKey);

		$("#ombc-content").html(content);
		document.title = "OpenMapBC";
		$("#appTitle").html(brandTitleHtml);
		$("#appTitle").addClass("ombc-brand-title");
	})

	// Handle failure
	.fail(function(jqxhr, settings, exception) {
		logger("ERROR", "Error getting registered applications");
	}); 
}

/**
 * Function: recordStatistic
 * @param (string) type
 * @param (array) params
 * @returns () nothing
 * Function that records a application statistic based on type and an optional set of params (in an array)
 */
function recordStatistic(type, params) {
	// Optional params
	params = params || [];
	
	// Create statistic object if required
	if (!app.hasOwnProperty("statistics")) app.statistics = new Object();
	
	// Record statistic
	switch(type) {
		case "session-start-time":
			if (!app.statistics.hasOwnProperty("sessionStartTime")) app.statistics.sessionStartTime = Date.now();
			if (!app.statistics.hasOwnProperty("sessionDurationSeconds")) app.statistics.sessionDurationSeconds = 0;
			break;
		case "session-track-duration":
			app.statistics.sessionDurationSeconds = Math.floor((Date.now() - app.statistics.sessionStartTime) / 1000);
			break;
	
		case "base-map-tile-load":
			if (!app.statistics.hasOwnProperty("basemapTileLoads")) app.statistics.basemapTileLoads = new Object();
			if (!app.statistics.basemapTileLoads.hasOwnProperty(params[0])) app.statistics.basemapTileLoads[params[0]] = 0;
			app.statistics.basemapTileLoads[params[0]]++;
			break;
	}
}

/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 *                                  ANALYTICS
 * ------------------------------------------------------------------------------
 * Lightweight client-side usage analytics. Events are posted directly to
 * api/analytics, where they get written to the ANALYTICS table (see
 * class.analytics.php).
 *
 * Tracked:
 *   - one "Application"/"initialLoad" event per app session
 *   - specific user actions plugins explicitly report via trackAnalyticsEvent()
 * ##############################################################################
 */

/**
 * Function: initAnalytics
 * @param () none
 * @returns () nothing
 * Function that sets up the analytics session and token renewal.
 * Safe to call more than once (e.g. wizard mode reloading plugins) - only initializes once.
 */
function initAnalytics() {
	if (app.analytics) return;
	if (app.config.analytics && app.config.analytics.enabled === false) return;

	app.analytics = {
		sessionId: "sess-" + Date.now().toString(36) + "-" + Math.random().toString(36).substring(2, 10),
		tokenRenewIntervalMs: 300000,
		token: (app.token && app.token.analytics) ? app.token.analytics : null
	};

	trackAnalyticsEvent("Application", "Initial Load");

	setInterval(renewAnalyticsToken, app.analytics.tokenRenewIntervalMs);
}

/**
 * Function: renewAnalyticsToken
 * @param () none
 * @returns () nothing
 * Function that fetches a fresh, short-lived analytics token before the current one expires
 */
function renewAnalyticsToken() {
	if (!app.analytics) return;

	$.ajax({
		url: "api/analytics/token",
		type: "GET",
		dataType: "json"
	})
	.done(function(response) {
		if (response && response.token) app.analytics.token = response.token;
	})
	.fail(function() {
		logger("WARNING", "Analytics: Failed to renew token");
	});
}

/**
 * Function: trackAnalyticsEvent
 * @param (string) category - e.g. "Application", "Identify2Popup", etc.
 * @param (string) action - e.g. "initialLoad", "Map Click", etc.
 * @param (string) label - optional identifier
 * @param (object) meta - optional extra details
 * @param (string|object) geometry - optional spatial geometry/coordinates
 * @returns () nothing
 * Function that posts an analytics event directly to the server
 */
function trackAnalyticsEvent(category, action, label, meta, geometry) {
	if (!app.analytics) return;

	var event = {
		sessionId: app.analytics.sessionId,
		configName: (app.config && app.config.name) ? app.config.name : null,
		category: category,
		action: action,
		label: label || null,
		meta: meta || null,
		geometry: geometry || null
	};

	postAnalyticsEvents([event]);
}

/**
 * Function: postAnalyticsEvents
 * @param (array) events - analytics events to send
 * @returns () nothing
 * Function that sends analytics events to the server immediately without client-side caching
 */
function postAnalyticsEvents(events) {
	if (!app.analytics) return;
	if (!events || events.length === 0) return;

	var payload = JSON.stringify({ events: events, token: app.analytics.token });

	$.ajax({
		url: "api/analytics",
		type: "POST",
		contentType: "application/json",
		data: payload,
		dataType: "json"
	})
	.fail(function() {
		logger("WARNING", "Analytics: Failed to send " + events.length + " event(s)");
	});
}

/**
 * Function: buildMenu
 * @param () none
 * @returns () nothing
 * Function that adds items to the menu and displays it
 */
function buildMenu() {
	// Add session management buttons
	if (app.config.rememberState === true && app.config.allowSessionManagement === true) {
		var btnDownloadSession = $("<button class='dropdown-item' type='button'><span class='menu-icon oi oi-data-transfer-download'></span>Download Session</button>");
		btnDownloadSession.on("click", downloadSession);
		$("#mainMenuOptions").append(btnDownloadSession);
		var btnLoadSession = $("<button class='dropdown-item' type='button'><span class='menu-icon oi oi-data-transfer-upload'></span>Load Session</button>");
		btnLoadSession.on("click", loadSessionFromFile);
		$("#mainMenuOptions").append(btnLoadSession);
	}
	
	// Add item from config menuOptions
	if (app.config.menuOptions) {
		$.each(app.config.menuOptions, function(index, menuOption) {
			// Regular menu options
			if (menuOption.text && menuOption.iconCls && menuOption.action) {
				var iconHtml;
				if (/\.(png|jpe?g|gif|svg|webp)(\?|#|$)/i.test(menuOption.iconCls) || menuOption.iconCls.indexOf("/") !== -1 || menuOption.iconCls.indexOf("\\") !== -1) {
					iconHtml = "<img src='" + menuOption.iconCls.replace(/\\/g, "/") + "' class='menu-icon me-1' alt='' style='width:16px;height:16px;object-fit:contain;' />";
				} else {
					iconHtml = "<span class='menu-icon " + menuOption.iconCls + "'></span>";
				}
				var menuItem = $("<button class='dropdown-item' type='button' data-option-name='"+menuOption.text+"'>"+iconHtml+menuOption.text+"</button>");
				switch(menuOption.action) {
					case "link":
						menuItem.on("click", function(){
							var win = window.open(menuOption.url, "_blank");
							win.focus();
						});
						break;
					case "dialog":
						menuItem.on("click", function(){
							showModalDialogFromUrl(menuOption.text, menuOption.url, "lg");
						});
						break;
					case "function":
						menuItem.on("click", function(){
							menuOption.function()
						});
						break;
				}
				if (menuOption.hidden && menuOption.hidden === true) menuItem.hide();
				$("#mainMenuOptions").append(menuItem);
				
			// Menu divider
			} else if (menuOption.divider === true) {
				$("#mainMenuOptions").append($("<div class='dropdown-divider'></div>"));
			} 			
		});		
	}
}

/**
 * Function: buildNotificationCentre
 * @param () none
 * @returns () nothing
 * Function that adds notifications to Notification Centre
 */
function buildNotificationCentre() {
	const notificationMenuOptions = document.getElementById("notificationMenuOptions");
	const notificationToggle = document.getElementById("notificationToggle");
	const generation = app.notificationLoadGeneration = (app.notificationLoadGeneration || 0) + 1;
	if (app.notificationCountdownTimer !== undefined && app.notificationCountdownTimer !== null) {
		clearInterval(app.notificationCountdownTimer);
		app.notificationCountdownTimer = null;
	}
	const previousBadge = notificationToggle.querySelector(".badge");
	if (previousBadge) previousBadge.remove();
	$("#notificationCenter").hide();
	notificationMenuOptions.textContent = "Loading notifications...";

	function showError(error) {
		console.error("Error loading notifications:", error);
		notificationMenuOptions.textContent = "Unable to load notifications. Reload the app to try again.";
		$("#notificationCenter").show();
	}

	return $.ajax({
		type: "GET",
		url: "api/notifications",
		cache: false,
		dataType: "json",
		success: function(data) {
			if (generation !== app.notificationLoadGeneration) return;
			if (!data || !Array.isArray(data.notifications) || data.notifications.some(function(notification) {
				return !notification || typeof notification.title !== "string" || typeof notification.description !== "string" ||
					isNaN(Date.parse(notification.start)) || isNaN(Date.parse(notification.end)) ||
					Date.parse(notification.end) <= Date.parse(notification.start);
			})) {
				showError("The notification API returned an invalid response.");
				return;
			}
			notificationMenuOptions.textContent = "";
			const notifications = data.notifications.filter(function(notification) {
				return Date.parse(notification.end) > Date.now();
			}).sort(function(left, right) {
				return new Date(left.start) - new Date(right.start);
			});
			const entries = [];
			notifications.forEach(function(notification) {
				const item = document.createElement("div");
				item.className = "dropdown-item";
				const title = document.createElement("strong");
				title.textContent = notification.title;
				const date = document.createElement("small");
				date.textContent = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short" })
					.format(new Date(notification.start));
				const description = document.createElement("span");
				description.textContent = notification.description;
				const status = document.createElement("em");
				entries.push({ item: item, status: status, start: Date.parse(notification.start), end: Date.parse(notification.end) });
				[title, date, description, status].forEach(function(element, index) {
					if (index) item.appendChild(document.createElement("br"));
					item.appendChild(element);
				});
				notificationMenuOptions.appendChild(item);
			});
			if (!notifications.length) {
				notificationMenuOptions.textContent = "No notifications at this time";
				return;
			}
			const badge = document.createElement("span");
			badge.className = "position-absolute badge rounded-pill bg-danger";
			badge.textContent = notifications.length;
			badge.style.top = "10%";
			badge.style.right = "10%";
			badge.style.transform = "translate(50%, -50%)";
			notificationToggle.appendChild(badge);
			function updateCountdowns() {
				const now = Date.now();
				let count = 0;
				entries.forEach(function(entry) {
					if (entry.end <= now) {
						entry.item.remove();
						return;
					}
					count++;
					const remaining = Math.ceil((entry.start - now) / 1000);
					if (remaining <= 0) {
						entry.status.textContent = "Ongoing";
						return;
					}
					const days = Math.floor(remaining / 86400);
					const hours = Math.floor(remaining % 86400 / 3600);
					const minutes = Math.floor(remaining % 3600 / 60);
					const seconds = remaining % 60;
					entry.status.textContent = "Starts in " + (days ? days + " day(s), " : "") +
						hours + " hour(s), " + minutes + " minute(s), and " + seconds + " second(s)";
				});
				badge.textContent = count;
				if (!count) {
					clearInterval(app.notificationCountdownTimer);
					app.notificationCountdownTimer = null;
					badge.remove();
					$("#notificationCenter").hide();
					notificationMenuOptions.textContent = "No notifications at this time";
				}
				return count;
			}
			app.notificationCountdownTimer = setInterval(updateCountdowns, 1000);
			if (!updateCountdowns()) return;
			$("#notificationCenter").show();
			notificationToggle.classList.add("tilt-shake");
			setTimeout(function() {
				notificationToggle.classList.remove("tilt-shake");
			}, 500);
		},
		error: function(xhr, status, error) {
			if (generation === app.notificationLoadGeneration) showError(error);
		}
	});
}

/**
 * Function: getLayerStyle
 * @param (string) sldUrl - The URL to fetch the SLD XML.
 * @param (string) propertyName - The property name to match styles.
 * @returns (function) A function that returns the style for a given feature.
 */
function getLayerStyle(sldUrl, propertyName) {
    var cachedStyles = {};

	function getFirstElement(element, localName) {
		return element.getElementsByTagNameNS("*", localName)[0] || null;
	}

	function getParameterValue(rule, name, fallback) {
		var parameter = Array.from(rule.getElementsByTagNameNS("*", "CssParameter"))
			.concat(Array.from(rule.getElementsByTagNameNS("*", "SvgParameter")))
			.find(function(candidate) {
			return candidate.getAttribute("name") === name;
		});
		return parameter ? parameter.textContent.trim() : fallback;
	}

	function createPointImage(rule) {
		var mark = getFirstElement(rule, "Mark");
		if (!mark) return null;

		var markName = (getFirstElement(mark, "WellKnownName")?.textContent || "circle").trim().toLowerCase();
		var fillColor = getParameterValue(mark, "fill", "#000000");
		var strokeColor = getParameterValue(mark, "stroke", "#ffffff");
		var strokeWidth = parseFloat(getParameterValue(mark, "stroke-width", "1")) || 1;
		var size = parseFloat(getFirstElement(rule, "Size")?.textContent) || 10;
		var stroke = new ol.style.Stroke({color: strokeColor, width: strokeWidth});
		var fill = new ol.style.Fill({color: fillColor});

		if (markName === "circle") {
			return new ol.style.Circle({radius: size / 2, fill: fill, stroke: stroke});
		}

		var points = {square: 4, triangle: 3, diamond: 4}[markName];
		return points ? new ol.style.RegularShape({
			points: points,
			radius: size / 2,
			angle: markName === "diamond" ? Math.PI / 4 : 0,
			fill: fill,
			stroke: stroke
		}) : new ol.style.Circle({radius: size / 2, fill: fill, stroke: stroke});
	}

	function createDefaultStyle(feature) {
		if (feature.getGeometry().getType().indexOf("Point") !== -1) {
			return new ol.style.Style({
				image: new ol.style.Circle({
					radius: 5,
					fill: new ol.style.Fill({color: "#000000"}),
					stroke: new ol.style.Stroke({color: "#ffffff", width: 1})
				})
			});
		}

		return new ol.style.Style({
			stroke: new ol.style.Stroke({color: "#000000", width: 1}),
			fill: new ol.style.Fill({color: "rgba(255, 255, 255, 0.5)"})
		});
	}

    // Fetch the SLD with the correct Accept header
    fetch(sldUrl, {
        headers: {
            "Accept": "application/vnd.ogc.sld+xml" // Explicitly request SLD XML
        }
    })
        .then(response => {
            if (!response.ok) {
                throw new Error("Failed to fetch SLD: " + response.statusText);
            }
            return response.text();
        })
        .then(sldText => {
            // Parse the SLD XML manually
            var parser = new DOMParser();
            var xmlDoc = parser.parseFromString(sldText, "text/xml");

            // Extract all rules
			var rules = Array.from(xmlDoc.getElementsByTagNameNS("*", "Rule"));
            rules.forEach(rule => {
                // Extract the filter property and literal value
				var rulePropertyName = getFirstElement(rule, "PropertyName")?.textContent.trim();
				var literalValue = getFirstElement(rule, "Literal")?.textContent.trim();

				var strokeColor = getParameterValue(rule, "stroke", "#000000");
				var strokeWidth = parseFloat(getParameterValue(rule, "stroke-width", "1")) || 1;
				var fillColor = getParameterValue(rule, "fill", "rgba(255, 255, 255, 0)");
				var pointImage = createPointImage(rule);

                // Cache the style for the literal value
                if (rulePropertyName === propertyName && literalValue) {
                    cachedStyles[literalValue] = new ol.style.Style({
						image: pointImage,
                        stroke: new ol.style.Stroke({
                            color: strokeColor,
                            width: strokeWidth
                        }),
                        fill: new ol.style.Fill({
                            color: fillColor
                        })
                    });
                }
            });

			if (app && app.map) app.map.render();
        })
        .catch(error => {
            console.error("Error loading SLD:", error);
        });

    // Return a function that uses the cached styles
    return function (feature) {
        var featureValue = feature.get(propertyName);
		return cachedStyles[featureValue] || createDefaultStyle(feature);
    };
}

/**
 * Function: getLayerStatus
 * @param (integer) layerId
 * @returns () nothing
 * Function that gets the layer status (error, loading, nothing)
 */
function getLayerStatus(layerId) {
	// Get the referenced layer
	var subjectLayer;
	$.each(app.map.getLayers().getArray(), function (index, layer) {
		if (ol.util.getUid(layer) == layerId) {
			subjectLayer = layer;
		}
	});
	
	// Get the layer stat counts
	var loadingCount = subjectLayer.get("loadingCount");
	var loadedCount = subjectLayer.get("loadedCount");
	var errorCount = subjectLayer.get("errorCount");

	// Determine the layer state
	var state;
	if (subjectLayer.getVisible() === true) {
		if (errorCount > 0) {
			state = "ERROR";
		}  else if (subjectLayer.dropped && (loadingCount>0)) {
			state= "GOOD_ENOUGH";
		} else if (loadedCount < loadingCount) {
			state = "LOADING";
		}
	}
	
	// Return State
	return state;
}

/**
 * Function: showModalDialog
 * @param (string) title
 * @param (string) content
 * @param (string) size (one of 'sm', 'lg', or 'xl')
 * @param (boolean) hideCloseBtn
 * @returns () nothing
 * Function that opens a modal dialog and displays the passed content
 */
function showModalDialog(title, content, size, hideCloseBtn) {
	size = size || null;
	hideCloseBtn = hideCloseBtn || false;
	bootbox.dialog({
		title: title,
		message: content,
		size: size,
		closeButton: !hideCloseBtn,
		centerVertical: true
	});
}

/**
 * Function: showModalDialogFromUrl
 * @param (string) title
 * @param (string) contentUrl
 * @param (string) size (one of 'sm', 'lg', or 'xl')
 * @param (boolean) hideCloseBtn
 * @returns () nothing
 * Function that opens a modal dialog and displays the content contained within the passed url
 */
function showModalDialogFromUrl(title, contentUrl, size, hideCloseBtn) {
	size = size || null;
	hideCloseBtn = hideCloseBtn || false;
	$.ajax({
		url: contentUrl,
		dataType: "html"
	})
	.done(function(content) {
		bootbox.dialog({
			title: title,
			message: content,
			size: size,
			closeButton: !hideCloseBtn,
			centerVertical: true
		});
	})
	.fail(function(jqxhr, settings, exception) {
		bootbox.dialog({
			title: title,
			message: exception,
			closeButton: true,
			centerVertical: true
		});
	}); 
}

/**
 * Function: showCurrentUrlQrCode
 * @returns () nothing
 * Function that opens a modal dialog displaying a QR code for the current page URL
 */
function showCurrentUrlQrCode() {
	var currentUrl = window.location.href;
	var qrContainerId = "qrcode-" + Date.now();
	var content = [
		"<div class='text-center'>",
		"<div id='" + qrContainerId + "' class='d-inline-block mb-3'></div>",
		"<div class='small text-break'>" + currentUrl + "</div>",
		"</div>"
	].join("");

	showModalDialog("QR Code", content, "lg");

	setTimeout(function() {
		var qrContainer = document.getElementById(qrContainerId);
		if (!qrContainer || typeof QRCode === "undefined") return;
		new QRCode(qrContainer, {
			text: currentUrl,
			width: 280,
			height: 280,
			correctLevel: QRCode.CorrectLevel.M
		});
	}, 0);
}

/**
 * Function: showLoadingScreen
 * @param (object) options
 *    {
 *	     message: "hello world",    // OPTIONAL: string to display.
 *		 progress: 66,              // OPTIONAL: integer between 0 and 100 (use -1 to hide).
 *		 imageUrl: "path to image", // OPTIONAL: string path to background image.  Image size determines dialog size.
 *		 size: "sm"                 // OPTIONAL: one of 'sm', 'lg', or 'xl' - NOTE: this is overridden if imageUrl is specified.
 *    }
 * @returns () nothing
 * Function that shows a modal loading screen using the passed config object
 */
function showLoadingScreen(options) {
	size = (options.size) ? options.size : "sm";
	var showDialog = true;
	
	// Update image if not null.  Will preload image before showing loading screen if necessary.
	if (options.imageUrl) {
		size = "xl";
		showDialog = false;
		var img = new Image();
		img.onload = function() {
			// Calculate ideal loading screen height/width based on image size
			var maxWidth = $(window).width() - 10;
			var loadingScreenWidth = this.width;
			var loadingScreenHeight = this.height;
			if (loadingScreenWidth > maxWidth) {
				loadingScreenWidth = maxWidth;
				loadingScreenHeight = maxWidth * (this.height / this.width);
			}
			
			// Adjust bootbox dialog accordingly			
			$("#loadingScreenMessage").closest(".modal-dialog").width(loadingScreenWidth);
			$("#loadingScreenMessage").closest(".modal-content").css("background-repeat", "no-repeat");
			$("#loadingScreenMessage").closest(".modal-content").css("background-position", "center");
			$("#loadingScreenMessage").closest(".modal-content").css("background-size", "cover");
			$("#loadingScreenMessage").closest(".modal-content").css("background-image", "url('"+options.imageUrl+"')");
			$("#loadingScreenMessage").closest(".modal-content").width(loadingScreenWidth);
			$("#loadingScreenMessage").closest(".modal-content").height(loadingScreenHeight);
			
			// Show bootbox dialog
			showDialog = true;
			app.loadingScreen.modal("show");
		}
		img.src = options.imageUrl;
	}
	
	// Build and show loading screen if it does not already exist
	if (!app.loadingScreen) {
		var content = `
			<div id="loadingScreenMessage"></div>
			<div id="loadingScreenProgress" class="progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100">
				<div class="progress-bar"></div>
			</div>
		`;
		app.loadingScreen = bootbox.dialog({
			show: showDialog,
			message: content,
			size: size,
			closeButton: false,
			centerVertical: true
		});
	}
	
	// Update message if not null
	if (options.message) $("#loadingScreenMessage").html(options.message);
	
	// Update progress if not null
	if (options.progress) {
		if (options.progress > 100) options.progress = 100;
		if (options.progress >= 0 && options.progress <= 100) {
			$("#loadingScreenProgress").show();
			$("#loadingScreenProgress .progress-bar").width(options.progress + "%");
			$("#loadingScreenProgress .progress-bar").html(options.progress + "%");
		} else {
			$("#loadingScreenProgress").hide();
		}
	}
	
	// Update margins based on visibility of content and progress bar
	if ($("#loadingScreenProgress").is(":visible")) {
		if ($("#loadingScreenMessage").hasClass("mb-4") === false) {
			$("#loadingScreenMessage").addClass("mb-4");
		}
	} else {
		if ($("#loadingScreenMessage").hasClass("mb-4") === true) {
			$("#loadingScreenMessage").removeClass("mb-4");
		}
	}
}

/**
 * Function: closeLoadingScreen
 * @param () none
 * @returns () nothing
 * Function that closes a modal loadingscreen
 */
function closeLoadingScreen() {
	setTimeout(function(){
		app.loadingScreen.modal("hide");
	}, 200);
}

/**
 * Function: convertFunctionToString
 * @param (function) function
 * @returns (string) string
 * Function that converts a JS function to a string - used for session export
 */
function convertFunctionToString(fn) {
	var string = JSON.stringify(fn, function(key, value) {
		if (typeof value === "function") {
			return "/Function(" + value.toString() + ")/";
		}
		return value;
	});
	return string;	
}

/**
 * Function: convertStringToFunction
 * @param {string} string
 * @returns {object} parsed object with functions restored
 * Converts specially-serialized functions of the form /Function(...)/ back into actual JS functions.
 */
function convertStringToFunction(string) {
    return JSON.parse(string, function(key, value) {
        if (typeof value === "string" && value.startsWith("/Function(") && value.endsWith(")/")) {
            const fnBody = value.slice(10, -2); // extract function body
            try {
                // Wrap in parentheses to allow function expressions
                // Only use Function constructor if you trust the source
                const fn = new Function("return " + fnBody)();
                if (typeof fn === "function") return fn;
                console.warn("convertStringToFunction: parsed value is not a function:", fnBody);
                return null;
            } catch (err) {
                console.error("convertStringToFunction: failed to parse function:", fnBody, err);
                return null;
            }
        }
        return value;
    });
}

/**
 * Function: isConvertedFunction
 * @param (variant) value
 * @returns (boolean) function
 * Function that determines if the passed value is a function converted 
 * to a string by the "convertStringToFunction" function.
 */
function isConvertedFunction(value) {			
	if (typeof value === "string") {
		if (value.startsWith("\"/Function(") && value.endsWith(")/\"")) {
			return true;
		}
	}
	return false;
}

/**
 * Function: formatCoordinateAsString
 * @param (array) coordinate
 * @param (integer) epsg
 * @returns (string) formatted coordinate
 * Function that converts a coordinate to a human readable string format based on EPSG
 */
function formatCoordinateAsString(coordinate, epsg) {
	switch(parseInt(epsg)) {
		case 4326:
			return coordinate[0].toString().slice(0,11) + ", " + coordinate[1].toString().slice(0,9);
		default:
			return "Unknown EPSG";
	}	
}

/**
 * Function: convertStringToCoordinate
 * @param (string) str
 * @param (integer) requestedEpsg
 * @returns (object) location
 * Function that converts a string (based on best guess) to a coordinate in the requested output EPSG
 */
function convertStringToCoordinate(str, requestedEpsg) {
	// Define the location object
	var location = new Object();
	
	// Try ESPG 4326 longitude/latitude seperated by a ', ' or a ','
	if (str.split(", ").length == 2 || str.split(",").length == 2) {
		var first, second;
		if (str.split(", ").length == 2) {
			first = str.split(", ")[0];
			second = str.split(", ")[1];
		}
		if (str.split(",").length == 2) {
			first = str.split(",")[0];
			second = str.split(",")[1];
		}
		if (isLongitude(first) && isLatitude(second)) {
			location.coordinate = [parseFloat(first), parseFloat(second)];
			location.epsg = 4326;
			location.category = "Longitude/Latitude Coordinate";
		} else if (isLongitude(second) && isLatitude(first)) {
			location.coordinate = [parseFloat(second), parseFloat(first)];
			location.epsg = 4326;
			location.category = "Latitude/Longitude Coordinate";
		}
	}

	// Return empty object if string could not be converted into a coordinate
	if (!location.hasOwnProperty("category")) return location;
	
	// Do location transformation if required
	if (parseInt(requestedEpsg) != location.epsg) {
		location.coordinate = ol.proj.transform(location.coordinate, "EPSG:"+location.epsg, "EPSG:"+requestedEpsg);
		location.epsg = parseInt(requestedEpsg);
	}
	
	// Return the location object
	return location;
}

/**
 * Function: convertDuration
 * @param (integer) milliseconds
 * @returns (string) human readable duration
 * Function that converts a duration to a human readable format
 */
function convertDuration(millisec) {
	var seconds = (millisec / 1000).toFixed(1);
	var minutes = (millisec / (1000 * 60)).toFixed(1);
	var hours = (millisec / (1000 * 60 * 60)).toFixed(1);
	var days = (millisec / (1000 * 60 * 60 * 24)).toFixed(1);
	if (seconds < 60) {
		return seconds + " seconds";
	} else if (minutes < 60) {
		return minutes + " minutes";
	} else if (hours < 24) {
		return hours + " hours";
	} else {
		return days + " days"
	}
}

/**
 * Function: formatTimestamp
 * @param (object) date (timestamp)
 * @returns () formated timestamp string
 * Function that formats a timestamp to a OMBC standard human readable timestamp (YYYY-MM-DD HH:MM:SS)
 */
function formatTimestamp(timestamp) {
	var year = timestamp.getFullYear();
	var month = ((timestamp.getMonth() + 1) < 10) ? "0" + (timestamp.getMonth() + 1) : (timestamp.getMonth() + 1);
	var dom = ((timestamp.getDate()) < 10) ? "0" + (timestamp.getDate()) : (timestamp.getDate());
	var hour = ((timestamp.getHours()) < 10) ? "0" + (timestamp.getHours()) : (timestamp.getHours());
	var minute = ((timestamp.getMinutes()) < 10) ? "0" + (timestamp.getMinutes()) : (timestamp.getMinutes());
	var second = ((timestamp.getSeconds()) < 10) ? "0" + (timestamp.getSeconds()) : (timestamp.getSeconds());
	return year + "-" + month + "-" + dom + " " + hour + ":" + minute + ":" + second;
}

/**
 * Function: formatDate
 * @param (object) date (timestamp)
 * @returns () formated date string
 * Function that formats a timestamp to a OMBC standard human readable date (YYYY-MM-DD)
 */
function formatDate(timestamp) {
	var year = timestamp.getFullYear();
	var month = ((timestamp.getMonth() + 1) < 10) ? "0" + (timestamp.getMonth() + 1) : (timestamp.getMonth() + 1);
	var dom = ((timestamp.getDate()) < 10) ? "0" + (timestamp.getDate()) : (timestamp.getDate());
	return year + "-" + month + "-" + dom;
}

/**
 * Function: formatPhoneNumber
 * @param (string) phone number
 * @returns () formated phone number
 * Function that formats a number into a human readable phone number
 */
function formatPhoneNumber(string) {
	// Filter only numbers from the input
	let cleaned = ('' + string).replace(/\D/g, '');

	// Check if the input is of correct
	let match = cleaned.match(/^(1|)?(\d{3})(\d{3})(\d{4})$/);

	if (match) {
	// Remove the matched extension code
	// Change this to format for any country code.
	let intlCode = (match[1] ? '+1 ' : '')
		return [intlCode, '(', match[2], ') ', match[3], '-', match[4]].join('')
	}
	
	return null;
}

/**
 * Function: loadPlugins
 * @param (function) call back function
 * @returns () nothing
 * Function that loads and initializes enabled plugins in order
 */
function loadPlugins(callback) {
	// Set up the analytics queue/session (config used, plugin clicks, plugin function calls)
	initAnalytics();

	// Define the list of plugins to load
	var pluginsToLoad = [];
	$.each(app.config.plugins, function(index, plugin) {
		if (plugin.enabled) pluginsToLoad.push(plugin.name);
	});
	
	// Define the function that registers the plugins (in order)
	var registerPlugins = function() {
		$.each(pluginsToLoad, function(index, name) {
			var PluginClass = (new Function("return " + name))();
			app.plugins[name] = new PluginClass();
		});
		callback(); // should be the init() function
	}
	
	// Load the plugin scripts
	var loadedPluginCount = 0;
	$.each(pluginsToLoad, function(index, name) {
		var file = "application/plugins/"+name+"/plugin.js";
		$.ajax({
			url: file + "?v=" + app.revision,
			cache: true,
			dataType: "script"
		})
		.done(function(response) {
			loadedPluginCount++;
			
			// When all of the plugins are loaded, register them in order
			if (loadedPluginCount >= pluginsToLoad.length) {
				registerPlugins();
			}
		})
		.fail(function(jqxhr, settings, exception) {
			logger("ERROR", name + ": Plugin failed to load");
		});
	});
}

/**
 * Function: getPluginConfig
 * @param (string) plugin name
 * @returns () plugin config
 * Function that retrieves the plugin config
 */
function getPluginConfig(name) {
	var pcfg;
	$.each(app.config.plugins, function(index, plugin) {
		
		if (plugin.name == name) {
			pcfg = plugin;
		}
	});
	return pcfg;
}

/**
 * Function: getUrlParameterByName
 * @param (string) name
 * @returns (string) value
 * Function that returns the value of a passed query parameter name
 */
function getUrlParameterByName(name) {
    var url = window.location.href;
    name = name.replace(/[\[\]]/g, "\\$&");
    var regex = new RegExp("[?&]" + name + "(=([^&#]*)|&|#|$)");
    var results = regex.exec(url);
    if (!results) return null;
    if (!results[2]) return null;
    return decodeURIComponent(results[2].replace(/\+/g, " "));
}

/**
 * Function: updateUrlParameter
 * @param (string) url
 * @param (string) key
 * @param (string) value
 * @returns (string) modified url
 * Function that returns an updated url based on the query key/value passed
 */
function updateUrlParameter(url, key, value) {
	if (!url) return "";
	var re = new RegExp("([?&])" + key + "=.*?(&|#|$)", "i");
	if (value === undefined) {
		if (url.match(re)) {
			return url.replace(re, '$1$2').replace(/[?&]$/, '').replaceAll(/([?&])&+/g, '$1').replace(/[?&]#/, '#');
		} else {
			return url;
		}
	} else {
		if (url.match(re)) {
			return url.replace(re, '$1' + key + "=" + value + '$2');
		} else {
			var hash =  '';
			if( url.indexOf('#') !== -1 ){
				hash = url.replace(/.*#/, '#');
				url = url.replace(/#.*/, '');
			}
			var separator = url.indexOf('?') !== -1 ? "&" : "?";    
			return url + separator + key + "=" + value + hash;
		}
	}
}

/**
 * Function: isFunction
 * @params (function) f
 * @returns (boolean) 
 * Function that returns the boolean state of whether a passed variable is a function
 */
function isFunction(f) {
	if (typeof f === "function") { return true; } else { return false; }
}

/**
 * Function: isInt
 * @params (string) value
 * @returns (boolean) 
 * Function that returns the boolean state of whether a passed variable is an integer
 */
function isInt(value) {
	return !isNaN(value) && (function(x) { return (x | 0) === x; })(parseFloat(value))
}

/**
 * Function: isNumeric
 * @params (string) value
 * @returns (boolean) 
 * Function that returns the boolean state of whether a passed variable is numeric
 */
function isNumeric(value) {
	return !isNaN(parseFloat(value)) && isFinite(value);
}

/**
 * Function: isLatitude
 * @params (string) value
 * @returns (boolean) 
 * Function that returns the boolean state of whether a passed variable is a valid latitude
 */
function isLatitude(value) {
	if(isNumeric(value)) if(parseFloat(value) >= -90 && parseFloat(value) <= 90) return true;
	return false;
}

/**
 * Function: isLongitude
 * @params (string) value
 * @returns (boolean) 
 * Function that returns the boolean state of whether a passed variable is a valid longitude
 */
function isLongitude(value) {
	if(isNumeric(value)) if(parseFloat(value) >= -180 && parseFloat(value) <= 180) return true;
	return false;
}

/**
 * Function: lsIsAvailable
 * @params () none
 * @returns (boolean) whether local storage is available
 * Function to test if local storage is available
 */
function lsIsAvailable() {
    try {
        localStorage.setItem("ls-test", "...");
        localStorage.removeItem("ls-test");
        return true;
    } catch(e) {
        return false;
    }
}

/**
 * Function: lsSizeReport
 * @params () none
 * @returns (object) report object
 * Function to return a size report of local storage items
 */
function lsSizeReport() {
	var report = {};
	report.size = 0;
	report.units = "KB";
	report.items = [];
	var lsItemSize;
	var lsKey;
	for (lsKey in localStorage) {
		if (!localStorage.hasOwnProperty(lsKey)) continue;
		lsItemSize = ((localStorage[lsKey].length + lsKey.length) * 2);
		report.size += lsItemSize / 1024;
		report.items.push({key: lsKey, size: lsItemSize / 1024});
	};
	return report;
}

/**
 * Function: lsStoreItem
 * @params (string) key
 * @params (string) value
 * @returns (boolean) success
 * Function that uses local storage to store an item
 */
function lsStoreItem(key, value) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
		return true;
	} catch(e) {
		return false;
	}
}

/**
 * Function: lsRemoveItem
 * @params (string) key
 * @returns (boolean) success
 * Function that removes an item from local storage
 */
function lsRemoveItem(key) {
	try {
		localStorage.removeItem(key);
		return true;
	} catch(e) {
		return false;
	}
}

/**
 * Function: lsRetrieveItem
 * @params (string) key
 * @returns (string or null) item (based on key) or null if failed
 * Function that retrieves an item from local storage
 */
function lsRetrieveItem(key) {
	try {
		return JSON.parse(localStorage.getItem(key));
	} catch(e) {
		return null;
	}
}

/**
 * Function: lsRetrieveArray
 * @params (string) key
 * @returns (array) array based on key or empty array if not found
 * Function that retrieves an array from local storage
 */
function lsRetrieveArray(key) {
	if (lsRetrieveItem(key) != null) {
		return lsRetrieveItem(key);
	} else {
		return [];
	}
}

/**
 * Function: lsRetrieveObject
 * @params (string) key
 * @returns (object) object based on key or empty object if not found
 * Function that retrieves an object from local storage
 */
function lsRetrieveObject(key) {
	if (lsRetrieveItem(key) != null) {
		return lsRetrieveItem(key);
	} else {
		return {};
	}
}

/**
 * Function: lsClearLocalStorage
 * @params () none
 * @returns () nothing
 * Function to clear all local storage
 */
function lsClearLocalStorage() {
	localStorage.clear();
}

/**
 * Function: isMobile
 * @param (string) name
 * @returns (boolean) value
 * Function that determines whether the client is a mobile device
 */
function isMobile() {
	if($(window).width() > 768) {
		return false;
	} else {
		return true;
	}
}

/**
 * Function: isSafari
 * @param (string) name
 * @returns (boolean) value
 * Function that determines whether the client is the Safari browser
 */
function isSafari() {
	var safariTest = navigator.vendor && navigator.vendor.indexOf('Apple') > -1 &&
			   navigator.userAgent &&
			   navigator.userAgent.indexOf('CriOS') == -1 &&
			   navigator.userAgent.indexOf('FxiOS') == -1;
	return safariTest;
}

/**
 * Function: loadTemplate
 * @param (string) filename
 * @param (object) callback
 * @returns () nothing
 * Function that loads and returns an HTML template through a specified callback function
 */
function loadTemplate(filename, callback) {
	$.ajax({
		url: filename + "?v=" + app.revision,
		cache: true,
		dataType: "html"
	})
	.done(function(response) {
		callback(true, response);
	})
	.fail(function(jqxhr, settings, exception) {
		callback(false, null);
	}); 
}

/**
 * Function: addSideBarTab
 * @param (string) name
 * @param (string) filename
 * @param (object) callback
 * @returns () nothing
 * Function that adds a tab to the sidebar
 */
function addSideBarTab(name, filename, callback) {
	// Normalize the name so it can be used for element IDs, etc.
	var nName = name.replace(/[ `~!@#$%^&*()_|+\-=?;:'",.<>\{\}\[\]\\\/]/gi, "");
	var isHiddenTab = false;
	
	// Hide plugin tabs when the plugin is marked hidden in config
	if (app.config && app.config.plugins) {
		$.each(app.config.plugins, function(index, plugin) {
			if (!plugin || plugin.hidden !== true) return;
			if (plugin.tabName === name || plugin.menuOptionText === name || plugin.name === name) {
				isHiddenTab = true;
				return false;
			}
		});
	}
	
	// Add nav tab
	var tabButton = $(`
		<li class="nav-item" role="presentation">
			<button id="${nName}-tab-nav" class="nav-link" data-bs-toggle="tab" data-bs-target="#${nName}-tab-content" type="button" role="tab">${name}</button>
		</li>
	`);
	var tabContent = $(`
		<div id="${nName}-tab-content" class="tab-pane fade" role="tabpanel"></div>
	`);
	$("#sidebar-tab-navs").append(tabButton);
	$("#sidebar-tab-content").append(tabContent);

	if (isHiddenTab) {
		tabButton.hide();
		tabContent.hide();
	}
	
	// Set active if its the first tab
	if ($("#sidebar-tab-navs > li").length == 1) {
		if (!isHiddenTab) {
			$("#"+nName+"-tab-nav").tab("show");
		}
	} else if ($("#sidebar-tab-navs .nav-link.active").length == 0) {
		var firstVisibleTabNav = $("#sidebar-tab-navs > li:visible .nav-link").first();
		if (firstVisibleTabNav.length > 0) {
			firstVisibleTabNav.tab("show");
		}
	}
	
	// Load content into the tab
	$.ajax({
		url: filename + "?v=" + app.revision,
		cache: true,
		dataType: "html",
		success: function(data) {
			$("#"+nName+"-tab-content").html(data);
			callback(true, $("#"+nName+"-tab-nav"), $("#"+nName+"-tab-content"));
		}
	});
}

/**
 * Function: doLayout
 * @param () none
 * @returns () nothing
 * Function that adjusts the application appearance
 */
function doLayout() {
	// Set title and header (clear any landing page branding first)
	$("body").removeClass("ombc-landing-mode");
	$("#appTitle").removeClass("ombc-brand-title");
	document.title = app.config.title.desktop; // tab or window title
	if (isMobile()) {
		$("#appTitle").text(app.config.title.mobile);
	} else {
		$("#appTitle").text(app.config.title.desktop);
	}

	if (app.config.runtimeTheme) {
		if (app.config.runtimeTheme.headerBackgroundColour) {
			$(".ombc-header").css("background-color", app.config.runtimeTheme.headerBackgroundColour);
		}
		if (app.config.runtimeTheme.headerFontColour) {
			$("#appTitle").css("color", app.config.runtimeTheme.headerFontColour);
			$(".ombc-header .navbar-brand").css("color", app.config.runtimeTheme.headerFontColour);
		}
		if (app.config.runtimeTheme.appImageUrl) {
			$("#appImage")
				.attr("src", app.config.runtimeTheme.appImageUrl)
				.attr("onerror", "this.onerror=null;this.src='application/img/header-logo.png?v=" + app.revision + "';");
		}
	}
	
	// Define popup min/max widths and height
	app.popupMaxHeight = $("#map").height() - 75;
	app.popupMinWidth = 325;
	app.popupMaxWidth = $("#map").width() - 25;
	if (isMobile()) {
		if (app.popupMinWidth > app.popupMaxWidth) app.popupMinWidth = app.popupMaxWidth;
	} else {
		if (app.popupMaxWidth < app.popupMinWidth) app.popupMinWidth = app.popupMaxWidth;
	}
	
	// Adjust popup's max height
	$("#popup").css("max-height", app.popupMaxHeight+"px");
	
	// Adjust popup's min & max width
	$("#popup").css("min-width", app.popupMinWidth+"px");
	$("#popup").css("max-width", app.popupMaxWidth+"px");
	
	// Adjust popup's content min width (so user cannot shrink it anymore)
	$(".ol-popup-content").css("min-width", app.popupMinWidth+"px");
	
	// Adjust sidebar based on visibility
	if ($("#sidebar").is(":visible")) {
		// If mobile
		if (isMobile()) {
			$("#sidebar").outerWidth($(window).width());
			$("#content").css("left", $(window).width());
		
		// If desktop
		} else {
			$("#sidebar").outerWidth(app.config.sidebar.width);
			$("#content").css("left", $("#sidebar").outerWidth());
		}
		
		// Refresh and reposition scrolling tabs (if required)
		$(".sidebar-tabs").scrollingTabs("refresh", {forceActiveTab: true});
		
		// Adjust tab content size
		var tabContainerHeight = $(".sidebar-tab-container").height();
		var tabNavsHeight = $("#sidebar-tab-navs").outerHeight();
		$("#sidebar-tab-content").outerHeight(tabContainerHeight - tabNavsHeight - 6);
	} else {
		// Show the content full width
		$("#content").css("left", $("#sidebar-expander").outerWidth());
	}
	
	// Update the map viewport
	app.map.updateSize();
	
	// Adjust location of UberSearch
	if (isMobile()) {
		$("#frmUberSearch").detach().prependTo("#mainMenuOptions");
		if ($("#mainMenuOptions").children().length > 1) {
			$("#frmUberSearch").addClass("mb-2");
		}
	} else {
		$("#frmUberSearch").detach().prependTo("#headerToolbox");
		$("#frmUberSearch").removeClass("mb-2");
	}
	
	// Hide/show menu button despending on whether menu has content
	if ($("#mainMenuOptions").children().length > 0) {
		$("#mainMenu").show();
	} else {
		$("#mainMenu").hide();
	}
	
	// Accomodate for a header height change
	var headerHeight = $(".ombc-header").outerHeight(true);
	$("#ombc-content").css("padding-top", headerHeight);
	$("#sidebar").css("top", headerHeight);
	$(".sidebar-expander").css("top", headerHeight);
	$(".content").css("top", headerHeight);
	
	// If a popup is open, reposition it after a tick
	if (app.popupOverlay.getPosition()) {
		setTimeout(function() {
			repositionPopup();
		}, 100);
	}
}

/**
 * Function: showSidebar
 * @param () none
 * @returns () nothing
 * Function that shows the sidebar
 */
function showSidebar() {
	$("#sidebar-expander").hide();
	$("#sidebar").show();
	doLayout();
	rewriteUrl();
	rememberState();
}

/**
 * Function: hideSidebar
 * @param () none
 * @returns () nothing
 * Function that hides the sidebar
 */
function hideSidebar() {
	$("#sidebar").hide();
	$("#sidebar-expander").show();
	doLayout();
	rewriteUrl();
	rememberState();
}

/**
 * Function: showBottomBar
 * @param () none
 * @returns () nothing
 * Function that shows the bottm bar
 */
function showBottomBar() {
	$("#bottom-bar-expander").hide();
	$("#bottom-bar").show();
	
	// Change CSS of map to accommodate for bottom bar
    $("#map").css("height", "60%");
	$("#bottom-bar").css("height", "40%");

	doLayout();
	rewriteUrl();
	rememberState();
}

function hideBottomBar() {
	$("#bottom-bar-expander").show();
	$("#bottom-bar").hide();
	
	// Change CSS of map to accommodate for bottom bar
    $("#map").css("height", "98%");
	$("#bottom-bar").css("height", "40%");

	doLayout();
	rewriteUrl();
	rememberState();
}

/**
 * Function: activateSidebarTab
 * @param (object) tab
 * @returns () nothing
 * Function that activates the passed sidebar tab
 */
function activateSidebarTab(tab) {
	var tabId = tab.attr("id");
	$("#"+tabId).click();
}

/**
 * Function: zoomToFeature
 * @param (object) feature
 * @param (string) featureProjectionCode optional projection code for feature geometry (eg. EPSG:4326)
 * @returns () nothing
 * Function that zooms the map view to a slightly padded extent of the passed feature
 */
function zoomToFeature(feature, featureProjectionCode) {
	if (!feature || !feature.getGeometry || !feature.getGeometry()) return;

	const geometry = feature.getGeometry();
	const mapProjectionCode = app.map.getView().getProjection().getCode();
	let extent = null;

	if (featureProjectionCode && featureProjectionCode !== mapProjectionCode) {
		try {
			const projectedGeometry = geometry.clone();
			projectedGeometry.transform(featureProjectionCode, mapProjectionCode);
			extent = projectedGeometry.getExtent();
		} catch (e) {
			extent = geometry.getExtent();
		}
	} else {
		extent = geometry.getExtent();
	}

	if (!extent || !isFinite(extent[0])) {
		const legacyExtent = feature.getProperties()?.properties?.geometry?.extent_;
		if (Array.isArray(legacyExtent) && legacyExtent.length >= 4 && legacyExtent.every(Number.isFinite)) {
			extent = legacyExtent;
		}
	}

	if (!extent || !isFinite(extent[0])) return;

	app.map.getView().fit(extent, {padding: [20,20,20,20]});
	// If map is configured with very high max zoom back out to show more context 
	if (app.map.getView().getZoom()	> 17) app.map.getView().setZoom(17);
}

/**
 * Function: focusFromUrl
 * @param {string} parameter The focus URL parameter in the format "<layer title>|<field name>|<field value>"
 * @returns () nothing
 * Function that focuses the map on records specified by the focus URL parameter.
 */
function focusFromUrl(parameter) {
	var parts = parameter.split("|");
	if (parts.length < 3 || !parts[0] || !parts[1] || !parts.slice(2).join("|")) {
		logger("ERROR", "Focus: Expected focus=<layer title>|<field name>|<field value>.");
		return;
	}
	var title = parts[0];
	var layers = app.map.getLayers().getArray().filter(function(layer) {
		return layer.get("type") == "overlay" && layer.get("title") === title;
	});
	if (layers.length !== 1) {
		logger("ERROR", "Focus: " + (layers.length ? "More than one overlay has the requested title." : "The requested overlay was not found."));
		return;
	}
	focusLayer(layers[0], parts[1], parts.slice(2).join("|"));
}

/**
 * Function: displayFocusFeatures
 * @param {Array} features The features to display
 * @param {string} title The title of the layer
 * @returns () nothing
 * Function that highlights the specified features on the map and fits the view to their extent.
 */
function displayFocusFeatures(features, title) {
	// If no features are provided, log an error and return
	if (!features.length) {
		logger("ERROR", "Focus: No matching records were found in " + title + ".");
		return;
	}

	// Compute the combined extent of all drawable features
	var extent = ol.extent.createEmpty();
	var drawable = features.filter(function(feature) {
		var geometry = feature.getGeometry();
		if (!geometry || !app.highlightStyles[geometry.getType()] ||
			!geometry.getExtent().every(Number.isFinite) || ol.extent.isEmpty(geometry.getExtent())) return false;
		ol.extent.extend(extent, geometry.getExtent());
		return true;
	});

	// If no drawable features are found, log an error and return
	if (drawable.length !== features.length) {
		logger("ERROR", "Focus: Some matching records have no geometry that can be highlighted.");
		return;
	}

	// Highlight each drawable feature and zoom to the combined extent
	drawable.forEach(function(feature, index) {
		highlightFeature(feature.clone(), index > 0);
	});

	// Zoom to the combined extent of all drawable features
	zoomToFeature(new ol.Feature(ol.geom.Polygon.fromExtent(extent)));
}

/**
 * Function: queryFocusWfs
 * @param {ol.layer.Layer} layer The layer to query
 * @param {string} field The field name to query
 * @param {string} value The value to match
 * @param {string} url The WFS service URL
 * @param {string} typeName The WFS feature type name
 * @param {string} existingFilter An existing filter to combine with
 * @returns () nothing
 * Function that queries a WFS service for features matching the specified field and value.
 */
function queryFocusWfs(layer, field, value, url, typeName, existingFilter) {
	var title = layer.get("title");
	var projection = app.map.getView().getProjection();
	if (!url || !typeName || typeName.indexOf(",") !== -1) {
		logger("ERROR", "Focus: The layer does not identify a single queryable WFS feature type.");
		return;
	}
	var options = {
		url: url,
		type: "GET",
		dataType: "json",
		timeout: 30000,
		xhrFields: {withCredentials: !!layer.get("withCredentials")}
	};
	$.ajax($.extend({}, options, {
		data: {service: "WFS", version: "2.0.0", request: "DescribeFeatureType", typeNames: typeName, outputFormat: "application/json"}
	})).done(function(schema) {
		var attributes = schema && schema.featureTypes && schema.featureTypes[0] && schema.featureTypes[0].properties;
		var attribute = attributes && attributes.find(function(item) { return item.name === field; });
		if (!attribute) {
			logger("ERROR", "Focus: The field was not found in the WFS feature type.");
			return;
		}
		var type = (attribute.localType || attribute.type || "").toLowerCase().split(":").pop();
		var literal;
		if (/^(number|integer|int|long|short|byte|double|float|decimal|nonnegativeinteger|positiveinteger|unsignedint|unsignedlong|unsignedshort|unsignedbyte)$/.test(type)) {
			if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
				logger("ERROR", "Focus: The field requires a numeric value.");
				return;
			}
			literal = value;
		} else if (type === "boolean") {
			if (!/^(true|false)$/i.test(value)) {
				logger("ERROR", "Focus: The field requires true or false.");
				return;
			}
			literal = value.toUpperCase();
		} else {
			literal = "'" + value.replace(/'/g, "''") + "'";
		}
		var filter = '"' + field.replace(/"/g, '""') + '" = ' + literal;
		if (existingFilter) filter = "(" + existingFilter + ") AND (" + filter + ")";
		$.ajax($.extend({}, options, {
			data: {
				service: "WFS", version: "2.0.0", request: "GetFeature",
				typeNames: typeName, outputFormat: "application/json",
				srsName: projection.getCode(), cql_filter: filter
			}
		})).done(function(data) {
			if (!data || !Array.isArray(data.features)) {
				logger("ERROR", "Focus: The WFS returned an invalid feature response.");
				return;
			}
			var matched = Number(data.numberMatched);
			if (data.numberMatched != null && isFinite(matched) && data.features.length < matched) {
				logger("ERROR", "Focus: The WFS returned an incomplete set of matching records.");
				return;
			}
			if (data.numberMatched == null || !isFinite(matched)) {
				logger("WARNING", "Focus: The WFS did not report a match count; result completeness cannot be verified.");
			}
			var features;
			try {
				features = new ol.format.GeoJSON().readFeatures({
					type: "FeatureCollection", features: data.features
				}, {
					dataProjection: projection, featureProjection: projection
				});
			} catch (error) {
				logger("ERROR", "Focus: Could not read the geometries returned by the WFS: " + error.message);
				return;
			}
			displayFocusFeatures(features, title);
		}).fail(function() {
			logger("ERROR", "Focus: The WFS feature query failed for " + title + ".");
		});
	}).fail(function() {
		logger("ERROR", "Focus: Could not retrieve the WFS field definitions for " + title + ".");
	});
}

/**
 * Function: focusLayer
 * @param {ol.layer.Layer} layer The layer to focus
 * @param {string} field The field name to query
 * @param {string} value The value to match
 * @returns () nothing
 * Function that focuses on features in the specified layer matching the given field and value.
 */
function focusLayer(layer, field, value) {
	var title = layer.get("title");
	var source = layer.getSource();
	var projection = app.map.getView().getProjection();

	// If the source is an ImageWMS or TileWMS, query the WFS for focus
	if (source instanceof ol.source.ImageWMS || source instanceof ol.source.TileWMS) {
		var params = source.getParams();
		var typeName;
		var filter;
		Object.keys(params).forEach(function(key) {
			if (key.toUpperCase() === "LAYERS") typeName = params[key];
			if (key.toUpperCase() === "CQL_FILTER") filter = params[key];
		});
		var wmsUrl = source instanceof ol.source.TileWMS ? (source.getUrls() || [])[0] : source.getUrl();
		queryFocusWfs(layer, field, value, wmsUrl, typeName, filter);
		return;
	}

	// If the source is a Cluster, get the underlying vector source
	if (source instanceof ol.source.Cluster) source = source.getSource();
	
	// If the source is not a vector source at this point, it cannot be queried for focus
	if (!(source instanceof ol.source.Vector)) {
		logger("ERROR", "Focus: This layer source does not support focus queries.");
		return;
	}

	// Get the URL of the vector source, which may be a function or a string
	var sourceUrl = source.getUrl();
	var urlIsFunction = typeof sourceUrl === "function";
	
	// If the source URL is a function, resolve it using the current map extent and resolution
	if (urlIsFunction) {
		try {
			sourceUrl = sourceUrl(projection.getExtent(), app.map.getView().getResolution(), projection);
		} catch (error) {
			logger("ERROR", "Focus: Could not resolve the vector source URL: " + error.message);
			return;
		}
	}

	// If the source URL is a string, attempt to parse it and check for WFS parameters
	if (typeof sourceUrl === "string") {
		var parsedUrl;
		try {
			parsedUrl = new URL(sourceUrl, window.location.href);
		} catch (error) {
			logger("ERROR", "Focus: The vector source URL is invalid.");
			return;
		}
		var wfsType;
		var wfsFilter;
		var isWfs = false;
		Array.from(parsedUrl.searchParams.keys()).forEach(function(key) {
			var name = key.toLowerCase();
			var parameterValue = parsedUrl.searchParams.get(key);
			if (name === "service" && parameterValue.toUpperCase() === "WFS") isWfs = true;
			if (name === "typename" || name === "typenames") wfsType = parameterValue;
			if (name === "cql_filter") wfsFilter = parameterValue;
		});
		if (isWfs) {
			Array.from(parsedUrl.searchParams.keys()).forEach(function(key) {
				if (/^(service|version|request|typename|typenames|outputformat|srsname|maxfeatures|count|startindex|cql_filter|propertyname|bbox)$/i.test(key)) {
					parsedUrl.searchParams.delete(key);
				}
			});
			queryFocusWfs(layer, field, value, parsedUrl.toString(), wfsType, wfsFilter);
			return;
		}
	}

	// If the source URL is not a function and not a WFS, it is treated as a standard vector source URL
	if (urlIsFunction) {
		logger("ERROR", "Focus: Extent-dependent vector sources without a WFS endpoint cannot be queried reliably for focus.");
		return;
	}

	// Focus on the vector source using the resolved URL and specified field and value
	focusVectorSource(source, sourceUrl, field, value, title, projection);
}

/**
 * Function: focusVectorSource
 * @param {ol.source.Vector} source The vector source to focus
 * @param {string} sourceUrl The URL of the vector source
 * @param {string} field The field name to query
 * @param {string} value The value to match
 * @param {string} title The title of the layer
 * @param {ol.proj.Projection} projection The map projection
 * @returns () nothing
 * Function that focuses on features in the specified vector source matching the given field and value.
 */
function focusVectorSource(source, sourceUrl, field, value, title, projection) {
	function matchVector() {
		displayFocusFeatures(source.getFeatures().filter(function(feature) {
			var fieldValue = feature.get(field);
			return fieldValue !== null && fieldValue !== undefined && String(fieldValue) === value;
		}), title);
	}

	var started = false;
	var finished = false;
	var timer;

	// Cleanup function to remove event listeners and clear the timeout
	function cleanup() {
		clearTimeout(timer);
		source.un("featuresloadstart", onStart);
		source.un("featuresloadend", onEnd);
		source.un("featuresloaderror", onError);
	}

	// Event handler for when feature loading starts
	function onStart() { started = true; }
	
	// Event handler for when feature loading ends successfully
	function onEnd() {
		if (finished) return;
		finished = true;
		cleanup();
		matchVector();
	}

	// Event handler for when feature loading encounters an error
	function onError() {
		if (finished) return;
		finished = true;
		cleanup();
		logger("ERROR", "Focus: Could not load vector features for " + title + ".");
	}

	// Attach event listeners to the vector source and set a timeout for loading features
	source.on("featuresloadstart", onStart);
	source.on("featuresloadend", onEnd);
	source.on("featuresloaderror", onError);
	timer = setTimeout(function() {
		if (finished) return;
		finished = true;
		cleanup();
		logger("ERROR", "Focus: Timed out loading vector features for " + title + ".");
	}, 30000);
	
	// Initiate loading of features from the vector source
	source.loadFeatures(projection.getExtent(), app.map.getView().getResolution(), projection);
	
	
	// If the source has not started loading, is not currently loading, and has not finished, match the vector immediately
	if (!started && !source.loading && !finished) {
		finished = true;
		cleanup();
		matchVector();
	} else if (started && !source.loading && !finished) {
		finished = true;
		cleanup();
		if (!sourceUrl && source.getFeatures().length) {
			matchVector();
		} else {
			logger("ERROR", "Focus: The vector source does not report when its features finish loading.");
		}
	}
}

/**
 * Function: centreOnFeature
 * @param (object) feature (assumes feture is in the same SRID as map)
 * @returns () nothing
 * Function that centers the map view on the passed feature
 */
function centreOnFeature(feature) {
	var extent = feature.getGeometry().getExtent();
	var centre = ol.extent.getCenter(extent);
	app.map.getView().setCenter(centre);
}

/**
 * Function: showPopup
 * @param (array) coordinate
 * @param (string) html content
 * @returns () nothing
 * Function that shows a feature popup on the map when passed location and content
 */
function showPopup(coordinate, content) {
	// Update the popup content
	if (isMobile()) hideSidebar();
	$("#popup-content").html(content);
	
	// Wait a tick before repositioning/sizing the popup
	setTimeout(function(){
		$("#popup").show();
		app.popupOverlay.setPosition(coordinate);
		doLayout();
	}, 50);
}

/**
 * Function: repositionPopup
 * @param () none
 * @returns () nothing
 * Function that repositions popup based on it's size
 */
function repositionPopup() {
	app.popupOverlay.panIntoView({
		animation: {
			duration: 750
		}
	});
}

/**
 * Function: closePopup
 * @param () none
 * @returns () nothing
 * Function that closes the map popup when called
 */
function closePopup() {
	app.popupCoordinate = null;
	if ($('#popup').is(':visible')){
		$("#popup").hide();
		app.popupOverlay.setPosition(undefined);
		$("#popup-closer").blur();
		clearHighlightedFeatures();
		return false;
	}
}

/**
 * Function: highlightFeature
 * @param (object) feature (assumes feture is in the same SRID as map)
 * @param (boolean) If true do not clear the acetate layer before adding
 * @returns () nothing
 * Function that highlights the passed feature
 */
function highlightFeature(feature, noClear) {
	if (!noClear) app.highlightLayer.getSource().clear();
	app.highlightLayer.getSource().addFeature(feature);
}

/**
 * Function: clearHighlightedFeatures
 * @param () none
 * @returns () nothing
 * Function that clears highlighted features or removes a specific highlighted feature
 */
function clearHighlightedFeatures(feature) {
	if (!feature) app.highlightLayer.getSource().clear();
	//remove the highlighted feature 
	app.highlightLayer.getSource().removeFeature(feature);

}

/**
 * Function: getHighlightStyle
 * @param (object) feature (assumes feture is in the same SRID as map)
 * @returns (object) style
 * Function that returns a style based on the passed feature's type.
 */
function getHighlightStyle(feature) {
	return app.highlightStyles[feature.getGeometry().getType()];
};



/**
 * Function: closeLinearRing
 * @param (object) ol coords
 * @returns (object) turn closed coords
 * Function: function that closes Linear Rings that are found open in Turf polygons and multiploygons
 */
function closeLinearRing(coords) {
		const first = coords[0];
		const last = coords[coords.length - 1];
		if (first[0] !== last[0] || first[1] !== last[1]) {
			coords.push([...first]);
		}
		return coords;
	}

/**
 * Function: convertOpenLayersFeatureToTurfFeature
 * @param (object) openlayers feature
 * @param (string) openlayers feature projection EPSG
 * @returns (object) turn feature (geojson & always 4326)
 * Function that returns converts an openlayers feature into a turf feature (always in 4326).
 */
function convertOpenLayersFeatureToTurfFeature(srcFeature, srcFeatureEPSG) {
	// Transform the source feature to EPSG:4326
	var srcFeature4326 = transformFeature(srcFeature, srcFeatureEPSG, "EPSG:4326");
	var geometry = srcFeature4326.getGeometry();
	var coords = geometry.getCoordinates();
	var turfFeature;

	switch (geometry.getType()) {
		case "Point":
			turfFeature = turf.point(coords);
			break;

		case "LineString":
			turfFeature = turf.lineString(coords);
			break;

		case "MultiLineString":
			turfFeature = turf.multiLineString(coords);
			break;

		case "Polygon":
			// Ensure each ring is closed
			const closedRings = coords.map(closeLinearRing);
			turfFeature = turf.polygon(closedRings);
			break;

		case "MultiPolygon":
		// Ensure each polygon and its rings are closed
			const closedMultiPoly = coords.map(polygon =>
				polygon.map(closeLinearRing)
			);
			turfFeature = turf.multiPolygon(closedMultiPoly);
			break;

		default:
		return null;
	}

	// Transfer attributes
	if (srcFeature.getId()) {
		turfFeature.id = srcFeature.getId();
	}
	if (srcFeature.getProperties()) {
		turfFeature.properties = srcFeature.getProperties();
	}

	return turfFeature;
}

/**
 * Function: convertToOpenLayersFeature
 * @param (string) source type
 * @param (object) source
 * @returns (object) openlayers feature
 * Function that returns an openlayers feature given a feature in another format
 */
function convertToOpenLayersFeature(sourceType, source) {
	// Basic error checking
	if (!source.geometry) return null;
	if (!source.geometry.type) return null;
	
	// Do conversion
	switch (sourceType) {
		// GeoJSON
		case "GeoJSON":
			switch (source.geometry.type.toUpperCase()) {
				case "POINT":
					var olGeometry = new ol.geom.Point(source.geometry.coordinates);
					break;
				case "MULTIPOINT":
					var olGeometry = new ol.geom.MultiPoint(source.geometry.coordinates);
					break;
				case "LINESTRING":
					var olGeometry = new ol.geom.LineString(source.geometry.coordinates);
					break;
				case "MULTILINESTRING":
					var olGeometry = new ol.geom.MultiLineString(source.geometry.coordinates);
					break;
				case "POLYGON":
					var olGeometry = new ol.geom.Polygon(source.geometry.coordinates);
					break;
				case "MULTIPOLYGON":
					var olGeometry = new ol.geom.MultiPolygon(source.geometry.coordinates);
					break;
				case "GEOMETRYCOLLECTION": // This could probably be handled more elegantly, but, KML sourced layers are of type GeometryCollection
					var foo = source.properties["geometry"].getExtent();
					var olGeometry = new ol.geom.Polygon(foo[0]+","+foo[1]+","+foo[0]+","+foo[3]+","+foo[2]+","+foo[3]+","+foo[2]+","+foo[1]+","+foo[0]+","+foo[1]);
					break;
				default:
					return null;
			}
			var olFeature = new ol.Feature({geometry: olGeometry});
			if (typeof source.getId === "function") {
				olFeature.setId(source.getId());
			} else {
				olFeature.setId(md5(Math.floor(Math.random() * Math.floor(Math.random() * Date.now())))); // Creates a random uuid
			}
			if (source.properties) olFeature.set("properties", source.properties);
			return olFeature;
			break;
		
		// Unhandled types
		default:
			return null;
	}
};

/**
 * Function: transformFeature
 * @param (object) feature
 * @param (string) sourceCRS
 * @param (string) targetCRS
 * @returns (object) transformed feature (clone)
 * Function that transforms an open layers feature from one CRS to another
 */
function transformFeature(feature, sourceCRS, targetCRS) {
	var clone = feature.clone();
	clone.getGeometry().transform(sourceCRS, targetCRS);
	return clone;
};

/**
 * Function: getFeatureCentre
 * @param (object) feature (of OpenLayers type)
 * @returns (object) openlayers feature
 * Function that returns an openlayers feature's centre
 */
function getFeatureCentre(feature) {
	var centreLocation;
	switch(feature.getGeometry().getType().toUpperCase()) {
		case "POINT":
			centreLocation = feature.getGeometry().getCoordinates();
			break;
		case "LINESTRING":
			var centreCoordIndex = Math.floor(feature.getGeometry().getCoordinates().length / 2);
			centreLocation = feature.getGeometry().getCoordinates()[centreCoordIndex];
			break;
		case "POLYGON":
			centreLocation = ol.extent.getCenter(feature.getGeometry().getExtent());
			break;
		default:
			logger("ERROR", "getFeatureCentre: Unhandled geometry type");
			return;
	}
	return centreLocation;
}

/**
 * Function: rememberState
 * @params () none
 * @returns () nothing
 * Function to remember application state.  Uses a copy of the app config
 * as a starting point template.
 */
function rememberState() {
	// Bail if not available and configured
	if (!lsIsAvailable() || !app.config.rememberState) return;
	// Define the application state object.  This will mimic the
	// app config layout, etc.
	var state = new Object();
	
	// Remember sidebar settings
	state.sidebar = new Object();
	if ($("#sidebar").is(":visible")) {
		state.sidebar.openOnDesktopStart = true;
		state.sidebar.openOnMobileStart = true;
	} else {
		state.sidebar.openOnDesktopStart = false;
		state.sidebar.openOnMobileStart = false;
	}
	state.sidebar.width = app.config.sidebar.width;
	
	// Remember map defaults (centre & zoom)
	state.map = new Object();
	state.map.default = new Object();
	var llCentre = ol.proj.toLonLat(app.map.getView().getCenter());
	state.map.default.centre = {
		longitude: llCentre[0],
		latitude: llCentre[1]
	}
	state.map.default.zoom = app.map.getView().getZoom();

	// Get zIndexes for all "managed" layers and sort them
	var zIndexes = [];
	$.each(app.map.getLayers().getArray(), function(index, layer) {
		if (layer.get("title")) zIndexes.push(layer.getZIndex());
	});
	zIndexes.sort();

	// Remember layer settings
	state.map.layers = [];
	$.each(zIndexes, function(index, zIndex) {
		$.each(app.map.getLayers().getArray(), function(index, layer) {
			if (zIndex == layer.getZIndex()) {
				var l = new Object();
				l.title = layer.get("title");
				l.type = layer.get("type");
				if (typeof layer.get("group") !== "undefined") l.group = layer.get("group");
				l.visible = layer.getVisible();
				l.opacity = layer.getOpacity();
				l.zIndex = layer.getZIndex();
				
				// Add Source info
				l.source = new Object();
				if (layer.getSource() instanceof ol.source.ImageWMS) {
					l.source.type = "ImageWMS";
					l.source.url = layer.getSource().getUrl();
					l.source.params = layer.getSource().getParams();
				}
				if (layer.getSource() instanceof ol.source.TileWMS) {
					l.source.type = "TileWMS";
					l.source.urls = layer.getSource().getUrls();
					l.source.params = layer.getSource().getParams();
				}
				if (layer.getSource() instanceof ol.source.XYZ) {
					l.source.type = "XYZ";
					l.source.urls = layer.getSource().getUrls();
					l.source.attributions = layer.getSource().getAttributions();
				}
				
				l.withCredentials = layer.get("withCredentials");
				
				// Add layer field configuration if it exists
				if (layer.get("fields")) {
					l.fields = [];
					$.each(layer.get("fields"), function(index, field) {
						var f = new Object();
						$.each(field, function(key, value) {
							if (typeof value === "function") {
								f[key] = convertFunctionToString(value);
							} else {
								f[key] = value;
							}						
						});
						l.fields.push(f);
					});
				}
				// Add layer object to state object
				if (typeof l.title !== "undefined") state.map.layers.push(l);

			}
		});
	});
		
	// Store the application state object
	lsStoreItem("state-"+app.config.name, state);
}

/**
 * Function: restoreState
 * @params () none
 * @returns () nothing
 * Function to restore application state
 */
function restoreState() {
	// Get the application state object from local storage (if available)
	var state = lsRetrieveObject("state-"+app.config.name);
	
	// If state is not available or configured, apply some defaults, then bail
	if (lsIsAvailable() === false || app.config.rememberState === false || Object.keys(state).length == 0) {

		// Set sidebar open state (based on url parameter or default app config)
		if (isNumeric(getUrlParameterByName("sb"))) {
			if (getUrlParameterByName("sb") == 1) {
				showSidebar();
			} else {
				hideSidebar();
			}
		} else {
			// Use app defaults (mobile of desktop)
			if (isMobile() && app.config.sidebar.openOnMobileStart) {
				showSidebar();
			} else if (!isMobile() && app.config.sidebar.openOnDesktopStart) {
				showSidebar();
			} else {
				hideSidebar();
			}
		}

		// Bail
		return;
	}
	// Encapsulate the state restoration in a try catch statement incase a loaded session
	// file or changed state definition no longer follows the new convention
	try {
		
		// Restore sidebar open state
		if (isMobile() && state.sidebar.openOnMobileStart === false) {
			hideSidebar();
		} else {
			showSidebar();
		}
		if (!isMobile() && state.sidebar.openOnDesktopStart === false) {
			hideSidebar();
		} else {
			showSidebar();
		}
		
		// Restore sidebar width
		app.config.sidebar.width = state.sidebar.width;
		doLayout();
		
		// Restore map defaults (centre & zoom)
		if (state.map.default.centre.longitude && state.map.default.centre.latitude) {
			app.map.getView().setCenter(ol.proj.fromLonLat([state.map.default.centre.longitude, state.map.default.centre.latitude]));
		}
		if (state.map.default.zoom) {
			app.map.getView().setZoom(state.map.default.zoom);
		}

		// Restore layer settings
		$.each(state.map.layers, function(i, l) {
			l.found = false;  // Assume layer is not present until it's found
			$.each(app.map.getLayers().getArray(), function(index, layer) {
				if (l.title == layer.get("title")) {
					// Restore visibility, opacity, and layer stacking
					if (typeof l.visible !== "undefined") layer.setVisible(l.visible);
					if (typeof l.opacity !== "undefined") layer.setOpacity(l.opacity);
					if (typeof l.zIndex !== "undefined") layer.setZIndex(l.zIndex);
					// Ignore empty groups saved by older controllers so configured groups can recover.
					if (typeof layer.get("title") !== "undefined" && typeof l.group === "string" && l.group.length > 0) {
						 layer.set('group',l.group);
					}

					// Restore layer filter settings
					
							// TO DO
				
					// Mark layer as found
					l.found = true; 
				}
			});
		});
		
		// Add missing layers
		var basemapCount = 0;
		var basemapVisibleCount = 0;
		$.each(state.map.layers, function(i, l) {
			// Count Basemaps
			if (l.type == "base") {
				basemapCount++;
				if (l.visible === true) basemapVisibleCount++;
			}

			// Contruct new layer
			if (l.found === false) {
				var withCredentials = (l.withCredentials) ? l.withCredentials : false;
				switch (l.source.type) {
					case "ImageWMS":
						var newLayer = new ol.layer.Image({
							title: l.title,
							type: l.type,
							removable: true,
							visible: l.visible,
							withCredentials: withCredentials,
							source: new ol.source.ImageWMS({
								url: l.source.url,
								// Restored imagery must retain export-safe, credential-aware CORS loading.
								crossOrigin: withCredentials ? "use-credentials" : "anonymous",
								params: l.source.params,
								transition: 0
							})
						});
						break;
					case "TileWMS":
						var newLayer = new ol.layer.Tile({
							title: l.title,
							type: l.type,
							removable: true,
							visible: l.visible,
							withCredentials: withCredentials,
							source: new ol.source.TileWMS({
								url: l.source.urls[0],
								crossOrigin: withCredentials ? "use-credentials" : "anonymous",
								params: l.source.params,
								transition: 0
							})
						});
						break;
					case "XYZ":
						var newLayer = new ol.layer.Tile({
							title: l.title,
							type: l.type,
							removable: true,
							visible: l.visible,
							source: new ol.source.XYZ({
								url: l.source.urls[0],
								attributions: l.source.attributions
							})
						});
						break;
				}
				
				// Set additional layer properties
				if (typeof l.group === "string" && l.group.length > 0) newLayer.set("group", l.group);
				if (typeof l.opacity !== "undefined") newLayer.setOpacity(l.opacity);
				
				// Add field configurations if present
				if (typeof l.fields !== "undefined") {
					var fieldsToAdd = [];
					$.each(l.fields, function(index, field) {
						var f = new Object();
						$.each(field, function(key, value) {
							if (isConvertedFunction(value)) {
								f[key] = convertStringToFunction(value);
							} else {
								f[key] = value;
							}
						});
						fieldsToAdd.push(f);
					});
					newLayer.set("fields", fieldsToAdd);
				}
				
				// Set the layer zIndex - this is tricky cuz their could be layers already holding that
				// particular zIndex, so we search for the next available one.
				if (Number.isInteger(l.zIndex) && isLayerZIndexAvailable(l.zIndex, l.type)) {
					newLayer.setZIndex(l.zIndex);
				} else {
					newLayer.setZIndex(getNextAvailableLayerZIndex(l.type));
				}
				
				// Register the overlay layer with OMBC
				registerOverlayWithOMBC(newLayer);
				
				// Add the layer to the map
				app.map.addLayer(newLayer);
			}
		});
		
		// If no base layer was turned on, turn the first one on.
		if (basemapVisibleCount == 0) {
			$.each(app.map.getLayers().getArray(), function(index, layer) {
				if (layer.get("type") == "base") {
					layer.setVisible(true);
					return false;
				}
			});
		}
	
	// Log errors
	} catch(e) {
		logger("ERROR", "State could not be restored - " + e);
	}
}

/**
 * Function: getNextAvailableLayerZIndex
 * @params (string) layerType (i.e. base, overlay)
 * @returns (integer) next zIndex
 * Function to get the next available unused layer zIndex (based on type)
 */
function getNextAvailableLayerZIndex(layerType) {
	// First get the start index based on layer type
	var nextZIndex = 0;
	switch(layerType) {
		case "overlay":
			nextZIndex = app.StartIndexForOverlayLayers;
			break;
		case "base":
			nextZIndex = app.StartIndexForBaseLayers;
			break;
		default:
			logger("ERROR", "Could not determine next available zIndex becasue layer type is unknown");
			return -1;
	}

	// Search for the next available one
	$.each(app.map.getLayers().getArray(), function(index, layer) {
		if (layer.get("title") && layer.get("type") == layerType) {
			if (layer.getZIndex() >= nextZIndex) {
				nextZIndex = layer.getZIndex() + 1;
			}
		}
	});
	return nextZIndex;
}

/**
 * Function: isLayerZIndexAvailable
 * @params (integer) zIndex
 * @params (string) layerType (i.e. base, overlay)
 * @returns (boolean) true if used, false if not
 * Function to determine if layer zIndex is available
 */
function isLayerZIndexAvailable(zIndex, layerType) {
	// First check if it's in the appropriate zIndex range
	switch(layerType) {
		case "overlay":
			if (zIndex < app.StartIndexForOverlayLayers) return false;
			break;
		case "base":
			if (zIndex < app.StartIndexForBaseLayers) return false;
			break;
		default:
			return false;
	}
	
	// Next check if its available	
	var isAvailable = true;
	$.each(app.map.getLayers().getArray(), function(index, layer) {
		if (layer.get("title") && layer.get("type") == layerType) {
			if (layer.getZIndex() == zIndex) {
				isAvailable = false;
			}
		}
	});
	return isAvailable;
}

/**
 * Function: getLayerByTitle
 * @params (string) title
 * @returns (object) layer
 * Function to get a layer by it's title
 */
function getLayerByTitle(title) {
	var l = null;
	$.each(app.map.getLayers().getArray(), function(index, layer) {
		if (layer.get("title") == title) l = layer;
	});
	return l;
}

/**
 * Function: getLayerById
 * @params (integer) layerId
 * @returns (object) layer
 * Function to get a layer by it's id
 */
function getLayerById(layerId) {
	var l = null;
	$.each(app.map.getLayers().getArray(), function(index, layer) {
		if (ol.util.getUid(layer) == layerId) l = layer;
	});
	return l;
}

/**
 * Function: rewriteUrl
 * @params () none
 * @returns () nothing
 * Function to rewrite the URL using numerous parameters
 */
function rewriteUrl() {
	// Bail if not available and configured
	if (!history.pushState || !app.config.rewriteUrl) return;
	
	// Define the base URL
	var url = window.location.protocol + "//" + window.location.host + window.location.pathname + "?";
	
	// Preserve the wizard launch parameters when rewriting a custom session URL.
	if (app.customWizardMeta && app.customWizardMeta.wizardSessionId) {
		url += "c=wizard&w=" + encodeURIComponent(app.customWizardMeta.wizardSessionId) + "&";
		url += "base=" + encodeURIComponent(app.customWizardMeta.baseConfig || "default") + "&";
	} else {
		url += "c=" + app.config.name + "&";
	}
	if (app.focusParameter !== null && app.focusParameter !== undefined) {
		url += "focus=" + encodeURIComponent(app.focusParameter) + "&";
	}
	
	// Add the lat and lon
	var llCentre = ol.proj.toLonLat(app.map.getView().getCenter());
	url += "lon=" + llCentre[0] + "&";
	url += "lat=" + llCentre[1] + "&";
	
	// Add the zoom level
	url += "z=" + app.map.getView().getZoom() + "&";
	
	// Add sidebar open state
	if ($("#sidebar").is(":visible")) {
		url += "sb=1&";
	} else {
		url += "sb=0&";
	}
	
	// Update the URL
	window.history.pushState({path:url}, "", url);
}

/**
 * Function: registerDefaultMapSingleClickFunction
 * @params (string) cursor (standard CSS cursor type)
 * @params (function) function
 * @returns () nothing
 * Function to register the map's default single click function
 */
function registerDefaultMapSingleClickFunction(cursor, fn) {
	// Set the global variables
	app.defaultMapCursor = cursor;
	app.defaultMapSingleClickFunction = fn;
	
	// Register the default by running the reset
	resetDefaultMapSingleClickFunction();
}

/**
 * Function: redirectMapSingleClickFunction
 * @params (string) cursor (standard CSS cursor type)
 * @params (function) function to execute upon click (optional)
 * @returns () nothing
 * Function to redirect the map's default single click function.  An empty function
 * can be passed to this if you simply want to disable the default singleClick
 * click function
 */
function redirectMapSingleClickFunction(cursor, fn) {
	// Handle optional parameters
	fn = fn || function(){};
	
	// Redirect single map click
	$("#map").css("cursor", cursor);
	if (app.eventKeys.singleClick) ol.Observable.unByKey(app.eventKeys.singleClick);
	app.eventKeys.singleClick = app.map.on("click", function(e) {
		fn(e);
	});
}

/**
 * Function: resetDefaultMapSingleClickFunction
 * @params () none
 * @returns () nothing
 * Function to reset the map's single click function to default
 */
function resetDefaultMapSingleClickFunction() {
	$("#map").css("cursor", app.defaultMapCursor);
	if (app.eventKeys.singleClick) ol.Observable.unByKey(app.eventKeys.singleClick);
	app.eventKeys.singleClick = app.map.on("click", function(e) {
		app.defaultMapSingleClickFunction(e);
	});
}


/**
 * Function: nextAvailableOverlayLayerZIndex
 * @param () none
 * @returns (integer) available zIndex
 * Function that gets the next available zIndex for an overlay layer
 */
function nextAvailableOverlayLayerZIndex() {
	var highestZIndex = app.StartIndexForOverlayLayers;
	$.each(app.map.getLayers().getArray(), function(i, l) {
		if (l.get("type") == "overlay") {
			if (l.getZIndex() > highestZIndex) highestZIndex = l.getZIndex();
		}
	});
	return (highestZIndex + 1);
}

/**
 * Function: registerOverlayWithOMBC
 * @param (object) layer
 * @returns () nothing
 * Function that registers the overlay layer with OMBC
 */
function registerOverlayWithOMBC(layer) {
	// Add the layer statistics 
	resetLayerStatistics(layer);
	
	// Register the layer statistic event counters (ImageWMS)
	if (layer.getSource() instanceof ol.source.ImageWMS === true) {
		layer.getSource().on("imageloadstart", function(e){
			layer.set("loadingCount", layer.get("loadingCount") + 1);
		});
		layer.getSource().on("imageloadend", function(e){
			layer.set("loadedCount", layer.get("loadedCount") + 1);
		});
		layer.getSource().on("imageloaderror", function(e){
			layer.set("errorCount", layer.get("errorCount") + 1);
		});
	}
	
	// Register the layer statistic event counters (TileWMS)
	if (layer.getSource() instanceof ol.source.TileWMS === true) {
		layer.getSource().on("tileloadstart", function(e){
			layer.set("loadingCount", layer.get("loadingCount") + 1);
		});
		layer.getSource().on("tileloadend", function(e){
			layer.set("loadedCount", layer.get("loadedCount") + 1);
		});
		layer.getSource().on("tileloaderror", function(e){
			layer.set("errorCount", layer.get("errorCount") + 1);
		});
	}
	
	// Register the layer statistic event counters (Vector)
	if (layer.getSource() instanceof ol.source.Vector === true) {
		layer.getSource().on("featuresloadstart", function(e){
			layer.set("loadingCount", layer.get("loadingCount") + 1);
		});
		layer.getSource().on("featuresloadend", function(e){
			layer.set("loadedCount", layer.get("loadedCount") + 1);
		});
		layer.getSource().on("featuresloaderror", function(e){
			layer.set("errorCount", layer.get("errorCount") + 1);
		});
	}
	
	// Register the layer statistic event counters (Vector Cluster)
	if (layer.getSource() instanceof ol.source.Cluster === true) {
		layer.getSource().getSource().on("featuresloadstart", function(e){
			layer.set("loadingCount", layer.get("loadingCount") + 1);
		});
		layer.getSource().getSource().on("featuresloadend", function(e){
			layer.set("loadedCount", layer.get("loadedCount") + 1);
		});
		layer.getSource().getSource().on("featuresloaderror", function(e){
			layer.set("errorCount", layer.get("errorCount") + 1);
		});
	}
	
	// Attach layer metadata (if it does not already exist)
	if (!layer.get("attributes")) attachMetaDataToLayer(layer);
}
/**
 * Function: resetLayerStatistics
 * @param (object) layer
 * @returns () nothing
 * Function that resets a layer's statistics
 */
function resetLayerStatistics(layer) {
	layer.set("loadingCount", 0);
	layer.set("loadedCount", 0);
	layer.set("errorCount", 0);
}

/**
 * Function: attachMetaDataToLayer
 * @params (object) layer
 * @params (function) callback
 * @returns () nothing
 * Function to attach, if possible, the additional Metadata to the layer (i.e. attribute model, native projection, scales, etc.)
 */
function attachMetaDataToLayer(layer, callback) {
	// Handle optional parameters
	callback = callback || null;
	
	// Define misc variables
	var ajaxCallCount = 0;
	var completedAjaxCallCount = 0;
	var layerName = ""; // Usually only 1 and specific to WFS style calls (but some could have more than 1)
	
	// Define the function that completes the callback when everything is done
	var taskComplete = function() {
		completedAjaxCallCount++;
		if (completedAjaxCallCount == ajaxCallCount) {
			if (callback != null) callback();
		}
	}
	
	// Set default layer metadata to null
	layer.set("attributes", null);
	layer.set("nativeProjection", null);
	layer.set("minScaleDenominator", null);
	layer.set("maxScaleDenominator", null);
	layer.set("exportOutputFormats", []);
	layer.set("exportOutputProjections", []);
	layer.set("cqlFilterStack", new Object());
	if (!layer.get("metadataUrls")) layer.set("metadataUrls", []);
	
	// Determine if layer is configured to make cross-site Access-Control requests using credentials
	var withCredentials = (layer.get("withCredentials")) ? layer.get("withCredentials") : false;
	
	//
	// Process ImageWMS or TileWMS layers
	//
	if (layer.getSource() instanceof ol.source.ImageWMS === true || 
		layer.getSource() instanceof ol.source.TileWMS === true) {
			
		// Get the layer parameters
		var layerParams = layer.getSource().getParams();
		
		// Add CQL Filter from layer config to CQL Filters metadata (required to assemble complex CQL statements later on)
		$.each(layerParams, function(parameterName, parameterValue) {
			if (parameterName.toUpperCase() == "CQL_FILTER") {
				var cqlFilterStack = layer.get("cqlFilterStack");
				cqlFilterStack["config"] = parameterValue;
				layer.set("cqlFilterStack", cqlFilterStack);
			}
		});
		
		// Define the layer url
		if (layer.getSource() instanceof ol.source.TileWMS) {
			var layerUrl = layer.getSource().getUrls()[0]; // TileWMS
		} else if (layer.getSource() instanceof ol.source.ImageWMS) {
			var layerUrl = layer.getSource().getUrl(); // ImageWMS
		} else {
			logger("WARN", "Could not retrieve layer metadata for " + layer.get("title") + "! Layer will have limited functionality");
			return;
		}
		
		// Get layer namespace and layer name (assumes only one layer - will have to expand in the future)
		if (layerParams["LAYERS"]) {
			var layers = layerParams["LAYERS"];
			if (layers.search(":") == -1) {
				var layerNamespace = null;
				layerName = layers;
			} else {
				var layerNamespace = layers.split(":")[0];
				layerName = layers.split(":")[1];
			}
		}
		
		// Modify layer URL to be specific to layer (using both namespace and name).
		// Must be careful to ensure that the namespace is not already part of the url.
		var urlAddition
		if (layerNamespace) {
			if (layerUrl.search("/"+layerNamespace+"/") == -1) {
				urlAddition = layerNamespace+"/"+layerName;
			} else {
				urlAddition = layerName;
			}	
		} else {
			urlAddition = layerName;
		}
		layerUrl = layerUrl.replace(new RegExp("/ows", "ig"), "/"+urlAddition+"/ows");
		layerUrl = layerUrl.replace(new RegExp("/wms", "ig"), "/"+urlAddition+"/wms");
		layerUrl = layerUrl.replace(new RegExp("/wfs", "ig"), "/"+urlAddition+"/wfs");
		
		// Attach layer attributes
		attachLayerAttributes();
		
		// Attach WMS metadata
		attachWMSMetadata();
	
	//
	// Process Vector source
	//
	} else if (layer.getSource() instanceof ol.source.Vector === true) {
		
		// Process layers configured for the layer editor plugin (specialized)
		if (layer.getSource().layerUrl && layer.getSource().layerNamespace && layer.getSource().layerName) {
			layerName = layer.getSource().layerName;
			var layerUrl = layer.getSource().layerUrl.replace(new RegExp("/wfs", "ig"), "/"+layer.getSource().layerNamespace+"/"+layerName+"/wfs");
			attachLayerAttributes();
			
		// Process everything else
		} else {
			taskComplete();	
		}
	
	//
	// Process all other layer types (MORE TO BE DONE HERE)
	//
	} else {
		taskComplete();
	}
	
	/**
	 * Function: attachLayerAttributes
	 * @param () none
	 * @returns () nothing
	 * Function to get and attach layer attributes (name and type) to layer
	 */
	function attachLayerAttributes() {
		// Increment the ajax counter
		ajaxCallCount++;
		
		// Issue a DescribeFeatureType request for passed layer
		$.ajax({
			type: "GET",
			url: layerUrl,
			timeout: 7500,
			dataType: "json",
			data: {
				service: "WFS",
				version: "2.0.0",
				request: "DescribeFeatureType", 
				typeNames: layerName,
				outputFormat: "application/json"
			},
			xhrFields: {
				withCredentials: withCredentials
			}
		})
		
		// Handle the DescribeFeatureType response
		.done(function(response) {
			// Make sure the response has something
			if (response.featureTypes) {
				// If there are multiple layers that make up this layer, only use the attributes from the first one
				var featureType = response.featureTypes[0];
				layer.set("attributes", featureType.properties);
						
			} else {
				logger("WARN", "'DescribeFeatureType' failed for " + layer.get("title") + "! Layer will have limited functionality");
			}
			
			// Attach download options to layer (with or without attributes
			attachDownloadOptionsToLayer(layer);
			
			taskComplete();
		})
		
		// Handle the DescribeFeatureType failure
		.fail(function(jqxhr, settings, exception) {
			// Attach download options to layer (without attributes)
			attachDownloadOptionsToLayer(layer);
			
			taskComplete();
			logger("ERROR", "Error executing 'DescribeFeatureType' for " + layer.get("title"));
		}); 
	}
	
	/**
	 * Function: attachWMSMetadata
	 * @param () none
	 * @returns () nothing
	 * Function to get and attach WMS specific metadata to layer
	 */
	function attachWMSMetadata() {
		// Increment the ajax counter
		ajaxCallCount++;
		
		// Issue a GetCapabilities request for passed layer
		$.ajax({
			type: "GET",
			url: layerUrl,
			dataType: "xml",
			data: {
				service: "WMS",
				version: "1.3.0",
				request: "GetCapabilities"
			},
			xhrFields: {
				withCredentials: withCredentials
			}
		})
		
		// Handle the GetCapabilities response
		.done(function(response) {
			var parser = new ol.format.WMSCapabilities();
			var gcJson = parser.read(response);
			
			// Test if the first layer exists
			if (gcJson.Capability && gcJson.Capability.Layer && gcJson.Capability.Layer.Layer) {
				// Get the first layer
				var gcLayer = gcJson.Capability.Layer.Layer[0];

				// Get MetadataURLs
				if (gcLayer.MetadataURL && gcLayer.MetadataURL.length > 0) {
					var layerMetadataUrls = layer.get("metadataUrls");
					$.each(gcLayer.MetadataURL, function(i, mdUrl) {
						layerMetadataUrls.push(mdUrl);
					});
					layerMetadataUrls = removeDuplicates(layerMetadataUrls, "OnlineResource");
					layer.set("metadataUrls", layerMetadataUrls);
				}

				// Get native projection (!!!assume its the first one!!!)
				if (gcLayer.CRS[0]) {
					layer.set("nativeProjection", gcLayer.CRS[0]);
				} else {
					logger("WARN", "'GetCapabilities' [nativeProjection] failed for " + layer.get("title") + "! Layer will have limited functionality");
				}
				
				// Get MinScaleDenominator
				if (gcLayer.MinScaleDenominator) {
					layer.set("minScaleDenominator", gcLayer.MinScaleDenominator);
				} 
				
				// Get MaxScaleDenominator
				if (gcLayer.MaxScaleDenominator) {
					layer.set("maxScaleDenominator", gcLayer.MaxScaleDenominator);
				} 
			
			// Cannot get the first layer -> warn
			} else {
				logger("WARN", "'GetCapabilities' failed for " + layer.get("title") + "! Layer will have limited functionality");
			}
			taskComplete();
		})
		
		// Handle the GetCapabilities failure
		.fail(function(jqxhr, settings, exception) {
			taskComplete();
			logger("ERROR", "Error executing 'GetCapabilities' for " + layer.get("title"));
		}); 
	}
}

/**
 * Function: attachDownloadOptionsToLayer
 * @params (object) layer
 * @returns () nothing
 * Function to attach download options to an overlay layer
 */
function attachDownloadOptionsToLayer(layer) {
	// Build a list of attributes that does not contain geometry fields
	var nonGeometryFields = [];
	$.each(layer.get("attributes"), function(index, attribute) {
		if (attribute.type.startsWith("gml:") === false) {
			nonGeometryFields.push(attribute.name);
		}
	});
	var nonGeometryFieldsListString = nonGeometryFields.join(",");
	
	// Define the export output formats (in the future this should be
	// generated from the WFS/WMS GetCapabilities capability response)
	var exportOutputFormats = [];
	exportOutputFormats.push({name:"Google Earth KML", format: "application/vnd.google-earth.kml+xml", service: "WMS", version: "1.3.0", request: "GetMap", requiredSrs: "EPSG:4326"});
	exportOutputFormats.push({name:"Compressed Shapefile", format:"SHAPE-ZIP", service: "WFS", version: "2.0.0", request: "GetFeature"});
	exportOutputFormats.push({name:"Comma Delimited Text File", format:"csv", service: "WFS", version: "2.0.0", request: "GetFeature", propertyName: nonGeometryFieldsListString});
	exportOutputFormats.push({name:"GeoJSON", format:"application/json", service: "WFS", version: "2.0.0", request: "GetFeature"});
	layer.set("exportOutputFormats", exportOutputFormats);
	
	// Define the export output projections (in the future this should be
	// generated from the WFS/WMS GetCapabilities capability response)
	var exportOutputProjections = [];
	exportOutputProjections.push({name:"NAD83 / BC Albers", value:"EPSG:3005"});
	exportOutputProjections.push({name:"WGS 84", value:"EPSG:4326"});
	layer.set("exportOutputProjections", exportOutputProjections);
}

/**
 * Function: getCurrentMapScale
 * @params () none
 * @returns (integer) scale
 * Function to get the current map scale (THIS IS A BIT OF A HACK!  OL does not have this function)
 */
function getCurrentMapScale() {
	var SCALE_ADJUSTMENT_FACTOR = 1.26; // Volker invent to get it to work :-(
	var INCHES_PER_UNIT = {
		"m": 39.37,
		"dd": 4374754
	};
	var DOTS_PER_INCH = 72;
	var mapUnits = app.map.getView().getProjection().getUnits();
	var mapProjection = app.map.getView().getProjection();
	var mapResolution = app.map.getView().getResolution();
	var mapCentre = app.map.getView().getCenter();
	var mapCentreResolution = ol.proj.getPointResolution(mapProjection, mapResolution, mapCentre);
	var mapScale = mapCentreResolution * INCHES_PER_UNIT[mapUnits] * DOTS_PER_INCH * SCALE_ADJUSTMENT_FACTOR;
	return Math.round(mapScale);	
};

/**
 * Function: setCqlFilter
 * @params (object) layer
 * @params (string) type
 * @params (string) filter
 * @returns (string) CQL Filter
 * Function to set a layer's CQL filter AND honours pre-existing CQL filter
 */
function setCqlFilter(layer, type, filter) {
	// If filter is blank, convert to null
	if (filter == "") filter = null;

	// Add / update the filter (based on type) to the CQL Filter Stack (in metadata)
	var cqlFilterStack = layer.get("cqlFilterStack");
	cqlFilterStack[type] = filter;
	layer.set("cqlFilterStack", cqlFilterStack);

	// Loop through the filter stack to create a CQL statement
	cqlFilterArray = [];
	$.each(cqlFilterStack, function(i, f) {
		if (f) cqlFilterArray.push(f);
	});
	
	// Convert filter stack to a CQL Statement
	var cqlFilter = (cqlFilterArray.length > 0) ? cqlFilterArray.join(" AND ") : null;

	// Apply CQL filter to layer
	var layerParams = layer.getSource().getParams();
	layerParams["CQL_FILTER"] = cqlFilter;
	layer.getSource().updateParams(layerParams);

	// Remember application state if available and configured
	rememberState();
}

/**
 * Function: downloadFile
 * @params (string) filePath
 * @returns () nothing
 * Function to initiate the download of the file indicated by the passed file path
 */
function downloadFile(filePath){
	var link = document.createElement("a");
	link.href = filePath;
	link.download = filePath.substr(filePath.lastIndexOf("/") + 1);
	link.click();
}

/**
 * Function: getGeoLocation
 * @param (function) callback function receiving coordinates and an optional error
 * @param (object) options optional browser geolocation options
 * @returns () nothing
 * Function that gets and the user's device location and runs a callback with the resultant coordinates (lon/lat)
 */
function getGeoLocation(callback, options) {
	var geoLocationError = function(error) {
		logger("ERROR", "Geolocation: " + error.message);
		callback([], error);
	};
	// Get current location if possible
	if (navigator.geolocation) {
		var locationOptions = Object.assign({
			enableHighAccuracy: true,
			timeout: 5000,
			maximumAge: 0
		}, options);
		var geoLocationSuccess = function(position) {
			callback([position.coords.longitude, position.coords.latitude]);
		}
		navigator.geolocation.getCurrentPosition(geoLocationSuccess, geoLocationError, locationOptions);
	} else {
		geoLocationError({ code: 0, message: "Geolocation is not supported by this browser." });
	}
}

/**
 * Function: showGeoLocationOnMap
 * @param (integer) zoomToZoomLevel retained for compatibility (unused)
 * @param (array) geoLoc optional longitude/latitude from an existing location request
 * @returns () nothing
 * Function that shows the current device's location on the map
 */
function showGeoLocationOnMap(zoomToZoomLevel, geoLoc) {
	var showLocation = function(geoLoc) {
		if (geoLoc.length !== 2) return;
		var geoLocInMapCoords = ol.proj.transform(geoLoc, "EPSG:4326", app.map.getView().getProjection().getCode());
		var geoLocFeature = new ol.Feature({ geometry: new ol.geom.Point(geoLocInMapCoords) });
		app.currentLocationLayer.getSource().clear();
		app.currentLocationLayer.getSource().addFeature(geoLocFeature);
	};
	// Reuse an acquired position when supplied, rather than asking the device again.
	if (geoLoc === undefined) getGeoLocation(showLocation);
	else showLocation(geoLoc);
}

/**
 * Function: removeGeoLocationFromMap
 * @param () none
 * @returns () nothing
 * Function that removes the current device's location from the map
 */
function removeGeoLocationFromMap() {
	app.currentLocationLayer.getSource().clear();
}

/**
 * Function: zoomToGeoLocation
 * @param (integer) zoom level
 * @param (array) geoLoc optional longitude/latitude from an existing location request
 * @returns () nothing
 * Function that zooms to the current devices location (to a zoom level specified)
 */
function zoomToGeoLocation(zoomLevel, geoLoc) {
	var zoomToLocation = function(geoLoc) {
		if (geoLoc.length === 2) {
			var geoLocInMapCoords = ol.proj.transform(geoLoc, "EPSG:4326", app.map.getView().getProjection().getCode());
			var geoLocFeature = new ol.Feature({ geometry: new ol.geom.Point(geoLocInMapCoords) });
			if (isInt(zoomLevel)) {
				centreOnFeature(geoLocFeature);
				app.map.getView().setZoom(zoomLevel);
			}
		}
	};
	// Keep existing callers working while allowing marker and zoom to share a fix.
	if (geoLoc === undefined) getGeoLocation(zoomToLocation);
	else zoomToLocation(geoLoc);
}

/**
 * Function: navigateToUsingDefaultApp
 * @param (number) sLatitude
 * @param (number) sLongitude
 * @param (number) dLatitude
 * @param (number) dLongitude
 * @returns () nothing
 * Function that uses the devices native app to navigate to a passed lat/lon
 * Notes: 
 * 			https://maps.google.com/?saddr=45.34802,-75.91903&daddr=45.424807,-75.699234
 */
function navigateToUsingDefaultApp(sLatitude, sLongitude, dLatitude, dLongitude) {
	// Get the navigator platform
	var np = navigator.platform;
	
	// If it's an Apple Product
	if ((np.indexOf("iPhone") != -1) || (np.indexOf("iPad") != -1) || (np.indexOf("iPod") != -1)) {
		window.open("maps://maps.google.com/maps?saddr="+sLatitude+","+sLongitude+"&daddr="+dLatitude+","+dLongitude+"&amp;ll=");
		
	// If its anything else
	} else {
		window.open("https://maps.google.com/maps?saddr="+sLatitude+","+sLongitude+"&daddr="+dLatitude+","+dLongitude+"&amp;ll=");
	}
}

/**
 * Function: urlify
 * @param (variable) text
 * @returns (string) text with links converted to links
 * Function convert urls to clickable links only if passed text is not HTML
 */
function urlify(text) {
	var urlRegex = /(https?:\/\/[^\s]+)/g;
	if (typeof text !== "string") return text; // if not a string, then do not urlify
	if (/<[a-z/][\s\S]*>/i.test(text)) return text; // if is html, then do not urlify
	text = text.toString().replace(urlRegex, (url) => {
		return "<a href='" + url + "' target='_blank'>" + url + "</a>";
	});
	return text;
}

/**
 * Function: isJSON
 * @param (variable) value
 * @returns () nothing
 * Function to test if variable contains a JSON object
 */
function isJSON(value) {
    if (typeof value != "string") value = JSON.stringify(value);
    try {
        JSON.parse(value);
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * Function: removeDuplicates
 * @param (array) array
 * @param (string) key
 * @returns (array) an array without duplicates 
 * Function to remove duplicate objects from an array based on a key
 */
function removeDuplicates(array, key) {
	return array.reduce((arr, item) => {
		const removed = arr.filter(i => i[key] !== item[key]);
		return [...removed, item];
	}, []);
};

/**
 * Function: mergeObjects
 * @param (object) obj1
 * @param (object) obj2
 * @returns (object) an object with obj2 merged into obj1 
 * Function to merge 2 objects
 */
function mergeObjects(obj1, obj2) {
	for (const key in obj2) {
		if (obj2.hasOwnProperty(key)) {
			if (obj2[key] instanceof Object && obj1[key] instanceof Object) {
				obj1[key] = mergeObjects(obj1[key], obj2[key]);
			} else {
				obj1[key] = obj2[key];
			}
		}
	}
	return obj1;
}

/**
 * Function: returnEnvironmentUrl
 * @param (string) endPoint
 * @returns (string) substituted url
 * Function that returns a url substitution based on environment.
 */
function returnEnvironmentUrl(endPoint) {
	// Set default return value
	var resolvedUrl = null;
	
	// Bail if no endpoint is passed
	if (!endPoint) return resolvedUrl;

	// Check if it's available in the cache first
	if (app.environmentUrlCache[endPoint]) {
		return app.environmentUrlCache[endPoint];
	}

	// Make an ajax call to the server to get the url for the passed endpoint
	$.ajax({
		url: "api/url/" + encodeURIComponent(endPoint),
		type: "GET",
		dataType: "json",
		async: false, // IMPORTANT: Required otherwise the function would return before the ajax call completes
		success: function(response) {
			if (response && response.url) {
				resolvedUrl = response.url;
			}

			// Add resolved url to the cache for future use
			app.environmentUrlCache[endPoint] = resolvedUrl;

			// Return the resolved url
			return resolvedUrl;
		},
		error: function() {
			console.error("Error fetching URL for endpoint: " + endPoint);
		}
	});
	return resolvedUrl;
}

/**
 * Function: returnEnvironmentKey
 * @param (string) keyName
 * @returns (string) environment key value
 * Function that returns an environment key substitution.
 */
function returnEnvironmentKey(keyName) {
	// Set default return value
	var resolvedKey = null;

	// Bail if no key name is passed
	if (!keyName) return resolvedKey;

	// Check if it's available in the cache first
	if (app.environmentKeyCache[keyName]) {
		return app.environmentKeyCache[keyName];
	}

	// Make an ajax call to the server to get the key for the passed name
	$.ajax({
		url: "api/key/" + encodeURIComponent(keyName),
		type: "GET",
		dataType: "json",
		async: false, // IMPORTANT: Required otherwise the function would return before the ajax call completes
		success: function(response) {
			if (response && response.keyValue) {
				resolvedKey = response.keyValue;
			}

			// Add resolved key to the cache for future use
			app.environmentKeyCache[keyName] = resolvedKey;

			// Return the resolved key
			return resolvedKey;
		},
		error: function() {
			console.error("Error fetching API key: " + keyName);
		}
	});
	return resolvedKey;
}
