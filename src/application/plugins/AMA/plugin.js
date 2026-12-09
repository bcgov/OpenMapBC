class AMA {
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "AMA";
		this.version = 1.0;
		this.author = "Stephen Schmuland";
		this.pcfg = getPluginConfig(this.name);
		this.tabName = this.pcfg.tabName ? this.pcfg.tabName : "About";
		this.tabContentFile = "application/plugins/AMA/tab-content.html";
		this.intervalProcessId;
		this.featureStore = [];
		this.addPlugin();
		this.data = [];
		this.featureData = [];
		this.RFIFeatures = {};
		this.singleClick = null;
		this.isPublic = this.pcfg.isPublic ? this.pcfg.isPublic : false;

		// Define and add the route path points hover layer
		this.roadLocation = new ol.layer.Vector({
			fields: [
				{
					name: "RFI_HIGHWAY_DESCRIPTION",
					title: true,
					searchable: true,
					nameTransform: function (name) {
						return "RFI_HIGHWAY_DESCRIPTION";
					},
				},
			],
			source: new ol.source.Vector({}),
			style: new ol.style.Style({
				image: new ol.style.Circle({
					radius: 4,
					stroke: new ol.style.Stroke({
						color: "rgba(255, 255, 255)",
						width: 2,
					}),
					fill: new ol.style.Fill({ color: "rgba(255, 0, 0)" }),
				}),
				text: new ol.style.Text({
					text: "Test Label",
					align: "Left",
					size: "12px",

					//stroke: new Stroke({color: "#ffffff", width:3}),
				}),
			}),
		});
		this.roadLocation.setZIndex(606);
		app.map.addLayer(this.roadLocation);
	}

	/**
	 * Function: scroll2SelectedAMA
	 * @param (object) event
	 * @returns () nothing
	 * Function that scrolls the sidebar to the clicked on AMA Boundaries
	 */
	scroll2SelectedAMA(event) {
		// Get all features close to click
		var pixel = event.pixel;
		var featureLayer;
		var idList = [];
		var feature = app.map.forEachFeatureAtPixel(pixel, function (feature, layer) {
			featureLayer = layer;
			var featureName = featureLayer.get("title");
			if (featureName == "Area Manager Areas") {
				idList.push(feature.get("AMA_ID"));
			}
		});
		if (idList.length > 0) {
			// If you can find a matching restriction div/table with the current group id, scroll to it
			// Define the executeScroll function
			var executeScroll = function () {
				var currentScrollPosition = $("#AreaManagerAreas-tab-content").scrollTop();
				var offset = Math.floor($("#" + idList[0]).offset().top - 130);
				var newScrollPosition = currentScrollPosition + offset;
				$("#" + idList[0]).effect("highlight", {}, 4000);
				$("#AreaManagerAreas-tab-content").animate(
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
	 * Function: getAMAContactInfo
	 * @param None
	 * @returns () nothing
	 * Function to get the attribution data from the AMA WFS Layer
	 */

	getAMAContactInfo() {
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.AMA.tabContent)[0]);
		var featureData = [];

		var typeNames = "hwy:DSA_AREA_MANAGER_AREA";
		var url = "../ogs-internal/ows";
		if (app.plugins.AMA.isPublic == true) {
			typeNames = "hwy:DSA_AREA_MANAGER_AREA_PUBLIC_V";
			url = returnEnvironmentUrl("ogs-public") + "/ows";
		}
		


		// Build the request url
		var options = {
			service: "WFS",
			version: "2.0.0",
			request: "GetFeature",
			typeNames: typeNames,
			outputFormat: "application/json",
			srsName: app.map.getView().getProjection().getCode(),
		};
		// Issue the request
		$.ajax({
			type: "GET",
			url: url,
			dataType: "json",
			data: options,
		})
			// Handle the response
			.done(function (response) {
				featureData.push(response);
				app.plugins.AMA.featureData.push(response);
				app.plugins.AMA.generateAMAContactView(featureData);
				spinner.stop();
			})
			// Handle a failure
			.fail(function (jqxhr, settings, exception) {
				logger("ERROR", "AMA: Error getting service areas for office");
			});
	}

	/**
	 * Function: filterByRoadName
	 * @param None
	 * @returns () nothing
	 * Function to get the attribution data from the AMA WFS Layer
	 */
	filterByRoadName(value) {
		app.plugins.AMA.roadLocation.getSource().clear();
		$("#AMA-message").empty();
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.AMA.tabContent)[0]);

		//set all AMA contact cards to hidden
		$.each(app.plugins.AMA.featureData[0].features, function (index, feature) {
			var AMA_ID = feature.properties.AMA_ID;
			$("#" + AMA_ID).hide();
		});

		var roadList = [];
		var cqlFilter = "RFI_HIGHWAY_DESCRIPTION ilike '%" + value + "%'";
		var options = {
			service: "WFS",
			version: "2.0.0",
			request: "GetFeature",
			typeNames: "WHSE_IMAGERY_AND_BASE_MAPS.MOT_ROAD_FEATURES_INVNTRY_SP",
			outputFormat: "application/json",
			maxFeatures: 5,
			//count: 4, // as of 2023 a single office covers no more than 3 service areas
			srsName: app.map.getView().getProjection().getCode(),
			cql_filter: cqlFilter,
		};

		// Issue the request
		$.ajax({
			type: "GET",
			url: returnEnvironmentUrl("bcgw-public") + "/ows",
			dataType: "json",
			data: options,
		})
			// Handle the response
			.done(function (response) {
				app.plugins.AMA.RFIFeatures = response;
				app.plugins.AMA.findRoadWithinPolygon();
				//$.each(response.features, function (index, roadFeature) {
				//push(roadFeature)
				//	findRoadWithinPolygon(roadFeature)
				if (response.features.length == 0) {
					$("<p>Route Cannot Be Found</p>").appendTo("#AMA-message");
				}
				spinner.stop();
				//})
			})
			// Handle a failure
			.fail(function (jqxhr, settings, exception) {
				logger("ERROR", "AMA: Error getting service areas for office");
				spinner.stop();
			});
	}

	/**
	 * Function: getAMAContactInfo
	 * @param None
	 * @returns () nothing
	 * Function to get the attribution data from the AMA WFS Layer
	 */
	generateAMAContactView(featureData) {
		var contactList = [];
		this.data = contactList;
		//Loop throguh featuredata and extract contact object and sort by AMA_ID
		$.each(featureData[0].features, function (index, data) {
			data.properties["GEOMETRY"] = data.geometry;
			contactList.push(data.properties);
		});
		contactList.sort((a, b) => a.SERVICE_AREA_NUMBER - b.SERVICE_AREA_NUMBER);
		var contactListElement = $("#AMA-contact-list");

		$.each(contactList, function (index, contact) {
			var AMACard = $(`<div id="${contact.AMA_ID}" class="card mb-3" style="border: 3px solid rgb(0 51 102);border-radius: 9px;"></div>`).appendTo(contactListElement);
			var AMACardHeader = $(`<h6 class="card-header">${contact.AREA_MANAGER_AREA} - ${contact.RAM_NAME}</h6>`).appendTo(AMACard);
			var AMACardBody = $(`<div class="card-body" style="display: flex;flex-direction: column;align-items: center;"></div>`).appendTo(AMACard);

			// FLEX ROW: Name + Contacts on same line
			var row = $(`<div class="ama-row" style="padding-bottom: 10px;display:flex;align-items:center;justify-content: space-evenly;width:100%;flex-direction: column;"></div>`).appendTo(AMACardBody);
			var addtionalinfoRow = $(`<div class="ama-addtional-contacts" style="display: flex;flex-direction: column;align-content: space-around;align-items: baseline;"></div>`).appendTo(AMACardBody);
			// Name (no wrapping)
			$(`<div id="AMA-area-manager-input" style="font-weight:bold; ">Area Manager: ${contact.RAM_NAME}</div>`).appendTo(row);

			// Contact buttons container
			var AMACardContacts = $(`<div class="AMA-filter-group input-group input-group-sm mb-2 rf-waypoint ui-sortable-handle" id="AMA-filter-group" style="display:flex;"></div>`).appendTo(row);

			if (app.plugins.AMA.isPublic == false) {
				// Cell button
				var cell = $(`<button tabindex="-1" id="AMA-cell-contact" title="${contact.RAM_CELL_NUMBER}" class="btn btn-sm btn-outline-secondary" type="button">
						<img src="application/plugins/AMA/img/mdi--cellphone.png" width="20" height="22" style="vertical-align:text-bottom;">
					</button>`).appendTo(AMACardContacts);
				cell.click(function () {
					location.href = "tel:" + contact.RAM_CELL_NUMBER;
				});
				if (contact.RAM_CELL_NUMBER == null) cell.prop("disabled", true);
			}

			// Phone button
			var phone = $(`<button tabindex="-1" id="AMA-phone-contact" title="${contact.RAM_OFFICE}" class="btn btn-sm btn-outline-secondary" type="button">
                    <img src="application/plugins/AMA/img/mdi--phone.png" width="20" height="22" style="vertical-align:text-bottom;">
                   </button>`).appendTo(AMACardContacts);
			phone.click(function () {
				location.href = "tel:" + contact.RAM_OFFICE;
			});
			if (contact.RAM_OFFICE == null) phone.prop("disabled", true);

			if (app.plugins.AMA.isPublic == false) {
				// Radio button
				var radio = $(`<button tabindex="-1" id="AMA-radio-contact" title="${contact.RAM_RADIO}" class="btn btn-sm btn-outline-secondary" type="button">
						<img src="application/plugins/AMA/img/mdi--radio-handheld.png" width="20" height="22" style="vertical-align:text-bottom;">
					</button>`).appendTo(AMACardContacts);
				radio.click(function () {
					showModalDialog("Radio Call Sign", contact.RAM_RADIO, "sm", false);
				});
				if (contact.RAM_RADIO == null) radio.prop("disabled", true);
			}

			// Email button
			var email = $(`<button tabindex="-1" id="AMA-email-contact" title="${contact.RAM_EMAIL}" class="btn btn-sm btn-outline-secondary" type="button">
                    <img src="application/plugins/AMA/img/mdi--email-plus-outline.png" width="20" height="22" style="vertical-align:text-bottom;">
                   </button>`).appendTo(AMACardContacts);
			email.click(function () {
				location.href = "mailto:" + contact.RAM_EMAIL;
			});
			if (contact.RAM_EMAIL == null) email.prop("disabled", true);

			// Click header to zoom to feature
			AMACardHeader.click(function () {
				app.map
					.getLayers()
					.getArray()
					.forEach(function (layer) {
						if (layer.getSource().getFeatures) {
							var features = layer.getSource().getFeatures();
							$.each(features, function (index, feature) {
								var featureID = feature.get("AMA_ID");
								if (featureID == contact.AMA_ID) {
									highlightFeature(feature);
									zoomToFeature(feature);
								}
							});
						}
					});
			});

			//OpsManager Contact div
			var opsManagerContainer = $(`<div class="AMA-opsmanager" style="padding-bottom: 10px;font-size: 12px;display:flex;align-items:center;justify-content: center;align-content: center;"></div>`).appendTo(addtionalinfoRow);
			//contact buttons container
			var opsManagerContacts = $(`<div class="AMA-opsmanager-contacts input-group" id="AMA-opsmanager-contacts" style="padding-right: 16px;display:flex;width: auto;"></div>`).appendTo(opsManagerContainer);
			// Ops Manager Cell button
			if (app.plugins.AMA.isPublic == false) {
				var opsCell = $(`<button tabindex="-1" id="AMA-opsmanager-cell-contact" title="${contact.OPS_MANAGER_CELL}" class="btn btn-sm btn-outline-secondary" type="button">
						<img src="application/plugins/AMA/img/mdi--cellphone.png" width="20" height="22" style="vertical-align:text-bottom;">
					</button>`).appendTo(opsManagerContacts);
				opsCell.click(function () {
					location.href = "tel:" + contact.OPS_MANAGER_CELL;
				});
				if (contact.OPSM_CELL_NUMBER == null) opsCell.prop("disabled", true);
			}

			//phone button
			var opsPhone = $(`<button tabindex="-1" id="AMA-opsmanager-phone-contact" title="${contact.OPSM_OFFICE}" class="btn btn-sm btn-outline-secondary" type="button">
					<img src="application/plugins/AMA/img/mdi--phone.png" width="20" height="22" style="vertical-align:text-bottom;">
				   </button>`).appendTo(opsManagerContacts);
			opsPhone.click(function () {
				location.href = "tel:" + contact.OPSM_OFFICE;
			});
			if (contact.OPSM_OFFICE == null) opsPhone.prop("disabled", true);

			// Ops Manager Email button
			var opsEmail = $(`<button tabindex="-1" id="AMA-opsmanager-email-contact" title="${contact.OPSM_EMAIL}" class="btn btn-sm btn-outline-secondary" type="button">
                    <img src="application/plugins/AMA/img/mdi--email-plus-outline.png" width="20" height="22" style="vertical-align:text-bottom;">
                   </button>`).appendTo(opsManagerContacts);
			opsEmail.click(function () {
				location.href = "mailto:" + contact.OPSM_EMAIL;
			});
			if (contact.OPSM_EMAIL == null) opsEmail.prop("disabled", true);

			//container containing title and naeme
			var opsManagerTitleAndNameContainer = $(`<div class="ama-title-and-name" style="display:flex;flex-direction: column;"></div>`).appendTo(opsManagerContainer);
			//Ops Manager Title div
			$(`<div id="AMA-opsmanager-title" style="font-weight:bold;">${contact.SERVICE_AREA_NAME} Operations Manager</div>`).appendTo(opsManagerTitleAndNameContainer);
			//Ops Manager Name div
			$(`<div id="AMA-opsmanager-name" style="font-weight: 400;">${contact.OPSM_NAME}</div>`).appendTo(opsManagerTitleAndNameContainer);

			//District Manager Contact div
			var DmanagerContainer = $(`<div class="AMA-Dmanager" style="padding-bottom: 10px;font-size: 12px;display:flex;align-items:center;justify-content: center;align-content: center;"></div>`).appendTo(addtionalinfoRow);
			//contact buttons container
			var DmanagerContacts = $(`<div class="AMA-Dmanager-contacts input-group" id="AMA-Dmanager-contacts" style="padding-right: 16px;display:flex;width: auto;"></div>`).appendTo(DmanagerContainer);

			if (app.plugins.AMA.isPublic == false) {
				// District Manager Cell button
				var dManagerCell = $(`<button tabindex="-1" id="AMA-Dmanager-cell-contact" title="${contact.DM_CELL_NUMBER}" class="btn btn-sm btn-outline-secondary" type="button">
						<img src="application/plugins/AMA/img/mdi--cellphone.png" width="20" height="22" style="vertical-align:text-bottom;">
					</button>`).appendTo(DmanagerContacts);
				dManagerCell.click(function () {
					location.href = "tel:" + contact.DM_CELL_NUMBER;
				});
				if (contact.DM_CELL_NUMBER == null) dManagerCell.prop("disabled", true);
			}

			//phone button
			var dManagerPhone = $(`<button tabindex="-1" id="AMA-Dmanager-phone-contact" title="${contact.DM_OFFICE}" class="btn btn-sm btn-outline-secondary" type="button">
					<img src="application/plugins/AMA/img/mdi--phone.png" width="20" height="22" style="vertical-align:text-bottom;">
				   </button>`).appendTo(DmanagerContacts);
			dManagerPhone.click(function () {
				location.href = "tel:" + contact.DM_OFFICE;
			});
			if (contact.DM_OFFICE == null) dManagerPhone.prop("disabled", true);

			// District Manager Email button
			var dManagerEmail = $(`<button tabindex="-1" id="AMA-Dmanager-email-contact" title="${contact.DM_EMAIL}" class="btn btn-sm btn-outline-secondary" type="button">
                    <img src="application/plugins/AMA/img/mdi--email-plus-outline.png" width="20" height="22" style="vertical-align:text-bottom;">
                   </button>`).appendTo(DmanagerContacts);
			dManagerEmail.click(function () {
				location.href = "mailto:" + contact.DM_EMAIL;
			});
			if (contact.DM_EMAIL == null) dManagerEmail.prop("disabled", true);

			//container containing title and naeme
			var DmanagerTitleAndNameContainer = $(`<div class="ama-title-and-name" style="display:flex;flex-direction: column;"></div>`).appendTo(DmanagerContainer);
			//District Manager Title div
			$(`<div id="AMA-Dmanager-title" style="font-weight:bold;">${contact.DISTRICT_NAME} District Manager</div>`).appendTo(DmanagerTitleAndNameContainer);
			//District Manager Name div
			$(`<div id="AMA-Dmanager-name" style="font-weight: 400;">${contact.DM_NAME}</div>`).appendTo(DmanagerTitleAndNameContainer);

			// -------------------------------
			// ACCORDION INSIDE THE CARD
			// -------------------------------

			// Accordion content (hidden)
			var accordion = $(`<div class="accordion-content" style="display: none; margin-top: 10px; padding: 10px; border-top: 1px solid rgb(204, 204, 204); flex-direction: column; align-items: center;"></div>`);

			var motRegionsContainer = $(`<div class="AMA-mot-regions" style="padding-bottom: 10px;font-size: 12px;display:flex;align-items:center;justify-content: center;align-content: center;"></div>`).appendTo(accordion);
			$(`<div style="display: flex;padding: 8px;font-size: 14px;flex-direction: column;align-items: center;"><strong>Region</strong> ${contact.REGION_NAME}</div>`).appendTo(motRegionsContainer);
			$(`<div style="display: flex;padding: 8px;font-size: 14px;flex-direction: column;align-items: center;"><strong>District</strong> ${contact.DISTRICT_NAME}</div>`).appendTo(motRegionsContainer);
			$(`<div style="display: flex;padding: 8px;font-size: 14px;flex-direction: column;align-items: center;"><strong>Service Area</strong> ${contact.SERVICE_AREA_NAME}</div>`).appendTo(motRegionsContainer);

			if (contact.CONCESSION) {
				$(`<div style="font-size: 14px;"><strong>Concession:</strong> ${contact.CONCESSION}</div>`).appendTo(accordion);
			}

			var addtionalInfoContactsContainer = $(
				`<div class="AMA-addtional-info-contacts" style="padding-bottom: 10px;font-size: 12px;display:flex;align-items: flex-start;justify-content: center;align-content: center;flex-direction: column;"></div>`,
			).appendTo(accordion);

			if (app.plugins.AMA.isPublic == false) {
				
				//BAM Contact div
				var BamContainer = $(`<div class="AMA-BAM" style="padding-top: 10px;padding-bottom: 10px;font-size: 12px;display:flex;align-items:center;justify-content: center;align-content: center;"></div>`).appendTo(
					addtionalInfoContactsContainer,
				);
				//contact buttons container
				var BAMContacts = $(`<div class="AMA-BAM-contacts input-group" id="AMA-BAM-contacts" style="padding-right: 16px;display:flex;width: auto;"></div>`).appendTo(BamContainer);
				// BAM Cell button
				var BAMCell = $(`<button tabindex="-1" id="AMA-BAM-cell-contact" title="${contact.BAM_CELL_NUMBER}" class="btn btn-sm btn-outline-secondary" type="button">
						<img src="application/plugins/AMA/img/mdi--cellphone.png" width="20" height="22" style="vertical-align:text-bottom;">
					</button>`).appendTo(BAMContacts);
				BAMCell.click(function () {
					location.href = "tel:" + contact.BAM_CELL_NUMBER;
				});

				//phone button
				var BAMPhone = $(`<button tabindex="-1" id="AMA-BAM-phone-contact" title="${contact.BAM_OFFICE}" class="btn btn-sm btn-outline-secondary" type="button">
						<img src="application/plugins/AMA/img/mdi--phone.png" width="20" height="22" style="vertical-align:text-bottom;">
					</button>`).appendTo(BAMContacts);
				BAMPhone.click(function () {
					location.href = "tel:" + contact.BAM_OFFICE;
				});

				// BAM Email button
				var BAMEmail = $(`<button tabindex="-1" id="AMA-BAM-email-contact" title="${contact.BAM_EMAIL}" class="btn btn-sm btn-outline-secondary" type="button">
						<img src="application/plugins/AMA/img/mdi--email-plus-outline.png" width="20" height="22" style="vertical-align:text-bottom;">
					</button>`).appendTo(BAMContacts);
				BAMEmail.click(function () {
					location.href = "mailto:" + contact.BAM_EMAIL;
				});

				// Disable buttons if null
				if (contact.BAM_CELL_NUMBER == null) BAMCell.prop("disabled", true);
				if (contact.BAM_EMAIL == null) BAMEmail.prop("disabled", true);
				if (contact.BAM_OFFICE == null) BAMPhone.prop("disabled", true);

				//container containing title and naeme
				var BAMTitleAndNameContainer = $(`<div class="ama-title-and-name" style="display:flex;flex-direction: column;"></div>`).appendTo(BamContainer);
				//Ops Manager Title div
				$(`<div id="AMA-BAM-title" style="font-weight:bold;">${contact.SERVICE_AREA_NAME} Bridge Area Manager</div>`).appendTo(BAMTitleAndNameContainer);
				//Ops Manager Name div
				$(`<div id="AMA-BAM-name" style="font-weight: 400;">${contact.BAM_NAME}</div>`).appendTo(BAMTitleAndNameContainer);
			}

			
			//Maintenance Contractor Contact div
			var mContractorContainer = $(`<div class="AMA-mContractor" style="padding-top: 10px;padding-bottom: 10px;font-size: 12px;display:flex;align-items:center;justify-content: center;align-content: center;"></div>`).appendTo(
				addtionalInfoContactsContainer,
			);
			//Maintenance Contractor buttons container
			var mContractorContacts = $(`<div class="AMA-mContractor-contacts input-group" id="AMA-mContractor-contacts" style="padding-right: 16px;display:flex;width: auto;"></div>`).appendTo(mContractorContainer);

			//phone button
			var opsPhone = $(`<button tabindex="-1" id="AMA-mContractor-phone-contact" title="${contact.MAINTENANCE_CONTRACTOR_PHONE}" class="btn btn-sm btn-outline-secondary" type="button">
					<img src="application/plugins/AMA/img/mdi--phone.png" width="20" height="22" style="vertical-align:text-bottom;">
				</button>`).appendTo(mContractorContacts);
			opsPhone.click(function () {
				location.href = "tel:" + contact.MAINTENANCE_CONTRACTOR_PHONE;
			});

			// Disable buttons if null
			if (contact.MAINTENANCE_CONTRACTOR_PHONE == null) opsPhone.prop("disabled", true);

			//container containing title and naeme
			var mContractorTitleAndNameContainer = $(`<div class="ama-title-and-name" style="display:flex;flex-direction: column;"></div>`).appendTo(mContractorContainer);
			//Maintenance Contractor Title div
			$(`<div id="AMA-mContractor-title" style="font-weight:bold;">Maintenance Contractor</div>`).appendTo(mContractorTitleAndNameContainer);
			//Maintenance Contractor Name div
			$(`<div id="AMA-mContractor-name" style="font-weight: 400;">${contact.MAINTENANCE_CONTRACTOR}</div>`).appendTo(mContractorTitleAndNameContainer);
			

			
			//District Office Contacts Contact div
			var dOfficeContainer = $(`<div class="AMA-dOffice" style="padding-top: 10px;padding-bottom: 10px;font-size: 12px;display:flex;align-items:center;justify-content: center;align-content: center;"></div>`).appendTo(
				addtionalInfoContactsContainer,
			);
			//District Office Contacts buttons container
			var dOfficeContacts = $(`<div class="AMA-dOffice-contacts input-group" id="AMA-dOffice-contacts" style="padding-right: 16px;display:flex;width: auto;"></div>`).appendTo(dOfficeContainer);

			//phone button
			var opsPhone = $(`<button tabindex="-1" id="AMA-dOffice-phone-contact" title="${contact.DISTRICT_OFFICE_PRIMARY_NUMBER}" class="btn btn-sm btn-outline-secondary" type="button">
					<img src="application/plugins/AMA/img/mdi--phone.png" width="20" height="22" style="vertical-align:text-bottom;">
				</button>`).appendTo(dOfficeContacts);
			opsPhone.click(function () {
				location.href = "tel:" + contact.DISTRICT_OFFICE_PRIMARY_NUMBER;
			});

			// Disable buttons if null
			if (contact.DISTRICT_OFFICE_PRIMARY_NUMBER == null) opsPhone.prop("disabled", true);

			//container containing title and naeme
			var dOfficeTitleAndNameContainer = $(`<div class="ama-title-and-name" style="display:flex;flex-direction: column;"></div>`).appendTo(dOfficeContainer);
			//Maintenance Contractor Title div
			$(`<div id="AMA-dOffice-title" style="font-weight:bold;">${contact.DISTRICT_NAME} District Office</div>`).appendTo(dOfficeTitleAndNameContainer);
			

			accordion.appendTo(AMACardBody);

			// Toggle button inside card
			var toggleBtn = $(`<button class="btn btn-primary btn-sm mt-2">Details</button>`).appendTo(AMACardBody);

			// Toggle logic
			toggleBtn.click(function () {
				accordion.slideToggle(200);

				// Optional: change button text
				if (toggleBtn.text() === "Details") {
					toggleBtn.text("Hide");
				} else {
					toggleBtn.text("Details");
				}
			});
		});
	}

	findRoadWithinPolygon() {
		//Loops over each road feature, grabs first coordinate pair and does a point within to the ama polygons, those with positive hits the contact card is shown
		$.each(app.plugins.AMA.RFIFeatures.features, function (index, roadFeature) {
			var RouteName = roadFeature.properties.RFI_HIGHWAY_DESCRIPTION;
			var line;
			//Switch OL geometry type based on linetype
			switch (roadFeature.geometry.type) {
				case "LineString":
					var RFIFeature = new ol.Feature({ geometry: new ol.geom.LineString(roadFeature.geometry.coordinates) });
					var RFIFeature4326 = transformFeature(RFIFeature, app.map.getView().getProjection(), "EPSG:4326");
					line = turf.lineString(RFIFeature4326.getGeometry().getCoordinates());
					break;
				case "MultiLineString":
					var RFIFeature = new ol.Feature({ geometry: new ol.geom.MultiLineString(roadFeature.geometry.coordinates) });
					var RFIFeature4326 = transformFeature(RFIFeature, app.map.getView().getProjection(), "EPSG:4326");
					line = turf.multiLineString(RFIFeature4326.getGeometry().getCoordinates());
					break;
			}
			//Calculates length and the midpoint of a line
			var length = turf.length(line, { units: "kilometers" });
			var midLength = length / 2;
			var options = { units: "kilometers" };
			//IF multistring, rebuild to lineString using first array
			if (line.geometry.type == "MultiLineString") {
				line = turf.lineString(line.geometry.coordinates[0]);
			}
			var along = turf.along(line, midLength, options);
			var pointFeature = new ol.Feature({
				geometry: new ol.geom.Point(along.geometry.coordinates), // Set the point coordinates
			});

			// Build the style and apply it
			var newStyle = new ol.style.Style({
				image: new ol.style.Circle({
					radius: 4,
					stroke: new ol.style.Stroke({
						color: "rgba(255, 255, 255)",
						width: 2,
					}),
					fill: new ol.style.Fill({ color: "rgba(255, 0, 0)" }),
				}),

				// Used for debugging
				text: new ol.style.Text({
					text: RouteName,
					font: "bold 13px serif",
					offsetX: 50,
					offsetY: -10,
					fill: new ol.style.Fill({ color: "#FF0000" }),
					stroke: new ol.style.Stroke({ color: "#ffffff" }),
				}),
			});

			//Transfer the properties
			var properties = {};
			properties["RFI_HIGHWAY_DESCRIPTION"] = RouteName;
			pointFeature.setProperties(properties);

			var pointFeature3857 = transformFeature(pointFeature, "EPSG:4326", app.map.getView().getProjection());
			pointFeature3857.setStyle(newStyle);
			app.plugins.AMA.roadLocation.getSource().addFeature(pointFeature3857);

			$.each(app.plugins.AMA.featureData[0].features, function (index, AMAFeature) {
				var routePathPointFeature = new ol.Feature({ geometry: new ol.geom.Polygon(AMAFeature.geometry.coordinates) });
				if (AMAFeature.geometry.coordinates.length > 1) {
					routePathPointFeature = new ol.Feature({ geometry: new ol.geom.MultiPolygon(AMAFeature.geometry.coordinates) });
				}
				var featurePoly = convertOpenLayersFeatureToTurfFeature(routePathPointFeature, "EPSG:3857");
				var intersect = turf.booleanIntersects(line, featurePoly);
				if (intersect == true) {
					$("#" + AMAFeature.properties.AMA_ID).show();
				}
			});
		});
	}

	//app.plugins.RestrictionFinder_v2.routeRestrictionInfoLayer.getSource().addFeature(restrictionFeature3857);

	/**
	 * Function: toggleContactList
	 * @param () none
	 * @returns () nothing
	 * Function that shows and hides contacts based on filter value
	 */
	toggleContactList(value) {
		//Searches through each attribute listed below and looks for value based on value entered
		$.each(app.plugins.AMA.data, function (index, contact) {
			var contactName = contact.RAM_NAME.toLowerCase();
			var opsManagerName = contact.OPSM_NAME.toLowerCase();
			var districtManagerName = contact.DM_NAME.toLowerCase();
			var SA = contact.SERVICE_AREA_NAME.toLowerCase();
			var District = contact.DISTRICT_NAME.toLowerCase();
			var Region = contact.REGION_NAME.toLowerCase();
			if (contactName.includes(value) == false && opsManagerName.includes(value) == false && districtManagerName.includes(value) == false && SA.includes(value) == false && District.includes(value) == false && Region.includes(value) == false) {
				$("#" + contact.AMA_ID).hide();
			} else {
				$("#" + contact.AMA_ID).show();
			}
		});
	}
	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin
	 */
	addPlugin() {
		// Define Callback
		var callback = function (success, tabNav, tabContent) {
			// Bail if failed
			if (!success) {
				logger("ERROR", app.plugins.AMA.name + ": Plugin failed to initialize");
				return;
			}

			// Set class variables
			app.plugins.AMA.tabNav = tabNav;
			app.plugins.AMA.tabContent = tabContent;

			// Register single click
			app.plugins.AMA.singleClick = app.map.on("click", function (event) {
				// Resolve the feature before opening the sidebar moves and resizes the map.
				app.plugins.AMA.scroll2SelectedAMA(event);
				//activate sidebar menu for AMA plugin
				showSidebar();
				activateSidebarTab(app.plugins.AMA.tabNav);
			});

			//Contacts filter, searches for key words on the variables listed
			let timeout;
			$("#myInput").on("keyup", function () {
				clearTimeout(timeout);
				timeout = setTimeout(function () {
					var value = $("#myInput").val().toLowerCase();
					if (value.length > 0) {
						if ($("#AMA-RFI-Button").hasClass("active")) {
							app.plugins.AMA.filterByRoadName(value);
						} else {
							app.plugins.AMA.toggleContactList(value);
						}
					} else {
						$.each(app.plugins.AMA.featureData[0].features, function (index, feature) {
							var AMA_ID = feature.properties.AMA_ID;
							$("#" + AMA_ID).show();
						});
					}
				}, 800);
			});

			//Get current location and filter data by only showing the boundary that user is inside
			$(".AMA-get-geolocation-btn").click(function () {
				$("#AMA-message").empty();
				$("#AMA-RFI-Button").removeClass("active");
				var myfunction = function (coords) {
					$("#myInput").val(coords[0] + ", " + coords[1]);
					//convert point to turf points
					var points = turf.points([coords]);
					app.map
						.getLayers()
						.getArray()
						.forEach(function (layer) {
							if (layer.getSource().getFeatures) {
								var features = layer.getSource().getFeatures();
								$.each(features, function (index, feature) {
									//convert feature to turf feature
									var featurePoly = convertOpenLayersFeatureToTurfFeature(feature, "EPSG:3857");
									//Run turf function to find if point falls within a polygon
									var ptsWithin = turf.pointsWithinPolygon(points, featurePoly);
									if (ptsWithin.features.length == 0) {
										$("#" + featurePoly.properties.AMA_ID).hide();
									} else {
										$("#" + featurePoly.properties.AMA_ID).show();
										highlightFeature(feature);
									}
								});
							}
						});
				};
				getGeoLocation(myfunction);
			});

			const contextMenu = document.getElementById("customMenu");
			let rightClickCoordinate = null;

			/* // Right-click event to show custom menu
			app.map.getViewport().addEventListener("contextmenu", (event) => {
				event.preventDefault(); // Prevent default browser menu

				// Get map coordinates
				const pixel = app.map.getEventPixel(event);
				rightClickCoordinate = app.map.getCoordinateFromPixel(pixel);
				alert(rightClickCoordinate);

				// Position the menu at the pointer's location
				contextMenu.style.top = `${event.clientY}px`;
				contextMenu.style.left = `${event.clientX}px`;
				contextMenu.style.display = "block";
			});
 */
			// Hide menu on left-click
			app.map.getViewport().addEventListener("click", () => {
				contextMenu.style.display = "none";
			});

			// Show Coordinates
			function showCoordinates() {
				if (rightClickCoordinate) {
					const lonLat = ol.proj.toLonLat(rightClickCoordinate);
					alert(`Coordinates: ${lonLat[0].toFixed(6)}, ${lonLat[1].toFixed(6)}`);
				}
			}

			// Add a marker at clicked location
			function addMarker() {
				if (!rightClickCoordinate) return;

				const marker = new ol.Feature({
					geometry: new ol.geom.Point(rightClickCoordinate),
				});

				const vectorSource = new ol.source.Vector({
					features: [marker],
				});

				const vectorLayer = new ol.layer.Vector({
					source: vectorSource,
					style: new ol.style.Style({
						image: new ol.style.Circle({
							radius: 6,
							fill: new ol.style.Fill({ color: "red" }),
							stroke: new ol.style.Stroke({ color: "white", width: 2 }),
						}),
					}),
				});

				app.map.addLayer(vectorLayer);
			}

			//Clear filter and rerun toggleContactList
			$(".AMA-clear-filter").click(function () {
				$("#myInput").val("");
				app.plugins.AMA.roadLocation.getSource().clear();
				$("#AMA-message").empty();
				$.each(app.plugins.AMA.featureData[0].features, function (index, feature) {
					var AMA_ID = feature.properties.AMA_ID;
					$("#" + AMA_ID).show();
				});
			});

			//Turn on RFI Filter Option
			$("#AMA-RFI-Button").click(function () {
				$("#AMA-message").empty();
				if ($(this).hasClass("active")) {
					$(this).removeClass("active");
				} else {
					$(this).addClass("active");
					$("#myInput").val("");
				}
			});

			//get AMA data
			app.plugins.AMA.getAMAContactInfo();

			// Log success
			logger("INFO", app.plugins.AMA.name + ": Plugin successfully loaded");
		};

		// Add the tab
		addSideBarTab(this.tabName, this.tabContentFile, callback);
	}
}
