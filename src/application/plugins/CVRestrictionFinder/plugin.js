class CVRestrictionFinder {
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "CVRestrictionFinder";
		this.displayName = "CV Restriction Finder";
		this.wizardOption = "false";
		this.version = 2.0;
		this.author = "MoTT Spatial Team";
		this.pcfg = getPluginConfig(this.name);
		this.tabName = this.pcfg.tabName ? this.pcfg.tabName : "CVRestrictionFinder";
		this.tabContentFile = "application/plugins/CVRestrictionFinder/tab-content.html";
		this.tabNav; // jQuery element
		this.tabContent; // jQuery element
		this.waitingForMapClick = false;

		//Dimensional and Weight Restriction Presets
		this.defaultWidth = 0;
		this.defaultHeight = 0;
		this.defaultLength = 0;
		this.defaultWeightGVW = 0;
		this.defaultWeight1AXLE = 0;
		this.defaultWeight2AXLE = 0;
		this.defaultWeight3AXLE = 0;

		//Config App Features
		this.weightFeature = this.pcfg.weightsFeature;
		this.showRestrictionType = this.pcfg.showRestrictionType ? this.pcfg.showRestrictionType : [];
		this.showAllRestrictionsFeature = this.pcfg.showAllRestrictions;
		this.showPermittableRoute = this.pcfg.showPermittableRoute;
		this.showTemporaryRestrictions = this.pcfg.showTemporaryRestrictions;
		this.showAllRestrictions = this.pcfg.showAllRestrictions;
		this.showRouteOwnership = this.pcfg.showRouteOwnership;
		this.showOverrideRestrictions = this.pcfg.showOverrideRestrictions;
		this.showPermittableDistanceInfo = this.pcfg.showPermittableDistanceInfo;
		this.showSaveLoadRoute = this.pcfg.showSaveLoadRoute === true || String(this.pcfg.showSaveLoadRoute).toLowerCase() === "true";
		this.showAlertModal = this.pcfg.showAlertModal ? this.pcfg.showAlertModal : false;
		this.includeBridgeDirections = this.pcfg.includeBridgeDirections === true || String(this.pcfg.includeBridgeDirections).toLowerCase() === "true";

		//Counts
		this.failedRestrictionCount = 0;
		this.cautionRestrictionCount = 0;
		this.tempRestrictionCount = 0;

		//Global lists
		//this.points = [];
		this.primaryRouteSummaryStatistics = {};
		//this.permittableRouteSummaryDirections = [];
		this.permittableRouteSummaryStatistics = {};
		this.primaryRouteSummaryDirections = [];
		this.informationRestrictions = [];
		this.restrictionLocationData = [];
		this.restrictionOverride = [];
		this.primaryRoute = [];
		this.permittableRoute = [];
		this.tlidSegments = [];
		this.routeRestrictions = [];
		this.allRestrictions = [];

		// Define route point styles

		//Define restriction point styles
		this.routeRestrictionsStyles = {
			Fail: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.23,
					src: "application/plugins/CVRestrictionFinder/img/route-restriction-violation.png",
				}),
			}),
			Temporary: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.23,
					src: "application/plugins/CVRestrictionFinder/img/route-restriction-temporary.png",
				}),
			}),
			Override: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.23,
					src: "application/plugins/CVRestrictionFinder/img/route-restriction-override.png",
				}),
			}),
			Pass: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.23,
					declutterMode: "declutter",
					src: "application/plugins/CVRestrictionFinder/img/route-restriction-pass.png",
				}),
			}),
			Caution: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.23,
					src: "application/plugins/CVRestrictionFinder/img/route-restriction-caution.png",
				}),
			}),
			Clear: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.23,
					src: "application/plugins/CVRestrictionFinder/img/navigation-restriction-clear.png",
				}),
			}),
			Info: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.23,
					src: "application/plugins/CVRestrictionFinder/img/route-restriction-info.png",
				}),
			}),
		};
		// Define route point styles
		this.pointStyles = {
			start: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 5,
					stroke: new ol.style.Stroke({
						color: "rgba(35, 119, 16, 1)",
						width: 2,
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 1)",
					}),
				}),
			}),
			waypoint: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 5,
					stroke: new ol.style.Stroke({
						color: "rgba(0, 0, 255, 1)",
						width: 2,
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 1)",
					}),
				}),
			}),
			end: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 5,
					stroke: new ol.style.Stroke({
						color: "rgba(255, 0, 0, 1)",
						width: 2,
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 1)",
					}),
				}),
			}),
		};
		this.routePartitionStyles = {
			MOTT: new ol.style.Style({
				stroke: new ol.style.Stroke({
					color: "rgba(43, 115, 218)",
					width: 5,
				}),
			}),
			Other: new ol.style.Style({
				stroke: new ol.style.Stroke({
					color: "rgba(50, 205, 50)",
					width: 5,
				}),
			}),
			Ferry: new ol.style.Style({
				stroke: new ol.style.Stroke({
					color: "rgba(51, 171, 249)",
					width: 4,
				}),
			}),
			Federal: new ol.style.Style({
				stroke: new ol.style.Stroke({
					color: "rgba(235, 45, 55)",
					width: 5,
				}),
			}),
			truckRoute: new ol.style.Style({
				stroke: new ol.style.Stroke({
					color: "rgba(44, 95, 45)",
					width: 5,
				}),
			}),
			nonTruckRoute: new ol.style.Style({
				stroke: new ol.style.Stroke({
					color: "rgba(151, 188, 98)",
					width: 5,
				}),
			}),
		};
		this.primaryRouteStyle = new ol.style.Style({
			stroke: new ol.style.Stroke({
				color: "rgba(43, 115, 218, 0.5)",
				width: 5,
			}),
		});
		this.permittableRouteStyle = new ol.style.Style({
			stroke: new ol.style.Stroke({
				color: "rgba(0, 255, 0, 0.5)",
				width: 5,
			}),
		});
		this.restrictedRouteStyle = new ol.style.Style({
			stroke: new ol.style.Stroke({
				color: "rgba(255, 0, 0, 0.5)",
				lineDash: [10, 10], //or other combinations
				width: 4,
				lineDashOffset: 6,
			}),
		});
		this.hiddenRouteStyle = new ol.style.Style({
			stroke: new ol.style.Stroke({
				color: "rgba(255, 0, 0, 0.01)",
				lineDash: [10, 10], //or other combinations
				width: 4,
				lineDashOffset: 6,
			}),
		});

		/////Layer Section

		// Define and add the allrestriction layer
		this.allRestrictionLayer = new ol.layer.Vector({
			title: " All Restrictions",
			hideFromLayerController: true,
			fields: [
				{
					name: "LOCATION_ID",
					title: true,
					searchable: true,
					nameTransform: function (name) {
						return "Location ID";
					},
				},
				{
					name: "FEATURE_NAME",
					searchable: true,
					title: true,
					nameTransform: function (name) {
						return "Feature Name";
					},
				},
				{
					name: "ROAD_NAME",
					title: true,
					nameTransform: function (name) {
						return "Road Name";
					},
				},
				{
					name: "TRAVEL_DIRECTION",
					title: true,
					nameTransform: function (name) {
						return "Travel Directions";
					},
				},
				{
					name: "NETWORK_SEGMENT_ID",
					title: true,
					nameTransform: function (name) {
						return "Network Segment ID";
					},
				},
				{
					//Define css for vertical restrictions per lane
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("VERTICAL") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "Vertical Restrictions";
						} else {
							return false;
						}
					},

					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("VERTICAL") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rVertElement = $('<div class="cvrf-rVert-container"></div>');

							//Sort by lanes
							value.sort((a, b) => a.RESTRICTION_LANE_NUMBER - b.RESTRICTION_LANE_NUMBER);
							var restrictionCount = value.length;
							$.each(value, function (i, restriction) {
								var laneCount = restriction.RESTRICTION_TOTAL_LANES;

								if (restriction.RESTRICTION_TYPE == "VERTICAL") {
									var laneValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											laneValDiv = '<div class="cvrf-vertsummary-lane-value cvrf-vertsummary-lane-value--fail"><p >' + restriction.RESTRICTION_VALUE + "m</p></div>";
											break;
										case "Override":
											laneValDiv = '<div class="cvrf-vertsummary-lane-value cvrf-vertsummary-lane-value--override"><p >' + restriction.RESTRICTION_VALUE + "m</p></div>";
											break;
										default:
											laneValDiv = '<div class="cvrf-vertsummary-lane-value cvrf-vertsummary-lane-value--clear"><p >' + restriction.RESTRICTION_VALUE + "m</p></div>";
									}
									//If there are more lanes on segment then restrictions by lane, add addtional "Clear" Lane
									if (laneCount > restrictionCount) {
										for (var i = 0; i < laneCount; i++) {
											var laneNumber = i + 1;
											if (restriction.RESTRICTION_LANE_NUMBER == laneNumber) {
												var vertSummary = $(
													'\
											<div class="cvrf-vertsummary-container">\
											<span class="cvrf-vertsummary-lane">Lane ' +
														laneNumber +
														" - " +
														restriction.RESTRICTION_DIRECTION +
														"</span>\
											" +
														laneValDiv +
														"\
											</div>",
												);
												rVertElement.append(vertSummary);
											} else {
												var vertSummary = $(
													'\
										<div class="cvrf-vertsummary-container">\
										<span class="cvrf-vertsummary-lane">Lane ' +
														laneNumber +
														" - " +
														restriction.RESTRICTION_DIRECTION +
														'</span>\
										<div class="cvrf-vertsummary-lane-value cvrf-vertsummary-lane-value--clear"><p >Clear</p></div>\
										</div>',
												);
												rVertElement.append(vertSummary);
											}
										}
									} else {
										var vertSummary = $(
											'\
									<div class="cvrf-vertsummary-container">\
									<span class="cvrf-vertsummary-lane">Lane ' +
												restriction.RESTRICTION_LANE_NUMBER +
												" - " +
												restriction.RESTRICTION_DIRECTION +
												"</span>\
									" +
												laneValDiv +
												"\
									</div>",
										);
										rVertElement.append(vertSummary);
									}
								}

								//hide restrictionElement

								restrictionElement.append(rVertElement);
							});

							if (!!$(restrictionElement).text()) {
								return restrictionElement.html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					//Define css for horizontal restrictions
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("HORIZONTAL") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "Horizontal Restrictions";
						} else {
							return false;
						}
					},
					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("HORIZONTAL") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rHorElement = $('<div class="cvrf-rHor-container"></div>');
							$.each(value, function (i, restriction) {
								if (restriction.RESTRICTION_TYPE == "HORIZONTAL") {
									var status_ValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											status_ValDiv = '<div class="cvrf-horsummary-value cvrf-horsummary-value--fail"><p >' + restriction.RESTRICTION_VALUE + "m</p></div>";
											break;
										default:
											status_ValDiv = '<div class="cvrf-horsummary-value cvrf-horsummary-value--clear"><p >' + restriction.RESTRICTION_VALUE + "m</p></div>";
									}
									var horSummary = $(
										'\
										<div class="cvrf-horsummary-container">\
										' +
											status_ValDiv +
											"\
										</div>",
									);
									rHorElement.append(horSummary);
								}
								restrictionElement.append(rHorElement);
							});
							if (!!$(restrictionElement).text()) {
								return $(restrictionElement).html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					//Define css for length restrictions
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("LENGTH") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "Length Restrictions";
						} else {
							return false;
						}
					},
					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("LENGTH") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rLenElement = $('<div class="cvrf-rLen-container"></div>');
							$.each(value, function (i, restriction) {
								if (restriction.RESTRICTION_TYPE == "LENGTH") {
									var status_ValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											status_ValDiv = '<div class="cvrf-lenSummary-value cvrf-lenSummary-value--fail"><p >' + restriction.RESTRICTION_VALUE + "m</p></div>";
											break;
										default:
											status_ValDiv = '<div class="cvrf-lenSummary-value cvrf-lenSummary-value--clear"><p >' + restriction.RESTRICTION_VALUE + "m</p></div>";
									}
									var lenSummary = $(
										'\
										<div class="cvrf-lenSummary-container">\
										' +
											status_ValDiv +
											"\
										</div>",
									);
									rLenElement.append(lenSummary);
								}
								restrictionElement.append(rLenElement);
							});
							if (!!$(restrictionElement).text()) {
								return $(restrictionElement).html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					//Define css for weight-gvw restrictions
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-GVW") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "Weight - GVW";
						} else {
							return false;
						}
					},
					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-GVW") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rW_gvwElement = $('<div class="cvrf-rweight-container"></div>');
							$.each(value, function (i, restriction) {
								if (restriction.RESTRICTION_TYPE == "WEIGHT-GVW") {
									var status_ValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--fail"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
											break;
										default:
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--clear"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
									}
									var w_gvw_Summary = $(
										'\
										<div class="cvrf-rweight_summary-container">\
										' +
											status_ValDiv +
											"\
										</div>",
									);
									rW_gvwElement.append(w_gvw_Summary);
								}

								restrictionElement.append(rW_gvwElement);
							});

							if (!!$(restrictionElement).text()) {
								return $(restrictionElement).html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					//Define css for weight-single axle restrictions
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-1AXLE") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "Weight - Single Axle";
						} else {
							return false;
						}
					},
					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-1AXLE") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rW_gvwElement = $('<div class="cvrf-rweight-container"></div>');
							$.each(value, function (i, restriction) {
								if (restriction.RESTRICTION_TYPE == "WEIGHT-1AXLE") {
									var status_ValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--fail"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
											break;
										default:
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--clear"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
									}
									var w_gvw_Summary = $(
										'\
										<div class="cvrf-rweight_summary-container">\
										' +
											status_ValDiv +
											"\
										</div>",
									);
									rW_gvwElement.append(w_gvw_Summary);
								}
								restrictionElement.append(rW_gvwElement);
							});
							if (!!$(restrictionElement).text()) {
								return $(restrictionElement).html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					//Define css for weight-Tandem Axle restrictions
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-2AXLE") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "Weight - Tandem Axle";
						} else {
							return false;
						}
					},
					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-2AXLE") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rW_gvwElement = $('<div class="cvrf-rweight-container"></div>');
							$.each(value, function (i, restriction) {
								if (restriction.RESTRICTION_TYPE == "WEIGHT-2AXLE") {
									var status_ValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--fail"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
											break;
										default:
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--clear"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
									}
									var w_gvw_Summary = $(
										'\
										<div class="cvrf-rweight_summary-container">\
										' +
											status_ValDiv +
											"\
										</div>",
									);
									rW_gvwElement.append(w_gvw_Summary);
								}
								restrictionElement.append(rW_gvwElement);
							});
							if (!!$(restrictionElement).text()) {
								return $(restrictionElement).html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					//Define css for weight-Tridem Axle restriction
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-3AXLE") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "Weight - Tridem Axle";
						} else {
							return false;
						}
					},
					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-3AXLE") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rW_gvwElement = $('<div class="cvrf-rweight-container"></div>');
							$.each(value, function (i, restriction) {
								if (restriction.RESTRICTION_TYPE == "WEIGHT-3AXLE") {
									var status_ValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--fail"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
											break;
										default:
											status_ValDiv = '<div class="cvrf-rweight_summary-value cvrf-rweight_summary-value--clear"><p >' + restriction.RESTRICTION_VALUE + "kg</p></div>";
									}
									var w_gvw_Summary = $(
										'\
										<div class="cvrf-rweight_summary-container">\
										' +
											status_ValDiv +
											"\
										</div>",
									);
									rW_gvwElement.append(w_gvw_Summary);
								}
								restrictionElement.append(rW_gvwElement);
							});
							if (!!$(restrictionElement).text()) {
								return $(restrictionElement).html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					//Define css for no commercial vehicle Axle restriction
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("NCV") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							return "No Commercial Vehicle";
						} else {
							return false;
						}
					},
					valueTransform: function (value, feature) {
						if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("NCV") || app.plugins.CVRestrictionFinder.showRestrictionType.length === 0) {
							var restrictionElement = $('<div class="cvrf-r-container"></div>');
							var rW_gvwElement = $('<div class="cvrf-ncv-container"></div>');
							$.each(value, function (i, restriction) {
								if (restriction.RESTRICTION_TYPE == "NCV") {
									var status_ValDiv;
									switch (restriction.RESTRICTION_STATUS) {
										case "Fail":
											status_ValDiv = '<div class="cvrf-ncv_summary-value cvrf-ncv_summary-value--fail"><p >' + "Yes" + "</p></div>";
											break;
										default:
											status_ValDiv = '<div class="cvrf-ncv_summary-value cvrf-ncv_summary-value--clear"><p >' + "No" + "</p></div>";
									}
									var w_gvw_Summary = $(
										'\
										<div class="cvrf-ncv_summary-container">\
										' +
											status_ValDiv +
											"\
										</div>",
									);
									rW_gvwElement.append(w_gvw_Summary);
								}
								restrictionElement.append(rW_gvwElement);
							});
							if (!!$(restrictionElement).text()) {
								return $(restrictionElement).html();
							} else {
								return "None";
							}
						} else {
							return false;
						}
					},
				},
				{
					name: "TEMPORARY",
					nameTransform: function (name) {
						return "Temporary";
					},
					valueTransform: function (value, feature) {
						return value ? "Yes" : "No";
					},
				},
				{
					//Define css for weight-Tridem Axle restriction
					name: "RESTRICTIONS",
					nameTransform: function (name) {
						return "Alert";
					},
					valueTransform: function (value, feature) {
						var restrictionElement = $('<div class="cvrf-i-container"></div>');
						var rW_gvwElement = $('<div class="cvrf-alert-container"></div>');
						$.each(value, function (i, restriction) {
							if (restriction.RESTRICTION_TYPE == "INFO" && restriction.PUBLIC_COMMENT != null && String(restriction.PUBLIC_COMMENT).trim() !== "" && String(restriction.PUBLIC_COMMENT).trim().toLowerCase() !== "null") {
								var status_ValDiv = '<div class="cvrf-alert_summary-value cvrf-alert_summary-value--clear"><p >' + restriction.PUBLIC_COMMENT + "</p></div>";
								var w_gvw_Summary = $(
									'\
									<div class="cvrf-alert_summary-container">\
									' +
										status_ValDiv +
										"\
									</div>",
								);
								rW_gvwElement.append(w_gvw_Summary);
							}
							restrictionElement.append(rW_gvwElement);
						});
						if (!!$(restrictionElement).text()) {
							return $(restrictionElement).html();
						} else {
							return "None";
						}
					},
				},
			],
			//allowVectorFeaturesToBeIdentified: true,
			//type: "overlay",
			source: new ol.source.Vector({}),
			style: this.getAllRestrictionLocationStyle,
		});
		this.allRestrictionLayer.setZIndex(621);
		app.map.addLayer(this.allRestrictionLayer);

		// Define and add the route points layer
		var source = new ol.source.Vector({});
		this.routePointsLayer = new ol.layer.Vector({
			source: source,
			style: this.getPointStyle,
		});
		this.routePointsLayer.setZIndex(650);
		app.map.addLayer(this.routePointsLayer);

		// Define and add the route path points hover layer
		this.routePathPointHoverLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 4,
					stroke: new ol.style.Stroke({
						color: "rgba(128, 128, 128, 0.7)",
						width: 2,
					}),
					fill: new ol.style.Fill({
						color: "rgba(255, 255, 255, 0.7)",
					}),
				}),
			}),
		});
		this.routePathPointHoverLayer.setZIndex(606);
		app.map.addLayer(this.routePathPointHoverLayer);

		// Define and add the restriction layer
		this.routeRestrictionLayer = new ol.layer.Vector({
			hideFromLayerController: true,
			title: "Route Restrictions",
			fields: [],
			preventIdentify: true,
			type: "overlay",
			source: new ol.source.Vector({}),
			style: this.getRestrictionStyle,
		});
		this.routeRestrictionLayer.setZIndex(621);
		app.map.addLayer(this.routeRestrictionLayer);

		// Define and add the route Ownership Layer
		this.permittableRoutePartitionLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: this.getRoutePartitionStyle,
		});
		this.permittableRoutePartitionLayer.setZIndex(611);
		app.map.addLayer(this.permittableRoutePartitionLayer);

		// Define and add the route Ownership Layer
		this.primaryRoutePartitionLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: this.getRoutePartitionStyle,
		});
		this.primaryRoutePartitionLayer.setZIndex(611);
		app.map.addLayer(this.primaryRoutePartitionLayer);

		// Define and add the DriveBC Closures layer
		this.dbcClosuresLayer = new ol.layer.Vector({
			hideFromLayerController: true,
			title: "DriveBC Closures",
			fields: [],
			preventIdentify: true,
			type: "overlay",
			declutter: true,
			source: new ol.source.Vector({}),
			style: new ol.style.Style({
				image: new ol.style.Icon({
					anchor: [50, 50],
					anchorXUnits: "pixels",
					anchorYUnits: "pixels",
					scale: 0.2,
					src: "application/plugins/CVRestrictionFinder/img/closure-static.png",
				}),
			}),
		});
		this.dbcClosuresLayer.setZIndex(612);
		app.map.addLayer(this.dbcClosuresLayer);

		// Define and add the layer that shows the road segments (TLIDs) of a hovered DriveBC closure event
		this.dbcClosureSegmentsLayer = new ol.layer.Vector({
			hideFromLayerController: true,
			preventIdentify: true,
			source: new ol.source.Vector({}),
			style: new ol.style.Style({
				stroke: new ol.style.Stroke({ color: "red", width: 4 }),
			}),
		});
		this.dbcClosureSegmentsLayer.setZIndex(611);
		app.map.addLayer(this.dbcClosureSegmentsLayer);
		this.dbcClosureSegmentsCache = {};
		this.dbcClosureHoveredEventId = null;

		// Define and add the DriveBC closure event hover tooltip
		this.dbcClosureTooltipElement = $("<div class='cvrf-dbc-closure-tooltip'></div>")
			.css({
				background: "white",
				border: "1px solid red",
				borderRadius: "4px",
				padding: "4px 8px",
				fontSize: "12px",
				whiteSpace: "pre-line",
				pointerEvents: "none",
				boxShadow: "0 1px 4px rgba(0, 0, 0, 0.3)",
				display: "none",
			})
			.get(0);
		this.dbcClosureTooltip = new ol.Overlay({
			element: this.dbcClosureTooltipElement,
			offset: [10, -10],
			positioning: "bottom-left",
			stopEvent: false,
		});
		app.map.addOverlay(this.dbcClosureTooltip);

		// Make route points draggable
		var modify = new ol.interaction.Modify({
			source: source,
			deleteCondition: function () {
				return false;
			},
			insertVertexCondition: function () {
				return false;
			},
		});
		modify.on("modifyend", function (evt) {
			var modifiedPoint = null;
			// For each point modified (should only be 1), update it's corresponding input
			$.each(evt.features.getArray(), function (index, feature) {
				var feature4326 = transformFeature(feature, app.map.getView().getProjection(), "EPSG:4326");
				var centreLL = getFeatureCentre(feature4326);
				modifiedPoint = centreLL;
				var inputId = feature.get("routePointId");
				$("#" + inputId).val(formatCoordinateAsString(centreLL, 4326));
				$("#" + inputId).attr("longitude", centreLL[0]);
				$("#" + inputId).attr("latitude", centreLL[1]);
			});

			// Update Layers with change
			app.plugins.CVRestrictionFinder.updatelayersonchange();
			var modifiedGeometry = modifiedPoint ? "POINT(" + modifiedPoint[0] + " " + modifiedPoint[1] + ")" : null;
			trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Route Modified", null, null, modifiedGeometry);
		});
		app.map.addInteraction(modify);

		// Define and add the route path layer
		this.routePathLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: [
				new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "rgba(43, 115, 218, 0.5)",
						width: 5,
					}),
				}),
				new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "rgba(102, 157, 246, 0.5)",
						width: 2,
					}),
				}),
			],
		});
		this.routePathLayer.setZIndex(605);
		app.map.addLayer(this.routePathLayer);

		// Define and add the permittable route layer
		this.permittableRouteLayer = new ol.layer.Vector({
			source: new ol.source.Vector({}),
			style: [
				new ol.style.Style({
					stroke: new ol.style.Stroke({
						color: "rgba(0, 255, 0, 0.5)",
						width: 5,
					}),
				}),
			],
		});
		this.permittableRouteLayer.setZIndex(606);
		app.map.addLayer(this.permittableRouteLayer);

		// Allow the creation of new route points when an existing route path is clicked on (if configured)
		if (this.pcfg.allowWayPoints) {
			app.map.on("pointerdown", function (e) {
				if (app.plugins.CVRestrictionFinder.waitingForMapClick === false) {
					var pixel = app.map.getEventPixel(e.originalEvent);
					var isFirstFeature = true;
					app.map.forEachFeatureAtPixel(pixel, function (feature, layer) {
						if (isFirstFeature && feature.get("routePath")) {
							var clickCoordinateMap = e.coordinate;
							var clickCoordinate4326 = ol.proj.transform(clickCoordinateMap, app.map.getView().getProjection(), "EPSG:4326");
							app.plugins.CVRestrictionFinder.addRoutePoint(clickCoordinate4326);
						}
						if (!feature.get("routePathHoverPoint")) isFirstFeature = false;
					});
				}
			});
		}
		// Highlight various elements as the mouse is moved
		app.map.on("pointermove", function (e) {
			// Clear any highlighting
			$(".cvrf-location-input").removeClass("cvrf-location-input--highlight");
			app.plugins.CVRestrictionFinder.routePathPointHoverLayer.getSource().clear();
			$(app.plugins.CVRestrictionFinder.dbcClosureTooltipElement).hide();

			// Find features currently at the mouse pointer
			var pixel = app.map.getEventPixel(e.originalEvent);
			var dbcClosureHovered = false;
			app.map.forEachFeatureAtPixel(pixel, function (feature, layer) {
				// Show the DriveBC closure event IVR text and its road segments
				if (!dbcClosureHovered && layer === app.plugins.CVRestrictionFinder.dbcClosuresLayer && feature.get("dbcClosureEvent")) {
					dbcClosureHovered = true;
					var tooltipText = feature.get("ivr") || feature.get("description") || feature.get("eventId") || "";
					var tooltipLines = String(tooltipText).split("\n");
					$(app.plugins.CVRestrictionFinder.dbcClosureTooltipElement)
						.empty()
						.append($("<strong></strong>").text(tooltipLines.shift()))
						.append(tooltipLines.length ? document.createTextNode("\n" + tooltipLines.join("\n")) : null)
						.show();
					app.plugins.CVRestrictionFinder.dbcClosureTooltip.setPosition(feature.getGeometry().getCoordinates());
					app.plugins.CVRestrictionFinder.showDBCClosureSegments(feature.get("eventId"));
				}
				// Highlight route points
				if (feature.get("routePoint")) {
					var locationInputId = feature.get("routePointId");
					$("#" + locationInputId).addClass("cvrf-location-input--highlight");
				}
				// Show a point snapped to the route path (ux feature that shows user that route can be dragged
				if (feature.get("routePath")) {
					// Define GeoJSON formatter
					var gjFormat = new ol.format.GeoJSON();
					// Convert the OpenLayers route path into GeoJSON 4326
					var routePathGeoJSON = gjFormat.writeFeaturesObject(app.plugins.CVRestrictionFinder.routePathLayer.getSource().getFeatures(), {
						dataProjection: "EPSG:4326",
						featureProjection: app.map.getView().getProjection(),
					});
					// Snap the current mouse location to the path
					var routePathPointFeature = new ol.Feature({
						geometry: new ol.geom.Point(e.coordinate),
					});
					var routePathPointFeature4326 = transformFeature(routePathPointFeature, app.map.getView().getProjection(), "EPSG:4326");
					var routePathPointGeoJSON = turf.point(routePathPointFeature4326.getGeometry().getCoordinates());
					var routePathPointSnappedGeoJSON = turf.nearestPointOnLine(routePathGeoJSON, routePathPointGeoJSON, { units: "kilometers" });
					// Transform that snapped location to the map projection and show it
					var routePathPointFeatures = gjFormat.readFeatures(routePathPointSnappedGeoJSON, {
						dataProjection: "EPSG:4326",
						featureProjection: app.map.getView().getProjection(),
					});
					var firstRoutePathPointFeature = routePathPointFeatures[0]; // should only be 1
					firstRoutePathPointFeature.set("routePathHoverPoint", true);
					app.plugins.CVRestrictionFinder.routePathPointHoverLayer.getSource().addFeature(firstRoutePathPointFeature);
				}
			});
			if (!dbcClosureHovered) app.plugins.CVRestrictionFinder.showDBCClosureSegments(null);
		});

		// Add the plugin
		this.addPlugin();
	}

	bindDistanceAccordionHandlers() {
		var jurisdictionPanel = $("#cvrf-distance-jurisdiction-panel");
		if (!jurisdictionPanel.length) {
			return;
		}

		jurisdictionPanel.off("shown.bs.collapse.cvrfDistance hidden.bs.collapse.cvrfDistance");
		jurisdictionPanel.on("shown.bs.collapse.cvrfDistance hidden.bs.collapse.cvrfDistance", function () {
			app.plugins.CVRestrictionFinder.updateDistanceAccordionHeader();
		});

		this.updateDistanceAccordionHeader();
	}

	updateDistanceAccordionHeader() {
		var totalDistanceText = $("#cvrf-distance-jurisdiction-header-total-value").text() || "0 km";
		$("#cvrf-distance-jurisdiction-header-total-value").text(totalDistanceText);
		$("#cvrf-distance-jurisdiction-header-total").show();
	}

	/**
	 * Function: clearAll
	 * @param () none
	 * @returns () nothing
	 * Function that clears everything back to default
	 */
	clearAll() {
		// Set default height & width
		$("#cvrf-height-input").val(app.plugins.CVRestrictionFinder.defaultHeight);
		$("#cvrf-width-input").val(app.plugins.CVRestrictionFinder.defaultWidth);
		$("#cvrf-length-input").val(app.plugins.CVRestrictionFinder.defaultLength);
		$("#cvrf-weight-input").val(app.plugins.CVRestrictionFinder.defaultWeightGVW);
		$("#cvrf-weight-TanA-input").val(app.plugins.CVRestrictionFinder.defaultWeight2AXLE);
		$("#cvrf-weight-TriA-input").val(app.plugins.CVRestrictionFinder.defaultWeight3AXLE);
		$("#cvrf-weight-SA-input").val(app.plugins.CVRestrictionFinder.defaultWeight1AXLE);

		//Clear all global variables
		app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics = {};
		app.plugins.CVRestrictionFinder.restrictedRouteTLIDs = [];
		app.plugins.CVRestrictionFinder.restrictionLocationData = [];
		app.plugins.CVRestrictionFinder.primaryRoute = [];
		app.plugins.CVRestrictionFinder.permittableRoute = [];
		//Clears restriction List
		$("#restriction-list").empty();
		//Clear Layers
		app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().clear();

		//Rerun to set all restrictions based on cleared inputs
		app.plugins.CVRestrictionFinder.setRestrictionStatus(app.plugins.CVRestrictionFinder.routeRestrictions);
		
		//list the div classes incvrf-route-points and clear
		$("#cvrf-route-points .cvrf-route-point").each(function() {
    		var ce = $(this);
			app.plugins.CVRestrictionFinder.removeRoutePoint($(ce[0]));
		});
	}

	/**
	 * Function: Show Restriction List for override
	 * @param () none
	 * @returns () nothing
	 * Function opens a multifloating window to display all conflicting restrictions on the route to override
	 */
	overrideRestrictions() {
		var crWindow = $("<div id='rdmReporter-crwindow'></div>");
		//Loop through each location and add to element
		$.each(app.plugins.CVRestrictionFinder.restrictionLocationData, function (i, location) {
			if (location.STATUS != "Pass") {
				var RestrictionData = $('<div class="cvrf-conflict-restriction-container"></div>');
				var restrictionTable = $(
					'\
							<table id="restrictionTable" table class="table table-responsive table-hover">\
         					<thead>\
							<tr>\
							<th class="text-center">Restriction Type</th>\
							<th class="text-center">Lane Number</th>\
							<th class="text-center">Value</th>\
							<th class="text-center">Override</th>\
							</tr>\
							</thead>\
							<tbody></tbody>\
							</table>',
				);
				//Loop through each restriction and apply sort order based on type and lane #
				var vRestrictions = [];
				var hRestrictions = [];
				var lRestrictions = [];
				var ncvRestrictions = [];
				var wRestrictions = [];
				$.each(location.DATA, function (i, restriction) {
					if (restriction.RESTRICTION_TYPE == "VERTICAL") {
						vRestrictions.push(restriction);
					}
					if (restriction.RESTRICTION_TYPE == "HORIZONTAL") {
						hRestrictions.push(restriction);
					}
					if (restriction.RESTRICTION_TYPE == "LENGTH") {
						lRestrictions.push(restriction);
					}
					if (restriction.RESTRICTION_TYPE == "NCV") {
						ncvRestrictions.push(restriction);
					}
					if (restriction.RESTRICTION_TYPE == "WEIGHT-GVW") {
						wRestrictions.push(restriction);
					}
					if (restriction.RESTRICTION_TYPE == "WEIGHT-1AXLE") {
						wRestrictions.push(restriction);
					}
					if (restriction.RESTRICTION_TYPE == "WEIGHT-2AXLE") {
						wRestrictions.push(restriction);
					}
					if (restriction.RESTRICTION_TYPE == "WEIGHT-3AXLE") {
						wRestrictions.push(restriction);
					}
				});
				//Sort vertical restrictions by lane number
				vRestrictions.sort((a, b) => a.RESTRICTION_LANE_NUMBER - b.RESTRICTION_LANE_NUMBER);
				var restrictionList = vRestrictions.concat(hRestrictions, lRestrictions, ncvRestrictions, wRestrictions);
				//Loop through each restriction on a location and add to table and append to location element
				$.each(restrictionList, function (i, restriction) {
					if (restriction.RESTRICTION_STATUS != "Pass") {
						var restrictionType;
						var restrictionMeasurement;
						//Switch background colour depending on the restrictions type
						switch (restriction.RESTRICTION_TYPE) {
							case "VERTICAL":
								restrictionType = "Vertical";
								restrictionMeasurement = "m";
								break;
							case "HORIZONTAL":
								restrictionType = "Horizontal";
								restrictionMeasurement = "m";
								break;
							case "LENGTH":
								restrictionType = "Length";
								restrictionMeasurement = "m";
								break;
							case "NCV":
								restrictionType = "No Commercial Vehicles";
								restrictionMeasurement = "";
								break;
							case "WEIGHT-GVW":
								restrictionType = "Weight-GVW";
								restrictionMeasurement = "kg";
								break;
							case "WEIGHT-1AXLE":
								restrictionType = "Weight-1AXLE";
								restrictionMeasurement = "kg";
								break;
							case "WEIGHT-2AXLE":
								restrictionType = "Weight-2AXLE";
								restrictionMeasurement = "kg";
								break;
							case "WEIGHT-3AXLE":
								restrictionType = "Weight-3AXLE";
								restrictionMeasurement = "kg";
								break;
							default:
								restrictionType = restriction.RESTRICTION_TYPE.charAt(0) + restriction.RESTRICTION_TYPE.substring(1).toLowerCase();
						}

						var restrictionLaneNumber = restriction.RESTRICTION_LANE_NUMBER;
						if (restriction.RESTRICTION_LANE_NUMBER == null) {
							restrictionLaneNumber = "";
						}

						var restrictionTableRow = $(
							'\
						<tr class="clickable" data-bs-toggle="collapse" data-bs-target="#group-of-rows-1" aria-expanded="false" aria-controls="group-of-rows-1">\
						<td class="text-center">' +
								restrictionType +
								'</td>\
						<td class="text-center">' +
								restrictionLaneNumber +
								'</td>\
						<td class="text-center">' +
								(restriction.RESTRICTION_VALUE + restrictionMeasurement) +
								'</td>\
						<td class="text-center" id="overridebuttons"></td>\
						</tr>',
						);
						$(restrictionTable).append(restrictionTableRow);
						var overrideSwitch = $('<input class="form-check-input" type="checkbox" role="switch" id="overrideSwitch_' + restriction.RESTRICTION_ID + '">');

						//If restrictions in global override list, turn switches on
						if (app.plugins.CVRestrictionFinder.restrictionOverride.includes(restriction.RESTRICTION_ID)) {
							overrideSwitch.prop("checked", true);
						}
						overrideSwitch.data("RestrictionID", restriction.RESTRICTION_ID);
						overrideSwitch.click(function () {
							if ($(this).is(":checked")) {
								var restrictionID = restriction.RESTRICTION_ID;
								var restrictionStatus = [];
								//Loop through restrictions layer and if restriction = toggled restriction, set status to override
								$.each(app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().getFeatures(), function (index, feature) {
									var locationID = feature.get("LOCATION_ID");
									if (location.LOCATION_ID == locationID) {
										$.each(feature.get("RESTRICTIONS"), function (index, restriction) {
											if (restrictionID == restriction["RESTRICTION_ID"]) {
												restriction["RESTRICTION_STATUS"] = "Override";
											}
											restrictionStatus.push(restriction["RESTRICTION_STATUS"]);
										});
										feature.set("STATUS", "Override");
									}
								});
								app.plugins.CVRestrictionFinder.restrictionOverride.push($(this).data("RestrictionID"));
								app.plugins.CVRestrictionFinder.findPermittableRoute();
							} else {
								var restrictionID = restriction.RESTRICTION_ID;
								var restrictionStatus = [];
								$.each(app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().getFeatures(), function (index, feature) {
									var locationID = feature.get("LOCATION_ID");
									if (location.LOCATION_ID == locationID) {
										$.each(feature.get("RESTRICTIONS"), function (index, restriction) {
											if (restrictionID == restriction["RESTRICTION_ID"]) {
												restriction["RESTRICTION_STATUS"] = "Fail";
											}
											restrictionStatus.push(restriction["RESTRICTION_STATUS"]);
										});
										if (restrictionStatus.includes("Override")) {
											feature.set("STATUS", "Override");
										} else {
											feature.set("STATUS", "Failed");
										}
									}
								});
								let index = app.plugins.CVRestrictionFinder.restrictionOverride.indexOf($(this).data("RestrictionID"));
								if (index != -1) {
									app.plugins.CVRestrictionFinder.restrictionOverride.splice(index, 1);
								}
								app.plugins.CVRestrictionFinder.findPermittableRoute();
							}
						});
						var overrideSwitchDiv = $('<div class="form-check form-switch"></div>');
						overrideSwitchDiv.append(overrideSwitch);
						restrictionTableRow.find("td#overridebuttons").append(overrideSwitchDiv);
					}
					$(RestrictionData).append(restrictionTable);
				});

				var LocationData = $(
					'\
				<div class="cvrf-conflict-location-container">\
					<div class="cvrf-conflict-location-details">\
						<div class="zoomtolocationbutton"></div>\
						<div class="cvrf-conflict-location-info">\
							<div class="cvrf-conflict-location-details-name">' +
						location.FEATURE_NAME +
						" (#" +
						location.LOCATION_ID +
						')</div>\
							<div class="cvrf-conflict-location-details-roadname">' +
						location.LOCATION_ROAD_NAME +
						"</div>\
						</div>\
					</div>\
				</div>",
				);
				var zoomtobuttom = $('<button title="Zoom to Location" id="cvrf-zoomto-btn" button type="button" class="btn btn-sm btn btn-light"><span class="oi oi-compass"></span></button>');
				zoomtobuttom.data("locationID", location.LOCATION_ID);
				zoomtobuttom.click(function () {
					var locationID = $(this).data("locationID");
					$.each(app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().getFeatures(), function (i, feature) {
						if (feature.getProperties()["LOCATION_ID"] == locationID) {
							zoomToFeature(feature);
						}
					});
				});
				LocationData.find(".zoomtolocationbutton").append(zoomtobuttom);
				$(LocationData).append(RestrictionData);
				$(crWindow).append(LocationData);
			}
		});
		app.plugins.MultiFloatingWindow.open("OverrideRestrictions", "Override Restrictions", crWindow, 400, 300);
	}

	/**
	 * Function: getPartitionedLayers
	 * @param () none
	 * @returns () nothing
	 * Function builds the partitioned layers on the route
	 */
	getPartitionedLayers(data, routeType) {
		//Build Partition Layers
		// deturmine the start and end indices of each partition of the route
		var partitionDetails = {};
		var lastStartIndex = 0;
		var lastEndIndex = data.route.length - 1;
		var lastIndex = 0;

		$.each(data.partitions, function (index, partition) {
			//Clean up MOTI Partition Name, temporary while data gets corrected on the ITN
			if (partition.ownership == "Ministry Of Transportation") {
				//Correcting for capital O in of
				partition.ownership = "Ministry of Transportation";
			}
			if (partition.ownership == "Ministery of Transportation") {
				//Correcting for misspelling of Ministry
				partition.ownership = "Ministry of Transportation";
			}
			partitionDetails[index] = {
				startIndex: partition.index,
				endIndex: lastEndIndex,
				ownership: partition.ownership,
				ferry: partition.isFerry,
				truckroute: partition.isTruckRoute,
				x: data.route[lastEndIndex][0],
				y: data.route[lastEndIndex][1],
			};
			if (index == 0) {
				partitionDetails[index].endIndex = partition.index;
				partitionDetails[index].x = data.route[partition.index][0];
				partitionDetails[index].y = data.route[partition.index][1];
			} else {
				partitionDetails[index - 1].endIndex = partition.index;
				partitionDetails[index].x = data.route[partition.index][0];
				partitionDetails[index].y = data.route[partition.index][1];
			}
			lastEndIndex = lastStartIndex;
			lastStartIndex = partition.index;
			lastIndex = index;
		});
		partitionDetails[lastIndex].endIndex = data.route.length - 1;
		//Build each route partition segment
		//If ownership button is not active hide ownership layer
		if (!$("#cvrf-showOwnershipRoutes-btn").is(":checked")) {
			if (routeType == "Primary Route") {
				app.plugins.CVRestrictionFinder.primaryRoutePartitionLayer.setStyle(app.plugins.CVRestrictionFinder.hiddenRouteStyle);
			}
			if (routeType == "Permittable Route") {
				app.plugins.CVRestrictionFinder.permittableRoutePartitionLayer.setStyle(app.plugins.CVRestrictionFinder.hiddenRouteStyle);
			}
		}
		$.each(partitionDetails, function (partitionIndex, partition) {
			var startSlice = partition.startIndex;
			if (partition.endIndex == data.route.length - 1) {
				var partitionGeometry = new ol.geom.LineString(data.route.slice(startSlice));
			} else {
				var partitionGeometry = new ol.geom.LineString(data.route.slice(startSlice, partition.endIndex + 1));
			}
			var partitionGeometryInMapProjection = partitionGeometry.transform("EPSG:" + data.srsCode, app.map.getView().getProjection());
			var partitionFeature = new ol.Feature({
				geometry: partitionGeometryInMapProjection,
			});
			partitionFeature.set("routePath", true);
			partitionFeature.set("ownership", partition.ownership);
			partitionFeature.set("ferry", partition.ferry);
			partitionFeature.set("truckRoute", partition.truckroute);
			if (routeType == "Primary Route") {
				app.plugins.CVRestrictionFinder.primaryRoutePartitionLayer.getSource().addFeature(partitionFeature);
			}
			if (routeType == "Permittable Route") {
				app.plugins.CVRestrictionFinder.permittableRoutePartitionLayer.getSource().addFeature(partitionFeature);
			}
		});

		//Build full Route for directions
		var routeGeometry = new ol.geom.LineString(data.route);
		var routeGeometryInMapProjection = routeGeometry.transform("EPSG:" + data.srsCode, app.map.getView().getProjection());
		var routeFeature = new ol.Feature({
			geometry: routeGeometryInMapProjection,
		});

		//Function to find array match for coordinate search for partitions
		function findPartitionCords(partitionIndex) {
			var match = false;
			$.each(data.route, function (index, route) {
				if (partitionIndex == index) {
					match = [route[0], route[1]];
				}
			});
			return match;
		}
		//Calculate Distance by Partitions
		var moti_Distance = 0;
		var fed_Distance = 0;
		var local_Road = 0;
		var ferry = 0;
		var truckRouteDistance = 0;
		var nonTruckRouteDistance = 0;

		//Add partition distance to each ownership classification
		$.each(data.partitions, function (index, partition) {
			//Add to partition class distance
			if (partition.ownership == "Ministry of Transportation") {
				moti_Distance += partition.distance;
			}
			if (partition.ownership == "Federal Government") {
				fed_Distance += partition.distance;
			}
			if (partition.isFerry == true) {
				ferry += partition.distance;
			}
			if (partition.ownership === null) {
				local_Road += partition.distance;
			}
			//Subtract if ferry is on partition class
			if (partition.ownership === null && partition.isFerry === true) {
				local_Road -= partition.distance;
			}
			if (partition.ownership == "Ministry of Transportation" && partition.isFerry === true) {
				moti_Distance -= partition.distance;
			}
			if (partition.isTruckRoute === true) {
				truckRouteDistance += partition.distance;
			}
			if (partition.isTruckRoute === false) {
				nonTruckRouteDistance += partition.distance;
			}
		});

		if (routeType == "Primary Route") {
			app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.moti_Distance = moti_Distance;
			app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.fed_Distance = fed_Distance;
			app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.local_Road = local_Road;
			app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.ferry = ferry;
			app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.truckRouteDistance = truckRouteDistance;
			app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.nonTruckRouteDistance = nonTruckRouteDistance;
		}
		if (routeType == "Permittable Route") {
			app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.moti_Distance = moti_Distance;
			app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.fed_Distance = fed_Distance;
			app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.local_Road = local_Road;
			app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.ferry = ferry;
			app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.truckRouteDistance = truckRouteDistance;
			app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.nonTruckRouteDistance = nonTruckRouteDistance;
		}

		//Add partition to directions array for MOTT segments
		var routeDirections = data.directions;
		$.each(data.partitions, function (index, partition) {
			var partitionIndex = partition.index;
			//Get coordanates from route array based on index match
			var match = findPartitionCords(partitionIndex);
			partitionDetails = {
				distance: partition.distance,
				heading: null,
				name: partition.ownership,
				ferry: partition.isFerry,
				truckRoute: partition.isTruckRoute,
				point: [match[0], match[1]],
				text: null,
				time: null,
				type: "Partition",
			};
			routeDirections.unshift(partitionDetails);
		});
		// Get the coordinate pairs from route
		var routePoints = [];
		$.each(data.route, function (index, routeCoordinate) {
			routePoints.push(turf.point(routeCoordinate));
		});
		var routePointsFC = turf.featureCollection(routePoints);

		//For each direction coordinate, find closest point along route
		$.each(routeDirections, function (index, direction) {
			var directionCoordinate = direction.point;
			var directionGeometry = new ol.geom.Point(directionCoordinate);
			var directionPoint = turf.point(directionCoordinate);
			var nearestRoutePoint = turf.nearest(directionPoint, routePointsFC); // turf operations must be done in 4326
			routeDirections[index].sortOrder = nearestRoutePoint.properties.featureIndex;
		});

		// Sort the directions based on sortOrder
		routeDirections.sort(function (a, b) {
			var a1 = a.sortOrder,
				b1 = b.sortOrder;
			if (a1 == b1) return 0;
			return a1 > b1 ? 1 : -1;
		});

		return routeDirections;
	}

	/**
	 * Function: open directions multiwindow
	 * @param () none
	 * @returns () nothing
	 *
	 */
	directions() {
		//If permittable route is on, use its direction data
		var summaryStatistics = this.primaryRouteSummaryStatistics;

		if ($("#cvrf-toggle-permittable-route-switch").is(":checked")) {
			summaryStatistics = this.permittableRouteSummaryStatistics;
		}
		var includeBridgeDirections = $("#cvrf-include-bridge-directions-switch").length
			? $("#cvrf-include-bridge-directions-switch").is(":checked")
			: this.includeBridgeDirections;
		this.includeBridgeDirections = includeBridgeDirections;

		var isInitialDirectionsLoad = $("#cvrf-dwindow").length === 0;
		if (!includeBridgeDirections && !Array.isArray(summaryStatistics.travelDirectionsNoBridge)) {
			var baseDirections = Array.isArray(summaryStatistics.travelDirections) ? summaryStatistics.travelDirections : [];
			var bridgeFilteredDirections = [];
			var bridgeRowsRemoved = false;
			var bridgeFilterTypes = {
				START: true,
				FINISH: true,
				CONTINUE: true,
				TURN_LEFT: true,
				TURN_SHARP_LEFT: true,
				TURN_RIGHT: true,
				TURN_SHARP_RIGHT: true,
				TURN_SLIGHT_LEFT: true,
				TURN_SLIGHT_RIGHT: true,
				FERRY: true,
			};

			$.each(baseDirections, function (index, direction) {
				if (direction && bridgeFilterTypes[direction.type] === true && /bridge/i.test(String(direction.text || ""))) {
					bridgeRowsRemoved = true;
					return;
				}
				bridgeFilteredDirections.push(direction);
			});

			if (bridgeRowsRemoved) {
				summaryStatistics.travelDirectionsNoBridge = bridgeFilteredDirections;
				if (isInitialDirectionsLoad) {
					var plugin = this;
					setTimeout(function () {
						plugin.directions();
					}, 0);
					return;
				}
			}
		}

		var showOwnership = $("#cvrf-showOwnershipRoutes-btn").is(":checked");
		var showTruck = $("#cvrf-showTruckRoutes-btn").is(":checked");
		var directionDetails = [];
		var routeDirections = includeBridgeDirections
			? Array.isArray(summaryStatistics.travelDirections)
				? summaryStatistics.travelDirections
				: []
			: Array.isArray(summaryStatistics.travelDirectionsNoBridge)
				? summaryStatistics.travelDirectionsNoBridge
				: Array.isArray(summaryStatistics.travelDirections)
					? summaryStatistics.travelDirections
					: [];

		var formatDistance = function (distanceKm) {
			var value = Number(distanceKm);
			if (!isFinite(value) || value <= 0) return null;
			if (value < 1) return Math.round(value * 1000) + " m";
			if (value < 10) return value.toFixed(1) + " km";
			return value.toFixed(0) + " km";
		};

		var formatDuration = function (seconds) {
			var value = Number(seconds);
			if (!isFinite(value) || value <= 0) return null;
			var totalSeconds = Math.round(value);
			var hours = Math.floor(totalSeconds / 3600);
			var minutes = Math.floor((totalSeconds % 3600) / 60);
			var secs = totalSeconds % 60;

			if (hours > 0) {
				if (minutes > 0) return hours + " h " + minutes + " min";
				return hours + " h";
			}
			if (minutes > 0) {
				if (secs > 0) return minutes + " min " + secs + " s";
				return minutes + " min";
			}
			return secs + " s";
		};

		var escapeHtml = function (value) {
			return String(value || "")
				.replace(/&/g, "&amp;")
				.replace(/</g, "&lt;")
				.replace(/>/g, "&gt;")
				.replace(/\"/g, "&quot;")
				.replace(/'/g, "&#39;");
		};

		var resolveExportAssetUrl = function (assetPath) {
			if (!assetPath) return "";
			try {
				return new URL(assetPath, window.location.href).href;
			} catch (e) {
				return assetPath;
			}
		};

		var stripCardinalSuffix = function (text) {
			return String(text || "")
				.replace(/\s+(?:N|S|E|W|NE|NW|SE|SW|NORTH|SOUTH|EAST|WEST)\s*$/i, "")
				.replace(/\s+/g, " ")
				.trim();
		};

		var normalizeDirectionTextForMerge = function (leg) {
			if (!leg || leg.type == "Partition") {
				return "";
			}

			var cleaned = String(leg.text || "")
				.replace(/\s+for\s+[^()]+(?:\([^)]*\))?\s*$/i, "")
				.trim();

			return stripCardinalSuffix(cleaned);
		};

		var getOwnershipPartitionState = function (direction) {
			if (direction.ferry === true) {
				return {
					key: "FERRY",
					text: "<div class='ownershipSplit ownershipSplit--ferry'>Entering Ferry Route</div>",
				};
			}

			if (direction.name == "Ministry of Transportation") {
				return {
					key: "MOTT",
					text: "<div class='ownershipSplit ownershipSplit--mott'>Entering MOTT Permitted Road Network</div>",
				};
			}

			if (direction.name == "Federal Government") {
				return {
					key: "FEDERAL",
					text: "<div class='ownershipSplit ownershipSplit--federal'>Entering Federal Permitted Road Network</div>",
				};
			}

			return {
				key: "LOCAL",
				text: "<div class='ownershipSplit ownershipSplit--local'>Entering Local Government Permitted Road Network</div>",
			};
		};

		var lastTruckRouteState = null;
		var lastOwnershipState = null;
		var lastContinueDirection = null;

		$.each(routeDirections, function (index, direction) {
			if (direction.type == "STOPOVER") {
				return;
			}

			if (direction.type != "Partition") {
				if (direction.type == "CONTINUE") {
					lastContinueDirection = Object.assign({}, direction);
				}
				directionDetails.push(direction);
				return;
			}

			if (!showOwnership && !showTruck) {
				return;
			}

			var partitionTextBlocks = [];

			if (showOwnership) {
				var ownershipState = getOwnershipPartitionState(direction);
				if (lastOwnershipState !== ownershipState.key) {
					partitionTextBlocks.push(ownershipState.text);
					lastOwnershipState = ownershipState.key;
				}
			}

			if (showTruck) {
				var truckKey = direction.truckRoute === true ? "TRUCK" : "NON_TRUCK";
				if (lastTruckRouteState !== truckKey) {
					if (truckKey === "TRUCK") {
						partitionTextBlocks.push("<div class='ownershipSplit ownershipSplit--truck'><b>Entering Truck Route</b></div>");
					} else {
						partitionTextBlocks.push("<div class='ownershipSplit ownershipSplit--nontruck'><b>Entering Non-Truck Route</b></div>");
					}
					lastTruckRouteState = truckKey;
				}
			}

			if (partitionTextBlocks.length > 0) {
				directionDetails.push({
					distance: direction.distance,
					heading: null,
					name: direction.name,
					ferry: direction.ferry,
					truckRoute: direction.truckRoute,
					point: [direction.point[0], direction.point[1]],
					text: partitionTextBlocks.join(""),
					time: direction.time,
					type: direction.type,
				});

				// Keep at least one maneuver direction per ownership partition segment.
				if (showOwnership && lastContinueDirection && Number(direction.distance) > 0) {
					var ownershipContinueText = normalizeDirectionTextForMerge(lastContinueDirection);
					if (!ownershipContinueText) {
						ownershipContinueText = String(lastContinueDirection.text || "Continue on route");
					}

					directionDetails.push({
						distance: Number(direction.distance),
						heading: lastContinueDirection.heading || null,
						name: lastContinueDirection.name || null,
						ferry: direction.ferry,
						truckRoute: direction.truckRoute,
						point: [direction.point[0], direction.point[1]],
						text: ownershipContinueText,
						time: null,
						type: "CONTINUE",
						syntheticOwnershipDirection: true,
					});
				}
			}
		});

		var mergedDirectionDetails = [];
		$.each(directionDetails, function (index, leg) {
			if (mergedDirectionDetails.length === 0) {
				mergedDirectionDetails.push(Object.assign({}, leg));
				return;
			}

			var previousLeg = mergedDirectionDetails[mergedDirectionDetails.length - 1];
			var canMerge = leg.type == "CONTINUE" && previousLeg.type == "CONTINUE";

			if (canMerge) {
				var previousText = normalizeDirectionTextForMerge(previousLeg).toLowerCase();
				var currentText = normalizeDirectionTextForMerge(leg).toLowerCase();

				if (previousText && currentText && previousText === currentText) {
					previousLeg.distance = (Number(previousLeg.distance) || 0) + (Number(leg.distance) || 0);
					previousLeg.time = (Number(previousLeg.time) || 0) + (Number(leg.time) || 0);
					previousLeg.text = normalizeDirectionTextForMerge(previousLeg);
					return;
				}
			}

			mergedDirectionDetails.push(Object.assign({}, leg));
		});

		directionDetails = mergedDirectionDetails;

		var isRestrictionDirectionType = function (type) {
			return type == "Failed" || type == "Caution" || type == "Info" || type == "INFORMATION";
		};

		var getNavIconForType = function (type) {
			switch (type) {
				case "Partition":
					return "application/plugins/CVRestrictionFinder/img/route-restriction-info.png";
				case "START":
				case "FINISH":
					return "application/plugins/CVRestrictionFinder/img/navigation-start-end.png";
				case "CONTINUE":
					return "application/plugins/CVRestrictionFinder/img/navigation-continue.png";
				case "TURN_LEFT":
				case "TURN_SHARP_LEFT":
					return "application/plugins/CVRestrictionFinder/img/navigation-turn-left.png";
				case "TURN_RIGHT":
				case "TURN_SHARP_RIGHT":
					return "application/plugins/CVRestrictionFinder/img/navigation-turn-right.png";
				case "TURN_SLIGHT_LEFT":
					return "application/plugins/CVRestrictionFinder/img/navigation-turn-slight-left.png";
				case "TURN_SLIGHT_RIGHT":
					return "application/plugins/CVRestrictionFinder/img/navigation-turn-slight-right.png";
				case "FERRY":
					return "application/plugins/CVRestrictionFinder/img/ferry.png";
				case "INFORMATION":
				case "Info":
					return "application/plugins/CVRestrictionFinder/img/route-restriction-info.png";
				case "Failed":
					return "application/plugins/CVRestrictionFinder/img/route-restriction-violation.png";
				case "Caution":
					return "application/plugins/CVRestrictionFinder/img/route-restriction-caution.png";
				default:
					return "application/plugins/CVRestrictionFinder/img/navigation-unknown.png";
			}
		};

		var groupedDirectionCards = [];
		var lastNonRestrictionCard = null;
		$.each(directionDetails, function (index, leg) {
			var legCopy = Object.assign({}, leg);
			if (isRestrictionDirectionType(legCopy.type) && lastNonRestrictionCard) {
				lastNonRestrictionCard.restrictions.push(legCopy);
				return;
			}

			var card = {
				leg: legCopy,
				restrictions: [],
			};
			groupedDirectionCards.push(card);

			if (!isRestrictionDirectionType(legCopy.type) && legCopy.type != "Partition") {
				lastNonRestrictionCard = card;
			}
		});

		var groupedDirectionSections = [];
		var currentDirectionSection = null;
		$.each(groupedDirectionCards, function (index, card) {
			if (card.leg.type == "Partition") {
				currentDirectionSection = {
					headerLeg: Object.assign({}, card.leg),
					cards: [],
				};
				groupedDirectionSections.push(currentDirectionSection);
				return;
			}

			if (!currentDirectionSection) {
				currentDirectionSection = {
					headerLeg: null,
					cards: [],
				};
				groupedDirectionSections.push(currentDirectionSection);
			}

			currentDirectionSection.cards.push(card);
		});

		$("#cvrf-directions").html("");
		var directionsTable = $("<table class='table table-sm cvrf-directions-table'><tbody></tbody></table>");
		var directionExportRows = [];
		var exportDirectionItems = [];
		if (summaryStatistics.hasOwnProperty("travelDirections")) {
			// Loop thru each direction leg
			var previousDirectionKey = null;

			$.each(groupedDirectionSections, function (sectionIndex, section) {
				if (section.headerLeg) {
					var headerText = section.headerLeg.text || "";
					var headerTextPlain = $("<div>").html(headerText).text().replace(/\s+/g, " ").trim();
					var headerDistanceLabel = formatDistance(section.headerLeg.distance);
					var headerTimeLabel = formatDuration(section.headerLeg.time);
					var headerMetaBits = [];
					if (headerDistanceLabel) headerMetaBits.push("<span class='cvrf-direction-chip'>" + headerDistanceLabel + "</span>");
					if (headerTimeLabel) headerMetaBits.push("<span class='cvrf-direction-chip'>" + headerTimeLabel + "</span>");
					var headerMetaHtml = headerMetaBits.length > 0 ? "<div class='cvrf-direction-group-header-meta'>" + headerMetaBits.join("") + "</div>" : "";

					var headerRow = $("<tr class='cvrf-direction-group-header-row'><td class='cvrf-direction-group-header-cell' colspan='2'><div class='cvrf-direction-group-header'><div class='cvrf-direction-group-header-label'>" + headerText + "</div>" + headerMetaHtml + "</div></td></tr>").data(section.headerLeg);

					headerRow.hover(function () {
						var directionPoint4326 = $(this).data().point;
						if (!Array.isArray(directionPoint4326)) {
							return;
						}
						var directionGeometry = new ol.geom.Point(directionPoint4326);
						var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
						var directionFeature = new ol.Feature({
							geometry: directionGeometryInMapProjection,
						});
						highlightFeature(directionFeature);
					}, clearHighlightedFeatures);
					headerRow.click(function () {
						var directionPoint4326 = $(this).data().point;
						if (!Array.isArray(directionPoint4326)) {
							return;
						}
						var directionGeometry = new ol.geom.Point(directionPoint4326);
						var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
						var directionFeature = new ol.Feature({
							geometry: directionGeometryInMapProjection,
						});
						zoomToFeature(directionFeature);
						highlightFeature(directionFeature);
					});

					directionsTable.append(headerRow);
					directionExportRows.push({
						text: headerTextPlain,
						textHtml: headerText,
						distanceLabel: headerDistanceLabel,
						timeLabel: headerTimeLabel,
						type: "Partition",
						isGroupHeader: true,
					});
					exportDirectionItems.push({
						kind: "header",
						text: headerTextPlain,
						textHtml: headerText,
						distanceLabel: headerDistanceLabel,
						timeLabel: headerTimeLabel,
					});
				}

				$.each(section.cards, function (index, card) {
					var leg = card.leg;
					var restrictionsForCard = card.restrictions || [];
					var navIcon = getNavIconForType(leg.type);
					var directionText = normalizeDirectionTextForMerge(leg);
					var directionTextHtml = escapeHtml(directionText);
					var directionPlainText = String(directionText).replace(/\s+/g, " ").trim();

					var dedupeKey = [
						leg.type,
						String(directionText).replace(/\s+/g, " ").trim(),
						Array.isArray(leg.point) ? leg.point.join(",") : "",
						Number(leg.distance || 0).toFixed(3),
						Number(leg.time || 0).toFixed(0),
						restrictionsForCard.length,
					].join("|");

					if (dedupeKey === previousDirectionKey) {
						return;
					}
					previousDirectionKey = dedupeKey;

					var distanceLabel = formatDistance(leg.distance);
					var timeLabel = formatDuration(leg.time);
					var metaBits = [];
					if (distanceLabel) metaBits.push("<span class='cvrf-direction-chip'>" + distanceLabel + "</span>");
					if (timeLabel) metaBits.push("<span class='cvrf-direction-chip'>" + timeLabel + "</span>");
					var metaHtml = metaBits.length > 0 ? "<div class='cvrf-direction-meta'>" + metaBits.join("") + "</div>" : "";
					var restrictionBadgeHtml = "";
					var restrictionTotalsText = "";
					var restrictionSummary = {
						total: 0,
						failed: 0,
						caution: 0,
						info: 0,
					};
					var exportRestrictions = [];
					if (restrictionsForCard.length > 0) {
						restrictionSummary.total = restrictionsForCard.length;
						$.each(restrictionsForCard, function (rIndex, restrictionLeg) {
							if (restrictionLeg.type == "Failed") restrictionSummary.failed += 1;
							else if (restrictionLeg.type == "Caution") restrictionSummary.caution += 1;
							else restrictionSummary.info += 1;
						});

						var restrictionTotals = [restrictionSummary.total + " restriction" + (restrictionSummary.total > 1 ? "s" : "")];
						if (restrictionSummary.failed > 0) restrictionTotals.push(restrictionSummary.failed + " critical");
						if (restrictionSummary.caution > 0) restrictionTotals.push(restrictionSummary.caution + " caution");
						if (restrictionSummary.info > 0) restrictionTotals.push(restrictionSummary.info + " info");
						restrictionTotalsText = restrictionTotals.join(" | ");

						restrictionBadgeHtml = "<button type='button' class='cvrf-direction-restriction-accordion-toggle' aria-expanded='false'><span>" + restrictionTotalsText + "</span><span class='oi oi-chevron-bottom cvrf-direction-restriction-chevron'></span></button>";
					}
					directionExportRows.push({
						text: directionPlainText,
						textHtml: directionTextHtml,
						distanceLabel: distanceLabel,
						timeLabel: timeLabel,
						type: leg.type,
						navIcon: resolveExportAssetUrl(navIcon),
						isGroupHeader: false,
					});

					var textClassName = "cvrf-direction-text";
					// Build the direction leg (append the leg as data)
					var rowClassName = "cvrf-direction-row";
					if (leg.type == "Failed") rowClassName += " cvrf-direction-row--failed";
					if (leg.type == "Caution") rowClassName += " cvrf-direction-row--caution";
					if (restrictionsForCard.length > 0) rowClassName += " cvrf-direction-row--grouped";
					var direction;
					direction = $(`<tr class="${rowClassName}"><td class="cvrf-direction-cell-icon"><img src="${navIcon}" class="cvrf-direction-icon cvrf-direction-icon--wide"></td><td class="cvrf-direction-cell-text"><div class="${textClassName}">${directionText}</div><div class="cvrf-direction-main-footer">${metaHtml}${restrictionBadgeHtml}</div></td></tr>`).data(leg);

					if (restrictionsForCard.length > 0) {
						var restrictionsContainer = $("<div class='cvrf-direction-restrictions cvrf-direction-restrictions--collapsed'></div>");
						$.each(restrictionsForCard, function (rIndex, restrictionLeg) {
							var restrictionText = normalizeDirectionTextForMerge(restrictionLeg) || String(restrictionLeg.text || "Restriction");
							var restrictionNavIcon = getNavIconForType(restrictionLeg.type);
							var restrictionClassName = "cvrf-direction-restriction-item";
							if (restrictionLeg.type == "Failed") restrictionClassName += " cvrf-direction-restriction-item--failed";
							if (restrictionLeg.type == "Caution") restrictionClassName += " cvrf-direction-restriction-item--caution";
							if (restrictionLeg.type == "Info" || restrictionLeg.type == "INFORMATION") restrictionClassName += " cvrf-direction-restriction-item--info";

							var restrictionItem = $(`<div class="${restrictionClassName}"><img src="${restrictionNavIcon}" class="cvrf-direction-restriction-icon" alt="Restriction"><span class="cvrf-direction-restriction-text"></span></div>`).data(restrictionLeg);
							restrictionItem.find(".cvrf-direction-restriction-text").text(restrictionText);
							restrictionItem.hover(function () {
								var directionPoint4326 = $(this).data().point;
								if (!Array.isArray(directionPoint4326)) {
									return;
								}
								var directionGeometry = new ol.geom.Point(directionPoint4326);
								var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
								var directionFeature = new ol.Feature({
									geometry: directionGeometryInMapProjection,
								});
								highlightFeature(directionFeature);
							}, clearHighlightedFeatures);
							restrictionItem.click(function (event) {
								event.stopPropagation();
								var directionPoint4326 = $(this).data().point;
								if (!Array.isArray(directionPoint4326)) {
									return;
								}
								var directionGeometry = new ol.geom.Point(directionPoint4326);
								var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
								var directionFeature = new ol.Feature({
									geometry: directionGeometryInMapProjection,
								});
								zoomToFeature(directionFeature);
								highlightFeature(directionFeature);
							});
							restrictionsContainer.append(restrictionItem);

							directionExportRows.push({
								text: restrictionText,
								textHtml: escapeHtml(restrictionText),
								distanceLabel: null,
								timeLabel: null,
								type: restrictionLeg.type,
								navIcon: resolveExportAssetUrl(restrictionNavIcon),
								isGroupHeader: false,
							});
							exportRestrictions.push({
								text: restrictionText,
								textHtml: escapeHtml(restrictionText),
								type: restrictionLeg.type,
								navIcon: resolveExportAssetUrl(restrictionNavIcon),
							});
						});
						direction.find(".cvrf-direction-cell-text").append(restrictionsContainer);

						direction.find(".cvrf-direction-restriction-accordion-toggle").on("click", function (event) {
							event.preventDefault();
							event.stopPropagation();
							var toggle = $(this);
							var container = toggle.closest(".cvrf-direction-cell-text").find(".cvrf-direction-restrictions").first();
							var isExpanded = toggle.attr("aria-expanded") == "true";
							toggle.attr("aria-expanded", isExpanded ? "false" : "true");
							container.toggleClass("cvrf-direction-restrictions--collapsed", isExpanded);
							container.toggleClass("cvrf-direction-restrictions--expanded", !isExpanded);
						});
					}

					exportDirectionItems.push({
						kind: "card",
						text: directionPlainText,
						textHtml: directionTextHtml,
						distanceLabel: distanceLabel,
						timeLabel: timeLabel,
						type: leg.type,
						navIcon: resolveExportAssetUrl(navIcon),
						restrictionTotalsText: restrictionTotalsText,
						restrictions: exportRestrictions,
					});
					// Add the event handlers
					direction.hover(function () {
						var directionPoint4326 = $(this).data().point;
						if (!Array.isArray(directionPoint4326)) {
							return;
						}
						var directionGeometry = new ol.geom.Point(directionPoint4326);
						var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
						var directionFeature = new ol.Feature({
							geometry: directionGeometryInMapProjection,
						});
						highlightFeature(directionFeature);
					}, clearHighlightedFeatures);
					direction.click(function () {
						var directionPoint4326 = $(this).data().point;
						if (!Array.isArray(directionPoint4326)) {
							return;
						}
						var directionGeometry = new ol.geom.Point(directionPoint4326);
						var directionGeometryInMapProjection = directionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
						var directionFeature = new ol.Feature({
							geometry: directionGeometryInMapProjection,
						});
						zoomToFeature(directionFeature);
						highlightFeature(directionFeature);
					});
					// Append leg to overall directions
					directionsTable.append(direction);
				});
			});
		}

		if (!directionsTable.find("tr").length) {
			directionsTable.append("<tr class='cvrf-direction-row cvrf-direction-row--empty'><td class='cvrf-direction-cell-text' colspan='2'>No directions available.</td></tr>");
		}

		//Create floating window element for directions
		var dwindow = $("<div id='cvrf-dwindow'></div>");
		var summaryTable = $("<div class='cvrf-dSummary'></div>");
		var summaryHeadline = $("<div class='cvrf-dSummary-headline'></div>").appendTo(summaryTable);
		$("<div class='cvrf-dSummary-title'>Route Overview</div>").appendTo(summaryHeadline);
		var totalDistanceText = summaryStatistics.routeDistance || "--";
		$("<div class='cvrf-dSummary-total'>" + totalDistanceText + "</div>").appendTo(summaryHeadline);

		var routeTimeLabel = summaryStatistics.routeTimeText || formatDuration(summaryStatistics.routeTime);
		if (routeTimeLabel) {
			$("<div class='cvrf-dSummary-sub'>Est. travel time: " + routeTimeLabel + "</div>").appendTo(summaryHeadline);
		}

		var summaryToolbar = $("<div class='cvrf-dSummary-toolbar'></div>").appendTo(summaryTable);
		var bridgeToggleWrap = $("<div class='cvrf-dSummary-toolbar-toggle form-check form-switch'></div>").appendTo(summaryToolbar);
		var bridgeToggleInput = $("<input class='form-check-input' type='checkbox' id='cvrf-include-bridge-directions-switch'>").appendTo(bridgeToggleWrap);
		$("<label class='form-check-label' for='cvrf-include-bridge-directions-switch'>Include Bridges</label>").appendTo(bridgeToggleWrap);
		bridgeToggleInput.prop("checked", includeBridgeDirections);
		bridgeToggleInput.on("change", function () {
			app.plugins.CVRestrictionFinder.includeBridgeDirections = $(this).is(":checked");
			app.plugins.CVRestrictionFinder.directions();
		});

		var toolbarButtons = $("<div class='cvrf-dSummary-toolbar-buttons'></div>").appendTo(summaryToolbar);
		var copyBtn = $("<button type='button' class='btn btn-sm btn-outline-secondary cvrf-dSummary-toolbar-btn' id='cvrf-directions-copy-btn'><span class='oi oi-clipboard'></span> Copy</button>").appendTo(toolbarButtons);
		var printBtn = $("<button type='button' class='btn btn-sm btn-outline-secondary cvrf-dSummary-toolbar-btn' id='cvrf-directions-print-btn'><span class='oi oi-print'></span> Print</button>").appendTo(toolbarButtons);

		var summaryDistanceChips = [];

		var summaryChipGrid = $("<div class='cvrf-dSummary-chip-grid'></div>").appendTo(summaryTable);
		var appendSummaryChip = function (label, valueKm, className) {
			var value = Number(valueKm);
			if (!isFinite(value) || value <= 0) {
				return;
			}
			summaryDistanceChips.push({
				label: label,
				valueText: Math.round(value) + " km",
				className: className,
			});
			var chip = $("<div class='cvrf-dSummary-chip'><span class='cvrf-dSummary-chip-label'>" + label + "</span><span class='cvrf-dSummary-chip-value " + className + "'>" + Math.round(value) + " km</span></div>");
			summaryChipGrid.append(chip);
		};

		if (showOwnership) {
			appendSummaryChip("BC Government", summaryStatistics.moti_Distance, "cvrf-summary-distance--mott");
			appendSummaryChip("Federal", summaryStatistics.fed_Distance, "cvrf-summary-distance--federal");
			appendSummaryChip("Local", summaryStatistics.local_Road, "cvrf-summary-distance--local");
			appendSummaryChip("Ferry", summaryStatistics.ferry, "cvrf-summary-distance--ferry");
		}

		if (showTruck) {
			appendSummaryChip("Truck Route", summaryStatistics.truckRouteDistance, "cvrf-summary-distance--truck");
			appendSummaryChip("Non-Truck Route", summaryStatistics.nonTruckRouteDistance, "cvrf-summary-distance--nontruck");
		}

		var buildDirectionsExportHtml = function () {
			var chipsHtml = "";
			$.each(summaryDistanceChips, function (index, chip) {
				chipsHtml += "<span class='chip " + (chip.className || "") + "'><b>" + chip.label + ":</b> " + chip.valueText + "</span>";
			});

			var cardsHtml = "";
			$.each(exportDirectionItems, function (index, item) {
				if (item.kind == "header") {
					var headerMeta = [];
					if (item.distanceLabel) headerMeta.push(item.distanceLabel);
					if (item.timeLabel) headerMeta.push(item.timeLabel);
					cardsHtml += "<div class='dir-group-header' style='margin-top:10px;padding:0;border:none;background:transparent;display:flex;justify-content:space-between;align-items:center;gap:12px;'><span style='font-size:17px;line-height:1.3;font-weight:700;'>" + (item.textHtml || escapeHtml(item.text)) + "</span><span style='font-size:11px;color:#475569;font-weight:600;white-space:nowrap;'>" + escapeHtml(headerMeta.join(" | ")) + "</span></div>";
					return;
				}

				var card = item;
				var meta = [];
				if (card.distanceLabel) meta.push(card.distanceLabel);
				if (card.timeLabel) meta.push(card.timeLabel);

				var cardClass = "dir-card";
				if (card.type == "Failed") cardClass += " row-status-failed";
				if (card.type == "Caution") cardClass += " row-status-caution";

				var iconHtml = card.navIcon ? "<img class='dir-icon' src='" + card.navIcon + "' alt=''>" : "";
				var restrictionHeaderHtml = "";
				var restrictionBodyHtml = "";

				if (Array.isArray(card.restrictions) && card.restrictions.length > 0) {
					restrictionHeaderHtml = "<div class='dir-restriction-header'><span>" + escapeHtml(card.restrictionTotalsText || (card.restrictions.length + " restrictions")) + "</span><span class='dir-restriction-chevron'>&#9660;</span></div>";
					$.each(card.restrictions, function (rIndex, restriction) {
						var rClass = "dir-restriction-item";
						if (restriction.type == "Failed") rClass += " row-status-failed";
						if (restriction.type == "Caution") rClass += " row-status-caution";
						if (restriction.type == "Info" || restriction.type == "INFORMATION") rClass += " row-status-info";
						var rIcon = restriction.navIcon ? "<img class='dir-icon' src='" + restriction.navIcon + "' alt=''>" : "";
						restrictionBodyHtml += "<div class='" + rClass + "'><div class='dir-restriction-icon'>" + rIcon + "</div><div class='dir-restriction-text'>" + (restriction.textHtml || escapeHtml(restriction.text)) + "</div></div>";
					});
					restrictionBodyHtml = "<div class='dir-restriction-body dir-restriction-body--open'>" + restrictionBodyHtml + "</div>";
				}

				cardsHtml += "<div class='" + cardClass + "'><div class='dir-main-row'><div class='dir-main-icon'>" + iconHtml + "</div><div class='dir-main-content'><div class='dir-text'>" + (card.textHtml || escapeHtml(card.text)) + "</div><div class='meta'>" + meta.join(" | ") + "</div></div></div>" + restrictionHeaderHtml + restrictionBodyHtml + "</div>";
			});

			if (!cardsHtml) {
				cardsHtml = "<div class='dir-card'><div class='dir-main-row'><div class='dir-main-content'><div class='dir-text'>No directions available.</div></div></div></div>";
			}

			return "<!doctype html><html><head><meta charset='utf-8'><title>CV Restriction Finder Directions</title><style>body{font-family:Segoe UI,Arial,sans-serif;margin:24px;color:#0f172a}h1{font-size:22px;margin:0 0 6px 0}p{margin:4px 0}.cards{display:flex;flex-direction:column;gap:10px;margin-top:14px}.dir-card{border:1px solid #dbe4ef;border-radius:10px;background:#fff;box-shadow:0 2px 10px rgba(15,23,42,.06);overflow:hidden}.dir-card.row-status-failed .dir-main-row{background:#fff1f2}.dir-card.row-status-caution .dir-main-row{background:#fffbea}.dir-main-row{display:flex;align-items:flex-start;gap:10px;padding:10px}.dir-main-icon{width:20px;flex:0 0 20px;display:flex;align-items:center;justify-content:center;margin-top:1px}.dir-main-content{flex:1;min-width:0}.dir-icon{width:16px;height:16px;object-fit:contain;vertical-align:middle}.dir-text{line-height:1.35}.meta{font-size:12px;color:#475569;margin-top:3px}.dir-restriction-header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 10px 8px;padding:4px 8px;border:1px solid #fed7aa;border-radius:999px;background:#fff7ed;color:#92400e;font-size:11px;font-weight:700}.dir-restriction-chevron{font-size:10px}.dir-restriction-body{margin:0 10px 10px;padding-top:8px;border-top:1px solid #e2e8f0;display:flex;flex-direction:column;gap:6px}.dir-restriction-item{display:flex;align-items:flex-start;gap:8px;padding:6px 8px;border:1px solid #e2e8f0;border-radius:8px;background:#fff}.dir-restriction-item.row-status-failed{background:#fff1f2;border-color:#fecdd3}.dir-restriction-item.row-status-caution{background:#fffbea;border-color:#fde68a}.dir-restriction-item.row-status-info{background:#eff6ff;border-color:#bfdbfe}.dir-restriction-icon{width:16px;flex:0 0 16px;display:flex;justify-content:center;padding-top:1px}.dir-restriction-text{line-height:1.35}.chips{margin-top:10px;display:flex;gap:8px;flex-wrap:wrap}.chip{display:inline-block;border:1px solid #dbe4ef;background:#f8fafc;border-radius:999px;padding:4px 10px;font-size:12px}.chip.cvrf-summary-distance--mott{color:rgb(43,115,218)}.chip.cvrf-summary-distance--federal{color:rgb(235,45,55)}.chip.cvrf-summary-distance--local{color:rgb(50,205,50)}.chip.cvrf-summary-distance--ferry{color:rgb(51,171,249)}.chip.cvrf-summary-distance--truck{color:rgb(44,95,45)}.chip.cvrf-summary-distance--nontruck{color:rgb(151,188,98)}.ownershipSplit{font-weight:700}.ownershipSplit--truck{color:rgba(44,95,45)}.ownershipSplit--nontruck{color:rgba(151,188,98)}.ownershipSplit--local{color:rgba(50,205,50)}.ownershipSplit--mott{color:rgba(43,115,218)}.ownershipSplit--ferry{color:rgba(51,171,249)}.ownershipSplit--federal{color:rgba(235,45,55)}</style></head><body><h1>Route Overview</h1><p><b>Total Distance:</b> " + (totalDistanceText || "--") + "</p><p><b>Est. travel time:</b> " + (routeTimeLabel || "--") + "</p><div class='chips'>" + chipsHtml + "</div><div class='cards'>" + cardsHtml + "</div></body></html>";
		};

		var openDirectionsExportWindow = function () {
			var exportWindow = window.open("about:blank", "_blank", "width=1000,height=800");
			if (!exportWindow) {
				alert("Unable to open export window. Please allow pop-ups for this site.");
				return null;
			}

			var exportHtml = buildDirectionsExportHtml();
			try {
				exportWindow.document.open("text/html", "replace");
				exportWindow.document.write(exportHtml);
				exportWindow.document.close();
			} catch (writeError) {
				try {
					exportWindow.document.body.innerHTML = exportHtml;
				} catch (fallbackError) {
					logger("WARN", app.plugins.CVRestrictionFinder.name + ": Unable to write export window content");
				}
			}
			return exportWindow;
		};

		var printExportWindow = function (exportWindow) {
			if (!exportWindow) {
				return;
			}

			var closeExportWindow = function () {
				try {
					if (!exportWindow.closed) {
						exportWindow.close();
					}
				} catch (closeError) {
					logger("WARN", app.plugins.CVRestrictionFinder.name + ": Unable to close export window");
				}
			};

			exportWindow.onafterprint = closeExportWindow;

			var triggerPrint = function () {
				try {
					exportWindow.focus();
					exportWindow.print();
					// Fallback for browsers where onafterprint may not fire consistently.
					setTimeout(closeExportWindow, 300);
				} catch (printError) {
					logger("WARN", app.plugins.CVRestrictionFinder.name + ": Unable to print export window");
					closeExportWindow();
				}
			};

			if (exportWindow.document && exportWindow.document.readyState === "complete") {
				setTimeout(triggerPrint, 100);
				return;
			}

			exportWindow.onload = function () {
				setTimeout(triggerPrint, 100);
			};
		};

		var buildCopyText = function () {
			var lines = ["Route Overview", "Total Distance: " + (totalDistanceText || "--"), "Est. travel time: " + (routeTimeLabel || "--")];
			if (summaryDistanceChips.length > 0) {
				lines.push("");
				$.each(summaryDistanceChips, function (index, chip) {
					lines.push(chip.label + ": " + chip.valueText);
				});
			}
			lines.push("", "Directions:");
			if (directionExportRows.length == 0) {
				lines.push("- No directions available.");
			} else {
				var copyDirectionNumber = 0;
				$.each(directionExportRows, function (index, row) {
					var meta = [];
					if (row.distanceLabel) meta.push(row.distanceLabel);
					if (row.timeLabel) meta.push(row.timeLabel);

					if (row.isGroupHeader) {
						lines.push("");
						lines.push(row.text + (meta.length ? " (" + meta.join(", ") + ")" : ""));
						return;
					}

					copyDirectionNumber += 1;
					lines.push(copyDirectionNumber + ". " + row.text + (meta.length ? " (" + meta.join(", ") + ")" : ""));
				});
			}
			return lines.join("\n");
		};

		printBtn.on("click", function () {
			var exportWindow = openDirectionsExportWindow();
			printExportWindow(exportWindow);
			trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Print Directions", null,null);
		});

		copyBtn.on("click", function () {
			trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Copy Directions", null,null);
			var copyText = buildCopyText();
			if (navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(copyText);
			} else {
				var copyArea = $("<textarea></textarea>").val(copyText).appendTo("body");
				copyArea[0].select();
				try {
					document.execCommand("copy");
				} catch (e) {
					logger("WARN", app.plugins.CVRestrictionFinder.name + ": Unable to copy directions text");
				}
				copyArea.remove();
			}
			var originalBtnText = copyBtn.html();
			copyBtn.html("<span class='oi oi-check'></span> Copied");
			setTimeout(function () {
				copyBtn.html(originalBtnText);
			}, 1300);
		});
		//Append Direction window buttons and content
		dwindow.append(summaryTable);
		dwindow.append(directionsTable);
		app.plugins.MultiFloatingWindow.open("directions", "Directions", dwindow, 500, 300);

		//If data in route distance, keep display of summary
		if (summaryStatistics.routeDistance) {
			$(".cvrf-dSummary").show();
		}
	}

	/**
	 * Function: Find Permittable Route
	 * @param () none
	 * @returns () nothing
	 * Function creates a route which routes around restriction values provided by the user
	 */
	findPermittableRoute() {
		if ($("#cvrf-toggle-permittable-route-switch").is(":checked")) {
			//clear permittable route contents
			app.plugins.CVRestrictionFinder.permittableRouteLayer.getSource().clear();
			app.plugins.CVRestrictionFinder.permittableRoutePartitionLayer.getSource().clear();

			// Hide messages
			$("#cvrf-message").hide();

			// Clear summary and permittable route variables
			app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics = {};
			app.plugins.CVRestrictionFinder.updateSummary();
			app.plugins.CVRestrictionFinder.permittableRoute = [];

			// Hide messages
			$("#cvrf-message").hide();

			// Show the route points on the map
			app.plugins.CVRestrictionFinder.updateRoutePointsOnMap();

			// Determine if reverse route button should be enabled
			if (app.plugins.CVRestrictionFinder.routePointsLayer.getSource().getFeatures().length > 1) {
				$("#cvrf-reverse-route-btn").prop("disabled", false);
			} else {
				$("#cvrf-reverse-route-btn").prop("disabled", true);
			}

			// Get the route points as a 2d array
			var points = [];
			$.each(app.plugins.CVRestrictionFinder.routePointsLayer.getSource().getFeatures(), function (index, feature) {
				var feature4326 = transformFeature(feature, app.map.getView().getProjection(), "EPSG:4326");
				points.push(feature4326.getGeometry().getCoordinates());
			});

			// Bail if there are not enough points
			if (points.length < 2) return;

			// Convert points array into string usable by the router-form
			var pointString = "";
			$.each(points, function (index, point) {
				if (pointString != "") pointString += ",";
				pointString += point[0] + "," + point[1];
			});
			// Get the height and width of load as entered by user
			var loadWidth = $("#cvrf-width-input").val();
			var loadHeight = $("#cvrf-height-input").val();
			var loadLength = $("#cvrf-length-input").val();
			var loadWeightGVW = $("#cvrf-weight-input").val();
			var loadWeight1AXLE = $("#cvrf-weight-SA-input").val();
			var loadWeight2AXLE = $("#cvrf-weight-TanA-input").val();
			var loadWeight3AXLE = $("#cvrf-weight-TriA-input").val();

			// Define the parameters
			var params = {
				points: pointString,
				//partition:["ownership","locality"],
				partition: "ownership,isTruckRoute,isFerry",
				//followTruckRoute: true,
				restrictionSource: "RDM",
				criteria: "shortest",
				vehicleType: "truck",
				truckRouteMultiplier: 1.5,
				enable: "tl,gdf,ldf,tc,tr,xc",
				weight: loadWeightGVW,
				height: loadHeight,
				length: loadLength,
				width: loadWidth,
				snapDistance: 10000,
				restrictionValues: ["WEIGHT-1AXLE:" + loadWeight1AXLE + "", "WEIGHT-2AXLE:" + loadWeight2AXLE + "", "WEIGHT-3AXLE :" + loadWeight3AXLE + "", "NCV:1"],
				simplifyDirections: true,
				simplifyThreshold: 250,
				excludeRestrictions: app.plugins.CVRestrictionFinder.restrictionOverride,
				roundTrip: false,
				correctSide: true,
				apikey: app.plugins.CVRestrictionFinder.pcfg.routerApiKey,
			};

			//switch for params if dbc button is checked
			var includeDBCClosures = $("#cvrf-toggle-dbc-closures-switch").is(":checked");

			if (includeDBCClosures) {
				params.enable = "tl,gdf,ldf,tc,tr,xc,rc";
				params.excludedRoadClasses = "local,resource";
			}

			var url = returnEnvironmentUrl("bc-route-planner");
			
			// Query the CSBC Router for route around restriction values provided
			$.ajax({
				url: url,
				data: params,
				timeout: 7500,
			})

				// Handle a successful result
				.done(function (data) {
					// Bail if a route was not found
					if (!data.routeFound) {
						$("#cvrf-message").html("A route could not be found");
						$("#cvrf-message").show();
						return;
					}

					//add new route data to primary route data global variable and Permittable Route
					app.plugins.CVRestrictionFinder.permittableRoute.push(data);

					// Get, transform, and display route geometry on map for RoutePath Layer
					var routeGeometry = new ol.geom.LineString(data.route);
					var routeGeometryInMapProjection = routeGeometry.transform("EPSG:" + data.srsCode, app.map.getView().getProjection());
					var routeFeature = new ol.Feature({
						geometry: routeGeometryInMapProjection,
					});
					app.plugins.CVRestrictionFinder.permittableRouteLayer.getSource().addFeature(routeFeature);

					// Enable find features button
					$("#cvrf-find-restrictions-btn").attr("disabled", false);

					//Pass permittable route geometry as WKT to analytics
					var routeWkt = (data.route && Array.isArray(data.route)) ? "LINESTRING(" + data.route.map(function(pt) { return pt[0] + " " + pt[1]; }).join(", ") + ")" : null;
					trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Show Permittable Route", null, null, routeWkt);

					// Update summary
					app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.travelDirections = data.directions;
					app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.travelDirectionsNoBridge = null;
					app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.routeDistance = data.distance.toFixed() + " " + data.distanceUnit;
					app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.routeTime = data.time;
					app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.routeTimeText = data.timeText;
					app.plugins.CVRestrictionFinder.updateSummary();

					//run partition route
					app.plugins.CVRestrictionFinder.getPartitionedLayers(data, "Permittable Route");

					//Save Array to primaryRouteSummaryDirections has fallback directions when processing restrictions
					app.plugins.CVRestrictionFinder.primaryRouteSummaryDirections = app.plugins.CVRestrictionFinder.permittableRouteSummaryStatistics.travelDirections;

					// Update summary
					app.plugins.CVRestrictionFinder.updateSummary();

					//Show Directions Summary in Directions Multi Window
					$(".cvrf-dSummary").show();
				})

				// Handle a failure
				.fail(function (jqxhr, settings, exception) {
					spinner.stop();
					$("#cvrf-message").html("A route could not be found");
					$("#cvrf-message").show();
					logger("ERROR", app.plugins.CVRestrictionFinder.name + ": Router Error");
				});
		}
	}

	/**
	 * Function: generateRestrictionList
	 * @param () none
	 * @returns () nothing
	 * Function that generates the restriction details cards
	 */
	generateRestrictionList(routeRestrctions) {
		//Add restrictions to restriction-list
		var restrictionsList = $("#restriction-list");
		$.each(routeRestrctions, function (index, location) {
			app.plugins.CVRestrictionFinder.restrictionLocationData.push(location);
			var publicCommentCount = 0;
			var internalCommentCount = 0;
			var failedWeightRestrictionCount = 0;
			var failedRestrictionCount = 0;
			var alertCount = 0;
			var hRestrictionCount = 0;
			var wRestrictionCount = 0;
			var lRestrictionCount = 0;
			/* var locationTravelDirection = location.TRAVEL_DIRECTION; */
			var locationTravelDirection;
			//Switch cartinal direction to abbreviated direction
			switch (location.ROUTE_TRAVEL_DIRECTION) {
				case "North":
					locationTravelDirection = "N";
					break;
				case "South":
					locationTravelDirection = "S";
					break;
				case "East":
					locationTravelDirection = "E";
					break;
				case "West":
					locationTravelDirection = "W";
					break;
			}
			var restTitle = location.FEATURE_NAME + " - " + location.LOCATION_ROAD_NAME;
			if (location.FEATURE_NAME == null) {
				restTitle = location.LOCATION_ROAD_NAME;
			}
			var rest = $(`<div id="${location.LOCATION_ID}" class="card mb-3"></div>`).appendTo(restrictionsList);
			var restHeader = $(`<h6 class="card-header rf-location-cards"></h6>`).appendTo(rest);
			var titleContainer = $(`<div class="titlecontainer cvrf-title-container"></div>`).appendTo(restHeader);
			var titleInfo = $(`<div class="titleInfo"></div>`).appendTo(titleContainer);
			var titleContainerButtons = $(`<div class="titlecontainerbuttons"></div>`).appendTo(titleContainer);

			//Create google street view button and on click, open a new window and show location
			var googleStreetButton = $(
				`<button tabindex="-1" id="cvrf-google-street-btn" class="btn btn-sm btn-outline-secondary" type="button" title="Open Google Street View"><img src="application/plugins/CVRestrictionFinder/img/streetview-icon.png" alt="Trulli" width="14" height="16" class="cvrf-streetview-icon"></button>`,
			).appendTo(titleContainerButtons);
			googleStreetButton.click(function () {
				app.plugins.CVRestrictionFinder.showLocationInGoogleStreetView(location.GEOMETRY);
				trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Open Google Street View", null,null);
			});
			$(`<div class="rf-streetview-btn" title="Open Streetview"></div>`).appendTo(titleContainerButtons);
			$(`<div class="routeName">${restTitle}</div>`).appendTo(titleInfo);
			var direction;
			//Switch background colour depending on the restrictions type
			switch (location.ROUTE_TRAVEL_DIRECTION) {
				case "North":
					direction = "Northbound";
					break;
				case "South":
					direction = "Southbound";
					break;
				case "East":
					direction = "Eastbound";
					break;
				case "West":
					direction = "Westbound";
					break;
			}
			$(`<div class="direction">${direction}</div>`).appendTo(titleInfo);
			$(`<div class="ID">${location.LOCATION_ID}</div>`).appendTo(titleInfo);

			if (location.GEOMETRY) {
				var lonLat = ol.proj.transform(location.GEOMETRY.coordinates, "EPSG:3005", "EPSG:4326");
				location.LONGITUDE = lonLat[0];
				location.LATITUDE = lonLat[1];
			}
			if (Number.isFinite(location.LATITUDE) && Number.isFinite(location.LONGITUDE)) {
				var latitudeLabel = location.LATITUDE.toFixed(5) + "\u00b0";
				var longitudeLabel = location.LONGITUDE.toFixed(5) + "\u00b0";
				var coordinateLabel = $("<div class='cvrf-location-coordinates'></div>").appendTo(titleInfo);
				$("<span class='oi oi-map-marker' aria-hidden='true'></span>").appendTo(coordinateLabel);
				$("<span></span>").text(latitudeLabel + ", " + longitudeLabel).appendTo(coordinateLabel);
			}
			var headerTabs = $(`<ul class="nav nav-tabs card-header-tabs"></ul>`).appendTo(restHeader);
			var restrictionTabItem = $(`<li class="nav-item cvrf-nav-tab-item" id="navItem-restrictionBody${location.LOCATION_ID}">
				<a class="nav-link" data-bs-toggle="tab" href="#restrictionBody${location.LOCATION_ID}">Restrictions</a>
			</li>`);
			var alertsTabItem = $(`<li class="nav-item cvrf-nav-tab-item" id="navItem-alerts${location.LOCATION_ID}">
				<a class="nav-link" data-bs-toggle="tab" href="#alerts${location.LOCATION_ID}">Alerts</a>
			</li>`);
			var notesTabItem = $(`<li class="nav-item cvrf-nav-tab-item" id="navItem-notes${location.LOCATION_ID}">
				<a class="nav-link" data-bs-toggle="tab" href="#notes${location.LOCATION_ID}">Notes</a>
			</li>`);
			var internalNotesTabItem = $(`<li class="nav-item cvrf-nav-tab-item" id="navItem-internalNotes${location.LOCATION_ID}">
				<a class="nav-link" data-bs-toggle="tab" href="#internalNotes${location.LOCATION_ID}">Internal Notes</a>
			</li>`);

			restrictionTabItem.appendTo(headerTabs);
			alertsTabItem.appendTo(headerTabs);
			notesTabItem.appendTo(headerTabs);

			//Append only if internal API is used
			if (app.plugins.CVRestrictionFinder.pcfg.rdmApiEndPoint === "rdm-api") {
				internalNotesTabItem.appendTo(headerTabs);
			}

			var detailsTabBody = $(`<div class="tab-content">`).appendTo(rest);

			//Build the cards for each tab and their sub cards within
			var restrictionBody = $(`<div class="tab-pane container fade" id=${"restrictionBody" + location.LOCATION_ID}></div>`).appendTo(detailsTabBody);
			var restrictionContainer = $(`<div id="restrictionContainer" class="card-deck mt-4"></div>`).appendTo(restrictionBody);
			var rDimentionalCard = $(`<div id="rVertCard" class=""></div>`).appendTo(restrictionContainer);
			var notesBody = $(`<div class="tab-pane container fade" id=${"notes" + location.LOCATION_ID}></div>`).appendTo(detailsTabBody);
			if (app.plugins.CVRestrictionFinder.pcfg.rdmApiEndPoint === "rdm-api") {
				var internalNotesBody = $(`<div class="tab-pane container fade" id=${"internalNotes" + location.LOCATION_ID}></div>`).appendTo(detailsTabBody);
			}

			var alertsBody = $(`<div class="tab-pane container fade" id=${"alerts" + location.LOCATION_ID}></div>`).appendTo(detailsTabBody);

			titleInfo.hover(function () {
				var coord = location.GEOMETRY.coordinates;
				var restrictionGeometry = ol.proj.transform(coord, "EPSG:3005", "EPSG:4326");
				var restrictionGeometry = new ol.geom.Point(restrictionGeometry);
				var restrictionGeometryInMapProjection = restrictionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
				var restrictionFeature = new ol.Feature({
					geometry: restrictionGeometryInMapProjection,
				});
				highlightFeature(restrictionFeature);
				//zoomToFeature(restrictionFeature);
				titleInfo.click(function () {
					zoomToFeature(restrictionFeature);
				});
			});
			var dRestrictionContainer = $('<div class="dRestriction-container card-deck mt-4 cvrf-restrictions-layout"></div>').appendTo(rDimentionalCard);
			var restrictionGrid = $(`<div class="cvrf-restrictions-grid"></div>`).appendTo(dRestrictionContainer);
			var heightWidthContainer = $(`<div id="heightWidthContainer" class="cvrf-height-width-container cvrf-restrictions-main"></div>`).appendTo(restrictionGrid);
			var laneContainer = $(`<div id="laneContainer" class="cvrf-lane-container"></div>`).appendTo(heightWidthContainer);
			var lanes = $(`<div id="lanes" class="cvrf-lanes"></div>`).appendTo(laneContainer);

			var limitsContainer = $(`<div id="restrictionContainer" class="cvrf-limits-container cvrf-restrictions-side"></div>`).appendTo(restrictionGrid);
			var sizeRestrictionContainer = $(`<div id="size-restriction-container" class="card cvrf-limit-card cvrf-size-card"></div>`).appendTo(limitsContainer);

			var lengthSection = $(`<div class="cvrf-size-section cvrf-size-section--length"></div>`).appendTo(sizeRestrictionContainer);
			var lengthTitle = $(`<div class="cvrf-limit-title"><span>Length Limit</span></div>`).appendTo(lengthSection);
			var lengthTitleFailIcon = $(`<span class="cvrf-lane-status-icon cvrf-title-fail-icon"><img src="application/plugins/CVRestrictionFinder/img/route-restriction-violation.png" alt="Length restriction fail"></span>`).appendTo(lengthTitle);
			var lengthValueRow = $(`<div class="cvrf-size-vertical"></div>`).appendTo(lengthSection);
			$(`<div class="cvrf-size-arrow-vertical cvrf-size-arrow-vertical--up"></div>`).appendTo(lengthValueRow);
			var lengthFallbackValue = $(`<div class="cvrf-limit-value cvrf-size-value-vertical">--</div>`).appendTo(lengthValueRow);
			$(`<div class="cvrf-size-arrow-vertical cvrf-size-arrow-vertical--down"></div>`).appendTo(lengthValueRow);

			var widthSection = $(`<div class="cvrf-size-section cvrf-size-section--width"></div>`).appendTo(sizeRestrictionContainer);
			var widthTitle = $(`<div class="cvrf-limit-title"><span>Width Limit</span></div>`).appendTo(widthSection);
			var widthTitleFailIcon = $(`<span class="cvrf-lane-status-icon cvrf-title-fail-icon"><img src="application/plugins/CVRestrictionFinder/img/route-restriction-violation.png" alt="Width restriction fail"></span>`).appendTo(widthTitle);
			var roadwayWidthValueRow = $(`<div class="roadwayWidthContainer"></div>`).appendTo(widthSection);
			$(`<div class="roadwayWidthArrow roadwayWidthArrow--left"></div>`).appendTo(roadwayWidthValueRow);
			var roadwayWidthValue = $(`<div class="cvrf-limit-value" id="roadwayWidthValue">--</div>`).appendTo(roadwayWidthValueRow);
			$(`<div class="roadwayWidthArrow roadwayWidthArrow--right"></div>`).appendTo(roadwayWidthValueRow);
			$(`<div class="cvrf-limit-subtext">Maximum Width</div>`).appendTo(widthSection);
			var weightRestrictionContainer = $(`<div id="weight-restriction-container" class="card cvrf-weight-card"></div>`).appendTo(limitsContainer);
			location.DATA.sort((a, b) => a.RESTRICTION_LANE_NUMBER - b.RESTRICTION_LANE_NUMBER);
			var vRestrictionCount = 0;

			///Weight Containers
			var weightSignContainer = $(`<div id="weight-restriction-sign-container" class="cvrf-weight-sign-container"></div>`).appendTo(weightRestrictionContainer);
			var weightSignTitle = $(`<div class="cvrf-weight-title" id="title"><span class="oi oi-balance-scale"></span>Weight Restrictions</div>`).appendTo(weightSignContainer);
			var weightRowsContainer = $(`<div class="cvrf-weight-rows"></div>`).appendTo(weightSignContainer);

			//Append if GVW is present in showRestrictionType
			if (!app.plugins.CVRestrictionFinder.showRestrictionType.length || app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-GVW")) {
				var gvwContainer = $(`<div class="axle-container cvrf-weight-row" id="gvwContainer">`).appendTo(weightRowsContainer);
				$("<div class='cvrf-weight-row-label' id='gvwName'>GVW</div>").appendTo(gvwContainer);
				$("<div class='cvrf-weight-row-value' id='gvwValue'>--</div>").appendTo(gvwContainer);
			}
			//Append if SINGLE AXLE is present in showRestrictionType
			if (!app.plugins.CVRestrictionFinder.showRestrictionType.length || app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-1AXLE")) {
				var axle1Container = $(`<div class="axle-container cvrf-weight-row" id="axle1Container">`).appendTo(weightRowsContainer);
				$(`<div class="cvrf-weight-row-label" id="axle1Name">SINGLE AXLE</div>`).appendTo(axle1Container);
				var axleValue = $(`<div class="cvrf-weight-row-value" id="axleValue">--</div>`).appendTo(axle1Container);
			}

			//Append if TANDEM AXLE is present in showRestrictionType
			if (!app.plugins.CVRestrictionFinder.showRestrictionType.length || app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-2AXLE")) {
				var axle2Container = $(`<div class="axle-container cvrf-weight-row" id="axle2Container">`).appendTo(weightRowsContainer);
				$(`<div class="cvrf-weight-row-label" id="axle2Name">TANDEM AXLE</div>`).appendTo(axle2Container);
				var axle2Value = $(`<div class="cvrf-weight-row-value" id="axle2Value">--</div>`).appendTo(axle2Container);
			}

			//Append if TRIDEM AXLE is present in showRestrictionType
			if (!app.plugins.CVRestrictionFinder.showRestrictionType.length || app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-3AXLE")) {
				var axle3Container = $(`<div class="axle-container cvrf-weight-row" id="axle3Container">`).appendTo(weightRowsContainer);
				$(`<div class="cvrf-weight-row-label" id="axle3Name">TRIDEM AXLE</div>`).appendTo(axle3Container);
				var axle3Value = $(`<div class="cvrf-weight-row-value" id="axle3Value">--</div>`).appendTo(axle3Container);
			}
			var weightTitleFailIcon = $(`<span class="cvrf-lane-status-icon cvrf-title-fail-icon"><img src="application/plugins/CVRestrictionFinder/img/route-restriction-violation.png" alt="Weight restriction fail"></span>`).appendTo(
				weightSignTitle,
			);
			var roadwayWidthRestrictionValue = null;
			var roadwayWidthRestrictionFail = false;
			var roadwayWidthRestrictionCaution = false;
			var lengthRestrictionValue = null;
			var lengthRestrictionFail = false;
			var lengthRestrictionCaution = false;
			var weightRestrictionFail = false;
			var renderedLaneCount = 0;

			$.each(location.DATA, function (index, restriction) {
				var restrictionTravelDirection = restriction.RESTRICTION_DIRECTION;
				if (restrictionTravelDirection == "B" || restrictionTravelDirection == locationTravelDirection) {
					if (restriction.RESTRICTION_TYPE == "VERTICAL") {
						vRestrictionCount += 1;

						if (renderedLaneCount > 0) {
							$(`<div class="cvrf-lane-divider">
								<div class="cvrf-lane-divider-track">
									<div class="cvrf-lane-divider-center"></div>
								</div>
							</div>`).appendTo(lanes);
						}
						var laneStatusColor = "#f59e0b";
						var laneStatusIcon = "oi oi-truck";
						var laneStatusClass = "cvrf-lane-status--warn";

						if (restriction.RESTRICTION_STATUS == "Fail") {
							failedRestrictionCount += 1;
							laneStatusColor = "#ef4444";
							laneStatusIcon = `<span class="cvrf-lane-status-icon">
								<img src="application/plugins/CVRestrictionFinder/img/route-restriction-violation.png" style="width: 30px;" />
							</span>`;
							laneStatusClass = "cvrf-lane-status--fail";
						} else if (restriction.RESTRICTION_STATUS == "Pass") {
							laneStatusColor = "#22c55e";
							laneStatusIcon = `<span class="cvrf-lane-status-icon">
								<img src="application/plugins/CVRestrictionFinder/img/route-restriction-pass.png" style="width: 30px;" />
							</span>`;
							laneStatusClass = "cvrf-lane-status--pass";
						}

						var lane = $(`<div id="${restriction.RESTRICTION_LANE_NUMBER}" class="card cvrf-lane-card"></div>`).appendTo(lanes);
						$(`<div class="cvrf-lane-label">LANE ${restriction.RESTRICTION_LANE_NUMBER}</div>`).appendTo(lane);
						var laneBody = $(`<div class="cvrf-lane-body"></div>`).appendTo(lane);
						var laneDirectionCode = restriction.RESTRICTION_DIRECTION === "B" ? locationTravelDirection : restriction.RESTRICTION_DIRECTION;
						var laneTypeDirectionMarkup = app.plugins.CVRestrictionFinder.getLaneTypeDirectionMarkup(restriction.LANE_TYPE, laneDirectionCode);
						$(`<div class="cvrf-lane-direction">${laneTypeDirectionMarkup}</div>`).appendTo(laneBody);
						var laneIcon = $(`<div class="cvrf-lane-icon ${laneStatusClass}"></div>`).appendTo(laneBody);
						$(`<span class="${laneStatusIcon}"></span>`).appendTo(laneIcon);
						/* if (laneStatusIcon !== "oi oi-check") {
							$(`<span class="oi oi-arrow-thick-bottom cvrf-lane-status-arrow ${laneStatusClass}"></span>`).appendTo(laneBody);
						} */
						$(`<div class="cvrf-lane-caption">Max Height</div>`).appendTo(laneBody);
						$(`<div class="cvrf-lane-value ${laneStatusClass}">${restriction.RESTRICTION_VALUE}<span class="cvrf-lane-unit">m</span></div>`).appendTo(laneBody);
						renderedLaneCount += 1;
					}
					if (restriction.RESTRICTION_TYPE == "HORIZONTAL") {
						hRestrictionCount += 1;
						roadwayWidthRestrictionValue = restriction.RESTRICTION_VALUE + " m";
						if (restriction.RESTRICTION_STATUS == "Fail") {
							failedRestrictionCount += 1;
							roadwayWidthRestrictionFail = true;
						} else if (restriction.RESTRICTION_STATUS == "Caution" || restriction.RESTRICTION_STATUS == "Warn") {
							roadwayWidthRestrictionCaution = true;
						}
					}
					if (restriction.RESTRICTION_TYPE == "LENGTH") {
						lRestrictionCount += 1;
						lengthRestrictionValue = restriction.RESTRICTION_VALUE + " m";
						if (restriction.RESTRICTION_STATUS == "Fail") {
							failedRestrictionCount += 1;
							lengthRestrictionFail = true;
						} else if (restriction.RESTRICTION_STATUS == "Caution" || restriction.RESTRICTION_STATUS == "Warn") {
							lengthRestrictionCaution = true;
						}
					}
					if (restriction.RESTRICTION_TYPE == "INFO") {
						//Set information for internal card
						if (restriction.PUBLIC_COMMENT != null && String(restriction.PUBLIC_COMMENT).trim() !== "" && String(restriction.PUBLIC_COMMENT).trim().toLowerCase() !== "null") {
							alertCount += 1;
							$(`<div id="alerts" class="cvrf-alerts">${"<li id=restriction-tab-alert>" + urlify(restriction.PUBLIC_COMMENT) + "</li>"}</div>`).appendTo(alertsBody);
						}
					}
					//Append Weight Restrction data to Weight Restriction Tab Body
					if (restriction.RESTRICTION_TYPE == "WEIGHT-GVW" || restriction.RESTRICTION_TYPE == "WEIGHT-1AXLE" || restriction.RESTRICTION_TYPE == "WEIGHT-2AXLE" || restriction.RESTRICTION_TYPE == "WEIGHT-3AXLE") {
						wRestrictionCount += 1;
						//if spesific weight restriction is present, replace restriction value in the div and unhide element
						var rvalue = restriction.RESTRICTION_VALUE;
						var rStatus = restriction.RESTRICTION_STATUS;
						const formattedNumber = rvalue.toLocaleString();
						switch (restriction.RESTRICTION_TYPE) {
							case "WEIGHT-GVW":
								$(gvwValue).text(formattedNumber + " kg");
								$(gvwValue).removeClass("cvrf-weight-row-value--fail cvrf-weight-row-value--caution");
								if (rStatus == "Fail") {
									failedRestrictionCount += 1;
									weightRestrictionFail = true;
									$(gvwValue).addClass("cvrf-weight-row-value--fail");
								} else if (rStatus == "Caution" || rStatus == "Warn") {
									$(gvwValue).addClass("cvrf-weight-row-value--caution");
								}

								break;
							case "WEIGHT-1AXLE":
								$(axleValue).text(formattedNumber + " kg");
								$(axleValue).removeClass("cvrf-weight-row-value--fail cvrf-weight-row-value--caution");
								if (rStatus == "Fail") {
									failedRestrictionCount += 1;
									weightRestrictionFail = true;
									$(axleValue).addClass("cvrf-weight-row-value--fail");
								} else if (rStatus == "Caution" || rStatus == "Warn") {
									$(axleValue).addClass("cvrf-weight-row-value--caution");
								}
								break;
							case "WEIGHT-2AXLE":
								$(axle2Value).text(formattedNumber + " kg");
								$(axle2Value).removeClass("cvrf-weight-row-value--fail cvrf-weight-row-value--caution");
								if (rStatus == "Fail") {
									failedRestrictionCount += 1;
									weightRestrictionFail = true;
									$(axle2Value).addClass("cvrf-weight-row-value--fail");
								} else if (rStatus == "Caution" || rStatus == "Warn") {
									$(axle2Value).addClass("cvrf-weight-row-value--caution");
								}
								break;
							case "WEIGHT-3AXLE":
								$(axle3Value).text(formattedNumber + " kg");
								$(axle3Value).removeClass("cvrf-weight-row-value--fail cvrf-weight-row-value--caution");
								if (rStatus == "Fail") {
									failedRestrictionCount += 1;
									weightRestrictionFail = true;
									$(axle3Value).addClass("cvrf-weight-row-value--fail");
								} else if (rStatus == "Caution" || rStatus == "Warn") {
									$(axle3Value).addClass("cvrf-weight-row-value--caution");
								}
								break;
						}
					}
					if (restriction.RESTRICTION_TYPE == "NCV") {
						//if NCV is present, clear contents of restriction div and add NCV icon and message
						failedRestrictionCount += 1;
						$(dRestrictionContainer).empty();
						var message = "Route is restricted for commercial vehicles travelling  " + direction.toLowerCase() + "  at " + restTitle;
						$(`<span><img src=application/plugins/CVRestrictionFinder/img/no-commercial.PNG class="cvrf-no-commercial-icon"></span><span>` + message + `</span></div>`).appendTo(dRestrictionContainer);
					}
					//Append Public Comment data to Public Comment Tab Body
					if (restriction.PUBLIC_COMMENT != null && String(restriction.PUBLIC_COMMENT).trim() !== "" && String(restriction.PUBLIC_COMMENT).trim().toLowerCase() !== "null") {
						if (restriction.RESTRICTION_TYPE != "INFO") {
							publicCommentCount += 1;
							var pubCommentContainer = $('<div class="public-comment-container"></div>').appendTo(notesBody);

							if (restriction.RESTRICTION_TYPE == "VERTICAL") {
								$(`<div class="public-comment">${"Lane " + restriction.RESTRICTION_LANE_NUMBER + " - " + urlify(restriction.PUBLIC_COMMENT)}</div>`).appendTo(pubCommentContainer);
							} else {
								$(`<div class="public-comment">${urlify(restriction.PUBLIC_COMMENT)}</div>`).appendTo(pubCommentContainer);
							}
						}
					}
					if (restriction.INTERNAL_COMMENT != null && String(restriction.INTERNAL_COMMENT).trim() !== "" && String(restriction.INTERNAL_COMMENT).trim().toLowerCase() !== "null") {
						if (restriction.RESTRICTION_TYPE != "INFO") {
							internalCommentCount += 1;
							var internalCommentContainer = $('<div class="internal-comment-container"></div>').appendTo(internalNotesBody);

							if (restriction.RESTRICTION_TYPE == "VERTICAL") {
								$(`<div class="public-comment">${"Lane " + restriction.RESTRICTION_LANE_NUMBER + " - " + urlify(restriction.INTERNAL_COMMENT)}</div>`).appendTo(internalCommentContainer);
							} else {
								$(`<div class="public-comment">${urlify(restriction.INTERNAL_COMMENT)}</div>`).appendTo(internalCommentContainer);
							}
						}
					}
				}
			});

			if (roadwayWidthRestrictionValue != null) {
				$(roadwayWidthValue).text(roadwayWidthRestrictionValue);
				$(roadwayWidthValue).toggleClass("cvrf-limit-value--fail", roadwayWidthRestrictionFail);
				$(roadwayWidthValue).toggleClass("cvrf-limit-value--caution", roadwayWidthRestrictionCaution && !roadwayWidthRestrictionFail);
			}

			if (lengthRestrictionValue != null) {
				$(lengthFallbackValue).text(lengthRestrictionValue);
				$(lengthFallbackValue).toggleClass("cvrf-limit-value--fail", lengthRestrictionFail);
				$(lengthFallbackValue).toggleClass("cvrf-limit-value--caution", lengthRestrictionCaution && !lengthRestrictionFail);
			}

			$(lengthTitleFailIcon).toggle(lengthRestrictionFail);
			$(widthTitleFailIcon).toggle(roadwayWidthRestrictionFail);
			$(weightTitleFailIcon).toggle(weightRestrictionFail);

			//Hide width restrction element if no restrctions are found
			if (hRestrictionCount == 0) {
				$(widthSection).hide();
			}
			// Hide weight restrction element if no restrctions are found
			if (wRestrictionCount == 0) {
				$(weightRestrictionContainer).hide();
			}
			// Hide length restrction element if no restrctions are found
			if (lRestrictionCount == 0) {
				$(lengthSection).hide();
			}

			if (hRestrictionCount == 0 && lRestrictionCount == 0) {
				$(sizeRestrictionContainer).hide();
			}

			//If vertical restriction count is 0, build new lane elements based on lane count from ITN
			if (vRestrictionCount == 0) {
				for (var i = 0; i < location.LANE_COUNT; i++) {
					var laneNumber = i + 1;
					if (i > 0) {
						$(`<div class="cvrf-lane-divider">
							<div class="cvrf-lane-divider-track">
								<div class="cvrf-lane-divider-center"></div>
							</div>
						</div>`).appendTo(lanes);
					}
					var lane = $(`<div id="${laneNumber}" class="card cvrf-lane-card"></div>`).appendTo(lanes);
					$(`<div class="cvrf-lane-label">LANE ${laneNumber}</div>`).appendTo(lane);
					var clearLaneBody = $(`<div class="cvrf-lane-body"></div>`).appendTo(lane);
					var clearLaneDirectionMarkup = app.plugins.CVRestrictionFinder.getLaneTypeDirectionMarkup("T", locationTravelDirection);
					$(`<div class="cvrf-lane-direction">${clearLaneDirectionMarkup}</div>`).appendTo(clearLaneBody);
					var clearIcon = $(`
	<div class="cvrf-lane-clear-icon">
		<span class="cvrf-lane-status-icon">
			<img src="application/plugins/CVRestrictionFinder/img/route-restriction-pass.png" style="width: 30px;" />
		</span>
	</div>
`).appendTo(clearLaneBody);
					$(`<div class="cvrf-lane-caption">Max Height</div>`).appendTo(clearLaneBody);
					$(`<div class="cvrf-lane-clear-value">CLEAR</div>`).appendTo(clearLaneBody);
				}
			}

			//Append badges to nav-items if >0

			if (publicCommentCount > 0) {
				$("#navItem-notes" + location.LOCATION_ID).append($(`<sup><span class="badge bg-danger">` + publicCommentCount + `</span></sup>`));
			}
			if (internalCommentCount > 0) {
				$("#navItem-internalNotes" + location.LOCATION_ID).append($(`<sup><span class="badge bg-danger">` + internalCommentCount + `</span></sup>`));
			}
			if (alertCount > 0) {
				$("#navItem-alerts" + location.LOCATION_ID).append($(`<sup><span class="badge bg-danger">` + alertCount + `</span></sup>`));
			}
			if (failedWeightRestrictionCount > 0) {
				$("#navItem-restrictionBody" + location.LOCATION_ID).append($(`<sup><span class="badge bg-danger">` + failedWeightRestrictionCount + `</span></sup>`));
			}
			if (failedRestrictionCount > 0) {
				$("#navItem-restrictionBody" + location.LOCATION_ID).append($(`<sup><span class="badge bg-danger">` + failedRestrictionCount + `</span></sup>`));
			}
		});

		//run restrictionOverride if active
		if ($("#rf2-override-restrictions-btn").hasClass("active")) {
			app.plugins.CVRestrictionFinder.overrideRestrictions();
		}
	}

	/**
	 * Function: getSummaryRouteLocations
	 * @param () none
	 * @returns (array) locations on the active route
	 */
	getSummaryRouteLocations() {
		var activeTlids = [];
		var routeData = [];

		if ($("#cvrf-toggle-permittable-route-switch").is(":checked")) {
			routeData = Array.isArray(this.permittableRoute) ? this.permittableRoute : [];
		} else {
			routeData = Array.isArray(this.primaryRoute) ? this.primaryRoute : [];
		}

		if (routeData.length > 0 && routeData[0] && routeData[0].tlids) {
			activeTlids = routeData[0].tlids;
		}

		if (!Array.isArray(activeTlids) || activeTlids.length === 0) {
			return [];
		}

		var routeLocations = [];
		$.each(Array.isArray(this.routeRestrictions) ? this.routeRestrictions : [], function (index, location) {
			if (activeTlids.includes(location.NETWORK_SEGMENT_ID)) {
				routeLocations.push(location);
			}
		});

		return routeLocations;
	}

	/**
	 * Function: getLaneTypeDirectionMarkup
	 * @param (string) laneType
	 * @param (string) laneDirectionCode
	 * @returns (string) HTML for lane type direction indicator
	 */
	getLaneTypeDirectionMarkup(laneType, laneDirectionCode) {
		switch (laneType) {
			case "RA":
				return '<img class="cvrf-lane-type-icon" src="application/plugins/CVRestrictionFinder/img/arrow-right-acceleration.png" alt="Right acceleration lane">';
			case "RDRT":
				return '<img class="cvrf-lane-type-icon" src="application/plugins/CVRestrictionFinder/img/arrow-right-deceleration.png" alt="Right deceleration lane">';
			case "LA":
				return '<img class="cvrf-lane-type-icon" src="application/plugins/CVRestrictionFinder/img/arrow-right-acceleration.png" alt="Left acceleration lane">';
			case "LT":
				return '<img class="cvrf-lane-type-icon" src="application/plugins/CVRestrictionFinder/img/leftturn.png" alt="Left turn lane">';
			case "T":
			case null:
			case undefined:
			default:
				return '<span class="oi oi-arrow-top cvrf-lane-direction-arrow" aria-hidden="true"></span>';
		}
	}

	/**
	 * Function: getDirectionCodeFromRouteDirection
	 * @param (string) routeDirection
	 * @returns (string) direction code
	 */
	getDirectionCodeFromRouteDirection(routeDirection) {
		switch (routeDirection) {
			case "North":
				return "N";
			case "South":
				return "S";
			case "East":
				return "E";
			case "West":
				return "W";
			default:
				return null;
		}
	}

	/**
	 * Function: doesRestrictionMatchRouteDirection
	 * @param (object) location
	 * @param (object) restriction
	 * @returns (boolean) if restriction applies to route direction
	 */
	doesRestrictionMatchRouteDirection(location, restriction) {
		if (!restriction) return false;

		var restrictionDirection = restriction.RESTRICTION_DIRECTION;
		if (!restrictionDirection || restrictionDirection === "B") {
			return true;
		}

		var routeDirection = location.ROUTE_TRAVEL_DIRECTION || location.TRAVEL_DIRECTION;
		if (!routeDirection) {
			return true;
		}

		var directionCode = this.getDirectionCodeFromRouteDirection(routeDirection);
		if (!directionCode) {
			return true;
		}

		return restrictionDirection === directionCode;
	}

	/**
	 * Function: getLowestRestrictionOnRoute
	 * @param (array) routeLocations
	 * @param (string) restrictionType
	 * @returns (object) value and label
	 */
	getLowestRestrictionOnRoute(routeLocations, restrictionType) {
		var lowestValue = null;
		var lowestLocationLabel = "";

		$.each(routeLocations, function (index, location) {
			if (!location.DATA || !Array.isArray(location.DATA)) return;

			$.each(location.DATA, function (i, restriction) {
				if (restriction.RESTRICTION_TYPE !== restrictionType) return;
				if (!app.plugins.CVRestrictionFinder.doesRestrictionMatchRouteDirection(location, restriction)) return;

				var value = Number(restriction.RESTRICTION_VALUE);
				if (isNaN(value)) return;

				if (lowestValue == null || value < lowestValue) {
					lowestValue = value;
					lowestLocationLabel = location.FEATURE_NAME || location.LOCATION_ROAD_NAME || "Location #" + location.LOCATION_ID;
				}
			});
		});

		return {
			value: lowestValue,
			label: lowestLocationLabel,
		};
	}

	/**
	 * Function: updateSummary
	 * @param () none
	 * @returns () nothing
	 * Function that shows/hides the route summary
	 */
	updateSummary() {
		if ($("#cvrf-dwindow").length) {
			this.directions();
		}

		// Replace values in the route summary section
		var totalRouteRestrictions = app.plugins.CVRestrictionFinder.failedRestrictionCount;
		$("#cvrf-total-restrictions-summary-text").text(totalRouteRestrictions);

		// Remove duplicate locations when multiple alerts are set on commercial vehicle closures
		var alertRestrictions = [];
		$.each(app.plugins.CVRestrictionFinder.informationRestrictions, function (index, data) {
			const objectExists = alertRestrictions.some((obj) => obj.LOCATION_ID === data.LOCATION_ID);
			if (!objectExists) {
				alertRestrictions.push(data);
			}
		});

		//If permittable route is on, use its direction data
		var summaryStatistics = this.primaryRouteSummaryStatistics;

		if ($("#cvrf-toggle-permittable-route-switch").is(":checked")) {
			summaryStatistics = this.permittableRouteSummaryStatistics;
		}
		var totalInfoRestrictions = alertRestrictions.length;
		$("#cvrf-total-alert-summary-text").text(totalInfoRestrictions);

		$("#cvrf-total-restrictions-temporary-summary-text").text(app.plugins.CVRestrictionFinder.tempRestrictionCount);

		var totalCautionRestrictions = app.plugins.CVRestrictionFinder.cautionRestrictionCount;
		var totalWarningRestrictions = totalCautionRestrictions + totalInfoRestrictions;
		$("#cvrf-total-restrictions-caution-summary-text").text(totalCautionRestrictions);

		// Build structure-level stats from restrictions that intersect the active route
		var routeLocations = this.getSummaryRouteLocations();
		var uniqueLocationsById = {};
		$.each(routeLocations, function (index, location) {
			uniqueLocationsById[location.LOCATION_ID] = location;
		});

		var uniqueLocations = Object.values(uniqueLocationsById);
		var totalStructures = uniqueLocations.length;
		var criticalLocationCount = 0;
		var warningLocationCount = 0;

		$.each(uniqueLocations, function (index, location) {
			if (location.STATUS === "Fail") {
				criticalLocationCount++;
			} else if (location.STATUS === "Caution") {
				warningLocationCount++;
			}
		});

		var passLocationCount = Math.max(totalStructures - criticalLocationCount - warningLocationCount, 0);

		$("#cvrf-summary-structures-count").text(totalStructures);
		$("#cvrf-summary-pass-count").text(passLocationCount);

		// Passability status card
		var healthCard = $("#cvrf-summary-health-card");
		var healthIcon = $("#cvrf-summary-health-icon");
		healthCard.removeClass("cvrf-health-success cvrf-health-warning cvrf-health-danger");

		if (totalRouteRestrictions > 0) {
			healthCard.addClass("cvrf-health-danger");
			healthIcon.html("<span class='oi oi-ban'></span>");
			$("#cvrf-summary-passability-title").text("Route Risk Present");
			$("#cvrf-summary-passability-subtitle").text("critical restrictions on route");
			$("#cvrf-summary-bar-icon").css("background", "#dc2626").html("<span class='oi oi-ban' style='color:#fff; font-size:11px;'></span>");
			$("#cvrf-summary-bar-title").text("Route Risk Present");
		} else if (totalCautionRestrictions > 0) {
			healthCard.addClass("cvrf-health-warning");
			healthIcon.html("<span class='oi oi-warning'></span>");
			$("#cvrf-summary-passability-title").text("No Restrictions Found");
			$("#cvrf-summary-passability-subtitle").text("with caution");
			$("#cvrf-summary-bar-icon").css("background", "#ca8a04").html("<span class='oi oi-warning' style='color:#fff; font-size:11px;'></span>");
			$("#cvrf-summary-bar-title").text("No Restrictions Found");
		} else {
			healthCard.addClass("cvrf-health-success");
			healthIcon.html("<span class='oi oi-check'></span>");
			$("#cvrf-summary-passability-title").text("No Restrictions Found");
			$("#cvrf-summary-passability-subtitle").text("all checks passing");
			$("#cvrf-summary-bar-icon").css("background", "#16a34a").html("<span class='oi oi-check' style='color:#fff; font-size:11px;'></span>");
			$("#cvrf-summary-bar-title").text("No Restrictions Found");
		}
		$("#cvrf-summary-passability-counts").text(totalRouteRestrictions + " Critical · " + totalWarningRestrictions + " Warnings");
		$("#cvrf-summary-bar-counts").text(totalRouteRestrictions + " Critical · " + totalWarningRestrictions + " Warnings");

		var loadHeight = Number($("#cvrf-height-input").val());
		var loadWidth = Number($("#cvrf-width-input").val());
		var loadLength = Number($("#cvrf-length-input").val());
		var loadWeight = Number($("#cvrf-weight-input").val());
		var loadWeight1AXLE = Number($("#cvrf-weight-SA-input").val());
		var loadWeight2AXLE = Number($("#cvrf-weight-TanA-input").val());
		var loadWeight3AXLE = Number($("#cvrf-weight-TriA-input").val());

		var lowestClearance = this.getLowestRestrictionOnRoute(routeLocations, "VERTICAL");
		var lowestWidth = this.getLowestRestrictionOnRoute(routeLocations, "HORIZONTAL");
		var lowestLength = this.getLowestRestrictionOnRoute(routeLocations, "LENGTH");
		var lowestWeight = this.getLowestRestrictionOnRoute(routeLocations, "WEIGHT-GVW");
		var lowestWeightSingle = this.getLowestRestrictionOnRoute(routeLocations, "WEIGHT-1AXLE");
		var lowestWeightTandem = this.getLowestRestrictionOnRoute(routeLocations, "WEIGHT-2AXLE");
		var lowestWeightTridem = this.getLowestRestrictionOnRoute(routeLocations, "WEIGHT-3AXLE");

		var setCheckCardStatus = function (statusElement, isPass) {
			statusElement.removeClass("cvrf-status-pass cvrf-status-fail cvrf-status-na");
			if (isPass == null) {
				statusElement.addClass("cvrf-status-na").text("Status: N/A");
			} else if (isPass) {
				statusElement.addClass("cvrf-status-pass").text("Status: PASS");
			} else {
				statusElement.addClass("cvrf-status-fail").text("Status: FAIL");
			}
		};

		var updateCheckCard = function (cardPrefix, lowestData, requiredValue, unitLabel, decimals, useGrouping) {
			var valueElement = $("#cvrf-summary-" + cardPrefix + "-value");
			var requiredElement = $("#cvrf-summary-" + cardPrefix + "-required");
			var statusElement = $("#cvrf-summary-" + cardPrefix + "-status");

			if (lowestData.value == null) {
				valueElement.text("--");
				requiredElement.text("Required: --");
				setCheckCardStatus(statusElement, null);
				return;
			}

			var formattedValue;
			if (useGrouping) {
				formattedValue = Number(lowestData.value).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
			} else {
				formattedValue = Number(lowestData.value).toFixed(decimals);
			}

			valueElement.text(formattedValue + " " + unitLabel);
			requiredElement.text("Required: " + Number(requiredValue).toFixed(decimals) + " " + unitLabel);

			if (requiredValue > 0) {
				setCheckCardStatus(statusElement, lowestData.value >= requiredValue);
			} else {
				setCheckCardStatus(statusElement, null);
			}
		};

		var updateWeightTypeRow = function (rowPrefix, lowestData, requiredValue) {
			var rowValueElement = $("#cvrf-summary-weight-" + rowPrefix + "-row-value");
			var rowStatusElement = $("#cvrf-summary-weight-" + rowPrefix + "-row-status");

			rowStatusElement.removeClass("cvrf-status-pass cvrf-status-fail cvrf-status-na");

			if (lowestData.value == null) {
				rowValueElement.text("--");
				rowStatusElement.addClass("cvrf-status-na").text("N/A");
				return;
			}

			rowValueElement.text(Number(lowestData.value).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + " kg");

			if (requiredValue > 0) {
				if (lowestData.value >= requiredValue) {
					rowStatusElement.addClass("cvrf-status-pass").text("PASS");
				} else {
					rowStatusElement.addClass("cvrf-status-fail").text("FAIL");
				}
			} else {
				rowStatusElement.addClass("cvrf-status-na").text("N/A");
			}
		};

		if (lowestClearance.value == null) {
			$("#cvrf-summary-lowest-clearance-value").text("--").removeClass("cvrf-value-fail");
			$("#cvrf-summary-lowest-clearance-context").text("No active structures");
			$("#cvrf-summary-lowest-clearance-margin").text("Safety Margin: --");
		} else {
			var clearanceText = Number(lowestClearance.value).toFixed(2) + " m";
			var clearanceMargin = Number(lowestClearance.value) - loadHeight;
			$("#cvrf-summary-lowest-clearance-value").text(clearanceText);
			$("#cvrf-summary-lowest-clearance-context").text("at " + lowestClearance.label);
			$("#cvrf-summary-lowest-clearance-margin").text("Safety Margin: " + clearanceMargin.toFixed(2) + " m");

			if (loadHeight > 0 && clearanceMargin < 0) {
				$("#cvrf-summary-lowest-clearance-value").addClass("cvrf-value-fail");
			} else {
				$("#cvrf-summary-lowest-clearance-value").removeClass("cvrf-value-fail");
			}
		}

		updateCheckCard("width-check", lowestWidth, loadWidth, "m", 1, false);
		updateCheckCard("length-check", lowestLength, loadLength, "m", 1, false);
		updateCheckCard("weight-check", lowestWeight, loadWeight, "kg", 0, true);

		//Show if type is in showRestrictionType
		if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-GVW")) {
			updateWeightTypeRow("gvw", lowestWeight, loadWeight);
			$("#cvrf-summary-weight-row-gvw").show();
		}
		if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-1AXLE")) {
			updateWeightTypeRow("single", lowestWeightSingle, loadWeight1AXLE);
			$("#cvrf-summary-weight-row-single").show();
		}
		if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-2AXLE")) {
			updateWeightTypeRow("tandem", lowestWeightTandem, loadWeight2AXLE);
			$("#cvrf-summary-weight-row-tandem").show();
		}
		if (app.plugins.CVRestrictionFinder.showRestrictionType.includes("WEIGHT-3AXLE")) {
			updateWeightTypeRow("tridem", lowestWeightTridem, loadWeight3AXLE);
			$("#cvrf-summary-weight-row-tridem").show();
		}

		if (summaryStatistics.moti_Distance != null) {
			var totalMOTTDistance = "" + Number(summaryStatistics.moti_Distance).toFixed(0) + " km";
			$("#cvrf-distance-summary-MOTT").text(totalMOTTDistance);
		}

		if (summaryStatistics.fed_Distance != null) {
			var totalFedDistance = "" + Number(summaryStatistics.fed_Distance).toFixed(0) + " km";
			$("#cvrf-distance-summary-Fed").text(totalFedDistance);
		}

		if (summaryStatistics.local_Road != null) {
			var totalLocalDistance = "" + Number(summaryStatistics.local_Road).toFixed(0) + " km";
			$("#cvrf-distance-summary-Local").text(totalLocalDistance);
		}

		if (summaryStatistics.ferry != null) {
			var totalFerryDistance = "" + Number(summaryStatistics.ferry).toFixed(0) + " km";
			$("#cvrf-distance-summary-ferry").text(totalFerryDistance);
		}
		if (summaryStatistics.routeDistance != null) {
			var totalRouteDistance = summaryStatistics.routeDistance;
			$("#cvrf-distance-jurisdiction-header-total-value").text(totalRouteDistance);
		}
		this.updateDistanceAccordionHeader();

		// Permittable Distance component (MOTT + Federal, excludes Local and Ferry)
		var totalRouteKm = summaryStatistics.routeDistance != null ? parseFloat(summaryStatistics.routeDistance) : null;
		var motiKm = summaryStatistics.moti_Distance != null ? Number(summaryStatistics.moti_Distance) : null;
		var fedKm = summaryStatistics.fed_Distance != null ? Number(summaryStatistics.fed_Distance) : null;

		if (motiKm != null || fedKm != null) {
			var permittableKm = (motiKm || 0) + (fedKm || 0);
			$("#cvrf-permittable-total-distance").text(Math.round(permittableKm) + " km");
			if (totalRouteKm > 0) {
				var permittablePct = Math.round((permittableKm / totalRouteKm) * 100);
				$("#cvrf-permittable-total-pct").text(permittablePct + "% of total route");
				$("#cvrf-permittable-progress-bar")
					.css("width", permittablePct + "%")
					.attr("aria-valuenow", permittablePct);
			} else {
				$("#cvrf-permittable-total-pct").text("-- of total route");
				$("#cvrf-permittable-progress-bar").css("width", "0%").attr("aria-valuenow", 0);
			}
		} else {
			$("#cvrf-permittable-total-distance").text("--");
			$("#cvrf-permittable-total-pct").text("-- of total route");
			$("#cvrf-permittable-progress-bar").css("width", "0%").attr("aria-valuenow", 0);
		}

		// Keep distance summary colors aligned with ownership route styling.
		if ($("#cvrf-showOwnershipRoutes-btn").is(":checked")) {
			$("#cvrf-distance-summary-MOTT").css({ color: "rgba(43, 115, 218)" });
			$("#cvrf-distance-summary-Fed").css({ color: "rgba(235, 45, 55)" });
			$("#cvrf-distance-summary-Local").css({ color: "rgba(50, 205, 50)" });
			$("#cvrf-distance-summary-ferry").css({ color: "rgba(51, 171, 249)" });
		} else {
			$("#cvrf-distance-summary-MOTT").css({ color: "" });
			$("#cvrf-distance-summary-Fed").css({ color: "" });
			$("#cvrf-distance-summary-Local").css({ color: "" });
			$("#cvrf-distance-summary-ferry").css({ color: "" });
		}
	}
	/**
	 * Function: showLocationInGoogleStreetView
	 * @param (integer) locationId
	 * @returns () nothing
	 * Function that show the location in Google StreetView
	 */
	showLocationInGoogleStreetView(locationGeomentry) {
		// Find the location feature within the clustered layers (if it exists)
		var coord = locationGeomentry.coordinates;
		var locationGeometry = ol.proj.transform(coord, "EPSG:3005", "EPSG:4326");
		var locationGeometry = new ol.geom.Point(locationGeometry);
		// Open Streetview based on location
		var streetViewUrl = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + locationGeometry.flatCoordinates[1] + "," + locationGeometry.flatCoordinates[0];
		window.open(streetViewUrl);
	}

	/**
	 * Function: getRouteRestrictions
	 * @param () none
	 * @returns () nothing
	 * Function that sets route restrictions status and generates direction partitions and builds route restriction layers
	 */
	getRouteRestrictions() {
		//var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.CVRestrictionFinder.tabContent)[0]);
		var failedRestrictionsCount = 0;
		var routeRestrctions = [];

		//Function that builds partition array for directions
		function buildPartitionDetails(name, geometry, text, type) {
			var partitionDetails = {
				distance: null,
				heading: null,
				name: name,
				ferry: null,
				truckRoute: null,
				point: [geometry[0], geometry[1]],
				text: text,
				time: null,
				type: type,
			};
			return partitionDetails;
		}

		//Clear restriction layers
		app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().clear();

		//Clear restrictions list
		app.plugins.CVRestrictionFinder.cautionRestrictionCount = 0;
		app.plugins.CVRestrictionFinder.failedRestrictionCount = 0;
		app.plugins.CVRestrictionFinder.tempRestrictionCount = 0;
		$("#restriction-list").empty();

		//Clear restriction location list
		app.plugins.CVRestrictionFinder.restrictionLocationData = [];
		app.plugins.CVRestrictionFinder.informationRestrictions = [];

		//If permittable route is active, run restrictions generation on the tlids from the data
		var TLIDS = app.plugins.CVRestrictionFinder.primaryRoute[0].tlids;
		var routeData = app.plugins.CVRestrictionFinder.primaryRoute[0];

		//Create new directions array from primaryRouteSummaryDirections, this is unedited copy
		var directionData = [];
		$.each(app.plugins.CVRestrictionFinder.primaryRouteSummaryDirections, function (index, sDirections) {
			directionData.push(sDirections);
		});

		//Extract restriction data from global allRestrictions if segment ID match route
		$.each(app.plugins.CVRestrictionFinder.routeRestrictions, function (index, location) {
			if (TLIDS.includes(location.NETWORK_SEGMENT_ID)) {
				var directionGeometry = ol.proj.transform(location.GEOMETRY.coordinates, "EPSG:3005", "EPSG:4326");
				var locationStatus = location.STATUS;
				var featureName = location.FEATURE_NAME;
				var infoComment;
				var tlidObject = app.plugins.CVRestrictionFinder.tlidSegments.find((obj) => obj.properties.TRANSPORT_LINE_ID === location.NETWORK_SEGMENT_ID);
				if (!tlidObject) {
					return; // Skip this iteration if no matching TLID object is found
				}
				location["SegmentData"] = tlidObject;
				location["LANE_COUNT"] = tlidObject.properties.RIGHT_NUMBER_OF_LANES;
				var networkSegmentDirection;
				var segmentData = location.SegmentData;
				var routeAzmithDirection = app.plugins.CVRestrictionFinder.getrouteAzimuth(segmentData);
				networkSegmentDirection = routeAzmithDirection.charAt(0);
				location["ROUTE_TRAVEL_DIRECTION"] = routeAzmithDirection;
				var infoRestrctionCount = 0;
				var restrctionCount = 0;

				//Pass counts of temporary locations to global variable
				if (location.TEMPORARY && location.STATUS == "Fail") {
					app.plugins.CVRestrictionFinder.tempRestrictionCount += 1; //Add to global count for summary page
				}

				$.each(location.DATA, function (index, restriction) {
					//Loop over each restriction and only use if direction is both and travel direction matches network segment direction
					var restrictionTravelDirection = restriction.RESTRICTION_DIRECTION;
					if (restrictionTravelDirection == "B" || restrictionTravelDirection == networkSegmentDirection) {
						if (restriction.RESTRICTION_TYPE == "INFO") {
							((infoRestrctionCount += 1), (infoComment = restriction.PUBLIC_COMMENT), app.plugins.CVRestrictionFinder.informationRestrictions.push(location));
						}
						if (restriction.RESTRICTION_TYPE == "NCV") {
							app.plugins.CVRestrictionFinder.informationRestrictions.push(location);
						}
						if (restriction.RESTRICTION_STATUS == "Fail") {
							app.plugins.CVRestrictionFinder.failedRestrictionCount += 1; //Add to global count for summary page
							restrctionCount += 1;
							failedRestrictionsCount += 1;
						}
					}
				});
				//If info restriction is found, add feature and append info partition to directions array
				if (infoRestrctionCount > 0) {
					app.plugins.CVRestrictionFinder.addRouteRestrictionLayerFeatures(location, "INFO", locationStatus);
					var partitionDetails = buildPartitionDetails(featureName, directionGeometry, infoComment, "Info");
					routeRestrctions.push(location);
					directionData.push(partitionDetails);
				}
				//If restrictions are found, add feature and append directions based on status of caution and failed
				if (restrctionCount > 0) {
					switch (location.STATUS) {
						case "Caution":
							app.plugins.CVRestrictionFinder.cautionRestrictionCount += 1; //Add to global count for summary page
							var text = "Caution, route is partially restricted at " + location.FEATURE_NAME;
							var partitionDetails = buildPartitionDetails(featureName, directionGeometry, text, "Caution");
							app.plugins.CVRestrictionFinder.addRouteRestrictionLayerFeatures(location, "RESTRICTION", locationStatus);
							routeRestrctions.push(location);
							directionData.push(partitionDetails);
							break;
						case "Fail":
							var text = "Route is restricted at " + location.FEATURE_NAME;
							var partitionDetails = buildPartitionDetails(featureName, directionGeometry, text, "Failed");
							app.plugins.CVRestrictionFinder.addRouteRestrictionLayerFeatures(location, "RESTRICTION", locationStatus);
							routeRestrctions.push(location);
							directionData.push(partitionDetails);
							break;
					}
				}
			}
		});

		//if restrctions are present along route, change route style to hashed red
		if (failedRestrictionsCount > 0) {
			app.plugins.CVRestrictionFinder.routePathLayer.setStyle(app.plugins.CVRestrictionFinder.restrictedRouteStyle);
		} else {
			app.plugins.CVRestrictionFinder.routePathLayer.setStyle(app.plugins.CVRestrictionFinder.primaryRouteStyle);
		}

		// Get the coordinate pairs from route
		var routePoints = [];
		$.each(routeData.route, function (index, routeCoordinate) {
			routePoints.push(turf.point(routeCoordinate));
		});
		var routePointsFC = turf.featureCollection(routePoints);
		//Add restrictiond details to directions
		//Sort directions with restrictions along route
		$.each(directionData, function (index, direction) {
			var directionPoint = turf.point(direction.point);
			var nearestRoutePoint = turf.nearest(directionPoint, routePointsFC); // turf operations must be done in 4326
			directionData[index].sortOrder = nearestRoutePoint.properties.featureIndex;
		});
		// Sort the restricted directions based on sortOrder
		directionData.sort(function (a, b) {
			var a1 = a.sortOrder,
				b1 = b.sortOrder;
			if (a1 == b1) return 0;
			return a1 > b1 ? 1 : -1;
		});

		//Overwrite travelDirections with new object
		app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.travelDirections = directionData;
		app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.travelDirectionsNoBridge = null;

		// // Update summary
		app.plugins.CVRestrictionFinder.updateSummary();

		//For each direction coordinate, find closest point along route
		$.each(routeRestrctions, function (index, direction) {
			var directionGeometry = ol.proj.transform(direction.GEOMETRY.coordinates, "EPSG:3005", "EPSG:4326");
			var directionPoint = turf.point(directionGeometry);
			var nearestRoutePoint = turf.nearest(directionPoint, routePointsFC); // turf operations must be done in 4326
			routeRestrctions[index].sortOrder = nearestRoutePoint.properties.featureIndex;
		});
		// Sort the directions based on sortOrder
		routeRestrctions.sort(function (a, b) {
			var a1 = a.sortOrder,
				b1 = b.sortOrder;
			if (a1 == b1) return 0;
			return a1 > b1 ? 1 : -1;
		});

		//Remove duplicates from routeRestrictions before passing into generateRestrictionList Function
		var routeRestrctionsList = [];
		$.each(routeRestrctions, function (index, location) {
			if (routeRestrctionsList.includes(location) == false) {
				routeRestrctionsList.push(location);
			}
		});
		//Runs function to generate restriction details cards
		app.plugins.CVRestrictionFinder.generateRestrictionList(routeRestrctionsList);

		//Rerun Show Conflicting Restrictions if active
		if ($("#cvrf-override-restrictions-btn").hasClass("active")) {
			app.plugins.CVRestrictionFinder.overrideRestrictions();
		}
	}

	/**
	 * Function: getTLIDData
	 * @param () none
	 * @returns () nothing
	 * Function that requests TLID segment data from GeoBC webservices via the RDM API
	 */
	getTLIDData(TLIDS, callback) {
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.CVRestrictionFinder.tabContent)[0]);
		var attempts = 1;
		function requestRoadData() {
			var url = returnEnvironmentUrl(app.plugins.CVRestrictionFinder.pcfg.rdmApiEndPoint) + "/roads";
			$.ajax({
				type: "POST",
				url: url,
				dataType: "json",
				data: {
					road_id_list: TLIDS.join(","),
				},
				xhrFields: {
					withCredentials: true,
				},
			})
				.done(function (data) {
					callback(data);
					spinner.stop();
				})
				.fail(function (jqxhr, settings, exception) {
					//Try to access the web service 3 times, if not successful show error to user. This is to capture random errors with the ITN web service not "Waking Up"
					if (attempts == 3) {
						var userMessage = "There was an error getting road data from the ITN Web Service, Please restart application and try again. If error continues, please contract a IMB Spatial Team Member.";
						var error = "Error getting TLID data (" + jqxhr.responseText + ")";
						showModalDialog("Error", userMessage, "lg", false);
						logger("ERROR", error);
						spinner.stop();
					}
					if (attempts < 3) {
						attempts++;
						requestRoadData();
					}
				});
		}
		requestRoadData();
	}

	/**
	 * Function: reverseRoute
	 * @param () none
	 * @returns () nothing
	 * Function that reverse the route (if possible)
	 */
	reverseRoute() {
		// Define the array that will house the route point data
		var routePointData = [];
		// Loop through the existing location inputs (route points)
		$("#simple-router-form")
			.find(".cvrf-location-input")
			.each(function (index) {
				// Process location input if coords are valid
				if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
					// Create a location input object and populate it
					var inputLocation = new Object();
					inputLocation.longitude = $(this).attr("longitude");
					inputLocation.latitude = $(this).attr("latitude");
					inputLocation.text = $(this).val();
					// Add the location input object to the route point array
					routePointData.push(inputLocation);
					// Remove any route points that have invalid coordinates
				} else {
					if ($(this).parent().hasClass("cvrf-route-point")) $(this).parent().remove();
				}
			});
		// Reverse the route point data array
		var routePointDataReversed = routePointData.reverse();
		// Loop through the existing location inputs (route points) and add the reverse route point data
		$("#simple-router-form")
			.find(".cvrf-location-input")
			.each(function (index) {
				// Get the corresponding route point object
				var inputLocation = routePointDataReversed[index];
				// Set the input location attributes
				$(this).attr("longitude", inputLocation.longitude);
				$(this).attr("latitude", inputLocation.latitude);
				$(this).val(inputLocation.text);
			});
		// Re-run the Route
		//If Permittable Route is present, rerun using permittable route, else use find Route Function
		if (app.plugins.CVRestrictionFinder.permittableRouteLayer.length > 0) {
			app.plugins.CVRestrictionFinder.findPermittableRoute();
		} else {
			app.plugins.CVRestrictionFinder.findRoute();
		}
	}

	/**
	 * Function: updateRoutePointsOnMap
	 * @param () none
	 * @returns () nothing
	 * Function that shows valid route points on the map
	 */
	updateRoutePointsOnMap() {
		// Clear existing route points
		app.plugins.CVRestrictionFinder.routePointsLayer.getSource().clear();
		// Determine what the index is of the first and last valid route points
		var firstRoutePointIndex;
		var lastRoutePointIndex;
		$("#simple-router-form")
			.find(".cvrf-location-input")
			.each(function (routePointIndex, inputElement) {
				if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
					if (firstRoutePointIndex == null) firstRoutePointIndex = routePointIndex;
					lastRoutePointIndex = routePointIndex;
				}
			});
		// Add the valid route points to the route points layer
		$("#simple-router-form")
			.find(".cvrf-location-input")
			.each(function (routePointIndex, inputElement) {
				// Remove the color from the map marker
				$(inputElement).parent().find(".oi-map-marker").removeClass("text-success text-primary text-danger");

				// Only process valid route points
				if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
					// Build a feature from the route point
					var pointGeometry = new ol.geom.Point([$(this).attr("longitude"), $(this).attr("latitude")]);
					var pointGeometryInMapProjection = pointGeometry.transform("EPSG:4326", app.map.getView().getProjection());
					var pointFeature = new ol.Feature({
						geometry: pointGeometryInMapProjection,
					});
					// Determine which point style to apply
					switch (routePointIndex) {
						case firstRoutePointIndex:
							pointFeature.set("pointStyle", "start");
							$(inputElement).parent().find(".oi-map-marker").addClass("text-success");
							break;
						case lastRoutePointIndex:
							pointFeature.set("pointStyle", "end");
							$(inputElement).parent().find(".oi-map-marker").addClass("text-danger");
							break;
						default:
							pointFeature.set("pointStyle", "waypoint");
							$(inputElement).parent().find(".oi-map-marker").addClass("text-primary");
					}

					// Set a few point properties (for use in misc functions)
					pointFeature.set("routePathGhostLayer", true);
					pointFeature.set("routePointId", $(this).attr("id"));

					// Add the styled feature to the points layer
					app.plugins.CVRestrictionFinder.routePointsLayer.getSource().addFeature(pointFeature);
				}
			});
	}

	/**
	 * Function:get Route Azimuth
	 * @param () none
	 * @returns () nothing
	 * Function opens a multifloating window to display all conflicting restrictions on the route
	 */
	getrouteAzimuth(segmentData) {
		var line = turf.lineString(app.plugins.CVRestrictionFinder.primaryRoute[0].route);
		var road = segmentData;
		var olFeature4326 = convertToOpenLayersFeature("GeoJSON", road);
		var TLID_start = olFeature4326.getGeometry().getCoordinates()[0];
		var TLID_end = olFeature4326.getGeometry().getCoordinates()[olFeature4326.getGeometry().getCoordinates().length - 1];
		var TLID_startPoint = turf.point([TLID_start[0], TLID_start[1]]);
		var TLID_endPoint = turf.point([TLID_end[0], TLID_end[1]]);
		var TLID_startPoint_snapped = turf.nearestPointOnLine(line, TLID_startPoint, { units: "kilometers" });
		var TLID_endPoint_snapped = turf.nearestPointOnLine(line, TLID_endPoint, {
			units: "kilometers",
		});
		var TLID_startDistance = Math.abs(TLID_startPoint_snapped.properties.location);
		var TLID_endDistance = Math.abs(TLID_endPoint_snapped.properties.location);
		// Calculate the azimuth between the start and end nodes
		var bearing = turf.bearing(TLID_startPoint, TLID_endPoint);
		//var azimuth = turf.bearingToAzimuth(bearing);
		var cDirection;
		var azimuth;
		if (TLID_endDistance > TLID_startDistance) {
			azimuth = turf.bearingToAzimuth(bearing);
		} else {
			if (turf.bearingToAzimuth(bearing) <= 180) {
				azimuth = turf.bearingToAzimuth(bearing) + 180;
			} else {
				azimuth = turf.bearingToAzimuth(bearing) - 180;
			}
		}
		if (azimuth >= 0 && azimuth < 45) {
			cDirection = "North";
		} else if (azimuth >= 45 && azimuth < 135) {
			cDirection = "East";
		} else if (azimuth >= 135 && azimuth < 225) {
			cDirection = "South";
		} else if (azimuth >= 225 && azimuth < 315) {
			cDirection = "West";
		} else if (azimuth >= 315 && azimuth <= 360) {
			cDirection = "North";
		}
		var routeDirection = cDirection;
		return routeDirection;
	}

	/**
	 * Function: search
	 * @param (string) request
	 * @param (function) callback
	 * @param (array) options
	 * @returns (array) results
	 * Function that executes the search (may use several providers)
	 */
	search(request, callback, options) {
		// Setup variables
		var completeResultsList = [];
		var providersToSearchCount = 0;
		var providerSearchCompletedCount = 0;

		// Define the callback function that will handle all of the search results
		var overallResultsAggregator = function (list) {
			// Merge result to master list
			$.merge(completeResultsList, list);

			// Increment the completion count
			providerSearchCompletedCount++;

			// Return complete list if all providers have completed
			if (providerSearchCompletedCount >= providersToSearchCount) {
				callback(completeResultsList);
			}
		};

		// Search for a "coordinate pattern" within user input
		var outputSRS = app.map.getView().getProjection().getCode().split(":")[1];
		var location = convertStringToCoordinate(request.term, outputSRS);
		if (location.hasOwnProperty("category")) {
			overallResultsAggregator([
				{
					value: request.term,
					category: location.category,
					data: {
						type: "Feature",
						geometry: {
							type: "Point",
							crs: {
								type: "EPSG",
								properties: {
									code: location.epsg,
								},
							},
							coordinates: location.coordinate,
						},
					},
				},
			]);
		} else {
			overallResultsAggregator([]);
		}

		// Search BC GeoCoder if configured
		if (app.plugins.CVRestrictionFinder.pcfg.geoCoderEnabled) {
			providersToSearchCount++;
			app.plugins.CVRestrictionFinder.searchBcGeoCoder(request, overallResultsAggregator, options);
		}

		// Search visible (and configured) layers if configured
		if (app.plugins.CVRestrictionFinder.pcfg.visibleLayerSearchEnabled) {
			providersToSearchCount++;
			app.plugins.CVRestrictionFinder.searchLayers(request, overallResultsAggregator, options);
		}
	}

	/**
	 * Function: clearDBCClosures
	 * @param () none
	 * @returns () nothing
	 * Function that removes all DriveBC closure icons, hover segments and tooltip from the map
	 */
	clearDBCClosures() {
		var self = app.plugins.CVRestrictionFinder;
		// Invalidate any in-flight closure/event requests so they don't re-add icons
		self.dbcClosuresRequestId = (self.dbcClosuresRequestId || 0) + 1;
		self.dbcClosuresLayer.getSource().clear();
		self.dbcClosureEvents = [];
		self.dbcClosureSegmentsCache = {};
		self.showDBCClosureSegments(null);
		$(self.dbcClosureTooltipElement).hide();
	}

	/**
	 * Function: getDBCClosures
	 * @param () none
	 * @returns () nothing
	 * Function that fetches DriveBC closures and displays their geometry on the map in red
	 */
	getDBCClosures() {
		app.plugins.CVRestrictionFinder.clearDBCClosures();
		var requestId = app.plugins.CVRestrictionFinder.dbcClosuresRequestId;
		
		$.ajax({
			url: "api/proxy?src=" + Base64.encode(returnEnvironmentUrl("ride-closures-api")), // proxied to use "caching feature"
			type: "GET",
			dataType: "json",
		})
			.done(function (data) {
				if (requestId !== app.plugins.CVRestrictionFinder.dbcClosuresRequestId) return;
				var closures = Array.isArray(data) ? data : data && data.features ? data.features : [];
				if (!closures.length) return;

				// Collect the unique event URLs referenced by the closures
				var eventUrls = [];
				$.each(closures, function (index, closure) {
					$.each(closure.EVENTS || [], function (i, eventUrl) {
						if (eventUrl && eventUrls.indexOf(eventUrl) === -1) {
							eventUrls.push(eventUrl);
						}
					});
				});

				// Fetch each unique event and extract its point geometry and details
				$.each(eventUrls, function (index, eventUrl) {
					app.plugins.CVRestrictionFinder.getDBCClosureEvent(eventUrl, requestId);
				});
			})
			.fail(function (jqxhr, settings, exception) {
				console.error("Failed to retrieve DriveBC closures", exception);
			});
	}

	/**
	 * Function: getDBCClosureEvent
	 * @param (string) eventUrl
	 * @param (number) requestId (closures request this event belongs to)
	 * @returns () nothing
	 * Function that fetches a single DriveBC event, extracts its point geometry and details,
	 * and adds it to the DriveBC closures layer
	 */
	getDBCClosureEvent(eventUrl, requestId) {
		var eventId = String(eventUrl).replace(/\/+$/, "").split("/").pop();
		var rideApiUrl = (returnEnvironmentUrl("ride-events-api") || "").replace(/\/+$/, "");

		if (!eventId || !rideApiUrl) return;
		var requestUrl = rideApiUrl + "/" + encodeURIComponent(eventId);
		$.ajax({
			// Proxied because the RIDE API does not allow cross-origin browser requests (no CORS headers)
			url: "api/proxy?src=" + Base64.encode(requestUrl),
			type: "GET",
			dataType: "json",
		})
			.done(function (event) {
				if (!event) return;
				if (requestId != null && requestId !== app.plugins.CVRestrictionFinder.dbcClosuresRequestId) return;
				var geometries = event.geometry && Array.isArray(event.geometry.geometries) ? event.geometry.geometries : [];
				var point = null;
				var lineStrings = [];
				$.each(geometries, function (i, geom) {
					if (!geom || !Array.isArray(geom.coordinates)) return;
					if (geom.type === "Point" && !point) point = geom;
					if (geom.type === "LineString" || geom.type === "MultiLineString") lineStrings.push(geom);
				});

				var closureEvent = {
					id: event.id,
					url: eventUrl,
					geometry: point,
					details: event.details || {},
					description: event.description,
					ivr: event.ivr ? String(event.ivr).replace(/\s*(Last update:|Next update:)/g, "\n$1").trim() : "",
					tlids: Array.isArray(event.tlids) ? event.tlids : [],
				};
				app.plugins.CVRestrictionFinder.dbcClosureEvents.push(closureEvent);

				if (!point) return;
				var gjFormat = new ol.format.GeoJSON();
				var readOptions = {
					dataProjection: "EPSG:4326",
					featureProjection: app.map.getView().getProjection(),
				};

				// Store the event's line geometry so it can be shown on hover
				if (lineStrings.length) {
					app.plugins.CVRestrictionFinder.dbcClosureSegmentsCache[closureEvent.id] = $.map(lineStrings, function (lineString) {
						return gjFormat.readFeature({ type: "Feature", geometry: lineString, properties: {} }, readOptions);
					});
				}

				var olFeature = gjFormat.readFeature(
					{
						type: "Feature",
						geometry: point,
						properties: {
							dbcClosureEvent: true,
							eventId: closureEvent.id,
							description: closureEvent.description,
							ivr: closureEvent.ivr,
							details: closureEvent.details,
						},
					},
					readOptions
				);
				app.plugins.CVRestrictionFinder.dbcClosuresLayer.getSource().addFeature(olFeature);
			})
			.fail(function (jqxhr, settings, exception) {
				console.error("Failed to retrieve DriveBC event " + requestUrl, jqxhr.status, exception);
			});
	}

	/**
	 * Function: showDBCClosureSegments
	 * @param (string) eventId (null to clear)
	 * @returns () nothing
	 * Function that displays the hovered DriveBC closure event's line geometry
	 */
	showDBCClosureSegments(eventId) {
		var self = app.plugins.CVRestrictionFinder;
		if (eventId === self.dbcClosureHoveredEventId) return;
		self.dbcClosureHoveredEventId = eventId;
		self.dbcClosureSegmentsLayer.getSource().clear();
		if (!eventId) return;

		var lineFeatures = self.dbcClosureSegmentsCache[eventId];
		if (lineFeatures && lineFeatures.length) {
			self.dbcClosureSegmentsLayer.getSource().addFeatures(lineFeatures);
		}
	}

	/**
	 * Function: searchBcGeoCoder
	 * @param (string) request
	 * @param (function) callback
	 * @param (array) options
	 * @returns (array) results
	 * Function that executes the search agains the BC geoCoder
	 */
	searchBcGeoCoder(request, callback, options) {
		// Get the map's projection
		var outputSRS = app.map.getView().getProjection().getCode().split(":")[1];

		// Define the parameters
		var params = {
			minScore: 50,
			maxResults: app.plugins.CVRestrictionFinder.pcfg.geoCoderMaxResults,
			echo: "false",
			brief: true,
			autoComplete: true,
			//locationDescriptor: "accessPoint", // forces geocoder to snap to road (or with 3 meters)
			snapDistance: 2000,
			outputSRS: outputSRS,
			addressString: request.term,
			apikey: app.plugins.CVRestrictionFinder.pcfg.geoCoderApiKey,
		};
		$.extend(params, options);

		// Query the CSBC GeoCoder
		$.ajax({
			url: returnEnvironmentUrl("bc-geocoder"),
			data: params,
		})
			// Handle a successful result
			.done(function (data) {
				var list = [];
				if (data.features && data.features.length > 0) {
					list = data.features.map(function (item) {
						return {
							value: item.properties.fullAddress,
							category: "BC Places",
							data: item,
						};
					});
				}
				callback(list);
			})

			// Handle a failure
			.fail(function (jqxhr, settings, exception) {
				callback([]);
			});
	}

	/**
	 * Function: searchLayers
	 * @param (string) request
	 * @param (function) callback
	 * @param (array) options
	 * @returns (array) results
	 * Function that executes the search on layers
	 */
	searchLayers(request, callback, options) {
		// Setup variables
		var completeLayerResultsList = [];
		var layersToSearchCount = 0;
		var layerSearchCompletedCount = 0;
		var layerIDsToSearch = [];

		// Define the callback function that will handle all of the layer search results
		var layerResultsAggregator = function (list) {
			// Merge result to master list
			$.merge(completeLayerResultsList, list);

			// Increment the completion count
			layerSearchCompletedCount++;

			// Return complete list if all layers have completed
			if (layerSearchCompletedCount >= layersToSearchCount) {
				callback(completeLayerResultsList);
			}
		};

		// Determine how many layers will be searched
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			// Default is to assume layer type is not searchable
			var layerTypeIsSearchable = false;

			// Vector layers
			if (layer.get("visible") === true && layer.get("title") && layer instanceof ol.layer.Vector) {
				layerTypeIsSearchable = true;
			}

			// WMS layers
			if (layer.get("visible") === true && layer.get("title") && typeof layer.getSource().getFeatureInfoUrl == "function") {
				layerTypeIsSearchable = true;
			}

			// If layer type is searchable, see if it's visible and configured
			if (layerTypeIsSearchable) {
				var layerIsSearchable = false;
				if (layer.get("visible")) {
					if (layer.get("fields")) {
						$.each(layer.get("fields"), function (index, configField) {
							if (configField.searchable) {
								layerIsSearchable = true;
								layerIDsToSearch.push(layer.ol_uid);
							}
						});
					}
				}
				if (layerIsSearchable) layersToSearchCount++;
			}
		});

		// If no searchable layers are configured or visible, return an empty result
		if (layerSearchCompletedCount >= layersToSearchCount) {
			callback(completeLayerResultsList);
		}

		// Iterate through each map layer
		$.each(app.map.getLayers().getArray(), function (index, layer) {
			// Skip current layer if its not in layerIDsToSearch array
			if (!layerIDsToSearch.includes(layer.ol_uid)) return true;

			// Get the searchable fields and the fields that make up the title for this layer
			var searchableFields = [];
			var titleFields = [];
			if (layer.get("fields")) {
				$.each(layer.get("fields"), function (index, configField) {
					if (configField.searchable) {
						searchableFields.push(configField.name);
					}
					if (configField.title) {
						titleFields.push(configField.name);
					}
				});
			}

			// Skip current layer if no searchable fields exist
			if (searchableFields.length == 0) return true;

			// Vector :: Perform a GetFeature
			if (layer instanceof ol.layer.Vector) {
				// Get all of the layers features
				var features = layer.getSource().getFeatures();

				// Loop through the features and searchable fields to find matches
				var matchedFeatures = [];
				$.each(features, function (index, feature) {
					if (matchedFeatures.length < app.plugins.CVRestrictionFinder.pcfg.visibleLayerSearchMaxResults) {
						var properties = feature.getProperties();
						$.each(searchableFields, function (index, searchableField) {
							var searchableFieldValue = properties[searchableField];
							if (searchableFieldValue) {
								if (searchableFieldValue.toLowerCase().indexOf(request.term.toLowerCase()) != -1) {
									matchedFeatures.push(feature);
								}
							}
						});
					}
				});

				// Define an empty list
				var list = [];

				// Process results if any
				if (matchedFeatures.length > 0) {
					// Map results
					list = matchedFeatures.map(function (feature) {
						// Build the title (value)
						var value = "";
						$.each(titleFields, function (index, titleField) {
							if (value != "") value += " - ";
							value += feature.getProperties()[titleField];
						});

						// Build the data object (format similar to what GetFeatureInfo returns)
						var data = {};
						data.type = "Feature";
						data.id = feature.getId();
						data.geometry_name = feature.getGeometryName();
						data.geometry = {};
						data.geometry.type = feature.getGeometry().getType();
						data.geometry.coordinates = feature.getGeometry().getCoordinates();
						data.properties = feature.getProperties();

						// Map
						return {
							value: value,
							category: layer.get("title"),
							data: data,
						};
					});
				}

				// Sort the list based on value
				list.sort(function (a, b) {
					var a1 = a.value,
						b1 = b.value;
					if (a1 == b1) return 0;
					return a1 > b1 ? 1 : -1;
				});

				// Send to aggregator
				layerResultsAggregator(list);
			}

			// WMS :: Perform a GetFeatureInfo
			if (typeof layer.getSource().getFeatureInfoUrl == "function") {
				// ImageWMS layers have a single url in their source, TileWMS have multiple
				var url = "";
				if (layer.get("source").urls) {
					url = layer.getSource().getUrls()[0];
				} else {
					url = layer.getSource().getUrl();
				}

				// Get layer details
				var layers;
				$.each(layer.getSource().getParams(), function (parameterName, parameterValue) {
					if (parameterName.toUpperCase() == "LAYERS") layers = parameterValue;
				});

				// Build the CQL filter statement
				var cqlFilter = "";
				$.each(searchableFields, function (index, searchField) {
					if (cqlFilter != "") cqlFilter += " OR ";
					cqlFilter += searchField + " ilike '%" + request.term + "%'";
				});

				// Define the parameters
				var params = {
					service: "WFS",
					version: "2.0.0",
					request: "GetFeature",
					typeNames: layers,
					outputFormat: "json",
					count: app.plugins.CVRestrictionFinder.pcfg.visibleLayerSearchMaxResults,
					srsName: app.map.getView().getProjection().getCode(),
					cql_filter: cqlFilter,
				};
				$.extend(params, options);

				// Issue the request (async)
				$.ajax({
					type: "GET",
					url: url,
					timeout: 5000,
					data: params,
				})

					// Handle the response
					.done(function (data) {
						// Define an empty list
						var list = [];

						// Process results if any
						if (data.features && data.features.length > 0) {
							// Map results
							list = data.features.map(function (item) {
								// Build the title (value)
								var value = "";
								$.each(titleFields, function (index, titleField) {
									if (value != "") value += " - ";
									value += item.properties[titleField];
								});

								// Map
								return {
									value: value,
									category: layer.get("title"),
									data: item,
								};
							});
						}
						// Send to aggregator
						layerResultsAggregator(list);
					})
					// Handle a failure
					.fail(function (jqxhr, settings, exception) {
						layerResultsAggregator([]);
					});
			}
		});
	}

	/**
	 * Function: removeRoutePoint
	 * @param (object) route point element
	 * @returns () nothing
	 * Function that removes a route point input element.  Clears is if there are only 2 remaining.
	 */
	removeRoutePoint(rpElement) {
		if ($("#cvrf-route-points").find(".cvrf-route-point").length > 2) {
			rpElement.remove();
		} else {
			rpElement.find(".cvrf-location-input").val("");
			rpElement.find(".cvrf-location-input").attr("longitude", null);
			rpElement.find(".cvrf-location-input").attr("latitude", null);
		}
		app.plugins.CVRestrictionFinder.findRoute();
	}

	/**
	 * Function: registerMapClickLocation
	 * @param (object) target
	 * @returns () nothing
	 * Function that gets and registers where the user clicked on the map
	 */
	registerMapClickLocation(target) {
		// Define function that handles the get map click location
		var mapClickFunction = function (e) {
			// Get the click coordinate in EPSG:4326
			var centreLL = ol.proj.transform(e.coordinate, app.map.getView().getProjection(), "EPSG:4326");

			// Toggle function as inactive
			app.plugins.CVRestrictionFinder.waitingForMapClick = false;

			// Reset the map's single click function to default
			resetDefaultMapSingleClickFunction();

			// Set the input's lon/lat attributes (and display value)
			target.val(formatCoordinateAsString(centreLL, 4326));
			target.attr("longitude", centreLL[0]);
			target.attr("latitude", centreLL[1]);

			// If mobile and there is no valid route, show sidebar
			if (isMobile()) {
				if (app.plugins.CVRestrictionFinder.routePathLayer.getSource().getFeatures().length == 0) showSidebar();
			}
			// Update Layers with change
			app.plugins.CVRestrictionFinder.updatelayersonchange();
		};

		// Toggle function as active
		app.plugins.CVRestrictionFinder.waitingForMapClick = true;

		// Redirect the map's single click function to this mapClickFunction (temporary)
		redirectMapSingleClickFunction("crosshair", mapClickFunction);

		// If mobile, hide sidebar
		if (isMobile()) hideSidebar();
	}

	/**
	 * Function: registerSearchSelectionLocation
	 * @param (object) target
	 * @param (object) selection
	 * @returns () nothing
	 * Function that registers the user's search selection
	 */
	registerSearchSelectionLocation(target, selection) {
		// Transform the selection into a feature and get it's centre in Lon/Lat
		var olFeature = convertToOpenLayersFeature("GeoJSON", selection.data);
		var olFeature4326 = transformFeature(olFeature, "EPSG:3857", "EPSG:4326");
		var centreLL = getFeatureCentre(olFeature4326);

		// Use the selected result as the input text before routing captures the route point name
		if (selection.value) target.val(selection.value);

		// Set the input's lon/lat attributes based on user selection
		target.attr("longitude", centreLL[0]);
		target.attr("latitude", centreLL[1]);

		// Update Layers with change
		app.plugins.CVRestrictionFinder.updatelayersonchange();
	}

	/**
	 * Function: registerFeatureLocation
	 * @param (object) target
	 * @param (object) feature
	 * @returns () nothing
	 * Function that gets and registers a features location
	 */
	registerFeatureLocation(target, feature) {
		// Get the feature's centre in Lon/Lat
		var feature4326 = transformFeature(feature, "EPSG:3857", "EPSG:4326");
		var centreLL = getFeatureCentre(feature4326);

		// Set the input's lon/lat attributes based on user selection
		target.val(formatCoordinateAsString(centreLL, 4326));
		target.attr("longitude", centreLL[0]);
		target.attr("latitude", centreLL[1]);

		// Update Layers with change
		app.plugins.CVRestrictionFinder.updatelayersonchange();
	}

	/**
	 * Function: updatelayersonchange
	 * @param () none
	 * @returns () nothing
	 * Function that clears route variables and layers on change
	 */
	updatelayersonchange() {
		//clear restrictions list
		$("#restriction-list").empty();
		app.plugins.CVRestrictionFinder.findRoute();
		app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().clear();
		app.plugins.CVRestrictionFinder.restrictionLocationData = [];
		app.plugins.CVRestrictionFinder.findPermittableRoute();
	}

	/**
	 * Function: registerDeviceLocation
	 * @param (object) target
	 * @returns () nothing
	 * Function that gets and registers the user's device location
	 */
	registerDeviceLocation(target) {
		// Get current location if possible
		if (navigator.geolocation) {
			var options = {
				enableHighAccuracy: true,
				timeout: 5000,
				maximumAge: 0,
			};
			var geoLocationSuccess = function (position) {
				// Set the input's lon/lat attributes (and display value) based on geolocation
				target.val(formatCoordinateAsString([position.coords.longitude, position.coords.latitude], 4326));
				target.attr("longitude", position.coords.longitude);
				target.attr("latitude", position.coords.latitude);

				// Update Layers with change
				app.plugins.CVRestrictionFinder.updatelayersonchange();
			};
			var geoLocationError = function (error) {
				// Display error/suggestion
				var errorNotice = bootbox.dialog({
					title: "Error",
					message: "<p class='text-center'>Cannot determine your current location.<br><br>Please turn on location services.<br></p>",
					closeButton: true,
				});
			};
			navigator.geolocation.getCurrentPosition(geoLocationSuccess, geoLocationError, options);
		}
	}

	/**
	 * Function: addLocationInputEventHandlers
	 * @param (string) parentId
	 * @returns () nothing
	 * Function that adds misc event handlers to specified location input
	 */
	addLocationInputEventHandlers(parentId) {
		// Register the get location from map buttons
		$("#" + parentId + " .cvrf-get-location-from-map-btn").click(function () {
			var associatedInput = $(this).parent().find(".cvrf-location-input");
			app.plugins.CVRestrictionFinder.registerMapClickLocation(associatedInput);
		});
		// Register the category autocompletes
		$("#" + parentId + " .cvrf-location-input").catcomplete({
			minLength: 3,
			source: this.search,
			autoFocus: true,
			select: function (event, selection) {
				app.plugins.CVRestrictionFinder.registerSearchSelectionLocation($(this), selection.item);
			},
		});
		// Register the geolocator buttons
		$("#" + parentId + " .cvrf-get-geolocation-btn").click(function () {
			var associatedInput = $(this).parent().find(".cvrf-location-input");
			app.plugins.CVRestrictionFinder.registerDeviceLocation(associatedInput);
		});
		// Register the clear input buttons
		$("#" + parentId + " .cvrf-clear-input-btn").click(function () {
			// Clear the input and attributes
			var associatedInput = $(this).parent().find(".cvrf-location-input");
			associatedInput.val("");
			associatedInput.attr("longitude", null);
			associatedInput.attr("latitude", null);

			// Find Route
			app.plugins.CVRestrictionFinder.findRoute();
		});
		// Register the delete route point button
		$("#" + parentId + " .cvrf-delete-route-point-btn").click(function () {
			app.plugins.CVRestrictionFinder.removeRoutePoint($(this).parent());
		});
	}

	/**
	 * Function: getPointStyle
	 * @param (object) feature
	 * @returns (object) style
	 * Function that returns a style based on the passed feature's point type.
	 */
	getPointStyle(feature) {
		return app.plugins.CVRestrictionFinder.pointStyles[feature.get("pointStyle")];
	}

	getAllRestrictionLocationStyle(feature) {
		if (feature.get("TEMPORARY")) {
			return app.plugins.CVRestrictionFinder.routeRestrictionsStyles.Temporary;
		}
		return app.plugins.CVRestrictionFinder.getRestrictionStyle(feature);
	}

	/**
	 * Function: getRestrictionStyle
	 * @param (object) feature
	 * @returns (object) style
	 * Function that returns a style based the restrictions along a route.
	 */
	getRestrictionStyle(feature) {
		var status = "Fail";
		var type = feature.get("TYPE");
		var temp = feature.get("TEMPORARY");

		if (type == "INFO") {
			status = "Info";
		}

		if (type == "RESTRICTION") {
			if (feature.get("STATUS") == "Fail") {
				//If feauture has a temporary status and is Failed, change the status to Temp for icon
				if (temp) {
					status = "Temporary";
				} else {
					status = "Fail";
				}
			}
			if (feature.get("STATUS") == "Override") status = "Override";
			if (feature.get("STATUS") == "Pass") status = "Pass";
			if (feature.get("STATUS") == "Caution") status = "Caution";
			if (feature.get("STATUS") == "Temporary") status = "Temporary";
		}
		return app.plugins.CVRestrictionFinder.routeRestrictionsStyles[status];
	}

	/**
	 * Function: getRoutePartitionStyle
	 * @param (object) feature
	 * @returns (object) style
	 * Function that returns a style based for the route.
	 */
	getRoutePartitionStyle(feature) {
		var owner = "Other";
		//Partitions for Ownership
		if (feature.get("ownership") == "Ministry of Transportation") owner = "MOTT";
		if (feature.get("ownership") == "Federal Government") owner = "Federal";
		if (feature.get("ferry") === true) owner = "Ferry";
		//Partitions for Truck Route
		if (feature.get("isTruckRoute") === true) owner = "truckRoute";
		if (feature.get("isTruckRoute") === false) owner = "nonTruckRoute";

		return app.plugins.CVRestrictionFinder.routePartitionStyles[owner];
	}

	/**
	 * Function:addAllRestrictionLayerFeatures
	 * @param () none
	 * @returns () nothing
	 * Function to add features to the AllRestrictions Layer
	 */
	addAllRestrictionLayerFeatures(location, type, locationStatus) {
		var pointFeature = new ol.Feature({
			geometry: new ol.geom.Point(location.GEOMETRY.coordinates), // Set the point coordinates
			locaionID: new ol.geom.Point(location.LOCATION_ID),
		});
		// Transfer the properties
		var properties = {};
		properties["LOCATION_ID"] = location.LOCATION_ID;
		properties["NETWORK_SEGMENT_ID"] = location.NETWORK_SEGMENT_ID;
		properties["FEATURE_NAME"] = location.FEATURE_NAME;
		properties["FEATURE_SOURCE_SYSTEM"] = location.FEATURE_SOURCE_SYSTEM;
		properties["FEATURE_SOURCE_SYSTEM_KEY"] = location.FEATURE_SOURCE_SYSTEM_KEY;
		properties["ROAD_NAME"] = location.LOCATION_ROAD_NAME;
		properties["TRAVEL_DIRECTION"] = location.TRAVEL_DIRECTION;
		properties["RESTRICTIONS"] = location.DATA;
		properties["TYPE"] = type;
		properties["STATUS"] = locationStatus;
		properties["TEMPORARY"] = location.TEMPORARY;
		pointFeature.setProperties(properties);
		var restrictionFeature3857 = transformFeature(pointFeature, "EPSG:3005", app.map.getView().getProjection());
		app.plugins.CVRestrictionFinder.allRestrictionLayer.getSource().addFeature(restrictionFeature3857);
	}
	/**
	 * Function:addRouteRestrictionLayerFeatures
	 * @param () none
	 * @returns () nothing
	 * Function to add features to the Route Restrictions Layer
	 */
	addRouteRestrictionLayerFeatures(location, type, locationStatus) {
		var pointFeature = new ol.Feature({
			geometry: new ol.geom.Point(location.GEOMETRY.coordinates), // Set the point coordinates
			locaionID: new ol.geom.Point(location.LOCATION_ID),
		});
		// Transfer the properties
		var properties = {};
		properties["LOCATION_ID"] = location.LOCATION_ID;
		properties["NETWORK_SEGMENT_ID"] = location.NETWORK_SEGMENT_ID;
		properties["FEATURE_NAME"] = location.FEATURE_NAME;
		properties["FEATURE_SOURCE_SYSTEM"] = location.FEATURE_SOURCE_SYSTEM;
		properties["FEATURE_SOURCE_SYSTEM_KEY"] = location.FEATURE_SOURCE_SYSTEM_KEY;
		properties["ROAD_NAME"] = location.LOCATION_ROAD_NAME;
		properties["TRAVEL_DIRECTION"] = location.TRAVEL_DIRECTION;
		properties["RESTRICTIONS"] = location.DATA;
		properties["TYPE"] = type;
		properties["STATUS"] = locationStatus;
		properties["TEMPORARY"] = location.TEMPORARY;
		pointFeature.setProperties(properties);
		var restrictionFeature3857 = transformFeature(pointFeature, "EPSG:3005", app.map.getView().getProjection());
		app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().addFeature(restrictionFeature3857);
	}

	/**
	 * Function:setRestrictionStatus
	 * @param (array) data
	 * @param (boolean) isLocationLayer Whether to populate the temporary locations layer
	 * @returns () nothing
	 * sets the status of the restrictions and locations based on user inputs
	 */
	setRestrictionStatus(data, isLocationLayer) {
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.CVRestrictionFinder.tabContent)[0]);
		//Restriction Value Inputs
		var loadWidth = $("#cvrf-width-input").val();
		var loadHeight = $("#cvrf-height-input").val();
		var loadLength = $("#cvrf-length-input").val();
		var loadWeightGVW = $("#cvrf-weight-input").val();
		var loadWeight1AXLE = $("#cvrf-weight-SA-input").val();
		var loadWeight2AXLE = $("#cvrf-weight-TanA-input").val();
		var loadWeight3AXLE = $("#cvrf-weight-TriA-input").val();

		//Function to take restriction values and deturmine if they are a pass/fail based on user inputs
		function restrictionStatus(restriction) {
			var restrictionType = restriction.RESTRICTION_TYPE;
			var restrictionValue = restriction.RESTRICTION_VALUE;
			var status;
			var measurement;
			switch (restrictionType) {
				case "VERTICAL":
					measurement = "m";
					if (restrictionValue < loadHeight) {
						status = "Fail";
					} else {
						status = "Pass";
					}
					break;
				case "HORIZONTAL":
					measurement = "m";
					if (restrictionValue < loadWidth) {
						status = "Fail";
					} else {
						status = "Pass";
					}
					break;
				case "LENGTH":
					measurement = "m";
					if (restrictionValue < loadLength) {
						status = "Fail";
					} else {
						status = "Pass";
					}
					break;
				case "WEIGHT-GVW":
					measurement = "kg";
					if (restrictionValue < loadWeightGVW) {
						status = "Fail";
					} else {
						status = "Pass";
					}
					break;
				case "WEIGHT-1AXLE":
					measurement = "kg";
					if (restrictionValue < loadWeight1AXLE) {
						status = "Fail";
					} else {
						status = "Pass";
					}
					break;
				case "WEIGHT-2AXLE":
					measurement = "kg";
					if (restrictionValue < loadWeight2AXLE) {
						status = "Fail";
					} else {
						status = "Pass";
					}
					break;
				case "WEIGHT-3AXLE":
					measurement = "kg";
					if (restrictionValue < loadWeight3AXLE) {
						status = "Fail";
					} else {
						status = "Pass";
					}
					break;
				case "NCV":
					measurement = "";
					status = "Fail";
					break;
				case "INFO":
					measurement = "";
					status = "Info";
					break;
			}
			return [status, measurement];
		}
		$.each(data, function (index, location) {
			//Loop over each location
			var hPass = 0; //Horizontal Restriction Pass
			var hFail = 0;
			var vPass = 0; //Vertical Restriction Pass
			var vFail = 0;
			var lPass = 0; //Length Restriction Pass
			var lFail = 0;
			var gwvPass = 0; //Weight-GVW Restriction Pass
			var gwvFail = 0;
			var w1aPass = 0; //Weight-GVW Restriction Pass
			var w1aFail = 0;
			var w2aPass = 0; //Weight-GVW Restriction Pass
			var w2aFail = 0;
			var w3aPass = 0; //Weight-GVW Restriction Pass
			var w3aFail = 0;
			var ncvFail = 0; //No Commercial Vehical
			var rInfoPass = 0; //Infortmational Restriction Pass
			var rInfoFail = 0;

			$.each(location.DATA, function (index, restriction) {
				//Loop over each restriction for each location
				var restrictionType = restriction.RESTRICTION_TYPE;
				var rStatus = restrictionStatus(restriction);
				var status = rStatus[0];
				var measure = rStatus[1];
				//set restriction status counters for location status calculation
				if (restrictionType == "VERTICAL") {
					if (status == "Fail") {
						vFail++;
					} else {
						vPass++;
					}
				}
				if (restrictionType == "HORIZONTAL") {
					if (status == "Fail") {
						hFail++;
					} else {
						hPass++;
					}
				}
				if (restrictionType == "LENGTH") {
					if (status == "Fail") {
						lFail++;
					} else {
						lPass++;
					}
				}
				if (restrictionType == "WEIGHT-GVW") {
					if (status == "Fail") {
						gwvFail++;
					} else {
						gwvPass++;
					}
				}
				if (restrictionType == "WEIGHT-1AXLE") {
					if (status == "Fail") {
						w1aFail++;
					} else {
						w1aPass++;
					}
				}
				if (restrictionType == "WEIGHT-2AXLE") {
					if (status == "Fail") {
						w2aFail++;
					} else {
						w2aPass++;
					}
				}
				if (restrictionType == "WEIGHT-3AXLE") {
					if (status == "Fail") {
						w3aFail++;
					} else {
						w3aPass++;
					}
				}
				if (restrictionType == "NCV") {
					if (status === "Fail") {
						(ncvFail++, (restriction.RESTRICTION_STATUS = "Fail"));
						//Only append to informational restrictions list if show all locations is toggled off
						if (!isLocationLayer && !$("#cvrf-show-all-restrictions-btn").is(":checked")) {
							app.plugins.CVRestrictionFinder.informationRestrictions.push(location);
							trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Show All Restriction", null,null);
						}
					}
				}
				if (restrictionType == "INFO") {
					if (status == "Fail" && restriction.PUBLIC_COMMENT != null && String(restriction.PUBLIC_COMMENT).trim() !== "" && String(restriction.PUBLIC_COMMENT).trim().toLowerCase() !== "null") {
						(rInfoFail++, (restriction.RESTRICTION_STATUS = "Fail"));
						//Only append to informational restrictions list if show all locations is toggled off
						if (!isLocationLayer && !$("#cvrf-show-all-restrictions-btn").is(":checked")) {
							app.plugins.CVRestrictionFinder.informationRestrictions.push(location);
						}
					} else {
						(rInfoPass++, (restriction.RESTRICTION_STATUS = "Pass"));
					}
				}
				restriction.RESTRICTION_STATUS = status;
			});
			var locationStatus = "Pass";
			location.STATUS = "Pass";
			if (vPass > 0 && vFail > 0 && vFail > 0) {
				locationStatus = "Caution";
				location.STATUS = "Caution";
			}
			if ((vPass == 0 && vFail > 0) || hFail > 0 || lFail > 0 || gwvFail > 0 || w1aFail > 0 || w2aFail > 0 || w3aFail > 0 || ncvFail > 0 || rInfoFail > 0) {
				locationStatus = "Fail";
				location.STATUS = "Fail";
			}
			var infoRestrctionCount = 0;
			var restrctionCount = 0;
			$.each(location.DATA, function (index, restriction) {
				if (restriction.RESTRICTION_TYPE == "INFO") {
					infoRestrctionCount += 1;
				} else {
					restrctionCount += 1;
				}
			});
			// Add features for the selected location display mode.
			if ($("#cvrf-show-all-restrictions-btn").is(":checked") ||
				(isLocationLayer && $("#cvrf-show-temporary-restrictions-btn").is(":checked") && location.TEMPORARY)) {
				if (infoRestrctionCount > 0) {
					app.plugins.CVRestrictionFinder.addAllRestrictionLayerFeatures(location, "INFO", locationStatus);
				}
				if (restrctionCount > 0) {
					app.plugins.CVRestrictionFinder.addAllRestrictionLayerFeatures(location, "RESTRICTION", locationStatus);
				}
			}
		});
		spinner.stop();
	}

	/**
	 * Function:Toggle all restriction layer
	 * @param () none
	 * @returns () nothing
	 * Function that refreshes the selected restriction locations layer
	 */
	toggleAllRestrictionsLayer() {
		var plugin = app.plugins.CVRestrictionFinder;
		plugin.allRestrictionLayer.getSource().clear();
		if ($("#cvrf-show-all-restrictions-btn").is(":checked")) {
			plugin.setRestrictionStatus(plugin.allRestrictions);
		} else if ($("#cvrf-show-temporary-restrictions-btn").is(":checked")) {
			plugin.setRestrictionStatus(plugin.allRestrictions.filter(function (location) {
				return location.TEMPORARY;
			}), true);
		}
	}

	/**
	 * Function: updateRoutePointsOnMap
	 * @param () none
	 * @returns () nothing
	 * Function that shows valid route points on the map
	 */
	updateRoutePointsOnMap() {
		// Clear existing route points
		app.plugins.CVRestrictionFinder.routePointsLayer.getSource().clear();
		// Determine what the index is of the first and last valid route points
		var firstRoutePointIndex;
		var lastRoutePointIndex;
		$("#simple-router-form")
			.find(".cvrf-location-input")
			.each(function (routePointIndex, inputElement) {
				if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
					if (firstRoutePointIndex == null) firstRoutePointIndex = routePointIndex;
					lastRoutePointIndex = routePointIndex;
				}
			});
		// Add the valid route points to the route points layer
		$("#simple-router-form")
			.find(".cvrf-location-input")
			.each(function (routePointIndex, inputElement) {
				// Remove the color from the map marker
				$(inputElement).parent().find(".oi-map-marker").removeClass("text-success text-primary text-danger");

				// Only process valid route points
				if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
					// Build a feature from the route point
					var pointGeometry = new ol.geom.Point([$(this).attr("longitude"), $(this).attr("latitude")]);
					var pointGeometryInMapProjection = pointGeometry.transform("EPSG:4326", app.map.getView().getProjection());
					var pointFeature = new ol.Feature({
						geometry: pointGeometryInMapProjection,
					});
					// Determine which point style to apply
					switch (routePointIndex) {
						case firstRoutePointIndex:
							pointFeature.set("pointStyle", "start");
							$(inputElement).parent().find(".oi-map-marker").addClass("text-success");
							break;
						case lastRoutePointIndex:
							pointFeature.set("pointStyle", "end");
							$(inputElement).parent().find(".oi-map-marker").addClass("text-danger");
							break;
						default:
							pointFeature.set("pointStyle", "waypoint");
							$(inputElement).parent().find(".oi-map-marker").addClass("text-primary");
					}

					// Set a few point properties (for use in misc functions)
					pointFeature.set("routePathLayer", true);
					pointFeature.set("routePointId", $(this).attr("id"));

					// Add the styled feature to the points layer
					app.plugins.CVRestrictionFinder.routePointsLayer.getSource().addFeature(pointFeature);
				}
			});
	}

	/**
	 * Function: addRoutePoint
	 * @param (array) coordinate (optional) - should be in 4326
	 * @returns () nothing
	 * Function that adds a route point
	 */
	addRoutePoint(coordinate) {
		// Optional params
		coordinate = coordinate || null;

		// Define some defaults
		var elementToAddNewRoutePointAfter = null;

		// Get the route point template, clone it, and add/remove classes/ids
		var clone = $(".cvrf-route-point-template").clone(true);
		var uniqueId = Date.now() + "-" + Math.floor(Math.random() * 100000);
		clone.attr("id", "cvrf-route-point-" + uniqueId);
		clone.find(".cvrf-location-input").attr("id", "cvrf-route-point-input-" + uniqueId);
		clone.removeClass("cvrf-route-point-template");

		// If a coordinate was passed, then register that coordinate with the route point input
		if (coordinate) {
			clone.find(".cvrf-location-input").val(formatCoordinateAsString(coordinate, 4326));
			clone.find(".cvrf-location-input").attr("longitude", coordinate[0]);
			clone.find(".cvrf-location-input").attr("latitude", coordinate[1]);
		}

		// If a route path exists and a coordinate was passed, try to figure out where the route point input should be placed in the ordered list
		if (app.plugins.CVRestrictionFinder.routePathLayer.getSource().getFeatures().length == 1 && coordinate) {
			// Define GeoJSON formatter
			var gjFormat = new ol.format.GeoJSON();
			// Convert the OpenLayers route path into GeoJSON 4326
			var routePathGeoJSON = gjFormat.writeFeaturesObject(app.plugins.CVRestrictionFinder.routePathLayer.getSource().getFeatures(), {
				dataProjection: "EPSG:4326",
				featureProjection: app.map.getView().getProjection(),
			});
			// Find the distance along the route path (offset) where the new route point is closest to
			var newRoutePoint = turf.point(coordinate);
			var newRoutePointSnapped = turf.nearestPointOnLine(routePathGeoJSON, newRoutePoint, { units: "kilometers" });
			var newRoutePointOffset = newRoutePointSnapped.properties.location;
			// Loop through the existing router point inputs to find where to place the new route point
			$("#simple-router-form")
				.find(".cvrf-location-input")
				.each(function (index) {
					if (isLongitude($(this).attr("longitude")) && isLatitude($(this).attr("latitude"))) {
						var routePoint = turf.point([$(this).attr("longitude"), $(this).attr("latitude")]);
						var routePointSnapped = turf.nearestPointOnLine(routePathGeoJSON, routePoint, { units: "kilometers" });
						var routePointOffset = routePointSnapped.properties.location;
						if (newRoutePointOffset > routePointOffset) elementToAddNewRoutePointAfter = $(this).parent();
					}
				});
		}
		// Add the route point input to the appropriate position and show it
		if (elementToAddNewRoutePointAfter == null) {
			$("#cvrf-route-points").append(clone);
		} else {
			elementToAddNewRoutePointAfter.after(clone);
		}
		clone.show();

		// Add location event handlers to the route point input
		app.plugins.CVRestrictionFinder.addLocationInputEventHandlers("cvrf-route-point-" + uniqueId);

		// If a coordinate was passed, update the route points
		if (coordinate) app.plugins.CVRestrictionFinder.updateRoutePointsOnMap();
	}

	/**
	 * Function: getOrderedRouteWaypoints
	 * @returns (array) ordered route points in lon/lat
	 */
	getOrderedRouteWaypoints() {
		var points = [];
		$("#simple-router-form")
			.find(".cvrf-location-input")
			.each(function () {
				var lon = Number($(this).attr("longitude"));
				var lat = Number($(this).attr("latitude"));
				if (isLongitude(lon) && isLatitude(lat)) {
					points.push({
						longitude: lon,
						latitude: lat,
						text: $(this).val() || formatCoordinateAsString([lon, lat], 4326),
					});
				}
			});
		return points;
	}

	/**
	 * Function: downloadRouteWaypoints
	 * @returns () nothing
	 */
	downloadRouteWaypoints() {
		var points = this.getOrderedRouteWaypoints();
		if (points.length < 2) {
			showModalDialog("Route Export", "At least 2 valid route points are required to export.", "sm");
			return;
		}

		var payload = {
			type: "CVRestrictionFinderWaypoints",
			version: 1,
			createdAt: new Date().toISOString(),
			points: points,
		};

		var stamp = new Date().toISOString().replace(/[:\-]/g, "").replace(/\..+/, "").replace("T", "_");
		var fileName = "cvrf-waypoints-" + stamp + ".json";
		var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });

		var fallbackDownload = function () {
			var url = URL.createObjectURL(blob);
			var link = document.createElement("a");
			link.href = url;
			link.download = fileName;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			URL.revokeObjectURL(url);
		};

		// If supported, let the user pick folder/location and file name via native Save As.
		if (typeof window.showSaveFilePicker === "function") {
			window
				.showSaveFilePicker({
					suggestedName: fileName,
					types: [
						{
							description: "JSON Files",
							accept: {
								"application/json": [".json"],
							},
						},
					],
				})
				.then(function (fileHandle) {
					return fileHandle.createWritable();
				})
				.then(function (writable) {
					return writable.write(blob).then(function () {
						return writable.close();
					});
				})
				.catch(function (error) {
					// User cancel should silently stop.
					if (error && error.name === "AbortError") {
						return;
					}

					// Fallback for unsupported contexts/permission issues.
					fallbackDownload();
				});
			return;
		}

		fallbackDownload();
	}

	/**
	 * Function: openRouteWaypointsFilePicker
	 * @returns () nothing
	 */
	openRouteWaypointsFilePicker() {
		var fileInput = $("#cvrf-waypoints-file-input");
		if (!fileInput.length) {
			showModalDialog("Route Import", "Route import control is not available.", "sm");
			return;
		}
		fileInput.val("");
		fileInput.trigger("click");
	}

	/**
	 * Function: extractWaypointCoordinatesFromPayload
	 * @param (object|array) parsed
	 * @returns (array) normalized [lon,lat] coordinates
	 */
	extractWaypointCoordinatesFromPayload(parsed) {
		var points = [];

		function pushIfValid(lon, lat) {
			lon = Number(lon);
			lat = Number(lat);
			if (isLongitude(lon) && isLatitude(lat)) {
				points.push([lon, lat]);
			}
		}

		function parsePointLike(pointLike) {
			if (!pointLike) return;

			if (Array.isArray(pointLike) && pointLike.length >= 2) {
				pushIfValid(pointLike[0], pointLike[1]);
				return;
			}

			if (typeof pointLike !== "object") return;

			if (pointLike.location && typeof pointLike.location === "object") {
				pushIfValid(pointLike.location.long, pointLike.location.lat);
				return;
			}

			if (pointLike.longitude != null && pointLike.latitude != null) {
				pushIfValid(pointLike.longitude, pointLike.latitude);
				return;
			}

			if (pointLike.long != null && pointLike.lat != null) {
				pushIfValid(pointLike.long, pointLike.lat);
			}
		}

		// Format A: direct array
		if (Array.isArray(parsed)) {
			$.each(parsed, function (i, p) {
				parsePointLike(p);
			});
			return points;
		}

		if (!parsed || typeof parsed !== "object") {
			return points;
		}

		// Format B: exported payload -> { points: [...] }
		if (Array.isArray(parsed.points)) {
			$.each(parsed.points, function (i, p) {
				parsePointLike(p);
			});
			return points;
		}

		// Format C: route object -> { start, waypoints, end }
		if (parsed.start || parsed.end || Array.isArray(parsed.waypoints)) {
			parsePointLike(parsed.start);
			if (Array.isArray(parsed.waypoints)) {
				parsed.waypoints
					.slice()
					.sort(function (a, b) {
						return Number(a.order || 0) - Number(b.order || 0);
					})
					.forEach(function (wp) {
						parsePointLike(wp);
					});
			}
			parsePointLike(parsed.end);
			return points;
		}

		return points;
	}

	/**
	 * Function: loadRouteWaypointsFromFile
	 * @param (File) file
	 * @returns () nothing
	 */
	loadRouteWaypointsFromFile(file) {
		var self = this;
		if (!file) return;

		var reader = new FileReader();
		reader.onload = function (evt) {
			try {
				var parsed = JSON.parse(evt.target.result);
				var normalizedPoints = self.extractWaypointCoordinatesFromPayload(parsed);

				if (normalizedPoints.length < 2) {
					showModalDialog("Route Import", "Invalid file. At least 2 valid coordinates are required.", "sm");
					return;
				}

				// Remove current route points (keep hidden template)
				$("#cvrf-route-points .cvrf-route-point").not(".cvrf-route-point-template").remove();

				// Rebuild route in order: start -> waypoints -> end
				$.each(normalizedPoints, function (i, coord) {
					self.addRoutePoint(coord);
				});

				// Ensure the next route run zooms to the full loaded route.
				self.zoomToLoadedRoute = true;

				// Run route immediately after loading
				self.findRoute();
			} catch (e) {
				showModalDialog("Route Import", "Invalid JSON format.", "sm");
			}
		};

		reader.readAsText(file);
	}

	/**
	 * Function: alertInfoRestriction
	 * @param () none
	 * @returns () nothing
	 * Function creates alert when INFO restrction is present on the route
	 */
	alertInfoRestrction() {
		//Loop through global variable informationRestriction and display modal dialog for each restriction
		if (app.plugins.CVRestrictionFinder.informationRestrictions.length > 0) {
			var infoMessage = $("<div id='infoRestrictions'></div>");

			var alertRestrictions = [];
			$.each(app.plugins.CVRestrictionFinder.informationRestrictions, function (index, data) {
				const objectExists = alertRestrictions.some((obj) => obj.LOCATION_ID === data.LOCATION_ID);
				if (!objectExists) {
					alertRestrictions.push(data);
				}
			});
			var alertRestrictionContainer = $("<div id=alertRestrictionContainer class=alertContainer><label id=alertContainerLabel>Restrictions</label></div>");
			var alertContainer = $("<div id=alertContainer class=alertContainer><label id=alertContainerLabel>Alerts</label></div>");

			function getDirection(routeDirection) {
				var direction;
				//Switch background colour depending on the restrictions type
				switch (routeDirection) {
					case "North":
						direction = "Northbound";
						break;
					case "South":
						direction = "Southbound";
						break;
					case "East":
						direction = "Eastbound";
						break;
					case "West":
						direction = "Westbound";
						break;
				}
				return direction;
			}
			var infoCount = 0;
			var NCVCount = 0;

			//Build information list
			$.each(alertRestrictions, function (index, infoRestrction) {
				var restTitle = infoRestrction.FEATURE_NAME + " - " + infoRestrction.LOCATION_ROAD_NAME;
				if (infoRestrction.FEATURE_NAME == null) {
					restTitle = infoRestrction.LOCATION_ROAD_NAME;
				}
				var direction = getDirection(infoRestrction.ROUTE_TRAVEL_DIRECTION);
				$.each(infoRestrction.DATA, function (index, restriction) {
					//If alert is for No commercial Vehcials, append to restriction section
					if (restriction.RESTRICTION_TYPE == "NCV") {
						NCVCount += 1;

						$(alertRestrictionContainer).append(' <li id="alertItem" >Route is restricted for commercial vehicles travelling  ' + direction.toLowerCase() + "  at " + restTitle + "</li>");
					}
					//if alert is informational, append to alerts
					if (restriction.RESTRICTION_TYPE == "INFO") {
						if (restriction.PUBLIC_COMMENT != null && String(restriction.PUBLIC_COMMENT).trim() !== "" && String(restriction.PUBLIC_COMMENT).trim().toLowerCase() !== "null") {
							infoCount += 1;
							infoRestrction.PUBLIC_COMMENT = restriction.PUBLIC_COMMENT;
							$(alertContainer).append(' <li id="alertItem">' + urlify(restriction.PUBLIC_COMMENT) + "</li>");
						}
					}
				});
			});
			//Only show alert types if count is greater than 0
			if (NCVCount > 0) {
				$(infoMessage).append(alertRestrictionContainer);
			}
			if (infoCount > 0) {
				$(infoMessage).append(alertContainer);
			}
			if (app.plugins.CVRestrictionFinder.showAlertModal) {
				showModalDialog("Attention ", infoMessage, "lg");
			}
		}
	}

	/**
	 * Function: find Route
	 * @param () none
	 * @returns () nothing
	 * Function that attempts to find a route and display it on the map
	 */
	findRoute() {
		$("#cvrf-download-route-btn").prop("disabled", true);

		//clear the global Primary Route data variable
		app.plugins.CVRestrictionFinder.primaryRoute = [];
		app.plugins.CVRestrictionFinder.tlidSegments = [];
		this.informationRestrictions = [];
		this.restrictionLocationData = [];
		app.plugins.CVRestrictionFinder.routeRestrictions = [];

		// Clear existing route path
		app.plugins.CVRestrictionFinder.routePathLayer.getSource().clear();
		app.plugins.CVRestrictionFinder.routeRestrictionLayer.getSource().clear();
		app.plugins.CVRestrictionFinder.primaryRoutePartitionLayer.getSource().clear();

		// Hide messages
		$("#cvrf-message").hide();

		// Clear summary
		app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics = {};
		app.plugins.CVRestrictionFinder.updateSummary();

		// Show the route points on the map
		app.plugins.CVRestrictionFinder.updateRoutePointsOnMap();

		// Determine if reverse route button should be enabled
		if (app.plugins.CVRestrictionFinder.routePointsLayer.getSource().getFeatures().length > 1) {
			$("#cvrf-reverse-route-btn").prop("disabled", false);
		} else {
			$("#cvrf-reverse-route-btn").prop("disabled", true);
		}

		// Get the route points as a 2d array
		var points = [];
		$.each(app.plugins.CVRestrictionFinder.routePointsLayer.getSource().getFeatures(), function (index, feature) {
			var feature4326 = transformFeature(feature, app.map.getView().getProjection(), "EPSG:4326");
			points.push(feature4326.getGeometry().getCoordinates());
		});

		// Bail if there are not enough points
		if (points.length < 2) return;

		// Capture start/end/waypoints once so both the success and failure handlers can log the same route attempt
		var routeLocations = app.plugins.CVRestrictionFinder.getOrderedRouteWaypoints().map(function (point) {
			return { text: point.text, coordinate: [point.longitude, point.latitude] };
		});
		var routeAnalyticsMeta = {
			start: routeLocations[0],
			end: routeLocations[routeLocations.length - 1],
			waypoints: routeLocations.slice(1, -1)
		};

		// Convert points array into string usable by the router-form
		var pointString = "";
		$.each(points, function (index, point) {
			if (pointString != "") pointString += ",";
			pointString += point[0] + "," + point[1];
		});

		// Define the parameters
		var params = {
			points: pointString,
			partition: "ownership,isTruckRoute,isFerry",
			followTruckRoute: true,
			restrictionSource: "RDM",
			criteria: "shortest",
			snapDistance: 4000,
			vehicleType: "truck",
			truckRouteMultiplier: 1.5,
			enable: "tl,gdf,ldf,tc,tr,xc",
			simplifyDirections: true,
			excludedRoadClasses: "",
			simplifyThreshold: 500,
			roundTrip: false,
			correctSide: true,
			apikey: app.plugins.CVRestrictionFinder.pcfg.routerApiKey,
		};
		if ($("#cvrf-toggle-dbc-closures-switch").is(":checked")) {
			params.enable = "tl,gdf,ldf,tc,tr,xc,rc";
			params.excludedRoadClasses = "local";
		}

		// Add the tab spinner
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.CVRestrictionFinder.tabContent)[0]);

		// Query the CSBC Router
		$.ajax({
			url: returnEnvironmentUrl("bc-route-planner"),
			data: params,
			timeout: 7500,
		})

			// Handle a successful result
			.done(function (data) {
				// Bail if a route was not found
				if (!data.routeFound) {
					$("#cvrf-message").html("A route could not be found");
					$("#cvrf-message").show();
					spinner.stop();
					return;
				}
				$("#cvrf-download-route-btn").prop("disabled", false);
				app.plugins.CVRestrictionFinder.primaryRoute.push(data);

				// Get, transform, and display route geometry on map for RoutePath Layer
				var routeGeometry = new ol.geom.LineString(data.route);
				var routeGeometryInMapProjection = routeGeometry.transform("EPSG:" + data.srsCode, app.map.getView().getProjection());
				var routeFeature = new ol.Feature({
					geometry: routeGeometryInMapProjection,
				});
				routeFeature.set("routePath", true);
				app.plugins.CVRestrictionFinder.routePathLayer.getSource().addFeature(routeFeature);

				// Zoom to route for 2-point routes, or after importing waypoints from file.
				if (points.length == 2 || app.plugins.CVRestrictionFinder.zoomToLoadedRoute === true) {
					zoomToFeature(routeFeature);
				}
				app.plugins.CVRestrictionFinder.zoomToLoadedRoute = false;

				//Build new directions array for primary route directions and add to object
				var directionData = [];
				$.each(data.directions, function (index, directions) {
					directionData.push(directions);
				});

				//Pass primary route geometry as WKT to analytics
				var routeWkt = (data.route && Array.isArray(data.route)) ? "LINESTRING(" + data.route.map(function(pt) { return pt[0] + " " + pt[1]; }).join(", ") + ")" : null;
				trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Find Route", null, $.extend({success: true}, routeAnalyticsMeta), routeWkt);

				//Update primary route object
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.travelDirections = directionData;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.travelDirectionsNoBridge = null;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.routeDistance = data.distance.toFixed() + " " + data.distanceUnit;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.routeTime = data.time;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.routeTimeText = data.timeText;

				//run partition route
				var routeDirections = app.plugins.CVRestrictionFinder.getPartitionedLayers(data, "Primary Route");

				// Update OwnershipRoute Object
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.travelDirections = routeDirections;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.travelDirectionsNoBridge = null;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.routeDistance = data.distance.toFixed() + " " + data.distanceUnit;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.routeTime = data.time;
				app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.routeTimeText = data.timeText;

				//Show Directions Summary in Directions Multi Window
				$(".cvrf-dSummary").show();

				//Save Array to primaryRouteSummaryDirections as fallback directions when processing restrictions
				app.plugins.CVRestrictionFinder.primaryRouteSummaryDirections = app.plugins.CVRestrictionFinder.primaryRouteSummaryStatistics.travelDirections;

				// Update summary
				app.plugins.CVRestrictionFinder.updateSummary();

				var routeTLIDS = app.plugins.CVRestrictionFinder.primaryRoute[0].tlids;

				//Run function to get all restrictions along the route from RDM API
				var offset = 0;
				var limit = 500;
				var segmentFilter = "NETWORK_SEGMENT_ID IN (" + routeTLIDS.join(",") + ")";
				var typeFilter = "RESTRICTION_TYPE IN (" + app.plugins.CVRestrictionFinder.showRestrictionType.map((type) => `'${type}'`).join(",") + ")";

				var filter;
				if (app.plugins.CVRestrictionFinder.showRestrictionType.length > 0) {
					filter = segmentFilter + " AND " + typeFilter;
				} else {
					filter = segmentFilter;
				}

				//This is where to put load all restrictions
				var url = returnEnvironmentUrl(app.plugins.CVRestrictionFinder.pcfg.rdmApiEndPoint) + "/view/restrictions_active";
				function getActiveLocations(callback) {
					$.ajax({
						type: "POST",
						url: url,
						dataType: "json",
						data: {
							filter: filter,
						},
						xhrFields: {
							withCredentials: true,
						},
					})
						.done(function (data) {
							callback(data);
						})
						.fail(function (jqxhr, settings, exception) {
							var error = "Error getting active restrictions (" + jqxhr.responseText + ")";
							logger("ERROR", error);
						});
				}

				var callback = function (data) {
					var locationList = [];
					//Create a new object of locations and their related restrictions
					spinner.stop();
					$.each(data, function (index, location) {
						var ncvCount = 0;
						var tempCount = 0;
						var index = locationList.findIndex((item) => item.LOCATION_ID == location.LOCATION_ID);
						if (index === -1) {
							var lData = {};
							//Build Location information
							lData["LOCATION_ID"] = location.LOCATION_ID;
							lData["NETWORK_SEGMENT_ID"] = location.NETWORK_SEGMENT_ID;
							lData["LOCATION_ROAD_NAME"] = location.LOCATION_ROAD_NAME;
							lData["FEATURE_NAME"] = location.FEATURE_NAME;
							lData["FEATURE_SOURCE_SYSTEM"] = location.FEATURE_SOURCE_SYSTEM;
							lData["FEATURE_SOURCE_SYSTEM_KEY"] = location.FEATURE_SOURCE_SYSTEM_KEY;
							lData["TRAVEL_DIRECTION"] = location.TRAVEL_DIRECTION;
							lData["GEOMETRY"] = location.GEOMETRY;
							lData["STATUS"] = "Pass";
							lData["TEMPORARY"];
							var restrictionData = [];
							//Loop through restrictions that equal location ID and add to location data
							$.each(data, function (index, restriction) {
								//If restriction is for the same location, add to restriction data
								if (location.LOCATION_ID == restriction.LOCATION_ID) {
									var rData = {};
									var restrictionType = restriction.RESTRICTION_TYPE;
									var restrictionValue = restriction.PERMITABLE_VALUE;
									var laneType = restriction.LANE_TYPE;
									rData["RESTRICTION_ID"] = restriction.RESTRICTION_ID;
									rData["RESTRICTION_TRAVEL_DIRECTION"];
									rData["RESTRICTION_LANE_NUMBER"] = restriction.LANE_NUMBER;
									rData["RESTRICTION_TYPE"] = restrictionType;
									rData["LANE_TYPE"] = laneType;
									rData["PUBLIC_COMMENT"] = restriction.PUBLIC_COMMENT;
									//IF API call is internal only
									if (app.plugins.CVRestrictionFinder.pcfg.rdmApiEndPoint === "rdm-api") {
										rData["INTERNAL_COMMENT"] = restriction.INTERNAL_COMMENT;
									}
									rData["START_DATE"] = restriction.START_DATE;
									rData["END_DATE"] = restriction.END_DATE;
									rData["RESTRICTION_VALUE"] = restrictionValue;
									if (restrictionType == "NCV") {
										((rData["RESTRICTION_STATUS"] = "Fail"), (ncvCount += 1));
									} else {
										rData["RESTRICTION_STATUS"] = "Pass";
									}

									//This is to flag the location that has a temporary restrictions for icon placement
									if (restriction.IS_TEMPORARY == 1) {
										tempCount += 1;
									}
									rData["RESTRICTION_DIRECTION"] = restriction.TRAVEL_DIRECTION;
									restrictionData.push(rData);
								}
							});
							if (tempCount > 0) {
								lData["TEMPORARY"] = true;
							} else {
								lData["TEMPORARY"] = false;
							}
							if (ncvCount > 0) {
								lData["STATUS"] = "Fail";
							} else {
								lData["STATUS"] = "Pass";
							}
							lData["DATA"] = restrictionData;
							locationList.push(lData);
							//If location contains no restrictions, do not add to global list
							if (lData.DATA.length > 0) {
								app.plugins.CVRestrictionFinder.routeRestrictions.push(lData);
							}
						}
					});

					// Run function to set restrction status on all restrictions based on if user inputs changed
					app.plugins.CVRestrictionFinder.setRestrictionStatus(app.plugins.CVRestrictionFinder.routeRestrictions);

					//Loop through all restrictions and extract only the TLIDS along the route that have restrictions and populate TLID segment global variable
					var callback = function (tlidSegments) {
						app.plugins.CVRestrictionFinder.tlidSegments = tlidSegments;

						//Run function to generate restrictions along route
						app.plugins.CVRestrictionFinder.getRouteRestrictions();

						//Run alert info restrction function
						app.plugins.CVRestrictionFinder.alertInfoRestrction();

						//Open Summary Accordian
						$("#cvrf-summary-panel").collapse("show");
						$("#cvrf-permittable-distance-panel").collapse("show");

						spinner.stop();
					};

					var routeRestrictionTLIDS = [];
					$.each(app.plugins.CVRestrictionFinder.routeRestrictions, function (index, location) {
						if (routeTLIDS.includes(location.NETWORK_SEGMENT_ID)) {
							routeRestrictionTLIDS.push(location.NETWORK_SEGMENT_ID);
						}
					});
					if (routeRestrictionTLIDS.length > 0) {
						app.plugins.CVRestrictionFinder.getTLIDData(routeRestrictionTLIDS, callback);
					}
				};

				//If all restrictions are loaded, use the data
				if (app.plugins.CVRestrictionFinder.allRestrictions.length > 0) {
					var callback = function (tlidSegments) {
						app.plugins.CVRestrictionFinder.tlidSegments = tlidSegments;

						//Run function to generate restrictions along route
						app.plugins.CVRestrictionFinder.getRouteRestrictions();

						//Run alert info restrction function
						app.plugins.CVRestrictionFinder.alertInfoRestrction();

						//Open Summary Accordian
						$("#cvrf-summary-panel").collapse("show");
						$("#cvrf-permittable-distance-panel").collapse("show");

						spinner.stop();
					};
					var routeRestrictionTLIDS = [];
					var TLIDS = data.tlids;
					var locationList = [];
					$.each(app.plugins.CVRestrictionFinder.allRestrictions, function (index, location) {
						if (TLIDS.includes(location.NETWORK_SEGMENT_ID)) {
							locationList.push(location);
							routeRestrictionTLIDS.push(location.NETWORK_SEGMENT_ID);
						}
					});
					app.plugins.CVRestrictionFinder.routeRestrictions = locationList;
					if (routeRestrictionTLIDS.length > 0) {
						app.plugins.CVRestrictionFinder.getTLIDData(routeRestrictionTLIDS, callback);
					}
				} else {
					getActiveLocations(callback);
				}
				app.plugins.CVRestrictionFinder.toggleAllRestrictionsLayer();

				if (app.plugins.CVRestrictionFinder.primaryRoute.length > 0) {
					$("#restriction-list").empty();
					app.plugins.CVRestrictionFinder.toggleAllRestrictionsLayer();
					app.plugins.CVRestrictionFinder.setRestrictionStatus(app.plugins.CVRestrictionFinder.routeRestrictions);
					app.plugins.CVRestrictionFinder.getRouteRestrictions();
					app.plugins.CVRestrictionFinder.findPermittableRoute();
				}
				spinner.stop();
				
			})

			// Handle a failure
			.fail(function (jqxhr, settings, exception) {
				$("#cvrf-download-route-btn").prop("disabled", true);
				spinner.stop();
				$("#cvrf-message").html("A route could not be found");
				$("#cvrf-message").show();
				logger("ERROR", app.plugins.CVRestrictionFinder.name + ": Router Error");
				
			});
	}

	/**
	 * Function: scroll2SelectedRestrictions
	 * @param (object) event
	 * @returns () nothing
	 * Function that scrolls the sidebar to the clicked on restrictions
	 */
	scroll2SelectedRestrictions(event) {
		// Get all features close to click
		var pixel = event.pixel;
		//var foundFeatures = app.map.forEachFeatureAtPixel(pixel, {
		var featureLayer;
		var idList = [];
		var feature = app.map.forEachFeatureAtPixel(pixel, function (feature, layer) {
			featureLayer = layer;
			var featureName = featureLayer.get("title");
			if (featureName == "Route Restrictions") {
				showSidebar();
				activateSidebarTab(app.plugins.CVRestrictionFinder.tabNav);
				idList.push(feature.get("LOCATION_ID"));
			}
		});
		if (idList.length > 0) {
			// If you can find a matching restriction div/table with the current group id, scroll to it
			// Define the executeScroll function
			var executeScroll = function () {
				var currentScrollPosition = $("#RestrictionFinder-tab-content").scrollTop();
				var offset = Math.floor($("#" + idList[0]).offset().top - 130);
				var newScrollPosition = currentScrollPosition + offset;
				$("#" + idList[0]).effect("highlight", {}, 4000);
				$("#RestrictionFinder-tab-content").animate(
					{
						scrollTop: newScrollPosition,
						scrollLeft: 0,
					},
					1500,
				);
			};

			// Scoll to restriction after short pause
			setTimeout(function () {
				executeScroll();
			}, 500);
		}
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
				logger("ERROR", app.plugins.CVRestrictionFinder.name + ": Plugin failed to initialize");
				return;
			}

			if ($('head link[href="./application/plugins/CVRestrictionFinder/styles.css"]').length === 0) {
				$("head").append('<link rel="stylesheet" href="./application/plugins/CVRestrictionFinder/styles.css" type="text/css" />');
			}

			// Set class variables
			app.plugins.CVRestrictionFinder.tabNav = tabNav;
			app.plugins.CVRestrictionFinder.tabContent = tabContent;
			app.plugins.CVRestrictionFinder.bindDistanceAccordionHandlers();

			// Register single click
			app.plugins.CVRestrictionFinder.singleClick = app.map.on("click", function (event) {
				showSidebar();
				activateSidebarTab(app.plugins.CVRestrictionFinder.tabNav);
				app.plugins.CVRestrictionFinder.scroll2SelectedRestrictions(event);
			});

			//loop through the showRestrictionType array if length is greater than 0
			if (app.plugins.CVRestrictionFinder.showRestrictionType.length > 0) {
				$.each(app.plugins.CVRestrictionFinder.showRestrictionType, function (index, restrictionType) {
					if (restrictionType == "HORIZONTAL" || restrictionType == "VERTICAL" || restrictionType == "LENGTH") {
						$("#cvrf-dimension-group-container").show();
					}
					if (restrictionType == "WEIGHT-GVW" || restrictionType == "WEIGHT-1AXLE" || restrictionType == "WEIGHT-2AXLE" || restrictionType == "WEIGHT-3AXLE") {
						$("#cvrf-weight-group-container").show();
					}

					switch (restrictionType) {
						case "HORIZONTAL":
							$("#cvrf-width").show();
							break;
						case "VERTICAL":
							$("#cvrf-height").show();
							break;
						case "LENGTH":
							$("#cvrf-length").show();
							break;
						case "WEIGHT-GVW":
							$("#cvrf-weight").show();
							break;
						case "WEIGHT-1AXLE":
							$("#cvrf-weight-SA").show();
							break;
						case "WEIGHT-2AXLE":
							$("#cvrf-weight-TanA").show();
							break;
						case "WEIGHT-3AXLE":
							$("#cvrf-weight-TriA").show();
							break;
					}
				});
			} else {
				//If no restrictions are set to show, show all restriction inputs and headers
				$("#cvrf-dimension-group-container").show();
				$("#cvrf-weight-group-container").show();
				$("#cvrf-width").show();
				$("#cvrf-height").show();
				$("#cvrf-length").show();
				$("#cvrf-weight").show();
				$("#cvrf-weight-SA").show();
				$("#cvrf-weight-SA").show();
				$("#cvrf-weight-TanA").show();
				$("#cvrf-weight-TriA").show();
			}

			// Add 2 route point inputs to start with
			app.plugins.CVRestrictionFinder.addRoutePoint();
			app.plugins.CVRestrictionFinder.addRoutePoint();

			// Allow adding of route points if so configured
			if (app.plugins.CVRestrictionFinder.pcfg.allowWayPoints) {
				$("#cvrf-route-point-add-div").show();
				$("#cvrf-route-point-add-instructions").show();
				$("#simple-router-form #cvrf-route-point-add-btn").click(function () {
					app.plugins.CVRestrictionFinder.addRoutePoint();
				});
			}

			// Register get Directions Button
			$("#cvrf-directions-btn").click(function () {
				if ($(this).hasClass("active")) {
					$(this).removeClass("active");
					app.plugins.MultiFloatingWindow.close("directions");
				} else {
					$(this).addClass("active");
					app.plugins.CVRestrictionFinder.directions();
					trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Open Directions", null,null);
				}
			});

			// Register Clear All Button
			$("#cvrf-clear-all-btn").click(function () {
				app.plugins.CVRestrictionFinder.routePathLayer.setStyle(app.plugins.CVRestrictionFinder.primaryRouteStyle);
				app.plugins.CVRestrictionFinder.clearAll();
				trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Clear All", null,null);
			});

			// Register Reverse Route button
			$("#cvrf-reverse-route-btn").click(function () {
				app.plugins.CVRestrictionFinder.reverseRoute();
				trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Reverse Route", null,null);
			});

			if (!$("#cvrf-waypoints-file-input").length) {
				$(tabContent).append('<input id="cvrf-waypoints-file-input" type="file" accept=".json,application/json" style="display:none;">');
			}

			$("#cvrf-download-route-btn")
				.off("click.cvrfWaypoints")
				.on("click.cvrfWaypoints", function () {
					app.plugins.CVRestrictionFinder.downloadRouteWaypoints();
					trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Download Route Waypoints", null,null);
					
				});

			$("#cvrf-download-route-btn").prop("disabled", true);

			$("#cvrf-load-route-btn")
				.off("click.cvrfWaypoints")
				.on("click.cvrfWaypoints", function () {
					app.plugins.CVRestrictionFinder.openRouteWaypointsFilePicker();
					trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Open Route Waypoints File Picker", null,null);
				});

			$("#cvrf-waypoints-file-input")
				.off("change.cvrfWaypoints")
				.on("change.cvrfWaypoints", function (event) {
					var file = event.target.files && event.target.files[0] ? event.target.files[0] : null;
					app.plugins.CVRestrictionFinder.loadRouteWaypointsFromFile(file);
					trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Load Route Waypoints From File", null,null);
				});

			// Make the route points sortable (so user can change the order)
			$("#cvrf-route-points").sortable({
				update: function (event, ui) {
					app.plugins.CVRestrictionFinder.findRoute();
				},
			});

			/// Register show permittable route switch
			$("#cvrf-toggle-permittable-route-switch").click(function () {
				if ($(this).is(":checked")) {
					$("#cvrf-override-restrictions-btn").prop("disabled", false);
					app.plugins.CVRestrictionFinder.primaryRoutePartitionLayer.setStyle(app.plugins.CVRestrictionFinder.hiddenRouteStyle);
					app.plugins.CVRestrictionFinder.findPermittableRoute();
					
					
				} else {
					$("#cvrf-message").hide();
					$("#cvrf-override-restrictions-btn").removeClass("active").prop("disabled", true);
					$(".mfw-OverrideRestrictions").prop("disabled", true);
					app.plugins.MultiFloatingWindow.close("OverrideRestrictions");
					app.plugins.CVRestrictionFinder.permittableRouteLayer.getSource().clear();
					app.plugins.CVRestrictionFinder.permittableRoutePartitionLayer.getSource().clear();
					app.plugins.CVRestrictionFinder.permittableRoute = [];
					app.plugins.CVRestrictionFinder.updateSummary();
				}
			});

			$("#cvrf-override-restrictions-btn").click(function () {
				if ($(this).hasClass("active")) {
					$(this).removeClass("active");
					app.plugins.MultiFloatingWindow.close("OverrideRestrictions");
				} else {
					$(this).addClass("active");
					trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Override Restrictions", null,null);
					app.plugins.CVRestrictionFinder.overrideRestrictions();
				}
			});

			// Register DriveBC Closures Button
			$("#cvrf-toggle-dbc-closures-switch").click(function () {
				if ($(this).is(":checked")) {
					app.plugins.CVRestrictionFinder.getDBCClosures();
					app.plugins.CVRestrictionFinder.findRoute();
				} else {
					app.plugins.CVRestrictionFinder.clearDBCClosures();
					app.plugins.CVRestrictionFinder.findRoute();
				}
			});

			// Register Show Ownership Routes Button
			$("#cvrf-showOwnershipRoutes-btn").click(function () {
				if ($(this).is(":checked")) {
					trackAnalyticsEvent(app.plugins.CVRestrictionFinder.name, "Display Route Ownership", null,null);
					//Set Colour of Summary Distances to associated route partition colour
					$("#cvrf-distance-summary-MOTT").addClass("cvrf-summary-distance--mott");
					$("#cvrf-distance-summary-Fed").addClass("cvrf-summary-distance--federal");
					$("#cvrf-distance-summary-Local").addClass("cvrf-summary-distance--local");
					$("#cvrf-distance-summary-ferry").addClass("cvrf-summary-distance--ferry");

					//If Permittable Route is on
					if ($("#cvrf-toggle-permittable-route-switch").is(":checked")) {
						app.plugins.CVRestrictionFinder.permittableRoutePartitionLayer.setStyle(app.plugins.CVRestrictionFinder.getRoutePartitionStyle);
						app.plugins.CVRestrictionFinder.updateSummary();
					} else {
						app.plugins.CVRestrictionFinder.primaryRoutePartitionLayer.setStyle(app.plugins.CVRestrictionFinder.getRoutePartitionStyle);
						app.plugins.CVRestrictionFinder.updateSummary();
					}
				} else {
					//Set Colour of Summary Distances to black
					$("#cvrf-distance-summary-MOTT").removeClass("cvrf-summary-distance--mott");
					$("#cvrf-distance-summary-Fed").removeClass("cvrf-summary-distance--federal");
					$("#cvrf-distance-summary-Local").removeClass("cvrf-summary-distance--local");
					$("#cvrf-distance-summary-ferry").removeClass("cvrf-summary-distance--ferry");
					app.plugins.CVRestrictionFinder.primaryRoutePartitionLayer.setStyle(app.plugins.CVRestrictionFinder.hiddenRouteStyle);
					app.plugins.CVRestrictionFinder.permittableRoutePartitionLayer.setStyle(app.plugins.CVRestrictionFinder.hiddenRouteStyle);
					app.plugins.CVRestrictionFinder.updateSummary();
				}
			});

			//If route is generated, clear route layers and restrictions and re-run, if no route data is present, only run toggle all restrictions function
			$("#cvrf-height-input, #cvrf-weight-input, #cvrf-weight-SA-input, #cvrf-weight-TanA-input, #cvrf-weight-TriA-input, #cvrf-length-input, #cvrf-width-input").change(function () {
				var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.CVRestrictionFinder.tabContent)[0]);

				// Let spinner render before running heavy logic
				setTimeout(function () {
					app.plugins.CVRestrictionFinder.toggleAllRestrictionsLayer();

					if (app.plugins.CVRestrictionFinder.primaryRoute.length > 0) {
						$("#restriction-list").empty();
						app.plugins.CVRestrictionFinder.toggleAllRestrictionsLayer();
						app.plugins.CVRestrictionFinder.setRestrictionStatus(app.plugins.CVRestrictionFinder.routeRestrictions);
						app.plugins.CVRestrictionFinder.getRouteRestrictions();
						app.plugins.CVRestrictionFinder.findPermittableRoute();
					}

					spinner.stop();
				}, 50); // Delay just enough for the spinner to show
			});

			//Show hide features based on config settings
			//Config on/off Permittable Route feature
			if (app.plugins.CVRestrictionFinder.showPermittableRoute == true) {
				$("#cvrf-toggle-permittable-route-container").show();
			} else {
				$("#cvrf-toggle-permittable-route-container").hide();
			}

			//Config on/off Temporary Restrictions feature
			if (app.plugins.CVRestrictionFinder.showTemporaryRestrictions == true) {
				$("#cvrf-show-temporary-restrictions-container").show();
			} else {
				$("#cvrf-show-temporary-restrictions-container").hide();
			}

			//Config on/off showAllRestrictions feature
			if (app.plugins.CVRestrictionFinder.showAllRestrictions == true) {
				$("#cvrf-show-all-restrictions-container").show();
			} else {
				$("#cvrf-show-all-restrictions-container").hide();
			}
			//Config on/off show Route Ownershipe feature
			if (app.plugins.CVRestrictionFinder.showRouteOwnership == true) {
				$("#cvrf-toggle-showOwnershipRoutes-container").show();
			} else {
				$("#cvrf-toggle-showOwnershipRoutes-container").hide();
			}
			if (app.plugins.CVRestrictionFinder.showOverrideRestrictions == true) {
				$("#cvrf-override-restrictions-btn").show();
			} else {
				$("#cvrf-override-restrictions-btn").hide();
			}

			//Config on/off find permittable distance info
			if (app.plugins.CVRestrictionFinder.showPermittableDistanceInfo == true) {
				$("#cvrf-permittable-distance-accordion").show();
			} else {
				$("#cvrf-permittable-distance-accordion").hide();
			}

			//Config on/off find intersecting municipalities
			if (app.plugins.CVRestrictionFinder.showMunicipalSegments == true) {
				$(".cvrf-summary-municipality-distance").show();
			} else {
				$(".cvrf-summary-municipality-distance").hide();
			}

			//Config on/off find intersecting municipalities
			if (app.plugins.CVRestrictionFinder.showPolicySegments == true) {
				$(".cvrf-summary-policy-distance").show();
			} else {
				$(".cvrf-summary-policy-distance").hide();
			}

			//config on/off save/loadRoute
			$("#cvrf-download-route-btn").closest(".cvrf-waypoint-toolbox-group").toggle(app.plugins.CVRestrictionFinder.showSaveLoadRoute);
			if (app.plugins.CVRestrictionFinder.showSaveLoadRoute == true) {
				$("#cvrf-download-route-btn").show();
				$("#cvrf-load-route-btn").show();
			} else {
				$("#cvrf-download-route-btn").hide();
				$("#cvrf-load-route-btn").hide();
			}



			// Register Show all restrictions Button
			$("#cvrf-show-all-restrictions-btn").click(function () {
				if ($(this).is(":checked")) {
					$("#cvrf-show-temporary-restrictions-btn").prop("checked", false);
				}
				app.plugins.CVRestrictionFinder.toggleAllRestrictionsLayer();
			});
			$("#cvrf-show-temporary-restrictions-btn").click(function () {
				if ($(this).is(":checked")) {
					$("#cvrf-show-all-restrictions-btn").prop("checked", false);
				}
				app.plugins.CVRestrictionFinder.toggleAllRestrictionsLayer();
			});

			// Allow clicking an already active restriction tab to close it.
			// Track active state before Bootstrap handles the click.
			$(app.plugins.CVRestrictionFinder.tabContent)
				.off("mousedown.cvrfTabToggle click.cvrfTabToggle", ".card-header-tabs .nav-link[data-bs-toggle='tab']")
				.on("mousedown.cvrfTabToggle", ".card-header-tabs .nav-link[data-bs-toggle='tab']", function () {
					$(this).data("cvrfWasActive", $(this).hasClass("active"));
				})
				.on("click.cvrfTabToggle", ".card-header-tabs .nav-link[data-bs-toggle='tab']", function (event) {
					var tabLink = $(this);
					var wasActive = tabLink.data("cvrfWasActive") === true;
					tabLink.removeData("cvrfWasActive");

					if (!wasActive) {
						return;
					}

					event.preventDefault();
					event.stopImmediatePropagation();

					var restrictionCard = tabLink.closest(".card.mb-3");
					restrictionCard.find(".card-header-tabs .nav-link.active").removeClass("active").attr("aria-selected", "false");
					restrictionCard.find(".tab-content > .tab-pane").removeClass("show active");
				});

			//Retrieve status page from RDM API that contains total restriction count to be used in progress bar for splash screen
			//Add restrictions loader Spinner
			$("#cvrf-show-all-restrictions-label").append(`
				<span class="ms-2 spinner-border spinner-border-sm text-primary" role="status" id="cvrf-spinner">
					<span class="visually-hidden">Loading...</span>
				</span>
			`);
			getActiveRestrictions();

			//Function that retrieves all active restrictions from the RDM API
			function getActiveRestrictions() {
				var offset = 0;
				var limit = 500;
				//var filter  = "RESTRICTION_TYPE = HORIZONTAL";
				var activeRestrictions = [];

				//Filter condtion for if user wants to hide specific restriction types
				var filterCondition = app.plugins.CVRestrictionFinder.showRestrictionType.map((value) => "RESTRICTION_TYPE LIKE '%" + value + "%'").join(" OR ");
				//This is where to put load all restrictions
				var url = returnEnvironmentUrl(app.plugins.CVRestrictionFinder.pcfg.rdmApiEndPoint) + "/view/restrictions_active";
				function getActiveLocations(limit, offset) {
					$.ajax({
						type: "POST",
						url: url,
						dataType: "json",
						data: {
							limit: limit,
							offset: offset,
							filter: filterCondition,
						},
						xhrFields: {
							withCredentials: true,
						},
					})
						.done(function (data) {
							if (data.length == 0) {
								getRestrictions(activeRestrictions);
								//closeLoadingScreen();
							} else {
								$.merge(activeRestrictions, data);
								offset = offset + limit;
								getActiveLocations(limit, offset);
							}
						})
						.fail(function (jqxhr, settings, exception) {
							var error = "Error getting active restrictions (" + jqxhr.responseText + ")";
							//showLoadingScreen({progress: Math.round(currentPageCount/totalPageCount*100)});
							logger("ERROR", error);
						});
				}

				getActiveLocations(limit, offset);
			}
			//Get all restrictions
			function getRestrictions(activeRestrictions) {
				var locationList = [];
				//Create a new object of locations and their related restrictions

				$.each(activeRestrictions, function (index, location) {
					var ncvCount = 0;
					var tempCount = 0;
					var index = locationList.findIndex((item) => item.LOCATION_ID == location.LOCATION_ID);
					if (index === -1) {
						var lData = {};
						//Build Location information
						lData["LOCATION_ID"] = location.LOCATION_ID;
						lData["NETWORK_SEGMENT_ID"] = location.NETWORK_SEGMENT_ID;
						lData["LOCATION_ROAD_NAME"] = location.LOCATION_ROAD_NAME;
						lData["FEATURE_NAME"] = location.FEATURE_NAME;
						lData["FEATURE_SOURCE_SYSTEM"] = location.FEATURE_SOURCE_SYSTEM;
						lData["FEATURE_SOURCE_SYSTEM_KEY"] = location.FEATURE_SOURCE_SYSTEM_KEY;
						lData["TRAVEL_DIRECTION"] = location.TRAVEL_DIRECTION;
						lData["GEOMETRY"] = location.GEOMETRY;
						lData["STATUS"] = "Pass";
						lData["TEMPORARY"];
						var restrictionData = [];
						//Loop through restrictions that equal location ID and add to location data
						$.each(activeRestrictions, function (index, restriction) {
							//If restriction is for the same location, add to restriction data
							if (location.LOCATION_ID == restriction.LOCATION_ID) {
								//This is to flag the location that has a temporary restrictions for icon placement
								if (restriction.IS_TEMPORARY == 1) {
									lData["TEMPORARY"] = true;
								} else {
									lData["TEMPORARY"] = false;
								}
								var rData = {};
								var restrictionType = restriction.RESTRICTION_TYPE;
								var restrictionValue = restriction.PERMITABLE_VALUE;
								var laneType = restriction.LANE_TYPE;
								rData["RESTRICTION_ID"] = restriction.RESTRICTION_ID;
								rData["RESTRICTION_TRAVEL_DIRECTION"];
								rData["RESTRICTION_LANE_NUMBER"] = restriction.LANE_NUMBER;
								rData["RESTRICTION_TYPE"] = restrictionType;
								rData["LANE_TYPE"] = laneType;
								rData["PUBLIC_COMMENT"] = restriction.PUBLIC_COMMENT;
								//IF API call is internal only
								if (app.plugins.CVRestrictionFinder.pcfg.rdmApiEndPoint === "rdm-api") {
									rData["INTERNAL_COMMENT"] = restriction.INTERNAL_COMMENT;
								}
								rData["START_DATE"] = restriction.START_DATE;
								rData["END_DATE"] = restriction.END_DATE;
								rData["RESTRICTION_VALUE"] = restrictionValue;
								if (restrictionType == "NCV") {
									((rData["RESTRICTION_STATUS"] = "Fail"), (ncvCount += 1));
								} else {
									rData["RESTRICTION_STATUS"] = "Pass";
								}

								//This is to flag the location that has a temporary restrictions for icon placement
								if (restriction.IS_TEMPORARY == 1) {
									tempCount += 1;
								}

								rData["RESTRICTION_DIRECTION"] = restriction.TRAVEL_DIRECTION;
								restrictionData.push(rData);
							}
						});
						//This is to flag the location that has a temporary restrictions for icon placement
						if (tempCount > 0) {
							lData["TEMPORARY"] = true;
						} else {
							lData["TEMPORARY"] = false;
						}
						if (ncvCount > 0) {
							lData["STATUS"] = "Fail";
						} else {
							lData["STATUS"] = "Pass";
						}
						if (tempCount > 0) {
							lData["TEMPORARY"] = true;
						} else {
							lData["TEMPORARY"] = false;
						}
						lData["DATA"] = restrictionData;
						locationList.push(lData);
						//If location contains no restrictions, do not add to global list
						if (lData.DATA.length > 0) {
							app.plugins.CVRestrictionFinder.allRestrictions.push(lData);
						}
					}
				});
				//Remove restrictions loader Spinner
				$("#cvrf-spinner").remove();
				// Enable the location display switches once restrictions are loaded.
				$("#cvrf-show-all-restrictions-btn, #cvrf-show-temporary-restrictions-btn").prop("disabled", false);
			}

			// Log success
			logger("INFO", app.plugins.CVRestrictionFinder.name + ": Plugin successfully loaded");
		};
		// Add the tab
		addSideBarTab(this.tabName, this.tabContentFile, callback);
	}
}
