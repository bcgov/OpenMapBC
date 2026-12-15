class Export {

	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "Export";
		this.displayName = "Export";
		this.wizardOption = "true";
		this.version = 1.0;
		this.pcfg = getPluginConfig(this.name);
		this.tabName = (this.pcfg && this.pcfg.tabName) ? this.pcfg.tabName : "Export";
		this.tabContentFile = "application/plugins/Export/tab-content.html";
		this.tabNav; // jQuery element
		this.tabContent; // jQuery element
		this.addPlugin();
	}

	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the Export tab to the sidebar and wires up the tool cards
	 */
	addPlugin() {
		addSideBarTab(this.tabName, this.tabContentFile, (success, nav, content) => {
			if (!success) {
				logger("ERROR", "Export: Plugin failed to initialize");
				return;
			}
			this.tabNav = nav;
			this.tabContent = content;

			// Show the matching options panel whenever a tool card is selected
			content.find(".exp-tool-radio").on("change", (event) => {
				this.selectTool($(event.target).val());
			});

			// Placeholder action buttons: real functionality will be added later,
			// so for now report that the function is not yet implemented
			content.find(".exp-action-btn").on("click", (event) => {
				const panel = $(event.currentTarget).closest(".exp-panel");
				panel.find(".exp-panel-status")
					.removeClass("text-success")
					.addClass("text-danger")
					.text("This function is a placeholder and is not implemented yet.");
			});
			content.find("#exp-image-submit").on("click", () => this.exportImage());

			// Pre-fill map title fields with the application title
			content.find("#exp-albers-title").val(app.config.title.desktop);

			// Select the Print tool by default so the panel area is never empty
			content.find(".exp-tool-radio[value='print']").prop("checked", true).trigger("change");
			this.loadPrintTool();

			logger("INFO", "Export: Plugin successfully loaded");
		});
	}

	loadPrintTool() {
		const panel = this.tabContent.find("#exp-panel-print");
		const reportFailure = () => {
			logger("ERROR", "Export: Print tool failed to load");
			panel.find(".exp-print-content").text("Export print tool could not be loaded. Reload the application to retry.")
				.addClass("text-danger").attr("role", "alert");
		};
		const initialize = () => {
			loadTemplate("application/plugins/Export/print-form.html", (success, html) => {
				if (!success) { reportFailure(); return; }
				const content = panel.find(".exp-print-content").html(html);
				this.printTool = this.createPrintTool({
					renderToScale: true,
					config: this.pcfg.printOptions || {},
					nav: this.tabNav,
					content,
					fieldPrefix: "exp-print",
					isActive: () => this.tabNav.hasClass("active") &&
						this.tabContent.find(".exp-tool-radio[value='print']").prop("checked")
				});
				content.find("#exp-print-submit").text("Generate Print");
			});
		};
		initialize();
	}

	async imageBlob(format, resolution) {
		const mimeTypes = { png: "image/png", jpeg: "image/jpeg" };
		const mimeType = mimeTypes[format];
		if (!mimeType) throw new Error("Select PNG or JPEG for image export.");
		if (resolution !== "screen" && resolution !== "2x") throw new Error("Select a valid image resolution.");
		const map = app.map;
		const size = map.getSize();
		if (!size || size[0] <= 0 || size[1] <= 0) throw new Error("The map must be visible before exporting.");
		const view = map.getView();
		if (view.getAnimating() || view.getInteracting()) throw new Error("Wait for map navigation to finish before exporting.");
		const target = map.getTarget();
		let canvas = document.createElement("canvas");
		canvas.width = size[0];
		canvas.height = size[1];
		// Follow OpenLayers' export-map example: render all visible layers into a temporary canvas target.
		try {
			await new Promise((resolve, reject) => {
				const timer = setTimeout(() => {
					ol.Observable.unByKey(key);
					reject(new Error("Map image rendering timed out. Check layer availability and retry."));
				}, 30000);
				const key = map.once("rendercomplete", () => {
					clearTimeout(timer);
					resolve();
				});
				try {
					map.setTarget(canvas);
					map.setSize(size);
					map.renderSync();
				} catch (error) {
					clearTimeout(timer);
					ol.Observable.unByKey(key);
					reject(error);
				}
			});
		} finally {
			// Restore the map even if rendering fails, times out or encounters restricted imagery.
			map.setTarget(target);
			map.setSize(size);
			map.renderSync();
			if (this.printTool) this.printTool.updatePreview();
		}
		// JPEG needs an opaque background; preserve white for any transparent map areas in both formats.
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Could not create the image export canvas.");
		context.globalCompositeOperation = "destination-over";
		context.fillStyle = "#fff";
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.globalCompositeOperation = "source-over";
		if (resolution === "2x") {
			const scaled = document.createElement("canvas");
			scaled.width = canvas.width * 2;
			scaled.height = canvas.height * 2;
			const context = scaled.getContext("2d");
			if (!context) throw new Error("Could not create the image export canvas.");
			context.drawImage(canvas, 0, 0, scaled.width, scaled.height);
			canvas = scaled;
		}
		// Unlike printing, image encoding requires all displayed imagery to permit cross-origin pixel access.
		return new Promise((resolve, reject) => {
			canvas.toBlob(blob => {
				if (!blob) reject(new Error("Could not encode the map image."));
				else if (blob.type !== mimeType) reject(new Error("The browser does not support the selected image format."));
				else resolve(blob);
			}, mimeType, 0.92);
		});
	}

	async exportImage() {
		if (this.imageBusy) return;
		const panel = this.tabContent.find("#exp-panel-image");
		const status = panel.find(".exp-panel-status");
		const format = panel.find("#exp-image-format").val();
		const resolution = panel.find("#exp-image-resolution").val();
		this.imageBusy = true;
		panel.find("select, button").prop("disabled", true);
		status.removeClass("text-danger text-success").text("Preparing map image...");
		try {
			const blob = await this.imageBlob(format, resolution);
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = "map-export." + (format === "jpeg" ? "jpg" : "png");
			document.body.appendChild(link);
			try { link.click(); }
			finally {
				link.remove();
				// Keep the URL alive long enough for the browser to begin the download.
				setTimeout(() => URL.revokeObjectURL(url), 60000);
			}
			status.addClass("text-success").text("Image download started.");
		} catch (error) {
			const message = error.name === "SecurityError" ?
				"Image export is blocked by a layer's cross-origin permissions (CORS). Turn off restricted layers or ask the service administrator to enable CORS. Print / Save as PDF can still be used." :
				error.message;
			logger("ERROR", "Export: " + message);
			status.addClass("text-danger").text(message);
		} finally {
			this.imageBusy = false;
			panel.find("select, button").prop("disabled", false);
		}
	}

	/**
	 * Function: selectTool
	 * @param (string) tool - value of the selected tool radio (e.g. "print", "geotiff")
	 * @returns () nothing
	 * Function that hides all option panels and reveals the selected tool's panel
	 */
	selectTool(tool) {
		// Hide every options panel, clear any stale status message, then show the chosen one
		this.tabContent.find(".exp-panel").hide();
		this.tabContent.find(".exp-panel-status").text("");
		this.tabContent.find("#exp-panel-" + tool).show();
		if (this.printTool) this.printTool.updatePreview();
	}

	createPrintTool(options) {
		const printTool = Object.create(Export.prototype);
		printTool.initializePrintTool(options);
		return printTool;
	}

	initializePrintTool(options = {}) {
		if (!options.nav || !options.content) throw new Error("Export Print requires its Export panel.");
		this.name = "Export";
		this.displayName = "Print";
		this.wizardOption = "true";
		this.version = 1.0;
		this.pcfg = options.config || {};
		this.fieldPrefix = options.fieldPrefix || "print";
		this.isActive = options.isActive || (() => this.tabNav.hasClass("active"));
		this.renderToScale = options.renderToScale === true;
		this.mapbookAreas = [];
		this.layouts = {
			"letter-landscape": [279.4, 215.9], "letter-portrait": [215.9, 279.4],
			"a4-landscape": [297, 210], "a4-portrait": [210, 297], "legal-landscape": [355.6, 215.9]
		};
		this.previewSource = new ol.source.Vector();
		this.previewLayer = new ol.layer.Vector({
			source: this.previewSource, preventIdentify: true, hideFromLayerController: true,
			style: new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#1769aa", width: 2, lineDash: [8, 6] }) })
		});
		this.previewLayer.setZIndex(10000);
		app.map.addLayer(this.previewLayer);
		this.previewBorder = document.createElement("div");
		this.previewBorder.style.cssText = "position:absolute;border:2px dashed #1769aa;box-sizing:border-box;pointer-events:none;z-index:10000;display:none;";
		app.map.getViewport().appendChild(this.previewBorder);
		this.initialize(options.nav, options.content);
	}

	initialize(nav, content) {
		// Keep print form IDs unique within the Export panel.
		if (this.fieldPrefix !== "print") {
			content.find("[id], label[for]").each((index, element) => {
				["id", "for"].forEach(attribute => {
					const value = element.getAttribute(attribute);
					if (value && value.startsWith("print-")) {
						element.setAttribute(attribute, this.fieldPrefix + value.slice(5));
					}
				});
			});
		}
		this.tabNav = nav;
		this.tabContent = content;
		this.field("title").val(this.pcfg.title || app.config.title.desktop);
		this.field("datum").val(this.pcfg.datum || "");
		this.field("keymap").prop("disabled", !this.pcfg.keyMapImageUrl);
		// Output format controls whether saved areas or the current map become the print pages.
		this.field("format").find('option[value="mapbook"]').prop("disabled", !this.renderToScale);
		this.field("format").on("change", () => {
			this.field("mapbook-group").toggle(this.mapbookEnabled());
			this.field("submit").text(this.mapbookEnabled() ? "Generate Mapbook" : "Generate Print");
		});
		this.field("add-area").on("click", () => this.addMapbookArea());
		if (this.renderToScale) {
			this.field("location").on("click", () => this.chooseLocation());
			this.field("dpi").prop("disabled", false).html(
				'<option value="96">96 DPI</option><option value="150">150 DPI</option><option value="300">300 DPI</option>');
			this.field("scale").prop("disabled", false).html(
				'<option value="current">Current map scale</option>' +
				[5000, 10000, 20000, 50000, 100000, 250000, 500000, 1000000].map(scale =>
					'<option value="' + scale + '">1 : ' + scale.toLocaleString() + '</option>').join("") +
				'<option value="custom">Custom scale</option>');
			this.field("help").text("OpenLayers renders the map at the selected DPI and scale, centered on the current map position. " +
				"The dashed outline shows the print area. Selecting a fixed scale zooms the map to fit it. " +
				"Higher DPI requests more detail and may take longer. Allow popups, then use Print / Save as PDF at 100% scale with matching paper and no margins.");
		}
		content.find("form").on("submit", event => { event.preventDefault(); this.print(); });
		content.find("select").on("change", event => this.updatePreview(event.target === this.field("scale")[0]));
		this.field("custom-scale").on("input", () => this.updatePreview(true));
		this.field("cancel").on("click", () => {
			this.previewBorder.style.display = "none";
			this.previewLayer.setVisible(false);
		});
		nav.on("shown.bs.tab", () => this.updatePreview());
		nav.on("hidden.bs.tab", () => {
			this.previewBorder.style.display = "none";
			this.previewLayer.setVisible(false);
		});
		app.map.on("moveend", () => this.updatePreview());
		app.map.on("change:size", () => this.updatePreview());
		if (this.renderToScale) {
			// Controls can appear or resize independently of the map; recalculate before drawing the outline.
			const controls = app.map.getViewport().querySelector(".ol-overlaycontainer-stopevent");
			if (controls) {
				let pending = false;
				const refresh = () => {
					if (pending) return;
					pending = true;
					requestAnimationFrame(() => { pending = false; this.updatePreview(); });
				};
				new MutationObserver(refresh).observe(controls, { childList: true, subtree: true, attributes: true,
					attributeFilter: ["style", "class", "hidden"] });
				new ResizeObserver(refresh).observe(controls);
			}
			$(window).on("resize", () => this.updatePreview());
		}
		this.updatePreview();
		logger("INFO", "Print: Plugin successfully loaded");
	}

	field(id) { return this.tabContent.find("#" + this.fieldPrefix + "-" + id); }

	mapbookEnabled() { return this.renderToScale && this.field("format").val() === "mapbook"; }

	addMapbookArea() {
		try {
			const view = app.map.getView();
			if (view.getAnimating() || view.getInteracting()) throw new Error("Wait for map navigation to finish before adding a page.");
			const s = this.settings();
			// Store geographic choices, not viewport pixels or mutable form settings.
			this.mapbookAreas.push({ center: s.center.slice(), rotation: s.rotation, scale: s.scale,
				resolution: s.resolution });
			this.renderMapbookAreas();
			this.updatePreview();
			this.field("status").removeClass("text-danger").text("Page " + this.mapbookAreas.length + " added.");
		} catch (error) { this.reportError(error); }
	}

	renderMapbookAreas() {
		const list = this.field("areas").empty();
		this.mapbookAreas.forEach((area, index) => {
			const item = $("<li>").addClass("mb-2").appendTo(list);
			$("<span>").text("Page " + (index + 1) + " - 1 : " + Math.round(area.scale).toLocaleString() + " ").appendTo(item);
			$("<button>").attr({ type: "button", "aria-label": "Show page " + (index + 1) })
				.addClass("btn btn-outline-primary btn-sm me-1").text("Show").appendTo(item).on("click", () => {
					const view = app.map.getView();
					view.setCenter(area.center.slice());
					view.setRotation(area.rotation);
					view.setResolution(area.resolution);
					this.selectedLocation = { center: area.center.slice(), rotation: area.rotation, resolution: view.getResolution() };
					this.field("scale").val("custom");
					this.field("custom-scale").val(area.scale);
					if (isMobile()) this.chooseLocation();
					else this.updatePreview(true);
				});
			$("<button>").attr({ type: "button", "aria-label": "Remove page " + (index + 1) })
				.addClass("btn btn-outline-danger btn-sm").text("Remove").appendTo(item).on("click", () => {
					this.mapbookAreas.splice(index, 1);
					this.renderMapbookAreas();
					this.updatePreview();
					this.field("status").removeClass("text-danger").text("Page removed. " + this.mapbookAreas.length + " page(s) remaining.");
				});
		});
	}

	updateMapbookPreview() {
		this.previewSource.clear();
		this.previewLayer.setVisible(this.isActive() && this.mapbookEnabled());
		if (!this.mapbookEnabled()) return;
		this.mapbookAreas.forEach((area, index) => {
			const s = this.settings(area);
			const halfWidth = s.mapWidth * 96 / 25.4 * s.resolution / 2;
			const halfHeight = s.mapHeight * 96 / 25.4 * s.resolution / 2;
			const geometry = ol.geom.Polygon.fromExtent([s.center[0] - halfWidth, s.center[1] - halfHeight,
				s.center[0] + halfWidth, s.center[1] + halfHeight]);
			geometry.rotate(s.rotation, s.center);
			const feature = new ol.Feature(geometry);
			feature.setStyle(new ol.style.Style({
				stroke: new ol.style.Stroke({ color: "#1769aa", width: 2, lineDash: [8, 6] }),
				text: new ol.style.Text({ text: String(index + 1), font: "bold 16px Arial",
					fill: new ol.style.Fill({ color: "#1769aa" }), stroke: new ol.style.Stroke({ color: "#fff", width: 4 }) })
			}));
			this.previewSource.addFeature(feature);
		});
	}

	chooseLocation() {
		if (this.choosingLocation) return;
		const view = app.map.getView();
		const original = { center: view.getCenter().slice(), resolution: view.getResolution(), rotation: view.getRotation() };
		this.choosingLocation = true;
		app.map.set("printLocationPicking", true);
		const panel = document.createElement("div");
		panel.className = "ol-unselectable ol-control print-location-picker";
		panel.style.cssText = "position:absolute;z-index:10001;top:10px;left:50%;transform:translateX(-50%);width:max-content;max-width:90%;padding:10px;background:white;border:1px solid #d6e1ec;border-radius:4px;box-shadow:0 2px 6px #0004;text-align:center;";
		["pointerdown", "pointerup", "click", "dblclick", "wheel"].forEach(type =>
			panel.addEventListener(type, event => event.stopPropagation()));
		const instructions = document.createElement("div");
		instructions.textContent = "Pan and zoom to center the print area.";
		instructions.style.marginBottom = "6px";
		const done = document.createElement("button");
		done.type = "button";
		done.className = "btn btn-primary btn-sm me-2";
		done.textContent = "Use this location";
		const cancel = document.createElement("button");
		cancel.type = "button";
		cancel.className = "btn btn-secondary btn-sm";
		cancel.textContent = "Cancel";
		panel.append(instructions, done, cancel);
		const notice = document.createElement("div");
		notice.className = "small text-muted mt-1";
		panel.appendChild(notice);
		this.locationNotice = notice;
		app.map.getViewport().querySelector(".ol-overlaycontainer-stopevent").appendChild(panel);
		// If the sidebar is reopened by another control, abandon the unfinished choice.
		const observer = new MutationObserver(() => {
			if ($("#sidebar").is(":visible")) finish(false, false);
		});
		const finish = (confirmed, reopen) => {
			if (!this.choosingLocation) return;
			observer.disconnect();
			this.choosingLocation = false;
			app.map.set("printLocationPicking", false);
			panel.remove();
			this.locationNotice = null;
			if (confirmed) {
				this.selectedLocation = { center: view.getCenter().slice(), resolution: view.getResolution(), rotation: view.getRotation() };
				// Remember the map/control bounds for scale changes while the mobile sidebar hides the map.
				this.locationViewport = { size: app.map.getSize().slice(), controls: this.previewControls() };
			} else {
				view.setCenter(original.center);
				view.setResolution(original.resolution);
				view.setRotation(original.rotation);
			}
			if (reopen) showSidebar();
			this.updatePreview();
			if (confirmed && !this.field("status").hasClass("text-danger")) this.field("status").text("Print location selected.");
			this.field("location").trigger("focus");
		};
		done.addEventListener("click", () => finish(true, true));
		cancel.addEventListener("click", () => finish(false, true));
		hideSidebar();
		observer.observe(document.getElementById("sidebar"), { attributes: true, attributeFilter: ["style", "class", "hidden"] });
		const size = app.map.getSize();
		if (!size || size[0] <= 0 || size[1] <= 0) {
			finish(false, true);
			this.reportError(new Error("The map could not be opened to choose a print location."));
			return;
		}
		this.updatePreview();
		done.focus();
	}

	previewControls() {
		const viewport = app.map.getViewport();
		const bounds = viewport.getBoundingClientRect();
		return Array.from(viewport.querySelectorAll(".ombc-control-zone, .ol-control, .ombc-zone-control, .print-location-picker"))
			.filter(control => control.getClientRects().length && getComputedStyle(control).visibility !== "hidden")
			.map(control => {
				const rect = control.getBoundingClientRect();
				return { left: rect.left - bounds.left, right: rect.right - bounds.left,
					top: rect.top - bounds.top, bottom: rect.bottom - bounds.top, width: rect.width, height: rect.height };
			}).filter(rect => rect.width && rect.height);
	}

	previewFits(crop, size, controls) {
		const margin = 8;
		const left = crop.x, top = crop.y, right = left + crop.width, bottom = top + crop.height;
		if (left < margin || top < margin || right > size[0] - margin || bottom > size[1] - margin) return false;
		// Compare each border edge, not the entire print area, with the visible map controls.
		return !(controls || this.previewControls()).some(rect => {
			const x1 = rect.left - margin, x2 = rect.right + margin;
			const y1 = rect.top - margin, y2 = rect.bottom + margin;
			const horizontal = right >= x1 && left <= x2 && ((top >= y1 && top <= y2) || (bottom >= y1 && bottom <= y2));
			const vertical = bottom >= y1 && top <= y2 && ((left >= x1 && left <= x2) || (right >= x1 && right <= x2));
			return horizontal || vertical;
		});
	}

	fitPreview(settings, controls, fitZoom) {
		const size = [settings.previewWidth, settings.previewHeight];
		if (!fitZoom && this.previewFits(settings.crop, size, controls)) return settings;
		if (this.field("scale").val() === "current") {
			if (this.previewFits(settings.crop, size, controls)) return settings;
			throw new Error("The print area does not fit at the current map scale. Select a fixed or custom scale to fit the outline.");
		}
		// Calculate the zoom needed for the real print extent without changing its selected scale.
		const view = app.map.getView();
		const originalResolution = view.getResolution();
		let ratio = Math.min((size[0] - 16) / settings.crop.width,
			(size[1] - 16) / settings.crop.height) * 0.99;
		for (let i = 0; i < 200 && ratio > 0; i++) {
			const resolution = view.getConstrainedResolution(originalResolution / ratio, 1);
			const actualRatio = originalResolution / resolution;
			const width = settings.crop.width * actualRatio, height = settings.crop.height * actualRatio;
			const crop = { x: (size[0] - width) / 2, y: (size[1] - height) / 2, width, height };
			if (this.previewFits(crop, size, controls)) {
				if (resolution !== view.getResolution()) {
					view.setResolution(resolution);
					if (settings.width === 0 && this.selectedLocation) {
						this.selectedLocation.resolution = view.getResolution();
					}
				}
				const adjusted = this.settings();
				if (this.previewFits(adjusted.crop, size, controls)) return adjusted;
				throw new Error("The print area cannot fit within the map's zoom limits. Choose a smaller scale denominator.");
			}
			if (resolution < originalResolution / ratio) {
				if (resolution > originalResolution) {
					view.setResolution(resolution);
					if (settings.width === 0 && this.selectedLocation) {
						this.selectedLocation.resolution = view.getResolution();
					}
				}
				throw new Error("The print area cannot fit within the map's zoom limits. Choose a smaller scale denominator.");
			}
			ratio *= 0.95;
		}
		throw new Error("The print outline cannot fit around the map controls.");
	}

	settings(area) {
		const page = this.layouts[this.field("layout").val()];
		if (!page) throw new Error("Invalid print layout.");
		const view = app.map.getView();
		const center = area ? area.center : view.getCenter();
		const viewResolution = area ? area.resolution : view.getResolution();
		let size = app.map.getSize();
		let previewSize = size;
		if (!size || size[0] <= 0 || size[1] <= 0) {
			const chosen = this.selectedLocation;
			const center = view.getCenter();
			if (!area && (!this.renderToScale || !chosen || !center || center[0] !== chosen.center[0] || center[1] !== chosen.center[1] ||
				view.getResolution() !== chosen.resolution || view.getRotation() !== chosen.rotation)) {
				throw new Error(this.renderToScale ? "Choose a print location on the map before generating the print." :
					"The map must be visible before printing.");
			}
			// Scale rendering uses its own map; viewport dimensions are only needed for the on-screen outline.
			size = [0, 0];
			previewSize = this.locationViewport ? this.locationViewport.size : [0, 0];
		}
		const projection = view.getProjection();
		const meters = ol.proj.getPointResolution(projection, viewResolution, center, "m");
		const mapWidth = page[0] - 65.6;
		const mapHeight = page[1] - 13.6;
		const aspect = mapWidth / mapHeight;
		const inset = Math.min(12, size[0] / 10, size[1] / 10);
		const cropWidth = Math.min(size[0] - inset * 2, (size[1] - inset * 2) * aspect);
		const cropHeight = cropWidth / aspect;
		let crop = { x: (size[0] - cropWidth) / 2, y: (size[1] - cropHeight) / 2,
			width: cropWidth, height: cropHeight };
		let scale = meters * cropWidth / (mapWidth / 1000);
		let dpi;
		let resolution = viewResolution;
		if (this.renderToScale) {
			dpi = Number(this.field("dpi").val());
			if (![96, 150, 300].includes(dpi)) throw new Error("Select 96, 150 or 300 DPI.");
			const selectedScale = this.field("scale").val();
			// A browser CSS pixel is 1/96 inch; use local ground resolution, not raw projection units.
			scale = area ? area.scale : selectedScale === "current" ? meters * 96 / .0254 :
				Number(selectedScale === "custom" ? this.field("custom-scale").val() : selectedScale);
			if (!Number.isFinite(scale) || scale < 1) throw new Error("Enter a map scale denominator of at least 1 (for example, 50000 for 1 : 50,000).");
			const metersPerUnit = ol.proj.getPointResolution(projection, 1, center, "m");
			resolution = scale * .0254 / (96 * metersPerUnit);
			if (!Number.isFinite(resolution) || resolution <= 0) throw new Error("Could not calculate the print resolution for this map projection.");
			const width = mapWidth / 1000 * scale / meters;
			const height = mapHeight / 1000 * scale / meters;
			crop = { x: (previewSize[0] - width) / 2, y: (previewSize[1] - height) / 2, width, height };
		}
		const items = {};
		["legend", "north", "scalebar", "logo", "disclaimer", "keymap"].forEach(id => {
			items[id] = this.field(id).prop("checked");
		});
		return {
			page, scale, dpi, projection, items, mapWidth, mapHeight, crop,
			width: size[0], height: size[1],
			previewWidth: previewSize[0], previewHeight: previewSize[1],
			center: center.slice(), rotation: area ? area.rotation : view.getRotation(),
			resolution, grid: this.field("grid").val(),
			title: this.field("title").val(), datum: this.field("datum").val()
		};
	}

	updatePreview(fitZoom = false) {
		if (!this.tabContent) return;
		if (this.renderToScale) this.field("location-group").toggle(isMobile());
		// Switching Export tools must hide the outline even while a print is being prepared.
		if (!this.isActive() || app.map.getTarget() instanceof HTMLCanvasElement) {
			this.previewBorder.style.display = "none";
			this.previewLayer.setVisible(false);
			return;
		}
		if (this.busy) return;
		if (this.renderToScale) this.field("custom-scale-group").toggle(this.field("scale").val() === "custom");
		try {
			this.updateMapbookPreview();
			let s = this.settings();
			if (this.renderToScale && s.previewWidth > 0 && s.previewHeight > 0) {
				const controls = s.width > 0 && s.height > 0 ? this.previewControls() : this.locationViewport.controls;
				s = this.fitPreview(s, controls, fitZoom);
			}
			Object.assign(this.previewBorder.style, {
				left: s.crop.x + "px", top: s.crop.y + "px",
				width: s.crop.width + "px", height: s.crop.height + "px",
				display: s.width > 0 && s.height > 0 ? "block" : "none"
			});
			if (this.renderToScale) {
				const meters = ol.proj.getPointResolution(s.projection, app.map.getView().getResolution(), s.center, "m");
				this.field("scale").find('option[value="current"]').text("Current map scale - 1 : " + Math.round(meters * 96 / .0254).toLocaleString());
				this.field("extent-note").text("");
				if (this.locationNotice) this.locationNotice.textContent = "";
				this.field("status").removeClass("text-danger").text("");
			} else this.field("scale").find("option").text("Fitted print scale - 1 : " + Math.round(s.scale).toLocaleString());
		} catch (error) {
			this.previewBorder.style.display = "none";
			this.reportError(error);
		}
	}

	reportError(error) {
		logger("ERROR", "Print: " + error.message);
		this.field("status").addClass("text-danger").text(error.message);
		if (this.locationNotice) this.locationNotice.textContent = error.message;
	}

	waitForRender(map, layers) {
		return new Promise((resolve, reject) => {
			const keys = [];
			let finished = false;
			const finish = error => {
				if (finished) return;
				finished = true;
				clearTimeout(timer);
				clearInterval(refresh);
				keys.forEach(key => ol.Observable.unByKey(key));
				if (error) reject(error); else resolve();
			};
			const timer = setTimeout(() => {
				const pending = layers.filter(layer => {
					const source = layer.getSource();
					const renderer = layer.getRenderer();
					return (source && (source.loading || source.getState() !== "ready")) || (renderer && !renderer.ready);
				}).map(layer => layer.get("title") || "Untitled layer");
				finish(new Error("Map rendering timed out" + (pending.length ? ": " + pending.join(", ") : "") +
					". Check layer availability or try a lower resolution."));
			}, 60000);
			// Opening the preview can suspend animation frames in the application tab.
			// Continue synchronous frames while tiles/styles load in the background.
			const refresh = setInterval(() => {
				try { map.renderSync(); } catch (error) { finish(error); }
			}, 200);
			layers.forEach(layer => {
				const source = layer.getSource();
				if (!source) return;
				["tileloaderror", "imageloaderror", "featuresloaderror"].forEach(event => {
					keys.push(source.on(event, () => finish(new Error("Could not load print layer: " +
						(layer.get("title") || "Untitled layer") + ". Check availability or turn it off."))));
				});
			});
			keys.push(map.once("rendercomplete", () => finish()));
			try { map.renderSync(); } catch (error) { finish(error); }
		});
	}

	// Clone layer containers while sharing sources and styles, keeping the live map's renderers and view untouched.
	printLayer(layer, originals) {
		const options = Object.assign({}, layer.getProperties());
		delete options.map;
		let copy;
		if (layer instanceof ol.layer.Group) {
			options.layers = layer.getLayers().getArray().filter(child => child !== this.previewLayer && child.getVisible())
				.map(child => this.printLayer(child, originals));
			copy = new ol.layer.Group(options);
		} else if (layer instanceof ol.layer.Vector || layer instanceof ol.layer.VectorTile) {
			Object.assign(options, {
				style: layer.getStyle(), declutter: layer.getDeclutter(),
				renderBuffer: layer.getRenderBuffer(),
				updateWhileAnimating: layer.getUpdateWhileAnimating(),
				updateWhileInteracting: layer.getUpdateWhileInteracting()
			});
			copy = layer instanceof ol.layer.VectorTile ? new ol.layer.VectorTile(options) : new ol.layer.Vector(options);
		} else if (layer instanceof ol.layer.Image) copy = new ol.layer.Image(options);
		else if (layer instanceof ol.layer.Tile) copy = new ol.layer.Tile(options);
		else throw new Error("Print rendering is not supported for layer: " + (layer.get("title") || "Untitled layer"));
		originals.set(copy, layer);
		return copy;
	}

	async captureAtScale(settings) {
		if (app.map.getView().getAnimating() || app.map.getView().getInteracting()) {
			throw new Error("Wait for map navigation to finish before printing.");
		}
		const originals = new Map();
		const target = document.createElement("div");
		// At 96 CSS pixels/inch, pixelRatio converts physical page dimensions to the selected output DPI.
		const width = settings.mapWidth * 96 / 25.4;
		const height = settings.mapHeight * 96 / 25.4;
		target.style.cssText = "position:fixed;left:-100000px;top:0;width:" + width + "px;height:" + height + "px;";
		document.body.appendChild(target);
		let printMap;
		try {
			const layers = app.map.getLayers().getArray().filter(layer => layer !== this.previewLayer && layer.getVisible())
				.map(layer => this.printLayer(layer, originals));
			printMap = new ol.Map({
				target, pixelRatio: settings.dpi / 96, controls: [], interactions: [],
				layers,
				view: new ol.View({
					projection: settings.projection, center: settings.center, resolution: settings.resolution,
					rotation: settings.rotation, minZoom: -20, maxZoom: 42, constrainRotation: false,
					constrainOnlyCenter: true
				})
			});
			printMap.setSize([width, height]);
			if (Math.abs(printMap.getView().getResolution() / settings.resolution - 1) > .000001) {
				throw new Error("The selected print scale is outside the supported projection range.");
			}
			await this.waitForRender(printMap, Array.from(originals.keys()).filter(layer => !(layer instanceof ol.layer.Group)));
			const capture = await this.captureCurrent(Object.assign({}, settings, {
				width, height, crop: { x: 0, y: 0, width, height }
			}), printMap);
			// Legends must retain the original sources after the temporary layer containers are disposed.
			capture.layers = capture.layers.map(layer => originals.get(layer));
			capture.warning = "Rendered at " + settings.dpi + " DPI and 1 : " + Math.round(settings.scale).toLocaleString() +
				" at the map center. Print at 100% with matching paper size to preserve scale.";
			return capture;
		} finally {
			if (printMap) { printMap.setTarget(null); printMap.dispose(); }
			originals.forEach((original, layer) => layer.dispose());
			target.remove();
		}
	}

	async captureCurrent(settings, map = app.map) {
		if (map.getView().getAnimating() || map.getView().getInteracting()) {
			throw new Error("Wait for map navigation to finish before printing.");
		}
		const layers = [];
		const visit = collection => collection.forEach(layer => {
			if (layer === this.previewLayer || !layer.getVisible() ||
				settings.resolution < layer.getMinResolution() || settings.resolution >= layer.getMaxResolution() ||
				map.getView().getZoom() <= layer.getMinZoom() || map.getView().getZoom() > layer.getMaxZoom()) return;
			if (layer instanceof ol.layer.Group) visit(layer.getLayers().getArray());
			else layers.push(layer);
		});
		visit(map.getLayers().getArray());
		const displayedCanvases = Array.from(map.getViewport().querySelectorAll(".ol-layers canvas"));
		const pixelRatio = Math.max(1, ...displayedCanvases.map(source => {
			const matrix = new DOMMatrix(source.style.transform || undefined);
			const scale = Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c));
			return scale > 0 ? 1 / scale : 1;
		}));
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(settings.width * pixelRatio);
		canvas.height = Math.round(settings.height * pixelRatio);
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Could not create the print canvas.");
		context.fillStyle = "#fff";
		context.fillRect(0, 0, canvas.width, canvas.height);
		const copy = (viewport, offsetX = 0, offsetY = 0) => {
			let count = 0;
			viewport.querySelectorAll(".ol-layers canvas").forEach(source => {
				if (!source.width || !source.height) return;
				if (!source.getContext("2d")) throw new Error("WebGL printing is not supported.");
				const opacity = source.parentNode.style.opacity || source.style.opacity;
				context.globalAlpha = opacity === "" ? 1 : Number(opacity);
				const matrix = new DOMMatrix(source.style.transform || undefined);
				const ratio = pixelRatio;
				context.setTransform(matrix.a * ratio, matrix.b * ratio, matrix.c * ratio,
					matrix.d * ratio, (matrix.e + offsetX) * ratio, (matrix.f + offsetY) * ratio);
				context.drawImage(source, 0, 0);
				count++;
			});
			return count;
		};
		if (!copy(map.getViewport())) throw new Error("No displayed map canvas is available. Wait for the map to render.");
		// Copying a tainted canvas is allowed; do not read pixels or serialize it.
		if (settings.grid === "geographic") {
			const target = document.createElement("div");
			target.style.cssText = "position:fixed;left:-100000px;top:0;width:" + settings.crop.width + "px;height:" + settings.crop.height + "px;";
			document.body.appendChild(target);
			let gridMap;
			try {
				gridMap = new ol.Map({
					target, pixelRatio, controls: [], interactions: [],
					view: new ol.View({ projection: settings.projection, center: settings.center,
						resolution: settings.resolution, rotation: settings.rotation, minZoom: -20, maxZoom: 42, constrainRotation: false }),
					layers: [new ol.layer.Graticule({ showLabels: true, wrapX: false, zIndex: Infinity,
						lonLabelPosition: .03, latLabelPosition: .97,
						lonLabelStyle: new ol.style.Text({ font: "12px Arial", textBaseline: "bottom",
							fill: new ol.style.Fill({ color: "#111" }), stroke: new ol.style.Stroke({ color: "#fff", width: 3 }) }),
						latLabelStyle: new ol.style.Text({ font: "12px Arial", textAlign: "right",
							fill: new ol.style.Fill({ color: "#111" }), stroke: new ol.style.Stroke({ color: "#fff", width: 3 }) }),
						strokeStyle: new ol.style.Stroke({ color: "rgba(0,0,0,0.5)", width: 1 }) })]
				});
				gridMap.setSize([settings.crop.width, settings.crop.height]);
				await this.waitForRender(gridMap, []);
				copy(gridMap.getViewport(), settings.crop.x, settings.crop.y);
			} finally {
				if (gridMap) { gridMap.setTarget(null); gridMap.dispose(); }
				target.remove();
			}
		}
		const attribution = map.getViewport().querySelector(".ol-attribution");
		const attributions = new Set();
		if (attribution && attribution.textContent.trim()) attributions.add(attribution.textContent.trim());
		else layers.forEach(layer => {
			const source = layer.getSource();
			const get = source && source.getAttributions();
			if (!get) return;
			const values = get({ viewState: map.getView().getState(),
				extent: map.getView().calculateExtent(map.getSize()), size: map.getSize() });
			(Array.isArray(values) ? values : [values]).filter(Boolean).forEach(value => {
				const element = document.createElement("div");
				element.innerHTML = value;
				attributions.add(element.textContent);
			});
		});
		const cropped = document.createElement("canvas");
		cropped.width = Math.max(1, Math.round(settings.crop.width * pixelRatio));
		cropped.height = Math.max(1, Math.round(settings.crop.height * pixelRatio));
		const croppedContext = cropped.getContext("2d");
		if (!croppedContext) throw new Error("Could not create the cropped print canvas.");
		croppedContext.drawImage(canvas, settings.crop.x * pixelRatio, settings.crop.y * pixelRatio,
			settings.crop.width * pixelRatio, settings.crop.height * pixelRatio,
			0, 0, cropped.width, cropped.height);
		return { canvas: cropped, layers, attributions: Array.from(attributions),
			warning: "Snapshot of the displayed map. Layers still loading or unavailable on screen are not completed by printing." };
	}

	element(doc, tag, cls, text, parent) {
		const element = doc.createElement(tag);
		element.className = cls;
		if (text !== undefined) element.textContent = text;
		if (parent) parent.appendChild(element);
		return element;
	}

	loadResource(element, url, attribute, label) {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error(label + " timed out.")), 30000);
			element.onload = () => { clearTimeout(timer); resolve(); };
			element.onerror = () => { clearTimeout(timer); reject(new Error("Could not load " + label + ".")); };
			element[attribute] = new URL(url, document.baseURI).href;
		});
	}

	legendUrl(layer, settings) {
		if (layer.get("legendImageUrl")) return layer.get("legendImageUrl");
		let source = layer.getSource();
		if (source instanceof ol.source.Cluster) source = source.getSource();
		if (!source) return null;
		if (typeof source.getLegendUrl === "function") {
			const params = typeof source.getParams === "function" ? source.getParams() : {};
			const url = source.getLegendUrl(settings.resolution, {
				legend_options: "fontName:Arial;fontAntiAliasing:true;fontColor:0x000033;fontSize:7;dpi:140;wrap:true;wrap_limit:160",
				STYLE: params.STYLES || ""
			});
			if (url) return url;
		}
		if (layer.get("wmsLegend") && source.layerUrl && source.layerNamespace && source.layerName) {
			const url = new URL(source.layerUrl, document.baseURI);
			const params = {
				SERVICE: "WMS", REQUEST: "GetLegendGraphic", FORMAT: "image/png",
				LAYER: source.layerNamespace + ":" + source.layerName,
				SCALE: settings.scale,
				LEGEND_OPTIONS: "fontName:Arial;fontAntiAliasing:true;fontColor:0x000033;fontSize:7;dpi:140;wrap:true;wrap_limit:160"
			};
			// Replace request parameters without losing authentication or other URL options.
			Array.from(url.searchParams.keys()).forEach(key => {
				if (Object.keys(params).includes(key.toUpperCase())) url.searchParams.delete(key);
			});
			Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
			return url.href;
		}
		return null;
	}

	fitLegendText(legend) {
		const titles = Array.from(legend.querySelectorAll("h3"));
		const fitsTwoLines = title => {
			const style = title.ownerDocument.defaultView.getComputedStyle(title);
			return title.getBoundingClientRect().height <= parseFloat(style.lineHeight) * 2 + 1 &&
				title.scrollWidth <= title.clientWidth + 1;
		};
		titles.forEach(title => {
			for (let size = 8; size >= 5; size -= .25) {
				title.style.fontSize = size + "pt";
				if (fitsTwoLines(title)) break;
			}
			if (!fitsTwoLines(title)) {
				throw new Error("A legend title is too long to fit in two readable lines. Shorten the layer title: " + title.textContent);
			}
		});
		// Reduce title text further when the combined legend exceeds its available height.
		while (legend.scrollHeight > legend.clientHeight + 1) {
			let changed = false;
			titles.forEach(title => {
				const size = parseFloat(title.style.fontSize);
				if (size > 5) {
					title.style.fontSize = Math.max(5, size - .25) + "pt";
					changed = true;
				}
			});
			if (!changed) break;
		}
	}

	fitLegendImages(legend) {
		const images = Array.from(legend.querySelectorAll("img"));
		const sizes = images.map(image => {
			image.style.width = "";
			image.style.height = "";
			return image.getBoundingClientRect();
		});
		const resize = factor => images.forEach((image, index) => {
			image.style.width = sizes[index].width * factor + "px";
			image.style.height = sizes[index].height * factor + "px";
		});
		if (!images.length || legend.scrollHeight <= legend.clientHeight) return;
		let low = 0;
		let high = 1;
		// Find the largest common image scale that fits after headings and spacing.
		for (let i = 0; i < 20; i++) {
			const middle = (low + high) / 2;
			resize(middle);
			if (legend.scrollHeight <= legend.clientHeight) low = middle;
			else high = middle;
		}
		if (low <= 0) throw new Error("No space remains for legend images. Shorten the title, hide overlays or choose a larger layout.");
		resize(low);
	}

	async buildPage(popup, s, capture, pageNumber = 1, pageCount = 1) {
		const doc = popup.document;
		// Initialize one document and toolbar; append each fully rendered page in order.
		if (pageNumber === 1) {
			doc.title = s.title || "Print Map";
			doc.head.querySelectorAll("link, style").forEach(element => element.remove());
			const css = this.element(doc, "link", "", undefined, doc.head);
			css.rel = "stylesheet";
			await this.loadResource(css, "application/plugins/Export/print.css", "href", "print stylesheet");
			this.element(doc, "style", "", "@page { size: " + s.page[0] + "mm " + s.page[1] + "mm; margin: 0; }", doc.head);
			doc.body.replaceChildren();
			const toolbar = this.element(doc, "div", "print-toolbar", undefined, doc.body);
			this.element(doc, "p", "", "Use matching paper size/orientation, 100% scale, no margins and no browser headers/footers. Choose Save as PDF for PDF output.", toolbar);
			const button = this.element(doc, "button", "", "Print / Save as PDF", toolbar);
			button.disabled = true;
			button.onclick = () => popup.print();
			this.element(doc, "button", "", "Close", toolbar).onclick = () => popup.close();
		}
		const toolbar = doc.querySelector(".print-toolbar");
		const page = this.element(doc, "main", "print-page", undefined, doc.body);
		page.style.width = s.page[0] + "mm";
		page.style.height = s.page[1] + "mm";
		const mapBox = this.element(doc, "div", "print-map", undefined, page);
		const tasks = [];
		const image = (url, cls, parent, label) => {
			const img = this.element(doc, "img", cls, undefined, parent);
			img.alt = label;
			tasks.push(this.loadResource(img, url, "src", label));
			return img;
		};
		const snapshotBox = this.element(doc, "div", "print-map-snapshot", undefined, mapBox);
		snapshotBox.style.width = s.mapWidth + "mm";
		snapshotBox.style.height = s.mapHeight + "mm";
		capture.canvas.className = "print-map-canvas";
		capture.canvas.setAttribute("aria-label", "Current displayed map");
		snapshotBox.appendChild(doc.adoptNode(capture.canvas));
		this.element(doc, "p", "", capture.warning, toolbar);
		if (s.items.north) {
			const arrow = image("data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 45"><text x="15" y="11" text-anchor="middle" font-size="11">N</text><path d="M15 14 L25 42 L15 35 L5 42 Z" fill="#111"/></svg>'),
				"print-north", snapshotBox, "North");
			arrow.style.transform = "rotate(" + s.rotation + "rad)";
		}
		const sidebar = this.element(doc, "aside", "print-sidebar", undefined, page);
		const main = this.element(doc, "section", "print-box print-legend-box", undefined, sidebar);
		// Use the provincial print mark rather than the application's navigation logo.
		if (s.items.logo) image(this.pcfg.logoUrl || "application/img/prov_marks/BCID_H_RGB_pos.svg", "print-logo", main, "BC logo");
		this.element(doc, "h1", "print-heading", s.title, main);
		const legend = this.element(doc, "div", "print-legend", undefined, main);
		if (s.items.legend) {
			this.element(doc, "h2", "print-heading print-legend-title", "Legend", legend);
			const overlays = capture.layers.filter(layer => layer.get("type") === "overlay").reverse();
			if (!overlays.length) this.element(doc, "p", "", "No visible overlays.", legend);
			overlays.forEach(layer => {
				const title = layer.get("title") || "Untitled layer";
				const url = this.legendUrl(layer, s);
				this.element(doc, "h3", "", title, legend);
				if (url) image(url, "", legend, "Legend for " + title);
				else this.element(doc, "p", "", "Legend unavailable for this layer.", legend);
			});
		}
		const scaleBox = this.element(doc, "div", "print-scale", undefined, main);
		if (s.items.scalebar) {
			const maximum = s.scale * .035;
			const magnitude = Math.pow(10, Math.floor(Math.log10(maximum)));
			const distance = [5, 2, 1].map(value => value * magnitude).find(value => value <= maximum);
			this.element(doc, "div", "", "0 - " + (distance >= 1000 ? distance / 1000 + " km" : distance + " m"), scaleBox);
			this.element(doc, "div", "print-scale-bar", undefined, scaleBox).style.width = distance / s.scale * 1000 + "mm";
		}
		this.element(doc, "div", "", "1 : " + Math.round(s.scale).toLocaleString(), scaleBox);
		if (s.items.disclaimer) this.element(doc, "section", "print-box print-disclaimer",
			this.pcfg.disclaimer || "For reference only. Not for navigation. Verify information with the source data provider.", sidebar);
		this.element(doc, "section", "print-box print-reference",
			(s.datum ? "Datum / note: " + s.datum + "\n" : "") + "Projection: " + s.projection.getCode() +
			"\nPrint created: " + s.createdAt.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) +
			"\nPage " + pageNumber + " of " + pageCount, sidebar);
		if (s.items.keymap) {
			const box = this.element(doc, "section", "print-box", undefined, sidebar);
			this.element(doc, "h2", "print-heading", this.pcfg.keyMapTitle || "Key Map", box);
			image(this.pcfg.keyMapImageUrl, "print-keymap", box, "Key map");
		}
		if (capture.attributions.length) this.element(doc, "div", "print-attribution", capture.attributions.join(" | "), sidebar);
		await Promise.all(tasks);
		await new Promise(resolve => setTimeout(resolve, 50));
		this.fitLegendText(legend);
		this.fitLegendImages(legend);
		if (legend.scrollHeight > legend.clientHeight + 1 || sidebar.scrollHeight > sidebar.clientHeight + 1) {
			throw new Error("Title or legend does not fit. Shorten the title, hide overlays, disable the legend or choose a larger layout.");
		}
		if (pageNumber === pageCount) toolbar.querySelector("button").disabled = false;
	}

	async print() {
		if (this.busy) return;
		let popup;
		try {
			const mapbook = this.mapbookEnabled();
			if (mapbook && !this.mapbookAreas.length) throw new Error("Add at least one print area to the mapbook before exporting.");
			const createdAt = new Date();
			// Snapshot all page settings before rendering; later live-map navigation cannot change the book.
			const pages = (mapbook ? this.mapbookAreas.map(area => this.settings(area)) : [this.settings()])
				.map(settings => Object.assign(settings, { createdAt }));
			popup = window.open("", "_blank");
			if (!popup) throw new Error("Allow popups for this site to open the print preview.");
			popup.document.body.textContent = "Preparing map...";
			this.busy = true;
			this.tabContent.find("input, select, textarea, button").prop("disabled", true);
			for (let index = 0; index < pages.length; index++) {
				if (popup.closed) throw new Error("Print preview was closed.");
				this.field("status").removeClass("text-danger").text("Preparing print page " + (index + 1) + " of " + pages.length + "...");
				const settings = pages[index];
				const capture = this.renderToScale ? await this.captureAtScale(settings) : await this.captureCurrent(settings);
				if (popup.closed) throw new Error("Print preview was closed.");
				await this.buildPage(popup, settings, capture, index + 1, pages.length);
			}
			this.field("status").text("Preview ready. " + (mapbook ? pages.length + " page(s). " : "") + "Use Print / Save as PDF in the new window.");
			popup.focus();
		} catch (error) {
			if (popup && !popup.closed) popup.close();
			this.reportError(error);
		} finally {
			this.busy = false;
			this.tabContent.find("input, select, textarea, button").prop("disabled", false);
			this.field("keymap").prop("disabled", !this.pcfg.keyMapImageUrl);
			this.field("dpi").prop("disabled", !this.renderToScale);
			this.field("scale").prop("disabled", !this.renderToScale);
		}
	}
}
