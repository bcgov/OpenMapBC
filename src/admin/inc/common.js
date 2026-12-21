/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 *
 *          File: common.js (for admin dashboard)
 *       Creator: Volker Schunicht
 *       Purpose: 
 *	    Required: 
 *       Changes: 
 *		   Notes: Houses reusable functions for the admin dashboard.
 *
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

var adminTabLoadingCounts = Object.create(null);
var resourceEditor = null;

/**
 * Function: escapeHtml
 * @param (string) value
 * @returns (string) HTML-escaped value
 * Function that escapes a value for safe insertion into HTML markup
 */
function escapeHtml(value) {
	return $("<div>").text(value == null ? "" : value).html()
		.replace(/'/g, "&#39;")
		.replace(/"/g, "&quot;");
}

/**
 * Function: formatTimestamp
 * @param (string) isoValue - ISO 8601 timestamp (e.g. from PHP's date("c"))
 * @returns (string) OMBC standard human readable timestamp (YYYY-MM-DD HH:MM:SS), or "" if invalid
 * Function that formats an ISO timestamp to a OMBC standard human readable timestamp
 */
function formatTimestamp(isoValue) {
	if (!isoValue) return "";
	var date = new Date(isoValue);
	if (isNaN(date.getTime())) return isoValue;
	var pad = function(n) { return (n < 10 ? "0" : "") + n; };
	return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + " " + pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
}

/**
 * Function: saveSession
 * @param (string) token
 * @param (string) username
 * @returns () nothing
 * Function that stores the bearer token/username in memory and sessionStorage (survives refresh, cleared when the tab closes)
 */
function saveSession(token, username) {
	authToken = token;
	currentUsername = username;
	sessionStorage.setItem("admin-token", token);
	sessionStorage.setItem("admin-username", username);
}

/**
 * Function: restoreSession
 * @param () none
 * @returns (boolean) true if a previously saved session was restored
 * Function that restores the bearer token/username from sessionStorage on page load
 */
function restoreSession() {
	var token = sessionStorage.getItem("admin-token");
	var username = sessionStorage.getItem("admin-username");
	if (!token || !username) return false;
	authToken = token;
	currentUsername = username;
	return true;
}

/**
 * Function: clearSession
 * @param () none
 * @returns () nothing
 * Function that clears the bearer token/username from memory and sessionStorage
 */
function clearSession() {
	authToken = null;
	currentUsername = null;
	currentUserType = null;
	sessionStorage.removeItem("admin-token");
	sessionStorage.removeItem("admin-username");
}

/**
 * Function: apiRequest
 * @param (string) method - HTTP method (GET, POST, PUT)
 * @param (string) path - path appended to apiBase
 * @param (object) data - optional JSON body
 * @returns (jqXHR) the underlying ajax promise
 * Function that calls the admin API with the current bearer token, signing out on 401
 * Note: the token rides over Basic Auth (sentinel username) since Apache doesn't reliably
 * forward a raw "Authorization: Bearer ..." header to PHP without extra server config.
 */
function apiRequest(method, path, data, realmOverride) {
	var requestSessionGeneration = adminSessionGeneration;
	var isFormData = (typeof FormData !== "undefined" && data instanceof FormData);
	var isRealmRequest = /^\/(?:configuration(?:\/|$)|registered-applications(?:\?|$))/.test(path);
	var isApplicationListRequest = method === "GET" && (path === "/configuration/apps" || path === "/registered-applications");
	if (isRealmRequest) {
		var requestRealm = typeof realmOverride === "string" ? realmOverride : currentAppRealm;
		path += (path.indexOf("?") === -1 ? "?" : "&") + "realm=" + encodeURIComponent(requestRealm);
		appRealmRequests++;
		updateAppRealmControls();
	}
	return $.ajax({
		url: apiBase + path,
		method: method,
		headers: { Authorization: "Basic " + btoa("__token__:" + authToken) },
		contentType: isFormData ? false : (data ? "application/json" : undefined),
		processData: !isFormData,
		data: isFormData ? data : (data ? JSON.stringify(data) : undefined)
	}).fail(function(jqXHR) {
		if (jqXHR.status === 401 && requestSessionGeneration === adminSessionGeneration) signOut("Session expired. Please sign in again.");
		if (isApplicationListRequest) {
			$("#appRealmMessage").removeClass("d-none alert-info").addClass("alert-danger")
				.text(jqXHR.status === 403 ? "You no longer have access to this realm. Reload the dashboard to refresh your realm choices." : "Could not load applications. Please try again.");
		}
	}).always(function() {
		if (isRealmRequest) {
			appRealmRequests--;
			updateAppRealmControls();
		}
	});
}

/**
 * Function: copyTextToClipboard(value)
 * @param (string) value - The text to copy.
 * @returns (Promise) Promise resolved when the text is copied, or rejected if copying fails.
 * Function that copies text using the Clipboard API with a document fallback.
 */
function copyTextToClipboard(value) {
	if (navigator.clipboard && window.isSecureContext) {
		return Promise.resolve().then(function() {
			return navigator.clipboard.writeText(value);
		});
	}
	return new Promise(function(resolve, reject) {
		var textarea = document.createElement("textarea");
		textarea.value = value;
		textarea.setAttribute("readonly", "");
		textarea.style.position = "fixed";
		textarea.style.left = "-9999px";
		document.body.appendChild(textarea);
		try {
			textarea.select();
			if (!document.execCommand || !document.execCommand("copy")) {
				reject(new Error("Clipboard access is unavailable."));
				return;
			}
			resolve();
		} finally {
			textarea.remove();
		}
	});
}

/**
 * Function: beginAdminTabLoading(tabId)
 * @param (string) tabId - The ID of the dashboard tab pane.
 * @returns (function) A function that ends this loading state.
 * Function that displays a tab loading spinner until the returned function is called.
 */
function beginAdminTabLoading(tabId) {
	adminTabLoadingCounts[tabId] = (adminTabLoadingCounts[tabId] || 0) + 1;
	$("#" + tabId).attr("aria-busy", "true");
	$("#" + tabId + "-loading").removeClass("d-none");
	var finished = false;
	return function() {
		if (finished) return;
		finished = true;
		adminTabLoadingCounts[tabId] = Math.max(0, (adminTabLoadingCounts[tabId] || 0) - 1);
		var isLoading = adminTabLoadingCounts[tabId] > 0;
		$("#" + tabId).attr("aria-busy", isLoading ? "true" : "false");
		$("#" + tabId + "-loading").toggleClass("d-none", !isLoading);
	};
}

/**
 * Function: updateAppRealmControls
 * @param () none
 * @returns () nothing
 * Function that updates the state of the application realm controls based on the current context
 */
function updateAppRealmControls() {
	$("#appRealmSelect").prop("disabled", currentAppRealms.length === 0 || appRealmRequests > 0 || appRealmLoading);
	$("#btnCreateApplication").prop("disabled", !currentAppRealm || appRealmRequests > 0 || appRealmLoading);
}

/**
 * Function: getRealmDisplayName
 * @param (realm) the realm identifier
 * @returns (string) the display name for the realm
 * Function that returns a human-readable display name for a given realm
 */
function getRealmDisplayName(realm) {
	if (realm === "internal") return "Internal";
	if (realm === "public") return "Public";
	return realm;
}

/**
 * Function: loadRealmApplications
 * @param () none
 * @returns () nothing
 * Function that loads the applications for the current realm
 */
function loadRealmApplications() {
	var loadGeneration = ++appRealmLoadGeneration;
	var requestedRealm = currentAppRealm;
	var finishTabLoading = beginAdminTabLoading("tab-app-configurations");
	appRealmLoading = true;
	cachedApps = [];
	registeredApplicationsByConfig = {};
	$("#appsTableBody").empty();
	$("#appRealmMessage").addClass("d-none");
	updateAppRealmControls();
	if (!requestedRealm) {
		appRealmLoading = false;
		$("#appRealmMessage").removeClass("d-none alert-danger").addClass("alert-info")
			.text("No application realms are assigned to your account.");
		updateAppRealmControls();
		finishTabLoading();
		return;
	}
	loadRegisteredApplications(loadGeneration).done(function() {
		if (loadGeneration !== appRealmLoadGeneration || requestedRealm !== currentAppRealm) {
			finishTabLoading();
			return;
		}
		loadApps(loadGeneration).always(function() {
			if (loadGeneration !== appRealmLoadGeneration) {
				finishTabLoading();
				return;
			}
			appRealmLoading = false;
			updateAppRealmControls();
			finishTabLoading();
		});
	}).fail(function() {
		if (loadGeneration === appRealmLoadGeneration) {
			appRealmLoading = false;
			updateAppRealmControls();
		}
		finishTabLoading();
	});
}

/**
 * Function: loadAppRealms
 * @param () none
 * @returns () nothing
 * Function that loads the application realms for the current user
 */
function loadAppRealms() {
	var finishTabLoading = beginAdminTabLoading("tab-app-configurations");
	appRealmLoadGeneration++;
	appRealmLoading = false;
	resetProxyConfigs();
	resetNotifications();
	resetAnalytics();
	currentAppRealm = "";
	currentAppRealms = [];
	$("#appRealmSelect, #appsTableBody").empty();
	cachedApps = [];
	registeredApplicationsByConfig = {};
	$("#appRealmMessage").addClass("d-none");
	updateAppRealmControls();
	var requestedUsername = currentUsername;
	var requestedSessionGeneration = adminSessionGeneration;
	return apiRequest("GET", "/app-realms").done(function(response) {
		if (currentUsername !== requestedUsername || adminSessionGeneration !== requestedSessionGeneration || !authToken) return;
		currentAppRealms = response.realms;
		currentAppRealm = response.defaultRealm || "";
		currentAppRealms.forEach(function(realm) {
			$("#appRealmSelect").append(new Option(getRealmDisplayName(realm), realm));
		});
		$("#appRealmSelect").val(currentAppRealm);
		loadRealmApplications();
		initializeProxyRealms();
		initializeNotificationRealms();
		initializeAnalyticsRealms();
	}).fail(function(jqXHR) {
		if (jqXHR.status === 401 || currentUsername !== requestedUsername || adminSessionGeneration !== requestedSessionGeneration) return;
		if (currentUserType === "Administrator") {
			$("#notificationMessage").removeClass("d-none alert-info").addClass("alert-danger").text("Could not load your allowed realms. Reload the dashboard to try again.");
			$("#proxyConfigMessage").removeClass("d-none alert-info").addClass("alert-danger").text("Could not load your allowed realms. Reload the dashboard to try again.");
		}
		$("#appRealmMessage").removeClass("d-none alert-info").addClass("alert-danger")
			.text("Could not load your allowed application realms. Reload the dashboard to try again.");
	}).always(finishTabLoading);
}

/**
 * Function: loadAdminDashboard
 * @param () none
 * @returns () nothing
 * Function that loads the admin dashboard data
 */
function loadAdminDashboard() {
	if (currentUserType === "Administrator") {
		loadUsers();
		loadEnvironmentUrls();
		loadEnvironmentKeys();
	}
	return loadAppRealms();
}

/**
 * Function: resetNotifications
 * @returns () nothing
 * Function that clears cached notifications and resets the notification UI
 */
function resetNotifications() {
	notificationLoadGeneration++;
	notificationEditorGeneration++;
	cachedNotifications = [];
	$("#notificationEditorForm").data("saving", false).find(":input").prop("disabled", false);
	bootstrap.Modal.getOrCreateInstance(document.getElementById("notificationEditorModal")).hide();
	$("#notificationRealm, #notificationRealmFilter").empty();
	$("#btnAddNotification, #btnReloadNotifications").prop("disabled", true);
	$("#notificationMessage").addClass("d-none");
	renderNotifications();
	$("#notificationEmptyState").addClass("d-none");
}

/**
 * Function: initializeNotificationRealms
 * @returns () nothing
 * Function that initializes the notification realm filter dropdown
 */
function initializeNotificationRealms() {
	if (currentUserType !== "Administrator") return;
	$("#notificationRealmFilter").empty().append(new Option("All realms", ""));
	$("#notificationRealm").empty();
	currentAppRealms.forEach(function(realm) {
		var label = realm === "internal" ? "Internal" : "Public";
		$("#notificationRealm, #notificationRealmFilter").append($("<option></option>").val(realm).text(label));
	});
	$("#notificationRealmFilter").val("");
	$("#btnAddNotification").prop("disabled", !currentAppRealms.length);
	$("#btnReloadNotifications").prop("disabled", false);
	loadNotifications();
}

/**
 * Function: loadNotifications
 * @returns () nothing
 * Function that loads the notifications from the server
 */
function loadNotifications() {
	if (!authToken || currentUserType !== "Administrator") return;
	var finishTabLoading = beginAdminTabLoading("tab-notifications");
	var generation = ++notificationLoadGeneration;
	var session = adminSessionGeneration;
	cachedNotifications = [];
	renderNotifications();
	$("#notificationEmptyState").addClass("d-none");
	$("#notificationMessage").removeClass("d-none alert-danger").addClass("alert-info").text("Loading notifications...");
	$("#btnReloadNotifications").prop("disabled", true);
	function isCurrent() {
		return !!authToken && currentUserType === "Administrator" && session === adminSessionGeneration && generation === notificationLoadGeneration;
	}
	return apiRequest("GET", "/notifications").done(function(response) {
		if (!isCurrent()) return;
		if (!response || !Array.isArray(response.notifications) || response.notifications.some(function(item) {
			return !item || typeof item.id !== "string" || !/^[1-9][0-9]*$/.test(item.id) ||
				currentAppRealms.indexOf(item.realm) === -1 || typeof item.title !== "string" ||
				typeof item.description !== "string" || isNaN(Date.parse(item.start)) || isNaN(Date.parse(item.end));
		})) {
			$("#notificationMessage").removeClass("alert-info").addClass("alert-danger").text("The notification API returned an invalid response. Reload notifications to try again.");
			return;
		}
		cachedNotifications = response.notifications;
		$("#notificationMessage").addClass("d-none");
		renderNotifications();
	}).fail(function(jqXHR) {
		if (!isCurrent()) return;
		$("#notificationMessage").removeClass("alert-info").addClass("alert-danger")
			.text(jqXHR.status === 403 ? "You do not have permission to manage notifications." : "Could not load notifications. Reload notifications to try again.");
	}).always(function() {
		if (isCurrent()) $("#btnReloadNotifications").prop("disabled", false);
		finishTabLoading();
	});
}

/**
 * Function: saveNotification
 * @returns () nothing
 * Function that saves the notification being edited
 */
function saveNotification() {
	var form = $("#notificationEditorForm");
	if (form.data("saving") || !authToken || currentUserType !== "Administrator") return;
	var start = new Date($("#notificationStart").val());
	var end = new Date($("#notificationEnd").val());
	var realm = $("#notificationRealm").val();
	if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start || currentAppRealms.indexOf(realm) === -1) {
		$("#notificationEditorMessage").removeClass("d-none").text("Choose a permitted realm and valid times; the end time must be after the start time.");
		return;
	}
	var identifier = form.data("notificationId");
	var sourceRealm = identifier ? form.data("notificationRealm") : realm;
	var payload = {
		title: $("#notificationTitle").val().trim(),
		description: $("#notificationDescription").val().trim(),
		realm: realm,
		start: start.toISOString(),
		end: end.toISOString()
	};
	var session = adminSessionGeneration;
	var editor = notificationEditorGeneration;
	function isCurrent() {
		return !!authToken && currentUserType === "Administrator" && session === adminSessionGeneration && editor === notificationEditorGeneration;
	}
	form.data("saving", true).find(":input").prop("disabled", true);
	$("#notificationEditorMessage").addClass("d-none");
	apiRequest(identifier ? "PUT" : "POST", "/notifications" + (identifier ? "/" + encodeURIComponent(identifier) : "") +
		"?realm=" + encodeURIComponent(sourceRealm), payload).done(function(response) {
		if (!isCurrent()) return;
		if (!response || response.success !== true || typeof response.id !== "string") {
			$("#notificationEditorMessage").removeClass("d-none").text("The server returned an unexpected save response. Reload notifications before retrying.");
			return;
		}
		form.data("saving", false);
		bootstrap.Modal.getOrCreateInstance(document.getElementById("notificationEditorModal")).hide();
		loadNotifications();
	}).fail(function(jqXHR) {
		if (!isCurrent()) return;
		$("#notificationEditorMessage").removeClass("d-none")
			.text(jqXHR.responseText && jqXHR.responseText.length < 300 ? jqXHR.responseText : "Could not save notification. Please try again.");
	}).always(function() {
		if (isCurrent()) form.data("saving", false).find(":input").prop("disabled", false);
	});
}

/**
 * Function: loadEnvironmentUrls
 * @param () none
 * @returns (jqXHR) the API request promise
 * Function that loads and renders environment URL records
 */
function proxyContextIsCurrent(context) {
	return !!context && !!authToken && currentUserType === "Administrator" &&
		context.session === adminSessionGeneration && context.version === proxyContextVersion &&
		context.realm === currentProxyRealm && currentAppRealms.indexOf(context.realm) !== -1;
}

/**
 * Function: captureProxyContext
 * @returns (object) the current proxy context
 * Function that captures the current proxy context for use in modal dialogs
 */
function captureProxyContext() {
	return { session: adminSessionGeneration, version: proxyContextVersion, realm: currentProxyRealm, busy: false };
}

/**
 * Function: clearProxyModal
 * @param (identifier) the modal identifier
 * @returns () nothing
 * Function that clears the proxy modal fields and resets its state
 */
function clearProxyModal(identifier) {
	var modal = $("#" + identifier);
	modal.removeData("proxyContext");
	modal.find("input, textarea").val("").prop("disabled", false);
	modal.find("select").prop("disabled", false);
	modal.find(".alert").addClass("d-none").text("");
	if (identifier === "proxyConfigModal") {
		document.getElementById("proxyConfigForm").reset();
		updateProxyTypeFields();
		$("#proxyHeaders")[0].setCustomValidity("");
		$("#btnSaveProxyConfig").prop("disabled", true);
	} else {
		$("#deleteProxyConfigName, #deleteProxyConfigRealm").text("");
		$("#btnConfirmDeleteProxyConfig").prop("disabled", true);
	}
}

/**
 * Function: resetProxyConfigs
 * @returns () nothing
 * Function that resets the proxy configuration state and UI
 */
function resetProxyConfigs() {
	proxyContextVersion++;
	proxyListRequestVersion++;
	currentProxyRealm = "";
	cachedProxyConfigs = [];
	proxyConfigsLoading = false;
	proxyConfigsLoaded = false;
	$("#proxyRealmSelect, #proxyConfigsTableBody").empty();
	$("#proxyConfigsTable").attr("aria-busy", "false");
	$("#proxyConfigFilter").val("");
	$("#proxyConfigMessage").addClass("d-none").text("");
	["proxyConfigModal", "deleteProxyConfigModal"].forEach(function(identifier) {
		clearProxyModal(identifier);
		var modal = bootstrap.Modal.getInstance(document.getElementById(identifier));
		if (modal) modal.hide();
	});
	updateProxyControls();
}

/**
 * Function: initializeProxyRealms
 * @param (preferredRealm) the preferred realm to select
 * @returns () nothing
 * Function that initializes the proxy realm dropdown and loads the corresponding proxy configs
 */
function initializeProxyRealms(preferredRealm) {
	if (!authToken || currentUserType !== "Administrator") return;
	currentProxyRealm = currentAppRealms.indexOf(preferredRealm) !== -1 ? preferredRealm :
		(currentAppRealms.indexOf(currentAppRealm) !== -1 ? currentAppRealm : (currentAppRealms[0] || ""));
	$("#proxyRealmSelect").empty();
	currentAppRealms.forEach(function(realm) { $("#proxyRealmSelect").append(new Option(getRealmDisplayName(realm), realm)); });
	$("#proxyRealmSelect").val(currentProxyRealm);
	loadProxyConfigs();
}

/**
 * Function: updateProxyControls
 * @returns () nothing
 * Function that updates the state of the proxy controls based on the current context and permissions
 */
function updateProxyControls() {
	var allowed = proxyContextIsCurrent(captureProxyContext());
	$("#proxyRealmSelect").prop("disabled", !authToken || currentUserType !== "Administrator" || !currentAppRealms.length);
	$("#btnAddProxyConfig").prop("disabled", !allowed || !proxyConfigsLoaded || proxyConfigsLoading);
}

/**
 * Function: loadProxyConfigs
 * @returns () nothing
 * Function that loads the proxy configurations for the current realm
 */
function loadProxyConfigs() {
	var context = captureProxyContext();
	var requestVersion = ++proxyListRequestVersion;
	cachedProxyConfigs = [];
	proxyConfigsLoaded = false;
	$("#proxyConfigsTableBody").empty();
	if (!proxyContextIsCurrent(context)) {
		$("#proxyConfigMessage").removeClass("d-none alert-danger").addClass("alert-info").text("No proxy config realms are assigned to your account.");
		updateProxyControls();
		return;
	}
	proxyConfigsLoading = true;
	updateProxyControls();
	$("#proxyConfigsTable").attr("aria-busy", "true");
	$("#proxyConfigMessage").removeClass("d-none alert-danger").addClass("alert-info").text("Loading proxy configs...");
	var finishTabLoading = beginAdminTabLoading("tab-proxy-configs");
	return apiRequest("GET", "/proxy-configs?realm=" + encodeURIComponent(context.realm)).done(function(response) {
		if (!proxyContextIsCurrent(context) || requestVersion !== proxyListRequestVersion) return;
		cachedProxyConfigs = response.proxyConfigs || [];
		proxyConfigsLoaded = true;
		$("#proxyConfigMessage").addClass("d-none").text("");
		renderFilteredProxyConfigs();
	}).fail(function(jqXHR) {
		if (!proxyContextIsCurrent(context) || requestVersion !== proxyListRequestVersion) return;
		$("#proxyConfigMessage").removeClass("d-none alert-info").addClass("alert-danger").text(jqXHR.status === 403 ?
			"You no longer have access to proxy configs in this realm. Reload the dashboard to refresh your realm choices." : "Could not load proxy configs. Please try again.");
	}).always(function() {
		finishTabLoading();
		if (!proxyContextIsCurrent(context) || requestVersion !== proxyListRequestVersion) return;
		proxyConfigsLoading = false;
		$("#proxyConfigsTable").attr("aria-busy", "false");
		updateProxyControls();
	});
}

/**
 * Function: renderFilteredProxyConfigs
 * @returns () nothing
 * Function that renders the proxy configurations filtered by the current filter input
 */
function renderFilteredProxyConfigs() {
	if (!proxyConfigsLoaded || !proxyContextIsCurrent(captureProxyContext())) return;
	var filter = String($("#proxyConfigFilter").val() || "").trim().toLowerCase();
	var records = cachedProxyConfigs.filter(function(record) {
		return String(record.matchKey || "").toLowerCase().indexOf(filter) !== -1 ||
			String(record.targetEndpoint || "").toLowerCase().indexOf(filter) !== -1;
	}).sort(function(left, right) {
		var leftValue = left[proxyConfigSortKey];
		var rightValue = right[proxyConfigSortKey];
		if (proxyConfigSortKey === "maxCacheAgeSeconds") {
			leftValue = Number(leftValue);
			rightValue = Number(rightValue);
		} else if (proxyConfigSortKey !== "matchKey") {
			leftValue = leftValue ? 1 : 0;
			rightValue = rightValue ? 1 : 0;
		}
		return compareTableValues(leftValue, rightValue, proxyConfigSortDirection) ||
			compareTableValues(left.matchKey, right.matchKey, "asc");
	});
	var rows = records.map(function(record) {
		var identifier = escapeHtml(record.proxyConfigId);
		return "<tr><td class='text-break'>" + escapeHtml(record.matchKey) + "</td><td>" + escapeHtml(record.maxCacheAgeSeconds) +
			"</td><td>" + (record.targetEndpoint ? "Named Proxy" : "Direct URL Proxy") + "</td><td>" + (record.additionalUrlParams ? "Configured" : "Not set") +
			"</td><td>" + (record.additionalHeaders ? "Configured" : "Not set") + "</td><td><div class='admin-action-group'>" +
			"<button type='button' class='admin-action-button admin-action-neutral' data-action='edit-proxy' data-id='" + identifier + "' title='Edit proxy config' aria-label='Edit proxy config'><span class='oi oi-pencil' aria-hidden='true'></span></button>" +
			"<button type='button' class='admin-action-button admin-action-danger' data-action='delete-proxy' data-id='" + identifier + "' title='Delete proxy config' aria-label='Delete proxy config'><span class='oi oi-trash' aria-hidden='true'></span></button></div></td></tr>";
	});
	$("#proxyConfigsTableBody").html(rows.join("") || "<tr><td colspan='6' class='text-muted'>" + (filter ? "No proxy configs match this filter" : "No proxy configs found") + "</td></tr>");
	updateSortHeaders("#proxyConfigsTable", proxyConfigSortKey, proxyConfigSortDirection);
}

/**
 * Function: updateProxyTypeFields
 * @returns () nothing
 * Function that updates the visibility and state of proxy type related fields based on the selected proxy type
 */
function updateProxyTypeFields() {
	var named = $("#proxyType").val() === "named";
	$("#proxyTargetEndpointGroup, #proxyUrlParamsGroup").toggleClass("d-none", !named);
	$("#proxyTargetEndpoint").prop("required", named).prop("disabled", !named);
	$("#proxyUrlParams").prop("disabled", !named);
	$("#proxyMatchKeyLabel").text(named ? "Proxy name" : "Allowed hostname / path");
	$("#proxyMatchKeyHelp").text(named ? "For example: MyNamedProxy. Requests use this name to select the target endpoint." :
		"For example: example.com/api. A full HTTP(S) URL is also supported for exact matching.");
	$("#proxyMatchKey").attr("placeholder", named ? "MyNamedProxy" : "example.com/api");
}

/**
 * Function: changeProxyType
 * @returns () nothing
 * Function that handles the change of the proxy type and updates the related fields
 */
function changeProxyType() {
	var context = $("#proxyConfigModal").data("proxyContext");
	if (!proxyContextIsCurrent(context) || context.busy) return;
	if ($("#proxyType").val() === "direct" && ($("#proxyTargetEndpoint").val() || $("#proxyUrlParams").val())) {
		if (!window.confirm("Switch to Direct URL Proxy? The target endpoint and additional URL parameters will be cleared.")) {
			$("#proxyType").val("named");
			return;
		}
		$("#proxyTargetEndpoint, #proxyUrlParams").val("");
	}
	updateProxyTypeFields();
}

/**
 * Function: openProxyConfigEditor
 * @param (record) the proxy configuration record to edit, or null for a new one
 * @returns () nothing
 * Function that opens the proxy configuration editor modal with the given record
 */
function openProxyConfigEditor(record) {
	var context = captureProxyContext();
	if (!proxyContextIsCurrent(context) || !proxyConfigsLoaded || proxyConfigsLoading) return;
	clearProxyModal("proxyConfigModal");
	context.identifier = record ? record.proxyConfigId : null;
	$("#proxyConfigModal").data("proxyContext", context);
	$("#proxyConfigModalTitle").text((record ? "Edit Proxy Config" : "Add Proxy Config") + " (" + context.realm + ")");
	$("#proxyMatchKey").val(record ? record.matchKey : "");
	$("#proxyCacheAge").val(record ? record.maxCacheAgeSeconds : 0);
	$("#proxyTargetEndpoint").val(record ? record.targetEndpoint : "");
	$("#proxyUrlParams").val(record ? record.additionalUrlParams : "");
	$("#proxyHeaders").val(record ? record.additionalHeaders : "");
	$("#proxyType").val(record && record.targetEndpoint ? "named" : "direct");
	updateProxyTypeFields();
	$("#btnSaveProxyConfig").prop("disabled", false);
	bootstrap.Modal.getOrCreateInstance(document.getElementById("proxyConfigModal")).show();
}

/**
 * Function: saveProxyConfig
 * @returns () nothing
 * Function that saves the proxy configuration being edited
 */
function saveProxyConfig() {
	var context = $("#proxyConfigModal").data("proxyContext");
	if (!proxyContextIsCurrent(context) || context.busy) return;
	var headersInput = document.getElementById("proxyHeaders");
	var headers = headersInput.value.trim();
	headersInput.setCustomValidity("");
	if (headers) {
		try {
			var parsedHeaders = JSON.parse(headers);
			if (!parsedHeaders || Array.isArray(parsedHeaders) || typeof parsedHeaders !== "object" ||
				Object.keys(parsedHeaders).some(function(name) { return typeof parsedHeaders[name] !== "string"; })) throw new Error();
		} catch (error) {
			headersInput.setCustomValidity("Enter a JSON object with string header values.");
		}
	}
	if (!document.getElementById("proxyConfigForm").reportValidity()) return;
	var key = $("#proxyMatchKey").val().trim();
	var cacheAge = Number($("#proxyCacheAge").val());
	if (!key || !Number.isInteger(cacheAge) || cacheAge < 0 || cacheAge > 2147483647) {
		$("#proxyConfigError").removeClass("d-none").text("A match key and an integer cache age from 0 to 2147483647 are required.");
		return;
	}
	var payload = {
		proxyType: $("#proxyType").val(),
		matchKey: key,
		maxCacheAgeSeconds: cacheAge,
		targetEndpoint: $("#proxyType").val() === "named" ? $("#proxyTargetEndpoint").val().trim() || null : null,
		additionalUrlParams: $("#proxyType").val() === "named" ? $("#proxyUrlParams").val().trim() || null : null,
		additionalHeaders: headers || null
	};
	if (payload.proxyType === "direct" && ($("#proxyTargetEndpoint").val() || $("#proxyUrlParams").val()) &&
		!window.confirm("Saving this Direct URL Proxy will clear the unused target endpoint and additional URL parameters. Continue?")) return;
	var path = "/proxy-configs" + (context.identifier !== null ? "/" + encodeURIComponent(context.identifier) : "") + "?realm=" + encodeURIComponent(context.realm);
	context.busy = true;
	$("#btnSaveProxyConfig").prop("disabled", true);
	$("#proxyConfigForm input, #proxyConfigForm textarea, #proxyConfigForm select").prop("disabled", true);
	$("#proxyConfigError").addClass("d-none").text("");
	apiRequest(context.identifier !== null ? "PUT" : "POST", path, payload).done(function() {
		if (!proxyContextIsCurrent(context)) return;
		if ($("#proxyConfigModal").data("proxyContext") === context) {
			clearProxyModal("proxyConfigModal");
			bootstrap.Modal.getOrCreateInstance(document.getElementById("proxyConfigModal")).hide();
		}
		loadProxyConfigs();
	}).fail(function() {
		if (!proxyContextIsCurrent(context) || $("#proxyConfigModal").data("proxyContext") !== context) return;
		context.busy = false;
		$("#btnSaveProxyConfig, #proxyConfigForm input, #proxyConfigForm textarea, #proxyConfigForm select").prop("disabled", false);
		updateProxyTypeFields();
		$("#proxyConfigError").removeClass("d-none").text("Could not save proxy config. Check your access and values, then try again.");
	});
}

/**
 * Function: openProxyConfigDelete
 * @param (record) the proxy configuration record to delete
 * @returns () nothing
 * Function that opens the delete proxy configuration modal with the given record
 */
function openProxyConfigDelete(record) {
	var context = captureProxyContext();
	if (!proxyContextIsCurrent(context) || !proxyConfigsLoaded || proxyConfigsLoading) return;
	clearProxyModal("deleteProxyConfigModal");
	context.identifier = record.proxyConfigId;
	context.matchKey = record.matchKey;
	$("#deleteProxyConfigModal").data("proxyContext", context);
	$("#deleteProxyConfigName").text(record.matchKey);
	$("#deleteProxyConfigRealm").text(context.realm);
	bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteProxyConfigModal")).show();
}

/**
 * Function: updateProxyDeleteButton
 * @returns () nothing
 * Function that updates the state of the delete proxy configuration button based on the current context and input
 */
function updateProxyDeleteButton() {
	var context = $("#deleteProxyConfigModal").data("proxyContext");
	$("#btnConfirmDeleteProxyConfig").prop("disabled", !proxyContextIsCurrent(context) || context.busy || $("#confirmDeleteProxyConfigName").val() !== context.matchKey);
}

/**
 * Function: confirmDeleteProxyConfig
 * @returns () nothing
 * Function that confirms the deletion of the proxy configuration and performs the API request
 */
function confirmDeleteProxyConfig() {
	var context = $("#deleteProxyConfigModal").data("proxyContext");
	if (!proxyContextIsCurrent(context) || context.busy || $("#confirmDeleteProxyConfigName").val() !== context.matchKey) return;
	context.busy = true;
	updateProxyDeleteButton();
	$("#confirmDeleteProxyConfigName").prop("disabled", true);
	$("#deleteProxyConfigError").addClass("d-none").text("");
	apiRequest("DELETE", "/proxy-configs/" + encodeURIComponent(context.identifier) + "?realm=" + encodeURIComponent(context.realm)).done(function() {
		if (!proxyContextIsCurrent(context)) return;
		if ($("#deleteProxyConfigModal").data("proxyContext") === context) {
			clearProxyModal("deleteProxyConfigModal");
			bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteProxyConfigModal")).hide();
		}
		loadProxyConfigs();
	}).fail(function() {
		if (!proxyContextIsCurrent(context) || $("#deleteProxyConfigModal").data("proxyContext") !== context) return;
		context.busy = false;
		$("#confirmDeleteProxyConfigName").prop("disabled", false);
		updateProxyDeleteButton();
		$("#deleteProxyConfigError").removeClass("d-none").text("Could not delete proxy config. Check your access and try again.");
	});
}

/**
 * Function: loadEnvironmentUrls
 * @returns (jqXHR) the API request promise
 * Function that loads and renders environment URLs
 */
function loadEnvironmentUrls() {
	var finishTabLoading = beginAdminTabLoading("tab-environment-urls");
	return apiRequest("GET", "/environment-urls").done(function(response) {
		cachedEnvironmentUrls = response.urls || [];
		renderFilteredEnvironmentUrls();
	}).always(finishTabLoading);
}

/**
 * Function: loadEnvironmentKeys
 * @param () none
 * @returns (jqXHR) the API request promise
 * Function that loads and renders environment API keys
 */
function loadEnvironmentKeys() {
	var finishTabLoading = beginAdminTabLoading("tab-environment-keys");
	return apiRequest("GET", "/environment-keys").done(function(response) {
		cachedEnvironmentKeys = response.keys || [];
		renderFilteredEnvironmentKeys();
	}).always(finishTabLoading);
}

/**
 * Function: renderFilteredEnvironmentKeys
 * @param () none
 * @returns () nothing
 * Function that filters and sorts cached environment API keys before rendering
 */
function renderFilteredEnvironmentKeys() {
	var filter = String($("#environmentKeyFilter").val() || "").trim().toLowerCase();
	var filteredKeys = cachedEnvironmentKeys.filter(function(record) {
		return String(record.apiKeyName || "").toLowerCase().indexOf(filter) !== -1 ||
			String(record.apiKeyValue || "").toLowerCase().indexOf(filter) !== -1;
	});
	filteredKeys.sort(function(left, right) {
		return compareTableValues(left[environmentKeySortKey], right[environmentKeySortKey], environmentKeySortDirection);
	});
	renderEnvironmentKeys(filteredKeys, filter !== "");
	updateSortHeaders("#environmentKeysTable", environmentKeySortKey, environmentKeySortDirection);
}

/**
 * Function: renderEnvironmentKeys(keys, isFiltered)
 * @param (array) keys - The environment API keys to render
 * @param (boolean) isFiltered - Indicates if the keys are filtered
 * @returns () nothing
 * Function that renders masked environment API keys with view/copy/edit/delete controls in the Actions column
 */
function renderEnvironmentKeys(keys, isFiltered) {
	$("#environmentKeysCopyStatus").addClass("d-none").removeClass("text-success text-danger text-muted").text("");
	var rows = keys.map(function(record) {
		var keyName = escapeHtml(record.apiKeyName);
		var actions = "<button type='button' class='admin-action-button admin-action-neutral' data-action='edit-key' data-key='" + escapeHtml(record.apiKeyName) + "' aria-label='Edit " + escapeHtml(record.apiKeyName) + "' title='Edit " + escapeHtml(record.apiKeyName) + "'><span class='oi oi-pencil' aria-hidden='true'></span></button>"
			+ "<button type='button' class='admin-action-button admin-action-danger' data-action='delete-key' data-key='" + escapeHtml(record.apiKeyName) + "' aria-label='Delete " + escapeHtml(record.apiKeyName) + "' title='Delete " + escapeHtml(record.apiKeyName) + "'><span class='oi oi-trash' aria-hidden='true'></span></button>";
		var keyValueControls = "<button type='button' class='admin-action-button admin-action-neutral' data-action='toggle-key-visibility' data-key='" + keyName + "' aria-label='Show API key for " + keyName + "' aria-pressed='false' title='Show API key'><span class='oi oi-eye' aria-hidden='true'></span></button>"
			+ "<button type='button' class='admin-action-button admin-action-neutral' data-action='copy-key' data-key='" + keyName + "' aria-label='Copy API key for " + keyName + "' title='Copy API key'><span class='oi oi-clipboard' aria-hidden='true'></span></button>";
		return "<tr>"
			+ "<td>" + keyName + "</td>"
			+ "<td><span class='environment-key-value-text' data-role='key-value'>*************************</span></td>"
			+ "<td><div class='admin-action-group'>" + keyValueControls + actions + "</div></td>"
		+ "</tr>";
	});
	var emptyMessage = isFiltered ? "No keys match this filter" : "No keys found";
	$("#environmentKeysTableBody").data("keys", keys).html(rows.join("") || "<tr><td colspan='3' class='text-muted'>" + emptyMessage + "</td></tr>");
}

/**
 * Function: renderFilteredEnvironmentUrls
 * @param () none
 * @returns () nothing
 * Function that filters and sorts cached environment URLs before rendering
 */
function renderFilteredEnvironmentUrls() {
	var filter = String($("#environmentUrlFilter").val() || "").trim().toLowerCase();
	var filteredUrls = cachedEnvironmentUrls.filter(function(record) {
		return String(record.endpointKey || "").toLowerCase().indexOf(filter) !== -1 ||
			String(record.targetUrl || "").toLowerCase().indexOf(filter) !== -1;
	});
	filteredUrls.sort(function(left, right) {
		return compareTableValues(left[environmentUrlSortKey], right[environmentUrlSortKey], environmentUrlSortDirection);
	});
	renderEnvironmentUrls(filteredUrls, filter !== "");
	updateSortHeaders("#environmentUrlsTable", environmentUrlSortKey, environmentUrlSortDirection);
}

/**
 * Function: renderEnvironmentUrls
 * @param (array) urls
 * @param (boolean) isFiltered
 * @returns () nothing
 * Function that renders environment URL rows and their actions
 */
function renderEnvironmentUrls(urls, isFiltered) {
	var rows = urls.map(function(record) {
		var actions = "<button type='button' class='admin-action-button admin-action-neutral' data-action='edit-url' data-key='" + escapeHtml(record.endpointKey) + "' aria-label='Edit " + escapeHtml(record.endpointKey) + "' title='Edit " + escapeHtml(record.endpointKey) + "'><span class='oi oi-pencil' aria-hidden='true'></span></button>"
			+ "<button type='button' class='admin-action-button admin-action-danger' data-action='delete-url' data-key='" + escapeHtml(record.endpointKey) + "' aria-label='Delete " + escapeHtml(record.endpointKey) + "' title='Delete " + escapeHtml(record.endpointKey) + "'><span class='oi oi-trash' aria-hidden='true'></span></button>";
		return "<tr>"
			+ "<td>" + escapeHtml(record.endpointKey) + "</td>"
			+ "<td class='text-break'>" + escapeHtml(record.targetUrl) + "</td>"
			+ "<td><div class='admin-action-group'>" + actions + "</div></td>"
		+ "</tr>";
	});
	var emptyMessage = isFiltered ? "No URLs match this filter" : "No URLs found";
	$("#environmentUrlsTableBody").data("urls", urls).html(rows.join("") || "<tr><td colspan='3' class='text-muted'>" + emptyMessage + "</td></tr>");
	$("#btnAddEnvironmentUrl").removeClass("d-none");
}

/**
 * Function: openEnvironmentUrlEditor
 * @param (object|null) record - existing URL record, or null to create one
 * @returns () nothing
 * Function that opens the environment URL editor
 */
function openEnvironmentUrlEditor(record) {
	var isEdit = !!record;
	$("#environmentUrlModalTitle").text(isEdit ? "Edit Environment URL" : "Add Environment URL");
	$("#environmentUrlEndpointKey").val(isEdit ? record.endpointKey : "").prop("disabled", false);
	$("#environmentUrlTarget").val(isEdit ? record.targetUrl : "");
	$("#environmentUrlModal").data("originalEndpointKey", isEdit ? record.endpointKey : null);
	$("#environmentUrlError").addClass("d-none").text("");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("environmentUrlModal")).show();
}

/**
 * Function: saveEnvironmentUrl
 * @param () none
 * @returns () nothing
 * Function that validates and saves the environment URL editor values
 */
function saveEnvironmentUrl() {
	// Get the input elements for the endpoint key and target URL
	var endpointKeyInput = document.getElementById("environmentUrlEndpointKey");
	var targetUrlInput = document.getElementById("environmentUrlTarget");
	
	// Validate the input fields before proceeding
	if (!endpointKeyInput.reportValidity() || !targetUrlInput.reportValidity()) return;

	// Get the original endpoint key from the modal's data attribute
	var originalEndpointKey = $("#environmentUrlModal").data("originalEndpointKey");
	var method = originalEndpointKey ? "PUT" : "POST";
	var path = originalEndpointKey ? "/environment-urls/" + encodeURIComponent(originalEndpointKey) : "/environment-urls";
	
	// Prepare the payload for the API request
	var payload = {
		endpointKey: $("#environmentUrlEndpointKey").val().trim(),
		targetUrl: $("#environmentUrlTarget").val().trim()
	};

	// Make the API request to save the environment URL
	apiRequest(method, path, payload).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("environmentUrlModal")).hide();
		loadEnvironmentUrls();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not save URL";
		$("#environmentUrlError").removeClass("d-none").text(message);
	});
}

/**
 * Function: deleteEnvironmentUrl
 * @param (string) endpointKey
 * @returns () nothing
 * Function that prompts for the environment URL key before allowing deletion
 */
function deleteEnvironmentUrl(endpointKey) {
	$("#deleteEnvironmentUrlModal").data("endpointKey", endpointKey);
	$("#deleteEnvironmentUrlName").text(endpointKey);
	$("#confirmDeleteEnvironmentUrlName").val("");
	$("#btnConfirmDeleteEnvironmentUrl").prop("disabled", true);
	$("#deleteEnvironmentUrlError").addClass("d-none").text("");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteEnvironmentUrlModal")).show();
}

/**
 * Function: confirmDeleteEnvironmentUrl
 * @param () none
 * @returns () nothing
 * Function that deletes the URL after its endpoint key has been confirmed
 */
function confirmDeleteEnvironmentUrl() {
	// Get the modal and the endpoint key to be deleted
	var modal = $("#deleteEnvironmentUrlModal");
	var endpointKey = modal.data("endpointKey");
	
	// Ensure the endpoint key has been confirmed before proceeding
	if (!endpointKey || $("#confirmDeleteEnvironmentUrlName").val() !== endpointKey) return;

	// Disable the confirm button to prevent multiple submissions
	$("#btnConfirmDeleteEnvironmentUrl").prop("disabled", true);
	
	// Make the API request to delete the environment URL
	apiRequest("DELETE", "/environment-urls/" + encodeURIComponent(endpointKey)).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteEnvironmentUrlModal")).hide();
		loadEnvironmentUrls();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not delete URL";
		$("#deleteEnvironmentUrlError").removeClass("d-none").text(message);
		$("#btnConfirmDeleteEnvironmentUrl").prop("disabled", false);
	});
}

/**
 * Function: openEnvironmentKeyEditor(record)
 * @param (object|null) record - The environment key record to edit, or null for creation
 * @returns () nothing
 * Function that opens the environment API key editor with the key hidden by default
 */
function openEnvironmentKeyEditor(record) {
	var isEdit = !!record;
	$("#environmentKeyModalTitle").text(isEdit ? "Edit Environment Key" : "Add Environment Key");
	$("#environmentKeyName").val(isEdit ? record.apiKeyName : "").prop("disabled", false);
	$("#environmentKeyValue").attr("type", "password").val(isEdit ? record.apiKeyValue : "");
	$("#btnToggleEnvironmentKeyValue").attr("aria-label", "Show API key").attr("title", "Show API key").attr("aria-pressed", "false");
	$("#btnCopyEnvironmentKeyValue").prop("disabled", !isEdit || !record.apiKeyValue);
	$("#environmentKeyModalCopyStatus").addClass("d-none").removeClass("text-success text-danger").text("");
	$("#environmentKeyModal").data("originalKeyName", isEdit ? record.apiKeyName : null);
	$("#environmentKeyError").addClass("d-none").text("");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("environmentKeyModal")).show();
}

/**
 * Function: saveEnvironmentKey
 * @param () none
 * @returns () nothing
 * Function that validates and saves the environment API key editor values
 */
function saveEnvironmentKey() {
	// Validate the input fields before proceeding
	var nameInput = document.getElementById("environmentKeyName");
	var valueInput = document.getElementById("environmentKeyValue");
	if (!nameInput.reportValidity() || !valueInput.reportValidity()) return;

	// Determine if this is an edit or a new key
	var originalKeyName = $("#environmentKeyModal").data("originalKeyName");
	var method = originalKeyName ? "PUT" : "POST";
	var path = originalKeyName ? "/environment-keys/" + encodeURIComponent(originalKeyName) : "/environment-keys";
	
	// Prepare the payload for the API request
	var payload = {
		apiKeyName: $("#environmentKeyName").val().trim(),
		apiKeyValue: $("#environmentKeyValue").val()
	};

	// Make the API request to save the environment key
	apiRequest(method, path, payload).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("environmentKeyModal")).hide();
		loadEnvironmentKeys();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not save environment key";
		$("#environmentKeyError").removeClass("d-none").text(message);
	});
}

/**
 * Function: deleteEnvironmentKey
 * @param (string) keyName - The name of the environment key to delete
 * @returns () nothing
 * Function that prompts for the environment key name before allowing deletion.
 */
function deleteEnvironmentKey(keyName) {
	$("#deleteEnvironmentKeyModal").data("keyName", keyName);
	$("#deleteEnvironmentKeyName").text(keyName);
	$("#confirmDeleteEnvironmentKeyName").val("");
	$("#btnConfirmDeleteEnvironmentKey").prop("disabled", true);
	$("#deleteEnvironmentKeyError").addClass("d-none").text("");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteEnvironmentKeyModal")).show();
}

/**
 * Function: confirmDeleteEnvironmentKey
 * @param () none
 * @returns () nothing
 * Function that deletes an environment key after its name has been confirmed.
 */
function confirmDeleteEnvironmentKey() {
	// Get the modal and the environment key to be deleted
	var modal = $("#deleteEnvironmentKeyModal");
	var keyName = modal.data("keyName");
	
	// Ensure the key name has been confirmed before proceeding
	if (!keyName || $("#confirmDeleteEnvironmentKeyName").val() !== keyName) return;

	// Disable the confirm button to prevent multiple submissions
	$("#btnConfirmDeleteEnvironmentKey").prop("disabled", true);
	
	// Make the API request to delete the environment key
	apiRequest("DELETE", "/environment-keys/" + encodeURIComponent(keyName)).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteEnvironmentKeyModal")).hide();
		loadEnvironmentKeys();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not delete environment key";
		$("#deleteEnvironmentKeyError").removeClass("d-none").text(message);
		$("#btnConfirmDeleteEnvironmentKey").prop("disabled", false);
	});
}

/**
 * Function: loadApps
 * @param () none
 * @returns (jqXHR) the underlying ajax promise
 * Function that fetches the database app list and renders it with the current filter
 */
function loadApps(realmLoadGeneration) {
	return apiRequest("GET", "/configuration/apps").done(function(response) {
		if (typeof realmLoadGeneration === "number" && realmLoadGeneration !== appRealmLoadGeneration) return;
		cachedApps = response.apps || [];
		renderFilteredApps();
	});
}

/**
 * Function: renderFilteredApps
 * @param () none
 * @returns () nothing
 * Function that filters and sorts cached applications before rendering
 */
function renderFilteredApps() {
	// Get the current filter text and prepare the list of applications to render
	var filter = String($("#appConfigurationFilter").val() || "").trim().toLowerCase();
	var apps = cachedApps.slice();
	var appsByConfig = Object.create(null);
	
	// Index cached applications by their configuration name for quick lookup
	cachedApps.forEach(function(app) {
		appsByConfig[String(app.appName || "").toLowerCase()] = app;
	});
	
	// Add any registered applications that are not already in the apps list
	Object.keys(registeredApplicationsByConfig).forEach(function(config) {
		if (appsByConfig[String(config).toLowerCase()]) return;
		apps.push({
			appName: config,
			owner: null,
			lastUpdatedOn: null,
			location: "",
			diskStorage: null,
			diskResourceCount: null,
			databaseStorage: null,
			databaseResourceCount: null,
			registered: true
		});
	});

	// Filter applications based on the current filter text
	var filteredApps = apps.filter(function(app) {
		var application = registeredApplicationsByConfig[app.appName] || null;
		return String(app.appName || "").toLowerCase().indexOf(filter) !== -1
			|| String(app.owner || "").toLowerCase().indexOf(filter) !== -1
			|| String(application ? application.NAME || "" : "").toLowerCase().indexOf(filter) !== -1;
	});

	// Sort the filtered applications based on the current sort key and direction
	filteredApps.sort(function(left, right) {
		var leftValue;
		var rightValue;
		if (appSortKey === "lastUpdatedOn") {
			leftValue = left.lastUpdatedOn ? new Date(left.lastUpdatedOn).getTime() : 0;
			rightValue = right.lastUpdatedOn ? new Date(right.lastUpdatedOn).getTime() : 0;
		} else if (appSortKey === "registeredName") {
			var leftApplication = registeredApplicationsByConfig[left.appName] || null;
			var rightApplication = registeredApplicationsByConfig[right.appName] || null;
			leftValue = String(leftApplication ? leftApplication.NAME || "" : "").toLowerCase();
			rightValue = String(rightApplication ? rightApplication.NAME || "" : "").toLowerCase();
		} else if (appSortKey === "registered") {
			leftValue = left.registered == null ? -1 : left.registered ? 1 : 0;
			rightValue = right.registered == null ? -1 : right.registered ? 1 : 0;
		} else if (appSortKey === "advertised" || appSortKey === "enabled") {
			var leftRegistration = registeredApplicationsByConfig[left.appName] || null;
			var rightRegistration = registeredApplicationsByConfig[right.appName] || null;
			leftValue = appSortKey === "advertised" ? isRegisteredApplicationAdvertised(leftRegistration) : isRegisteredApplicationEnabled(leftRegistration);
			rightValue = appSortKey === "advertised" ? isRegisteredApplicationAdvertised(rightRegistration) : isRegisteredApplicationEnabled(rightRegistration);
		} else {
			leftValue = String(left[appSortKey] || "").toLowerCase();
			rightValue = String(right[appSortKey] || "").toLowerCase();
		}
		var comparison = typeof leftValue === "string"
			? leftValue.localeCompare(rightValue)
			: leftValue === rightValue ? 0 : leftValue < rightValue ? -1 : 1;
		return appSortDirection === "asc" ? comparison : -comparison;
	});

	// Render the filtered and sorted applications in the table
	renderApps(filteredApps, filter !== "");
	updateSortHeaders("#appsTable", appSortKey, appSortDirection);
}

/**
 * Function: updateSortHeaders
 * @param (string) tableSelector
 * @param (string) sortKey
 * @param (string) sortDirection
 * @returns () nothing
 * Function that updates table sort states and direction indicators
 */
function updateSortHeaders(tableSelector, sortKey, sortDirection) {
	$(tableSelector + " button[data-sort-key]").each(function() {
		var isActive = $(this).data("sortKey") === sortKey;
		$(this).closest("th").attr("aria-sort", isActive ? (sortDirection === "asc" ? "ascending" : "descending") : "none");
		$(this).find("span").html(isActive ? (sortDirection === "asc" ? "&#8593;" : "&#8595;") : "&#8597;");
	});
}

/**
 * Function: isRegisteredApplicationEnabled
 * @param (object|null) application
 * @returns (boolean) whether the registered application is enabled
 * Function that normalizes the registered application's enabled flag
 */
function isRegisteredApplicationEnabled(application) {
	return !!application && (application.ENABLED === true || application.ENABLED === 1 || application.ENABLED === "1");
}

/**
 * Function: isRegisteredApplicationAdvertised
 * @param (object|null) application
 * @returns (boolean) whether the registered application is advertised
 * Function that normalizes the registered application's advertised flag
 */
function isRegisteredApplicationAdvertised(application) {
	return !!application && (application.ADVERTISED === true || application.ADVERTISED === 1 || application.ADVERTISED === "1");
}

/**
 * Function: compareTableValues
 * @param (variable) left
 * @param (variable) right
 * @param (string) direction
 * @returns (integer) comparison result
 * Function that compares table values in the requested sort direction
 */
function compareTableValues(left, right, direction) {
	var comparison = typeof left === "boolean" && typeof right === "boolean"
		? (left === right ? 0 : left ? 1 : -1)
		: String(left == null ? "" : left).localeCompare(String(right == null ? "" : right), undefined, { sensitivity: "base", numeric: true });
	return direction === "asc" ? comparison : -comparison;
}

/**
 * Function: loadUsers
 * @param () none
 * @returns () nothing
 * Function that fetches the user list and renders it
 */
function loadUsers() {
	var finishTabLoading = beginAdminTabLoading("tab-user-management");
	apiRequest("GET", "/users").done(function(response) {
		cachedUsers = response.users || [];
		renderFilteredUsers();
	}).always(finishTabLoading);
}

/**
 * Function: loadRegisteredApplications
 * @param () none
 * @returns (jqXHR) the API promise for an authenticated user
 * Function that fetches registered applications for the current realm and renders their metadata
 */
function loadRegisteredApplications(realmLoadGeneration) {
	if (typeof realmLoadGeneration !== "number") registeredApplicationsByConfig = {};
	return apiRequest("GET", "/registered-applications").done(function(response) {
		if (typeof realmLoadGeneration === "number" && realmLoadGeneration !== appRealmLoadGeneration) return;
		var applicationsByConfig = {};
		(response.applications || []).forEach(function(application) {
			applicationsByConfig[application.CONFIG_NAME] = application;
		});
		registeredApplicationsByConfig = applicationsByConfig;
	});
}

/**
 * Function: loadDashboardLookups
 * @param () none
 * @returns (jqXHR) the API promise for dashboard lookups
 * Function that loads the dashboard group and subgroup choices for the registration editor
 */
function loadDashboardLookups() {
	return apiRequest("GET", "/lookups/dashboard");
}

/**
 * Function: populateRegisteredApplicationLookup
 * @param (string) selector - The selector for the lookup element
 * @param (array) values - The array of values to populate the lookup with
 * @param (string) currentValue - The current value to retain in the lookup
 * @param (string) placeholder - The placeholder text for the empty option
 * @returns () nothing
 * Function that populates a registered application lookup while retaining an existing value that is not in the lookup data
 */
function populateRegisteredApplicationLookup(selector, values, currentValue, placeholder) {
	var select = $(selector).empty();
	select.append($("<option>").val("").text(placeholder));
	var options = Array.isArray(values) ? values.slice() : [];
	if (currentValue && options.indexOf(currentValue) === -1) options.push(currentValue);
	options.forEach(function(value) {
		select.append($("<option>").val(value).text(value));
	});
	select.val(currentValue || "");
}

/**
 * Function: openRegisteredApplicationEditor
 * @param (string) appName
 * @returns () nothing
 * Function that opens the registration editor for the selected app, prefilled when already registered
 */
function openRegisteredApplicationEditor(appName) {
	var application = registeredApplicationsByConfig[appName] || null;
	$("#registeredApplicationModal input, #registeredApplicationModal textarea, #registeredApplicationModal select").prop("disabled", false);
	$("#btnSaveRegisteredApplication").prop("disabled", true);
	$("#registeredApplicationModalTitle").text("Application MetaData - " + appName);
	$("#registeredApplicationModal").data("appConfig", appName);
	$("#registeredApplicationModal").data("originalConfig", application ? application.CONFIG_NAME : "");
	$("#registeredApplicationName").val(application ? (application.NAME || "") : appName);
	$("#registeredApplicationShortName").val(application ? application.SHORT_NAME : appName);
	$("#registeredApplicationDescription").val(application ? (application.DESCRIPTION || "") : "");
	$("#registeredApplicationAuthor").val(application ? (application.AUTHOR || "") : "");
	var groupName = application ? (application.GROUP_NAME || "") : "";
	var subGroup = application ? (application.SUB_GROUP || "") : "";
	
	// Populate the group and subgroup dropdowns with initial empty values
	populateRegisteredApplicationLookup("#registeredApplicationGroup", [], groupName, "Select a group");
	populateRegisteredApplicationLookup("#registeredApplicationSubGroup", [], subGroup, "Select a subgroup");
	
	// Set the display order, advertised, and enabled fields based on the application data
	$("#registeredApplicationDisplayOrder").val(application ? application.DISPLAY_ORDER : 0);
	$("#registeredApplicationAdvertised").prop("checked", application ? !!application.ADVERTISED : false);
	$("#registeredApplicationEnabled").prop("checked", application ? !!application.ENABLED : true);
	$("#registeredApplicationError").addClass("d-none").text("");
	
	// Initialize popovers for registration help icons
	$("#registeredApplicationModal .registration-help").each(function() {
		bootstrap.Popover.getOrCreateInstance(this);
	});

	// Show the registered application modal
	bootstrap.Modal.getOrCreateInstance(document.getElementById("registeredApplicationModal")).show();
	
	// Load dashboard lookups for groups and subgroups
	loadDashboardLookups().done(function(lookups) {
		if ($("#registeredApplicationModal").data("appConfig") !== appName) return;
		populateRegisteredApplicationLookup("#registeredApplicationGroup", lookups["dashboard-group"], groupName, "Select a group");
		populateRegisteredApplicationLookup("#registeredApplicationSubGroup", lookups["dashboard-subgroup"], subGroup, "Select a subgroup");
		$("#btnSaveRegisteredApplication").prop("disabled", false);
	}).fail(function(jqXHR) {
		if ($("#registeredApplicationModal").data("appConfig") !== appName) return;
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300)
			? jqXHR.responseText
			: "Could not load application groups and subgroups";
		$("#registeredApplicationError").removeClass("d-none").text(message);
	});
}

/**
 * Function: saveRegisteredApplication
 * @param () none
 * @returns () nothing
 * Function that saves registered application metadata through the admin API
 */
function saveRegisteredApplication() {
	var payload = {
		ORIGINAL_CONFIG_NAME: $("#registeredApplicationModal").data("originalConfig") || "",
		NAME: $("#registeredApplicationName").val().trim(),
		SHORT_NAME: $("#registeredApplicationShortName").val().trim(),
		CONFIG_NAME: $("#registeredApplicationModal").data("appConfig"),
		DESCRIPTION: $("#registeredApplicationDescription").val(),
		AUTHOR: $("#registeredApplicationAuthor").val(),
		GROUP_NAME: $("#registeredApplicationGroup").val(),
		SUB_GROUP: $("#registeredApplicationSubGroup").val(),
		DISPLAY_ORDER: $("#registeredApplicationDisplayOrder").val(),
		ADVERTISED: $("#registeredApplicationAdvertised").is(":checked"),
		ENABLED: $("#registeredApplicationEnabled").is(":checked")
	};
	apiRequest("POST", "/registered-applications", payload).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("registeredApplicationModal")).hide();
		loadRegisteredApplications().always(function() {
			loadApps();
		});
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not update registered application";
		$("#registeredApplicationError").removeClass("d-none").text(message);
	});
}

/**
 * Function: renderApps
 * @param (array) apps - app records from GET /admin/configuration/apps
 * @returns () nothing
 * Function that renders the App Configurations table
 */
function renderApps(apps, isFiltered) {
	var rows = apps.map(function(app) {
		var application = registeredApplicationsByConfig[app.appName] || null;
		var isAdvertised = isRegisteredApplicationAdvertised(application);
		var isEnabled = isRegisteredApplicationEnabled(application);
		var advertisedIcon = isAdvertised
			? "<span class='oi oi-check text-success' role='img' aria-label='Advertised' title='Advertised'></span>"
			: "<span class='oi oi-x text-danger' role='img' aria-label='Not advertised' title='Not advertised'></span>";
		var enabledIcon = isEnabled
			? "<span class='oi oi-check text-success' role='img' aria-label='Enabled' title='Enabled'></span>"
			: "<span class='oi oi-x text-danger' role='img' aria-label='Disabled' title='Disabled'></span>";
		var registrationTitle = "Edit MetaData for " + app.appName;
		var registrationLabel = "Edit MetaData for " + app.appName;
		var appNameCell = "<a href='../?c=" + escapeHtml(encodeURIComponent(app.appName)) + "' target='_blank' rel='noopener noreferrer'>" + escapeHtml(app.appName) + "</a>";
		var diskCount = app.diskResourceCount == null ? "?" : String(app.diskResourceCount);
		var databaseCount = app.databaseResourceCount == null ? "?" : String(app.databaseResourceCount);
		var diskLabel = app.diskResourceCount == null ? "Disk file count unknown" : "Disk files: " + diskCount;
		var databaseLabel = app.databaseResourceCount == null ? "Database resource count unknown" : "Active database resources: " + databaseCount;
		var storageCell = app.diskStorage === true
			? "<span class='text-secondary' role='img' aria-label='" + escapeHtml(diskLabel) + "' title='" + escapeHtml(diskLabel) + "'><svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' aria-hidden='true'><rect width='24' height='24' rx='4' fill='currentColor'></rect><rect x='8' y='3' width='8' height='6' rx='1' fill='none' stroke='white'></rect><path d='M8 7h8' stroke='white'></path><text x='12' y='20' text-anchor='middle' font-size='9' font-weight='bold' fill='white'" + (diskCount.length > 3 ? " textLength='18' lengthAdjust='spacingAndGlyphs'" : "") + ">" + escapeHtml(diskCount) + "</text></svg></span>"
			: "";
		if (app.diskStorage == null) {
			storageCell += "<span class='text-muted' role='img' aria-label='Disk storage unknown for this realm' title='Disk storage unknown for this realm'>?</span>";
		}
		if (app.databaseStorage === true) {
			storageCell += "<span class='text-primary" + (storageCell ? " ms-2" : "") + "' role='img' aria-label='" + escapeHtml(databaseLabel) + "' title='" + escapeHtml(databaseLabel) + "'><svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' aria-hidden='true'><rect width='24' height='24' rx='4' fill='currentColor'></rect><ellipse cx='12' cy='4.5' rx='4' ry='1.5' fill='none' stroke='white'></ellipse><path d='M8 4.5v4c0 .8 1.8 1.5 4 1.5s4-.7 4-1.5v-4' fill='none' stroke='white'></path><text x='12' y='20' text-anchor='middle' font-size='9' font-weight='bold' fill='white'" + (databaseCount.length > 3 ? " textLength='18' lengthAdjust='spacingAndGlyphs'" : "") + ">" + escapeHtml(databaseCount) + "</text></svg></span>";
		} else if (app.databaseStorage == null) {
			storageCell += "<span class='text-muted" + (storageCell ? " ms-2" : "") + "' role='img' aria-label='Database storage unknown' title='Database resources owned by others may not be visible'>?</span>";
		}
		if (!storageCell) storageCell = "<span role='img' aria-label='No storage found' title='No storage found'>&mdash;</span>";
		var registeredCell = app.registered === true
			? "<span class='oi oi-check text-success' role='img' aria-label='Registered' title='Registered'></span>"
			: app.registered === false
				? "<span class='oi oi-x text-danger' role='img' aria-label='Not registered' title='Not registered'></span>"
				: "<span class='text-muted' role='img' aria-label='Registration status unknown' title='Registrations owned by others may not be visible'>?</span>";
		return "<tr>"
			+ "<td>" + appNameCell + "</td>"
			+ "<td>" + (application && application.NAME ? escapeHtml(application.NAME) : "&mdash;") + "</td>"
			+ "<td>" + escapeHtml(app.owner || "Unassigned") + "</td>"
			+ "<td class='text-center'>" + storageCell + "</td>"
			+ "<td class='text-center'>" + registeredCell + "</td>"
			+ "<td class='text-center'>" + advertisedIcon + "</td>"
			+ "<td class='text-center'>" + enabledIcon + "</td>"
			+ "<td>" + (app.lastUpdatedOn ? escapeHtml(formatTimestamp(app.lastUpdatedOn)) : "&mdash;") + "</td>"
			+ "<td><div class='admin-action-group'>"
				+ (app.registered === false ? "" : "<button type='button' class='admin-action-button admin-action-primary' data-action='versions' data-app='" + escapeHtml(app.appName) + "' aria-label='Resources for " + escapeHtml(app.appName) + "' title='Show Application Resources for " + escapeHtml(app.appName) + "'><span class='oi oi-spreadsheet' aria-hidden='true'></span></button>")
				+ (app.canEditRegistration === false ? "" : "<button type='button' class='admin-action-button admin-action-neutral' data-action='app-registration' data-app='" + escapeHtml(app.appName) + "' title='" + escapeHtml(registrationTitle) + "' aria-label='" + escapeHtml(registrationLabel) + "'><span class='oi oi-cog' aria-hidden='true'></span></button>")
				+ (app.canDelete === false ? "" : "<button type='button' class='admin-action-button admin-action-danger' data-action='delete-app' data-app='" + escapeHtml(app.appName) + "' aria-label='Delete " + escapeHtml(app.appName) + "' title='Delete " + escapeHtml(app.appName) + "'><span class='oi oi-trash' aria-hidden='true'></span></button>")
			+ "</div></td>"
		+ "</tr>";
	});
	var emptyMessage = isFiltered ? "No apps match this filter" : "No apps found";
	$("#appsTableBody").html(rows.join("") || "<tr><td colspan='9' class='text-muted'>" + emptyMessage + "</td></tr>");
}

/**
 * Function: deleteApplication
 * @param (string) appName
 * @returns () nothing
 * Function that prompts for the application name before allowing deletion
 */
function deleteApplication(appName) {
	appName = String(appName);
	$("#deleteApplicationModal").data("appName", appName).data("realm", currentAppRealm).data("sessionGeneration", adminSessionGeneration);
	$("#deleteApplicationName").text(appName);
	$("#confirmDeleteApplicationName").val("");
	$("#btnConfirmDeleteApplication").prop("disabled", true);
	$("#deleteApplicationError").addClass("d-none").text("");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteApplicationModal")).show();
}

/**
 * Function: showFinalDeleteApplicationConfirmation
 * @param () none
 * @returns () nothing
 * Function that shows the final confirmation after the application name is entered
 */
function showFinalDeleteApplicationConfirmation() {
	var modal = $("#deleteApplicationModal");
	var appName = String(modal.data("appName") || "");
	if (appName === "" || String($("#confirmDeleteApplicationName").val()) !== appName) return;
	var realm = modal.data("realm");
	var sessionGeneration = modal.data("sessionGeneration");
	if (realm !== currentAppRealm || sessionGeneration !== adminSessionGeneration) {
		$("#deleteApplicationError").removeClass("d-none").text("The session or realm changed. Close this dialog and try again.");
		return;
	}

	$("#btnConfirmDeleteApplication").prop("disabled", true);
	modal.one("hidden.bs.modal", function() {
		if (realm !== currentAppRealm || sessionGeneration !== adminSessionGeneration) {
			window.alert("The session or realm changed. Deletion was cancelled.");
			return;
		}
		$("#deleteApplicationFinalModal").data("appName", appName).data("realm", realm).data("sessionGeneration", sessionGeneration).data("busy", false);
		$("#deleteApplicationFinalName").text(appName);
		$("#deleteApplicationFinalRealm").text(realm);
		$("#deleteApplicationFinalError").addClass("d-none").text("");
		$("#deleteApplicationFinalModal [data-bs-dismiss='modal'], #btnDeleteApplicationPermanently").prop("disabled", false);
		bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteApplicationFinalModal")).show();
	});
	bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteApplicationModal")).hide();
}

/**
 * Function: confirmDeleteApplication
 * @param () none
 * @returns () nothing
 * Function that deletes the application after final confirmation
 */
function confirmDeleteApplication() {
	var modal = $("#deleteApplicationFinalModal");
	var appName = modal.data("appName");
	var realm = modal.data("realm");
	var sessionGeneration = modal.data("sessionGeneration");
	if (modal.data("busy")) return;
	if (!appName || !realm || realm !== currentAppRealm || sessionGeneration !== adminSessionGeneration) {
		$("#deleteApplicationFinalError").removeClass("d-none").text("The session or realm changed. Close this dialog and try again.");
		return;
	}

	modal.data("busy", true);
	$("#deleteApplicationFinalError").addClass("d-none").text("");
	$("#deleteApplicationFinalModal [data-bs-dismiss='modal'], #btnDeleteApplicationPermanently").prop("disabled", true);
	apiRequest("DELETE", "/configuration/" + encodeURIComponent(appName), null, realm).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteApplicationFinalModal")).hide();
		if (realm === currentAppRealm && sessionGeneration === adminSessionGeneration) {
			loadRegisteredApplications().always(function() { loadApps(); });
		}
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not delete application";
		$("#deleteApplicationFinalError").removeClass("d-none").text(message);
	}).always(function() {
		modal.data("busy", false);
		$("#deleteApplicationFinalModal [data-bs-dismiss='modal'], #btnDeleteApplicationPermanently").prop("disabled", false);
	});
}

/**
 * Function: renderFilteredUsers
 * @param () none
 * @returns () nothing
 * Function that filters and sorts cached users before rendering
 */
function renderFilteredUsers() {
	var filter = String($("#userManagementFilter").val() || "").trim().toLowerCase();
	var filteredUsers = cachedUsers.filter(function(user) {
		return String(user.username || "").toLowerCase().indexOf(filter) !== -1 ||
			String(user.userType || "").toLowerCase().indexOf(filter) !== -1 ||
			String(user.userEmail || "").toLowerCase().indexOf(filter) !== -1;
	});
	filteredUsers.sort(function(left, right) {
		return compareTableValues(left[userSortKey], right[userSortKey], userSortDirection);
	});
	renderUsers(filteredUsers, filter !== "");
	updateSortHeaders("#usersTable", userSortKey, userSortDirection);
}

/**
 * Function: renderUsers
 * @param (array) users - filtered user records
 * @param (boolean) isFiltered - whether a search filter is active
 * @returns () nothing
 * Function that renders the User Management table
 */
function renderUsers(users, isFiltered) {
	var rows = users.map(function(user) {
		var toggleLabel = (user.enabled ? "Disable " : "Enable ") + user.username;
		var toggleButton = user.username === currentUsername
			? ""
			: "<button type='button' class='admin-action-button admin-action-" + (user.enabled ? "danger" : "success") + "' data-action='toggle-user' data-user='" + escapeHtml(user.username) + "' aria-label='" + escapeHtml(toggleLabel) + "' title='" + escapeHtml(toggleLabel) + "'><span class='oi oi-" + (user.enabled ? "ban" : "check") + "' aria-hidden='true'></span></button>";
		var deleteButton = user.username === currentUsername
			? ""
			: "<button type='button' class='admin-action-button admin-action-danger' data-action='delete-user' data-user='" + escapeHtml(user.username) + "' aria-label='Delete " + escapeHtml(user.username) + "' title='Delete " + escapeHtml(user.username) + "'><span class='oi oi-trash' aria-hidden='true'></span></button>";
		return "<tr>"
			+ "<td>" + escapeHtml(user.username) + "</td>"
			+ "<td>" + escapeHtml(user.userType) + "</td>"
			+ "<td>" + escapeHtml(user.userEmail) + "</td>"
			+ "<td>" + escapeHtml(user.allowedAppRealms || "") + "</td>"
			+ "<td class='text-center'>" + (user.enabled
				? "<span class='oi oi-check text-success' role='img' aria-label='Enabled' title='Enabled'></span>"
				: "<span class='oi oi-x text-danger' role='img' aria-label='Disabled' title='Disabled'></span>") + "</td>"
			+ "<td><div class='admin-action-group'>"
				+ "<button type='button' class='admin-action-button admin-action-neutral' data-action='edit-user' data-user='" + escapeHtml(user.username) + "' aria-label='Edit " + escapeHtml(user.username) + "' title='Edit " + escapeHtml(user.username) + "'><span class='oi oi-pencil' aria-hidden='true'></span></button>"
				+ toggleButton
				+ deleteButton + "</div></td>"
		+ "</tr>";
	});
	var emptyMessage = isFiltered ? "No users match this filter" : "No users found";
	$("#usersTableBody").data("users", users).html(rows.join("") || "<tr><td colspan='6' class='text-muted'>" + emptyMessage + "</td></tr>");
}

/**
 * Function: deleteUser
 * @param (string) username
 * @returns () nothing
 * Function that prompts for the username before allowing deletion
 */
function deleteUser(username) {
	if (!username || username === currentUsername) return;
	$("#deleteUserModal").data("username", username);
	$("#deleteUserName").text(username);
	$("#confirmDeleteUserName").val("");
	$("#btnConfirmDeleteUser").prop("disabled", true);
	$("#deleteUserError").addClass("d-none").text("");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteUserModal")).show();
}

/**
 * Function: confirmDeleteUser
 * @param () none
 * @returns () nothing
 * Function that deletes a user after their username has been confirmed
 */
function confirmDeleteUser() {
	var modal = $("#deleteUserModal");
	var username = modal.data("username");
	if (!username || username === currentUsername || $("#confirmDeleteUserName").val() !== username) return;

	$("#btnConfirmDeleteUser").prop("disabled", true);
	apiRequest("DELETE", "/users/" + encodeURIComponent(username)).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("deleteUserModal")).hide();
		loadUsers();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not delete user";
		$("#deleteUserError").removeClass("d-none").text(message);
		$("#btnConfirmDeleteUser").prop("disabled", false);
	});
}

/**
 * Function: isEditableResourcePath
 * @param (string) path
 * @returns (boolean) whether the resource can be edited as text
 */
function isEditableResourcePath(path) {
	if (typeof path !== "string") return false;
	var dot = path.lastIndexOf(".");
	return dot > path.lastIndexOf("/") && ["html", "js", "css"].indexOf(path.slice(dot + 1).toLowerCase()) !== -1;
}

/**
 * Function: showResourceVersions
 * @param (string) appName
 * @returns () nothing
 * Function that loads and displays an application's resource version history
 */
function showResourceVersions(appName) {
	return apiRequest("GET", "/configuration/" + encodeURIComponent(appName) + "/resources").done(function(response) {
		var resources = response.resources || [];
		if ($("#resourcesModal").data("app") !== appName) $("#resourcesModal").data("directory", "");
		$("#resourcesModal").data("app", appName);
		$("#resourcesModal").data("resources", resources);
		$("#resourcesModalTitle").text("Application Resources (" + appName + ")");
		var limits = response.uploadLimits;
		if (limits && limits.perFile != null && limits.perRequest != null) {
			var requestLimit = String(limits.perRequest).trim() === "0" ? "no PHP limit per request" : limits.perRequest + " per request";
			$("#resourceUploadLimits").text("Upload limits: " + limits.perFile + " per file; " + requestLimit + ".");
		} else {
			$("#resourceUploadLimits").text("PHP upload limits unavailable.");
		}
		renderResourceVersions();
		bootstrap.Modal.getOrCreateInstance(document.getElementById("resourcesModal")).show();
	});
}

/**
 * Function: resourceIcon
 * @param (string) name
 * @returns (string) decorative icon markup
 */
function resourceIcon(name) {
	var icons = {
		folder: "folder",
		file: "document",
		edit: "pencil",
		delete: "trash",
		check: "check",
		close: "x",
		download: "data-transfer-download"
	};
	return "<span class='resource-icon oi oi-" + icons[name] + "' aria-hidden='true'></span>";
}

/**
 * Function: renderResourceVersions
 * @param () none
 * @returns () nothing
 * Function that renders the cached resource versions, optionally hiding inactive versions
 */
function renderResourceVersions() {
	var resources = $("#resourcesModal").data("resources") || [];
	var currentPath = String($("#resourcesModal").data("directory") || "").replace(/\\/g, "/");
	var hideInactive = $("#hideInactiveResourceVersions").is(":checked");
	var pathPrefix = currentPath ? currentPath + "/" : "";
	var directories = Object.create(null);
	var files = Object.create(null);
	var versionCounts = Object.create(null);
	resources.forEach(function(resource) {
		var path = String(resource.PATH || "").replace(/\\/g, "/");
		if (pathPrefix && path.indexOf(pathPrefix) !== 0) return;
		var relativePath = pathPrefix ? path.slice(pathPrefix.length) : path;
		var separator = relativePath.indexOf("/");
		if (separator !== -1) {
			var directoryName = relativePath.slice(0, separator);
			directories[directoryName] = pathPrefix + directoryName;
		} else {
			if (relativePath === ".placeholder") return;
			versionCounts[path] = (versionCounts[path] || 0) + 1;
			if (hideInactive && !resource.IS_ACTIVE) return;
			if (!files[path]) files[path] = [];
			files[path].push(resource);
		}
	});

	var entries = Object.keys(directories).map(function(name) {
		return { isDirectory: true, name: name, path: directories[name] };
	}).concat(Object.keys(files).map(function(path) {
		var versions = files[path].sort(function(a, b) { return Number(b.VERSION) - Number(a.VERSION); });
		return { isDirectory: false, name: path.split("/").pop(), path: path, versions: versions };
	})).sort(function(a, b) {
		return (a.isDirectory === b.isDirectory ? 0 : (a.isDirectory ? -1 : 1)) || a.name.localeCompare(b.name);
	});

	var rows = [];
	entries.forEach(function(entry) {
		if (entry.isDirectory) {
			rows.push("<tr class='resource-directory-row'>"
				+ "<td><button type='button' class='btn btn-link p-0 text-start text-decoration-none resource-name' data-action='open-resource-directory' data-path='" + escapeHtml(entry.path) + "' aria-label='Open folder " + escapeHtml(entry.path) + "'><span class='resource-folder-icon'>" + resourceIcon("folder") + "</span>" + escapeHtml(entry.name) + "</button></td>"
				+ "<td colspan='5'></td>"
				+ "<td><div class='admin-action-group'><button type='button' class='admin-action-button admin-action-primary' data-action='download-resource-directory' data-path='" + escapeHtml(entry.path) + "' aria-label='Download folder " + escapeHtml(entry.path) + " as ZIP' title='Download folder as ZIP'>" + resourceIcon("download") + "</button></div></td>"
			+ "</tr>");
			return;
		}
		entry.versions.forEach(function(resource) {
			var actions = "";
			if (resource.IS_ACTIVE) {
				if (isEditableResourcePath(resource.PATH)) actions += "<button type='button' class='admin-action-button admin-action-neutral' data-action='edit-resource' data-path='" + escapeHtml(resource.PATH) + "' aria-label='Edit " + escapeHtml(resource.PATH) + "' title='Edit'>" + resourceIcon("edit") + "</button>";
			}
			if (!resource.IS_ACTIVE || versionCounts[entry.path] === 1) {
				actions += "<button type='button' class='admin-action-button admin-action-danger' data-action='delete-resource-version' data-active='" + (resource.IS_ACTIVE ? "true" : "false") + "' data-path='" + escapeHtml(resource.PATH) + "' data-version='" + resource.VERSION + "' aria-label='Delete version " + resource.VERSION + " of " + escapeHtml(resource.PATH) + "' title='Delete version'>" + resourceIcon("delete") + "</button>";
			}
			if (!resource.IS_ACTIVE) actions += "<button type='button' class='admin-action-button admin-action-success' data-action='activate-version' data-path='" + escapeHtml(resource.PATH) + "' data-version='" + resource.VERSION + "' aria-label='Activate version " + resource.VERSION + " of " + escapeHtml(resource.PATH) + "' title='Activate version'>" + resourceIcon("check") + "</button>";
			actions += "<button type='button' class='admin-action-button admin-action-primary' data-action='download-resource' data-path='" + escapeHtml(resource.PATH) + "' data-version='" + resource.VERSION + "' aria-label='Download version " + resource.VERSION + " of " + escapeHtml(resource.PATH) + "' title='Download'>" + resourceIcon("download") + "</button>";
			rows.push("<tr>"
				+ "<td><span class='resource-name' title='" + escapeHtml(resource.PATH) + "'><span class='resource-file-icon'>" + resourceIcon("file") + "</span>" + escapeHtml(entry.name) + "</span></td>"
				+ "<td>" + resource.VERSION + "</td>"
				+ "<td class='text-center'>" + (resource.IS_ACTIVE
					? "<span class='text-success' role='img' aria-label='Active' title='Active'>" + resourceIcon("check") + "</span>"
					: "<span class='text-danger' role='img' aria-label='Inactive' title='Inactive'>" + resourceIcon("close") + "</span>") + "</td>"
				+ "<td>" + escapeHtml(resource.OWNED_BY || "Unassigned") + "</td>"
				+ "<td>" + escapeHtml(resource.UPDATED_BY) + "</td>"
				+ "<td>" + escapeHtml(formatTimestamp(resource.UPDATED_ON)) + "</td>"
				+ "<td><div class='admin-action-group'>" + actions + "</div></td>"
			+ "</tr>");
		});
	});
	var hasResourcesInFolder = resources.some(function(resource) {
		var path = String(resource.PATH || "").replace(/\\/g, "/");
		return path.split("/").pop() !== ".placeholder" && (currentPath ? path.indexOf(pathPrefix) === 0 : true);
	});
	var emptyMessage = hasResourcesInFolder && hideInactive
		? "No active resources in this folder (inactive versions hidden)"
		: (currentPath ? "This folder contains no resources" : (resources.length ? "No resources to display" : "No resources in database"));
	$("#resourcesTableBody").html(rows.length ? rows.join("") : "<tr><td colspan='7' class='text-muted'>"
		+ emptyMessage
		+ "</td></tr>");

	var pathParts = currentPath ? currentPath.split("/") : [];
	var breadcrumbItems = ["<li class='breadcrumb-item" + (pathParts.length ? "" : " active") + "'"
		+ (pathParts.length ? "" : " aria-current='page'") + ">"
		+ (pathParts.length ? "<button type='button' class='btn btn-link btn-sm px-1 py-0' data-path=''>/ resources</button>" : "/ resources")
		+ "</li>"];
	var accumulatedPath = "";
	pathParts.forEach(function(part, index) {
		accumulatedPath = accumulatedPath ? accumulatedPath + "/" + part : part;
		var isCurrent = index === pathParts.length - 1;
		breadcrumbItems.push("<li class='breadcrumb-item" + (isCurrent ? " active" : "") + "'"
			+ (isCurrent ? " aria-current='page'" : "") + ">"
			+ (isCurrent
				? escapeHtml(part)
				: "<button type='button' class='btn btn-link btn-sm px-1 py-0' data-path='" + escapeHtml(accumulatedPath) + "'>" + escapeHtml(part) + "</button>")
			+ "</li>");
	});
	$("#resourceBreadcrumbs").html("<ol class='breadcrumb small mb-2'>" + breadcrumbItems.join("") + "</ol>");
}

/**
 * Function: readDirectoryEntries
 * @param (object) reader - browser directory entry reader
 * @returns (Promise) directory entries
 * Function to read all batches returned by a browser directory entry reader
 */
function readDirectoryEntries(reader) {
	return new Promise(function(resolve, reject) {
		var entries = [];
		function readBatch() {
			reader.readEntries(function(batch) {
				if (batch.length === 0) {
					resolve(entries);
					return;
				}
				entries = entries.concat(Array.prototype.slice.call(batch));
				readBatch();
			}, reject);
		}
		readBatch();
	});
}

/**
 * Function: collectFilesFromEntry
 * @param (object) entry - browser file or directory entry
 * @param (string) parentPath - relative parent path
 * @returns (Promise) uploaded file/path pairs
 * Function to collect files recursively while preserving dropped folder paths
 */
function collectFilesFromEntry(entry, parentPath) {
	var path = parentPath ? parentPath + "/" + entry.name : entry.name;
	if (entry.isFile) {
		return new Promise(function(resolve, reject) {
			entry.file(function(file) {
				resolve([{ file: file, path: path }]);
			}, reject);
		});
	}
	if (!entry.isDirectory) return Promise.resolve([]);
	return readDirectoryEntries(entry.createReader()).then(function(entries) {
		return Promise.all(entries.map(function(child) {
			return collectFilesFromEntry(child, path);
		})).then(function(groups) {
			return groups.reduce(function(files, group) { return files.concat(group); }, []);
		});
	});
}

/**
 * Function: uploadResourceFiles
 * @param (array) files - objects containing a File and its relative resource path
 * @returns () nothing
 * Function to validate and upload multiple resources in a single request
 */
function uploadResourceFiles(files) {
	if (!files || files.length === 0 || $("#btnUploadResources").prop("disabled")) return;
	var allowedExtensions = ["js", "css", "html", "geojson", "svg", "png", "jpg", "jpeg", "gif", "webp", "ico", "mp4"];
	var normalizedFiles = files.map(function(item) {
		return { file: item.file, path: String(item.path || item.file.name).replace(/\\/g, "/") };
	});
	var invalidFile = normalizedFiles.find(function(item) {
		var extension = item.path.split(".").pop().toLowerCase();
		return allowedExtensions.indexOf(extension) === -1;
	});
	if (invalidFile) {
		$("#resourceUploadStatus").removeClass("d-none").addClass("text-danger")
			.text("Unsupported file type: " + invalidFile.path);
		$("#resourceUploadInput").val("");
		return;
	}

	var appName = $("#resourcesModal").data("app");
	var formData = new FormData();
	var paths = [];
	normalizedFiles.forEach(function(item) {
		formData.append("files[]", item.file, item.file.name);
		paths.push(item.path);
	});
	formData.append("paths", JSON.stringify(paths));
	$("#resourceUploadStatus").addClass("d-none").removeClass("text-danger").text("");
	setResourcesBusy("Uploading " + normalizedFiles.length + " file(s)...", true);
	$("#btnUploadResources, #resourceUploadInput").prop("disabled", true);

	apiRequest("POST", "/configuration/" + encodeURIComponent(appName) + "/resources", formData).done(function(response) {
		setResourcesBusy("", false);
		showResourceVersions(appName);
		loadApps();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not upload files";
		setResourcesBusy("", false);
		$("#resourceUploadStatus").removeClass("d-none").addClass("text-danger");
		$("#resourceUploadStatus").text(message);
	}).always(function() {
		$("#btnUploadResources, #resourceUploadInput").prop("disabled", false);
		$("#resourceUploadInput").val("");
	});
}

/**
 * Function: downloadApplicationResources
 * @param (string) appName
 * @param (string|undefined) directory - folder to download; defaults to the open folder
 * @returns () nothing
 * Function to package active resources in a folder into a ZIP download
 */
function downloadApplicationResources(appName, directory) {
	if ($("#btnDownloadResources").prop("disabled")) return;
	if (typeof JSZip === "undefined") {
		$("#resourceDownloadStatus").removeClass("d-none").addClass("text-danger")
			.text("ZIP download is unavailable because the ZIP library did not load");
		return;
	}

	if (directory === undefined) directory = $("#resourcesModal").data("directory") || "";
	directory = String(directory).replace(/\\/g, "/");
	var directoryPrefix = directory ? directory + "/" : "";
	$("#resourceDownloadStatus").addClass("d-none").removeClass("text-danger").text("");
	$("#btnDownloadResources").prop("disabled", true);
	setResourcesBusy("Preparing application resources...", true);
	apiRequest("GET", "/configuration/" + encodeURIComponent(appName) + "/resources").done(function(response) {
		var activeResources = (response.resources || []).filter(function(resource) {
			var path = String(resource.PATH || "").replace(/\\/g, "/");
			return resource.IS_ACTIVE && (!directoryPrefix || path.indexOf(directoryPrefix) === 0);
		});
		if (activeResources.length === 0) {
			setResourcesBusy("", false);
			$("#resourceDownloadStatus").removeClass("d-none").addClass("text-danger");
			$("#resourceDownloadStatus").text(directory ? "No active resources are available in this folder" : "No active resources are available to download");
			$("#btnDownloadResources").prop("disabled", false);
			return;
		}

		var zip = new JSZip();
		var resourceRequests = activeResources.map(function(resource) {
			var path = String(resource.PATH || "").replace(/\\/g, "/");
			var parts = path.split("/");
			if (!path || path.charAt(0) === "/" || parts.some(function(part) { return !part || part === "." || part === ".."; })) {
				return Promise.reject(new Error("Unsafe resource path: " + path));
			}
			return new Promise(function(resolve, reject) {
				apiRequest("GET", "/configuration/" + encodeURIComponent(appName) + "/resource?path=" + encodeURIComponent(path))
					.done(function(contentResponse) {
						try {
							var binary = window.atob(contentResponse.contentBase64 || "");
							var bytes = new Uint8Array(binary.length);
							for (var index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
							zip.file(directoryPrefix ? path.slice(directoryPrefix.length) : path, bytes);
							resolve();
						} catch (error) {
							reject(error);
						}
					})
					.fail(function(jqXHR) {
						var message = (jqXHR.responseText && jqXHR.responseText.length < 300)
							? jqXHR.responseText
							: "Could not load resource " + path;
						reject(new Error(message));
					});
			});
		});

		Promise.all(resourceRequests).then(function() {
			return zip.generateAsync({ type: "blob" });
		}).then(function(blob) {
			var downloadUrl = URL.createObjectURL(blob);
			var link = document.createElement("a");
			link.href = downloadUrl;
			link.download = appName + (directory ? "-" + directory.replace(/[\\/:*?"<>|]/g, "-") : "") + ".zip";
			document.body.appendChild(link);
			link.click();
			link.remove();
			window.setTimeout(function() { URL.revokeObjectURL(downloadUrl); }, 1000);
			setResourcesBusy("", false);
		}).catch(function(error) {
			setResourcesBusy("", false);
			$("#resourceDownloadStatus").removeClass("d-none").addClass("text-danger");
			$("#resourceDownloadStatus").text(error.message || "Could not create ZIP download");
		}).then(function() {
			$("#btnDownloadResources").prop("disabled", false);
		});
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not list application resources";
		setResourcesBusy("", false);
		$("#resourceDownloadStatus").removeClass("d-none").addClass("text-danger");
		$("#resourceDownloadStatus").text(message);
		$("#btnDownloadResources").prop("disabled", false);
	});
}

/**
 * Function: downloadResourceVersion
 * @param (string) appName
 * @param (string) path
 * @param (number) version
 * @returns () nothing
 * Function to download a single resource version as a file without zipping
 */
function downloadResourceVersion(appName, path, version) {
	$("#resourceDownloadStatus").addClass("d-none").removeClass("text-danger").text("");
	apiRequest("GET", "/configuration/" + encodeURIComponent(appName) + "/resource?path=" + encodeURIComponent(path) + "&version=" + encodeURIComponent(version)).done(function(response) {
		var binary = window.atob(response.contentBase64 || "");
		var bytes = new Uint8Array(binary.length);
		for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
		var blob = new Blob([bytes]);
		var downloadUrl = URL.createObjectURL(blob);
		var link = document.createElement("a");
		link.href = downloadUrl;
		link.download = String(path).replace(/\\/g, "/").split("/").pop() || "resource";
		document.body.appendChild(link);
		link.click();
		link.remove();
		window.setTimeout(function() { URL.revokeObjectURL(downloadUrl); }, 1000);
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not download resource";
		$("#resourceDownloadStatus").removeClass("d-none").addClass("text-danger").text(message);
	});
}

/**
 * Function: setResourcesBusy
 * @param (string) message
 * @param (boolean) isBusy
 * @returns () nothing
 * Function to show or hide the resources modal-wide working overlay
 */
function setResourcesBusy(message, isBusy) {
	$("#resourcesBusyMessage").text(message || "Working...");
	$("#resourcesBusyOverlay").toggleClass("d-none", !isBusy);
}

/**
 * Function: decodeResourceContent
 * @param (string) contentBase64
 * @returns (string) decoded resource content
 * Function that decodes UTF-8 resource content from Base64
 */
function decodeResourceContent(contentBase64) {
	var binary = window.atob(contentBase64 || "");
	var bytes = new Uint8Array(binary.length);
	for (var index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
	return new TextDecoder("utf-8").decode(bytes);
}

/**
 * Function: openResourceEditor
 * @param (string) appName
 * @param (string) path
 * @returns () nothing
 * Function that loads active resource content into the editor
 */
function openResourceEditor(appName, path) {
	if (!isEditableResourcePath(path)) {
		window.alert("Only HTML, JavaScript, and CSS resources can be edited.");
		return;
	}
	var extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
	var mode = extension === "js" ? "javascript" : extension;
	if (typeof ace === "undefined" || !ace.require("ace/mode/" + mode) || !ace.require("ace/theme/textmate") || !ace.require("ace/ext/searchbox")) {
		window.alert("The resource editor could not be loaded. Please reload the page and try again.");
		return;
	}
	apiRequest("GET", "/configuration/" + encodeURIComponent(appName) + "/resource?path=" + encodeURIComponent(path)).done(function(response) {
		if (!resourceEditor) {
			resourceEditor = ace.edit("resourceEditorContent");
			resourceEditor.setTheme("ace/theme/textmate");
			resourceEditor.setShowPrintMargin(false);
			resourceEditor.session.setUseWorker(false);
			resourceEditor.setOption("textInputAriaLabel", "Resource source code");
		}
		$("#resourceEditorModal").data("app", appName).data("path", path);
		$("#resourceEditorPath").text(path + " (current version " + response.version + ")");
		resourceEditor.session.setMode("ace/mode/" + mode);
		resourceEditor.setValue(decodeResourceContent(response.contentBase64), -1);
		resourceEditor.session.getUndoManager().reset();
		$("#resourceEditorError").addClass("d-none").text("");
		bootstrap.Modal.getOrCreateInstance(document.getElementById("resourceEditorModal")).show();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not load resource";
		window.alert(message);
	});
}

/**
 * Function: saveResourceEditor
 * @param () none
 * @returns () nothing
 * Function that saves edited resource content as a new version
 */
function saveResourceEditor() {
	var modal = $("#resourceEditorModal");
	if (!resourceEditor) {
		$("#resourceEditorError").removeClass("d-none").text("The resource editor is not available.");
		return;
	}
	apiRequest("PUT", "/configuration/" + encodeURIComponent(modal.data("app")) + "/resource", {
		path: modal.data("path"),
		content: resourceEditor.getValue()
	}).done(function() {
		bootstrap.Modal.getOrCreateInstance(document.getElementById("resourceEditorModal")).hide();
		showResourceVersions(modal.data("app"));
		loadApps();
	}).fail(function(jqXHR) {
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not save resource";
		$("#resourceEditorError").removeClass("d-none").text(message);
	});
}

/**
 * Function: activateVersion
 * @param (string) appName
 * @param (string) path
 * @param (integer|string) version
 * @returns () nothing
 * Function that activates a resource version and refreshes application data
 */
function activateVersion(appName, path, version) {
	apiRequest("POST", "/configuration/" + encodeURIComponent(appName) + "/activate", { path: path, version: version }).done(function() {
		showResourceVersions(appName);
		loadApps();
	});
}

/**
 * Function: deleteResourceVersion
 * @param (string) appName
 * @param (string) path
 * @param (integer|string) version
 * @param (boolean) isActive
 * @returns () nothing
 * Function that asks for confirmation before deleting a resource version
 */
function deleteResourceVersion(appName, path, version, isActive) {
	var modal = $("#deleteResourceVersionModal");
	modal.data("app", appName).data("path", path).data("version", version).data("isActive", isActive)
		.data("realm", currentAppRealm).data("sessionGeneration", adminSessionGeneration)
		.data("busy", false).data("returnFocus", document.activeElement);
	$("#deleteResourceVersionPrompt").text(isActive
		? "Permanently delete this active resource? This may affect the live application and cannot be undone."
		: "Permanently delete this inactive resource version? This cannot be undone.");
	$("#deleteResourceVersionPath").text(path);
	$("#deleteResourceVersionNumber").text(version);
	$("#deleteResourceVersionError").addClass("d-none").text("");
	$("#btnConfirmDeleteResourceVersion, #deleteResourceVersionModal [data-action='cancel-resource-delete']").prop("disabled", false);
	$("#resourcesModal .resources-modal-content > .modal-header, #resourcesModal .resources-modal-content > .modal-body, #resourcesModal .resources-modal-content > .modal-footer").attr("inert", "");
	modal.removeClass("d-none");
	$("#deleteResourceVersionModal .modal-footer [data-action='cancel-resource-delete']").trigger("focus");
}

function closeDeleteResourceVersion() {
	var modal = $("#deleteResourceVersionModal");
	if (modal.data("busy")) return;
	modal.addClass("d-none");
	$("#resourcesModal .resources-modal-content > .modal-header, #resourcesModal .resources-modal-content > .modal-body, #resourcesModal .resources-modal-content > .modal-footer").removeAttr("inert");
	var returnFocus = modal.data("returnFocus");
	if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
}

/**
 * Function: confirmDeleteResourceVersion
 * @param () none
 * @returns () nothing
 * Function that confirms the deletion of a resource version
 */
function confirmDeleteResourceVersion() {
	var modal = $("#deleteResourceVersionModal");
	if (modal.data("busy")) return;
	var appName = modal.data("app");
	var path = modal.data("path");
	var version = modal.data("version");
	modal.data("busy", true);
	$("#deleteResourceVersionError").addClass("d-none").text("");
	$("#deleteResourceVersionModal").trigger("focus");
	$("#btnConfirmDeleteResourceVersion, #deleteResourceVersionModal [data-action='cancel-resource-delete']").prop("disabled", true);
	apiRequest("POST", "/configuration/" + encodeURIComponent(appName) + "/delete-version", { path: path, version: version, isActive: modal.data("isActive") }, modal.data("realm")).done(function() {
		modal.data("busy", false);
		closeDeleteResourceVersion();
		if (authToken && modal.data("sessionGeneration") === adminSessionGeneration && modal.data("realm") === currentAppRealm && $("#resourcesModal").hasClass("show")) {
			showResourceVersions(appName).fail(function() {
				$("#resourceUploadStatus").removeClass("d-none").addClass("text-danger").text("Resource deleted, but the list could not be refreshed.");
			});
		}
	}).fail(function(jqXHR) {
		modal.data("busy", false);
		if (!authToken || modal.data("sessionGeneration") !== adminSessionGeneration) {
			closeDeleteResourceVersion();
			return;
		}
		var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not delete resource version";
		$("#deleteResourceVersionError").removeClass("d-none").text(message);
		$("#btnConfirmDeleteResourceVersion, #deleteResourceVersionModal [data-action='cancel-resource-delete']").prop("disabled", false);
		$("#btnConfirmDeleteResourceVersion").trigger("focus");
	});
}

/**
 * Function: signOut
 * @param (string) message - optional error message to display on the login card
 * @param (integer) refreshDelay - optional delay in milliseconds before refreshing the page
 * @returns () nothing
 * Function that clears the stored session and returns the UI to the login card
 */
function signOut(message, refreshDelay = null) {
	// Increment the session generation to invalidate any ongoing admin operations.
	adminSessionGeneration++;
	
	// Reset all admin-related UI and state
	resetProxyConfigs();
	resetNotifications();
	resetAnalytics();
	if (typeof backendPollTimer !== "undefined" && backendPollTimer !== null) {
		window.clearInterval(backendPollTimer);
		backendPollTimer = null;
	}
	if (typeof backendPollInProgress !== "undefined") backendPollInProgress = false;
	currentAppRealm = "";
	currentAppRealms = [];
	updateAppRealmControls();
	clearSession();

	// Close any open dialogs so the login card is usable again.
	$("#deleteResourceVersionModal").data("busy", false);
	closeDeleteResourceVersion();
	$(".modal.show").each(function() {
		bootstrap.Modal.getOrCreateInstance(this).hide();
	});

	// Update the account type tabs and reset the UI to the login state.
	updateAccountTypeTabs();
	$("body").removeClass("dashboard-active");
	$("#dashboard").addClass("d-none");
	$("#loggedInAs").addClass("d-none");
	$("#btnLogout").addClass("d-none");
	$("#loginPassword").val("");
	if (message) $("#loginError").removeClass("d-none").text(message);
	$("#loginCard").removeClass("d-none");

	// If refreshDelay specified, the refresh the page
	if (refreshDelay && typeof refreshDelay === "number") {
		setTimeout(function() {
			window.location.reload();
		}, refreshDelay);
	}
}
