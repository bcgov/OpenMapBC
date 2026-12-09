/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 *
 *          File: classes.js
 *       Creator: Volker Schunicht
 *       Purpose: 
 *	    Required: 
 *       Changes: 
 *		   Notes: Houses generic OMBC classes.
 *
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

/**
 * Class: UberSearch
 * @param () none
 * @returns () nothing
 * Class responsbile for instantiating and executing an uber search
 */
class UberSearch {

	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		// Set misc variables
		app.uberSearchTimer = null;		
		var iconFeature = new ol.Feature({ geometry: new ol.geom.Point([0,0])});
		const iconStyle = new ol.style.Style({image: new ol.style.Icon({
			anchor:[0.5,0.5],
			displacement: [0, 24],			
			src:"application/img/GeoCoderMarker.png"})});
		iconFeature.setStyle(iconStyle);
		const iconSource = new ol.source.Vector({features: [iconFeature]});
		const iconLayer = new ol.layer.Vector({source: iconSource, name: "uberIcon"});
		
		// Prevent the default submit for the uberSearch form
		$("#frmUberSearch").on('submit',function(e){
			e.preventDefault();
		});
		
		// Register input category autocomplete
		$("#uberSearch").catcomplete({
			minLength: 3,
			source: this.execute,
			autoFocus: true,
			select: function(event, selection) {
				// Get the selected item data
				var data = selection.item.data;
				
				// If the selection has geometry
				if (data.geometry && data.geometry.type && data.geometry.coordinates) {				
					// Convert to an Openlayers feature
					var olFeature = convertToOpenLayersFeature("GeoJSON", data);					
					
					// Highlight and zoom to feature
					zoomToFeature(olFeature);
					var centre = app.map.getView().getCenter();
					
					// Place mark to indicate where we zoomed to
					app.map.removeLayer(iconLayer); // remove any previous marker	
					iconFeature.getGeometry().setCoordinates(centre);
					app.map.addLayer(iconLayer);
					iconLayer.setZIndex(nextAvailableOverlayLayerZIndex());
					
					// Marker already indicates a point, so no highlight required
					if (olFeature.getGeometry().getType() != 'Point') highlightFeature(olFeature); 
					
					// If is mobile and sidebar is visible, close the sidebar
					if (isMobile() && $("#sidebar").is(":visible")) hideSidebar();

				}	
			}
		});
		
		// Register the uberSearch clear button
		$("#uberSearchClearBtn").on("click",function() {
			$("#uberSearch").val("");
			clearHighlightedFeatures();
			app.map.removeLayer(iconLayer);
		});
		
		// Instantiate the available search engines
		this.searchEngines = [];
	}
	
	/**
	 * Function: search
	 * @param () none
	 * @returns () nothing
	 * Function that executes the search
	 */
	execute(request, callback, options) {
		// Define the variables that will track/accumulate the results
		var completeList = [];
		var completedCount = 0;
		
		// Clear pending search if another request was issued soon after
		if (app.uberSearchTimer) {
			clearTimeout(app.uberSearchTimer);
			app.uberSearchTimer = null;
		}

		// Wait a tick before executing search/filter
		app.uberSearchTimer = setTimeout(function () {
			
			// Add the ubersearch spinner
			var spinner = new Spinner(app.spinnerOptionsTextInput).spin($("#frmUberSearch")[0]);
			
			// Define the call back function for each individal search engine
			var accumulator = function(list) {
				completeList = completeList.concat(list);
				completedCount++;
				if (completedCount >= app.uberSearch.searchEngines.length) {
					callback(completeList);
					spinner.stop();
				}
			}
			
			// Call each identified query function
			$.each(app.uberSearch.searchEngines, function(index, searchEngine) {
				searchEngine(request, accumulator, options);
			});
			
		}, 250);
		
	}
}

/**
 * Class: RotationDial
 * @param (object) options (optional: target, duration)
 * @returns () nothing
 * Custom OpenLayers control that renders a circular compass dial. The centre
 * arrow always points north and resets the rotation when clicked, while a
 * draggable dot on the rim can be moved around the circle to rotate the map.
 */
class RotationDial extends ol.control.Control {

	/**
	 * Function: constructor
	 * @param (object) options (optional: target, duration)
	 * @returns () nothing
	 * Function that builds the dial DOM and wires up the drag/click events
	 */
	constructor(options) {
			options = options || {};

			// Build the control container
			var element = document.createElement("div");
			element.className = "ombc-rotation-dial ol-unselectable ol-control";

			// Build the circular dial face
			var face = document.createElement("div");
			face.className = "ombc-rotation-dial-face";
			element.appendChild(face);

			// Build the centre arrow button (points north, click resets rotation)
			var arrow = document.createElement("button");
			arrow.className = "ombc-rotation-dial-arrow";
			arrow.type = "button";
			arrow.title = "Reset rotation to north";
			arrow.setAttribute("aria-label", "Reset rotation to north");
			face.appendChild(arrow);

			// Rotate the decorative compass needle separately from the reset button.
			var arrowIcon = document.createElement("span");
			arrowIcon.className = "ombc-rotation-dial-arrow-icon";
			arrowIcon.setAttribute("aria-hidden", "true");
			arrow.appendChild(arrowIcon);

			// Build the rotating arm that carries the drag dot around the rim
			var arm = document.createElement("div");
			arm.className = "ombc-rotation-dial-arm";
			face.appendChild(arm);

			// Build the draggable dot that rides the rim of the dial
			var handle = document.createElement("div");
			handle.className = "ombc-rotation-dial-handle";
			handle.title = "Drag to rotate the map";
			handle.setAttribute("role", "slider");
			handle.setAttribute("tabindex", "0");
			handle.setAttribute("aria-label", "Map rotation");
			handle.setAttribute("aria-valuemin", "-180");
			handle.setAttribute("aria-valuemax", "180");
			arm.appendChild(handle);

			// Register the element with the OpenLayers control base class
			super({
				element: element,
				target: options.target
			});

			// Store references and state for later use
			this.face_ = face;
			this.arrowIcon_ = arrowIcon;
			this.arm_ = arm;
			this.handle_ = handle;
			this.duration_ = options.duration !== undefined ? options.duration : 250;
			this.dragging_ = false;
			this.renderedRotation_ = undefined;

			// Register the drag events on the dot (pointer capture keeps the drag alive outside the dial)
			var self = this;
			handle.addEventListener("pointerdown", function(event) { self.handleDragStart_(event); });
			handle.addEventListener("pointermove", function(event) { self.handleDragMove_(event); });
			handle.addEventListener("pointerup", function(event) { self.handleDragEnd_(event); });
			handle.addEventListener("pointercancel", function(event) { self.handleDragEnd_(event); });

			// Register keyboard rotation on the dot for accessibility
			handle.addEventListener("keydown", function(event) { self.handleKeyDown_(event); });

			// Register the centre arrow click to reset the rotation back to north
			arrow.addEventListener("click", function(event) {
				event.preventDefault();
				self.resetNorth_();
			});
	}

	/**
	 * Function: render
	 * @param (object) mapEvent
	 * @returns () nothing
	 * Function called by OpenLayers on postrender to sync the dial with the view rotation
	 */
	render(mapEvent) {
			var frameState = mapEvent.frameState;
			if (!frameState) return;

			// Only update the DOM when the rotation has actually changed
			var rotation = frameState.viewState.rotation;
			if (rotation === this.renderedRotation_) return;
			this.renderedRotation_ = rotation;

			// Rotate the north arrow and the dot arm to match the view
			var transform = "rotate(" + rotation + "rad)";
			this.arrowIcon_.style.transform = transform;
			this.arm_.style.transform = transform;

			// Update the accessibility values with the rotation in degrees (normalized to +/-180)
			var degrees = Math.round(rotation * 180 / Math.PI);
			degrees = ((degrees + 180) % 360 + 360) % 360 - 180;
			this.handle_.setAttribute("aria-valuenow", String(degrees));
			this.handle_.setAttribute("aria-valuetext", degrees + " degrees");
	}

	/**
	 * Function: handleDragStart_
	 * @param (object) pointer event
	 * @returns () nothing
	 * Function that begins dragging the rim dot
	 */
	handleDragStart_(event) {
			event.preventDefault();
			event.stopPropagation();
			this.dragging_ = true;
			this.element.classList.add("ombc-rotation-dial-dragging");
			this.handle_.setPointerCapture(event.pointerId);
			this.handle_.focus();
	}

	/**
	 * Function: handleDragMove_
	 * @param (object) pointer event
	 * @returns () nothing
	 * Function that converts the pointer position into a view rotation while dragging
	 */
	handleDragMove_(event) {
			if (!this.dragging_) return;
			var map = this.getMap();
			if (!map) return;

			// Measure the angle of the pointer relative to the dial centre (0 = up, clockwise positive)
			var rect = this.face_.getBoundingClientRect();
			var centreX = rect.left + rect.width / 2;
			var centreY = rect.top + rect.height / 2;
			var rotation = Math.atan2(event.clientX - centreX, centreY - event.clientY);

			// Snap to 45 degree increments when the shift key is held
			if (event.shiftKey) {
				var step = Math.PI / 4;
				rotation = Math.round(rotation / step) * step;
			}

			// Apply the rotation to the view (render() syncs the dial back)
			map.getView().setRotation(rotation);
	}

	/**
	 * Function: handleDragEnd_
	 * @param (object) pointer event
	 * @returns () nothing
	 * Function that finishes dragging the rim dot
	 */
	handleDragEnd_(event) {
			if (!this.dragging_) return;
			this.dragging_ = false;
			this.element.classList.remove("ombc-rotation-dial-dragging");
			if (this.handle_.hasPointerCapture(event.pointerId)) {
				this.handle_.releasePointerCapture(event.pointerId);
			}
	}

	/**
	 * Function: handleKeyDown_
	 * @param (object) keyboard event
	 * @returns () nothing
	 * Function that rotates the view with the arrow keys when the dot has focus
	 */
	handleKeyDown_(event) {
			var map = this.getMap();
			if (!map) return;

			// Rotate 5 degrees per key press, or reset with the home key
			var step = 5 * Math.PI / 180;
			var view = map.getView();
			if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
				view.setRotation(view.getRotation() - step);
				event.preventDefault();
			} else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
				view.setRotation(view.getRotation() + step);
				event.preventDefault();
			} else if (event.key === "Home") {
				this.resetNorth_();
				event.preventDefault();
			}
	}

	/**
	 * Function: resetNorth_
	 * @param () none
	 * @returns () nothing
	 * Function that animates the view rotation back to north
	 */
	resetNorth_() {
			var map = this.getMap();
			if (!map) return;
			var view = map.getView();
			var rotation = view.getRotation();
			if (rotation === 0) return;

			// Animate along the shortest path back to north
			if (rotation < -Math.PI) {
				rotation += 2 * Math.PI * Math.ceil((-Math.PI - rotation) / (2 * Math.PI));
				view.setRotation(rotation);
			} else if (rotation > Math.PI) {
				rotation -= 2 * Math.PI * Math.ceil((rotation - Math.PI) / (2 * Math.PI));
				view.setRotation(rotation);
			}
			view.animate({ rotation: 0, duration: this.duration_ });
	}
}
