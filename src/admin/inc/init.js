/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 *
 *          File: init.js  (for admin dashboard)
 *       Creator: Volker Schunicht
 *       Purpose: 
 *	    Required: 
 *       Changes: 
 *		   Notes: Houses globals & init functions of the admin dashboard.
 *
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

/**
 * GLOBALS
 * Variables/objects required in a global context.
 */
var apiBase = "../api/admin";
var authToken = null;
var currentUsername = null;
var currentUserType = null;
var currentAppRealm = "";
var currentAppRealms = [];
var appRealmRequests = 0;
var adminSessionGeneration = 0;
var currentProxyRealm = "";
var cachedProxyConfigs = [];
var proxyConfigSortKey = "matchKey";
var proxyConfigSortDirection = "asc";
var proxyContextVersion = 0;
var proxyListRequestVersion = 0;
var proxyConfigsLoading = false;
var proxyConfigsLoaded = false;
var backendPollTimer = null;
var backendPollInProgress = false;
var cachedEnvironmentKeys = [];
var registeredApplicationsByConfig = {};
var cachedApps = [];
var cachedEnvironmentUrls = [];
var cachedUsers = [];
var appSortKey = "appName";
var appSortDirection = "asc";
var appRealmLoadGeneration = 0;
var appRealmLoading = false;
var environmentUrlSortKey = "endpointKey";
var environmentUrlSortDirection = "asc";
var environmentKeySortKey = "apiKeyName";
var environmentKeySortDirection = "asc";
var userSortKey = "username";
var userSortDirection = "asc";
var pendingCustomAppRequest = null;
var customAppRequestStorageKey = "";
var cachedNotifications = [];
var notificationLoadGeneration = 0;
var notificationEditorGeneration = 0;

/**
 * Function: function notificationStatus(notification) {
 * @param (object) notification
 * @returns (string) Status of the notification ("Scheduled", "Expired", "Active")
 * Function that determines the status of a notification based on its start and end dates.
 */
function notificationStatus(notification) {
	var now = Date.now();
	if (new Date(notification.start).getTime() > now) return "Scheduled";
	if (new Date(notification.end).getTime() <= now) return "Expired";
	return "Active";
}

/**
 * Function: formatNotificationDate(value)
 * @param (string|number|Date) value - The date value to format.
 * @returns (string) Formatted date string or empty string if invalid.
 * Function that formats a notification date into a human-readable string.
 */
function formatNotificationDate(value) {
	var date = new Date(value);
	return isNaN(date.getTime()) ? "" : date.toLocaleString();
}

/**
 * Function: renderNotifications(value)
 * @param () none
 * @returns () nothing
 * Function that renders the notifications table based on the current filters.
 */
function renderNotifications() {
	var filter = String($("#notificationFilter").val() || "").trim().toLowerCase();
	var realm = String($("#notificationRealmFilter").val() || "");
	var status = String($("#notificationStatusFilter").val() || "");
	var rows = cachedNotifications.map(function(notification) {
		return { notification: notification, status: notificationStatus(notification) };
	});

	$("#notificationTotal").text(rows.length);
	$("#notificationActive").text(rows.filter(function(row) { return row.status === "Active"; }).length);
	$("#notificationScheduled").text(rows.filter(function(row) { return row.status === "Scheduled"; }).length);
	$("#notificationExpired").text(rows.filter(function(row) { return row.status === "Expired"; }).length);

	var filteredRows = rows.filter(function(row) {
		var notification = row.notification;
		var searchable = [notification.id, notification.title, notification.description, notification.realm].join(" ").toLowerCase();
		return searchable.indexOf(filter) !== -1
			&& (!realm || notification.realm === realm)
			&& (!status || row.status === status);
	});
	var tableBody = $("#notificationsTableBody").empty();
	filteredRows.forEach(function(row) {
		var notification = row.notification;
		var statusClass = row.status.toLowerCase();
		var tableRow = $("<tr></tr>");
		tableRow.append("<td><span class='notification-status notification-status-" + statusClass + "'>" + escapeHtml(row.status) + "</span></td>");
		tableRow.append("<td><strong>" + escapeHtml(notification.title) + "</strong><div class='small text-muted'>" + escapeHtml(notification.id) + "</div></td>");
		tableRow.append("<td><span class='notification-realm'>" + escapeHtml(notification.realm === "internal" ? "Internal" : "Public") + "</span></td>");
		tableRow.append("<td>" + escapeHtml(formatNotificationDate(notification.start)) + "</td>");
		tableRow.append("<td>" + escapeHtml(formatNotificationDate(notification.end)) + "</td>");
		var actionCell = $("<td class='text-end notification-row-actions'></td>");
		actionCell.append($("<button type='button' class='btn btn-outline-primary btn-sm' aria-label='Edit notification'>Edit</button>")
			.on("click", function() { openNotificationEditor(notification); }));
		tableRow.append(actionCell);
		tableBody.append(tableRow);
	});
	$("#notificationEmptyState").toggleClass("d-none", filteredRows.length !== 0);
}

/**
 * Function: toNotificationDateInput(value)
 * @param (string|number|Date) value - The date value to convert.
 * @returns (string) Formatted date string suitable for input[type="datetime-local"] or empty string if invalid.
 * Function that converts a notification date into a format suitable for date input fields.
 */
function toNotificationDateInput(value) {
	var date = new Date(value);
	if (isNaN(date.getTime())) return "";
	var localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
	return localDate.toISOString().slice(0, 16);
}

/**
 * Function: openNotificationEditor(notification)
 * @param (object|null) notification - The notification object to edit, or null to create a new one.
 * @returns () nothing
 * Function that opens the notification editor modal and populates it with the notification data.
 */
function openNotificationEditor(notification) {
	if (!authToken || currentUserType !== "Administrator" || !currentAppRealms.length) return;
	notificationEditorGeneration++;
	$("#notificationEditorForm").data("notificationId", notification ? notification.id : "");
	$("#notificationEditorForm").data("notificationRealm", notification ? notification.realm : "");
	$("#notificationEditorTitle").text(notification ? "Edit Notification" : "Add Notification");
	$("#notificationTitle").val(notification ? notification.title : "");
	$("#notificationRealm").val(notification ? notification.realm : currentAppRealms[0]);
	$("#notificationDescription").val(notification ? notification.description : "");
	$("#notificationStart").val(notification ? toNotificationDateInput(notification.start) : "");
	$("#notificationEnd").val(notification ? toNotificationDateInput(notification.end) : "");
	$("#notificationEditorMessage").addClass("d-none");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("notificationEditorModal")).show();
}

/**
 * Function: readCustomAppRequestFromUrl()
 * @param
 * @returns (object|null) The custom app request object if found and valid, otherwise null.
 * Function that reads the custom app request from the URL and browser storage.
 */
function readCustomAppRequestFromUrl() {
	var requestId = new URLSearchParams(window.location.search).get("customAppRequest");
	if (!requestId) return null;
	if (!/^[A-Za-z0-9_-]{1,100}$/.test(requestId)) {
		window.alert("The custom app request link is invalid.");
		return null;
	}

	customAppRequestStorageKey = "ombc-admin-custom-app-request-" + requestId;
	var rawRequest;
	try {
		rawRequest = localStorage.getItem(customAppRequestStorageKey);
	} catch(error) {
		window.alert("Unable to read the custom app request from browser storage: " + error.message);
		return null;
	}
	if (!rawRequest) {
		window.alert("The custom app request could not be found in this browser. Please return to the custom app and submit it again.");
		return null;
	}

	try {
		var request = JSON.parse(rawRequest);
		if (!request || request.type !== "ombc-custom-builder-config" || request.version !== 1 ||
			!request.overrides || typeof request.overrides !== "object" || Array.isArray(request.overrides)) {
			throw new Error("The request data is incomplete or invalid.");
		}
		if (!request.baseConfig || !/^[A-Za-z0-9_-]{1,100}$/.test(request.baseConfig)) {
			throw new Error("The base configuration name is invalid.");
		}
		return request;
	} catch(error) {
		window.alert("Unable to read the custom app request: " + error.message);
		return null;
	}
}

/**
 * Function: suggestedCustomAppName(request)
 * @param (object) request - The custom app request object.
 * @returns (string) Suggested custom app name based on the request.
 * Function that generates a suggested name for the custom application based on the request data.
 */
function suggestedCustomAppName(request) {
	var title = request && request.overrides ? request.overrides.desktopTitle : "";
	var name = String(title || "Custom Application")
		.replace(/[^A-Za-z0-9_-]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.substring(0, 100);
	return (name.match(/[A-Za-z]/g) || []).length >= 3 ? name : "Custom-Application";
}

/**
 * Function: openCreateApplicationModal()
 * @param () none
 * @returns() nothing
 * Function that opens the modal for creating an application.
 */
function openCreateApplicationModal() {
	$("#createApplicationError").addClass("d-none").text("");
	var applicationRealmSelect = $("#newApplicationRealm").empty();
	currentAppRealms.forEach(function(realm) {
		applicationRealmSelect.append(new Option(realm, realm));
	});
	applicationRealmSelect.val(currentAppRealms.indexOf(currentAppRealm) !== -1 ? currentAppRealm : (currentAppRealms[0] || ""));
	if (pendingCustomAppRequest) {
		$("#createApplicationModal .modal-title").text("Create Custom Application");
		$("#newApplicationAcronym").val(suggestedCustomAppName(pendingCustomAppRequest));
		$("#newApplicationName").val(String(pendingCustomAppRequest.overrides.desktopTitle || "Custom Application").substring(0, 255).replace(/[\uD800-\uDBFF]$/, ""));
		$("#customApplicationRequestNotice")
			.removeClass("d-none")
			.text("A custom configuration will be applied to this new application. Choose an application name, acronym, and realm.");
	} else {
		$("#createApplicationModal .modal-title").text("Create New Application");
		$("#newApplicationAcronym, #newApplicationName").val("");
		$("#customApplicationRequestNotice").addClass("d-none").text("");
	}
	bootstrap.Modal.getOrCreateInstance(document.getElementById("createApplicationModal")).show();
}

/**
 * Function: buildCustomAppConfig(request, appName)
 * @param (object) request - The custom application request.
 * @param (string) appName - The name to assign to the application configuration.
 * @returns (object) Promise that resolves to the custom application configuration source.
 * Function that builds a custom application configuration from its base configuration and request.
 */
function buildCustomAppConfig(request, appName) {
	return $.ajax({
		url: "../configuration/" + encodeURIComponent(request.baseConfig) + "/app-config.js",
		method: "GET",
		dataType: "text",
		cache: false
	}).then(function(baseConfigSource) {
		var configSource = String(baseConfigSource || "");
		if (!configSource) throw new Error("The base application configuration is empty.");
		return configSource +
			"\n;\nif (typeof applyWizardOverrides !== 'function') { throw new Error('Custom configuration runtime is unavailable.'); }\n" +
			"applyWizardOverrides(" + JSON.stringify(request.overrides) + ", " + JSON.stringify(request.baseConfig) + ", null);\n" +
			"app.config.name = " + JSON.stringify(appName) + ";\napp.customWizardMeta = null;\n";
	});
}

/**
 * Function: clearCustomAppRequest()
 * @param () none
 * @returns() nothing
 * Function that removes the saved custom application request and clears its browser URL state.
 */
function clearCustomAppRequest() {
	if (customAppRequestStorageKey) {
		try {
			localStorage.removeItem(customAppRequestStorageKey);
		} catch(error) {
			window.alert("The application was created, but the saved request could not be removed from browser storage: " + error.message);
		}
	}
	pendingCustomAppRequest = null;
	if (window.history && window.history.replaceState) {
		window.history.replaceState(null, "", window.location.pathname);
	}
}

/**
 * Function: updateAccountTypeTabs
 * @param () none
 * @returns () nothing
 * Function that shows privileged tabs only for Administrator accounts (Analytics is shown to every signed-in user)
 */
function updateAccountTypeTabs() {
	var isAdministrator = currentUserType === "Administrator";
	$("#tab-environment-urls-btn, #tab-environment-keys-btn, #tab-user-management-btn").closest(".nav-item").toggleClass("d-none", !isAdministrator);
	$("#tab-environment-urls, #tab-environment-keys, #tab-user-management").toggleClass("d-none", !isAdministrator);
	$("#tab-proxy-configs-btn").closest(".nav-item").toggleClass("d-none", !isAdministrator);
	$("#tab-proxy-configs").toggleClass("d-none", !isAdministrator);
	$("#tab-notifications-btn").closest(".nav-item").toggleClass("d-none", !isAdministrator);
	$("#tab-notifications").toggleClass("d-none", !isAdministrator);
	$("#tab-analytics-btn").closest(".nav-item").removeClass("d-none");
	$("#tab-analytics").removeClass("d-none");
	if (!isAdministrator) {
		if ($("#tab-proxy-configs-btn, #tab-notifications-btn").hasClass("active")) {
			bootstrap.Tab.getOrCreateInstance(document.getElementById("tab-app-configurations-btn")).show();
		}
		resetProxyConfigs();
		resetNotifications();
	} else if (!currentProxyRealm && currentAppRealms.length) {
		initializeProxyRealms();
	}
}

/**
 * Function: startBackendPolling
 * @param () none
 * @returns () nothing
 * Function that starts polling the backend every 30 seconds to refresh the session token
 */
function startBackendPolling() {
	if (backendPollTimer !== null) window.clearInterval(backendPollTimer);
	backendPollInProgress = false;
	backendPollTimer = window.setInterval(function() {
		if (!authToken || backendPollInProgress) return;
		var polledToken = authToken;
		backendPollInProgress = true;
		apiRequest("GET", "/whoami").done(function(response) {
			if (authToken !== polledToken) return;
			if (!response || !response.token || response.username !== currentUsername) {
				signOut("Backend session check failed. Please sign in again.");
				return;
			}
			saveSession(response.token, response.username);
			if (currentUserType !== response.userType) {
				currentUserType = response.userType;
				updateAccountTypeTabs();
			}
		}).fail(function() {
			if (authToken === polledToken) signOut("Session terminated.  Refreshing in 2 seconds.", 2000);
		}).always(function() {
			backendPollInProgress = false;
		});
	}, 30000);
}

/**
 * Function: showCannotDisableOwnAccount
 * @param () none
 * @returns () nothing
 * Function that displays an error modal when the user attempts to disable their own account.
 */
function showCannotDisableOwnAccount() {
	$("#userActionErrorMessage").text("You cannot disable your own account.");
	bootstrap.Modal.getOrCreateInstance(document.getElementById("userActionErrorModal")).show();
}

/**
 * Function: copyEnvironmentKeyToClipboard(value, statusSelector, button)
 * @param (string) value - The environment API key to copy.
 * @param (string) statusSelector - Selector for the copy error element.
 * @param (HTMLElement) button - The clipboard button that was clicked.
 * @returns() nothing
 * Function that copies an environment API key and flashes its icon on success or displays an error on failure.
 */
function copyEnvironmentKeyToClipboard(value, statusSelector, button) {
	var status = $(statusSelector);
	status.addClass("d-none").removeClass("text-success text-danger text-muted").text("");
	copyTextToClipboard(String(value || "")).then(function() {
		$(button).find(".oi-clipboard").stop(true, true)
			.fadeTo(100, 0.2).fadeTo(150, 1)
			.fadeTo(100, 0.2).fadeTo(150, 1);
	}).catch(function() {
		status.removeClass("d-none").addClass("text-danger")
			.text("Could not copy the API key. Check browser clipboard permissions and try again.");
	});
}

/**
 * Function: enterAdminDashboard
 * @param (object) response - authenticated username, user type, and token
 * @returns () nothing
 * Function that starts a dashboard session and loads data for the account type
 */
function enterAdminDashboard(response) {
	adminSessionGeneration++;
	resetProxyConfigs();
	saveSession(response.token, response.username);
	currentUserType = response.userType;
	$("body").addClass("dashboard-active");
	$("#loginError").addClass("d-none");
	$("#loginCard").addClass("d-none");
	$("#dashboard").removeClass("d-none");
	$("#loggedInAs").removeClass("d-none").text("Signed in as " + response.username);
	$("#btnLogout").removeClass("d-none");
	updateAccountTypeTabs();
	bootstrap.Tab.getOrCreateInstance(document.getElementById("tab-app-configurations-btn")).show();
	var dashboardRequest = loadAdminDashboard();
	if (pendingCustomAppRequest && dashboardRequest) {
		dashboardRequest.done(function() {
			if (!currentAppRealm) {
				$("#appRealmMessage").removeClass("d-none alert-danger").addClass("alert-info")
					.text("Choose or request access to an application realm before creating the custom app.");
				return;
			}
			openCreateApplicationModal();
		});
	}
	startBackendPolling();
}

/**
 * Function: (document ready)
 * @param () none
 * @returns () nothing
 * Function that wires up the login form and all dashboard button/table click handlers
 */
$(function() {
	pendingCustomAppRequest = readCustomAppRequestFromUrl();

	// Attempt to restore the previous session if available.
	if (restoreSession()) {
		var restoredSessionGeneration = adminSessionGeneration;
		apiRequest("GET", "/whoami").done(function(response) {
			if (!authToken || restoredSessionGeneration !== adminSessionGeneration) return;
			enterAdminDashboard(response);
		});
	}

	// Filter input for applications.
	$("#appConfigurationFilter").on("input", function() {
		renderFilteredApps();
	});
	$("#appRealmSelect").on("change", function() {
		currentAppRealm = String($(this).val() || "");
		loadRealmApplications();
	});
	$("#proxyRealmSelect").on("change", function() {
		var realm = String($(this).val() || "");
		resetProxyConfigs();
		initializeProxyRealms(realm);
	});
	$("#proxyConfigFilter").on("input", renderFilteredProxyConfigs);
	$("#proxyConfigsTable").on("click", "button[data-sort-key]", function() {
		var sortKey = $(this).data("sortKey");
		if (proxyConfigSortKey === sortKey) {
			proxyConfigSortDirection = proxyConfigSortDirection === "asc" ? "desc" : "asc";
		} else {
			proxyConfigSortKey = sortKey;
			proxyConfigSortDirection = "asc";
		}
		renderFilteredProxyConfigs();
	});
	$("#proxyHeaders").on("input", function() { this.setCustomValidity(""); });
	$("#proxyType").on("change", changeProxyType);
	$("#btnAddProxyConfig").on("click", function() { openProxyConfigEditor(null); });
	$("#proxyConfigForm").on("submit", function(event) {
		event.preventDefault();
		saveProxyConfig();
	});
	$("#proxyConfigsTableBody").on("click", "button[data-action]", function() {
		var identifier = $(this).attr("data-id");
		var record = cachedProxyConfigs.find(function(candidate) { return String(candidate.proxyConfigId) === identifier; });
		if (!record) return;
		if ($(this).attr("data-action") === "edit-proxy") openProxyConfigEditor(record);
		if ($(this).attr("data-action") === "delete-proxy") openProxyConfigDelete(record);
	});
	$("#notificationFilter, #notificationRealmFilter, #notificationStatusFilter").on("input change", renderNotifications);
	$("#btnAddNotification").on("click", function() { openNotificationEditor(null); });
	$("#btnReloadNotifications").on("click", loadNotifications);
	$("#notificationEditorModal").on("hide.bs.modal", function(event) {
		if ($("#notificationEditorForm").data("saving")) event.preventDefault();
	});
	$("#notificationEditorForm").on("submit", function(event) {
		event.preventDefault();
		saveNotification();
	});
	$("#confirmDeleteProxyConfigName").on("input", updateProxyDeleteButton);
	$("#btnConfirmDeleteProxyConfig").on("click", confirmDeleteProxyConfig);
	$("#proxyConfigModal, #deleteProxyConfigModal").on("hidden.bs.modal", function() {
		clearProxyModal(this.id);
	});
	$("#proxyConfigModal, #deleteProxyConfigModal").on("shown.bs.modal", function() {
		if (!proxyContextIsCurrent($(this).data("proxyContext"))) {
			bootstrap.Modal.getOrCreateInstance(this).hide();
			return;
		}
		if (this.id === "deleteProxyConfigModal") $("#confirmDeleteProxyConfigName").trigger("focus");
	});

	// Sort buttons for applications table.
	$("#appsTable").on("click", "button[data-sort-key]", function() {
		var sortKey = $(this).data("sortKey");
		if (appSortKey === sortKey) {
			appSortDirection = appSortDirection === "asc" ? "desc" : "asc";
		} else {
			appSortKey = sortKey;
			appSortDirection = "asc";
		}
		renderFilteredApps();
	});

	// Sort buttons for environment URLs table.
	$("#environmentUrlsTable").on("click", "button[data-sort-key]", function() {
		var sortKey = $(this).data("sortKey");
		if (environmentUrlSortKey === sortKey) {
			environmentUrlSortDirection = environmentUrlSortDirection === "asc" ? "desc" : "asc";
		} else {
			environmentUrlSortKey = sortKey;
			environmentUrlSortDirection = "asc";
		}
		renderFilteredEnvironmentUrls();
	});

	// Sort buttons for environment keys.
	$("#environmentKeysTable").on("click", "button[data-sort-key]", function() {
		var sortKey = $(this).data("sortKey");
		if (environmentKeySortKey === sortKey) {
			environmentKeySortDirection = environmentKeySortDirection === "asc" ? "desc" : "asc";
		} else {
			environmentKeySortKey = sortKey;
			environmentKeySortDirection = "asc";
		}
		renderFilteredEnvironmentKeys();
	});

	// Sort buttons for users table.
	$("#usersTable").on("click", "button[data-sort-key]", function() {
		var sortKey = $(this).data("sortKey");
		if (userSortKey === sortKey) {
			userSortDirection = userSortDirection === "asc" ? "desc" : "asc";
		} else {
			userSortKey = sortKey;
			userSortDirection = "asc";
		}
		renderFilteredUsers();
	});

	// Filter input for users and environment URLs.
	$("#userManagementFilter").on("input", function() {
		renderFilteredUsers();
	});
	renderNotifications();
	$("#environmentUrlFilter").on("input", function() {
		renderFilteredEnvironmentUrls();
	});
	$("#environmentKeyFilter").on("input", function() {
		renderFilteredEnvironmentKeys();
	});

	// Event handlers for adding, saving, editing, and deleting environment URLs.
	$("#btnAddEnvironmentUrl").on("click", function() {
		openEnvironmentUrlEditor(null);
	});
	$("#btnSaveEnvironmentUrl").on("click", function() {
		saveEnvironmentUrl();
	});
	$("#environmentUrlsTableBody").on("click", "button[data-action]", function() {
		var action = $(this).data("action");
		var endpointKey = $(this).data("key");
		var urls = $("#environmentUrlsTableBody").data("urls") || [];
		var record = urls.find(function(candidate) { return candidate.endpointKey === endpointKey; });
		if (action === "edit-url" && record) openEnvironmentUrlEditor(record);
		if (action === "delete-url") deleteEnvironmentUrl(endpointKey);
	});
	$("#confirmDeleteEnvironmentUrlName").on("input", function() {
		var endpointKey = $("#deleteEnvironmentUrlModal").data("endpointKey");
		$("#btnConfirmDeleteEnvironmentUrl").prop("disabled", $(this).val() !== endpointKey);
	});
	$("#btnConfirmDeleteEnvironmentUrl").on("click", function() {
		confirmDeleteEnvironmentUrl();
	});
	$("#deleteEnvironmentUrlModal").on("shown.bs.modal", function() {
		$("#confirmDeleteEnvironmentUrlName").trigger("focus");
	});

	// Event handlers for adding, saving, editing, and deleting environment keys.
	$("#btnAddEnvironmentKey").on("click", function() {
		openEnvironmentKeyEditor(null);
	});
	$("#btnSaveEnvironmentKey").on("click", function() {
		saveEnvironmentKey();
	});
	$("#btnToggleEnvironmentKeyValue").on("click", function() {
		var input = $("#environmentKeyValue");
		var showKey = input.attr("type") === "password";
		input.attr("type", showKey ? "text" : "password");
		$(this).attr("aria-label", (showKey ? "Hide" : "Show") + " API key")
			.attr("title", (showKey ? "Hide" : "Show") + " API key")
			.attr("aria-pressed", showKey ? "true" : "false");
	});
	$("#environmentKeyValue").on("input", function() {
		$("#btnCopyEnvironmentKeyValue").prop("disabled", !String($(this).val() || ""));
	});
	$("#btnCopyEnvironmentKeyValue").on("click", function() {
		copyEnvironmentKeyToClipboard(String($("#environmentKeyValue").val() || ""), "#environmentKeyModalCopyStatus", this);
	});
	$("#environmentKeyModal").on("hidden.bs.modal", function() {
		$("#environmentKeyValue").attr("type", "password").val("");
		$("#btnToggleEnvironmentKeyValue").attr("aria-label", "Show API key").attr("title", "Show API key").attr("aria-pressed", "false");
		$("#btnCopyEnvironmentKeyValue").prop("disabled", true);
		$("#environmentKeyModalCopyStatus").addClass("d-none").removeClass("text-success text-danger text-muted").text("");
	});
	$("#environmentKeysTableBody").on("click", "button[data-action]", function() {
		var action = $(this).data("action");
		var keyName = $(this).data("key");
		var keys = $("#environmentKeysTableBody").data("keys") || [];
		var record = keys.find(function(candidate) { return candidate.apiKeyName === keyName; });
		if (!record) return;
		if (action === "edit-key") openEnvironmentKeyEditor(record);
		if (action === "delete-key") deleteEnvironmentKey(keyName);
		if (action === "toggle-key-visibility") {
			var showKey = $(this).attr("aria-pressed") !== "true";
			$(this).attr("aria-pressed", showKey ? "true" : "false")
				.attr("aria-label", (showKey ? "Hide" : "Show") + " API key for " + keyName)
				.attr("title", (showKey ? "Hide" : "Show") + " API key");
			$(this).closest("tr").find("[data-role='key-value']").text(showKey ? record.apiKeyValue : "*************************");
		}
		if (action === "copy-key") copyEnvironmentKeyToClipboard(record.apiKeyValue, "#environmentKeysCopyStatus", this);
	});
	$("#confirmDeleteEnvironmentKeyName").on("input", function() {
		var keyName = $("#deleteEnvironmentKeyModal").data("keyName");
		$("#btnConfirmDeleteEnvironmentKey").prop("disabled", $(this).val() !== keyName);
	});
	$("#btnConfirmDeleteEnvironmentKey").on("click", function() {
		confirmDeleteEnvironmentKey();
	});
	$("#deleteEnvironmentKeyModal").on("shown.bs.modal", function() {
		$("#confirmDeleteEnvironmentKeyName").trigger("focus");
	});

	// Event handler for login form submission.
	$("#loginForm").on("submit", function(event) {
		event.preventDefault();
		var username = $("#loginUsername").val().trim();
		var password = $("#loginPassword").val();
		if (username === "" || password === "") {
			$("#loginError").removeClass("d-none").text("Username and password are required");
			return;
		}

		var basicAuthHeader = "Basic " + btoa(username + ":" + password);
		var loginSessionGeneration = adminSessionGeneration;
		$.ajax({ url: apiBase + "/whoami", headers: { Authorization: basicAuthHeader } }).done(function(response) {
			if (loginSessionGeneration !== adminSessionGeneration) return;
			enterAdminDashboard(response);
		}).fail(function(jqXHR) {
			if (loginSessionGeneration !== adminSessionGeneration) return;
			var message;
			if (jqXHR.status === 401 || jqXHR.status === 403) message = "Invalid username or password";
			else if (jqXHR.status === 0) message = "Cannot reach the backend. Refresh the page and try again.";
			else message = "Backend error (HTTP " + jqXHR.status + "). Please try again.";
			$("#loginError").removeClass("d-none").text(message);
		});
	});

	// Event handler for logout button.
	$("#btnLogout").on("click", function() { signOut(null); });

	// Event handler for creating a new application.
	$("#btnCreateApplication").on("click", function() {
		openCreateApplicationModal();
	});

	$("#newApplicationAcronym, #newApplicationName").on("input", function() {
		this.setCustomValidity("");
		$("#createApplicationError").addClass("d-none").text("");
	});
	$("#newApplicationRealm").on("change", function() {
		$("#createApplicationError").addClass("d-none").text("");
	});

	// Event handler for submitting a new application.
	$("#btnSubmitApplication").on("click", function() {
		$("#createApplicationError").addClass("d-none").text("");
		var acronymInput = document.getElementById("newApplicationAcronym");
		var nameInput = document.getElementById("newApplicationName");
		var realmSelect = document.getElementById("newApplicationRealm");
		nameInput.setCustomValidity(nameInput.value.trim() ? "" : "Application Name is required.");
		if (!nameInput.reportValidity() || !acronymInput.reportValidity() || !realmSelect.reportValidity()) return;
		var appRealm = String(realmSelect.value || "");
		if (currentAppRealms.indexOf(appRealm) === -1) {
			$("#createApplicationError").removeClass("d-none").text("Select an application realm assigned to your account.");
			return;
		}
		var appName = acronymInput.value.trim();
		var displayName = nameInput.value.trim();
		var submitApplication = function(appConfig) {
			var payload = { appName: appName, displayName: displayName };
			if (appConfig) payload.appConfig = appConfig;
			$("#btnSubmitApplication").prop("disabled", true);
			apiRequest("POST", "/configuration/apps", payload, appRealm).done(function() {
				bootstrap.Modal.getOrCreateInstance(document.getElementById("createApplicationModal")).hide();
				if (pendingCustomAppRequest) clearCustomAppRequest();
				currentAppRealm = appRealm;
				$("#appRealmSelect").val(appRealm);
				loadRealmApplications();
			}).fail(function(jqXHR) {
				var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not create application";
				$("#createApplicationError").removeClass("d-none").text(message);
			}).always(function() {
				$("#btnSubmitApplication").prop("disabled", false);
			});
		};

		if (pendingCustomAppRequest) {
			$("#btnSubmitApplication").prop("disabled", true);
			buildCustomAppConfig(pendingCustomAppRequest, appName).done(function(appConfig) {
				submitApplication(appConfig);
			}).fail(function(jqXHR, textStatus, errorThrown) {
				var message = (jqXHR && jqXHR.responseText && jqXHR.responseText.length < 300)
					? jqXHR.responseText
					: (errorThrown && errorThrown.message) || "Could not prepare the custom application configuration";
				$("#createApplicationError").removeClass("d-none").text(message);
				$("#btnSubmitApplication").prop("disabled", false);
			});
		} else {
			submitApplication(null);
		}
	});

	// Event handler for creating a new user.
	$("#btnCreateUser").on("click", function() {
		$("#userModalTitle").text("Create User");
		$("#userModalUsername").val("").prop("disabled", false).prop("required", true);
		$("#userModalType").val("Regular");
		$("#userModalEmail").val("");
		$("input[name='userModalAppRealms']").prop("checked", false);
		$("#userModalPassword, #userModalConfirmPassword").val("").prop("required", true);
		$("#userModalEnabled").prop("checked", true).prop("disabled", false);
		$("#userModalError").addClass("d-none").text("");
		$("#btnSaveUser").data("mode", "create").removeData("originalUsername");
		bootstrap.Modal.getOrCreateInstance(document.getElementById("userModal")).show();
	});

	// Event handler for actions on the applications table.
	$("#appsTableBody").on("click", "button[data-action]", function() {
		var action = $(this).data("action");
		var appName = $(this).data("app");
		if (action === "versions") {
			$("#resourceUploadStatus, #resourceDownloadStatus").addClass("d-none").removeClass("text-danger").text("");
			setResourcesBusy("", false);
			showResourceVersions(appName);
		}
		if (action === "app-registration") openRegisteredApplicationEditor(appName);
		if (action === "delete-app") deleteApplication(appName);
	});

	// Event handler for confirming deletion of an application.
	$("#confirmDeleteApplicationName").on("input", function() {
		var appName = $("#deleteApplicationModal").data("appName");
		$("#btnConfirmDeleteApplication").prop("disabled", $(this).val() !== appName);
	});
	$("#btnConfirmDeleteApplication").on("click", function() {
		showFinalDeleteApplicationConfirmation();
	});
	$("#btnDeleteApplicationPermanently").on("click", function() {
		confirmDeleteApplication();
	});
	$("#deleteApplicationModal").on("shown.bs.modal", function() {
		$("#confirmDeleteApplicationName").trigger("focus");
	});
	$("#deleteApplicationFinalModal").on("shown.bs.modal", function() {
		$("#deleteApplicationFinalModal .modal-footer [data-bs-dismiss='modal']").trigger("focus");
	});

	// Event handler for confirming deletion of a user.
	$("#confirmDeleteUserName").on("input", function() {
		var username = $("#deleteUserModal").data("username");
		$("#btnConfirmDeleteUser").prop("disabled", $(this).val() !== username);
	});
	$("#btnConfirmDeleteUser").on("click", function() {
		confirmDeleteUser();
	});
	$("#deleteUserModal").on("shown.bs.modal", function() {
		$("#confirmDeleteUserName").trigger("focus");
	});

	// Event handler for actions on the resources table.
	$("#resourcesTableBody").on("click", "button[data-action='open-resource-directory']", function() {
		$("#resourcesModal").data("directory", String($(this).data("path") || ""));
		renderResourceVersions();
	});
	$("#resourcesTableBody").on("click", "button[data-action='download-resource-directory']", function() {
		downloadApplicationResources($("#resourcesModal").data("app"), $(this).attr("data-path"));
	});
	$("#resourceBreadcrumbs").on("click", "button[data-path]", function() {
		$("#resourcesModal").data("directory", String($(this).data("path") || ""));
		renderResourceVersions();
	});
	$("#resourcesTableBody").on("click", "button[data-action='activate-version']", function() {
		var appName = $("#resourcesModal").data("app");
		var path = $(this).data("path");
		var version = $(this).data("version");
		activateVersion(appName, path, version);
	});
	$("#resourcesTableBody").on("click", "button[data-action='edit-resource']", function() {
		openResourceEditor($("#resourcesModal").data("app"), $(this).data("path"));
	});
	$("#resourcesTableBody").on("click", "button[data-action='download-resource']", function() {
		downloadResourceVersion(
			$("#resourcesModal").data("app"),
			$(this).data("path"),
			$(this).data("version")
		);
	});
	$("#resourcesTableBody").on("click", "button[data-action='delete-resource-version']", function() {
		deleteResourceVersion(
			$("#resourcesModal").data("app"),
			$(this).data("path"),
			$(this).data("version"),
			$(this).attr("data-active") === "true"
		);
	});
	$("#btnConfirmDeleteResourceVersion").on("click", confirmDeleteResourceVersion);
	$("#hideInactiveResourceVersions").on("change", renderResourceVersions);
	$("#deleteResourceVersionModal [data-action='cancel-resource-delete']").on("click", closeDeleteResourceVersion);
	$("#deleteResourceVersionModal").on("keydown", function(event) {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			closeDeleteResourceVersion();
		} else if (event.key === "Tab") {
			var buttons = $(this).find("button:not(:disabled)");
			if (!buttons.length) {
				event.preventDefault();
			} else if (event.shiftKey && document.activeElement === buttons[0]) {
				event.preventDefault();
				buttons[buttons.length - 1].focus();
			} else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
				event.preventDefault();
				buttons[0].focus();
			}
		}
	});
	$("#resourcesModal").on("hide.bs.modal", function(event) {
		if (!$("#deleteResourceVersionModal").hasClass("d-none")) event.preventDefault();
	});
	$("#btnUploadResources").on("click", function() {
		$("#resourceUploadInput").trigger("click");
	});
	$("#btnDownloadResources").on("click", function() {
		downloadApplicationResources($("#resourcesModal").data("app"));
	});
	$("#resourceUploadInput").on("change", function() {
		var files = Array.prototype.map.call(this.files, function(file) {
			return { file: file, path: file.webkitRelativePath || file.name };
		});
		uploadResourceFiles(files);
	});
	var resourceDragDepth = 0;
	function resetResourceDrag() {
		resourceDragDepth = 0;
		$("#resourceUploadDropzone").removeClass("is-dragging");
	}
	$("#resourcesModal").on("hidden.bs.modal", resetResourceDrag);
	$(document).on("dragend", resetResourceDrag);
	$("#resourceUploadDropzone").on("dragenter", function(event) {
		var transfer = event.originalEvent.dataTransfer;
		if (!transfer || Array.prototype.indexOf.call(transfer.types, "Files") === -1) return;
		event.preventDefault();
		resourceDragDepth++;
		$(this).addClass("is-dragging");
	}).on("dragover", function(event) {
		var transfer = event.originalEvent.dataTransfer;
		if (!transfer || Array.prototype.indexOf.call(transfer.types, "Files") === -1) return;
		event.preventDefault();
		$(this).addClass("is-dragging");
	}).on("dragleave", function() {
		resourceDragDepth = Math.max(0, resourceDragDepth - 1);
		if (resourceDragDepth === 0) resetResourceDrag();
	}).on("drop", function(event) {
		var transfer = event.originalEvent.dataTransfer;
		if (!transfer || Array.prototype.indexOf.call(transfer.types, "Files") === -1) return;
		event.preventDefault();
		resetResourceDrag();
		if ($("#btnUploadResources").prop("disabled")) return;
		var directory = String($("#resourcesModal").data("directory") || "");
		var entries = [];
		if (transfer.items) {
			Array.prototype.forEach.call(transfer.items, function(item) {
				var entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
				if (entry) {
					entries.push(collectFilesFromEntry(entry, ""));
				} else if (item.kind === "file") {
					var file = item.getAsFile();
					if (file) entries.push(Promise.resolve([{ file: file, path: file.name }]));
				}
			});
		} else {
			Array.prototype.forEach.call(transfer.files, function(file) {
				entries.push(Promise.resolve([{ file: file, path: file.name }]));
			});
		}
		Promise.all(entries).then(function(groups) {
			var files = groups.reduce(function(allFiles, group) { return allFiles.concat(group); }, []);
			if (directory) {
				files = files.map(function(item) {
					return { file: item.file, path: directory + "/" + item.path };
				});
			}
			uploadResourceFiles(files);
		}).catch(function() {
			setResourcesBusy("", false);
			$("#resourceUploadStatus").removeClass("d-none").addClass("text-danger");
			$("#resourceUploadStatus").text("Could not read the dropped files or folder");
		});
	});
	$("#btnSaveResource").on("click", function() {
		saveResourceEditor();
	});
	$("#resourceEditorModal").on("shown.bs.modal", function() {
		if (resourceEditor) {
			resourceEditor.resize();
			resourceEditor.focus();
		}
	}).on("hidden.bs.modal", function() {
		if (resourceEditor) {
			resourceEditor.setValue("", -1);
			resourceEditor.session.getUndoManager().reset();
		}
	});

	// Event handler for actions on the users table.
	$("#usersTableBody").on("click", "button[data-action]", function() {
		var action = $(this).data("action");
		var username = $(this).data("user");
		var users = $("#usersTableBody").data("users") || [];
		var user = users.find(function(candidate) { return candidate.username === username; });
		if (!user) return;

		if (action === "delete-user") {
			deleteUser(username);
			return;
		}

		if (action === "toggle-user") {
			if (user.enabled && user.username === currentUsername) {
				showCannotDisableOwnAccount();
				return;
			}
			apiRequest("PUT", "/users/" + encodeURIComponent(username), {
				enabled: !user.enabled,
				userType: user.userType,
				userEmail: user.userEmail
			}).done(function() { loadUsers(); });
		}

		if (action === "edit-user") {
			$("#userModalTitle").text("Edit User");
			$("#userModalUsername").val(user.username).prop("disabled", true).prop("required", false);
			$("#userModalPassword, #userModalConfirmPassword").val("").prop("required", false);
			$("#userModalType").val(user.userType);
			$("#userModalEmail").val(user.userEmail);
			var allowedAppRealms = String(user.allowedAppRealms || "").split(/[,;|]+/).map(function(realm) { return realm.trim(); });
			$("input[name='userModalAppRealms']").each(function() {
				$(this).prop("checked", allowedAppRealms.indexOf(this.value) !== -1);
			});
			$("#userModalError").addClass("d-none").text("");
			$("#userModalEnabled").prop("checked", user.enabled).prop("disabled", user.username === currentUsername);
			$("#btnSaveUser").data("mode", "edit").data("originalUsername", user.username);
			bootstrap.Modal.getOrCreateInstance(document.getElementById("userModal")).show();
		}
	});

	// Event handler for saving a registered application.
	$("#btnSaveRegisteredApplication").on("click", function() {
		saveRegisteredApplication();
	});

	// Event handler for saving a user.
	$("#btnSaveUser").on("click", function() {
		var mode = $(this).data("mode") || "edit";
		var username = mode === "create" ? $("#userModalUsername").val().trim() : $(this).data("originalUsername");
		if (mode !== "create" && !username) return;
		var enabled = $("#userModalEnabled").is(":checked");
		var userType = $("#userModalType").val();
		var userEmail = $("#userModalEmail").val().trim();
		var password = $("#userModalPassword").val();
		var confirmPassword = $("#userModalConfirmPassword").val();
		var userModal = bootstrap.Modal.getOrCreateInstance(document.getElementById("userModal"));
		if (!document.getElementById("userModalUsername").reportValidity() ||
			!document.getElementById("userModalType").reportValidity() ||
			!document.getElementById("userModalEmail").reportValidity() ||
			!document.getElementById("userModalPassword").reportValidity() ||
			!document.getElementById("userModalConfirmPassword").reportValidity()) return;

		if (mode === "create" && password === "") {
			$("#userModalError").removeClass("d-none").text("A password is required for a new user.");
			return;
		}

		if ((password !== "") !== (confirmPassword !== "")) {
			$("#userModalError").removeClass("d-none").text("Enter and confirm the new password, or leave both fields blank.");
			return;
		}
		if (password !== confirmPassword) {
			$("#userModalError").removeClass("d-none").text("The new passwords do not match.");
			return;
		}
		if (!enabled && username === currentUsername) {
			showCannotDisableOwnAccount();
			return;
		}
		$("#userModalError").addClass("d-none").text("");
		var payload = {
			enabled: enabled,
			userType: userType,
			userEmail: userEmail,
			allowedAppRealms: $("input[name='userModalAppRealms']:checked").map(function() { return this.value; }).get().join(","),
			password: password,
			confirmPassword: confirmPassword
		};
		if (mode === "create") payload.username = username;
		apiRequest(mode === "create" ? "POST" : "PUT", mode === "create" ? "/users" : "/users/" + encodeURIComponent(username), payload).done(function() {
			userModal.hide();
			if (mode === "edit" && username === currentUsername) {
				apiRequest("GET", "/whoami").done(enterAdminDashboard);
			} else {
				loadUsers();
			}
		}).fail(function(jqXHR) {
			var message = (jqXHR.responseText && jqXHR.responseText.length < 300) ? jqXHR.responseText : "Could not update user";
			$("#userModalError").removeClass("d-none").text(message);
		});
	});
});
