/**
 * Shim for the OpenLayers full build (ol.js).
 *
 * The ol-mapbox-style UMD bundle (olms.js) expects the following internal
 * OpenLayers modules to be available on the global `ol` namespace, but the
 * full build does not export them. They are small, stable constant enums,
 * so they are re-declared here (values taken verbatim from OpenLayers
 * v10.11.0 sources).
 *
 * Load this script after ol.js and before olms.js.
 */
(function (ol) {
	'use strict';

	if (!ol) {
		return;
	}

	// ol/ImageState
	if (ol.ImageState === undefined) {
		ol.ImageState = {
			IDLE: 0,
			LOADING: 1,
			LOADED: 2,
			ERROR: 3,
			EMPTY: 4
		};
	}

	// ol/TileState
	if (ol.TileState === undefined) {
		ol.TileState = {
			IDLE: 0,
			LOADING: 1,
			LOADED: 2,
			ERROR: 3,
			EMPTY: 4
		};
	}

	// ol/events/EventType
	ol.events = ol.events || {};
	if (ol.events.EventType === undefined) {
		ol.events.EventType = {
			CHANGE: 'change',
			ERROR: 'error',
			BLUR: 'blur',
			CLEAR: 'clear',
			CONTEXTMENU: 'contextmenu',
			CLICK: 'click',
			DBLCLICK: 'dblclick',
			DRAGENTER: 'dragenter',
			DRAGOVER: 'dragover',
			DROP: 'drop',
			FOCUS: 'focus',
			KEYDOWN: 'keydown',
			KEYPRESS: 'keypress',
			KEYUP: 'keyup',
			LOAD: 'load',
			RESIZE: 'resize',
			TOUCHMOVE: 'touchmove',
			WHEEL: 'wheel'
		};
	}
})(typeof ol !== 'undefined' ? ol : undefined);
