class LayerController {

	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "LayerController";
		this.displayName = "Layer Controller";
		this.wizardOption = "true";
		this.version = 1.0;
		this.author = "Volker Schunicht";
		this.pcfg = getPluginConfig(this.name);
		this.tabName = (this.pcfg.tabName) ? this.pcfg.tabName : "Layers";
		this.tabContentFile = "application/plugins/LayerController/tab-content.html";
		this.layerEditorContentFile = "application/plugins/LayerController/layer-editor.html"
		this.layerDownloaderContentFile = "application/plugins/LayerController/downloader.html"
		this.tabNav; // jQuery element
		this.tabContent // jQuery element
		this.searchTimer;
		this.getCapabilitiesCache = [];
		this.getCapabilitiesCacheTimestamps = {};
		this.addableLayerStore = [];
		this.urlAddableLayerStore = [];
		this.selectedAddableLayerIndex = null;
		this.maxCacheAttempts = 2;
		this.searchForLayersIsWorking = false;
		this.layerAdderLoadingCount = 0;
		this.groups = new Set(); // Used to store the groups and keep track of which groups have been added to the sidebar
		this.showLayerGrouping = false; // Used to determine if overlay layer grouping should be shown
		this.addPlugin();
	}

	/**
	 * Function getISOdateString
	 * @param (d) Date
	 * @returns (string) string version of date
	 * Function formats date into YYYY-MM-DD 2021-10-13T18:39:08Z
	 */
	 getISOdateString(d) {
		let ye = new Intl.DateTimeFormat('en', { year: 'numeric' }).format(d);
		let mo = new Intl.DateTimeFormat('en', { month: '2-digit' }).format(d);
		let da = new Intl.DateTimeFormat('en', { day: '2-digit' }).format(d);
		return `${ye}-${mo}-${da}`;
	}

	// Identify a configured source in the capabilities cache.
	getAdditionalSourceCacheKey(source) {
		return source.cacheKey || source.url;
	}

	// Infer a supported service type from an absolute URL, or return null.
	getUrlServiceType(value) {
		var serviceType = null;
		var url = new URL(value.trim());
		if (/\/sharing\/rest\/search\/?$/i.test(url.pathname)) return "ArcGISOnline";
		if (/\/(?:MapServer|FeatureServer)\/\d+(?:\/query)?\/?$/i.test(url.pathname)) return "ArcGIS";
		url.searchParams.forEach(function(value, key) {
			if (key.toLowerCase() === "service" && /^(wms|wfs)$/i.test(value)) serviceType = value.toUpperCase();
		});
		return serviceType;
	}

	// Strip operation-specific parameters but retain vendor parameters and access tokens.
	getServiceUrl(value) {
		var url = new URL(value.trim());
		if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
			throw new Error("Enter an HTTP or HTTPS service URL without embedded login credentials.");
		}
		var serviceType = this.getUrlServiceType(value);
		var isArcGIS = serviceType === "ArcGIS";
		if (isArcGIS) url.pathname = url.pathname.replace(/\/query\/?$/i, "").replace(/\/+$/, "");
		if (serviceType === "ArcGISOnline") url.pathname = url.pathname.replace(/\/+$/, "");
		Array.from(url.searchParams.keys()).forEach(function(key) {
			if (/^(service|request|version|layers|styles|typenames?|outputformat|srsname|crs|srs|bbox|width|height|format|count|maxfeatures|startindex)$/i.test(key)
				|| (isArcGIS && /^(f|where|outfields|objectids|time|gdbversion|historicmoment|returngeometry|outsr|insr|geometry|geometrytype|spatialrel|resultoffset|resultrecordcount|returncountonly|returnidsonly)$/i.test(key))
				|| (serviceType === "ArcGISOnline" && /^(q|f|start|num|filter|sortfield|sortorder|displaysublayers|displayhighlights|displayserviceproperties)$/i.test(key))) {
				url.searchParams.delete(key);
			}
		});
		url.hash = "";
		return url.href;
	}

	// Discover an ArcGIS Online organization and load its matching catalogue layers.
	connectUrlSearchSource(serviceUrl, originalUrl) {
		var controller = this;
		var portalUrl = new URL(serviceUrl);
		portalUrl.pathname = portalUrl.pathname.replace(/\/search$/i, "/portals/self");
		$.ajax({
			url: portalUrl.href, type: "GET", dataType: "json", data: { f: "json" }, timeout: 20000
		}).done(function(portal) {
			try {
				if (portal.error) throw new Error(portal.error.message || "Unable to read the ArcGIS portal.");
				if (!portal.id) throw new Error("The portal did not identify an organization to search.");
				var source = {
					name: "ArcGIS Online: " + (portal.name || new URL(serviceUrl).host),
					url: serviceUrl,
					type: "arcgis-online-search",
					// Limit discovery to this organization and service types the adder can consume.
					queryPrefix: "orgid:" + portal.id + ' AND (type:"Map Service" OR type:"Feature Service" OR type:"Image Service")',
					params: { displaySublayers: true, displayServiceProperties: true },
					urlAdded: true
				};
				var queryKeys = { filter: "filter", sortfield: "sortField", sortorder: "sortOrder" };
				new URL(originalUrl.trim()).searchParams.forEach(function(value, key) {
					if (key.toLowerCase() === "q" && value.trim()) source.queryPrefix += " AND (" + value + ")";
					if (queryKeys[key.toLowerCase()]) source.params[queryKeys[key.toLowerCase()]] = value;
				});
				// Search URL-added catalogues independently of the configured Browse Layers sources.
				controller.fetchArcGISOnlineSearchResults(source, null, function(layers, error) {
					$("#lc-connect-service-btn").prop("disabled", false);
					$("#lc-service-status").toggleClass("text-danger", !!error).text(error
						? "Unable to search the catalogue. " + error
						: layers.length + " catalogue layers available. Use Add beside a layer.");
					if (!error) {
						controller.clearAddableLayerSelection();
						controller.urlAddableLayerStore = layers;
						controller.renderAddableLayers(true, "url");
					}
				});
			} catch (error) {
				logger("ERROR", controller.name + ": Unable to connect catalogue - " + error.message);
				$("#lc-service-status").addClass("text-danger").text(error.message);
				$("#lc-connect-service-btn").prop("disabled", false);
			}
		}).fail(function(jqXHR, textStatus) {
			var message = controller.getServiceRequestError(jqXHR, textStatus);
			logger("ERROR", controller.name + ": Catalogue connection failed - " + message);
			$("#lc-service-status").addClass("text-danger").text("Unable to connect to the catalogue. " + message);
			$("#lc-connect-service-btn").prop("disabled", false);
		});
	}

	// Turn ArcGIS feature-layer metadata and supplied filters into an adder descriptor.
	readArcGISUrlLayer(response, serviceUrl, originalUrl) {
		if (response.error) throw new Error(response.error.message || "The ArcGIS service returned an error.");
		if (response.type !== "Feature Layer" || !response.geometryType) {
			throw new Error("Enter an ArcGIS MapServer or FeatureServer layer URL, optionally ending in /query.");
		}
		var url = new URL(serviceUrl);
		var query = {};
		// Retain the supplied query's feature filters, but negotiate geometry and projection for the map.
		var queryKeys = { where: "where", outfields: "outFields", objectids: "objectIds", time: "time", gdbversion: "gdbVersion", historicmoment: "historicMoment" };
		new URL(originalUrl.trim()).searchParams.forEach(function(value, key) {
			if (queryKeys[key.toLowerCase()]) query[queryKeys[key.toLowerCase()]] = value;
		});
		return [{
			Name: String(response.id),
			Title: response.name || "ArcGIS layer " + response.id,
			Abstract: this.stripHtml(response.description),
			sourceUrl: serviceUrl,
			sourceName: "ArcGIS: " + url.host + url.pathname,
			layerAdderType: "vectorArcGISFeature",
			layerId: String(response.id),
			geometryType: response.geometryType,
			arcgisQuery: query,
			withCredentials: false
		}];
	}

	// Explain HTTP, timeout, and browser-access failures to the service URL user.
	getServiceRequestError(jqXHR, textStatus) {
		if (!jqXHR.status) {
			return (textStatus === "timeout" ? "The service request timed out." : "The browser could not access the service.")
				+ " Check the URL, HTTPS, and the server's availability and CORS/access settings.";
		}
		var status = "HTTP " + jqXHR.status + (jqXHR.statusText ? " " + jqXHR.statusText : "");
		if (jqXHR.status >= 500) return status + ". The remote service is unavailable. Try again later or use an available service endpoint.";
		if (jqXHR.responseJSON && jqXHR.responseJSON.error) return status + ". " + jqXHR.responseJSON.error.message;
		return status + ". Check the URL, service type, HTTPS, and the server's CORS/access settings.";
	}

	// Parse WMS or WFS capabilities into selectable layer descriptors.
	readUrlServiceLayers(xml, serviceUrl, serviceType) {
		var root = xml.documentElement;
		var descriptors = [];
		var parsedUrl = new URL(serviceUrl);
		var sourceName = serviceType + ": " + parsedUrl.host + parsedUrl.pathname;
		if (serviceType === "WMS") {
			if (!root || !/^(WMS_Capabilities|WMT_MS_Capabilities)$/.test(root.localName)) {
				throw new Error("The URL did not return WMS capabilities.");
			}
			var capabilities = new ol.format.WMSCapabilities().read(xml);
			var visit = function(layer) {
				if (layer.Name) descriptors.push(Object.assign({}, layer, {
					serviceVersion: capabilities.version,
					sourceUrl: serviceUrl,
					sourceName: sourceName,
					withCredentials: false
				}));
				(layer.Layer || []).forEach(visit);
			};
			if (capabilities.Capability && capabilities.Capability.Layer) visit(capabilities.Capability.Layer);
		} else {
			if (!root || root.localName !== "WFS_Capabilities") {
				throw new Error("The URL did not return WFS capabilities.");
			}
			var version = root.getAttribute("version");
			if (!["1.0.0", "1.1.0", "2.0.0"].includes(version)) {
				throw new Error("Unsupported WFS version: " + version);
			}
			var text = function(node, name) {
				var child = Array.from(node.children).find(function(item) { return item.localName === name; });
				return child ? child.textContent.trim() : "";
			};
			// Prefer advertised GeoJSON, otherwise use the version's native GML response.
			var operation = Array.from(root.getElementsByTagNameNS("*", "Operation")).find(function(node) {
				return node.getAttribute("name") === "GetFeature";
			});
			var outputParameter = operation && Array.from(operation.getElementsByTagNameNS("*", "Parameter")).find(function(node) {
				return (node.getAttribute("name") || "").toLowerCase() === "outputformat";
			});
			var formats = outputParameter ? Array.from(outputParameter.getElementsByTagNameNS("*", "Value")).map(function(node) {
				return node.textContent.trim();
			}) : [];
			Array.from(root.getElementsByTagNameNS("*", "FeatureType")).forEach(function(featureType) {
				var name = text(featureType, "Name");
				var crs = text(featureType, "DefaultCRS") || text(featureType, "DefaultSRS") || text(featureType, "SRS");
				if (!name || !ol.proj.get(crs)) {
					throw new Error("A WFS layer has a missing name or unsupported default coordinate system: " + (crs || "unspecified"));
				}
				var layerFormats = Array.from(featureType.getElementsByTagNameNS("*", "Format")).map(function(node) {
					return node.textContent.trim();
				}).concat(formats);
				descriptors.push({
					Name: name,
					Title: text(featureType, "Title") || name,
					Abstract: text(featureType, "Abstract"),
					sourceUrl: serviceUrl,
					sourceName: sourceName,
					layerAdderType: "vectorWFS",
					serviceVersion: version,
					wfsSrsName: crs,
					wfsOutputFormat: layerFormats.find(function(format) { return /^(application\/json|json)$/i.test(format); })
						|| layerFormats.find(function(format) { return /json/i.test(format); }),
					withCredentials: false
				});
			});
		}
		if (!descriptors.length) throw new Error("The service did not advertise any layers.");
		return descriptors;
	}

	// Validate the service form, discover its layers, and update the URL results.
	connectUrlService() {
		var controller = this;
		var status = $("#lc-service-status").removeClass("text-danger");
		var serviceUrl;
		var serviceType;
		try {
			var value = $("#lc-service-url").val();
			serviceUrl = this.getServiceUrl(value);
			// Read SERVICE before normalization, including pasted/autofilled URLs that emitted no input event.
			serviceType = this.getUrlServiceType(value) || $("#lc-service-type").val();
			$("#lc-service-type").val(serviceType);
		} catch (error) {
			status.addClass("text-danger").text("Invalid service URL. " + error.message);
			return;
		}
		$("#lc-connect-service-btn").prop("disabled", true);
		status.text("Loading service layers...");
		// Do not leave results from a previous service under a new connection error.
		this.clearAddableLayerSelection();
		this.urlAddableLayerStore = [];
		$("#lc-url-matching-layers, #lc-url-layer-results-status").empty();
		if (serviceType === "ArcGISOnline") {
			this.connectUrlSearchSource(serviceUrl, value);
			return;
		}
		$.ajax({
			url: serviceUrl,
			type: "GET",
			dataType: serviceType === "ArcGIS" ? "json" : "xml",
			timeout: 20000,
			data: serviceType === "ArcGIS" ? { f: "json" } : { SERVICE: serviceType, REQUEST: "GetCapabilities" }
		}).done(function(response) {
			try {
				var layers = serviceType === "ArcGIS" ? controller.readArcGISUrlLayer(response, serviceUrl, value)
					: controller.readUrlServiceLayers(response, serviceUrl, serviceType);
				controller.clearAddableLayerSelection();
				controller.urlAddableLayerStore = layers;
				controller.renderAddableLayers(true, "url");
				status.text(layers.length + " service layers available. Use Add beside a layer to display it.");
			} catch (error) {
				logger("ERROR", controller.name + ": Unable to read service layers - " + error.message);
				status.addClass("text-danger").text(error.message);
			}
		}).fail(function(jqXHR, textStatus) {
			var message = controller.getServiceRequestError(jqXHR, textStatus);
			logger("ERROR", controller.name + ": Service connection failed - " + message);
			status.addClass("text-danger").text("Unable to connect to the service. " + message);
		}).always(function() {
			$("#lc-connect-service-btn").prop("disabled", false);
		});
	}

	// Build a WFS vector overlay that loads features for each requested extent.
	createWFSOverlayLayer(selectedLayer) {
		var version = selectedLayer.serviceVersion;
		var format = selectedLayer.wfsOutputFormat ? new ol.format.GeoJSON() : new ol.format.WFS({ version: version });
		var source = new ol.source.Vector({
			format: format,
			strategy: ol.loadingstrategy.bbox,
			loader: function(extent, resolution, projection, success, failure) {
				var vectorSource = this;
				var fail = function(message) {
					vectorSource.removeLoadedExtent(extent);
					logger("ERROR", "LayerController: WFS feature request failed - " + message);
					failure();
				};
				var srsName = selectedLayer.wfsSrsName;
				var bbox = ol.proj.transformExtent(extent, projection, srsName);
				// WFS 1.0 uses x/y; newer versions follow the advertised CRS axis order.
				if (version !== "1.0.0" && ol.proj.get(srsName).getAxisOrientation().substring(0, 2) === "ne") {
					bbox = [bbox[1], bbox[0], bbox[3], bbox[2]];
				}
				var params = {
					service: "WFS", request: "GetFeature", version: version,
					srsName: srsName, bbox: bbox.join(",") + "," + srsName
				};
				params[version === "2.0.0" ? "typeNames" : "typeName"] = selectedLayer.Name;
				if (selectedLayer.wfsOutputFormat) params.outputFormat = selectedLayer.wfsOutputFormat;
				$.ajax({
					url: selectedLayer.sourceUrl, type: "GET", data: params,
					dataType: selectedLayer.wfsOutputFormat ? "json" : "xml", timeout: 20000
				}).done(function(response) {
					try {
						if (response.documentElement && /Exception/.test(response.documentElement.localName)) {
							throw new Error("The service returned an exception.");
						}
						var features = format.readFeatures(response, { dataProjection: srsName, featureProjection: projection });
						vectorSource.addFeatures(features);
						success(features);
					} catch (error) {
						fail(error.message);
					}
				}).fail(function(jqXHR, textStatus) { fail(textStatus); });
			}
		});
		source.layerName = selectedLayer.Name;
		var layer = new ol.layer.Vector({
			title: selectedLayer.Title, type: "overlay", visible: true, source: source,
			layerAdderDescriptor: this.getPersistableLayerDescriptor(selectedLayer)
		});
		return layer;
	}

	// Extract plain text from catalogue descriptions that may contain HTML.
	stripHtml(value) {
		return $("<div></div>").html(value || "").text().trim();
	}

	// Resolve a catalogue item's supported ArcGIS endpoint and sublayer identifiers.
	getArcGISServiceInfo(item) {
		var rawUrl = (item && item.url) ? item.url.trim() : "";
		if (!rawUrl) return null;

		var mapLayerMatch = rawUrl.match(/^(.*\/MapServer)\/(\d+)\/?$/i);
		if (mapLayerMatch) {
			return {
				name: mapLayerMatch[2],
				url: mapLayerMatch[1],
				layerAdderType: "imageArcGISRest",
				layerId: mapLayerMatch[2],
				layerIds: [mapLayerMatch[2]]
			};
		}

		if (/\/ImageServer\/?$/i.test(rawUrl)) {
			return {
				name: item.id || item.title,
				url: rawUrl.replace(/\/+$/, ""),
				layerAdderType: "imageArcGISRest",
				layerId: null,
				layerIds: []
			};
		}

		var mapServiceMatch = rawUrl.match(/^(.*\/MapServer)\/?$/i);
		if (mapServiceMatch) {
			var mapLayerIds = [];
			if (item.sublayers && item.sublayers.length > 0) {
				mapLayerIds = item.sublayers.map(function(sublayer) { return String(sublayer.id); });
			}
			return {
				name: item.id || item.title,
				url: mapServiceMatch[1],
				layerAdderType: "imageArcGISRest",
				layerId: null,
				layerIds: mapLayerIds
			};
		}

		var featureLayerMatch = rawUrl.match(/^(.*\/FeatureServer)\/(\d+)\/?$/i);
		if (featureLayerMatch) {
			return {
				name: featureLayerMatch[2],
				url: featureLayerMatch[1] + "/" + featureLayerMatch[2],
				layerAdderType: "vectorArcGISFeature",
				layerId: featureLayerMatch[2],
				layerIds: [featureLayerMatch[2]],
				geometryType: (item.sublayers && item.sublayers[0]) ? item.sublayers[0].geometryType : null
			};
		}

		var featureServiceMatch = rawUrl.match(/^(.*\/FeatureServer)\/?$/i);
		if (featureServiceMatch && item.sublayers && item.sublayers.length > 0) {
			var sublayerId = String(item.sublayers[0].id);
			return {
				name: sublayerId,
				url: featureServiceMatch[1] + "/" + sublayerId,
				layerAdderType: "vectorArcGISFeature",
				layerId: sublayerId,
				layerIds: [sublayerId],
				geometryType: item.sublayers[0].geometryType || null
			};
		}

		return null;
	}

	// Convert an ArcGIS catalogue item into the common adder descriptor.
	normalizeArcGISHubResult(source, item) {
		var serviceInfo = this.getArcGISServiceInfo(item);
		if (!serviceInfo) return null;

		return {
			Name: serviceInfo.name,
			Title: item.title,
			Abstract: item.snippet || this.stripHtml(item.description),
			KeywordList: item.tags || [],
			MetadataURL: item.url ? [{ OnlineResource: item.url }] : [],
			sourceName: source.name,
			sourceGrouping: source.grouping,
			sourceUrl: serviceInfo.url,
			sourceType: source.type,
			withCredentials: (source.withCredentials) ? source.withCredentials : false,
			layerAdderType: serviceInfo.layerAdderType,
			layerType: item.type,
			serviceUrl: item.url,
			layerId: serviceInfo.layerId,
			layerIds: serviceInfo.layerIds,
			geometryType: serviceInfo.geometryType,
			sublayers: item.sublayers || []
		};
	}

	// Combine configured catalogue constraints with the user's search term.
	buildArcGISOnlineSearchParams(source, searchTerm) {
		var params = $.extend({}, source.params || {});
		var queryParts = [];

		if (source.queryPrefix) queryParts.push(source.queryPrefix);
		if (searchTerm) queryParts.push(searchTerm);

		params.q = source.urlAdded ? queryParts.map(function(part) { return "(" + part + ")"; }).join(" AND ") : queryParts.join(" ");
		if (typeof params.start === "undefined") params.start = 1;
		if (typeof params.num === "undefined") params.num = 100;
		if (typeof params.f === "undefined") params.f = "json";

		return params;
	}

	// Fetch all catalogue result pages and report normalized layers or an error.
	fetchArcGISOnlineSearchResults(source, searchTerm, callback) {
		var allMatchedLayers = [];
		var requestPage = function(start) {
			var requestParams = app.plugins.LayerController.buildArcGISOnlineSearchParams(source, searchTerm);
			requestParams.start = start;

			$.ajax({
				type: "GET",
				dataType: "json",
				url: source.url,
				data: requestParams,
				timeout: 20000
			})
			.done(function(response) {
				if (!response || response.error || !Array.isArray(response.results)) {
					var message = response && response.error ? response.error.message : "The catalogue did not return search results.";
					logger("ERROR", app.plugins.LayerController.name + ": Catalogue search failed - " + message);
					callback([], source.name + ": " + message);
					return;
				}
				var matchedLayers = [];
				if (response && response.results && response.results.length > 0) {
					matchedLayers = response.results.map(function(item) {
						return app.plugins.LayerController.normalizeArcGISHubResult(source, item);
					}).filter(function(item) {
						return item !== null;
					});
				}

				$.merge(allMatchedLayers, matchedLayers);

				if (response.nextStart > start) {
					requestPage(response.nextStart);
					return;
				}

				callback(allMatchedLayers);
			})
			.fail(function(jqXHR, textStatus) {
				var message = app.plugins.LayerController.getServiceRequestError(jqXHR, textStatus);
				logger("ERROR", app.plugins.LayerController.name + ": Error searching " + source.name + " - " + message);
				callback([], source.name + ": " + message);
			});
		};

		requestPage(1);
	}

	// Create an ArcGIS image overlay, restricted to advertised sublayers when present.
	createArcGISRestOverlayLayer(selectedLayer) {
		var params = {};
		if (selectedLayer.layerIds && selectedLayer.layerIds.length > 0) {
			params.layers = "show:" + selectedLayer.layerIds.join(",");
		}

		var layer = new ol.layer.Image({
			title: selectedLayer.Title,
			type: "overlay",
			visible: true,
			withCredentials: selectedLayer.withCredentials,
			// Retain the catalogue identity, including individual MapServer sublayers.
			layerAdderDescriptor: this.getPersistableLayerDescriptor(selectedLayer),
			source: new ol.source.ImageArcGISRest({
				url: selectedLayer.sourceUrl,
				params: params,
				ratio: 1
			})
		});

		if (selectedLayer.MetadataURL) layer.set("metadataUrls", selectedLayer.MetadataURL);
		return layer;
	}

	// Create an ArcGIS feature overlay with extent-based loading and query filters.
	createArcGISFeatureOverlayLayer(selectedLayer) {
		var queryUrl = new URL(selectedLayer.sourceUrl, window.location.href);
		queryUrl.pathname = queryUrl.pathname.replace(/\/+$/, "") + "/query";
		var vectorSource = new ol.source.Vector({
			format: new ol.format.GeoJSON(),
			strategy: ol.loadingstrategy.bbox,
			loader: function(extent, resolution, projection, success, failure) {
				var projectionCode = (projection && typeof projection.getCode === "function") ? projection.getCode() : app.map.getView().getProjection().getCode();
				var sr = parseInt(String(projectionCode).split(":")[1], 10) || 3857;
				var vectorSourceRef = this;

				var fail = function(message) {
					vectorSourceRef.removeLoadedExtent(extent);
					logger("ERROR", "LayerController: ArcGIS feature request failed - " + message);
					if (typeof failure === "function") failure();
				};

				$.ajax({
					type: "GET",
					url: queryUrl.href,
					dataType: "json",
					timeout: 20000,
					xhrFields: {
						withCredentials: selectedLayer.withCredentials
					},
					data: $.extend({
						where: "1=1",
						outFields: "*"
					}, selectedLayer.arcgisQuery || {}, {
						f: "geojson",
						returnGeometry: true,
						outSR: sr,
						inSR: sr,
						geometry: extent.join(","),
						geometryType: "esriGeometryEnvelope",
						spatialRel: "esriSpatialRelIntersects"
					})
				})
				.done(function(response) {
					try {
						if (response.error) throw new Error(response.error.message || "The service returned an error.");
						if (response.type !== "FeatureCollection") throw new Error("The service did not return GeoJSON features.");
						var features = vectorSourceRef.getFormat().readFeatures(response, {
							dataProjection: projectionCode,
							featureProjection: projectionCode
						});
						vectorSourceRef.addFeatures(features);
						if (typeof success === "function") success(features);
					} catch (error) {
						fail(error.message);
					}
				})
				.fail(function(jqXHR, textStatus) {
					fail(app.plugins.LayerController.getServiceRequestError(jqXHR, textStatus));
				});
			}
		});

		var layer = new ol.layer.Vector({
			title: selectedLayer.Title,
			type: "overlay",
			visible: true,
			withCredentials: selectedLayer.withCredentials,
			source: vectorSource,
			layerAdderDescriptor: this.getPersistableLayerDescriptor(selectedLayer)
		});

		if (selectedLayer.MetadataURL) layer.set("metadataUrls", selectedLayer.MetadataURL);
		return layer;
	}

	// Dispatch a descriptor to its service-specific overlay factory, defaulting to WMS.
	createAdditionalSourceLayer(selectedLayer) {
		if (selectedLayer.layerAdderType === "vectorWFS") {
			return this.createWFSOverlayLayer(selectedLayer);
		}
		if (selectedLayer.layerAdderType === "imageArcGISRest") {
			return this.createArcGISRestOverlayLayer(selectedLayer);
		}

		if (selectedLayer.layerAdderType === "vectorArcGISFeature") {
			return this.createArcGISFeatureOverlayLayer(selectedLayer);
		}

		var layer = new ol.layer.Image({
			title: selectedLayer.Title,
			type: "overlay",
			visible: true,
			withCredentials: selectedLayer.withCredentials,
			layerAdderDescriptor: this.getPersistableLayerDescriptor(selectedLayer),
			source: new ol.source.ImageWMS({
				url: selectedLayer.sourceUrl,
				// Request CORS-enabled imagery so displayed WMS layers can also be exported.
				crossOrigin: selectedLayer.withCredentials ? "use-credentials" : "anonymous",
				params: {
					LAYERS: selectedLayer.Name,
					STYLES: selectedLayer.selectedStyle || "",
					VERSION: selectedLayer.serviceVersion || "1.3.0"
				},
				transition: 0
			})
		});
		if (Array.isArray(selectedLayer.Style)) layer.set("availableStyles", selectedLayer.Style);
		if (selectedLayer.EX_GeographicBoundingBox) layer.set("geographicExtent", selectedLayer.EX_GeographicBoundingBox);
		return layer;
	}

	// Scope saved default layers to the current application.
	getDefaultLayersStorageKey() {
		return "lc-default-added-layers-" + app.config.name;
	}

	// Identify a layer by service type, endpoint, and name independently of its style.
	getLayerDescriptorIdentity(layerDescriptor) {
		if (!layerDescriptor) return "";
		var sourceUrl = (layerDescriptor.sourceUrl || "").toLowerCase();
		var layerName = String(layerDescriptor.Name || layerDescriptor.layerId || layerDescriptor.Title || "").toLowerCase();
		var adderType = (layerDescriptor.layerAdderType || "wms").toLowerCase();
		return adderType + "|" + sourceUrl + "|" + layerName;
	}

	// Copy the descriptor fields required to reconstruct a saved layer.
	getPersistableLayerDescriptor(selectedLayer) {
		if (!selectedLayer) return null;

		var descriptor = {
			Name: selectedLayer.Name,
			Title: selectedLayer.Title,
			sourceUrl: selectedLayer.sourceUrl,
			withCredentials: selectedLayer.withCredentials,
			layerAdderType: selectedLayer.layerAdderType,
			layerId: selectedLayer.layerId,
			layerIds: selectedLayer.layerIds,
			geometryType: selectedLayer.geometryType,
			sourceName: selectedLayer.sourceName,
			layerType: selectedLayer.layerType,
			serviceUrl: selectedLayer.serviceUrl,
			MetadataURL: selectedLayer.MetadataURL,
			KeywordList: selectedLayer.KeywordList,
			Abstract: selectedLayer.Abstract
		};
		descriptor.serviceVersion = selectedLayer.serviceVersion;
		descriptor.wfsSrsName = selectedLayer.wfsSrsName;
		descriptor.wfsOutputFormat = selectedLayer.wfsOutputFormat;
		descriptor.arcgisQuery = selectedLayer.arcgisQuery;
		descriptor.MinScaleDenominator = selectedLayer.MinScaleDenominator;
		descriptor.MaxScaleDenominator = selectedLayer.MaxScaleDenominator;
		if (typeof selectedLayer.selectedStyle === "string") descriptor.selectedStyle = selectedLayer.selectedStyle;

		if (!descriptor.Title || !descriptor.sourceUrl) return null;
		return descriptor;
	}

	// Read saved defaults when local storage is available.
	getDefaultLayerDescriptors() {
		if (!lsIsAvailable()) return [];
		var descriptors = lsRetrieveObject(this.getDefaultLayersStorageKey());
		if (!Array.isArray(descriptors)) return [];
		return descriptors;
	}

	// Write the application's saved default layer descriptors.
	storeDefaultLayerDescriptors(descriptors) {
		if (!lsIsAvailable()) return;
		lsStoreItem(this.getDefaultLayersStorageKey(), descriptors);
	}

	// Check whether the selected layer is already among the saved defaults.
	isDefaultLayerDescriptor(selectedLayer) {
		var identity = this.getLayerDescriptorIdentity(selectedLayer);
		if (!identity) return false;
		var found = false;
		$.each(this.getDefaultLayerDescriptors(), function(index, descriptor) {
			if (app.plugins.LayerController.getLayerDescriptorIdentity(descriptor) === identity) {
				found = true;
				return false;
			}
		});
		return found;
	}

	// Save one reconstructible default without adding duplicate identities.
	saveDefaultLayerDescriptor(selectedLayer) {
		var descriptor = this.getPersistableLayerDescriptor(selectedLayer);
		if (!descriptor) return;

		var identity = this.getLayerDescriptorIdentity(descriptor);
		var descriptors = this.getDefaultLayerDescriptors();
		var exists = false;
		$.each(descriptors, function(index, existingDescriptor) {
			if (app.plugins.LayerController.getLayerDescriptorIdentity(existingDescriptor) === identity) {
				exists = true;
				return false;
			}
		});

		if (!exists) {
			descriptors.push(descriptor);
			this.storeDefaultLayerDescriptors(descriptors);
			logger("INFO", this.name + ": Saved default layer '" + descriptor.Title + "'");
		}
	}

	// Compare a descriptor with current map overlays, including legacy source metadata.
	layerAlreadyAddedFromDescriptor(descriptor) {
		var identity = this.getLayerDescriptorIdentity(descriptor);
		if (!identity) return false;

		var exists = false;
		$.each(app.map.getLayers().getArray(), function(index, layer) {
			if (!layer || layer.get("type") !== "overlay") return;
			var source = layer.getSource();
			var existingDescriptor = layer.get("layerAdderDescriptor") || {
				layerAdderType: (source instanceof ol.source.ImageArcGISRest) ? "imageArcGISRest" : ((source instanceof ol.source.Vector) ? "vectorArcGISFeature" : "wms"),
				sourceUrl: (source && source.getUrl) ? source.getUrl() : "",
				Name: (source && source.getParams) ? source.getParams().LAYERS : (source && source.layerName ? source.layerName : layer.get("title")),
				Title: layer.get("title")
			};
			if (app.plugins.LayerController.getLayerDescriptorIdentity(existingDescriptor) === identity) {
				exists = true;
				return false;
			}
		});
		return exists;
	}

	// Remove all saved default layer descriptors for this application.
	clearDefaultLayerDescriptors() {
		if (!lsIsAvailable()) return;
		lsStoreItem(this.getDefaultLayersStorageKey(), []);
		logger("INFO", this.name + ": Cleared saved default layers");
	}

	// Recreate saved defaults that are not already present on the map.
	applyDefaultLayerDescriptors() {
		var descriptors = this.getDefaultLayerDescriptors();
		if (!descriptors.length) return;

		$.each(descriptors, function(index, descriptor) {
			if (!descriptor || !descriptor.sourceUrl || !descriptor.Title) return;
			if (app.plugins.LayerController.layerAlreadyAddedFromDescriptor(descriptor)) return;

			try {
				var layer = app.plugins.LayerController.createAdditionalSourceLayer(descriptor);
				if (app.plugins.LayerController.showLayerGrouping) layer.set("group", "Additional Layers");
				registerOverlayWithOMBC(layer);
				app.map.addLayer(layer);
				layer.setZIndex(nextAvailableOverlayLayerZIndex());
				app.plugins.LayerController.addOverlayLayerControl(layer, true);
			} catch (e) {
				logger("ERROR", app.plugins.LayerController.name + ": Failed to apply default layer '" + descriptor.Title + "' - " + e);
			}
		});
	}

	// Keep the heading indicator visible while any layer-adder operation is running.
	startLayerAdderLoading() {
		this.layerAdderLoadingCount++;
		$("#lc-adder-loading").removeClass("d-none");
	}

	stopLayerAdderLoading() {
		this.layerAdderLoadingCount--;
		if (this.layerAdderLoadingCount === 0) $("#lc-adder-loading").addClass("d-none");
	}

	/**
	 * Function: cacheGetCapabilities
	 * @param () none
	 * @returns () nothing
	 * Function that caches source indexes for 48 hours after retrieval.
	 */
	cacheGetCapabilities() {
		this.startLayerAdderLoading();

		if (!this.pcfg.additionalSources.length) {
			this.searchForLayers(null);
			this.stopLayerAdderLoading();
			return;
		}
		// Setup misc variables
		var additionalSourceCompleteCounter = 0;
		var storageAvailable = lsIsAvailable();
		var controller = this;
		var cacheLifetime = 1000 * 60 * 60 * 48;
		var validIndex = function(source, data) {
			return !!(data && (source.type === "arcgis-online-search"
				? data.sourceType === source.type && Array.isArray(data.results)
				: data.Capability && data.Capability.Layer));
		};
		var freshTimestamp = function(timestamp) {
			var age = Date.now() - timestamp;
			return Number.isFinite(timestamp) && age >= 0 && age < cacheLifetime;
		};

		// Define aggregator function
		var aggregator = function (source, gcJson, timestamp, persist) {
			var cacheKey = app.plugins.LayerController.getAdditionalSourceCacheKey(source);
			// Increment the counter
			additionalSourceCompleteCounter++;

			// Add capabilites result to runtime array
			if (gcJson) {
				controller.getCapabilitiesCache[cacheKey] = gcJson;
				controller.getCapabilitiesCacheTimestamps[cacheKey] = timestamp;
			}

			// Cache hits retain their original age; only newly fetched indexes are persisted.
			if (gcJson && persist && storageAvailable && !lsStoreItem("lc-gc-cache-" + md5(cacheKey), { timestamp: timestamp, data: gcJson })) {
				logger("WARN", controller.name + ": Unable to persist source index for " + (source.name || source.url));
			}

			// Show all of the layers and finish loading when all sources are done.
			if (additionalSourceCompleteCounter >= app.plugins.LayerController.pcfg.additionalSources.length) {
				app.plugins.LayerController.searchForLayers(null);
				controller.stopLayerAdderLoading();
			}
		}

		// Loop through the configured sources
		$.each(app.plugins.LayerController.pcfg.additionalSources, function (index, source) {
			var cacheKey = app.plugins.LayerController.getAdditionalSourceCacheKey(source);

			if (validIndex(source, controller.getCapabilitiesCache[cacheKey]) && freshTimestamp(controller.getCapabilitiesCacheTimestamps[cacheKey])) {
				aggregator(source, controller.getCapabilitiesCache[cacheKey], controller.getCapabilitiesCacheTimestamps[cacheKey], false);
				return;
			}

			// Use a valid persisted index without extending its expiry on each application load.
			if (storageAvailable) {
				var cachedCapability = lsRetrieveObject("lc-gc-cache-" + md5(cacheKey));
				if (cachedCapability && validIndex(source, cachedCapability.data) && freshTimestamp(cachedCapability.timestamp)) {
					var cacheAge = Date.now() - cachedCapability.timestamp;
					logger("INFO", controller.name + ": Using cached source index for " + source.name + " (" + convertDuration(cacheAge) + " old)");
					aggregator(source, cachedCapability.data, cachedCapability.timestamp, false);
					return;
				}
			}

			// Expired runtime entries must not suppress a live refresh or survive a failed one.
			delete controller.getCapabilitiesCache[cacheKey];
			delete controller.getCapabilitiesCacheTimestamps[cacheKey];
			if (source.type === "arcgis-online-search") {
				$.ajax({
					type: "GET",
					dataType: "json",
					url: source.url,
					data: controller.buildArcGISOnlineSearchParams(source, null),
					timeout: 20000
				})
				.done(function (response) {
					if (!response || response.error || !Array.isArray(response.results)) {
						logger("ERROR", controller.name + ": Invalid ArcGIS Online index from " + source.name);
						aggregator(source, null);
						return;
					}
					var normalizedResults = response.results.map(function(item) {
						return controller.normalizeArcGISHubResult(source, item);
					}).filter(function(item) {
						return item !== null;
					});
					logger("INFO", controller.name + ": Retrieved live ArcGIS Online index for " + source.name);
					aggregator(source, { sourceType: source.type, results: normalizedResults }, Date.now(), true);
				})
				.fail(function (jqXHR, textStatus) {
					logger("ERROR", controller.name + ": Error getting ArcGIS Online index from " + source.name + " " + textStatus);
					aggregator(source, null);
				});
				return;
			}

			// Issue GetCapabilities request
			$.ajax({
				type: "GET",
				data: {
					SERVICE: "WMS",
					VERSION: "1.3.0",
					REQUEST: "GetCapabilities"
				},
				dataType: "xml",
				url: source.url,
				timeout: 20000,
				xhrFields: {
					withCredentials: (source.withCredentials) ? source.withCredentials : false
				}
			})
			.done(function (xml) {
				var gcJson;
				try {
					gcJson = new ol.format.WMSCapabilities().read(xml);
					if (!validIndex(source, gcJson)) throw new Error("Missing WMS Capability.Layer");
				} catch (error) {
					logger("ERROR", controller.name + ": Invalid GetCapabilities from " + source.url + " - " + error.message);
					aggregator(source, null);
					return;
				}
				logger("INFO", controller.name + ": Retrieved live GetCapabilities version of " + source.url);
				aggregator(source, gcJson, Date.now(), true);
			})
			.fail(function (jqXHR, textStatus) {
				logger("ERROR", controller.name + ": Error getting GetCapabilities from " + source.url + " " + textStatus);
				aggregator(source, null);
			});
		});
	}

	/**
	 * Function: toggleLayerVisibility
	 * @param (sting) visible (true/false)
	 * @param (integer) layerId (ol_uid)
	 * @returns () nothing
	 * Function that toggles a layer's visibility
	 */
	toggleLayerVisibility(visible, layerId) {
		var toggledLayer;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (layer.get("type") != "base") {
				if (ol.util.getUid(layer) == layerId) {
					layer.setVisible(visible);
					rememberState();
					toggledLayer = layer;
				}
			}
		});
		app.plugins.LayerController.showLayerStatus(layerId);
	}

	/**
	 * Function: switchBaseMap
	 * @param (integer) layerId (ol_uid)
	 * @returns () nothing
	 * Function that switches which basemap is turned on
	 */
	switchBaseMap(layerId) {
		var selectedLayer;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (layer.get("type") == "base") {
				if (ol.util.getUid(layer) == layerId) {
					layer.setVisible(true);
					selectedLayer = layer;
				} else {
					layer.setVisible(false);
				}
				rememberState();
			}
		});
		if (selectedLayer) trackAnalyticsEvent(this.name, "Switch Base Map", null,null);
	}

	/**
	 * Function: showOverlayLegend
	 * @param (integer) layerId (ol_uid)
	 * @returns () nothing
	 * Function that shows/hides overlay legend
	 */
	showOverlayLegend(layerId) {
		var legend = $("#lc-legend-div-" + layerId);
		var toggle = $("#lc-overlay-control-" + layerId).find(".lc-overlay-legend-btn");
		if (legend.css("display") == "none") {
			app.plugins.LayerController.refreshOverlayLegend(layerId);
			legend.show();
			toggle.attr("aria-expanded", "true");
		} else {
			legend.hide();
			toggle.attr("aria-expanded", "false");
		}
	}

	/**
	 * Render effective vector styles or configured fixed styles as legend symbols.
	 */
	renderVectorLegend(layer, legend) {
		return renderMapVectorLegend(layer, legend, function() {
			$("#lc-overlay-control-" + ol.util.getUid(layer)).find(".lc-overlay-legend-btn")
				.css("visibility", "hidden").attr("aria-expanded", "false");
		});
	}

	// Decide whether a vector overlay needs a legend generated from its features.
	usesVectorLegend(layer) {
		const source = layer.getSource();
		return layer instanceof ol.layer.Vector && source && typeof source.getFeatures === "function" &&
			(layer.dropped || (!layer.get("legendImageUrl") && !layer.get("wmsLegend")));
	}

	/**
	 * Function: refreshOverlayLegend
	 * @param (integer) layerId (ol_uid)
	 * @returns () nothing
	 * Function that refreshes the overlay legend
	 */
	refreshOverlayLegend(layerId) {
		// Get the referenced layer
		var subjectLayer;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (ol.util.getUid(layer) == layerId) {
				subjectLayer = layer;
			}
		});

		if (!subjectLayer) return;
		var legend = $("#lc-legend-div-" + layerId);
		var toggle = $("#lc-overlay-control-" + layerId).find(".lc-overlay-legend-btn");
		var setAvailable = function(available) {
			toggle.css("visibility", available ? "visible" : "hidden");
			if (!available) {
				legend.hide();
				toggle.attr("aria-expanded", "false");
			}
		};
		if (this.usesVectorLegend(subjectLayer)) {
			setAvailable(this.renderVectorLegend(subjectLayer, legend));
			return;
		}

		// Probe the image itself: a URL may exist even when the service has no legend.
		var source = subjectLayer.getSource();
		var legendUrl = null;
		// Match the layer list's text size without enlarging legend symbols for print.
		var legendOptions = "fontName:Arial;fontAntiAliasing:true;fontColor:0x000033;fontSize:12;dpi:91";
		if (subjectLayer.get("legendImageUrl")) {
			legendUrl = subjectLayer.get("legendImageUrl");
		} else if (source && typeof source.getLegendUrl === "function") {
			var sourceParams = typeof source.getParams === "function" ? source.getParams() : {};
			legendUrl = source.getLegendUrl(
				app.map.getView().getResolution(),
				{ legend_options: legendOptions, STYLE: sourceParams.STYLES || "" }
			);
		}
		if (!legendUrl && subjectLayer.get("wmsLegend") && source && source.layerUrl && source.layerNamespace && source.layerName) {
			var url = new URL(source.layerUrl, window.location.href);
			url.searchParams.set("SERVICE", "WMS");
			url.searchParams.set("REQUEST", "GetLegendGraphic");
			url.searchParams.set("SCALE", app.map.getView().getResolution());
			url.searchParams.set("FORMAT", "image/png");
			url.searchParams.set("LAYER", source.layerNamespace + ":" + source.layerName);
			url.searchParams.set("LEGEND_OPTIONS", legendOptions);
			legendUrl = url.href;
		}
		var image = legend.find("img");
		image.off(".lcLegend");
		if (legendUrl) {
			image.on("load.lcLegend", function() { setAvailable(true); });
			image.on("error.lcLegend", function() {
				logger("WARN", "LayerController: Unable to load legend for " + subjectLayer.get("title"));
				setAvailable(false);
			});
			image.attr("src", legendUrl);
		} else {
			image.removeAttr("src");
			setAvailable(false);
		}
	}
	
	/**
	 * Function: refreshLayer
	 * @param (integer) layerId (ol_uid)
	 * @returns () nothing
	 * Function that refreshes the layer
	 */
	refreshLayer(layerId) {
		// Get the referenced layer
		var subjectLayer;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (ol.util.getUid(layer) == layerId) {
				subjectLayer = layer;
			}
		});

		// Bail if preventRefresh is on
		if (subjectLayer.get("preventRefresh")) return;

		// Reset the error count for the layer
		subjectLayer.set("errorCount", 0);

		// Refresh the layer
		if (subjectLayer.getSource() instanceof ol.source.Cluster) {
			subjectLayer.getSource().getSource().refresh();
		} else {
			subjectLayer.getSource().refresh();
		}
	}

	/**
	 * Function: viewLayerMetadata
	 * @param (integer) layerId (ol_uid)
	 * @returns () nothing
	 * Function that opens the layer metadata in a new browser tab
	 */
	viewLayerMetadata(layerId) {
		// Get the referenced layer
		var subjectLayer;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (ol.util.getUid(layer) == layerId) {
				subjectLayer = layer;
			}
		});

		// Open each metadata record in a new browser tab
		var content = "";
		if (subjectLayer && subjectLayer.get("metadataUrls")) {
			$.each(subjectLayer.get("metadataUrls"), function (i, mdUrl) {
				content += "<a href='" + mdUrl.OnlineResource + "' target='_blank'>" + mdUrl.OnlineResource + "</a><br>";
			});
		}

		// Report results
		if (content == "") {
			content = "<p class='text-center'>There is no metadata available for this layer<br></p>";
		}
		bootbox.dialog({
			title: "MetaData Links",
			message: content,
			closeButton: true,
			centerVertical: true
		});
	}

	/**
	 * Function: openModifyOverlayDialog
	 * @param (integer) layerId (ol_uid)
	 * @returns () nothing
	 * Function that opens a dialog to allow user to make modifications to the layer
	 */
	openModifyOverlayDialog(layerId) {
		// Get the referenced layer
		var subjectLayer;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (ol.util.getUid(layer) == layerId) {
				subjectLayer = layer;
			}
		});

		// Get layer details
		var title = subjectLayer.get("title");

		// Load the form
		$.ajax({
			type: "GET",
			url: app.plugins.LayerController.layerEditorContentFile
		}).done(function (response) {
			// Get the form from the response
			var lForm = $(response);
			var filterValueAutocompleteCache = {};
			var maxAutocompleteValues = app.plugins.LayerController.pcfg.filterAutoPopulateMaxValues || 1000;
			var autocompleteMinChars = app.plugins.LayerController.pcfg.filterAutoPopulateMinChars || 2;
			var autocompleteMaxSuggestions = app.plugins.LayerController.pcfg.filterAutoPopulateMaxSuggestions || 25;

			var collectUniqueFieldValues = function(features, fieldName) {
				var uniqueValues = [];
				var seen = {};
				$.each(features, function(index, feature) {
					var value = feature.get(fieldName);
					if (typeof value === "undefined" || value === null || value === "") return true;
					var asString = value.toString();
					if (!seen[asString]) {
						seen[asString] = true;
						uniqueValues.push(asString);
					}
				});
				uniqueValues.sort(function(a, b) {
					return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
				});
				if (uniqueValues.length > maxAutocompleteValues) {
					uniqueValues = uniqueValues.slice(0, maxAutocompleteValues);
				}
				return uniqueValues;
			};

			var getVectorFeaturesForAutocomplete = function() {
				var layerSource = subjectLayer.getSource();
				var isCluster = layerSource instanceof ol.source.Cluster;
				var rawSource = isCluster ? layerSource.getSource() : layerSource;
				if (isCluster && !subjectLayer.get("allFeatures")) {
					subjectLayer.set("allFeatures", rawSource.getFeatures().slice());
				}
				if (isCluster) {
					return subjectLayer.get("allFeatures") || [];
				}
				if (rawSource && typeof rawSource.getFeatures === "function") {
					return rawSource.getFeatures();
				}
				return [];
			};

			var getLayerQueryUrl = function() {
				var source = subjectLayer.getSource();
				if (source && source.urls) {
					return source.getUrls()[0];
				}
				if (source && typeof source.getUrl === "function") {
					return source.getUrl();
				}
				if (source && source.layerUrl) {
					return source.layerUrl;
				}
				return null;
			};

			var getLayerQueryName = function() {
				var source = subjectLayer.getSource();
				if (source instanceof ol.source.ImageWMS || source instanceof ol.source.TileWMS) {
					var layerName;
					$.each(source.getParams(), function(parameterName, parameterValue) {
						if (parameterName.toUpperCase() == "LAYERS") {
							layerName = parameterValue;
						}
					});
					return layerName;
				}
				if (source && source.layerName) {
					return source.layerName;
				}
				return null;
			};

			var escapeCqlLiteral = function(value) {
				return value.replace(/'/g, "''");
			};

			var loadRemoteTypeAheadValues = function(fieldName, term, callback) {
				var cacheKey = fieldName + "::" + term.toLowerCase();
				if (typeof filterValueAutocompleteCache[cacheKey] !== "undefined") {
					callback(filterValueAutocompleteCache[cacheKey]);
					return;
				}

				var url = getLayerQueryUrl();
				var typeName = getLayerQueryName();
				if (!url || !typeName) {
					callback({ values: [], exceeded: false });
					return;
				}

				var attrTypeMap = {};
				if (subjectLayer.get("attributes")) {
					$.each(subjectLayer.get("attributes"), function(index, attribute) {
						attrTypeMap[attribute.name] = attribute.localType;
					});
				}

				var localType = attrTypeMap[fieldName] || "string";
				var cqlFilter;
				if (localType === "number" || localType === "integer" || localType === "long" || localType === "short" || localType === "double" || localType === "float") {
					if (isNaN(Number(term))) {
						callback({ values: [], exceeded: false });
						return;
					}
					cqlFilter = fieldName + " = " + Number(term);
				} else {
					cqlFilter = fieldName + " ilike '" + escapeCqlLiteral(term) + "%'";
				}

				var requestTimeout = (app.plugins.UberSearchLayerSearchAddOn && app.plugins.UberSearchLayerSearchAddOn.pcfg.requestTimeout)
					? app.plugins.UberSearchLayerSearchAddOn.pcfg.requestTimeout
					: 5000;

				$.ajax({
					type: "GET",
					url: url,
					timeout: requestTimeout,
					xhrFields: {
						withCredentials: subjectLayer.get("withCredentials")
					},
					data: {
						service: "WFS",
						version: "2.0.0",
						request: "GetFeature",
						typeNames: typeName,
						outputFormat: "json",
						count: maxAutocompleteValues,
						propertyName: fieldName,
						srsName: app.map.getView().getProjection().getCode(),
						cql_filter: cqlFilter
					}
				})
				.done(function(data) {
					var values = [];
					var seen = {};
					var exceeded = false;
					if (data && data.features && data.features.length > 0) {
						$.each(data.features, function(index, feature) {
							if (!feature.properties) return true;
							var value = feature.properties[fieldName];
							if (typeof value === "undefined" || value === null || value === "") return true;
							var asString = value.toString();
							if (!seen[asString]) {
								seen[asString] = true;
								values.push(asString);
							}
						});
					}

					if (data && typeof data.numberMatched !== "undefined" && data.numberMatched !== null && data.numberMatched !== "unknown") {
						exceeded = Number(data.numberMatched) > maxAutocompleteValues;
					} else if (values.length >= maxAutocompleteValues) {
						exceeded = true;
					}

					values.sort(function(a, b) {
						return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
					});
					var result = { values: values, exceeded: exceeded };
					filterValueAutocompleteCache[cacheKey] = result;
					callback(result);
				})
				.fail(function() {
					callback({ values: [], exceeded: false });
				});
			};

			var attachFilterValueAutocomplete = function($row) {
				var $field = $row.find(".lc-filter-field");
				var $value = $row.find(".lc-filter-value");
				var $hint = $row.find(".lc-filter-value-hint");

				var setHint = function(message) {
					if (!$hint.length) return;
					if (!message) {
						$hint.text("").hide();
						return;
					}
					$hint.text(message).show();
				};

				var setAutocompleteSource = function(sourceHandler) {
					var $modal = $row.closest(".bootbox, .modal");
					var appendTarget = $modal.length ? $modal : "body";
					if ($value.data("ui-autocomplete")) {
						$value.autocomplete("destroy");
					}
					$value.autocomplete({
						minLength: autocompleteMinChars,
						delay: 200,
						appendTo: appendTarget,
						position: {
							my: "left top",
							at: "left bottom",
							collision: "flipfit",
							within: $modal.length ? $modal : window
						},
						source: sourceHandler
					});

					$value.off("autocompleteopen.layercontroller").on("autocompleteopen.layercontroller", function() {
						if (!$value.data("ui-autocomplete")) return;
						var $menu = $value.autocomplete("widget");
						var modalZ = parseInt($modal.css("z-index"), 10);
						if (!isNaN(modalZ)) {
							$menu.css("z-index", modalZ + 2);
						}

						if ($modal.length) {
							var modalTop = $modal.offset().top;
							var modalBottom = modalTop + $modal.outerHeight();
							var inputTop = $value.offset().top;
							var inputBottom = inputTop + $value.outerHeight();
							var availableBelow = Math.max(80, Math.floor(modalBottom - inputBottom - 12));
							var availableAbove = Math.max(80, Math.floor(inputTop - modalTop - 12));
							var useAbove = availableBelow < 140 && availableAbove > availableBelow;

							$menu.css({
								"max-height": (useAbove ? availableAbove : availableBelow) + "px",
								"overflow-y": "auto",
								"overflow-x": "hidden"
							});

							$menu.position({
								my: useAbove ? "left bottom" : "left top",
								at: useAbove ? "left top" : "left bottom",
								of: $value,
								collision: "fit",
								within: $modal
							});
						}
					});
				};

				var refreshAutocomplete = function() {
					var fieldName = $field.val();
					if (!fieldName) {
						setHint("");
						if ($value.data("ui-autocomplete")) {
							$value.autocomplete("destroy");
						}
						return;
					}

					if (subjectLayer instanceof ol.layer.Vector) {
						var values = collectUniqueFieldValues(getVectorFeaturesForAutocomplete(), fieldName);
						setAutocompleteSource(function(request, response) {
							var term = (request.term || "").toLowerCase();
							if (term.length < autocompleteMinChars) {
								setHint("");
								response([]);
								return;
							}
							var matches = values.filter(function(item) {
								return item.toLowerCase().indexOf(term) === 0;
							});
							setHint("");
							response(matches.slice(0, autocompleteMaxSuggestions));
						});
						return;
					}

					if (typeof subjectLayer.getSource().getFeatureInfoUrl === "function") {
						var requestedField = fieldName;
						setAutocompleteSource(function(request, response) {
							var term = (request.term || "").trim();
							if (term.length < autocompleteMinChars) {
								setHint("");
								response([]);
								return;
							}
							loadRemoteTypeAheadValues(requestedField, term, function(result) {
								if ($field.val() !== requestedField) return;
								if (result.exceeded) {
									setHint("Too many matches (max " + maxAutocompleteValues + "). Type more characters.");
								} else {
									setHint("");
								}
								response(result.values.slice(0, autocompleteMaxSuggestions));
							});
						});
						return;
					}

					setHint("");
					setAutocompleteSource(function(request, response) { response([]); });
				};

				$field.on("change", function() {
					$value.val("");
					refreshAutocomplete();
				});

				$value.on("focus click", function() {
					if (!$field.val()) return;
					refreshAutocomplete();
				});

				refreshAutocomplete();
			};

			// Setup the layer filter control (WMS only)
			if (subjectLayer.get("attributes")) {
				// Build available filter fields list
				var fieldOptions = [];

				$.each(subjectLayer.get("attributes"), function (index, attribute) {
					// Define default field display name and whether to show it
					var fieldName = attribute.name;
					var showField = false;

					// If this layer has configured fields, respect their field name transforms and visibility
					if (subjectLayer.get("fields")) {
						$.each(subjectLayer.get("fields"), function (index2, configuredField) {
							if (configuredField.name == attribute.name) {
								if (typeof configuredField.nameTransform === "function") {
									if (configuredField.nameTransform() !== false) fieldName = configuredField.nameTransform();
									showField = true;
								}
								if (configuredField.appendToField) {
									fieldName = attribute.name;
									showField = true;
								}
								// Setup the layer time filter if configured
								if ((typeof configuredField.timeFilterStart != "undefined") && (typeof configuredField.timeFilterEnd != "undefined"))  {
									subjectLayer.set("dateColumn",configuredField.name);
									lForm.find("#lc-overlay-time-filter").slider({
											range: true,
											min: new Date(configuredField.timeFilterStart).getTime()/1000,
											max: new Date(configuredField.timeFilterEnd).getTime()/1000,
											values: [ subjectLayer.get("minDate") ? new Date(subjectLayer.get("minDate")).getTime()/1000 :  new Date(configuredField.timeFilterStart).getTime()/1000, subjectLayer.get("maxDate") ? new Date(subjectLayer.get("maxDate")).getTime()/1000 :  new Date(configuredField.timeFilterEnd).getTime()/1000, ],
											slide: function( event, ui ) {
												lForm.find("#lc-overlay-time-filter-column").text(fieldName + ": " + (new Date(ui.values[ 0 ] *1000).toDateString().substr(4, 15) ) + " to " + (new Date(ui.values[ 1 ] *1000)).toDateString().substr(4, 15) );
												subjectLayer.set( "minDate",app.plugins.LayerController.getISOdateString(new Date(ui.values[ 0 ] *1000)) );
												subjectLayer.set( "maxDate",app.plugins.LayerController.getISOdateString(new Date(ui.values[ 1 ] *1000)) );
											}
									});
									var startDate = (subjectLayer.get("minDate")) ? new Date(subjectLayer.get("minDate")).toDateString().substr(4, 15) : new Date(configuredField.timeFilterStart).toDateString().substr(4, 15);
									var endDate = (subjectLayer.get("maxDate")) ? new Date(subjectLayer.get("maxDate")).toDateString().substr(4, 15) : new Date(configuredField.timeFilterEnd).toDateString().substr(4, 15);
									
									lForm.find("#lc-overlay-time-filter-column").text(fieldName + ": " + startDate  + " to " + endDate );
									lForm.find("#lc-overlay-time-filter").parent().show();
								}								
							}
						});

						// Layer has no field configuration, show field by default
					} else {
						showField = true;
					}

					// Hide field if its of type geometry
					if (attribute.type.startsWith("gml:")) showField = false;

					// Add the field as an option
					if (showField) {
						fieldOptions.push({ value: attribute.name, label: fieldName });
					}

				});

				// Helper: build operator select options HTML
				var buildOperatorOptions = function(selectedOp) {
					var operators = [
						{ value: "=",    label: "=" },
						{ value: "<>",   label: "<>" },
						{ value: ">",    label: ">" },
						{ value: "<",    label: "<" },
						{ value: "LIKE", label: "contains" }
					];
					return operators.map(function(op) {
						return "<option value='" + op.value + "'" + (op.value === selectedOp ? " selected" : "") + ">" + op.label + "</option>";
					}).join("");
				};

				// Helper: build field select options HTML
				var buildFieldOptions = function(selectedField) {
					var opts = "<option value=''></option>";
					fieldOptions.forEach(function(f) {
						opts += "<option value='" + f.value + "'" + (f.value === selectedField ? " selected" : "") + ">" + f.label + "</option>";
					});
					return opts;
				};

				// Helper: add a filter row to the UI
				var updateFirstRowLogicVisibility = function() {
					var $rows = lForm.find("#lc-overlay-filter-rows .lc-filter-row");
					$rows.each(function(i) {
						$(this).find(".lc-filter-logic").toggle(i > 0);
					});
				};

				var updateFilterRowLabels = function() {
					lForm.find("#lc-overlay-filter-rows .lc-filter-row").each(function(i) {
						$(this).attr("data-label", "Filter " + (i + 1));
					});
				};

				var addFilterRow = function(field, operator, value, logic) {
					logic = logic || "AND";
					var safeValue = (value || "").replace(/'/g, "&#39;").replace(/"/g, "&quot;");
					var rowHtml =
						"<div class='lc-filter-row'>" +
							"<select class='lc-filter-logic form-select form-select-sm'>" +
								"<option value='AND'" + (logic === "AND" ? " selected" : "") + ">AND</option>" +
								"<option value='OR'"  + (logic === "OR"  ? " selected" : "") + ">OR</option>"  +
							"</select>" +
							"<small class='lc-field-label'>Field</small>" +
							"<select class='lc-filter-field form-select form-select-sm'>" + buildFieldOptions(field) + "</select>" +
							"<small class='lc-field-label'>Operator</small>" +
							"<select class='lc-filter-operator form-select form-select-sm'>" + buildOperatorOptions(operator) + "</select>" +
							"<small class='lc-field-label'>Value</small>" +
							"<input class='lc-filter-value form-control form-control-sm' type='text' value=\"" + safeValue + "\">" +
							"<small class='lc-filter-value-hint text-warning' style='display:none;'></small>" +
							"<button class='lc-filter-row-delete btn btn-sm btn-outline-danger' type='button'><span class='oi oi-trash'></span></button>" +
						"</div>";
					var $row = $(rowHtml);
					$row.find(".lc-filter-row-delete").click(function() {
						$row.remove();
						updateFirstRowLogicVisibility();
					});
					lForm.find("#lc-overlay-filter-rows").append($row);
					attachFilterValueAutocomplete($row);
					updateFirstRowLogicVisibility();
				};

				// Load existing filter rows, or fall back to legacy single-filter properties
				var existingFilterRows = subjectLayer.get("filterRows");
				if (existingFilterRows && existingFilterRows.length > 0) {
					$.each(existingFilterRows, function(i, row) {
						addFilterRow(row.field, row.operator, row.value, row.logic);
					});
				} else if (subjectLayer.get("filterField")) {
					addFilterRow(subjectLayer.get("filterField"), subjectLayer.get("filterOperator"), subjectLayer.get("filterValue"), "AND");
				} else {
					addFilterRow("", "=", "", "AND");
				}

				// Wire "Add Filter" button
				lForm.find("#lc-overlay-filter-add").click(function() {
					addFilterRow("", "=", "", "AND");
				});

				// Wire "Clear All" button
				lForm.find("#lc-overlay-filter-clear-all").click(function(e) {
					e.preventDefault();
					lForm.find("#lc-overlay-filter-rows").empty();
					addFilterRow("", "=", "", "AND");
				});


				lForm.find("#lc-overlay-filter").show();

			} else if (subjectLayer instanceof ol.layer.Vector) {
				
				// For WFS/Vector layers without a configured attributes list,
				// derive filter fields from the loaded features' properties.
				// Prefer the allFeatures snapshot (set when a cluster filter was first applied)
				// so the field list is always built from the full dataset, not the filtered subset.
				var vectorSrc = subjectLayer.getSource();
				if (vectorSrc instanceof ol.source.Cluster) vectorSrc = vectorSrc.getSource();
				var wfsFeatures = subjectLayer.get('allFeatures') || ((vectorSrc && typeof vectorSrc.getFeatures === "function") ? vectorSrc.getFeatures() : []);

				if (wfsFeatures.length > 0) {
					// Build field list from first feature's properties (excluding geometry)
					var fieldOptions = [];
					var geomName = wfsFeatures[0].getGeometryName();
					var propKeys = Object.keys(wfsFeatures[0].getProperties()).filter(function(k) { return k !== geomName; });

					$.each(propKeys, function(index, key) {
						var fieldName = key;
						var showField = true;

						// Respect configured field name transforms/visibility if fields are configured
						if (subjectLayer.get("fields")) {
							showField = false;
							$.each(subjectLayer.get("fields"), function(index2, configuredField) {
								if (configuredField.name == key) {
									if (typeof configuredField.nameTransform === "function") {
										if (configuredField.nameTransform() !== false) fieldName = configuredField.nameTransform();
									}
									showField = true;
								}
							});
						}

						if (showField) {
							fieldOptions.push({ value: key, label: fieldName });
						}
					});

					// Helper: build operator select options HTML
					var buildOperatorOptions = function(selectedOp) {
						var operators = [
							{ value: "=",    label: "=" },
							{ value: "<>",   label: "<>" },
							{ value: ">",    label: ">" },
							{ value: "<",    label: "<" },
							{ value: "LIKE", label: "contains" }
						];
						return operators.map(function(op) {
							return "<option value='" + op.value + "'" + (op.value === selectedOp ? " selected" : "") + ">" + op.label + "</option>";
						}).join("");
					};

					// Helper: build field select options HTML
					var buildFieldOptions = function(selectedField) {
						var opts = "<option value=''></option>";
						fieldOptions.forEach(function(f) {
							opts += "<option value='" + f.value + "'" + (f.value === selectedField ? " selected" : "") + ">" + f.label + "</option>";
						});
						return opts;
					};

					// Helper: hide logic dropdown on first row
					var updateFirstRowLogicVisibility = function() {
						var $rows = lForm.find("#lc-overlay-filter-rows .lc-filter-row");
						$rows.each(function(i) {
							$(this).find(".lc-filter-logic").toggle(i > 0);
						});
					};

					var addFilterRow = function(field, operator, value, logic) {
						logic = logic || "AND";
						var safeValue = (value || "").replace(/'/g, "&#39;").replace(/"/g, "&quot;");
						var rowHtml =
							"<div class='lc-filter-row'>" +
								"<select class='lc-filter-logic form-select form-select-sm'>" +
									"<option value='AND'" + (logic === "AND" ? " selected" : "") + ">AND</option>" +
									"<option value='OR'"  + (logic === "OR"  ? " selected" : "") + ">OR</option>"  +
								"</select>" +
								"<small class='lc-field-label'>Field</small>" +
								"<select class='lc-filter-field form-select form-select-sm'>" + buildFieldOptions(field) + "</select>" +
								"<small class='lc-field-label'>Operator</small>" +
								"<select class='lc-filter-operator form-select form-select-sm'>" + buildOperatorOptions(operator) + "</select>" +
								"<small class='lc-field-label'>Value</small>" +
								"<input class='lc-filter-value form-control form-control-sm' type='text' value=\"" + safeValue + "\">" +
								"<small class='lc-filter-value-hint text-warning' style='display:none;'></small>" +
								"<button class='lc-filter-row-delete btn btn-sm btn-outline-danger' type='button'><span class='oi oi-trash'></span></button>" +
							"</div>";
						var $row = $(rowHtml);
						$row.find(".lc-filter-row-delete").click(function() {
							$row.remove();
							updateFirstRowLogicVisibility();
						});
						lForm.find("#lc-overlay-filter-rows").append($row);
						attachFilterValueAutocomplete($row);
						updateFirstRowLogicVisibility();
					};

					// Load existing filter rows
					var existingFilterRows = subjectLayer.get("filterRows");
					if (existingFilterRows && existingFilterRows.length > 0) {
						$.each(existingFilterRows, function(i, row) {
							addFilterRow(row.field, row.operator, row.value, row.logic);
						});
					} else {
						addFilterRow("", "=", "", "AND");
					}

					// Wire "Add Filter" button
					lForm.find("#lc-overlay-filter-add").click(function() {
						addFilterRow("", "=", "", "AND");
					});

					// Wire "Clear All" button
					lForm.find("#lc-overlay-filter-clear-all").click(function(e) {
						e.preventDefault();
						lForm.find("#lc-overlay-filter-rows").empty();
						addFilterRow("", "=", "", "AND");
					});

					lForm.find("#lc-overlay-filter").show();
				}
			}

			// The Vector Style object needs to be in this scope
			// This needs to get cloned
			let vectorStyle = $.extend(true,{},subjectLayer.get('featureStyle'));

			/**
			 * Function: prepStylers
			 * This gets called when the styling modal has been rendered,
			 * but not shown... which is the perfect time to have jQuery connect
			 * all our events.
			 */
			const prepStylers = () => {
				$("#lc-overlay-styler input[type='number']").inputSpinner()

				/**
				 * Only show the styler form for vector layers and
				 * if it is configured
				 */
				const styler = app.plugins.LayerController.pcfg.styler;
				if (subjectLayer instanceof ol.layer.Vector && styler) {
					$("#lc-overlay-styler").css('display', 'flex'); // Show styler

					/**
					 * Get all our styles for the layer from the layer object
					 */

					/* Point Logic */
					const pointColor = subjectLayer.get('featureStyle').Point.getFill().getColor();
					const pointSize = subjectLayer.get('featureStyle').pointSize;
					const pointIcon = subjectLayer.get('featureStyle').pointSymbol;

					// Renew the correct icon font for the point symbol
					$('#lc-overlay-styler .widget.point-font .font-btn')
						.removeClass('oi-media-record')
						.addClass(`oi-${pointIcon}`);

					/* Line Logic */
					const line = subjectLayer.get('featureStyle').LineString
					const lineColor = line.getStroke().getColor();
					const lineWidth = line.getStroke().getWidth();

					/* Polygon Logic */
					const poly = subjectLayer.get('featureStyle').Polygon;
					const polyColor = poly.getFill().getColor();
					const polyStrokeColor = poly.getStroke().getColor();
					const polyStrokeWidth = poly.getStroke().getWidth();

					// Define the menu button behaviour
					$("#lc-overlay-menu div").on('click', (e) => {
						// Toggle buttons
						$('#lc-overlay-menu div').removeClass('active');
						$(e.target).addClass('active');

						// Fade in content
						const featureType = $(e.target).data('feature')
						$('#lc-overlay-content .styler').hide();
						$(`#lc-overlay-content .${featureType}`)
							.css('display', 'flex')
							.hide()
							.fadeIn();
					})

					// Define the point colour behaviour
					$("#lc-overlay-styler .point .point-fill").colorPick({
						initialColor: pointColor,
						onColorSelected: function () {
							this.element.css({ backgroundColor: this.color }); // Style button

							vectorStyle.Point.setFill(new ol.style.Fill({ color: this.color })); // Style object
							vectorStyle.MultiPoint.setFill(new ol.style.Fill({ color: this.color })); // Style object
						}
					});

					// Define the line colour behaviour
					$("#lc-overlay-styler .line .line-fill").colorPick({
						initialColor: lineColor,
						onColorSelected: function () {
							this.element.css({ backgroundColor: this.color }); // Style button

							vectorStyle.LineString.getStroke().setColor(this.color); // Style object
						}
					});

					// Define the fill colour behaviour
					$("#lc-overlay-styler .polygon .poly-fill").colorPick({
						initialColor: polyColor,
						onColorSelected: function () {
							this.element.css({ backgroundColor: this.color }); // Style button
							vectorStyle.Polygon.getFill().setColor(this.color); // Style object
						}
					});

					// Define the colour behaviour
					$("#lc-overlay-styler .polygon .poly-stroke").colorPick({
						initialColor: polyStrokeColor,
						onColorSelected: function () {
							this.element.css({ borderColor: this.color });

							vectorStyle.Polygon.getStroke().setColor(this.color);
						}
					});

					// The line width
					// $("#lc-overlay-styler .weight-widget input").val(weight);

					// $("#lc-overlay-styler .font-btn").attr('class', `font-btn oi oi-${icon}`);

					// Point Size
					$('#lc-overlay-styler .widget.point-size input')
						.val(pointSize)
						.on('change', (e) => {
							const r = $(e.target).val();
							vectorStyle.pointSize = r;
						});

					// Line Width
					$('#lc-overlay-styler .widget.line-size input')
						.val(lineWidth)
						.on('change', (e) => {
							const r = $(e.target).val();
							vectorStyle.LineString.getStroke().setWidth(r);
							vectorStyle.MultiLineString.getStroke().setWidth(r);
						});

					// Polygon Border Width
					$('#lc-overlay-styler .widget.poly-size input')
						.val(polyStrokeWidth)
						.on('change', (e) => {
							const r = $(e.target).val();
							vectorStyle.Polygon.getStroke().setWidth(r);
							vectorStyle.MultiPolygon.getStroke().setWidth(r);
						});

					// The symbol button in the styling modal.
					$("#lc-overlay-styler .symbol-widget").on("click", (e) => {
						e.preventDefault();

						// Stop event if clicking the mother button or pallet
						const a = $(e.target).hasClass("pallet-btn");
						const b = $(e.target).hasClass("font-pallet");
						if (a || b) return;

						// Display the symbol picker
						$("#lc-overlay-styler .font-pallet").fadeIn(200);

						// Register a listener for clicking outside the symbol picker
						$("body").on("mouseup", (e) => {
							const fontClass = $(e.target).hasClass("font-btn");
							if (!fontClass) { // Didn't click the button
								// Fade out the pallet
								$("#lc-overlay-styler .font-pallet").fadeOut(200);
								// Remove click listener
								$("body").off("mouseup");
							}
						})
					});

					// The symbol buttons on the pallet
					$("#lc-overlay-styler .pallet-btn").on("click", (e) => {
						const palletBtn = e.target.className;
						const newFont = /oi\-(.*)\s/.exec(palletBtn)[1];
						const widgetBtn = $("#lc-overlay-styler .font-btn").attr("class");
						const oldFont = /oi\-(.*)/.exec(widgetBtn)[1];
						const src = `application/lib/open-iconic-1.1.1/svg/${newFont}.svg`;
						const icon = new ol.style.Icon({
							src: src,
							scale: [1, 1]
						});
						vectorStyle.Point.setImage(icon);
						vectorStyle.pointSymbol = newFont;

						// Change the button icon on the styler modal.
						$("#lc-overlay-styler .font-btn")
							.removeClass(`oi-${oldFont}`)
							.addClass(`oi-${newFont}`);
					});

				} else { // Not a vector layer
					$("#lc-overlay-styler").css('display', 'none'); // Hide styler
				}
			};

			// Show stylizer dialog (CAN DO MORE HERE IN THE FUTURE.....)
			bootbox.dialog({
				title: title,
				message: lForm,
				onShow: prepStylers, // Connect all the styling events and such
				centerVertical: true,
				buttons: {
					cancel: {
						label: "Cancel",
						className: "btn-secondary",
						callback: () => {
							vectorStyle = $.extend(true,{},subjectLayer.get('featureStyle'));
						}
					},
					ok: {
						label: "OK",
						className: "btn-primary",
						callback: function (result) {

							// Get and set CQL filter
							if (subjectLayer.get("attributes")) {
								// Build attribute type map for value quoting
								var attrTypeMap = {};
								$.each(subjectLayer.get("attributes"), function (index, attribute) {
									attrTypeMap[attribute.name] = attribute.localType;
								});

								// Read all filter rows and build CQL
								var filterRows = [];
								var cqlParts = [];
								$("#lc-overlay-filter-rows .lc-filter-row").each(function () {
									var filterField    = $(this).find(".lc-filter-field").val();
									var filterOperator = $(this).find(".lc-filter-operator").val();
									var filterValue    = $(this).find(".lc-filter-value").val();
									var filterLogic    = $(this).find(".lc-filter-logic").val();
									if (filterField && filterOperator && filterValue) {
										filterRows.push({ field: filterField, operator: filterOperator, value: filterValue, logic: filterLogic });
										var localType   = attrTypeMap[filterField];
										var valuePrefix  = "";
										var valuePostfix = "";
										if (localType === "string") {
											if (filterOperator === "LIKE") {
												valuePrefix  = "'%";
												valuePostfix = "%'";
											} else {
												valuePrefix  = "'";
												valuePostfix = "'";
											}
										} else if (localType === "date-time") {
											valuePrefix  = "'";
											valuePostfix = "'";
										}
										cqlParts.push({ logic: filterLogic, cql: filterField + " " + filterOperator + " " + valuePrefix + filterValue + valuePostfix });
									}
								});

								// Assemble CQL string
								var userFilter = null;
								if (cqlParts.length > 0) {
									userFilter = cqlParts[0].cql;
									for (var i = 1; i < cqlParts.length; i++) {
										userFilter += " " + cqlParts[i].logic + " " + cqlParts[i].cql;
									}
								}

								// Add time filter if it exists
								if (subjectLayer.get("dateColumn")) {
									var timeFilter = subjectLayer.get("dateColumn") + " BETWEEN " + subjectLayer.get("minDate") + " AND " + subjectLayer.get("maxDate");
									userFilter = (userFilter) ? userFilter + " AND " + timeFilter : timeFilter;
								}


								//Determine if layer is a WMS or a vector and set the appropriate filter
								if (subjectLayer instanceof ol.layer.Vector) {
									var layerSource = subjectLayer.getSource();
									var isCluster = layerSource instanceof ol.source.Cluster;
									var rawSource = isCluster ? layerSource.getSource() : layerSource;

									// For cluster layers, snapshot all features before the first filter so we can restore them
									if (isCluster && !subjectLayer.get('allFeatures')) {
										subjectLayer.set('allFeatures', rawSource.getFeatures().slice());
									}
									var allFeatures = isCluster ? subjectLayer.get('allFeatures') : rawSource.getFeatures();
									var hiddenFeatureStyle = new ol.style.Style({});

									var evaluateRowMatch = function(feature, row) {
										var localType = attrTypeMap[row.field];
										var featureValue = feature.get(row.field);
										var filterValue = row.value;

										if (typeof featureValue === "undefined" || featureValue === null) {
											return false;
										}
										
										if (localType === "date-time") {
											var featureDate = new Date(featureValue).getTime();
											var filterDate = new Date(filterValue).getTime();
											if (isNaN(featureDate) || isNaN(filterDate)) return false;
											if (row.operator === "=") return featureDate === filterDate;
											if (row.operator === "<>") return featureDate !== filterDate;
											if (row.operator === ">") return featureDate > filterDate;
											if (row.operator === "<") return featureDate < filterDate;
											if (row.operator === "LIKE") return String(featureValue).indexOf(String(filterValue)) !== -1;
											return false;
										}

										if (localType === "string") {
											var featureString = String(featureValue);
											var filterString = String(filterValue);
											if (row.operator === "=") return featureString === filterString;
											if (row.operator === "<>") return featureString !== filterString;
											if (row.operator === ">") return featureString > filterString;
											if (row.operator === "<") return featureString < filterString;
											if (row.operator === "LIKE") return featureString.indexOf(filterString) !== -1;
											return false;
										}

										var featureNumber = Number(featureValue);
										var filterNumber = Number(filterValue);
										if (isNaN(featureNumber) || isNaN(filterNumber)) {
											if (row.operator === "=") return String(featureValue) === String(filterValue);
											if (row.operator === "<>") return String(featureValue) !== String(filterValue);
											if (row.operator === "LIKE") return String(featureValue).indexOf(String(filterValue)) !== -1;
											return false;
										}

										if (row.operator === "=") return featureNumber === filterNumber;
										if (row.operator === "<>") return featureNumber !== filterNumber;
										if (row.operator === ">") return featureNumber > filterNumber;
										if (row.operator === "<") return featureNumber < filterNumber;
										if (row.operator === "LIKE") return String(featureValue).indexOf(String(filterValue)) !== -1;
										return false;
									};

									if (isCluster) {
										// Cluster layers: filter by removing/re-adding features on the raw source so re-clustering occurs
										var visibleFeatures = [];
										$.each(allFeatures, function(index, feature) {
											var matchesUserFilter = true;
											if (filterRows.length > 0) {
												matchesUserFilter = evaluateRowMatch(feature, filterRows[0]);
												for (var rowIndex = 1; rowIndex < filterRows.length; rowIndex++) {
													var rowMatch = evaluateRowMatch(feature, filterRows[rowIndex]);
													matchesUserFilter = (filterRows[rowIndex].logic === "OR") ? (matchesUserFilter || rowMatch) : (matchesUserFilter && rowMatch);
												}
											}
											var matchesTimeFilter = true;
											if (subjectLayer.get("dateColumn")) {
												var dateValue = feature.get(subjectLayer.get("dateColumn"));
												var featureDate = new Date(dateValue).getTime();
												var minDate = new Date(subjectLayer.get("minDate")).getTime();
												var maxDate = new Date(subjectLayer.get("maxDate")).getTime();
												matchesTimeFilter = (!isNaN(featureDate) && !isNaN(minDate) && !isNaN(maxDate)) ? (featureDate >= minDate && featureDate <= maxDate) : false;
											}
											if (matchesUserFilter && matchesTimeFilter) visibleFeatures.push(feature);
										});
										rawSource.clear(true);
										rawSource.addFeatures(visibleFeatures);
									} else {
										// Non-cluster vector: hide features via empty style
										$.each(allFeatures, function (index, feature) {
											var matchesUserFilter = true;
											if (filterRows.length > 0) {
												matchesUserFilter = evaluateRowMatch(feature, filterRows[0]);
												for (var rowIndex = 1; rowIndex < filterRows.length; rowIndex++) {
													var rowMatch = evaluateRowMatch(feature, filterRows[rowIndex]);
													if (filterRows[rowIndex].logic === "OR") {
														matchesUserFilter = matchesUserFilter || rowMatch;
													} else {
														matchesUserFilter = matchesUserFilter && rowMatch;
													}
												}
											}
											var matchesTimeFilter = true;
											if (subjectLayer.get("dateColumn")) {
												var dateValue = feature.get(subjectLayer.get("dateColumn"));
												var featureDate = new Date(dateValue).getTime();
												var minDate = new Date(subjectLayer.get("minDate")).getTime();
												var maxDate = new Date(subjectLayer.get("maxDate")).getTime();
												if (isNaN(featureDate) || isNaN(minDate) || isNaN(maxDate)) {
													matchesTimeFilter = false;
												} else {
													matchesTimeFilter = (featureDate >= minDate && featureDate <= maxDate);
												}
											}
											if (matchesUserFilter && matchesTimeFilter) {
												feature.setStyle(undefined);
											} else {
												feature.setStyle(hiddenFeatureStyle);
											}
										});
									}
								} else {
									setCqlFilter(subjectLayer, app.plugins.LayerController.name, userFilter);
								}

								// Persist filter rows on the layer
								subjectLayer.set("filterRows", filterRows);
							} else if (subjectLayer instanceof ol.layer.Vector) {
								// WFS/Vector layer without a configured attributes list -
								// read filter rows from UI and apply per-feature visibility
								var wfsFilterRows = [];
								$("#lc-overlay-filter-rows .lc-filter-row").each(function () {
									var filterField    = $(this).find(".lc-filter-field").val();
									var filterOperator = $(this).find(".lc-filter-operator").val();
									var filterValue    = $(this).find(".lc-filter-value").val();
									var filterLogic    = $(this).find(".lc-filter-logic").val();
									if (filterField && filterOperator && filterValue) {
										wfsFilterRows.push({ field: filterField, operator: filterOperator, value: filterValue, logic: filterLogic });
									}
								});

								var wfsLayerSource = subjectLayer.getSource();
								var wfsIsCluster = wfsLayerSource instanceof ol.source.Cluster;
								var wfsRawSrc = wfsIsCluster ? wfsLayerSource.getSource() : wfsLayerSource;

								// For cluster layers, snapshot all features before the first filter so we can restore them
								if (wfsIsCluster && !subjectLayer.get('allFeatures')) {
									subjectLayer.set('allFeatures', wfsRawSrc.getFeatures().slice());
								}
								var wfsAllFeatures = wfsIsCluster ? subjectLayer.get('allFeatures') : wfsRawSrc.getFeatures();
								var wfsHiddenStyle = new ol.style.Style({});

								var evaluateWfsRowMatch = function(feature, row) {
									var featureValue = feature.get(row.field);
									var filterVal = row.value;
									if (typeof featureValue === "undefined" || featureValue === null) return false;
									var featureNumber = Number(featureValue);
									var filterNumber  = Number(filterVal);
									if (!isNaN(featureNumber) && !isNaN(filterNumber) && String(featureValue).trim() !== "") {
										if (row.operator === "=")  return featureNumber === filterNumber;
										if (row.operator === "<>") return featureNumber !== filterNumber;
										if (row.operator === ">")  return featureNumber > filterNumber;
										if (row.operator === "<")  return featureNumber < filterNumber;
										if (row.operator === "LIKE") return String(featureValue).indexOf(String(filterVal)) !== -1;
									} else {
										var fStr = String(featureValue);
										var vStr = String(filterVal);
										if (row.operator === "=")  return fStr === vStr;
										if (row.operator === "<>") return fStr !== vStr;
										if (row.operator === ">")  return fStr > vStr;
										if (row.operator === "<")  return fStr < vStr;
										if (row.operator === "LIKE") return fStr.indexOf(vStr) !== -1;
									}
									return false;
								};

								if (wfsIsCluster) {
									// Cluster layers: filter by removing/re-adding features on the raw source so re-clustering occurs
									var wfsVisible = [];
									$.each(wfsAllFeatures, function(index, feature) {
										var matches = true;
										if (wfsFilterRows.length > 0) {
											matches = evaluateWfsRowMatch(feature, wfsFilterRows[0]);
											for (var rowIndex = 1; rowIndex < wfsFilterRows.length; rowIndex++) {
												var rowMatch = evaluateWfsRowMatch(feature, wfsFilterRows[rowIndex]);
												matches = (wfsFilterRows[rowIndex].logic === "OR") ? (matches || rowMatch) : (matches && rowMatch);
											}
										}
										if (matches) wfsVisible.push(feature);
									});
									wfsRawSrc.clear(true);
									wfsRawSrc.addFeatures(wfsVisible);
								} else {
									// Non-cluster vector: hide features via empty style
									$.each(wfsAllFeatures, function(index, feature) {
										var matches = true;
										if (wfsFilterRows.length > 0) {
											matches = evaluateWfsRowMatch(feature, wfsFilterRows[0]);
											for (var rowIndex = 1; rowIndex < wfsFilterRows.length; rowIndex++) {
												var rowMatch = evaluateWfsRowMatch(feature, wfsFilterRows[rowIndex]);
												if (wfsFilterRows[rowIndex].logic === "OR") {
													matches = matches || rowMatch;
												} else {
													matches = matches && rowMatch;
												}
											}
										}
										feature.setStyle(matches ? undefined : wfsHiddenStyle);
									});
								}

								// Persist filter rows on the layer
								subjectLayer.set("filterRows", wfsFilterRows);
							}

							/**
							 * Refreshing layer is different depending on type
							 */
							if (subjectLayer instanceof ol.layer.Vector) {
								subjectLayer.changed();
								const legendId = ol.util.getUid(subjectLayer);
								if (subjectLayer.dropped && $("#lc-legend-div-" + legendId).css("display") !== "none") {
									app.plugins.LayerController.refreshOverlayLegend(legendId);
								}
							} else {
								subjectLayer.getSource().refresh(); // Refresh the layer
							}

							// Remember application state if available and configured
							rememberState();
						}
					}
				}
			});
		});
	}

	/**
	 * Function: searchForLayers
	 * @param (string) search term
	 * @returns () nothing
	 * Function that searches the configured additional sources using a keyword
	 */
	searchForLayers(searchTerm) {
		// Bail if already running
		if (this.searchForLayersIsWorking) return;
		this.searchForLayersIsWorking = true;
		
		this.startLayerAdderLoading();
		var controller = this;

		this.clearAddableLayerSelection();
		$("#lc-matching-layers").empty();
		$("#lc-layer-results-status").text("Searching layers...");
		$("#lc-matching-layers").attr("aria-busy", "true");

		// Lock the search input
		$("#lc-filter-input").prop("readonly", true);

		// Clear addable layer store
		app.plugins.LayerController.addableLayerStore = [];

		var sources = this.pcfg.additionalSources;
		var sourceCount = sources.length;
		var completedSourceCount = 0;
		var searchErrors = [];
		var finalizeSearch = function() {
			app.plugins.LayerController.renderAddableLayers(!!(searchTerm && searchTerm.trim()));
			if (searchErrors.length) $("#lc-layer-results-status").append(document.createTextNode(". Search errors: " + searchErrors.join("; ")));
			$("#lc-matching-layers").attr("aria-busy", "false");

			app.plugins.LayerController.searchForLayersIsWorking = false;
			setTimeout(function () {
				$("#lc-filter-input").prop("readonly", false);
				controller.stopLayerAdderLoading();
			}, 100);
		};

		var completeSourceSearch = function(matchedLayers, error) {
			if (error) searchErrors.push(error);
			if (matchedLayers && matchedLayers.length > 0) {
				$.merge(app.plugins.LayerController.addableLayerStore, matchedLayers);
			}
			completedSourceCount++;
			if (completedSourceCount >= sourceCount) {
				finalizeSearch();
			}
		};

		if (sourceCount === 0) {
			finalizeSearch();
			return;
		}

		// For each additional source configured, get it's list of available layers
		$.each(sources, function (index, source) {
			if (source.type === "arcgis-online-search") {
				app.plugins.LayerController.fetchArcGISOnlineSearchResults(source, searchTerm, completeSourceSearch);
				return;
			}

			var cacheKey = app.plugins.LayerController.getAdditionalSourceCacheKey(source);
			if (app.plugins.LayerController.getCapabilitiesCache[cacheKey]) {
				// Get the cached result
				var gcJson = app.plugins.LayerController.getCapabilitiesCache[cacheKey];

				// Build the available layers array (filter if configured)
				var allLayers = [];
				var availableLayers = [];
				if (source.type === "arcgis-online-search") {
					availableLayers = (gcJson.results) ? gcJson.results : [];
				} else {
					if (gcJson.Capability.Layer.Layer && gcJson.Capability.Layer.Layer.length > 0) allLayers = gcJson.Capability.Layer.Layer;
					if (source.filter) {
						$.each(allLayers, function (index, layer) {
							if (layer.Name.indexOf(source.filter) != -1) availableLayers.push(layer);
						});
					} else {
						availableLayers = allLayers;
					}
				}

				// Use passed search term to find matching layers
				var matchedLayers = [];
				$.each(availableLayers, function (index, layer) {
					// Assume no search term... ...add all layers as matched layers
					var match = true;

					// If a search term was passed, try to find a match for it in all of the fields
					if (searchTerm) {
						match = false;
						if (layer.Name && layer.Name.toUpperCase().indexOf(searchTerm.toUpperCase()) != -1) match = true;
						if (layer.Title && layer.Title.toUpperCase().indexOf(searchTerm.toUpperCase()) != -1) match = true;
						if (layer.Abstract && layer.Abstract.toUpperCase().indexOf(searchTerm.toUpperCase()) != -1) match = true;
						if (app.plugins.LayerController.getAddableLayerGroup(layer).toUpperCase().indexOf(searchTerm.toUpperCase()) != -1) match = true;
						if (layer.layerType && layer.layerType.toUpperCase().indexOf(searchTerm.toUpperCase()) != -1) match = true;
						if (layer.KeywordList) {
							if (layer.KeywordList.length > 0) {
								$.each(layer.KeywordList, function (i, keyword) {
									if (keyword.toUpperCase().indexOf(searchTerm.toUpperCase()) != -1) match = true;
								});
							}
						}
					}

					// Add as a matched layer if a match was found
					if (match === true) {
						if (!layer.sourceUrl) layer.sourceUrl = source.url;
						if (!layer.sourceName) layer.sourceName = source.name;
						if (source.grouping) layer.sourceGrouping = source.grouping;
						if (typeof layer.withCredentials === "undefined") layer.withCredentials = (source.withCredentials) ? source.withCredentials : false;
						matchedLayers.push(layer);
					}
				});

				// Merge matchedLayers from this source with all matched layers list
				completeSourceSearch(matchedLayers);
			} else {
				completeSourceSearch([]);
			}
		});
	}

	// Derive a readable group from explicit grouping, layer namespace, or source.
	getAddableLayerGroup(layer) {
		if (typeof layer.sourceGrouping === "string" && layer.sourceGrouping.trim()) return layer.sourceGrouping.trim();
		var name = String(layer.Name || "");
		var unqualifiedName = name.substring(name.lastIndexOf(":") + 1);
		var schema = unqualifiedName.indexOf(".") > 0 ? unqualifiedName.split(".")[0] : "";
		var namespace = name.indexOf(":") > 0 ? name.split(":")[0] : "";
		return (schema || namespace || layer.sourceName || "Other Layers").replace(/^WHSE_/i, "").replace(/_/g, " ");
	}

	// Return browse-store indexes matching the selected source filter.
	getSourceFilteredLayerIndexes() {
		var sourceFilter = $("#lc-source-filter").val() || "";
		var indexes = [];
		$.each(this.addableLayerStore, function(index, layer) {
			if (!sourceFilter || layer.sourceName === sourceFilter) indexes.push(index);
		});
		return indexes;
	}

	// Render sorted, grouped results for either the browse or URL layer store.
	renderAddableLayers(expandGroups, listType) {
		var controller = this;
		var isUrlList = listType === "url";
		var store = isUrlList ? this.urlAddableLayerStore : this.addableLayerStore;
		var groups = new Map();
		var visibleIndexes = isUrlList ? store.map(function(layer, index) { return index; }) : this.getSourceFilteredLayerIndexes();
		$.each(visibleIndexes, function(i, index) {
			var layer = store[index];
			var groupName = controller.getAddableLayerGroup(layer);
			if (!groups.has(groupName)) groups.set(groupName, []);
			groups.get(groupName).push({ index: index, layer: layer });
		});

		var container = $(isUrlList ? "#lc-url-matching-layers" : "#lc-matching-layers").empty();
		var groupNames = Array.from(groups.keys()).sort(function(a, b) { return a.localeCompare(b); });
		$.each(groupNames, function(groupIndex, groupName) {
			var entries = groups.get(groupName).sort(function(a, b) {
				return String(a.layer.Title || a.layer.Name).localeCompare(String(b.layer.Title || b.layer.Name));
			});
			var group = $("<details></details>").addClass("lc-addable-group");
			if (expandGroups || groupNames.length === 1) group.prop("open", true);
			var summary = $("<summary></summary>").appendTo(group);
			$("<span></span>").addClass("lc-addable-group-name").text(groupName).appendTo(summary);
			$("<span></span>").addClass("lc-addable-count").text(entries.length).appendTo(summary);
			var list = $("<div></div>").addClass("lc-addable-group-layers").appendTo(group);
			$.each(entries, function(entryIndex, entry) {
				var card = $("<div></div>").addClass("lc-addable-layer").attr("data-layer-index", entry.index);
				var text = $("<div></div>").addClass("lc-addable-layer-text").appendTo(card);
				$("<button></button>").attr({
					type: "button",
					"data-layer-index": entry.index,
					"aria-expanded": "false",
					"aria-controls": "lc-addable-layer-options",
					title: "Show or hide style and metadata"
				}).addClass("lc-toggle-addable-layer").text(entry.layer.Title || entry.layer.Name).appendTo(text);
				if (entry.layer.sourceName) $("<small></small>").text(entry.layer.sourceName).appendTo(text);
				$("<button></button>").attr({
					type: "button",
					"data-layer-index": entry.index,
					"aria-label": "Add " + (entry.layer.Title || entry.layer.Name)
				}).addClass("btn btn-sm btn-success lc-add-addable-layer").text("Add").appendTo(card);
				card.appendTo(list);
			});
			group.appendTo(container);
		});
		var count = visibleIndexes.length;
		$(isUrlList ? "#lc-url-layer-results-status" : "#lc-layer-results-status").text(count ? count + " layers in " + groupNames.length + " groups" : "No layers found. Try another search.");
		this.updateAddableLayerButtons();
	}

	// Synchronize the Added indicators in both result lists with current overlays.
	updateAddableLayerButtons() {
		var controller = this;
		// Derive the indicator from the map so both lists and duplicate layers stay in sync.
		$("#lc-matching-layers, #lc-url-matching-layers").each(function() {
			var store = this.id === "lc-url-matching-layers" ? controller.urlAddableLayerStore : controller.addableLayerStore;
			$(this).find(".lc-add-addable-layer").each(function() {
				var button = $(this);
				var layer = store[Number(button.attr("data-layer-index"))];
				if (!layer) return;
				var added = controller.layerAlreadyAddedFromDescriptor(layer);
				var title = layer.Title || layer.Name;
				button.toggleClass("lc-add-addable-layer-added", added)
					.attr("aria-label", added ? "Added " + title + "; add another" : "Add " + title)
					.text(added ? "Added" : "Add");
			});
		});
	}

	// Close the shared style and metadata panel and clear its selection.
	clearAddableLayerSelection() {
		this.selectedAddableLayerIndex = null;
		this.selectedAddableLayerList = null;
		$("#lc-matching-layers .lc-addable-layer, #lc-url-matching-layers .lc-addable-layer").removeClass("lc-addable-layer-selected");
		$("#lc-matching-layers .lc-toggle-addable-layer, #lc-url-matching-layers .lc-toggle-addable-layer").attr("aria-expanded", "false");
		$("#lc-addable-layer-options").hide().appendTo("#lc-addable-layer-options-host");
		$("#lc-layer-details, #lc-layer-styles").hide();
		$("#lc-layer-styles").prop("open", true);
		$("#lc-layer-details").prop("open", false);
		$("#lc-layer-style-options").empty();
	}

	// Place the shared options panel beneath the selected result.
	selectAddableLayer(index, listType) {
		this.clearAddableLayerSelection();
		this.selectedAddableLayerIndex = index;
		this.selectedAddableLayerList = listType || "browse";
		var store = this.selectedAddableLayerList === "url" ? this.urlAddableLayerStore : this.addableLayerStore;
		var card = $(this.selectedAddableLayerList === "url" ? "#lc-url-matching-layers .lc-addable-layer" : "#lc-matching-layers .lc-addable-layer").filter(function() {
			return Number($(this).attr("data-layer-index")) === index;
		});
		card.addClass("lc-addable-layer-selected").find(".lc-toggle-addable-layer").attr("aria-expanded", "true");
		$("#lc-addable-layer-options").insertAfter(card).show();
		this.showOverlayLayerDetails();
		this.showAddableLayerStyles(store[index]);
	}

	// Show selectable WMS styles when the result advertises multiple choices.
	showAddableLayerStyles(layer) {
		var styles = layer.Style || [];
		if (layer.layerAdderType || styles.length < 2) return;
		this.renderStyleOptions($("#lc-layer-style-options"), styles, "lc-layer-style", null, layer.sourceUrl);
		$("#lc-layer-styles .lc-section-count").text(styles.length + " styles");
		$("#lc-layer-styles").show();
	}

	// Render a style radio group with available, safe legend previews.
	renderStyleOptions(container, styles, radioName, selectedStyleName, serviceUrl) {
		container.empty();
		var hasSelection = styles.some(function(style) { return (style.Name || "") === selectedStyleName; });
		$.each(styles, function(index, style) {
			var card = $("<label></label>").addClass("lc-style-option");
			var isChecked = hasSelection ? (style.Name || "") === selectedStyleName : index === 0;
			var input = $("<input>").attr({ type: "radio", name: radioName, value: style.Name || "" }).prop("checked", isChecked);
			card.append(input);
			$("<span></span>").text((style.Title || style.Name || "Default").replace(/_/g, " ")).appendTo(card);
			// Some WMS services omit STYLE from the default style's advertised legend URL.
			var legend = (style.LegendURL || []).find(function(item) { return item.OnlineResource && /^image\//i.test(item.Format || ""); });
			if (legend) {
				var legendUrl = new URL(legend.OnlineResource, window.location.href);
				if (/^https?:$/.test(legendUrl.protocol)) {
					// WMS parameter names are case-insensitive, unlike URLSearchParams.
					Array.from(legendUrl.searchParams.keys()).forEach(function(key) {
						if (key.toLowerCase() === "style") legendUrl.searchParams.delete(key);
					});
					legendUrl.searchParams.set("STYLE", style.Name || "");
					var previewUrl = legendUrl;
					var requestKey = Array.from(legendUrl.searchParams.keys()).find(function(key) {
						return key.toLowerCase() === "request";
					});
					// Prefer the working WMS endpoint for generated legends, retaining static legend URLs.
					if (serviceUrl && requestKey && legendUrl.searchParams.get(requestKey).toLowerCase() === "getlegendgraphic") {
						var endpoint = new URL(serviceUrl, window.location.href);
						if (/^https?:$/.test(endpoint.protocol)) {
							var legendKeys = Array.from(legendUrl.searchParams.keys()).map(function(key) { return key.toLowerCase(); });
							Array.from(endpoint.searchParams.keys()).forEach(function(key) {
								if (legendKeys.indexOf(key.toLowerCase()) !== -1) endpoint.searchParams.delete(key);
							});
							legendUrl.searchParams.forEach(function(value, key) { endpoint.searchParams.append(key, value); });
							previewUrl = endpoint;
						}
					}
					$("<img>").attr({ src: previewUrl.href, alt: "", loading: "lazy" }).on("error", function() {
						// Some services advertise a separate legend endpoint.
						if (this.src !== legendUrl.href) {
							this.src = legendUrl.href;
							return;
						}
						$(this).replaceWith($("<small></small>").text("Preview unavailable"));
					}).appendTo(card);
				}
			}
			card.appendTo(container);
		});
	}

	// Return thumbnail candidates in priority order, ending with the default image.
	getBaseLayerThumbnailUrls(layer) {
		var urls = [];
		if (layer.get("thumbnailUrl")) urls.push(layer.get("thumbnailUrl"));
		var title = String(layer.get("title") || "").trim();
		if (title) {
			var basePath = "application/img/basemaps/" + encodeURIComponent(title);
			urls.push(basePath + ".png");
		}
		var generatedUrl = this.getGeneratedBaseLayerThumbnailUrl(layer);
		if (generatedUrl) urls.push(generatedUrl);
		urls.push("application/img/basemaps/default.svg");
		return urls;
	}

	// Build a representative BC thumbnail request for supported base-layer sources.
	getGeneratedBaseLayerThumbnailUrl(layer) {
		var source = layer.getSource();
		if (!source) return null;
		var projection = ol.proj.get("EPSG:3857");
		var centre = ol.proj.fromLonLat([-123.5, 49.8], projection);
		try {
			if (source instanceof ol.source.XYZ || source instanceof ol.source.TileWMS) {
				var tileGrid = source.getTileGridForProjection ? source.getTileGridForProjection(projection) : source.getTileGrid();
				var tileCoord = tileGrid.getTileCoordForCoordAndZ(centre, Math.min(6, tileGrid.getMaxZoom()));
				return source.getTileUrlFunction()(tileCoord, 1, projection) || null;
			}
			if (source instanceof ol.source.ImageWMS && source.getUrl()) {
				var half = 300000;
				var params = $.extend({
					SERVICE: "WMS",
					VERSION: "1.3.0",
					REQUEST: "GetMap",
					FORMAT: "image/png",
					TRANSPARENT: "false",
					CRS: "EPSG:3857",
					WIDTH: 160,
					HEIGHT: 100,
					BBOX: [centre[0] - half, centre[1] - half * 0.625, centre[0] + half, centre[1] + half * 0.625].join(",")
				}, source.getParams());
				return source.getUrl() + (source.getUrl().indexOf("?") === -1 ? "?" : "&") + $.param(params);
			}
		} catch (e) {
			logger("WARN", this.name + ": Unable to build thumbnail for base layer '" + layer.get("title") + "' - " + e);
		}
		return null;
	}

	/**
	 * Function: addBaseLayerControl
	 * @param (object) layer
	 * @param (boolean) allowLayerRemoval
	 * @returns () nothing
	 * Function that adds a base layer control to the layer control tab
	 */
	addBaseLayerControl(layer, allowLayerRemoval) {
		// Get the template and clone it
		var clone = $(".lc-baselayer-template").clone(true);

		// Remove template class
		clone.removeClass("lc-baselayer-template");

		// Tag the layerId to this layer control element (functions downstream will make reference to this)
		clone.attr("layerId", ol.util.getUid(layer));

		// Configure and show baselayer control
		if (layer.get("visible")) clone.find("input").prop("checked", true);
		clone.find(".lc-baselayer-radio").attr("id", "lc-baselayer-radio-" + ol.util.getUid(layer));
		clone.find(".lc-baselayer-title").text(layer.get("title"));
		clone.find(".form-check-label").attr("for", "lc-baselayer-radio-" + ol.util.getUid(layer)); // associate label with radio button (so clicking on label also changes state)
		var thumbnailUrls = app.plugins.LayerController.getBaseLayerThumbnailUrls(layer);
		var thumbnail = clone.find(".lc-baselayer-thumb");
		var thumbnailImg = $("<img>").attr({ alt: "", loading: "lazy" }).appendTo(thumbnail);
		var tryNextThumbnail = function () {
			if (!thumbnailUrls.length) {
				thumbnailImg.remove();
				thumbnail.addClass("lc-baselayer-thumb-empty");
				return;
			}
			thumbnailImg.attr("src", thumbnailUrls.shift());
		};
		thumbnailImg.on("error", tryNextThumbnail);
		tryNextThumbnail();
		clone.show();

		// Show layer remove button if requested
		if (allowLayerRemoval) clone.find(".lc-remove-baselayer-btn").show();

		// Add baselayer control event handlers
		clone.find(".lc-baselayer-radio").change(function () {
			var layerId = $(this).closest(".lc-baselayer-control").attr("layerId");
			app.plugins.LayerController.switchBaseMap(layerId);
		});
		
		/*
		// Register layer spy listener
		clone.find(".lc-baselayer-radio").on("contextmenu", function () {
			var layerId = $(this).closest(".lc-baselayer-control").attr("layerId");
			startLayerSpy(layerId);
		});
		*/

		// Register layer remove event handler if requested
		if (allowLayerRemoval) {
			clone.find(".lc-remove-baselayer-btn").click(function () {
				var layerId = $(this).closest(".lc-baselayer-control").attr("layerId");
				app.plugins.LayerController.removeLayer(layerId);
			});
		}

		// Show overlays fieldset
		app.plugins.LayerController.tabContent.find(".lc-fs-baselayers").show();

		// Add (prepend) control to fieldset
		app.plugins.LayerController.tabContent.find(".lc-fs-baselayers .lc-fs-content").prepend(clone);
	}

	/**
	 * Function: updateOverlayGroupCounter
	 * @param (object) header
	 * @returns () nothing
	 * Function that updates the number of layers in the overlay group
	 */
	updateOverlayGroupCounter(header) {
		// Get the number of elements in the list corresponding to the given header
		const count = $(header).next(".ui-accordion-content").find(".lc-overlay-group-list").children().length;
		// Update header text
		$(header).find(".counter").text(count);
	}

	// Normalize an endpoint for matching configured WMS capabilities.
	normalizeServiceUrl(url) {
		try {
			var parsedUrl = new URL(url, window.location.href);
			return (parsedUrl.origin + parsedUrl.pathname).replace(/\/+$/, "").toLowerCase();
		} catch (e) {
			return String(url || "").replace(/\/+$/, "").toLowerCase();
		}
	}

	// Prefer exact names, and only match across namespaces when the local name is unique.
	findCapabilitiesLayer(layers, layerName) {
		var unqualifiedName = layerName.substring(layerName.lastIndexOf(":") + 1);
		var exact = null;
		var candidates = [];
		var visit = function(items) {
			(items || []).forEach(function(capLayer) {
				if (capLayer.Name === layerName) exact = capLayer;
				else if (capLayer.Name && capLayer.Name.substring(capLayer.Name.lastIndexOf(":") + 1) === unqualifiedName) {
					candidates.push(capLayer);
				}
				visit(capLayer.Layer);
			});
		};
		visit(layers);
		return exact || (candidates.length === 1 ? candidates[0] : null);
	}

	// Find the cached capabilities entry for a single-layer WMS overlay.
	getOverlayCapabilitiesLayer(layer) {
		var source = layer.getSource();
		if (!(source instanceof ol.source.ImageWMS || source instanceof ol.source.TileWMS)) return null;

		var layerName = String(source.getParams().LAYERS || "");
		if (!layerName || layerName.indexOf(",") !== -1) return null;
		var sourceUrl = (source instanceof ol.source.TileWMS) ? (source.getUrls() || [])[0] : source.getUrl();
		var normalizedUrl = this.normalizeServiceUrl(sourceUrl);
		var match = null;
		$.each(this.pcfg.additionalSources || [], function(index, additionalSource) {
			if (additionalSource.type === "arcgis-online-search") return;
			if (app.plugins.LayerController.normalizeServiceUrl(additionalSource.url) !== normalizedUrl) return;
			var gcJson = app.plugins.LayerController.getCapabilitiesCache[app.plugins.LayerController.getAdditionalSourceCacheKey(additionalSource)];
			var capLayer = (gcJson && gcJson.Capability) ? app.plugins.LayerController.findCapabilitiesLayer([gcJson.Capability.Layer], layerName) : null;
			if (capLayer) {
				match = capLayer;
				return false;
			}
		});
		return match;
	}

	// Prefer styles attached to the overlay, then consult cached capabilities.
	getOverlayLayerStyles(layer) {
		if (Array.isArray(layer.get("availableStyles"))) return layer.get("availableStyles");
		var capLayer = this.getOverlayCapabilitiesLayer(layer);
		return capLayer && Array.isArray(capLayer.Style) ? capLayer.Style : [];
	}

	// Fit the map to a valid advertised, explicit, or loaded layer extent.
	zoomToOverlayLayer(layerId) {
		var layer = getLayerById(layerId);
		if (!layer) {
			bootbox.alert("The layer is no longer available.");
			return;
		}
		var extent = layer.getExtent();
		var source = layer.getSource();
		var capLayer = this.getOverlayCapabilitiesLayer(layer);
		var geographicExtent = layer.get("geographicExtent") || (capLayer && capLayer.EX_GeographicBoundingBox);
		// Prefer a complete advertised extent over the features currently loaded in the map.
		if (!extent && Array.isArray(geographicExtent) && geographicExtent.length === 4 &&
			geographicExtent.every(Number.isFinite) && !ol.extent.isEmpty(geographicExtent)) {
			extent = ol.proj.transformExtent(geographicExtent, "EPSG:4326", app.map.getView().getProjection());
		}
		if (!extent && source instanceof ol.source.Cluster) source = source.getSource();
		if (!extent && source && typeof source.getExtent === "function") extent = source.getExtent();
		if (!extent || extent.length !== 4 || !extent.every(Number.isFinite) || ol.extent.isEmpty(extent)) {
			bootbox.alert("No extent is available for this layer.");
			return;
		}
		app.map.getView().fit(extent, { duration: 700, maxZoom: 18 });
	}

	// Recognize URL-added, configured, and clustered WFS overlays.
	isWFSOverlayLayer(layer) {
		var descriptor = layer.get("layerAdderDescriptor");
		if (descriptor && descriptor.layerAdderType === "vectorWFS") return true;
		var source = layer.getSource();
		if (source instanceof ol.source.Cluster) source = source.getSource();
		if (!source) return false;
		if (typeof source.getFormat === "function" && source.getFormat() instanceof ol.format.WFS) return true;
		var url = source.layerUrl || (typeof source.getUrl === "function" ? source.getUrl() : null);
		return typeof url === "string" && /(?:[?&]service=wfs(?:&|#|$)|\/wfs(?:[/?#]|$))/i.test(url);
	}

	// Change scale without moving the centre or altering the layer's visibility checkbox.
	zoomToVisibleOverlayLayer(layerId) {
		var layer = getLayerById(layerId);
		if (!layer) {
			bootbox.alert("The layer is no longer available.");
			return;
		}
		var view = app.map.getView();
		var capabilities = this.getOverlayCapabilitiesLayer(layer) || layer.get("layerAdderDescriptor") || {};
		var minScale = Number(capabilities.MinScaleDenominator ?? layer.get("minScaleDenominator") ?? 0);
		var maxScale = Number(capabilities.MaxScaleDenominator ?? layer.get("maxScaleDenominator") ?? 0);
		var metersPerUnit = view.getProjection().getMetersPerUnit();
		if (!Number.isFinite(minScale) || !Number.isFinite(maxScale) || minScale < 0 || maxScale < 0 ||
			!Number.isFinite(metersPerUnit) || metersPerUnit <= 0) {
			bootbox.alert("The layer's visibility scale limits are unavailable or invalid.");
			return;
		}

		// WMS scale denominators use a standard 0.28 mm pixel, not the display scale helper.
		// Maximum resolution and minimum zoom are exclusive in OpenLayers.
		var insideLimit = 1 - 1e-9;
		var minResolution = Math.max(view.getMinResolution(), layer.getMinResolution(),
			view.getResolutionForZoom(layer.getMaxZoom()), minScale * 0.00028 / metersPerUnit);
		var maxResolution = Math.min(view.getMaxResolution(), layer.getMaxResolution() * insideLimit,
			Number.isFinite(layer.getMinZoom()) ? view.getResolutionForZoom(layer.getMinZoom()) * insideLimit : Infinity,
			maxScale > 0 ? maxScale * 0.00028 / metersPerUnit * insideLimit : Infinity);
		var currentResolution = view.getResolution();
		var resolution = Math.max(minResolution, Math.min(currentResolution, maxResolution));
		resolution = view.getConstrainedResolution(resolution);
		// A snapped zoom level must also land inside the layer's visible range.
		if (resolution < minResolution) resolution = view.getConstrainedResolution(minResolution, 1);
		if (resolution > maxResolution) resolution = view.getConstrainedResolution(maxResolution, -1);
		if (!Number.isFinite(resolution) || resolution < minResolution || resolution > maxResolution) {
			bootbox.alert("This layer has no visible scale within the map's zoom limits.");
			return;
		}
		if (resolution !== currentResolution) view.animate({ resolution: resolution, duration: 700 });
	}

	// Open controls for an overlay's transparency and available WMS styles.
	openOverlayStylingWindow(layerId) {
		var layer = getLayerById(layerId);
		if (!layer) {
			bootbox.alert("The layer is no longer available.");
			return;
		}
		if (!app.plugins.MultiFloatingWindow) {
			logger("ERROR", "LayerController: MultiFloatingWindow is required for Layer Styling");
			bootbox.alert("Layer Styling requires the MultiFloatingWindow plugin.");
			return;
		}
		var windowId = "lc-layer-styling-" + layerId;
		var content = $("<div></div>").addClass("p-2");
		$("<p></p>").addClass("fw-bold").text(layer.get("title")).appendTo(content);
		var transparencyId = "lc-overlay-transparency-" + layerId;
		var transparencyGroup = $("<div></div>").addClass("input-group input-group-sm mb-2").appendTo(content);
		$("<label></label>").addClass("input-group-text").attr("for", transparencyId).text("Layer Transparency").appendTo(transparencyGroup);
		var transparency = $("<input>").attr({
			id: transparencyId, type: "range", min: 0, max: 1, step: 0.1
		}).addClass("form-control form-control-sm form-range lc-overlay-transparency").val(1 - layer.getOpacity()).appendTo(transparencyGroup);
		// Apply slider input immediately without rounding the layer on window open.
		var lastTransparency = transparency.val();
		transparency.on("input change", function() {
			if (getLayerById(layerId) !== layer) {
				bootbox.alert("The layer is no longer available.");
				return;
			}
			var newTransparency = transparency.val();
			if (newTransparency !== lastTransparency) {
				layer.setOpacity(1 - Number(newTransparency));
				lastTransparency = newTransparency;
				rememberState();
			}
		});
		var controller = this;
		var source = layer.getSource();
		var styleContent = $("<div></div>").appendTo(content);
		var isWms = source instanceof ol.source.ImageWMS || source instanceof ol.source.TileWMS;
		var sourceUrl = isWms ? (source instanceof ol.source.TileWMS ? (source.getUrls() || [])[0] : source.getUrl()) : null;
		var layerName = isWms ? String(source.getParams().LAYERS || "") : "";
		var renderStyles = function(styles) {
			styleContent.empty();
			if (!styles.length) {
				$("<p></p>").text("No selectable styles are available for this layer.").appendTo(styleContent);
				return;
			}
			var choices = styles.slice();
			if (!choices.some(function(style) { return !style.Name; })) choices.unshift({ Name: "", Title: "Default" });
			$("<p></p>").addClass("small text-muted").text("Choose how this layer will be displayed on the map.").appendTo(styleContent);
			var options = $("<div></div>").addClass("lc-overlay-style-options").attr({
				role: "radiogroup",
				"aria-label": "Layer style"
			}).appendTo(styleContent);
			controller.renderStyleOptions(options, choices, "lc-overlay-style-" + layerId, source.getParams().STYLES || "", sourceUrl);
			options.on("change", "input", function() {
				if (getLayerById(layerId) !== layer || layer.getSource() !== source) {
					bootbox.alert("The layer is no longer available.");
					return;
				}
				if (this.value !== (source.getParams().STYLES || "")) controller.setOverlayLayerStyle(layer, this.value);
			});
		};
		var cachedLayer = isWms ? this.getOverlayCapabilitiesLayer(layer) : null;
		if (!isWms || !layerName || layerName.indexOf(",") !== -1 || Array.isArray(layer.get("availableStyles")) || cachedLayer) {
			renderStyles(isWms ? this.getOverlayLayerStyles(layer) : []);
		} else {
			styleContent.text("Loading available styles...");
			var capabilitiesUrl;
			try {
				if (!sourceUrl) throw new Error("Missing WMS service URL");
				capabilitiesUrl = this.getServiceUrl(new URL(sourceUrl, window.location.href).href);
			} catch (error) {
				logger("ERROR", "LayerController: Invalid WMS URL for style discovery - " + error.message);
				styleContent.text("Unable to load layer styles: invalid WMS service URL.");
			}
			if (capabilitiesUrl) {
				$.ajax({
					url: capabilitiesUrl, type: "GET", dataType: "xml", timeout: 20000,
					data: { SERVICE: "WMS", REQUEST: "GetCapabilities", VERSION: "1.3.0" },
					xhrFields: { withCredentials: !!layer.get("withCredentials") }
				}).done(function(xml) {
					try {
						var capabilities = new ol.format.WMSCapabilities().read(xml);
						var rootLayer = capabilities && capabilities.Capability && capabilities.Capability.Layer;
						if (!rootLayer) throw new Error("Missing WMS Capability.Layer");
						var capLayer = controller.findCapabilitiesLayer([rootLayer], layerName);
						if (!capLayer) throw new Error("Layer not found in WMS capabilities: " + layerName);
						if (layer.getSource() !== source) return;
						var styles = Array.isArray(capLayer.Style) ? capLayer.Style : [];
						layer.set("availableStyles", styles);
						renderStyles(styles);
					} catch (error) {
						logger("ERROR", "LayerController: Unable to discover WMS styles - " + error.message);
						styleContent.text("Unable to load layer styles: " + error.message);
					}
				}).fail(function(jqXHR, textStatus) {
					var message = controller.getServiceRequestError(jqXHR, textStatus);
					logger("ERROR", "LayerController: Unable to discover WMS styles - " + message);
					styleContent.text("Unable to load layer styles: " + message);
				});
			}
		}
		app.plugins.MultiFloatingWindow.open(windowId, "Layer Styling", content, 400, 300);
	}

	// Apply a WMS style, refresh its legend, and persist the map state.
	setOverlayLayerStyle(layer, styleName) {
		layer.getSource().updateParams({ STYLES: styleName });
		var layerId = ol.util.getUid(layer);
		this.refreshOverlayLegend(layerId);
		rememberState();
	}

	/**
	 * Function: addOverlayLayerControl
	 * @param (object) layer
	 * @param (boolean) allowLayerRemoval
	 * @returns () nothing
	 * Function that adds a overlay layer control to the layer control tab
	 */
	addOverlayLayerControl(layer, allowLayerRemoval) {
		// Get the template and clone it
		var clone = $(".lc-overlay-template").clone(true);

		// Remove template class
		clone.removeClass("lc-overlay-template");

		// Tag the layerId to this layer control element (functions downstream will make reference to this)
		clone.attr("layerId", ol.util.getUid(layer));
		clone.attr("id", "lc-overlay-control-" + ol.util.getUid(layer));

		// Configure and show overlay control
		if (layer.get("visible")) clone.find("input").prop("checked", true);
		clone.find(".lc-overlay-chkbox").attr("id", "lc-overlay-chkbox-" + ol.util.getUid(layer));
		clone.find(".form-check-label").text(layer.get("title"));
		clone.find(".form-check-label").attr("id", "lc-ol-title-" + ol.util.getUid(layer));
		clone.find(".form-check-label").attr("for", "lc-overlay-chkbox-" + ol.util.getUid(layer)); // associate label with checkbox (so clicking on label also changes state)
		clone.find(".lc-layer-toolbox").attr("id", "lc-layer-toolbox-" + ol.util.getUid(layer));
		clone.find(".lc-legend").attr("id", "lc-legend-div-" + ol.util.getUid(layer));
		// Associate the toggle with its legend and layer name for assistive technology.
		clone.find(".lc-overlay-legend-btn").attr({
			"aria-controls": "lc-legend-div-" + ol.util.getUid(layer),
			"aria-describedby": "lc-ol-title-" + ol.util.getUid(layer)
		});
		$(clone).show();

		// Register toggle visibility checkbox 
		clone.find(".lc-overlay-chkbox").change(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.toggleLayerVisibility(this.checked, layerId);
		});

		// Register show legend button
		clone.find(".lc-overlay-legend-btn").click(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.showOverlayLegend(layerId);
		});

		// Register layer actions without changing visibility or removal permissions.
		clone.find(".lc-overlay-zoom-menu-btn").click(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.zoomToOverlayLayer(layerId);
		});
		if (this.isWFSOverlayLayer(layer)) {
			clone.find(".lc-overlay-zoom-visible-menu-btn").hide();
		} else {
			clone.find(".lc-overlay-zoom-visible-menu-btn").click(function () {
				var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
				app.plugins.LayerController.zoomToVisibleOverlayLayer(layerId);
			});
		}
		clone.find(".lc-overlay-styling-menu-btn").click(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.openOverlayStylingWindow(layerId);
		});
		// Only advertise attribute viewing for explicitly configured layers.
		if (layer.get("attributeViewer") === true) {
			clone.find(".lc-overlay-attributes-menu-btn").show().click(function () {
				var viewer = app.plugins.AttributeTableViewer;
				if (!viewer || !$("#ATV-layer-list").length) {
					bootbox.alert("The Attribute Viewer is not available or has not finished loading.");
					return;
				}
				if (!layer.getSource() || typeof layer.getSource().getFeatures !== "function" || !Array.isArray(layer.get("fields"))) {
					bootbox.alert("This layer does not have the features and fields required by the Attribute Viewer.");
					return;
				}
				// The viewer lists visible layers, so enable the layer through its normal control first.
				if (!layer.getVisible()) clone.find(".lc-overlay-chkbox").prop("checked", true).trigger("change");
				if ($("#bottom-bar").css("display") === "none") showBottomBar();
				viewer.getConfiguredLayers(layer);
			});
		}

		// Register layer modify button
		clone.find(".lc-modify-overlay-btn").click(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.openModifyOverlayDialog(layerId);
		});

		// Register layer error button (a click should refresh the layer)
		clone.find(".lc-overlay-error-btn").click(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.refreshLayer(layerId);
		});

		// Show and register layer remove button requested
		if (allowLayerRemoval) {
			clone.find(".lc-overlay-remove-menu-divider").show();
			clone.find(".lc-overlay-remove-menu-btn").show();
			clone.find(".lc-overlay-remove-menu-btn").click(function () {
				var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
				app.plugins.LayerController.removeLayer(layerId);
			});
		}

		// Show & register layer download button if configured (and if available)
		if (app.plugins.LayerController.pcfg.layerDownloads && app.plugins.LayerController.pcfg.layerDownloads.enabled) {
			clone.find(".lc-overlay-download-menu-btn").show();
			if (layer.getSource() instanceof ol.source.ImageWMS 
			|| layer.getSource() instanceof ol.source.TileWMS
			|| layer.getSource() instanceof ol.source.Vector) {
				clone.find(".lc-overlay-download-menu-btn").click(function () {
					var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
					app.plugins.LayerController.downloadOverlayLayer(layerId);
				});
			} else {
				clone.find(".lc-overlay-download-menu-btn").addClass("lc-overlay-btn-disabled");
				clone.find(".lc-overlay-download-menu-btn").attr("title", "");
			}
		}

		// Register the layer refresh menu button
		clone.find(".lc-overlay-refresh-menu-btn").click(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.refreshLayer(layerId);
		});

		// Register the layer view metadata menu button
		clone.find(".lc-overlay-metadata-menu-btn").click(function () {
			var layerId = $(this).closest(".lc-overlay-control").attr("layerId");
			app.plugins.LayerController.viewLayerMetadata(layerId);
		});

		// If layer grouping should be displayed
		if (!app.plugins.LayerController.showLayerGrouping){
			
			// Add (prepend) control to overlays fieldset (default behaviour if layer grouping is disabled)
			app.plugins.LayerController.tabContent.find(".lc-fs-overlays .lc-fs-content").prepend(clone);
		
		// If layer grouping should not be displayed
		} else {
			
			// Define th group name
			var groupName;
			if (typeof layer.get('group')!== "undefined") {
				 groupName = layer.get("group");
			}

			// The case where the user has defined a group name for some layer's but not all in app-config.js
			if ((typeof layer.get('title')!== "undefined") && app.plugins.LayerController.showLayerGrouping) {
				if (!groupName) {
					groupName = "Additional Layers";
				}
			}
			// Check if the groupName is already present in the groups map
			if (this.groups.has(groupName)) {
				// Find the HTML div for the group
				const groupDiv = app.plugins.LayerController.tabContent.find(".lc-overlay-group").filter(function() {
					return $(this).data("groupName") === groupName;
				});
				
				// Append the clone to this the list corresponding to the above group
				groupDiv.find("ul").prepend(clone);

				// Update the counter for the corresponding group
				const header = groupDiv.find(".ui-accordion-header");
				app.plugins.LayerController.updateOverlayGroupCounter(header);
				app.plugins.LayerController.reorderOverlayLayers();
				
			// Otherwise, create a new group
			} else {
				if (typeof layer.get("title") !== "undefined") {					
					// Add the new group to the groups map
					this.groups.add(groupName);
				
					// Create a div element for the group
					const groupDiv = $("<div class='lc-overlay-group'></div>").data("groupName", groupName);
					
					// Append a header to the group
					groupDiv.append($("<h3 class='lc-overlay-group-header-text'></h3>").text(groupName));
					
					// Append a body div to the group
					const groupBody = $("<div class='lc-overlay-group-body'></div>");
				
					// Append a list element to the body
					const groupUl = $("<ul class='lc-overlay-group-list'></ul>");
					groupBody.append(groupUl);
	
					// Append the clone as a list element to the ul
					groupUl.prepend(clone);
	
					// Append the group body to the group div
					groupDiv.append(groupBody);
					
					// Append the group div to the layer controller tab
					if (groupName == "Additional Layers"){
						// Append to the bottom of the list if the group is Additional Layers
						app.plugins.LayerController.tabContent.find("#lc-fs-overlay-content").append(groupDiv)
					}else{
						app.plugins.LayerController.tabContent.find("#lc-fs-overlay-content").prepend(groupDiv)
					}
					
					// Initialize the dropdown accordions
					$(".lc-overlay-group").accordion({
						collapsible: true,
						active: false,
						create: function(event, ui) {
							// Initialize the counters when the accordions are created
							$(this).find(".ui-accordion-header").each(function() {
								$(this).append('<span class="counter"></span>');
								app.plugins.LayerController.updateOverlayGroupCounter($(this));
							});
						},
						heightStyle: "content",
					});

					app.plugins.LayerController.reorderOverlayLayers();
	
					// Make the overlay layers within each group sortable (so user can change stack order)
					$(".lc-overlay-group-list").sortable({
						connectWith: ".lc-overlay-group-list",
						containment: "#lc-fs-overlay-content",
						update: function(event, ui) {
							// When an item is dropped, update the sort order
							$(".lc-overlay-group").each(function(){
								$(this).find(".ui-accordion-header").each(function() {
									app.plugins.LayerController.updateOverlayGroupCounter($(this));
								});
						
							});
							app.plugins.LayerController.reorderOverlayLayers();
							rememberState();
						},
					});
				}
			}
		}
		
		// Show overlays fieldset
		app.plugins.LayerController.tabContent.find(".lc-fs-overlays").show();

		// Update the layer status
		this.watchLayerStatus(layer, clone[0]);
		app.plugins.LayerController.showLayerStatus(ol.util.getUid(layer));
		// Coalesce source and style changes, including batches of added features.
		this.refreshOverlayLegend(ol.util.getUid(layer));
		if (layer instanceof ol.layer.Vector) {
			let pending = false;
			const key = layer.on("change", function() {
				if (pending) return;
				pending = true;
				setTimeout(function() {
					pending = false;
					if (!document.documentElement.contains(clone[0])) {
						ol.Observable.unByKey(key);
						return;
					}
					const controller = app.plugins.LayerController;
					if (controller.usesVectorLegend(layer) || (!layer.get("legendImageUrl") && layer.get("wmsLegend"))) {
						controller.refreshOverlayLegend(ol.util.getUid(layer));
					}
				}, 0);
			});
		}
	}

	// Observe the counters after they change, regardless of source listener registration order.
	watchLayerStatus(layer, control) {
		var keys = layer.on(["change:loadingCount", "change:loadedCount", "change:errorCount"], function() {
			if (!document.documentElement.contains(control)) {
				ol.Observable.unByKey(keys);
				return;
			}
			app.plugins.LayerController.showLayerStatus(ol.util.getUid(layer));
		});
	}

	/**
	 * Function: showOverlayLayerDetails
	 * @param () none
	 * @returns () nothing
	 * Function that shows the selected layer's details
	 */
	showOverlayLayerDetails() {
		// Get the selected layer detail
		var selectedLayerIndex = this.selectedAddableLayerIndex;
		var store = this.selectedAddableLayerList === "url" ? this.urlAddableLayerStore : this.addableLayerStore;
		var selectedLayer = store[selectedLayerIndex];

		// Start the details table
		var details = "<table><tbody>";

		// Add the title and source if they exist
		if (selectedLayer.Title) details += "<tr><td class='lc-layer-details-content-td-label'>Title:</td><td>" + selectedLayer.Title + "</td></tr>";
		if (selectedLayer.sourceName) details += "<tr><td class='lc-layer-details-content-td-label'>Source:</td><td>" + selectedLayer.sourceName + "</td></tr>";
		if (selectedLayer.layerType) details += "<tr><td class='lc-layer-details-content-td-label'>Type:</td><td>" + selectedLayer.layerType + "</td></tr>";

		// Add keywords if they exist
		if (selectedLayer.KeywordList) {
			if (selectedLayer.KeywordList.length > 0) {
				details += "<tr><td class='lc-layer-details-content-td-label'>Keywords:</td><td>";
				details += selectedLayer.KeywordList.join(", ");
				details += "</td></tr>";
			}
		}

		// Add the abstract if it exists
		if (selectedLayer.Abstract) details += "<tr><td class='lc-layer-details-content-td-label'>Abstract:</td><td>" + selectedLayer.Abstract + "</td></tr>";

		// Add details URLs if they exist
		if (selectedLayer.MetadataURL) {
			if (selectedLayer.MetadataURL.length > 0) {
				details += "<tr><td class='lc-layer-details-content-td-label'>Links:</td><td>";
				$.each(selectedLayer.MetadataURL, function (i, mdUrl) {
					if (mdUrl.OnlineResource) {
						details += "<a href='" + mdUrl.OnlineResource + "' target='_blank'>" + mdUrl.OnlineResource + "</a>";
					}
				});
				details += "</td></tr>";
			}
		}
		if (selectedLayer.serviceUrl) details += "<tr><td class='lc-layer-details-content-td-label'>Service URL:</td><td><a href='" + selectedLayer.serviceUrl + "' target='_blank'>" + selectedLayer.serviceUrl + "</a></td></tr>";

		//Complete the details table
		details += "</tbody></table>";

		// Add the generated table to the display and show it
		$("#lc-layer-details-content").html(details);
		$("#lc-layer-details").show();
	}

	/**
	 * Function: addOverlayLayer
	 * @param (integer) addableLayerStore index
	 * @returns () nothing
	 * Function that adds a layer to the map using its store index
	 */
	addOverlayLayer(index, listType) {
		// Get the selected layer detail
		var store = listType === "url" ? this.urlAddableLayerStore : this.addableLayerStore;
		var selectedLayer = store[index];
		if (!selectedLayer) return;
		if (index === this.selectedAddableLayerIndex && (listType || "browse") === this.selectedAddableLayerList) {
			var selectedStyle = $("input[name='lc-layer-style']:checked").val();
			if (typeof selectedStyle === "string") selectedLayer = $.extend({}, selectedLayer, { selectedStyle: selectedStyle });
		}
		// Contruct the layer
		var layer = app.plugins.LayerController.createAdditionalSourceLayer(selectedLayer);
		if (app.plugins.LayerController.showLayerGrouping) layer.set("group","Additional Layers");


		// Register the overlay layer with OMBC
		registerOverlayWithOMBC(layer);

		// Add the layer to the map
		app.map.addLayer(layer);

		// Set the layer zIndex (by getting the next available zIndex)
		layer.setZIndex(nextAvailableOverlayLayerZIndex());

		// Add layer as control to layer switcher
		app.plugins.LayerController.addOverlayLayerControl(layer, true);

		this.clearAddableLayerSelection();

		// Remember application state if available and configured
		rememberState();

		trackAnalyticsEvent(this.name, "Add Layer", selectedLayer.Title,null);
	}

	/**
	 * Function: removeLayer
	 * @param (integer) layerId
	 * @returns () nothing
	 * Function that removes a layer from the map
	 */
	removeLayer(layerId) {
		// Find the layer to remove (by it's ID)
		var layerToRemove;

		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (ol.util.getUid(layer) == layerId) {
				layerToRemove = layer;
			}
		});

		if (layerToRemove) trackAnalyticsEvent(this.name, "Remove Layer", layerToRemove.get("title"),null);

		// Loop through the div's that have the layerId attribute and remove them
		$(".lc-fs-overlays .lc-fs-contentg").children("div").each(function () {
			if ($(this).attr("layerId") == layerId) {
				$(this).remove();
			}
		});
	
		// Remove the layer from the overlay fieldset (if exists)
		if (!app.plugins.LayerController.showLayerGrouping) {
			$(".lc-fs-overlays .lc-fs-content").children("div").each(function () {
				if ($(this).attr("layerId") == layerId) {
					$(this).remove();
				}
			});
		} else {
			const overlayId = "#lc-overlay-control-" + layerId;
			const header = $(overlayId).closest(".lc-overlay-group-body").siblings("h3");
			$(overlayId).remove(); 
			app.plugins.LayerController.updateOverlayGroupCounter(header);
		}

		// Remove the layer from the baselayer fieldset (if exists)
		$(".lc-fs-baselayers .lc-fs-content").children("div").each(function () {
			if ($(this).attr("layerId") == layerId) {
				$(this).remove();
			}
		});

		// If layer is a base layer and is turned on when its removed, try to turn on some other base layer
		if (layerToRemove.get("type") == "base" && layerToRemove.getVisible() === true) {
			if ($(".lc-fs-baselayers .lc-fs-content").children("div").length > 0) {
				$(".lc-fs-baselayers .lc-fs-content").children("div").first().find("input").prop("checked", true);
				$(".lc-fs-baselayers .lc-fs-content").children("div").first().find("input").change()
			}
		}

		// Hide overlays fieldset if empty
		if ($(".lc-fs-overlays .lc-fs-content").children("div").length == 0) {
			app.plugins.LayerController.tabContent.find(".lc-fs-overlays").hide();
		}

		// Remove the layer from the map
		if (layerToRemove) app.map.removeLayer(layerToRemove);

		// Remember application state if available and configured
		rememberState();
	}

	/**
	 * Function: downloadOverlayLayer
	 * @param (integer) layerId
	 * @returns () nothing
	 * Function that issues a request to download an overlay layer
	 */
	downloadOverlayLayer(layerId) {
		// Find the layer to remove
		var layerToDownload;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (layer.get("type") != "base") {
				if (ol.util.getUid(layer) == layerId) {
					layerToDownload = layer;
				}
			}
		});

		// Define the max features that can be downloaded (defaults to 500)
		var maxFeatures = 500;
		if (app.plugins.LayerController.pcfg.layerDownloads && app.plugins.LayerController.pcfg.layerDownloads.maxFeatures) {
			maxFeatures = app.plugins.LayerController.pcfg.layerDownloads.maxFeatures;
		}

		// Continue if a valid layer was found
		if (layerToDownload) {

			// ImageWMS layers have a single url in their source, TileWMS have multiple
			var layerUrl = "";
			if (layerToDownload.get("source").urls) {
				layerUrl = layerToDownload.getSource().getUrls()[0];
			} else {
				layerUrl = layerToDownload.getSource().getUrl();
			}
			
			// If no layer url is defined, then try getting the vector Source
			if (!layerUrl && layerToDownload.getSource().layerUrl) {
				layerUrl = layerToDownload.getSource().layerUrl;
			}
			
			// Finally, if no layer url is defined here, bail
			if (!layerUrl) {
				bootbox.dialog({
					title: "Error",
					message: "<p class='text-center'>Cannot download layer.  Please contact your administrator.<br></p>",
					closeButton: true,
					centerVertical: true
				});
				logger("ERROR", "LayerController: Misconfigured layer (no defined layerUrl in layer source)");
				return;
			}

			// Get layer name (Image/Tile vs Vector)
			var layerName;
			if (layerToDownload.getSource() instanceof ol.source.ImageWMS || layerToDownload.getSource() instanceof ol.source.TileWMS) {
				$.each(layerToDownload.getSource().getParams(), function (parameterName, parameterValue) {
					if (parameterName.toUpperCase() == "LAYERS") layerName = parameterValue;
				});
			} else {
				layerName = layerToDownload.getSource().layerName;
			}
				
			// Finally, if no layer name is defined, bail
			if (!layerName) {
				bootbox.dialog({
					title: "Error",
					message: "<p class='text-center'>Cannot download layer.  Please contact your administrator.<br></p>",
					closeButton: true,
					centerVertical: true
				});
				logger("ERROR", "LayerController: Misconfigured layer (no defined layerName in layer source)");
				return;
			}
			
			// Get the WFS output formats and output projections for this layer
			var exportOutputFormats = layerToDownload.get("exportOutputFormats");
			var exportOutputProjections = layerToDownload.get("exportOutputProjections");
			// Load the form
			$.ajax({
				type: "GET",
				url: app.plugins.LayerController.layerDownloaderContentFile
			}).done(function (response) {
				// Get the form from the response
				var lForm = $(response);

				// Populate the export layer input (readonly)
				lForm.find("#lc-output-layer").val(layerToDownload.get("title"));

				// Populate the export output formats select box
				$.each(exportOutputFormats, function (exportOutputFormatId, exportOutputFormat) {
					lForm.find("#lc-output-format").append("<option value='" + exportOutputFormatId + "'>" + exportOutputFormat.name + "</option>");
				});

				// Populate the export output projections select box
				$.each(exportOutputProjections, function (index, exportOutputProjection) {
					lForm.find("#lc-output-projection").append("<option value='" + exportOutputProjection.value + "'>" + exportOutputProjection.name + "</option>");
				});

				// Register the output format change listener
				lForm.find("#lc-output-format").on("change", function (e) {
					lForm.find("#lc-output-projection").prop("disabled", false);
					var outputFormatId = $(this).val();
					var outputFormat = exportOutputFormats[outputFormatId];
					if (outputFormat.requiredSrs) {
						lForm.find("#lc-output-projection").val(outputFormat.requiredSrs)
						lForm.find("#lc-output-projection").prop("disabled", true);
					}
				});
				lForm.find("#lc-output-format").change();

				// Define and option the downloader dialog
				bootbox.dialog({
					title: "Download Layer",
					message: lForm,
					centerVertical: true,
					buttons: {
						download: {
							label: "Download",
							className: "btn-primary",
							callback: function (result) {
								// Get the selected output format
								var outputFormatId = $("#lc-output-format").val();
								var outputFormat = exportOutputFormats[outputFormatId];

								// Formulate the request parameters (WFS)
								if (outputFormat.service.toUpperCase() == "WFS") {
									// Get selected output projection
									var outputProjection = $("#lc-output-projection").val();
	
									// Get the current map extent (in bbox format for selected output projection)
									var bbox = app.map.getView().calculateExtent(app.map.getSize());
									var outputBbox = ol.proj.transformExtent(bbox, app.map.getView().getProjection().getCode(), outputProjection);
	
									// Get geometry column
									var geometryColumn = "GEOMETRY";
									layerToDownload.getProperties().attributes.forEach(function(attr){
										if (attr.type == "gml:Geometry") {
											geometryColumn = attr.name;
										}
									})			
									
									// Use current map extent as BBOX
									var cqlFilter = "BBOX("+geometryColumn+","+outputBbox.join(",")+",'"+outputProjection+"')";
									
									// Add any existing CQL_FILTERs
									var cqlFilterStack = layerToDownload.get("cqlFilterStack");
									var cqlFilterObject = cqlFilterStack;//.CRTreporter;
									
									Object.values(cqlFilterObject).forEach((val) => {
										 cqlFilter += " AND " + val;
									});

									// Define URL query parameters
									var urlParameters = {
										service: "WFS",
										version: outputFormat.version,
										request: outputFormat.request,
										typeNames: layerName,
										outputFormat: outputFormat.format,
										srsName: outputProjection,
										count: maxFeatures, // may be over-ridden by server
										cql_filter: cqlFilter
									}

									// Formulate the request parameters (WMS)
								} else if (outputFormat.service.toUpperCase() == "WMS") {
									// Get selected output projection
									var outputProjection = "EPSG:4326";
	
									// Get the current map extent (in bbox format for selected output projection)
									var bbox = app.map.getView().calculateExtent(app.map.getSize());
									var outputBbox = ol.proj.transformExtent(bbox, app.map.getView().getProjection().getCode(), outputProjection);		
									// Define URL query parameters
									var urlParameters = {
										service: "WMS",
										version: outputFormat.version,
										request: outputFormat.request,
										layers: layerName,
										format: outputFormat.format,
										width: 1024,
										height: 1024,
										maxFeatures: maxFeatures, // may be over-ridden by server
										bbox: outputBbox.join(",") + "," + outputProjection	
									}
										
									// Add any existing CQL_FILTERs
									var cqlFilterStack = layerToDownload.get("cqlFilterStack");
									if (cqlFilterStack) {
										var cqlFilterObject = cqlFilterStack;
										var cqlFilter = "";
										Object.values(cqlFilterObject).forEach((val) => {
											 cqlFilter += val + " AND ";
										});
										cqlFilter = cqlFilter.slice(0,-5);
										if (cqlFilter.length > 0) {
											urlParameters.cql_Filter = cqlFilter;
										}
									}
								} else {
									logger("ERROR", "LayerController: Unknown Export Type");
									return;
								}

								// Add propertyNames option if it exists
								if (outputFormat.propertyName) {
									urlParameters.propertyName = outputFormat.propertyName;
								}

								// Build the request URL (append parameters)
								var downloadUrl = layerUrl.replace(/\?.*$/, "") + "?" + $.param(urlParameters);

								// Download the file
								downloadFile(downloadUrl);
							}
						}
					}
				});

			});

		}
	}

	/**
	 * Function: showLayerStatus
	 * @param (integer) layerId
	 * @returns () nothing
	 * Function that shows the layer status (error, loading, nothing)
	 */
	showLayerStatus(layerId) {
		// Get the referenced layer
		var subjectLayer;
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			if (ol.util.getUid(layer) == layerId) {
				subjectLayer = layer;
			}
		});

		if (!subjectLayer) return;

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

		// Set status accordingly based on state
		switch (state) {
			case "ERROR":
				// Show error icon and hide loading animation
				$("#lc-overlay-control-"+layerId).find(".lc-overlay-error-btn").show();
				$("#lc-overlay-control-"+layerId).find(".lc-overlay-working").hide();
				logger("ERROR", $("#lc-ol-title-" + layerId).html() + " - Layer load error");
				break;

			case "LOADING":
				// Hide error icon and show loading animation
				$("#lc-overlay-control-"+layerId).find(".lc-overlay-error-btn").hide();
				$("#lc-overlay-control-"+layerId).find(".lc-overlay-working").show();
				break;

			default:
				// Hide error icon and loading animation
				$("#lc-overlay-control-"+layerId).find(".lc-overlay-error-btn").hide();
				$("#lc-overlay-control-"+layerId).find(".lc-overlay-working").hide();
				break;
		}
	}

	/**
	 * Function: reorderOverlayLayers
	 * @param () none
	 * @returns () nothing
	 * Function that stacks the overlay layers in the map in accordance to the layer controller order
	 */
	reorderOverlayLayers() {
		// Get the number of managed overlay layers
		var managedOverlayLayerCount = 0;
		
		// Get the list of overlay layers divs
		var overlayIdList = [];

		// Get the number of managed overlay layers if layer grouping is enabled
		if (app.plugins.LayerController.showLayerGrouping) {
			$(".lc-overlay-group-list").each(function(){
				$(this).children("div").each(function() {
					overlayIdList.push($(this).attr("layerid"));
					let thisLayerid = $(this).attr("layerid");
					// Read the destination group directly, independent of the control's internal markup.
					let thisGroup = $(this).closest(".lc-overlay-group").data("groupName");
					// Find that layer in the map and update its group
					$.each(app.map.getLayers().getArray(), function (index, layer) {
						if (ol.util.getUid(layer) == thisLayerid) {
							if (typeof layer.get('title') !== "undefined" && typeof thisGroup === "string" && thisGroup.length > 0) {
								layer.set('group', thisGroup);
							}

						}
					});		
				});
			})
			
			$(".lc-overlay-group").each(function(){
				$(this).find(".ui-accordion-header").each(function() {
					managedOverlayLayerCount += $(this).next(".ui-accordion-content").find(".lc-overlay-group-list").children().length;
				});
			});
		// Otherwise just get the number of overlay layers when layer grouping is disabled
		} else {
			managedOverlayLayerCount += $(".lc-fs-overlays .lc-fs-content").children("div").length;
			$(".lc-fs-overlays .lc-fs-content").children("div").each(function() {
				overlayIdList.push($(this).attr("layerid"));
			});
		}

		// Calculate the starting point for the zIndex
		var zIndex = app.StartIndexForOverlayLayers + managedOverlayLayerCount;

		// Loop through the list of overlay layer controls to determine new order
		overlayIdList.forEach(function (layerId) {
			
			// Find that layer in the map and set it's new zIndex
			$.each(app.map.getLayers().getArray(), function (index, layer) {
				if (ol.util.getUid(layer) == layerId) {
					layer.setZIndex(zIndex);
				}
			});
		
			// Deincrement the zIndex
			zIndex--;
		});
	
		// Remember application state if available and configured
		rememberState();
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
				logger("ERROR", app.plugins.LayerController.name + ": Plugin failed to initialize");
				return;
			}

			// Default style on layer load
			app.defaultStyle = {
				Point: new ol.style.Style({
					color: 'black',
					fill: new ol.style.Fill({ color: 'black' }),
					image: new ol.style.Icon({
						src: 'application/lib/open-iconic-1.1.1/svg/media-record.svg'
					})
				}),
				pointSize: 8,
				pointSymbol: 'media-record',
				MultiPoint: new ol.style.Style({
					color: 'black',
					fill: new ol.style.Fill({ color: 'black' }),
					image: new ol.style.Icon({
						src: 'application/lib/open-iconic-1.1.1/svg/media-record.svg'
					})
				}),
				LineString: new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "black",
						width: 2
					})
				}),
				MultiLineString: new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "black",
						width: 2
					})
				}),
				Polygon: new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "black",
						width: 4
					}),
					fill: new ol.style.Fill({
						color: "#94d2eb"
					})
				}),
				MultiPolygon: new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "black",
						width: 4
					}),
					fill: new ol.style.Fill({
						color: "#94d2eb"
					})
				})
			};

			// Set class variables
			app.plugins.LayerController.tabNav = tabNav;
			app.plugins.LayerController.tabContent = tabContent;

			// Add the base layers in the map to the layer switcher (by zIndex order)
			var zIndexes = [];
			$.each(app.map.getLayers().getArray(), function (index, layer) {
				if (layer.get("title") && layer.get("type") == "base") {
					var hideFromLayerController = layer.get("hideFromLayerController") ? layer.get("hideFromLayerController") : false;
					if (hideFromLayerController === false) zIndexes.push(layer.getZIndex());
				}
			});
			zIndexes.sort();
			$.each(zIndexes, function (index, zIndex) {
				$.each(app.map.getLayers().getArray(), function (index, layer) {
					if (zIndex == layer.getZIndex()) {
						if (layer.get("removable") === true) {
							app.plugins.LayerController.addBaseLayerControl(layer, true);
						} else {
							app.plugins.LayerController.addBaseLayerControl(layer, false);
						}
					}
				});
			});

			// Add the overlay layers in the map to the layer switcher (by zIndex order)
			var zIndexes = [];
			$.each(app.map.getLayers().getArray(), function (index, layer) {
				if (typeof (layer.get("title") !== "undefined") && layer.get("type") == "overlay") {
					if (typeof layer.get("group") !== "undefined") {
						if (layer.get("group").length > 0) {
							  app.plugins.LayerController.showLayerGrouping = true; // If any layer has a group, show layer grouping
						}
					}
					var hideFromLayerController = layer.get("hideFromLayerController") ? layer.get("hideFromLayerController") : false;
					if (hideFromLayerController === false) zIndexes.push(layer.getZIndex());
				}
			});
			zIndexes.sort();
			const visitedLayers = new Set(); // Used to ensure there are no duplicate layers
			$.each(zIndexes, function (index, zIndex) {
				$.each(app.map.getLayers().getArray(), function (index, layer) {
					if (zIndex == layer.getZIndex() && !visitedLayers.has(layer)) {
						visitedLayers.add(layer);
						if (layer.get("removable") === true) {
							app.plugins.LayerController.addOverlayLayerControl(layer, true);
						} else {
							app.plugins.LayerController.addOverlayLayerControl(layer, false);
						}
					}
				});
			});

			if (!app.plugins.LayerController.showLayerGrouping) {

				// Make the overlay layers sortable (so user can change stack order)
				$(".lc-fs-overlays .lc-fs-content").sortable({
					update: function (event, ui) {
						app.plugins.LayerController.reorderOverlayLayers();
					}
				});
			} else{
				// Change the font size of the dropdown-item if layer
				// grouping is enabled
				//$(".dropdown-item").css("font-size", "0.9em");
			}

			// Refresh grouped and ungrouped legends, including collapsed vector legends on zoom.
			let legendResolution = app.map.getView().getResolution();
			$(app.map).on("moveend", function (e) {
				const resolution = app.map.getView().getResolution();
				const resolutionChanged = resolution !== legendResolution;
				legendResolution = resolution;
				$(".lc-fs-overlays .lc-fs-content").find(".lc-overlay-control").each(function () {
					var layerId = $(this).attr("layerId");
					if (layerId) {
						const layer = app.map.getLayers().getArray().find((item) => ol.util.getUid(item) == layerId);
						if (layer && app.plugins.LayerController.usesVectorLegend(layer)) {
							if (resolutionChanged) app.plugins.LayerController.refreshOverlayLegend(layerId);
						} else if ($("#lc-legend-div-" + layerId).css("display") != "none") {
							app.plugins.LayerController.refreshOverlayLegend(layerId);
						}
					}
				});
			});

			// The URL service adder is available even without a configured layer catalogue.
			if (!app.plugins.LayerController.pcfg.additionalSources) app.plugins.LayerController.pcfg.additionalSources = [];
			{
				// Keep visible results in sync with layers added or removed anywhere in the app.
				app.map.getLayers().on(["add", "remove"], function() {
					app.plugins.LayerController.updateAddableLayerButtons();
				});

				// Show the fieldset
				app.plugins.LayerController.tabContent.find(".lc-fs-layer-adder").show();
				$("#lc-service-form").on("submit", function(event) {
					event.preventDefault();
					app.plugins.LayerController.connectUrlService();
				});
				$("#lc-service-url").on("input", function() {
					try {
						var serviceType = app.plugins.LayerController.getUrlServiceType($(this).val());
						if (serviceType) $("#lc-service-type").val(serviceType);
					} catch (error) {
						// Partial URLs are validated on submit, not while the user is typing.
						$("#lc-service-status").text("");
					}
				});

				// Populate the source filter (only useful when more than one source is configured)
				var sourceNames = [];
				$.each(app.plugins.LayerController.pcfg.additionalSources, function (index, source) {
					if (source.name && sourceNames.indexOf(source.name) === -1) sourceNames.push(source.name);
				});
				if (sourceNames.length > 1) {
					$.each(sourceNames, function (index, sourceName) {
						$("#lc-source-filter").append(new Option(sourceName, sourceName));
					});
					$("#lc-source-filter").show();
				}
				$("#lc-source-filter").on("change", function () {
					app.plugins.LayerController.clearAddableLayerSelection();
					var searchTerm = $("#lc-filter-input").val();
					app.plugins.LayerController.renderAddableLayers(!!(searchTerm && searchTerm.trim()) || !!$(this).val());
				});

				// Register the filter input
				$("#lc-filter-input").on("input", function () {
					// Clear pending search/filter if another is issued soon after
					if (app.plugins.LayerController.searchTimer) {
						clearTimeout(app.plugins.LayerController.searchTimer);
						app.plugins.LayerController.searchTimer = null;
					}

					// Wait a tick before executing search/filter
					app.plugins.LayerController.searchTimer = setTimeout(function () {
						app.plugins.LayerController.searchForLayers($("#lc-filter-input").val());
					}, 650);
				});

				$("#lc-matching-layers, #lc-url-matching-layers").on("click", ".lc-toggle-addable-layer", function () {
					var controller = app.plugins.LayerController;
					var index = Number($(this).attr("data-layer-index"));
					var listType = $(this).closest("#lc-url-matching-layers").length ? "url" : "browse";
					if (controller.selectedAddableLayerIndex === index && controller.selectedAddableLayerList === listType) {
						controller.clearAddableLayerSelection();
					} else {
						controller.selectAddableLayer(index, listType);
					}
				});

				$("#lc-matching-layers, #lc-url-matching-layers").on("click", ".lc-add-addable-layer", function () {
					var button = $(this);
					var listType = button.closest("#lc-url-matching-layers").length ? "url" : "browse";
					app.plugins.LayerController.addOverlayLayer(Number(button.attr("data-layer-index")), listType);
					// Briefly show the check while leaving the Added label in place.
					if (button.hasClass("lc-add-addable-layer-added")) {
						var check = $('<span class="lc-added-check" aria-hidden="true">&#10003; </span>').prependTo(button);
						setTimeout(function() { check.remove(); }, 1500);
					}
				});

				// Register the clear filter button
				$("#lc-clear-filter-btn").on("click", function () {
					clearTimeout(app.plugins.LayerController.searchTimer);
					$("#lc-filter-input").val("");
					app.plugins.LayerController.searchForLayers(null);
				});

				// Register the right-click on layer list function
				$("#lc-matching-layers").on("contextmenu", function (e) {
					e.preventDefault();

					// Allow adding all filtered layers (if count is 75 or less)
					var filteredCount = app.plugins.LayerController.getSourceFilteredLayerIndexes().length;
					if (!app.plugins.LayerController.searchForLayersIsWorking && $("#lc-filter-input").val() != "" && filteredCount > 0 && filteredCount <= 75) {
						$("#lc-filter-input-context-menu").css({
							display: "block",
							position: "absolute",
							top: (e.pageY - 125),
							left: (e.pageX - 0)
						}).show();
					}
					return;

				});
				
				// Hide context menu if anything is clicked
				$(document).bind("click", function (event) {
					$("#lc-filter-input-context-menu").hide();
				});

				// Register the add filtered layers button click
				$("#lc-add-all-filtered-layers").click(function () {
					$.each(app.plugins.LayerController.getSourceFilteredLayerIndexes(), function (i, index) {
						app.plugins.LayerController.addOverlayLayer(index);
					});
				});

				// Pre-cache all of the GetCapabilities 
				app.plugins.LayerController.cacheGetCapabilities();

				// Log success
				logger("INFO", app.plugins.LayerController.name + ": Plugin successfully loaded");
			}
		}

		// Add the tab
		addSideBarTab(this.tabName, this.tabContentFile, callback);

	}
}