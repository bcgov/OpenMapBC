/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 *
 *          File: analytics.js  (for admin dashboard)
 *       Purpose: Analytics tab - KPI dashboard and events-with-geometry map.
 *         Notes: Data is read from GET /api/admin/analytics/{name}, which is
 *                available to every signed-in user and restricted to their
 *                permitted realms.
 *
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

var ANALYTICS_SOURCES = ["kpi", "config-usage", "session-duration", "plugin-usage", "user-agent-totals", "geometry-counts"];
var ANALYTICS_PAGE_SIZE = 500;
var ANALYTICS_MAX_PAGES = 400;
var ANALYTICS_TOP_N = 15;
var ANALYTICS_WMS_URL = "../../ogs-internal/ows";
var ANALYTICS_WMS_LAYER = "twm:TWM_ANALYTICS_EVENTS_WITH_GEOMETRY";
var ANALYTICS_HEATMAP_STYLE = "TWM_ANALYTICS_EVENTS_HEATMAP";
// British Columbia bounding box (lon/lat): west, south, east, north
var ANALYTICS_BC_EXTENT = [-139.06, 48.3, -114.03, 60.0];
// Must match data/styles/analytics-events-with-geometry.sld
var ANALYTICS_ACTION_COLOURS = { "Find Route": "#1677e8", "Route Modified": "#e08a19", "Show Permittable Route": "#20a36a", "Map Click": "#d64550" };
var ANALYTICS_PALETTE = [
	"#1677e8", "#20a36a", "#8c4de8", "#e08a19", "#d64550", "#168c9b", "#c2185b", "#7cb342", "#5c6bc0", "#ef6c00",
	"#00897b", "#ad1457", "#3949ab", "#f9a825", "#6d4c41", "#00acc1", "#8e24aa", "#43a047", "#e53935", "#546e7a"
];

var analyticsRecords = {};
var analyticsLoaded = false;
var analyticsLoading = false;
var analyticsLoadGeneration = 0;
var analyticsLastUpdate = null;
var analyticsGranularity = "day";
var analyticsStartDate = "";
var analyticsEndDate = "";
var analyticsCharts = {};
var analyticsMap = null;
var analyticsBasemaps = {};
var analyticsGeometryLayer = null;
var analyticsHeatmapLayer = null;
var analyticsGeometryCqlFilter = null;
var analyticsMapFitted = false;
var analyticsSavedMapView = null;
var analyticsIdentifyGeneration = 0;
var analyticsPacificDateFormatter = new Intl.DateTimeFormat("en-US", {
	timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit"
});
// Applications the signed-in user may view analytics for: [{ appRealm, appName }]
var analyticsApps = [];

/**
 * Function: analyticsNormalizeDate
 * @param (mixed) value - date string or sqlsrv date object ({ date: "..." })
 * @returns (string) YYYY-MM-DD or ""
 */
function analyticsNormalizeDate(value) {
	if (!value) return "";
	if (typeof value === "object" && value.date) return String(value.date).substring(0, 10);
	return String(value).substring(0, 10);
}

/**
 * Function: analyticsRecordDate
 * @param (object) record - analytics record
 * @returns (string) normalized date for the record
 */
function analyticsRecordDate(record) {
	return analyticsNormalizeDate(record && (record.DATE || record.ACTIVITY_DATE || record.FIRST_SEEN));
}

/**
 * Function: analyticsIsoWeekStart
 * @param (string) dateString - date in YYYY-MM-DD format
 * @returns (string) start date of the ISO week for the given date
 */
function analyticsIsoWeekStart(dateString) {
	var parts = dateString.split("-");
	var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
	date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
	return date.toISOString().substring(0, 10);
}

/**
 * Function: analyticsPeriodKey
 * @param (string) dateString - date in YYYY-MM-DD format
 * @param (string) granularity - "year", "month", "week", or "day"
 * @returns (string) period key for the given date and granularity
 */
function analyticsPeriodKey(dateString, granularity) {
	if (!dateString) return "";
	if (granularity === "year") return dateString.substring(0, 4);
	if (granularity === "month") return dateString.substring(0, 7);
	if (granularity === "week") return analyticsIsoWeekStart(dateString);
	return dateString;
}

/**
 * Function: analyticsFormatDate
 * @param (string) dateString - date in YYYY-MM-DD format
 * @param (object) options - options for toLocaleDateString
 * @returns (string) formatted date string
 */
function analyticsFormatDate(dateString, options) {
	return new Date(dateString + "T00:00:00Z").toLocaleDateString(undefined, $.extend({ timeZone: "UTC" }, options));
}

/**
 * Function: analyticsFormatPeriodKey
 * @param (string) key - period key
 * @param (string) granularity - "year", "month", or "week"
 * @returns (string) formatted period key
 */
function analyticsFormatPeriodKey(key, granularity) {
	if (granularity === "year") return key;
	if (granularity === "month") return analyticsFormatDate(key + "-01", { month: "short", year: "numeric" });
	return analyticsFormatDate(key, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Function: analyticsFormatNumber
 * @param (number|string) value - numeric value to format
 * @returns (string) formatted number
 */
function analyticsFormatNumber(value) {
	var number = Number(value);
	return isFinite(number) ? number.toLocaleString() : String(value || "0");
}

/**
 * Function: analyticsFormatDuration
 * @param (number|string) value - duration in seconds
 * @returns (string) formatted duration as "Xm Ys"
 */
function analyticsFormatDuration(value) {
	var seconds = Math.max(0, Number(value) || 0);
	return Math.floor(seconds / 60) + "m " + Math.round(seconds % 60) + "s";
}

/**
 * Function: analyticsPalette
 * @param (number) count - number of colors needed
 * @returns (array) array of color strings
 */
function analyticsPalette(count) {
	var colours = [];
	for (var index = 0; index < count; index++) {
		if (index < ANALYTICS_PALETTE.length) colours.push(ANALYTICS_PALETTE[index]);
		else colours.push("hsl(" + Math.round((index * 137.508) % 360) + ", 65%, " + (40 + (index % 3) * 10) + "%)");
	}
	return colours;
}

/**
 * Function: analyticsRealmRecords
 * @param (string) source - analytics source name
 * @returns (array) records for the selected realm and application (all permitted realms/applications when none is selected)
 */
function analyticsRealmRecords(source) {
	var records = Array.isArray(analyticsRecords[source]) ? analyticsRecords[source] : [];
	var realm = String($("#analyticsRealmFilter").val() || "").toLowerCase();
	var application = String($("#analyticsAppFilter").val() || "");
	if (!realm && !application) return records;
	return records.filter(function(record) {
		if (realm && String(record.APP_REALM || "").toLowerCase() !== realm) return false;
		return !application || String(record.CONFIG_NAME || "") === application;
	});
}

/**
 * Function: analyticsAppNamesForRealm
 * @param (string) realm - selected realm ("" for all permitted realms)
 * @returns (array) sorted, unique application names the user may select
 */
function analyticsAppNamesForRealm(realm) {
	var names = {};
	var matchesRealm = function(value) { return !realm || String(value || "").toLowerCase() === realm.toLowerCase(); };
	analyticsApps.forEach(function(app) {
		if (app.appName && matchesRealm(app.appRealm)) names[app.appName] = true;
	});
	(analyticsRecords["config-usage"] || []).forEach(function(record) {
		if (record.CONFIG_NAME && matchesRealm(record.APP_REALM)) names[record.CONFIG_NAME] = true;
	});
	return Object.keys(names).sort(function(first, second) { return first.localeCompare(second, undefined, { sensitivity: "base" }); });
}

/**
 * Function: populateAnalyticsAppFilter
 * @returns () nothing
 * Function that lists every application in the permitted realms and populates the application filter dropdown
 */
function populateAnalyticsAppFilter() {
	var select = $("#analyticsAppFilter");
	var current = String(select.val() || "");
	var names = analyticsAppNamesForRealm(String($("#analyticsRealmFilter").val() || ""));
	select.empty().append(new Option("All applications", ""));
	names.forEach(function(name) { select.append($("<option></option>").val(name).text(name)); });
	select.val(names.indexOf(current) !== -1 ? current : "");
	select.prop("disabled", !names.length);
}

/**
 * Function: analyticsPacificDate
 * @returns (string) current Pacific calendar date
 */
function analyticsPacificDate(now) {
	var parts = {};
	analyticsPacificDateFormatter.formatToParts(now || new Date()).forEach(function(part) {
		parts[part.type] = part.value;
	});
	return parts.year + "-" + parts.month + "-" + parts.day;
}

/**
 * Function: analyticsHasCustomRange
 * @returns (boolean) true if a custom date range is set, false otherwise
 */
function analyticsHasCustomRange() {
	return !!(analyticsStartDate && analyticsEndDate);
}

function analyticsReportDates(today) {
	if (analyticsHasCustomRange()) return { startDate: analyticsStartDate, endDate: analyticsEndDate };
	var start = today;
	if (analyticsGranularity === "week") start = analyticsIsoWeekStart(today);
	if (analyticsGranularity === "month") start = today.substring(0, 7) + "-01";
	if (analyticsGranularity === "year") start = today.substring(0, 4) + "-01-01";
	return { startDate: start, endDate: today };
}

/**
 * Function: analyticsPeriodRecords
 * @param (array) records
 * @returns (array) records within the custom range or current Pacific day/week/month/year
 * Undated datasets are returned unfiltered.
 */
function analyticsPeriodRecords(records) {
	if (!records.some(function(record) { return analyticsRecordDate(record); })) return records;
	var dates = analyticsReportDates(analyticsPacificDate());
	return records.filter(function(record) {
		var date = analyticsRecordDate(record);
		return date >= dates.startDate && date <= dates.endDate;
	});
}

/**
 * Function: analyticsPeriodLabel
 * @returns (string) human-readable label for the current analytics period and filters
 */
function analyticsPeriodLabel() {
	var realm = String($("#analyticsRealmFilter").val() || "");
	var application = String($("#analyticsAppFilter").val() || "");
	var realmText = realm ? (realm.charAt(0).toUpperCase() + realm.slice(1)) + " realm" : "All permitted realms";
	if (application) realmText += " \u2022 " + application;
	if (analyticsHasCustomRange()) {
		return realmText + " \u2022 Custom range: " + analyticsFormatPeriodKey(analyticsStartDate, "day") + " \u2013 " + analyticsFormatPeriodKey(analyticsEndDate, "day");
	}
	var key = analyticsPeriodKey(analyticsPacificDate(), analyticsGranularity);
	var periodText;
	if (analyticsGranularity === "week") {
		var end = new Date(key + "T00:00:00Z");
		end.setUTCDate(end.getUTCDate() + 6);
		periodText = "Current week: " + analyticsFormatPeriodKey(key, "day") + " \u2013 " + analyticsFormatPeriodKey(end.toISOString().substring(0, 10), "day");
	} else if (analyticsGranularity === "month") {
		periodText = "Current month: " + analyticsFormatDate(key + "-01", { month: "long", year: "numeric" });
	} else if (analyticsGranularity === "year") {
		periodText = "Current year: " + key;
	} else {
		periodText = "Today: " + analyticsFormatPeriodKey(key, "day");
	}
	return realmText + " \u2022 " + periodText;
}

/**
 * Function: analyticsAggregateKpis
 * @param (array) records - KPI view rows, either KPI_NAME/KPI_VALUE rows or wide metric columns
 * @returns (object) metric name => aggregated value
 */
function analyticsAggregateKpis(records) {
	var result = {};
	var scores = {};
	var durationCount = 0;
	var scoreMetrics = { MOST_USED_APP: "MOST_USED_APP_SESSIONS", MOST_USED_PLUGIN: "MOST_USED_PLUGIN_EVENTS" };
	var isScoreMetric = function(name) { return name === "MOST_USED_APP_SESSIONS" || name === "MOST_USED_PLUGIN_EVENTS"; };
	var addMetric = function(name, value, record) {
		if (value === undefined || value === null || value === "") return;
		if (name === "AVG_SESSION_DURATION_SECONDS") {
			result[name] = (Number(result[name]) || 0) + (Number(value) || 0);
			durationCount++;
		} else if (isScoreMetric(name)) {
			if (scores[name] !== undefined) return;
			result[name] = Math.max(Number(result[name]) || 0, Number(value) || 0);
		} else if (scoreMetrics[name]) {
			var scoreName = scoreMetrics[name];
			var score = Number(record[scoreName] !== undefined ? record[scoreName] : record[scoreName.toLowerCase()]) || 0;
			if (result[name] === undefined || score >= (scores[scoreName] || 0)) {
				result[name] = value;
				scores[scoreName] = score;
				result[scoreName] = score;
			}
		} else if (isFinite(Number(value))) {
			result[name] = (Number(result[name]) || 0) + Number(value);
		} else if (result[name] === undefined) {
			result[name] = value;
		}
	};
	records.forEach(function(record) {
		if (!record || typeof record !== "object") return;
		var kpiName = record.KPI_NAME || record.kpi_name || record.KPI_KEY || record.kpiKey || record.NAME || record.name;
		if (kpiName) {
			var value = record.KPI_VALUE !== undefined && record.KPI_VALUE !== null ? record.KPI_VALUE : (record.VALUE !== undefined ? record.VALUE : record.value);
			addMetric(String(kpiName).trim().toUpperCase(), value, record);
			return;
		}
		Object.keys(record).forEach(function(key) {
			var name = String(key).trim().toUpperCase();
			if (["APP_REALM", "CONFIG_NAME", "DATE", "ANALYTIC_ID"].indexOf(name) !== -1) return;
			addMetric(name, record[key], record);
		});
	});
	if (durationCount) result.AVG_SESSION_DURATION_SECONDS = result.AVG_SESSION_DURATION_SECONDS / durationCount;
	return result;
}

/**
 * Function: analyticsMetric
 * @param (object) metrics - metrics object
 * @param (array) aliases - array of possible metric keys
 * @param (any) fallback - fallback value if none of the aliases exist
 * @returns (any) value of the first matching alias or the fallback
 */
function analyticsMetric(metrics, aliases, fallback) {
	for (var i = 0; i < aliases.length; i++) {
		if (Object.prototype.hasOwnProperty.call(metrics, aliases[i])) return metrics[aliases[i]];
	}
	return fallback;
}

/**
 * Function: renderAnalyticsKpis
 * @returns () nothing
 * Function that renders the analytics KPI cards based on aggregated metrics
 */
function analyticsAverageSessionDuration(records) {
	var seconds = 0;
	var sessions = 0;
	records.forEach(function(record) {
		seconds += Number(record.SESSION_DURATION_SECONDS_SUM) || 0;
		sessions += Number(record.SESSION_COUNT) || 0;
	});
	return sessions ? seconds / sessions : 0;
}

function renderAnalyticsKpis() {
	var metrics = analyticsAggregateKpis(analyticsPeriodRecords(analyticsRealmRecords("kpi")));
	// KPI rows are per app and day, so derive cross-app figures from the detailed sources
	var sessions = analyticsPeriodRecords(analyticsRealmRecords("session-duration"));
	metrics.AVG_SESSION_DURATION_SECONDS = analyticsAverageSessionDuration(sessions);
	var appSessionTotals = {};
	analyticsPeriodRecords(analyticsRealmRecords("config-usage")).forEach(function(record) {
		if (!record.CONFIG_NAME) return;
		appSessionTotals[record.CONFIG_NAME] = (appSessionTotals[record.CONFIG_NAME] || 0) + (Number(record.SESSION_COUNT) || 0);
	});
	var topApp = analyticsTopEntries(appSessionTotals, 1)[0];
	if (topApp) {
		metrics.MOST_USED_APP = topApp;
		metrics.MOST_USED_APP_SESSIONS = appSessionTotals[topApp];
	}
	var pluginTotals = analyticsPluginTotals();
	var topPlugin = analyticsTopEntries(pluginTotals, 1)[0];
	if (topPlugin) {
		metrics.MOST_USED_PLUGIN = topPlugin;
		metrics.MOST_USED_PLUGIN_EVENTS = pluginTotals[topPlugin];
	}
	var cards = [
		{ icon: "oi-people", label: "Daily Sessions", value: analyticsFormatNumber(analyticsMetric(metrics, ["TOTAL_USERS", "USER_COUNT", "USERS"], 0)) },
		{ icon: "oi-rocket", label: "App Loads", value: analyticsFormatNumber(analyticsMetric(metrics, ["TODAY_APP_LOADS", "APP_LOADS", "TOTAL_APP_LOADS"], 0)) },
		{ icon: "oi-map-marker", label: "Map Interactions", value: analyticsFormatNumber(analyticsMetric(metrics, ["MAP_INTERACTIONS", "TOTAL_MAP_INTERACTIONS"], 0)) },
		{ icon: "oi-clock", label: "Avg. Session Duration", value: analyticsFormatDuration(analyticsMetric(metrics, ["AVG_SESSION_DURATION_SECONDS", "AVG_SESSION_DURATION", "AVERAGE_SESSION_DURATION_SECONDS", "SESSION_DURATION_SECONDS"], 0)) },
		{ icon: "oi-puzzle-piece", label: "Plugin Interactions", value: analyticsFormatNumber(analyticsMetric(metrics, ["PLUGIN_INTERACTIONS", "TOTAL_PLUGIN_INTERACTIONS", "PLUGIN_EVENTS"], 0)) },
		{ icon: "oi-broadcast", label: "Active Sessions", value: analyticsFormatNumber(analyticsMetric(metrics, ["ACTIVE_SESSIONS", "CURRENT_ACTIVE_SESSIONS", "OPEN_SESSIONS"], 0)) }
	];
	var appSessions = analyticsMetric(metrics, ["MOST_USED_APP_SESSIONS", "TOP_APP_SESSIONS", "MOST_ACTIVE_APP_SESSIONS"], null);
	var pluginEvents = analyticsMetric(metrics, ["MOST_USED_PLUGIN_EVENTS", "TOP_PLUGIN_EVENTS"], null);
	var details = [
		{ label: "Most Used App", value: analyticsMetric(metrics, ["MOST_USED_APP", "TOP_APP", "FAVOURITE_APP", "CONFIG_NAME", "MOST_ACTIVE_APP"], "No data"), suffix: appSessions !== null ? analyticsFormatNumber(appSessions) + " sessions" : "" },
		{ label: "Most Used Plugin", value: analyticsMetric(metrics, ["MOST_USED_PLUGIN", "TOP_PLUGIN", "FAVOURITE_PLUGIN"], "No data"), suffix: pluginEvents !== null ? analyticsFormatNumber(pluginEvents) + " events" : "" },
		{ label: "Routes Generated", value: analyticsFormatNumber(analyticsMetric(metrics, ["ROUTES_GENERATED", "TOTAL_ROUTES", "TOTAL_ROUTE_EVENTS", "FIND_ROUTE_EVENTS"], 0)), suffix: "Find Route events" }
	];
	var cardGrid = $("#analyticsKpiCards").empty();
	cards.forEach(function(card) {
		var item = $("<div class='analytics-kpi-card'></div>");
		item.append($("<span class='oi analytics-kpi-icon' aria-hidden='true'></span>").addClass(card.icon));
		var text = $("<div></div>");
		text.append($("<div class='analytics-kpi-label'></div>").text(card.label));
		text.append($("<div class='analytics-kpi-value'></div>").text(card.value));
		cardGrid.append(item.append(text));
	});
	var detailGrid = $("#analyticsKpiDetails").empty();
	details.forEach(function(detail) {
		var item = $("<div class='analytics-kpi-detail'></div>");
		item.append($("<div class='analytics-kpi-detail-label'></div>").text(detail.label));
		item.append($("<div class='analytics-kpi-detail-value'></div>").text(String(detail.value)).attr("title", String(detail.value)));
		if (detail.suffix) item.append($("<div class='analytics-kpi-detail-suffix'></div>").text(detail.suffix));
		detailGrid.append(item);
	});
}

/**
 * Function: renderAnalyticsChart
 * @param (string) canvasId
 * @param (string) type - Chart.js chart type
 * @param (array) labels
 * @param (array) datasets
 * @param (object) options - additional Chart.js options
 * @returns () nothing
 * Function that creates or updates a chart in place, showing an empty state when there is no data
 */
function renderAnalyticsChart(canvasId, type, labels, datasets, options) {
	var canvas = document.getElementById(canvasId);
	if (!canvas || typeof Chart === "undefined") return;
	var container = $(canvas).parent();
	container.find(".analytics-empty").remove();
	if (!labels.length) {
		if (analyticsCharts[canvasId]) {
			analyticsCharts[canvasId].destroy();
			delete analyticsCharts[canvasId];
		}
		$(canvas).addClass("d-none");
		container.append($("<div class='analytics-empty'></div>").text("No data for the selected period"));
		return;
	}
	$(canvas).removeClass("d-none");
	var chartOptions = $.extend(true, {
		responsive: true,
		maintainAspectRatio: false,
		plugins: { legend: { display: datasets.length > 1, position: "bottom", labels: { boxWidth: 12 } } }
	}, options || {});
	var chart = analyticsCharts[canvasId];
	if (chart && chart.config.type === type) {
		chart.data.labels = labels;
		chart.data.datasets = datasets;
		chart.options = chartOptions;
		chart.update("none");
		return;
	}
	if (chart) chart.destroy();
	analyticsCharts[canvasId] = new Chart(canvas, { type: type, data: { labels: labels, datasets: datasets }, options: chartOptions });
}

/**
 * Function: analyticsTopEntries
 * @param (object) totals - key-value pairs of totals
 * @param (number) limit - maximum number of top entries to return
 * @returns (array) array of top keys sorted by their totals
 */
function analyticsTopEntries(totals, limit) {
	return Object.keys(totals).sort(function(first, second) { return totals[second] - totals[first]; }).slice(0, limit);
}

/**
 * Function: renderAnalyticsHorizontalBar
 * @param (string) canvasId
 * @param (object) totals - key-value pairs of totals
 * @param (string) label - label for the dataset
 * @param (string) colourSingle - optional single color for the bars
 * @returns () nothing
 * Function that renders a horizontal bar chart for the top entries
 */
function renderAnalyticsHorizontalBar(canvasId, totals, label, colourSingle) {
	var keys = analyticsTopEntries(totals, ANALYTICS_TOP_N);
	renderAnalyticsChart(canvasId, "bar", keys, [{
		label: label,
		data: keys.map(function(key) { return totals[key]; }),
		backgroundColor: colourSingle ? colourSingle : analyticsPalette(keys.length)
	}], { indexAxis: "y", scales: { x: { beginAtZero: true }, y: { ticks: { autoSkip: false } } } });
}

/**
 * Function: populateAnalyticsSelect
 * @param (string) selector
 * @param (array) records
 * @param (string) field
 * @returns () nothing
 * Function that refreshes a filter select's options while preserving the current selection
 */
function populateAnalyticsSelect(selector, records, field) {
	var select = $(selector);
	var current = String(select.val() || "");
	var values = {};
	records.forEach(function(record) { values[record[field] || "Unknown"] = true; });
	if (current) values[current] = true;
	select.find("option:not(:first)").remove();
	Object.keys(values).sort().forEach(function(value) {
		select.append($("<option></option>").val(value).text(value));
	});
	select.val(current);
}

/**
 * Function: analyticsMatches
 * @param (object) record - analytics record
 * @param (string) field - field name to match
 * @param (string) value - value to match against
 * @returns (boolean) true if the record matches the value for the given field, false otherwise
 */
function analyticsMatches(record, field, value) {
	return !value || (record[field] || "Unknown") === value;
}

/**
 * Function: renderAnalyticsTrend
 * @returns () nothing
 * Function that renders the trend line chart for analytics events over time
 */
function renderAnalyticsTrend() {
	var records = analyticsRealmRecords("config-usage");
	if (analyticsHasCustomRange()) records = analyticsPeriodRecords(records);
	var buckets = {};
	records.forEach(function(record) {
		var date = analyticsRecordDate(record);
		if (!date) return;
		var key = analyticsPeriodKey(date, analyticsGranularity);
		buckets[key] = (buckets[key] || 0) + (Number(record.EVENT_COUNT) || 0);
	});
	var keys = Object.keys(buckets).sort();
	// Daily view shows only the most recent 30 days so the chart stays readable
	if (analyticsGranularity === "day" && keys.length > 30) keys = keys.slice(keys.length - 30);
	renderAnalyticsChart("analyticsTrendChart", "line", keys.map(function(key) { return analyticsFormatPeriodKey(key, analyticsGranularity); }), [{
		label: "Events",
		data: keys.map(function(key) { return buckets[key]; }),
		borderColor: "#1677e8",
		backgroundColor: "rgba(22, 119, 232, 0.12)",
		fill: true,
		tension: 0.25,
		pointRadius: 3
	}], { scales: { y: { beginAtZero: true } } });
}

/**
 * Function: renderAnalyticsTopApplications
 * @returns () nothing
 * Function that renders the top applications based on session count
 */
function renderAnalyticsTopApplications() {
	var totals = {};
	analyticsPeriodRecords(analyticsRealmRecords("config-usage")).forEach(function(record) {
		var name = record.CONFIG_NAME || "Unknown";
		totals[name] = (totals[name] || 0) + (Number(record.SESSION_COUNT) || 0);
	});
	var ranked = analyticsTopEntries(totals, 8);
	var container = $("#analyticsTopApplications").empty();
	if (!ranked.length) {
		container.append($("<div class='analytics-empty'></div>").text("No application data for the selected period"));
		return;
	}
	var maximum = totals[ranked[0]] || 1;
	ranked.forEach(function(name) {
		var item = $("<div class='analytics-top-app'></div>");
		var heading = $("<div class='analytics-top-app-heading'></div>");
		heading.append($("<span class='analytics-top-app-name'></span>").text(name).attr("title", name));
		heading.append($("<strong></strong>").text(analyticsFormatNumber(totals[name])));
		var bar = $("<div class='analytics-top-app-bar'></div>").append($("<div class='analytics-top-app-bar-fill'></div>").css("width", (totals[name] / maximum * 100) + "%"));
		container.append(item.append(heading).append(bar));
	});
}

/**
 * Function: renderAnalyticsSessionDuration
 * @returns () nothing
 * Function that renders the average session duration for each application
 */
function renderAnalyticsSessionDuration() {
	var durations = {};
	analyticsPeriodRecords(analyticsRealmRecords("session-duration")).forEach(function(record) {
		var name = record.CONFIG_NAME || "Unknown";
		if (!durations[name]) durations[name] = [];
		durations[name].push(record);
	});
	var averages = {};
	Object.keys(durations).forEach(function(name) {
		averages[name] = Number(analyticsAverageSessionDuration(durations[name]).toFixed(2));
	});
	renderAnalyticsHorizontalBar("analyticsSessionDurationChart", averages, "Average seconds");
}

/**
 * Function: renderAnalyticsPluginUsage
 * @returns () nothing
 * Function that renders the plugin usage statistics
 */
function analyticsPluginTotals() {
	var totals = {};
	analyticsPeriodRecords(analyticsRealmRecords("plugin-usage")).forEach(function(record) {
		var label = (record.CATEGORY || "Unknown") + ": " + (record.ACTION || "Unknown");
		totals[label] = (totals[label] || 0) + (Number(record.EVENT_COUNT) || 0);
	});
	return totals;
}

function renderAnalyticsPluginUsage() {
	renderAnalyticsHorizontalBar("analyticsPluginUsageChart", analyticsPluginTotals(), "Events");
}

/**
 * Function: renderAnalyticsUserAgents
 * @returns () nothing
 * Function that renders the user agent statistics
 */
function renderAnalyticsUserAgents() {
	var totals = {};
	analyticsPeriodRecords(analyticsRealmRecords("user-agent-totals")).forEach(function(record) {
		var label = (record.BROWSER || "Unknown") + " / " + (record.OPERATING_SYSTEM || "Unknown");
		totals[label] = (totals[label] || 0) + (Number(record.SESSION_COUNT) || 0);
	});
	var keys = analyticsTopEntries(totals, ANALYTICS_TOP_N);
	renderAnalyticsChart("analyticsUserAgentChart", "doughnut", keys, [{
		label: "Sessions",
		data: keys.map(function(key) { return totals[key]; }),
		backgroundColor: analyticsPalette(keys.length)
	}], { plugins: { legend: { display: true, position: "right" } } });
}

/**
 * Function: renderAnalyticsDailyActivity
 * @returns () nothing
 * Function that renders the daily activity chart
 */
function renderAnalyticsDailyActivity() {
	var totals = {};
	analyticsPeriodRecords(analyticsRealmRecords("config-usage")).forEach(function(record) {
		var date = analyticsRecordDate(record) || "Unknown";
		totals[date] = (totals[date] || 0) + (Number(record.EVENT_COUNT) || 0);
	});
	var dates = Object.keys(totals).sort();
	var type = dates.length > 1 ? "line" : "bar";
	renderAnalyticsChart("analyticsDailyActivityChart", type, dates, [{
		label: "Events",
		data: dates.map(function(date) { return totals[date]; }),
		borderColor: "#20a36a",
		backgroundColor: type === "line" ? "rgba(32, 163, 106, 0.12)" : "#20a36a",
		fill: type === "line",
		tension: 0.25,
		pointRadius: 3
	}], { scales: { y: { beginAtZero: true } } });
}

/**
 * Function: renderAnalyticsConfigUsage
 * @returns () nothing
 * Function that renders the configuration usage chart
 */
function renderAnalyticsConfigUsage() {
	var usage = {};
	var dates = {};
	analyticsPeriodRecords(analyticsRealmRecords("config-usage")).forEach(function(record) {
		var name = record.CONFIG_NAME || "Unknown";
		var date = analyticsRecordDate(record) || "Unknown";
		if (!usage[name]) usage[name] = {};
		usage[name][date] = (usage[name][date] || 0) + (Number(record.SESSION_COUNT) || 0);
		dates[date] = true;
	});
	var sortedDates = Object.keys(dates).sort();
	var names = Object.keys(usage).sort();
	var colours = analyticsPalette(names.length);
	var type = sortedDates.length > 1 ? "line" : "bar";
	renderAnalyticsChart("analyticsConfigUsageChart", type, sortedDates, names.map(function(name, index) {
		return {
			label: name,
			data: sortedDates.map(function(date) { return usage[name][date] || 0; }),
			borderColor: colours[index],
			backgroundColor: colours[index],
			borderWidth: 2,
			pointRadius: 2,
			fill: false,
			tension: 0
		};
	}), { scales: { y: { beginAtZero: true } }, plugins: { legend: { display: names.length > 1 && names.length <= 20 } } });
}

/**
 * Function: analyticsGeometryRecords
 * @returns (array) geometry event records matching the realm, period, and map filters
 */
function analyticsGeometryRecords() {
	var records = analyticsPeriodRecords(analyticsRealmRecords("geometry-counts")).filter(function(record) {
		return !(record.CATEGORY === "Application" && record.ACTION === "Initial Load");
	});
	populateAnalyticsSelect("#analyticsGeometryCategory", records, "CATEGORY");
	populateAnalyticsSelect("#analyticsGeometryAction", records, "ACTION");
	var category = String($("#analyticsGeometryCategory").val() || "");
	var action = String($("#analyticsGeometryAction").val() || "");
	return records.filter(function(record) {
		return analyticsMatches(record, "CATEGORY", category) && analyticsMatches(record, "ACTION", action);
	});
}

/**
 * Function: renderAnalyticsGeometry
 * @returns () nothing
 * Function that renders the geometry events chart
 */
function renderAnalyticsGeometry() {
	var records = analyticsGeometryRecords();
	var count = 0;
	var totals = {};
	records.forEach(function(record) {
		var action = record.ACTION || "Unknown";
		var events = Number(record.EVENT_COUNT) || 0;
		count += events;
		totals[action] = (totals[action] || 0) + events;
	});
	$("#analyticsGeometryCount").text(analyticsFormatNumber(count));
	var actions = Object.keys(totals).sort();
	renderAnalyticsChart("analyticsGeometryChart", "bar", actions, [{
		label: "Events",
		data: actions.map(function(action) { return totals[action]; }),
		backgroundColor: actions.map(function(action) { return ANALYTICS_ACTION_COLOURS[action] || "#8c4de8"; })
	}], { scales: { y: { beginAtZero: true } } });
	updateAnalyticsGeometryLayers(records);
}

/**
 * Function: createAnalyticsWmsSource
 * @param (boolean) isHeatmap
 * @returns (ol.source.ImageWMS)
 */
function createAnalyticsWmsSource(isHeatmap) {
	var params = { LAYERS: ANALYTICS_WMS_LAYER, TRANSPARENT: true };
	if (isHeatmap) params.STYLES = ANALYTICS_HEATMAP_STYLE;
	if (analyticsGeometryCqlFilter) params.CQL_FILTER = analyticsGeometryCqlFilter;
	var source = new ol.source.ImageWMS({ url: ANALYTICS_WMS_URL, params: params, ratio: 1, serverType: "geoserver" });
	source.on("imageloaderror", function() {
		$("#analyticsMessage").removeClass("d-none alert-info").addClass("alert-danger").text("Could not load the analytics " + (isHeatmap ? "heat map" : "geometry") + " layer from GeoServer.");
	});
	return source;
}

/**
 * Function: ensureAnalyticsMap
 * @returns () nothing
 * Function that lazily creates the OpenLayers map once its container is visible
 */
function ensureAnalyticsMap() {
	if (analyticsMap || typeof ol === "undefined") return;
	var esri = "https://server.arcgisonline.com/ArcGIS/rest/services/";
	var attribution = "Tiles \u00a9 <a target='_blank' rel='noopener' href='https://services.arcgisonline.com/ArcGIS/rest/services/'>ESRI</a>";
	analyticsBasemaps.streets = new ol.layer.Tile({ source: new ol.source.XYZ({ url: esri + "World_Street_Map/MapServer/tile/{z}/{y}/{x}", attributions: attribution }) });
	analyticsBasemaps.imagery = new ol.layer.Tile({ visible: false, source: new ol.source.XYZ({ url: esri + "World_Imagery/MapServer/tile/{z}/{y}/{x}", attributions: attribution }) });
	analyticsHeatmapLayer = new ol.layer.Image({ source: createAnalyticsWmsSource(true), visible: false });
	analyticsGeometryLayer = new ol.layer.Image({ source: createAnalyticsWmsSource(false), visible: false });
	analyticsMap = new ol.Map({
		target: "analyticsMap",
		layers: [analyticsBasemaps.streets, analyticsBasemaps.imagery, analyticsHeatmapLayer, analyticsGeometryLayer],
		view: new ol.View({ center: ol.proj.fromLonLat([-126.5, 54.5]), zoom: 5, minZoom: 4, maxZoom: 17 })
	});
	analyticsMap.on("singleclick", identifyAnalyticsEvents);
	fitAnalyticsMapToBC();
}

/**
 * Function: fitAnalyticsMapToBC
 * @returns () nothing
 * Function that zooms the map to British Columbia once the map container has a rendered size
 */
function fitAnalyticsMapToBC() {
	if (!analyticsMap || analyticsMapFitted) return;
	analyticsMap.updateSize();
	var size = analyticsMap.getSize();
	if (!size || !size[0] || !size[1]) return;
	analyticsMap.getView().fit(ol.proj.transformExtent(ANALYTICS_BC_EXTENT, "EPSG:4326", "EPSG:3857"), { size: size, padding: [10, 10, 10, 10] });
	analyticsMapFitted = true;
}

/**
 * Function: updateAnalyticsGeometryLayers
 * @param (array) records - filtered geometry event records
 * @returns () nothing
 * Function that applies the dashboard filters to the geometry and heat map WMS layers as a CQL filter
 */
function updateAnalyticsGeometryLayers(records) {
	ensureAnalyticsMap();
	if (!analyticsMap) return;
	var dates = {};
	records.forEach(function(record) {
		var date = analyticsRecordDate(record);
		if (date) dates[date] = true;
	});
	var sortedDates = Object.keys(dates).sort();
	if (!sortedDates.length) {
		analyticsGeometryCqlFilter = null;
		updateAnalyticsLayerVisibility();
		return;
	}
	var quote = function(value) { return "'" + String(value).replace(/'/g, "''") + "'"; };
	var filters = [];
	// Keep GET request URLs short for long periods by switching to a range comparison
	if (sortedDates.length <= 100) filters.push("DATE IN (" + sortedDates.map(quote).join(",") + ")");
	else filters.push("DATE >= " + quote(sortedDates[0]) + " AND DATE <= " + quote(sortedDates[sortedDates.length - 1]));
	var realm = String($("#analyticsRealmFilter").val() || "");
	var realms = realm ? [realm] : currentAppRealms;
	filters.push(realms.length === 1 ? "APP_REALM = " + quote(realms[0]) : "APP_REALM IN (" + realms.map(quote).join(",") + ")");
	var application = String($("#analyticsAppFilter").val() || "");
	if (application) filters.push("CONFIG_NAME = " + quote(application));
	[["CATEGORY", "#analyticsGeometryCategory"], ["ACTION", "#analyticsGeometryAction"]].forEach(function(pair) {
		var value = String($(pair[1]).val() || "");
		if (!value) return;
		var predicate = pair[0] + " = " + quote(value);
		if (value === "Unknown") predicate = "(" + predicate + " OR " + pair[0] + " IS NULL OR " + pair[0] + " = '')";
		filters.push(predicate);
	});
	var cqlFilter = filters.join(" AND ");
	if (cqlFilter !== analyticsGeometryCqlFilter) {
		analyticsGeometryCqlFilter = cqlFilter;
		analyticsGeometryLayer.getSource().updateParams({ CQL_FILTER: cqlFilter });
		analyticsHeatmapLayer.getSource().updateParams({ CQL_FILTER: cqlFilter });
		hideAnalyticsPopup();
	}
	updateAnalyticsLayerVisibility();
}

function updateAnalyticsLayerVisibility() {
	if (!analyticsGeometryLayer || !analyticsHeatmapLayer) return;
	var hasEvents = !!analyticsGeometryCqlFilter;
	var showHeatmap = $("#analyticsHeatmapToggle").prop("checked");
	analyticsGeometryLayer.setVisible(hasEvents && !showHeatmap);
	analyticsHeatmapLayer.setVisible(hasEvents && showHeatmap);
	if (!hasEvents || showHeatmap) hideAnalyticsPopup();
}

/**
 * Function: hideAnalyticsPopup
 * @returns () nothing
 * Function that hides the analytics map popup
 */
function hideAnalyticsPopup() {
	analyticsIdentifyGeneration++;
	$("#analyticsMapPopup").addClass("d-none").find(".analytics-map-popup-content").empty();
}

function renderAnalyticsEventPages(content, features, limit) {
	var index = 0;
	var details = $("<div></div>");
	var status = $("<div class='fw-bold mb-1' role='status'></div>");
	var previous = $("<button type='button' class='btn btn-outline-secondary btn-sm'>Previous</button>");
	var next = $("<button type='button' class='btn btn-outline-secondary btn-sm'>Next</button>");
	function render() {
		status.text("Event " + (index + 1) + " of " + features.length +
			(features.length === limit ? " (up to " + limit + " shown)" : ""));
		previous.prop("disabled", index === 0);
		next.prop("disabled", index === features.length - 1);
		var properties = features[index].properties || {};
		var table = $("<table></table>");
		Object.keys(properties).forEach(function(key) {
			var value = properties[key];
			if (value === null || value === undefined || value === "" || typeof value === "object") return;
			table.append($("<tr></tr>").append($("<th></th>").text(key)).append($("<td></td>").text(String(value))));
		});
		details.empty().append(table);
	}
	content.empty().append(status, details);
	if (features.length > 1) {
		previous.on("click", function() { if (index > 0) { index--; render(); } });
		next.on("click", function() { if (index < features.length - 1) { index++; render(); } });
		content.append($("<div class='d-flex gap-2' role='group' aria-label='Event navigation'></div>").append(previous, next));
	}
	render();
}

/**
 * Function: identifyAnalyticsEvents
 * @param (ol.MapBrowserEvent) event
 * @returns () nothing
 * Function that shows the attributes of geometry events near the clicked location (WMS GetFeatureInfo)
 */
function identifyAnalyticsEvents(event) {
	if (!analyticsGeometryLayer || !analyticsGeometryLayer.getVisible()) return;
	var limit = 10;
	var url = analyticsGeometryLayer.getSource().getFeatureInfoUrl(event.coordinate, analyticsMap.getView().getResolution(), analyticsMap.getView().getProjection(), {
		INFO_FORMAT: "application/json",
		FEATURE_COUNT: limit,
		BUFFER: 6
	});
	if (!url) return;
	var session = adminSessionGeneration;
	var generation = ++analyticsIdentifyGeneration;
	var isCurrent = function() {
		return session === adminSessionGeneration && generation === analyticsIdentifyGeneration;
	};
	var content = $("#analyticsMapPopup").removeClass("d-none").find(".analytics-map-popup-content").text("Loading...");
	$.ajax({ url: url, dataType: "json" }).done(function(response) {
		if (!isCurrent()) return;
		var features = response && Array.isArray(response.features) ? response.features : [];
		if (!features.length) {
			hideAnalyticsPopup();
			return;
		}
		renderAnalyticsEventPages(content, features, limit);
	}).fail(function() {
		if (!isCurrent()) return;
		content.text("Could not load event details.");
	});
}

function updateAnalyticsDateBounds() {
	var dates = analyticsRealmRecords("config-usage").map(analyticsRecordDate).filter(Boolean).sort();
	$("#analyticsDateStart, #analyticsDateEnd").attr({ min: dates[0] || null, max: analyticsPacificDate() });
}

/**
 * Function: renderAnalytics
 * @returns () nothing
 * Function that renders every analytics card from the cached records
 */
function renderAnalytics() {
	if (!analyticsLoaded) return;
	populateAnalyticsAppFilter();
	$("#analyticsPeriodLabel").text(analyticsPeriodLabel());
	updateAnalyticsDateBounds();
	renderAnalyticsKpis();
	renderAnalyticsTrend();
	renderAnalyticsTopApplications();
	renderAnalyticsSessionDuration();
	renderAnalyticsPluginUsage();
	renderAnalyticsUserAgents();
	renderAnalyticsDailyActivity();
	renderAnalyticsConfigUsage();
	renderAnalyticsGeometry();
}

/**
 * Function: fetchAnalyticsSource
 * @param (string) source - analytics view name
 * @returns (jQuery.Deferred) resolves with every record of the source (paged in 500-row requests)
 */
function fetchAnalyticsSource(source, dates, isCurrent) {
	var deferred = $.Deferred();
	var records = [];
	var fetchPage = function(page) {
		var query = $.param($.extend({ offset: page * ANALYTICS_PAGE_SIZE, limit: ANALYTICS_PAGE_SIZE }, dates));
		apiRequest("GET", "/analytics/" + encodeURIComponent(source) + "?" + query).done(function(response) {
			if (!isCurrent()) return deferred.reject();
			var rows = Array.isArray(response) ? response : [];
			records = records.concat(rows);
			if (rows.length < ANALYTICS_PAGE_SIZE || page + 1 >= ANALYTICS_MAX_PAGES) deferred.resolve(records);
			else fetchPage(page + 1);
		}).fail(function(jqXHR) {
			deferred.reject(jqXHR);
		});
	};
	fetchPage(0);
	return deferred.promise();
}

/**
 * Function: loadAnalytics
 * @returns () nothing
 * Function that (re)loads every analytics source and re-renders the dashboard
 */
function loadAnalytics(force) {
	if (!authToken || (analyticsLoading && force !== true)) return;
	var generation = ++analyticsLoadGeneration;
	var session = adminSessionGeneration;
	var isCurrent = function() {
		return !!authToken && session === adminSessionGeneration && generation === analyticsLoadGeneration;
	};
	analyticsLoading = true;
	$("#btnReloadAnalytics").prop("disabled", true);
	if (!analyticsLoaded || force === true) {
		$("#analyticsMessage").addClass("d-none");
		$("#analyticsLoadingStatus").removeClass("d-none");
	}
	var results = {};
	var apps = [];
	var dates = analyticsReportDates(analyticsPacificDate());
	var requests = ANALYTICS_SOURCES.map(function(source) {
		// Config usage also supplies the all-history trend and date bounds.
		return fetchAnalyticsSource(source, source === "config-usage" ? null : dates, isCurrent).done(function(records) { results[source] = records; });
	});
	requests.push(apiRequest("GET", "/analytics/apps").done(function(response) {
		apps = Array.isArray(response) ? response : [];
	}));
	$.when.apply($, requests).done(function() {
		if (!isCurrent()) return;
		analyticsRecords = results;
		analyticsApps = apps;
		analyticsLoaded = true;
		analyticsLastUpdate = new Date();
		$("#analyticsMessage").addClass("d-none");
		renderAnalytics();
	}).fail(function(jqXHR) {
		if (!isCurrent() || (jqXHR && jqXHR.status === 401)) return;
		$("#analyticsMessage").removeClass("d-none alert-info").addClass("alert-danger")
			.text(jqXHR && jqXHR.status === 403 ? "You do not have access to analytics for the requested realm." : "Could not load analytics. Please try again.");
	}).always(function() {
		if (generation !== analyticsLoadGeneration) return;
		analyticsLoading = false;
		$("#analyticsLoadingStatus").addClass("d-none");
		$("#btnReloadAnalytics").prop("disabled", false);
		updateAnalyticsRefreshStatus();
	});
}

/**
 * Function: updateAnalyticsRefreshStatus
 * @returns () nothing
 * Displays the last successful analytics load time.
 */
function updateAnalyticsRefreshStatus() {
	var last = analyticsLastUpdate ? analyticsLastUpdate.toLocaleTimeString() : "--";
	$("#analyticsRefreshStatus").text("Last update: " + last);
}

/**
 * Function: onAnalyticsTabShown
 * @returns () nothing
 * Loads analytics on first view and restores its map when revisiting the tab.
 */
function onAnalyticsTabShown() {
	ensureAnalyticsMap();
	window.requestAnimationFrame(function() {
		if (!$("#tab-analytics-btn").hasClass("active")) return;
		if (analyticsMap) {
			analyticsMap.updateSize();
			if (analyticsSavedMapView) {
				var view = analyticsMap.getView();
				view.setRotation(analyticsSavedMapView.rotation);
				view.setResolution(analyticsSavedMapView.resolution);
				view.setCenter(analyticsSavedMapView.center);
			}
			fitAnalyticsMapToBC();
		}
		Object.keys(analyticsCharts).forEach(function(key) { analyticsCharts[key].resize(); });
	});
	if (!analyticsLoaded) loadAnalytics();
}

function saveAnalyticsMapView() {
	if (!analyticsMap || !analyticsMapFitted) return;
	var view = analyticsMap.getView();
	view.cancelAnimations();
	analyticsSavedMapView = {
		center: view.getCenter().slice(),
		resolution: view.getResolution(),
		rotation: view.getRotation()
	};
}

/**
 * Function: initializeAnalyticsRealms
 * @returns () nothing
 * Function that initializes the analytics realm filter dropdown
 */
function initializeAnalyticsRealms() {
	var select = $("#analyticsRealmFilter").empty().append(new Option("All realms", ""));
	currentAppRealms.forEach(function(realm) {
		select.append($("<option></option>").val(realm).text(realm.charAt(0).toUpperCase() + realm.slice(1)));
	});
	select.val("");
	populateAnalyticsAppFilter();
	if ($("#tab-analytics-btn").hasClass("active")) onAnalyticsTabShown();
}

/**
 * Function: resetAnalytics
 * @returns () nothing
 * Function that clears cached analytics data, charts, and map layers (sign out / account change)
 */
function resetAnalytics() {
	analyticsLoadGeneration++;
	analyticsLoading = false;
	analyticsLoaded = false;
	analyticsLastUpdate = null;
	analyticsRecords = {};
	analyticsApps = [];
	updateAnalyticsRefreshStatus();
	Object.keys(analyticsCharts).forEach(function(key) { analyticsCharts[key].destroy(); });
	analyticsCharts = {};
	$("#analyticsKpiCards, #analyticsKpiDetails, #analyticsTopApplications, #analyticsPeriodLabel").empty();
	$("#tab-analytics .analytics-empty").remove();
	$("#analyticsGeometryCount").text("0");
	$("#analyticsGeometryCategory, #analyticsGeometryAction").each(function() {
		$(this).find("option:not(:first)").remove();
		$(this).val("");
	});
	$("#analyticsRealmFilter").empty().append(new Option("All realms", ""));
	$("#analyticsAppFilter").empty().append(new Option("All applications", "")).prop("disabled", false);
	$("#analyticsMessage, #analyticsLoadingStatus").addClass("d-none");
	$("#btnReloadAnalytics").prop("disabled", false);
	analyticsGeometryCqlFilter = null;
	analyticsMapFitted = false;
	analyticsSavedMapView = null;
	if (analyticsMap) analyticsMap.getView().setCenter(ol.proj.fromLonLat([-126.5, 54.5]));
	if (analyticsGeometryLayer) analyticsGeometryLayer.setVisible(false);
	if (analyticsHeatmapLayer) analyticsHeatmapLayer.setVisible(false);
	hideAnalyticsPopup();
}

/**
 * Function: (document ready)
 * Wires up the Analytics tab controls
 */
$(function() {
	$("#tab-analytics-btn").on("shown.bs.tab", onAnalyticsTabShown);
	$("#tab-analytics-btn").on("hide.bs.tab", saveAnalyticsMapView);
	$("#btnReloadAnalytics").on("click", function() { loadAnalytics(true); });
	$("#analyticsRealmFilter, #analyticsAppFilter").on("change", function() {
		$("#analyticsGeometryCategory, #analyticsGeometryAction").val("");
		hideAnalyticsPopup();
		renderAnalytics();
	});
	$("#analyticsGranularity").on("click", "button[data-granularity]", function() {
		analyticsGranularity = $(this).attr("data-granularity");
		$("#analyticsGranularity button").each(function() {
			var active = $(this).attr("data-granularity") === analyticsGranularity;
			$(this).toggleClass("active", active).attr("aria-pressed", active);
		});
		loadAnalytics(true);
	});
	$("#analyticsDateStart, #analyticsDateEnd").on("change", function() {
		var start = String($("#analyticsDateStart").val() || "");
		var end = String($("#analyticsDateEnd").val() || "");
		if (start && end && start > end) {
			if (this.id === "analyticsDateStart") end = start;
			else start = end;
			$("#analyticsDateStart").val(start);
			$("#analyticsDateEnd").val(end);
		}
		analyticsStartDate = start;
		analyticsEndDate = end;
		loadAnalytics(true);
	});
	$("#btnAnalyticsDateClear").on("click", function() {
		$("#analyticsDateStart, #analyticsDateEnd").val("");
		analyticsStartDate = "";
		analyticsEndDate = "";
		loadAnalytics(true);
	});
	$("#analyticsGeometryCategory, #analyticsGeometryAction").on("change", renderAnalyticsGeometry);
	$("#analyticsHeatmapToggle").on("change", updateAnalyticsLayerVisibility);
	$("#analyticsBasemap").on("change", function() {
		var selected = $(this).val();
		Object.keys(analyticsBasemaps).forEach(function(key) { analyticsBasemaps[key].setVisible(key === selected); });
	});
	$("#analyticsMapPopup .analytics-map-popup-close").on("click", hideAnalyticsPopup);
});
