class ZoomToGeoLocation {
	
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "ZoomToGeoLocation";
		this.version = 1.0;
		this.author = "Jas Dhaul";
		this.pcfg = getPluginConfig(this.name);
		this.intervalProcessId;	
		this.zonePosition = (this.pcfg.zonePosition) ? this.pcfg.zonePosition : "top-right";	
		this.addPlugin();
	}
	
	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin tab to the sidebar
	 */
	addPlugin() {
		
		var showBlip = this.pcfg.showBlip;
		var button = document.createElement('button');
		button.innerHTML = '⌖'; // Device location icon
		
		var element = document.createElement('div');
		element.title = "Device location!";
		element.id = "device-location-btn";
		element.className = 'device-location-btn ol-control';
		element.appendChild(button);

		addMapControl(element, this.zonePosition);

		$(".device-location-btn").click(function(){
			if (showBlip){
				showGeoLocationOnMap(); // Display the user locations blip on the map
			}
			zoomToGeoLocation(app.config.map.zoom.max); // Zoom into the user coordinates with the max zoom level
			trackAnalyticsEvent(app.plugins.ZoomToGeoLocation.name, "Zoom To GeoLocation Clicked", null, null);
		});

	
		// Log success
		logger("INFO", this.name + ": Plugin successfully loaded");
	}
}