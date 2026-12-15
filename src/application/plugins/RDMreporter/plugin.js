class RDMreporter {
	
	/**
	 * Function: constructor
	 * @param () none
	 * @returns () nothing
	 * Function that initializes the class
	 */
	constructor() {
		this.name = "RDMreporter";
		this.version = 1.0;
		this.author = "Stephen Schmuland";
		this.pcfg = getPluginConfig(this.name);
		this.tabName = (this.pcfg.tabName) ? this.pcfg.tabName : "Reports";
		this.tabContentFile = "application/plugins/RDMreporter/tab-content.html";		
		this.intervalProcessId;
		this.featureStore = [];
		this.addPlugin();
	}
	/**
	 * Function: bsrReporter
	 * @param (integer) locationId
	 * @returns () nothing
	 * Compares BSR structures to the RDM active restrictions and flags structures that dont have restrictions 
	 */
	bsrReporter(){
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.RDMreporter.tabContent)[0]);
		var offset = 0;
		var limit = 250;
		var activeRestrictions = [];
		var rdmFeatures = [];
		function getActiveRestrictions(limit, offset) {
			$.ajax({
				type: "POST",
				url: returnEnvironmentUrl("rdm-api") + "/view/restrictions_active",
				//url: "https://tst-rdm.th.gov.bc.ca/api/view/restrictions_active",
				dataType: "json",
				data: {
					limit: limit,
					offset: offset,
				},
				xhrFields: {
					withCredentials: true
				}
			}).done(function (data) {
				if (data.length == 0) {
					getRestrictions(),
					getBSRData();
					
				} else {
					$.merge(activeRestrictions, data);
					offset = offset + limit;
					getActiveRestrictions(limit, offset);
				}
			}).fail(function (jqxhr, settings, exception) {
				spinner.stop();
				var error = "Error getting active restrictions (" + jqxhr.responseText + ")";
				logger("ERROR", error);
			});
		}
		getActiveRestrictions(limit, offset)
		function getRestrictions(){
			$.each(activeRestrictions, function (index, restriction) {
				//extract Feature IDs from restriction list and add to rdmFeatures
				var featureKey = restriction.FEATURE_SOURCE_SYSTEM_KEY;
				if (!rdmFeatures.includes(featureKey)) {
					//pad featurekey with starting 0s to match BMIS values
					let paddedNum = String(featureKey).padStart(5, '0');
					rdmFeatures.push(paddedNum);
					}
				})
			}
		var crWindow = $("<div id='rdmReporter-crwindow'></div>");
		var bsrData = $('<div class="rdmReporter-conflict-restriction-container"></div>')
		var statusFilter = $('\
							<div class="mb-2">\
							<label for="rdmReporter-bsr-status">Status</label>\
							<select id="rdmReporter-bsr-status" class="form-select">\
							<option value="">All statuses</option>\
							<option value="Restrictions Found">Restrictions Found</option>\
							<option value="No Restrictions Found">No Restrictions Found</option>\
							</select>\
							</div>');
		var bsrTable = $('\
							<table id="bsrTable" table class="table table-responsive table-hover">\
         					<thead>\
							<tr>\
							<th>Structure Number</th>\
							<th>Structure Name</th>\
							<th>Type</th>\
							<th>Status</th>\
							</tr>\
							</thead>\
							<tbody></tbody>\
							</table>')				
		statusFilter.find("select").on("change", function () {
			var selectedStatus = $(this).val();
			bsrTable.find("tbody tr").each(function () {
				$(this).toggle(!selectedStatus || $(this).data("status") === selectedStatus);
			});
		});
		bsrData.append(statusFilter, bsrTable);
		crWindow.append(bsrData);
		function getBSRData(){
			$.ajax({
			type: "GET",
			url: "../ogs-internal/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=big%3ABIG_STRUCTURE_ROAD_V&maxFeatures=10&srsName=EPSG%3A4326&outputFormat=application%2Fjson",
			//url: returnEnvironmentUrl("ogs-internal")+"/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=big%3ABIG_STRUCTURE_ROAD_V&maxFeatures=10&outputFormat=application%2Fjson",
			//url:"https://dev-motigeo.th.gov.bc.ca/ogs-internal/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=big%3ABIG_STRUCTURE_ROAD_V&maxFeatures=10000&srsName=EPSG:4326&outputFormat=application%2Fjson",
			timeout: 7500,
			dataType: "json",
			xhrFields: {
				withCredentials: true
			}
		})
		.done(function(result) {
			aggregateResults(result)	
		})
		.fail(function(jqxhr, settings, exception) {
			var error = "Error getting data";
			logger("ERROR", error);
			});
		}
		var bsrList = []
		var aggregateResults = function(data){
			$.each(data.features, function (index, BSR) {
				if(BSR.properties.STRUCTURE_TYPE =="BRIDGE"||BSR.properties.STRUCTURE_TYPE =="SIGN"){
					//var bsrStructureNumber = (BSR.properties.STRUCTURE_NO).replace(/^0+/, "");
					var bsrStructureNumber = BSR.properties.STRUCTURE_NO;
					if((bsrList.indexOf(bsrStructureNumber) !== -1)==false){
						var status = ''
						if(rdmFeatures.includes(bsrStructureNumber)){
							status = "Restrictions Found"
						}else{
							status = "No Restrictions Found"
						}
						//If no restrictions found, set background colour to red in table element
						var bsrTableBackground = '';
						if(status =="Restrictions Found"){
							bsrTableBackground = '#fff'
						}else{
							bsrTableBackground = '#dc35456e'
						}
						var bsrTableRow  = $('\
							<tr class="clickable" data-toggle="collapse" data-target="#group-of-rows-1" aria-expanded="false" aria-controls="group-of-rows-1" style ="background:'+bsrTableBackground+'">\
							<td>'+bsrStructureNumber+'</td>\
							<td>'+BSR.properties.STRUCTURE_NAME+'</td>\
							<td>'+BSR.properties.STRUCTURE_TYPE+'</td>\
							<td>'+status+'</td>\
							</tr>');
							bsrTableRow.data("status", status);
							bsrTableRow.data("x-coord", BSR.geometry.coordinates[0][0])
							bsrTableRow.data("y-coord", BSR.geometry.coordinates[0][1])
							bsrTableRow.click(function(){
								var xCoord = $(this).data("x-coord");
								var yCoord = $(this).data("y-coord");
								var coord = [xCoord,yCoord];
								var bsrGeometry = new ol.geom.Point(coord);
								var bsrGeometryInMapProjection = bsrGeometry.transform("EPSG:4326", app.map.getView().getProjection());
								var bsrFeature = new ol.Feature({ geometry: bsrGeometryInMapProjection });
								zoomToFeature(bsrFeature);
							})
							bsrTable.find("tbody").append(bsrTableRow);
						bsrList.push(bsrStructureNumber)
						}
					}
				})
				spinner.stop();
				app.plugins.MultiFloatingWindow.open("bsrReport", 'BSR Report', crWindow, 500, 300);
			}
	}
	/**
		 * Function: restrictionByLaneReporter 
		 * @param (integer) locationId
		 * @returns () nothing
		 * Checks to see if duplciate lane numbers occure at each location by direction
		 */
	restrictionByLaneReporter(){
		var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.RDMreporter.tabContent)[0]);
		var offset = 0;
		var limit = 250;
		var activeRestrictions = [];
		var rdmRestrictions = [];
		var rdmLocations = [];
		var filter = "RESTRICTION_TYPE ='VERTICAL'";
		function getActiveRestrictions(limit, offset) {
			$.ajax({
				type: "POST",
				url: returnEnvironmentUrl("rdm-api") + "/view/restrictions_active",
				//url: "https://tst-rdm.th.gov.bc.ca/api/view/restrictions_active",
				dataType: "json",
				data: {
					limit: limit,
					offset: offset,
					filter: filter,
				},
				xhrFields: {
					withCredentials: true
				}
			}).done(function (data) {
				if (data.length == 0) {
					getRestrictions(),
					getLaneErrors()
				} else {
					$.merge(activeRestrictions, data);
					offset = offset + limit;
					getActiveRestrictions(limit, offset);
				}
			}).fail(function (jqxhr, settings, exception) {
				spinner.stop();
				var error = "Error getting active restrictions (" + jqxhr.responseText + ")";
				logger("ERROR", error);
			});
		}
		getActiveRestrictions(limit, offset)
		function getRestrictions(){
			$.each(activeRestrictions, function (index, restriction) {
				if(!rdmLocations.includes(restriction.LOCATION_ID)) {
					rdmLocations.push(restriction.LOCATION_ID)}
				rdmRestrictions.push(restriction)
				})
			}
	var crWindow = $("<div id='rdmReporter-crwindow'></div>");
	var laneErrorData = $('<div class="rdmReporter-laneError-container"></div>')
	var laneErrorTable = $('\
				<table id="laneErrorTable" table class="table table-responsive table-hover">\
				<thead>\
				<tr>\
				<th>Location ID</th>\
				<th>Feature Name</th>\
				<th>Road Name</th>\
				<th>Direction</th>\
				<th>Error</th>\
				</tr>\
				</thead>\
				<tbody></tbody>\
				</table>')				

	//Get Lane Counts from restrictions at a location 
	function validateLaneCounts(restrictionList){
		var Lane1Count = 0;
		var Lane2Count = 0;
		var Lane3Count = 0;
		var Lane4Count = 0;
		var Lane5Count = 0;
		var nullLaneCount = 0;
		$.each(restrictionList, function (index, restriction) {
			if(restriction.LANE_NUMBER ==1){
				Lane1Count++
				}
			if(restriction.LANE_NUMBER ==2){
				Lane2Count++
				}
			if(restriction.LANE_NUMBER ==3){
				Lane3Count++
				}
			if(restriction.LANE_NUMBER ==4){
				Lane4Count++
				}
			if(restriction.LANE_NUMBER ==5){
				Lane5Count++
				}
			if(restriction.LANE_NUMBER  === null){
				nullLaneCount++
				}
		})
		if(Lane1Count>1 ||Lane2Count>1||Lane3Count>1||Lane4Count>1||Lane5Count>1){
			return "Error"
		}
	}
	function getLaneErrors(){
	//Sort restrictions into a list of Locations
		//Build out the location list from the restriction array
		$.each(rdmLocations, function (index, location) {
			var restrictionsByEast = [];
			var restrictionsByWest = [];
			var restrictionsBySouth = [];
			var restrictionsByNorth = [];
			var restrictionsByBoth = [];
			var locationID =  location;
			var laneCountError = "";
			var direction = "";
			var featureName = "";
			var roadName = '';
			var geometry = {};
			$.each(rdmRestrictions, function (index, restriction) {
				var restrictionDirection = restriction.TRAVEL_DIRECTION;
				if(locationID == restriction.LOCATION_ID){
					featureName = restriction.FEATURE_NAME;
					roadName = restriction.LOCATION_ROAD_NAME;
					geometry = restriction.GEOMETRY;
					if(restrictionDirection == "N"){
						direction = "N";
						restrictionsByNorth.push(restriction);
					}
					if(restrictionDirection == "S"){
						direction = "S";
						restrictionsBySouth.push(restriction);
					}
					if(restrictionDirection == "E"){
						direction = "E";
						restrictionsByEast.push(restriction);
					}
					if(restrictionDirection == "W"){
						direction = "W";
						restrictionsByWest.push(restriction);
					}
					if(restrictionDirection == "B"){
						direction = "B";
						restrictionsByBoth.push(restriction);
					}
				}
			})
			if(restrictionsByNorth.length>0){
				laneCountError = validateLaneCounts(restrictionsByNorth);
			}
			if(restrictionsBySouth.length>0){
				laneCountError = validateLaneCounts(restrictionsBySouth);
			}
			if(restrictionsByEast.length>0){
				laneCountError = validateLaneCounts(restrictionsByEast);
			}
			if(restrictionsByWest.length>0){
				laneCountError = validateLaneCounts(restrictionsByWest);
			}
			if(restrictionsByBoth.length>0){
				laneCountError = validateLaneCounts(restrictionsByBoth);
			}
			if(laneCountError =="Error"){
				var laneErrorTableRow  = $('\
				<tr class="clickable" data-toggle="collapse" data-target="#group-of-rows-1" aria-expanded="false" aria-controls="group-of-rows-1">\
				<td>'+locationID+'</td>\
				<td>'+featureName+'</td>\
				<td>'+roadName+'</td>\
				<td>'+direction+'</td>\
				<td>'+laneCountError+'</td>\
				</tr>');
				laneErrorTableRow.click(function(){
					var coord = geometry.coordinates;
					var restrictionGeometry = ol.proj.transform(coord, 'EPSG:3005', 'EPSG:4326');
					var restrictionGeometry = new ol.geom.Point(restrictionGeometry);
					var restrictionGeometryInMapProjection = restrictionGeometry.transform("EPSG:4326", app.map.getView().getProjection());
					var restrictionFeature = new ol.Feature({ geometry: restrictionGeometryInMapProjection });
					zoomToFeature(restrictionFeature);
					highlightFeature(restrictionFeature);
				})
				$(laneErrorTable).append(laneErrorTableRow);
				$(laneErrorData).append(laneErrorTable);
				$(crWindow).append(laneErrorData)	
			}
			
		})
	spinner.stop();	
	app.plugins.MultiFloatingWindow.open("laneErrorReport", 'Lane Count Errors', crWindow, 500, 300);
	}
	}
	/**
		 * Function: lastUpdate 
		 * @param (integer) locationId
		 * @returns () nothing
		 * Check to see the last update dates for active restrictions 
		 */
	lastUpdate(){
	var spinner = new Spinner(app.spinnerOptionsMedium).spin($(app.plugins.RDMreporter.tabContent)[0]);
	var offset = 0;
	var limit = 250;
	var activeRestrictions = [];
	var rdmRestrictions = [];

	
	function getActiveRestrictions(limit, offset) {
		$.ajax({
			type: "POST",
			url: returnEnvironmentUrl("rdm-api") + "/view/restrictions_active",
			//url: "https://tst-rdm.th.gov.bc.ca/api/view/restrictions_active",
			dataType: "json",
			data: {
				limit: limit,
				offset: offset,
			},
			xhrFields: {
				withCredentials: true
			}
		}).done(function (data) {
			if (data.length == 0) {
				getRestrictions(),
				getlastUpdates()
				
				
			} else {
				$.merge(activeRestrictions, data);
				offset = offset + limit;
				getActiveRestrictions(limit, offset);
			}
		}).fail(function (jqxhr, settings, exception) {
			spinner.stop();
			var error = "Error getting active restrictions (" + jqxhr.responseText + ")";
			logger("ERROR", error);
		});
	}
	getActiveRestrictions(limit, offset)
	function getRestrictions(){
		$.each(activeRestrictions, function (index, restriction) {
			rdmRestrictions.push(restriction)
			})
		}
	

	var crWindow = $("<div id='rdmReporter-crwindow'></div>");
	var lastUpdateData = $('<div class="rdmReporter-lastUpdate-container"></div>')
	var lastUpdateTable = $('\
				<table id="lastUpdate" table class="table table-responsive table-hover">\
				<thead>\
				<tr>\
				<th>Restriction ID</th>\
				<th>Location ID</th>\
				<th>Feature Name</th>\
				<th>Road Name</th>\
				<th>Last Updated</th>\
				</tr>\
				</thead>\
				<tbody></tbody>\
				</table>')				
	
	function getlastUpdates(){
		console.log(rdmRestrictions)
		$.each(rdmRestrictions, function (index, restriction) {
			var restrictionID = restriction.RESTRICTION_ID;
			var locationID = restriction.LOCATION_ID;
			var featureName = restriction.FEATURE_NAME;
			var roadName = restriction.LOCATION_ROAD_NAME;
			var lastUpdateDate = restriction.LAST_UPDATE_TIMESTAMP.date;
			
			var lastUpdateTableRow  = $('\
				<tr class="clickable" data-toggle="collapse" data-target="#group-of-rows-1" aria-expanded="false" aria-controls="group-of-rows-1">\
				<td>'+restrictionID+'</td>\
				<td>'+locationID+'</td>\
				<td>'+featureName+'</td>\
				<td>'+roadName+'</td>\
				<td>'+lastUpdateDate+'</td>\
				</tr>')
			
				$(lastUpdateTable).append(lastUpdateTableRow);
				$(lastUpdateData).append(lastUpdateTable);
				$(crWindow).append(lastUpdateData);	
				
				
				

		})
		app.plugins.MultiFloatingWindow.open("lastUpdateReport", "Last Updated Report", crWindow, 500, 300);
		spinner.stop();		
		

		}	

	}
	/**
	 * Function: addPlugin
	 * @param () none
	 * @returns () nothing
	 * Function that adds the plugin 
	 */
	addPlugin() {
	
		// Define Callback
		var callback = function(success, tabNav, tabContent){
			// Bail if failed
			if (!success) {
				logger("ERROR", app.plugins.RDMreporter.name + ": Plugin failed to initialize");
				return;
			}
			$("#rdmReporter-bsrReport_btn").click(function () {
				app.plugins.RDMreporter.bsrReporter();
			});
			$("#rdmReporter-restrictionsByLaneReport_btn").click(function () {
				app.plugins.RDMreporter.restrictionByLaneReporter();
			});
			$("#rdmReporter-lastUpdated_btn").click(function () {
				app.plugins.RDMreporter.lastUpdate();
			});
			// Set class variables
			app.plugins.RDMreporter.tabNav = tabNav;
			app.plugins.RDMreporter.tabContent = tabContent;

			// Log success
			logger("INFO", app.plugins.RDMreporter.name + ": Plugin successfully loaded");
		}

		// Add the tab
		addSideBarTab(this.tabName, this.tabContentFile, callback);


	}
}