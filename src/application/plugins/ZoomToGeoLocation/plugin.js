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
		var icon = document.createElement('img');
		icon.src = "./application/plugins/ZoomToGeoLocation/img/location.svg";
		icon.width = 24;
		icon.height = 24;
		icon.alt = "";
		button.appendChild(icon);
		
		var element = document.createElement('div');
		element.title = "Zoom to your location";
		element.id = "device-location-btn";
		element.className = 'device-location-btn ol-control';
		element.appendChild(button);

		addMapControl(element, this.zonePosition);

		button.type = "button";
		button.setAttribute("aria-label", "Zoom to your location");
		button.addEventListener("click", () => {
			// Prevent overlapping requests and show feedback while the device finds a fix.
			if (button.disabled) return;
			button.disabled = true;
			button.setAttribute("aria-busy", "true");
			element.title = "Getting device location...";
			trackAnalyticsEvent(this.name, "Zoom To GeoLocation Clicked", null, null);

			getGeoLocation(function(geoLoc, error) {
				button.disabled = false;
				button.removeAttribute("aria-busy");
				element.title = "Zoom to your location";
				if (error) {
					var messages = {
						0: "Geolocation is not supported by this browser.",
						1: "Location access was denied. Allow location access for this site in your browser settings.",
						2: "Your location is unavailable. Check that device location services are enabled.",
						3: "Getting your location timed out. Please try again."
					};
					bootbox.dialog({
						title: "Device location",
						message: messages[error.code] || "Cannot determine your current location. Please try again.",
						closeButton: true
					});
					return;
				}

				// Use the same fix for both common helpers so the marker and map stay aligned.
				if (showBlip) showGeoLocationOnMap(undefined, geoLoc);
				zoomToGeoLocation(app.config.map.zoom.max, geoLoc);
			}, {
				enableHighAccuracy: this.pcfg.enableHighAccuracy === true,
				timeout: 5000,
				maximumAge: 30000
			});
		});

	
		// Log success
		logger("INFO", this.name + ": Plugin successfully loaded");
	}
}