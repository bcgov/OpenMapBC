class UploadSpatial {
  constructor() {
    this.name = "UploadSpatial";
    this.version = 1.0;
    this.author = "";
    this.pcfg = getPluginConfig(this.name);
    this.contentFile = "application/plugins/UploadSpatial/content.html";
    this.addPlugin();
  }

  resolveUploadType(item, file) {
    const fileName = ((file && file.name) || "").toLowerCase();
    if (fileName.endsWith(".kml")) return "application/vnd.google-earth.kml+xml";
    if (fileName.endsWith(".kmz")) return "application/vnd.google-earth.kmz";
    if (fileName.endsWith(".zip")) return "application/x-zip-compressed";
    if (fileName.endsWith(".geojson") || fileName.endsWith(".json")) return "application/json";

    const mimeType = (item && item.type) || (file && file.type) || "";
    const mimeMap = {
      "application/vnd.google-earth.kml+xml": "application/vnd.google-earth.kml+xml",
      "application/vnd.google-earth.kmz": "application/vnd.google-earth.kmz",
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

  registerUploadSpatial() {
    const target = document.getElementById("map");
    this.dropZone = $("#map #drop-zone");

    const formats = {
      kml: new ol.format.KML({ extractStyles: true }),
      json: new ol.format.GeoJSON(),
    };
    const format = {
      getType: () => "text",
      readFeatures: (text, options) => {
        const isKml = text.trimStart().startsWith("<");
        const type = isKml ? "application/vnd.google-earth.kml+xml" : "application/json";
        try {
          const features = (isKml ? formats.kml : formats.json).readFeatures(text, options);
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

    // Archive parsing is asynchronous, whereas OpenLayers formats are synchronous.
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

      if (types.some((type) => type === "application/x-zip-compressed" || type === "application/vnd.google-earth.kmz")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        // Let OpenLayers handle native formats even when archives are dropped alongside them.
        files.forEach((file, index) => {
          const type = types[index];
          if (type === "application/x-zip-compressed" || type === "application/vnd.google-earth.kmz") {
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
