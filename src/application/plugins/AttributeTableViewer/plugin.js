class AttributeTableViewer {
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "AttributeTableViewer";
		this.displayName = "Attribute Table Viewer";
		this.wizardOption = "true";
		this.version = 1.0;
		this.author = "Stephen Schmuland";
		this.pcfg = getPluginConfig(this.name);
		this.contentFile = "application/plugins/AttributeTableViewer/tab-content.html";
		this.selectedIndices = new Set(); // Persist selection across table rebuilds
		this.pageSize = this.pcfg.pageSize ? this.pcfg.pageSize : 50;
		this.maxTextLength = this.pcfg.maxTextLength ? this.pcfg.maxTextLength : 40;
		this.featureStore = []; //The store that contains the selected features on the map
		this.addPlugin();
		this.toggledLayers;
	}

	/**
	 * Function: refreshActiveLayerTable
	 * @param (object) options
	 * @returns (boolean) true if refreshed, false otherwise
	 * Function to refresh the active attribute table while optionally preserving active filters
	 */
	refreshActiveLayerTable(options = {}) {
		const preserveFilters = options.preserveFilters === true;
		const $activeBtn = $("#ATV-layer-list .ATV-layer-button.active");
		if ($activeBtn.length === 0) return false;

		const priorSearchValue = preserveFilters ? $("#ATV-search-input").val() : "";
		const flaggedWasActive = preserveFilters ? $("#ATV-show-flagged").hasClass("active") : false;

		const layer = $activeBtn.data("layer");
		if (!layer) return false;
		if (!app.map.getLayers().getArray().includes(layer)) return false;

		let editableLayer = false;
		if (app.plugins.LayerEditor && app.plugins.LayerEditor.editableLayer) {
			editableLayer = layer.get("title") === app.plugins.LayerEditor.editableLayer.get("title");
		}

		const features = layer.getSource().getFeatures();
		const layerFields = layer.get("fields");
		this.buildAttributionTable(features, layerFields, editableLayer);

		if (preserveFilters) {
			$("#ATV-search-input").val(priorSearchValue);
			if (flaggedWasActive) {
				$("#ATV-show-flagged").addClass("active");
			} else {
				$("#ATV-show-flagged").removeClass("active");
			}
			$("#ATV-search-input").trigger("keyup");
		}

		return true;
	}

	/**
	 * Function: getConfiguredLayers
	 * @param () none
	 * @returns (array) results
	 * Function that executes the search
	 */
	getConfiguredLayers(selectedLayer) {
		// Clear content of layer list and feature table
		$("#ATV-layer-list").empty();
		$("#ATV-feature-table").html("");

		const toggledTitle = app.plugins.AttributeTableViewer.toggledLayers;
		const activeLayer = selectedLayer || this.activeLayer;

		// Iterate over map layers
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (layer.get("attributeViewer") === true && layer.getVisible() === true) {
				const title = layer.get("title");

				// Create the button
				var appButton = $("<button type='button' class='ATV-layer-button btn btn-outline-secondary toggle-btn' style='margin-right: 4px;'></button>")
					.attr("id", "attribute-table-button-" + title).text(title).data("layer", layer);
				$("#ATV-layer-list").append(appButton);

				// Attach click handler
				appButton.on("click", function () {
					$(".ATV-layer-button").removeClass("active");
					$(this).addClass("active");
					app.plugins.AttributeTableViewer.toggledLayers = title;
					const viewer = app.plugins.AttributeTableViewer;
					// Follow the selected layer when its initially requested features arrive.
					if (viewer.activeLayerSource && viewer.activeLayerLoadHandler) {
						viewer.activeLayerSource.un("featuresloadend", viewer.activeLayerLoadHandler);
					}
					viewer.activeLayer = layer;
					viewer.activeLayerSource = layer.getSource();
					viewer.activeLayerLoadHandler = function() {
						viewer.refreshActiveLayerTable({ preserveFilters: true });
					};
					viewer.activeLayerSource.on("featuresloadend", viewer.activeLayerLoadHandler);

					let editableLayer = false;

					// Check if editable
					for (var i = 0; i < app.config.plugins.length; i++) {
						if (app.config.plugins[i].enabled && (app.config.plugins[i].name == "LayerEditor" || app.config.plugins[i].name == "LayerEditor_v2")) {
							const currentEditable = app.plugins.LayerEditor.editableLayer;
							if (currentEditable && title === currentEditable.get("title")) {
								editableLayer = true;
							}
						}
					}

					if (layer.get("editable") === true) {
						$(".ATV-editing-toolbar").show();
					}

					const layerFields = layer.get("fields");
					const features = layer.getSource().getFeatures();

					app.plugins.AttributeTableViewer.buildAttributionTable(features, layerFields, editableLayer);
				});

				// Auto-click the button if it's the toggled one
				if (layer === activeLayer || (!activeLayer && title === toggledTitle)) {
					appButton.trigger("click");
				}
			}
		});
	}

	/**
	 * Function: highlightFeaturesById
	 * @param (array) features - array of ol.Feature objects to highlight and select
	 * @returns () nothing
	 * Function that highlights and selects features in the attribute table
	 */
	highlightFeaturesById(layerName, features, select) {
		if (!Array.isArray(features)) return;

		const $activeBtn = $("#ATV-layer-list .ATV-layer-button.active");
		if ($activeBtn.length === 0) return;

		const activeLayerTitle = $activeBtn.text();
		if (layerName !== activeLayerTitle) return; // Only proceed if layerName matches the active layer title

		if (select) {
			// Add each feature ID to the selected set
			features.forEach((feature) => {
				highlightFeature(feature, true);
				if (feature && feature.getId) {
					const id = feature.getId();
					if (id !== undefined && id !== null) {
						this.selectedIndices.add(id);
					}
				}
			});

			const layer = app.map
				.getLayers()
				.getArray()
				.find((l) => l.get("title") === activeLayerTitle);
			if (layer) {
				const editableLayer = layer.get("title") === app.plugins.LayerEditor.editableLayer?.get("title");
				const layerAttributes = layer.get("attributes");
				const layerFeatures = layer.getSource().getFeatures();
				const layerFields = layer.get("fields");

				this.buildAttributionTable(layerFeatures, layerFields, editableLayer);
			}
		} else {
			clearHighlightedFeatures();
		}
	}
	/**
	 * Function: buildAttributionTable
	 * @param () features
	 * @param () layerFields
	 * @param () editable
	 * @param () initialPage - optional starting page number (defaults to 1)
	 * Function builds the attribution table from the selected layers features
	 */
	buildAttributionTable(features, layerFields, editable, initialPage = 1) {
		const joinCache = new Map();
		const pageSize = this.pageSize;
		let currentPage = initialPage;
		let filteredFeatures = features.slice();
		let selectedIndices = this.selectedIndices;

		let currentSort = { field: null, ascending: true };

		// --- UTILS ---
		function stripHtml(value) {
			if (value == null) return "";
			return value
				.toString()
				.replace(/<[^>]*>/g, "")
				.trim();
		}

		function normalizeDate(value) {
			if (!value) return "";
			const str = value.toString().trim();
			const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
			return match ? match[1] : str;
		}

		function normalizeValue(value) {
			return normalizeDate(stripHtml(value));
		}

		function parseValueForSort(value) {
			if (!value) return "";
			const num = parseFloat(value);
			if (!isNaN(num)) return num;
			const date = new Date(value);
			if (!isNaN(date.getTime())) return date.getTime();
			return value.toString().toLowerCase();
		}

		// --- FETCH JOINED FEATURE ---
		function fetchJoinedFeature(layerName, targetField, joinValue) {
			const cacheKey = `${layerName}|${targetField}|${joinValue}`;
			if (joinCache.has(cacheKey)) return joinCache.get(cacheKey);

			const fetchPromise = new Promise((resolve) => {
				const joinLayer = app.map
					.getLayers()
					.getArray()
					.find((l) => l.get("title") === layerName);
				if (!joinLayer) return resolve(null);

				const src = joinLayer.getSource();
				const wfsLayerName = src.layerName || src.getParams().LAYERS;
				let url = src instanceof ol.source.TileWMS ? src.getUrls()[0] : src.getUrl();
				if (!url) return resolve(null);
				url = url.replace(/\/ows/gi, "/wfs");

				const params = new URLSearchParams({
					service: "WFS",
					version: "2.0.0",
					request: "GetFeature",
					outputFormat: "application/json",
					typeNames: wfsLayerName,
					srsName: app.map.getView().getProjection().getCode(),
					cql_filter: `${targetField} = '${joinValue}'`,
				});

				fetch(`${url}?${params.toString()}`)
					.then((r) => r.json())
					.then((data) => resolve(data.features?.[0] || null))
					.catch(() => resolve(null));
			});

			joinCache.set(cacheKey, fetchPromise);
			return fetchPromise;
		}

		// --- HELPER: Apply Flagged Filter ---
		function applyFlaggedFilter() {
			if ($("#ATV-show-flagged").hasClass("active")) {
				// Show only rows with flag icons
				$("#ATV-feature-table tbody tr").filter(function () {
					$(this).toggle($(this).find(".ATV-flag-icon").length > 0);
				});
			} else {
				// Show all rows
				$("#ATV-feature-table tbody tr").show();
			}
		}

		// --- RENDER TABLE PAGE ---
		function renderTablePage(page) {
			const start = (page - 1) * pageSize;
			const end = start + pageSize;
			const pageFeatures = filteredFeatures.slice(start, end);
			const searchableFields = layerFields.filter((f) => f.searchable !== false);

			let tableHTML = "<thead><tr>";
			tableHTML += '<th><span id="ATV-selected-count" class="badge text-bg-warning">0</span></th>';
			if (editable) tableHTML += "<th>Edit</th>";

			searchableFields.forEach((field) => {
				const name = field.nameTransform ? field.nameTransform(field.name) : field.name;
				const colKey = field.name;

				// Single toggle icon
				const iconClass = currentSort.field === colKey ? (currentSort.ascending ? "oi-sort-ascending text-primary" : "oi-sort-descending text-primary") : "oi-sort-ascending text-muted";

				tableHTML += `<th style="width:150px; cursor:pointer;" data-sort-field="${colKey}">
				<span>${name} <i class="oi ${iconClass}"></i></span>
			</th>`;
			});

			tableHTML += "</tr></thead><tbody>";

			// Collect promises for flag generation
			const flagPromises = [];

			pageFeatures.forEach((feature, idx) => {
				const featureId = feature.getId();
				const rowClass = selectedIndices.has(featureId) ? "table-primary" : "";
				tableHTML += `<tr data-feature-index="${idx}" class="${rowClass}">`;

				const checked = selectedIndices.has(featureId) ? "checked" : "";
				tableHTML += `<td><input type="checkbox" class="ATV-select-checkbox" data-feature-index="${idx}" ${checked}></td>`;

				if (editable) {
					tableHTML += `<td class="ATV-edit-cell">
					<button type="button" class="btn btn-primary btn-sm ATV-edit-button" data-feature-index="${idx}">
						<span class="oi oi-pencil"></span>
					</button>
				</td>`;
				}

				searchableFields.forEach((field) => {
					let rawValue = feature.values_[field.name];
					if (field.valueTransform) rawValue = field.valueTransform(rawValue, feature);
					const cleanValue = normalizeValue(rawValue);
					tableHTML += `<td title="${cleanValue}">${cleanValue}</td>`;
					
					// Join flag only
					if (editable && field.joinField) {
						$(`#ATV-show-flagged`).show();
						var layerName = field.joinField.layerName;
						var sourceField = field.joinField.sourceField;
						var targetFieldName = field.joinField.targetField; // Field in current layer
						const joinValue = feature.get(targetFieldName);
						if (!joinValue) return;

						const flagPromise = fetchJoinedFeature(layerName, sourceField, joinValue).then((joinedFeature) => {
							const joinedRaw = joinedFeature?.properties[field.name] || "";

							const joinedClean = normalizeValue(joinedRaw).replace(/\s+/g, " ").trim();
							
							if (joinedClean && joinedClean !== cleanValue) {
								const row = $(`#ATV-feature-table tbody tr[data-feature-index='${idx}']`);
								const editCell = row.find(".ATV-edit-cell");
								if (!editCell.find(".ATV-flag-icon").length) {
									editCell.append(`
										<img src="application/plugins/LayerEditor/img/icons-v3/warning.png"
											class="ATV-flag-icon"
											title="Joined value does not match"
											style="width:20px;height:25px;margin-left:5px;">
									`);
								}
							}
						});
						flagPromises.push(flagPromise);
					}
				});

				tableHTML += "</tr>";
			});

			tableHTML += "</tbody>";
			$("#ATV-feature-table").html(tableHTML);

			// Wait for all flags to be generated, then apply filter if active
			Promise.all(flagPromises).then(() => {
				applyFlaggedFilter();
				// Stop spinning when flags are done generating
				$("#ATV-attribute-refresh .oi-loop-circular").removeClass("spinning");
			});

			// --- SORTING ---
			$("#ATV-feature-table th[data-sort-field]")
				.off("click")
				.on("click", function () {
					const field = $(this).data("sort-field");
					if (currentSort.field === field) currentSort.ascending = !currentSort.ascending;
					else {
						currentSort.field = field;
						currentSort.ascending = true;
					}

					filteredFeatures.sort((a, b) => {
						const va = parseValueForSort(a.values_[field]);
						const vb = parseValueForSort(b.values_[field]);
						if (va < vb) return currentSort.ascending ? -1 : 1;
						if (va > vb) return currentSort.ascending ? 1 : -1;
						return 0;
					});

					renderTablePage(currentPage);
					renderPagination();
				});

			// --- CHECKBOX ---
			$("#ATV-feature-table .ATV-select-checkbox")
				.off("click")
				.on("click", function (e) {
					e.stopPropagation();
					const idx = $(this).data("feature-index");
					const feature = pageFeatures[idx];
					const row = $(this).closest("tr");
					if (this.checked) {
						//Add to feature store
						app.plugins.AttributeTableViewer.featureStore.push(feature);
						row.addClass("table-primary");
						selectedIndices.add(feature.getId());
						highlightFeature(feature, true);
					} else {
						row.removeClass("table-primary");
						selectedIndices.delete(feature.getId());
						clearHighlightedFeatures(feature);
						//Remove from feature store
						const featureIndex = app.plugins.AttributeTableViewer.featureStore.indexOf(feature);
						if (featureIndex > -1) {
							app.plugins.AttributeTableViewer.featureStore.splice(featureIndex, 1);
						}
					}
					$("#ATV-selected-count").text(selectedIndices.size);
				});

			// --- EDIT BUTTON ---
			if (editable) {
				$(".ATV-edit-button")
					.off("click")
					.on("click", function () {
						if (!$(".le-edit-btn[data-action=modify]").hasClass("active")) {
							$(".le-edit-btn[data-action=modify]").trigger("click");
						}
						const feature = pageFeatures[$(this).data("feature-index")];
						const editableLayerSource = app.plugins.LayerEditor.editableLayer?.getSource?.();
						const featureId = feature && feature.getId ? feature.getId() : null;
						let featureForEditor = feature;

						if (editableLayerSource && featureId !== null && featureId !== undefined && editableLayerSource.getFeatureById) {
							const sourceFeature = editableLayerSource.getFeatureById(featureId);
							if (sourceFeature) {
								featureForEditor = sourceFeature;
							}
						}

						let featureForZoom = featureForEditor;
						const geometry = featureForEditor?.getGeometry ? featureForEditor.getGeometry() : null;
						if (geometry) {
							const geoJsonLikeFeature = {
								type: "Feature",
								geometry: {
									type: geometry.getType(),
									coordinates: geometry.getCoordinates(),
								},
								properties: featureForEditor.getProperties ? featureForEditor.getProperties() : {},
							};
							const olZoomFeature = convertToOpenLayersFeature("GeoJSON", geoJsonLikeFeature);
							if (olZoomFeature) {
								if (featureId !== null && featureId !== undefined && olZoomFeature.setId) {
									olZoomFeature.setId(featureId);
								}
								featureForZoom = olZoomFeature;
							}
						}

						zoomToFeature(featureForZoom);
						activateSidebarTab(app.plugins.LayerEditor.tabNav);
						app.plugins.LayerEditor.populateFeatureEditorSelector([featureForEditor]);
					});
			}

			$("#ATV-selected-count").text(selectedIndices.size);
		}

		// --- PAGINATION ---
		function renderPagination() {
			const totalPages = Math.max(1, Math.ceil(filteredFeatures.length / pageSize));
			$("#ATV-pagination-info").text(`${currentPage} of ${totalPages}`);

			$("#ATV-pagination-prev")
				.prop("disabled", currentPage <= 1)
				.off("click")
				.on("click", () => {
				if (currentPage > 1) {
					currentPage--;
					// Start spinning if flagged filter is active
					if ($("#ATV-show-flagged").hasClass("active")) {
						$("#ATV-attribute-refresh .oi-loop-circular").addClass("spinning");
					}
					renderTablePage(currentPage);
					renderPagination();
				}
			});

		$("#ATV-pagination-next")
			.prop("disabled", currentPage >= totalPages)
			.off("click")
			.on("click", () => {
				if (currentPage < totalPages) {
					currentPage++;
					// Start spinning if flagged filter is active
					if ($("#ATV-show-flagged").hasClass("active")) {
						$("#ATV-attribute-refresh .oi-loop-circular").addClass("spinning");
					}
					renderTablePage(currentPage);
					renderPagination();
				}
				});
		}

		// --- FILTER ---
		function applyFilter() {
			const filter = $("#ATV-search-input").val().toLowerCase();
			filteredFeatures = !filter
				? features.slice()
				: features.filter((feature) =>
						layerFields.some((field) => {
							if (field.searchable === false) return false;
							let v = feature.values_[field.name];
							if (field.valueTransform) v = field.valueTransform(v, feature);
							return normalizeValue(v).toLowerCase().includes(filter);
						}),
					);
			currentPage = 1;
			renderTablePage(currentPage);
			renderPagination();
		}

		// --- INITIAL RENDER ---
		renderTablePage(currentPage);
		renderPagination();
		$("#ATV-search-input").off("keyup").on("keyup", applyFilter);
		$("#ATV-show-selected").on("click", () => {
			filteredFeatures = features.filter((f) => selectedIndices.has(f.getId()));
			currentPage = 1;
			renderTablePage(currentPage);
			renderPagination();
		});
	}


	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin
	 */

	addPlugin() {
		// Load the floating window template
		$.ajax({
			url: this.contentFile,
			cache: false,
			dataType: "html",
		})
			.done(function (content) {
				//Set CSS for map to accomidate for bottom bar
				$("#map").css("height", "98%");

				//Show bottom bar expander
				$("#bottom-bar-expander").show();
				

				// Append the template to the body
				$("#bottom-bar").append(content);

				app.plugins.AttributeTableViewer.getConfiguredLayers();

				$("#ATV-feature-table")
					.off("change", ".ATV-select-checkbox")
					.on("change", ".ATV-select-checkbox", function (e) {
						trackAnalyticsEvent(app.plugins.AttributeTableViewer.name, "Attribute Table Viewer Opened", null, null);
						e.stopPropagation();
						e.stopImmediatePropagation(); // 🔥 important

						const idx = $(this).data("feature-index");
						const feature = pageFeatures[idx];
						const row = $(this).closest("tr");

						if (this.checked) {
							row.addClass("table-primary");
							selectedIndices.add(feature.getId());
							highlightFeature(feature, true);
						} else {
							row.removeClass("table-primary");
							selectedIndices.delete(feature.getId());
							clearHighlightedFeatures(feature);
						}

						$("#ATV-selected-count").text(selectedIndices.size);
					});

				// Add event listener for the search input
				$("#ATV-search-input").on("keyup", function () {
					var filter = $(this).val().toLowerCase();
					$("#ATV-feature-table tbody tr").filter(function () {
						$(this).toggle($(this).text().toLowerCase().indexOf(filter) > -1);
					});
				});

				// Add event listener for the clear search button
				$("#ATV-search-clear-btn").on("click", function () {
					//clear the selection
					app.plugins.AttributeTableViewer.selectedIndices.clear();
					$("#ATV-search-input").val("");
					$("#ATV-search-input").trigger("keyup"); // Triggers the filter logic
				});

				// Add event listener for the attribute table refresh button
				$("#ATV-attribute-refresh").on("click", function () {
					$("#ATV-search-input").val("");
					// Clear all selected checkboxes across all pages
					app.plugins.AttributeTableViewer.selectedIndices.clear();
					app.plugins.AttributeTableViewer.refreshActiveLayerTable({ preserveFilters: false });
				});

				// Toggle active state for Show Flagged button
				$("#ATV-show-flagged").on("click", function () {
					$(this).toggleClass("active");
				
				if ($(this).hasClass("active")) {
					// Button is now active - start spinning
					// The actual filtering will happen after flags are generated in renderTablePage
					$("#ATV-attribute-refresh .oi-loop-circular").addClass("spinning");
					
					// Trigger table filtering by showing/hiding rows
					$("#ATV-feature-table tbody tr").filter(function () {
						$(this).toggle($(this).find(".ATV-flag-icon").length > 0);
					});
					
					// Stop spinning after a brief moment (flags should already be generated)
					setTimeout(function() {
						$("#ATV-attribute-refresh .oi-loop-circular").removeClass("spinning");
					}, 300);
				} else {
					// Button is now inactive - reload the current page data
					// Get current page number from pagination info
					var paginationText = $("#ATV-pagination-info").text();
					var currentPageNum = 1;
					if (paginationText) {
						var match = paginationText.match(/^(\d+)\s+of/);
						if (match) {
							currentPageNum = parseInt(match[1], 10);
						}
					}
					
					var $activeBtn = $("#ATV-layer-list .ATV-layer-button.active");
					if ($activeBtn.length > 0) {
						var layerTitle = $activeBtn.text();
						var layer = app.map
							.getLayers()
							.getArray()
							.find(function (l) {
								return l.get("title") === layerTitle;
							});
						if (layer) {
							var editableLayer = false;
							if (layer.get("title") === app.plugins.LayerEditor.editableLayer.get("title")) {
								editableLayer = true;
							}
							var features = layer.getSource().getFeatures();
							var layerFields = layer.get("fields");
							app.plugins.AttributeTableViewer.buildAttributionTable(features, layerFields, editableLayer, currentPageNum);
						}
					}
				}
			});

			// Log success
			logger("INFO", app.plugins.AttributeTableViewer.name + ": Plugin successfully loaded");
		})
		.fail(function (jqxhr, textStatus, errorThrown) {
			logger("ERROR", app.plugins.AttributeTableViewer.name + ": Could not load template - " + errorThrown);
		});
		$(document).on("click", ".ATV-layer-button", function () {
			if ($(this).hasClass("active")) {
				//clear ATV-feature-table
			} else {
				//clear ATV-feature-table
				$("#ATV-feature-table").html("");
				$(".ATV-editing-toolbar").hide();
				//clear ATV-pagination

				//disable ATV-pagination-controls
				$("#ATV-pagination-prev").prop("disabled", true);
				$("#ATV-pagination-next").prop("disabled", true);
				//Reset ATV-pagination-info
				$("#ATV-pagination-info").text("1 of 1");
				$("#ATV-pagination").remove();
				//$(this).addClass("active");
			}
		});
	}
}
