class StreetView {
	
	setActiveState(active) {
		$("#sv-streeview-location-btn").toggleClass("active", active);
		$("#sv-streetview-btn").toggleClass("active", active);
	}
	
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "StreetView";
		this.displayName = "Street View";
		this.wizardOption = "true";
		this.version = 1.1;
		this.author = "Jas Dhaul";
		this.pcfg = getPluginConfig(this.name);
		this.intervalProcessId;
		this.zonePosition = (this.pcfg.zonePosition) ? this.pcfg.zonePosition : "bottom-right";
						
		this.addPlugin();
	}
	
    /**
	 * Function: mapClickFunction
	 * @param () none
	 * @returns () nothing
	 * Function that registers the map click and opens google maps street view
	 */
	mapClickFunction(e){
		// Get the click coordinate in EPSG:4326
		var centreLL = ol.proj.transform(e.coordinate, app.map.getView().getProjection(), "EPSG:4326");
		
		// Reset the map's single click function to default
		resetDefaultMapSingleClickFunction();
		app.plugins.StreetView.setActiveState(false);
        
        // Get the lon and lat values
        const lon = centreLL[0];
        const lat = centreLL[1];
		
        // Create the google maps URL for this location
		const url = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + lat + "," + lon;

        // Open the google maps URL in a new tab
        window.open(url);
	}

	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {
		if (!document.getElementById("sv-streetview-style")) {
			const style = document.createElement("style");
			style.id = "sv-streetview-style";
			style.textContent = "#sv-streeview-location-btn.active button{background:linear-gradient(160deg,rgba(245,126,53,.95),rgba(208,76,42,.92));border-color:rgba(245,126,53,.95);box-shadow:0 0 0 2px rgba(245,126,53,.25);}#sv-streeview-location-btn.active button img{opacity:1;}";
			document.head.appendChild(style);
		}
		
        // Load in the button icon
		var iconSrc = '<img src="./application/plugins/StreetView/img/icon.png" width="15" height="15">';
		
        // Create the streetview button
        var button = document.createElement('button');
        button.id = "sv-streetview-btn";
		button.innerHTML = iconSrc; // Streeview icon

		let basemapEnabled = false;

		// Loop through the list of plugins and check if the basemap plugin is enabled
		for (var i = 0; i < app.config.plugins.length; i++) {
			if (app.config.plugins[i].name == "BasemapSwitcher") {
				basemapEnabled = true;
			}
		}
		
		
        // Create the streetview location div
		var element = document.createElement('div');
		element.title = "Streetview location";
		element.id = "sv-streeview-location-btn";
		element.className = 'streetview-location-btn ol-control';

		element.appendChild(button);

		// set location of map control element
		addMapControl(element, this.zonePosition);

		// Add the click event to the streetview location button
        $("#sv-streeview-location-btn").click(function() {
			trackAnalyticsEvent(app.plugins.StreetView.name, "Street View Clicked", null, null);
			const isActive = $("#sv-streeview-location-btn").hasClass("active");

			if (isActive) {
				resetDefaultMapSingleClickFunction();
				app.plugins.StreetView.setActiveState(false);
				return;
			}

			// Redirect the map's single click function to this mapClickFunction
		    redirectMapSingleClickFunction("crosshair", app.plugins.StreetView.mapClickFunction);
			app.plugins.StreetView.setActiveState(true);
        });
	
		// Log success
		logger("INFO", this.name + ": Plugin successfully loaded");
	}
}