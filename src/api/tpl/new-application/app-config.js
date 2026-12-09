app.config = {
	title: {
		desktop: "{{DESKTOP_TITLE}}",
		mobile: "{{MOBILE_TITLE}}"
	},
	version: 1.0,
	contact: {
		name: "Application Administrator",
		email: "someone@example.com"
	},
	//overrideStyle: "app-style.css",
	//overrideLogo: "app-logo.png",
	menuOptions: [
		{
			text: "Connected Services BC",
			iconCls: "oi oi-globe",
			action: "link",
			url: "https://www2.gov.bc.ca/gov/content/governments/organizational-structure/ministries-organizations/central-government-agencies/csbc"
		},
		{ divider: true },
		{
			text: "About",
			iconCls: "oi oi-info",
			action: "dialog",
			url: "configuration/{{CONFIG_NAME}}/about.html"
		}
	],
	rememberState: false,
	allowSessionManagement: false, 
	rewriteUrl: false,
	sidebar: {
		width: 450,
		openOnDesktopStart: true,
		openOnMobileStart: false
	},
	plugins: [
		{
			name: "Home",
			tabName: "Home",
			enabled: true
		},
		{
			name: "MultiFloatingWindow",
			enabled: true
		},
		{
			name: "LayerController",
			tabName: "Layers",
			enabled: true,
			additionalSources: [
				{
					name: "BCGW (Public)",
					url: returnEnvironmentUrl("bcgw-public") + "/ows"
				}
			]
		},
		{
			name: "SelectTool",
			tabName: "Select",
			geoCoderEnabled: true,			
			geoCoderApiKey: returnEnvironmentKey("bc-geocoder"),
			geoCoderMaxResults: 5,
			enabled: true
		},
		{
			name: "Markup",
			tabName: "Markup",
			enabled: true,
			zonePosition: "top-left",
			controls: {
				Point: true,
				LineString: true,
				Polygon: true,
				Text: true,
				Delete: true,
				Colour: true,
				Size: true
			},
			colour: {
				default: "#1abc9c", // turquoise
				allowRecent: true, // Allow recent colours to be used
				numberRecentColours: 5, // Number of recent colours to store
				palette: [
					"#1abc9c", // turquoise
					"#2ecc71", // emerald
					"#A5D46A", // lighter green
 					"#3498db", // peter river
					"#00A9FF", // light blue
					"#f1c40f", // sun flower
					"#f39c12", // orange
					"#e67e22", // carrot
					"#D67BFF", // pink
					"#BEADFA", // purple
					"#9376E0", // darker purple 
					"#FF6868", // almost red
					"#ecf0f1", // clouds
					"#bdc3c7", // silver
					"#95a5a6"  // concrete
				],
			},
			icons: {
				default:
					'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 8 8"> <path d="M3 0c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" transform="translate(1 1)" fill="%23ffffff"/> </svg>',
				palette: [
					"oi-media-record", // circle
					"oi-pin", // push pin
					"oi-bolt", // lightening bolt
					"oi-ban", // circle with slash
					"oi-bell", // bell
					"oi-arrow-circle-bottom", // arrow pointing down
					"oi-arrow-circle-left", // arrow pointing left
					"oi-arrow-circle-right", // arrow pointing right
					"oi-arrow-circle-top", // arrow pointing up
					"oi-cart", // shopping cart
					"oi-circle-x", // circle with x
					"oi-circle-check", // circle with check
					"oi-cloud", // cloud
					"oi-cloudy", // partly cloudy
					"oi-rain", // cloud with rain
					"oi-camera-slr", // camera
					"oi-compass", // compass
					"oi-dollar", // dollar sign
					"oi-droplet", // droplet
					"oi-flag", // flag
					"oi-fire", // fire
					"oi-flash", // arrow lightening bolt
					"oi-home", // house
					"oi-heart", // heart
					"oi-map-marker", // map marker
					"oi-magnifying-glass", // magnifying glass
					"oi-key", // key
					"oi-location", // compass arrow
					"oi-person", // single person
					"oi-people", // group of people
					"oi-pencil", // pencil
					"oi-move", // all four direction arrows
					"oi-musical-note", // musical note
					"oi-plus", // plus sign
					"oi-pie-chart", // pie chart
					"oi-star", // star
					"oi-tag", // price tag
					"oi-thumb-up", // thumb up
					"oi-thumb-down", // thumb down
					"oi-warning", // exclamation point in triangle
					"oi-video", // video camera
					"oi-wifi", // wifi
					"oi-media-stop", // square
					"oi-medical-cross", // medical cross
					"oi-moon", // half moon
				],
			},
			size: {
				default: 3,
				min: 1,
				max: 10,
			}
		},
		{
			name: "Identify2Popup",
			tabName: "Features",
			enabled: true,
			maxResults: 50
		},
		{
			name: "ZoomToGeoLocation",
			enabled: true,
			showBlip: true
		},
		{
			name: "UploadSpatial",
			tabName: "Upload",
			enabled: true,
			unsupportedTypeMessage:"Sorry, file type not supported",
			"application/vnd.google-earth.kml+xml": {
				dropMessage: "Drop file here",
				processingMessage: "Processing...",
				errorMessage: "File must be a valid KML"
			},
			"application/vnd.google-earth.kmz": {
				dropMessage: "Drop file here",
				processingMessage: "Processing...",
				errorMessage: "File must be a valid KMZ"
			},
			"application/x-zip-compressed": {
				dropMessage: "Drop file here",
				processingMessage: "Processing...",
				errorMessage: "File must be a zipped shapefle"
			},
			"application/json": {
				dropMessage: "Drop file here",
				processingMessage: "Processing...",
				errorMessage: "File must be valid GeoJSON"
			}
		},
		{
			name: "BasemapSwitcher",
			enabled: true
		},
		{
			name: "FloatingLegend",
			enabled: true,
			zonePosition: "bottom-left",
			filteredLayers: []
		},
		{
			name: "UberSearchBCGeoCoderAddOn",
			enabled: true,
			maxResults: 5,
			url: returnEnvironmentUrl("bc-route-planner"),
			apiKey: returnEnvironmentKey("bc-route-planner")
		},
		{
			name: "UberSearchLayerSearchAddOn",
			enabled: true,
			maxResults: 5
		},
		{
			name: "UberSearchCoordinateSearchAddOn",
			enabled: true
		}
	],
	map: {
		default: {
			centre: {
				latitude: 54.5,
				longitude: -123.0
			},
			zoom: 5
		},
		zoom: {
			min: 4,
			max: 17
		},
		layers: [
			// Overlay Layers
			new ol.layer.Image({
				title: "Digital Road Atlas",
				type: "overlay",
				visible: false,
				source: new ol.source.ImageWMS({
					url: returnEnvironmentUrl("bcgw-public") + "/ows",
					params: {
						srsName: "EPSG:3005", // Original projection
						LAYERS: "pub:WHSE_BASEMAPPING.DRA_DGTL_ROAD_ATLAS_MPAR_SP"
					},
					transition: 0
				}),
				fields: [
					{
						name: "DIGITAL_ROAD_ATLAS_LINE_ID",
						title: true,
						searchable: true,
						nameTransform: function(name) { return "ID"; }
					},
					{
						name: "ROAD_NAME_FULL",
						searchable: true,
						title: true,
						nameTransform: function(name) { return "Full Name"; }
					},
					{
						name: "ROAD_SURFACE",
						nameTransform: function(name) { return "Surface &amp; Class"; }
					},
					{
						name: "ROAD_CLASS",
						appendToField: "ROAD_SURFACE",
						nameTransform: function(name) { return false; },
						valueTransform: function(value) { if (value) return " " + value; }
					},
					{
						name: "ROAD_NAME_ALIAS1",
						nameTransform: function(name) { return "Aliases"; },
						valueTransform: function(value, feature) { 
							var aliases = [
								feature.properties.ROAD_NAME_ALIAS1,
								feature.properties.ROAD_NAME_ALIAS2,
								feature.properties.ROAD_NAME_ALIAS3,
								feature.properties.ROAD_NAME_ALIAS4
							];
							if (value) return aliases.join(", "); 
						}
					}
				]
			}),
												
			// Base Layers
			new ol.layer.VectorTile({
				title: "BC Basemap",
				type: "base",
				visible: true,
				declutter: true,
				className: "ol-baselayer",
				source: new ol.source.VectorTile({
					format: new ol.format.MVT(),
					url: "https://tiles.arcgis.com/tiles/ubm4tcTYICKBpist/arcgis/rest/services/BC_BASEMAP_20240307/VectorTileServer/tile/{z}/{y}/{x}.pbf",
					attributions: "Tiles © <a target='_blank' href='https://catalogue.data.gov.bc.ca/dataset/78895ec6-c679-4837-a01a-8d65876a3da9'>ESRI & GeoBC</a>"
				}),
				style: function (feature, resolution) { return null; }, // Hide all vectors until styler function can render them
				styleUrl: "https://www.arcgis.com/sharing/rest/content/items/b1624fea73bd46c681fab55be53d96ae/resources/styles/root.json",
				styleKey: "esri",
				layerStyleOverrideUrl: "data/styles/GeoBC-Basemap-Layer-Style-Overrides.json"
			}),
			new ol.layer.Tile({
				title: "ESRI Streets",
				type: "base",
				visible: false,
				source: new ol.source.XYZ({
					url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
					crossOrigin: "anonymous",
					attributions: "Tiles © <a target='_blank' href='https://services.arcgisonline.com/ArcGIS/rest/services/'>ESRI</a>"
				})
			}),
			new ol.layer.Tile({
				title: "ESRI Imagery",
				type: "base",
				visible: false,
				source: new ol.source.XYZ({
					url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
					crossOrigin: "anonymous",
					attributions: "Tiles © <a target='_blank' href='https://services.arcgisonline.com/ArcGIS/rest/services/'>ESRI</a>"
				})
			})
		]
	},
	
}