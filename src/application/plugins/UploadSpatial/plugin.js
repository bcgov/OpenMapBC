class UploadSpatial {
  constructor() {
    this.name = "UploadSpatial";
    this.version = 1.0;
    this.author = "";
    // Per-app settings can override the built-in messages without requiring them.
    this.pcfg = $.extend(true, {}, {
      unsupportedTypeMessage: "Unsupported file type. Use KML, KMZ, GPX, zipped shapefile, GeoJSON, JSON, or GeoTIFF.",
      "application/vnd.google-earth.kml+xml": {
        dropMessage: "Drop KML file here",
        processingMessage: "Processing KML...",
        errorMessage: "File must be a valid KML",
      },
      "application/vnd.google-earth.kmz": {
        dropMessage: "Drop KMZ file here",
        processingMessage: "Processing KMZ...",
        errorMessage: "File must be a valid KMZ",
      },
      "application/gpx+xml": {
        dropMessage: "Drop GPX file here",
        processingMessage: "Processing GPX...",
        errorMessage: "File must be a valid GPX",
      },
      "image/tiff": {
        dropMessage: "Drop GeoTIFF file here",
        processingMessage: "Processing GeoTIFF...",
        errorMessage: "File must be a valid georeferenced GeoTIFF with a supported projection",
      },
      "application/x-zip-compressed": {
        dropMessage: "Drop zipped shapefile here",
        processingMessage: "Processing shapefile...",
        errorMessage: "File must be a valid zipped shapefile",
      },
      // Both .geojson and .json use the application/json configuration.
      "application/json": {
        dropMessage: "Drop GeoJSON or JSON file here",
        processingMessage: "Processing GeoJSON...",
        errorMessage: "File must be valid GeoJSON",
      },
    }, getPluginConfig(this.name));
    this.contentFile = "application/plugins/UploadSpatial/content.html";
    this.addPlugin();
  }

  resolveUploadType(item, file) {
    const fileName = ((file && file.name) || "").toLowerCase();
    if (fileName.endsWith(".kml")) return "application/vnd.google-earth.kml+xml";
    if (fileName.endsWith(".kmz")) return "application/vnd.google-earth.kmz";
    if (fileName.endsWith(".gpx")) return "application/gpx+xml";
    if (fileName.endsWith(".tif") || fileName.endsWith(".tiff")) return "image/tiff";
    if (fileName.endsWith(".zip")) return "application/x-zip-compressed";
    if (fileName.endsWith(".geojson") || fileName.endsWith(".json")) return "application/json";

    const mimeType = (item && item.type) || (file && file.type) || "";
    const mimeMap = {
      "application/vnd.google-earth.kml+xml": "application/vnd.google-earth.kml+xml",
      "application/vnd.google-earth.kmz": "application/vnd.google-earth.kmz",
      "application/gpx+xml": "application/gpx+xml",
      "image/tiff": "image/tiff",
      "image/geotiff": "image/tiff",
      "application/zip": "application/x-zip-compressed",
      "application/x-zip-compressed": "application/x-zip-compressed",
      "application/geo+json": "application/json",
      "application/json": "application/json",
      "text/geojson": "application/json",
      "text/json": "application/json",
      "text/plain": "application/json",
    };
    return mimeMap[mimeType] || null;
  }

  getUploadConfig(type) {
    return this.pcfg[type] || {
      dropMessage: "Drop file here",
      processingMessage: "Processing...",
      errorMessage: "Unsupported or invalid file",
    };
  }

  showError(type, error, message) {
    logger("ERROR", this.name + ": Failed to process upload - " + error.message);
    this.dropZone.html(message || this.getUploadConfig(type).errorMessage).css("visibility", "visible");
    clearTimeout(this.hideMessageTimer);
    this.hideMessageTimer = setTimeout(() => this.dropZone.css("visibility", "hidden"), 4000);
  }

  addFeatures(file, features) {
    if (!features.length) {
      throw new Error("No features found in " + file.name);
    }

    const vectorSource = new ol.source.Vector({ features: features });
    const vectorLayer = new ol.layer.Vector({
      source: vectorSource,
      title: file.name,
      type: "overlay",
      preventRefresh: true,
      featureStyle: $.extend(true, {}, app.defaultStyle),
    });
    vectorLayer.setStyle((feature) => this.getStyles(feature, vectorLayer));
    app.map.getView().fit(vectorSource.getExtent(), { duration: 700 });
    registerOverlayWithOMBC(vectorLayer);
    vectorLayer.dropped = true;
    app.map.addLayer(vectorLayer);
    vectorLayer.setZIndex(nextAvailableOverlayLayerZIndex());
    app.plugins.LayerController.addOverlayLayerControl(vectorLayer, true);
    this.dropZone.css("visibility", "hidden");
  }

  async readArchive(file, type) {
    const projection = app.map.getView().getProjection();
    if (type === "application/vnd.google-earth.kmz") {
      const archive = await new JSZip().loadAsync(file);
      const entry = Object.values(archive.files).find(
        (candidate) => !candidate.dir && candidate.name.toLowerCase().endsWith(".kml")
      );
      if (!entry) throw new Error("KMZ does not contain a KML file");
      const kml = await entry.async("string");
      return new ol.format.KML({ extractStyles: true }).readFeatures(kml, {
        dataProjection: "EPSG:4326",
        featureProjection: projection,
      });
    }

    const buffer = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("Unable to read file"));
      reader.onabort = () => reject(new Error("File reading was aborted"));
      reader.readAsArrayBuffer(file);
    });
    const geojson = await shp(buffer);
    const format = new ol.format.GeoJSON();
    const collections = Array.isArray(geojson) ? geojson : [geojson];
    return collections.flatMap((collection) => format.readFeatures(collection, {
      dataProjection: "EPSG:4326",
      featureProjection: projection,
    }));
  }

  async addGeoTIFF(file) {
    // Reject ordinary TIFFs before OpenLayers can fall back to pixel coordinates.
    const tiff = await GeoTIFF.fromBlob(file);
    const image = await tiff.getImage();
    image.getBoundingBox();
    // Sparse TIFFs can have every tile missing while declaring an unrelated no-data value.
    let allImagesEmpty = true;
    for (let index = 0, count = await tiff.getImageCount(); index < count; index++) {
      const current = index === 0 ? image : await tiff.getImage(index);
      const directory = current.fileDirectory;
      const tiled = directory.hasTag("TileOffsets") && directory.hasTag("TileByteCounts");
      const stripped = directory.hasTag("StripOffsets") && directory.hasTag("StripByteCounts");
      if (!tiled && !stripped) {
        allImagesEmpty = false;
        break;
      }
      const offsets = await directory.loadValue(tiled ? "TileOffsets" : "StripOffsets");
      const counts = await directory.loadValue(tiled ? "TileByteCounts" : "StripByteCounts");
      const offsetList = typeof offsets === "number" || typeof offsets === "bigint" ? [offsets] : offsets;
      const countList = typeof counts === "number" || typeof counts === "bigint" ? [counts] : counts;
      if (!offsetList || !countList || !offsetList.length || offsetList.length !== countList.length ||
          offsetList.some((offset, i) => offset > 0 && countList[i] > 0)) {
        allImagesEmpty = false;
        break;
      }
    }
    if (allImagesEmpty) {
      const error = new Error("GeoTIFF contains no stored image data");
      error.code = "EMPTY_GEOTIFF";
      throw error;
    }
    const source = new ol.source.GeoTIFF({ sources: [{ blob: file }], convertToRGB: "auto" });
    // GeoTIFF initialization reports failures through the source state, not getView().
    await new Promise((resolve, reject) => {
      const onChange = () => {
        const state = source.getState();
        if (state === "ready" || state === "error") {
          source.un("change", onChange);
          if (state === "error") reject(source.getError() || new Error("Unable to read GeoTIFF"));
          else resolve();
        }
      };
      source.on("change", onChange);
      onChange();
    });

    const projection = source.getProjection();
    const mapProjection = app.map.getView().getProjection();
    if (!projection || !ol.proj.get(projection.getCode())) {
      throw new Error("GeoTIFF projection is missing or not registered");
    }
    const view = await source.getView();
    const extent = ol.proj.transformExtent(view.extent, projection, mapProjection);
    if (!extent.every(Number.isFinite) || ol.extent.isEmpty(extent)) {
      throw new Error("GeoTIFF extent is invalid");
    }
    const layer = new ol.layer.WebGLTile({
      source: source,
      title: file.name,
      type: "overlay",
      preventRefresh: true,
    });
    // Surface tile decoding failures that happen after the raster is added.
    source.once("tileloaderror", (event) => {
      const error = event.tile.getError();
      this.showError("image/tiff", error || new Error("Unable to load GeoTIFF tile"));
    });
    // Keep raster uploads in the same overlay and layer-control workflow as vectors.
    registerOverlayWithOMBC(layer);
    layer.dropped = true;
    app.map.addLayer(layer);
    layer.setZIndex(nextAvailableOverlayLayerZIndex());
    app.plugins.LayerController.addOverlayLayerControl(layer, true);
    app.map.getView().fit(extent, { duration: 700 });
    this.dropZone.css("visibility", "hidden");
  }


  registerUploadSpatial() {
    const target = document.getElementById("map");
    this.dropZone = $("#map #drop-zone");

    const formats = {
      kml: new ol.format.KML({ extractStyles: true }),
      gpx: new ol.format.GPX(),
      json: new ol.format.GeoJSON(),
    };
    const format = {
      getType: () => "text",
      readFeatures: (text, options) => {
        const isXml = text.trimStart().startsWith("<");
        let type = "application/json";
        try {
          let selectedFormat = formats.json;
          if (isXml) {
            // GPX and KML are both XML, so select their parser from the root element.
            const xml = new DOMParser().parseFromString(text, "application/xml");
            const root = xml.documentElement;
            const isGpx = root.localName === "gpx" ||
              (root.localName === "parsererror" && /<(?:[A-Za-z_][\w.-]*:)?gpx(?:\s|\/?>)/i.test(text));
            type = isGpx ? "application/gpx+xml" : "application/vnd.google-earth.kml+xml";
            if (xml.getElementsByTagName("parsererror").length) throw new Error("Invalid XML");
            selectedFormat = isGpx ? formats.gpx : formats.kml;
          }
          const features = selectedFormat.readFeatures(text, options);
          if (!features.length) throw new Error("No features found");
          return features;
        } catch (error) {
          this.showError(type, error);
          return [];
        }
      },
    };
    const interaction = new ol.interaction.DragAndDrop({
      target: target,
      formatConstructors: [format],
    });
    interaction.on("addfeatures", (event) => {
      try {
        this.addFeatures(event.file, event.features);
      } catch (error) {
        this.showError(this.resolveUploadType(null, event.file), error);
      }
    });

    $(target).on("dragenter", (event) => {
      const dt = event.originalEvent.dataTransfer;
      const item = (dt.items && dt.items[0]) || null;
      const file = (dt.files && dt.files[0]) || null;
      const type = this.resolveUploadType(item, file);
      clearTimeout(this.hideMessageTimer);
      const message = item && item.kind !== "file"
        ? (this.pcfg.unsupportedTypeMessage || "Sorry, file type not supported")
        : this.getUploadConfig(type).dropMessage;
      this.dropZone.html(message).css("visibility", "visible");
    }).on("dragleave", (event) => {
      const relatedTarget = event.originalEvent.relatedTarget;
      if (!relatedTarget || !target.contains(relatedTarget)) {
        this.dropZone.css("visibility", "hidden");
      }
    });

    // Archives and GeoTIFFs need asynchronous handling outside vector formats.
    target.addEventListener("drop", (event) => {
      const files = Array.from(event.dataTransfer.files);
      const types = files.map((file) => this.resolveUploadType(null, file));
      if (!files.length || types.some((type) => !type)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.showError(null, new Error("Unsupported file type"),
          this.pcfg.unsupportedTypeMessage || "Sorry, file type not supported");
        return;
      }
      clearTimeout(this.hideMessageTimer);
      this.dropZone.html(this.getUploadConfig(types[0]).processingMessage).css("visibility", "visible");

      if (types.some((type) => type === "application/x-zip-compressed" || type === "application/vnd.google-earth.kmz" || type === "image/tiff")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        // Let OpenLayers handle native formats even when archives are dropped alongside them.
        files.forEach((file, index) => {
          const type = types[index];
          if (type === "image/tiff") {
            this.addGeoTIFF(file).catch((error) => this.showError(type, error,
              error.code === "EMPTY_GEOTIFF" ? error.message : undefined));
          } else if (type === "application/x-zip-compressed" || type === "application/vnd.google-earth.kmz") {
            this.readArchive(file, type)
              .then((features) => this.addFeatures(file, features))
              .catch((error) => this.showError(type, error));
          } else {
            interaction.handleDrop({ dataTransfer: { files: { length: 1, item: () => file } } });
          }
        });
      }
    }, true);

    app.map.addInteraction(interaction);
  }

  getStyles(feature, layer) {
    return layer.get("featureStyle")[feature.getGeometry().getType()];
  }

  addPlugin() {
    var callback = function (success, content) {
      if (!success) {
        logger("ERROR", app.plugins.UploadSpatial.name + ": Plugin failed to initialize");
        return;
      }
      $("#map").append(content);
      app.plugins.UploadSpatial.registerUploadSpatial();
      logger("INFO", app.plugins.UploadSpatial.name + ": Plugin successfully loaded");
    };
    loadTemplate(this.contentFile, callback);
  }
}
