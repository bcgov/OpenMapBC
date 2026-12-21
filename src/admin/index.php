<?php

// Function
include_once("../application/inc/functions.php");

// Configuration include (pulled from the apache config file)
$configFile = getenv("OMBC_CONFIG_FILE");
if ($configFile !== false && file_exists($configFile)) {
	include($configFile);
} else {
	exit("Configuration file not found!");
}

// Content Security Policy nonce for inline scripts
$cspNonce = base64_encode(random_bytes(18));

// Security headers including Content Security Policy (CSP) with nonce for inline scripts
header("Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-" . $cspNonce . "'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://server.arcgisonline.com; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
header("X-Content-Type-Options: nosniff");
header("X-Frame-Options: DENY");
header("Referrer-Policy: no-referrer");
header("Cache-Control: no-store, private");

// Get revision from file
$revision = trim(file_get_contents(__DIR__ . "/../application/revision.txt"));

// Formulate title
$title = "OMBC Dashboard (" . htmlspecialchars(APP_ENVIRONMENT, ENT_QUOTES, 'UTF-8') . ")";

// Environment badges for different application environments
$environmentBadges = [
	"DEV" => ["label" => "Development", "color" => "rgb(13, 104, 1)"],
	"TST" => ["label" => "Test", "color" => "rgb(246, 83, 25)"],
	"STG" => ["label" => "Staging", "color" => "rgb(89, 3, 138)"],
];
$environmentBadge = $environmentBadges[APP_ENVIRONMENT] ?? null;

// Minify the php output
ob_start("sanitize_output");

?>
<!DOCTYPE html>
<html lang="en">
	<head>
        <!-- Meta -->
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, shrink-to-fit=no, user-scalable=no">
		
        <!-- Title -->
        <title><?php echo $title; ?></title>

        <!-- Favicon -->
		<link rel="icon" type="image/png" sizes="32x32" href="../application/img/browser-icon.png?v=<?php echo $revision; ?>&amp;icon=3">
		<link rel="icon" type="image/png" sizes="192x192" href="../application/img/favicon.png?v=<?php echo $revision; ?>&amp;icon=3">
		<link rel="apple-touch-icon" sizes="180x180" href="../application/img/apple-touch-icon.png?v=<?php echo $revision; ?>&amp;icon=2">

        <!-- 3rd Party CSS -->
		<link rel="stylesheet" href="../application/lib/bootstrap-5.3.3/css/bootstrap.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="../application/lib/open-iconic-1.1.1/font/css/open-iconic-bootstrap.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="../application/lib/openlayers-10.11.0/ol.css?v=<?php echo $revision; ?>">
        
        <!-- Custom CSS -->
		<link rel="stylesheet" href="css/styles.css?v=<?php echo $revision; ?>">

        <!-- Global -->
		<script type="text/javascript" nonce="<?php echo htmlspecialchars($cspNonce, ENT_QUOTES, 'UTF-8'); ?>">
        </script>

        <!-- 3rd Party JS -->
		<script type="text/javascript" src="../application/lib/jquery/jquery-3.7.1.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/bootstrap-5.3.3/js/bootstrap.bundle.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/jszip-3.10.1/jszip.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/ace-builds-1.36.5/ace.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/ace-builds-1.36.5/mode-javascript.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/ace-builds-1.36.5/mode-css.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/ace-builds-1.36.5/mode-html.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/ace-builds-1.36.5/theme-textmate.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/ace-builds-1.36.5/ext-searchbox.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/chartjs-4.4.1/chart.umd.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="../application/lib/openlayers-10.11.0/ol.js?v=<?php echo $revision; ?>"></script>

        <!-- Custom JS -->  
        <script type="text/javascript" src="inc/common.js?v=<?php echo $revision; ?>"></script>
        <script type="text/javascript" src="inc/analytics.js?v=<?php echo $revision; ?>"></script>
        <script type="text/javascript" src="inc/init.js?v=<?php echo $revision; ?>"></script>
	</head>
	<body>
		<!-- Admin Header -->
		<nav class="navbar ombc-admin-header mb-4">
			<div class="container-fluid d-flex justify-content-between align-items-center">
				<span class="navbar-brand">OpenMap<span class="ombc-brand-accent">BC</span><span class="ombc-admin-subtitle">Dashboard</span><?php if ($environmentBadge !== null) { ?> <span class="badge" style="background-color: <?php echo htmlspecialchars($environmentBadge["color"], ENT_QUOTES, 'UTF-8'); ?>; position:relative; top:-10px; font-size:12px; font-style:italic;"><?php echo htmlspecialchars($environmentBadge["label"], ENT_QUOTES, 'UTF-8'); ?></span><?php } ?></span>
				<div class="d-flex align-items-center">
					<span id="loggedInAs" class="text-white small d-none me-2"></span>
					<button type="button" id="btnLogout" class="btn btn-outline-light btn-sm d-none">Sign out</button>
				</div>
			</div>
		</nav>

		<!-- Main Container -->
		<div class="container-fluid">

			<!-- Login Card -->
			<div id="loginCard" class="card shadow-sm">
				<div class="card-body">
					<h5 class="card-title mb-3">Sign in</h5>
					<form id="loginForm">
						<div class="mb-3">
							<label class="form-label" for="loginUsername">Username</label>
							<input type="text" class="form-control" id="loginUsername" autocomplete="username">
						</div>
						<div class="mb-3">
							<label class="form-label" for="loginPassword">Password</label>
							<input type="password" class="form-control" id="loginPassword" autocomplete="current-password">
						</div>
						<div id="loginError" class="alert alert-danger py-2 d-none"></div>
						<button type="submit" id="btnLogin" class="btn btn-primary w-100">Sign in</button>
					</form>
				</div>
			</div>

			<!-- Dashboard (hidden until "signed in") -->
			<div id="dashboard" class="d-none">
				<div class="admin-tabs-bar d-flex justify-content-between align-items-center">
					<ul class="nav nav-tabs" id="adminTabs" role="tablist">
						<li class="nav-item" role="presentation">
							<button class="nav-link active" id="tab-app-configurations-btn" data-bs-toggle="tab" data-bs-target="#tab-app-configurations" type="button" role="tab"><span class="oi oi-grid-three-up" aria-hidden="true"></span><span>Applications</span></button>
						</li>
						<li class="nav-item" role="presentation">
							<button class="nav-link" id="tab-environment-urls-btn" data-bs-toggle="tab" data-bs-target="#tab-environment-urls" type="button" role="tab"><span class="oi oi-link-intact" aria-hidden="true"></span><span>Env URLs</span></button>
						</li>
						<li class="nav-item" role="presentation">
							<button class="nav-link" id="tab-environment-keys-btn" data-bs-toggle="tab" data-bs-target="#tab-environment-keys" type="button" role="tab"><span class="oi oi-key" aria-hidden="true"></span><span>Env Keys</span></button>
						</li>
						<li class="nav-item d-none" role="presentation">
							<button class="nav-link" id="tab-proxy-configs-btn" data-bs-toggle="tab" data-bs-target="#tab-proxy-configs" type="button" role="tab"><span class="oi oi-transfer" aria-hidden="true"></span><span>Proxies</span></button>
						</li>
						<li class="nav-item d-none" role="presentation">
							<button class="nav-link" id="tab-notifications-btn" data-bs-toggle="tab" data-bs-target="#tab-notifications" type="button" role="tab" aria-controls="tab-notifications"><span class="oi oi-bell" aria-hidden="true"></span><span>Notifications</span></button>
						</li>
						<li class="nav-item d-none" role="presentation">
							<button class="nav-link" id="tab-analytics-btn" data-bs-toggle="tab" data-bs-target="#tab-analytics" type="button" role="tab" aria-controls="tab-analytics"><span class="oi oi-bar-chart" aria-hidden="true"></span><span>Analytics</span></button>
						</li>
						<li class="nav-item" role="presentation">
							<button class="nav-link" id="tab-user-management-btn" data-bs-toggle="tab" data-bs-target="#tab-user-management" type="button" role="tab"><span class="oi oi-people" aria-hidden="true"></span><span>User Management</span></button>
						</li>
					</ul>
				</div>

				<div class="tab-content">

					<!-- App Configurations -->
					<div class="tab-pane fade show active" id="tab-app-configurations" role="tabpanel">
						<div id="tab-app-configurations-loading" class="admin-tab-loading d-none" role="status" aria-live="polite">
							<span class="spinner-border text-primary" aria-hidden="true"></span>
							<span class="visually-hidden">Loading applications...</span>
						</div>
						<div class="row mb-2 mt-2 flex-shrink-0 align-items-center">
							<div class="col-12 col-md-3 col-lg-2 d-flex align-items-center gap-2">
								<label class="form-label mb-0" for="appRealmSelect">Realm:</label>
								<select class="form-select form-select-sm" id="appRealmSelect" disabled></select>
							</div>
							<div class="col-12 col-md-5 col-lg-5 d-flex align-items-center gap-2">
								<label class="form-label mb-0 text-nowrap" for="appConfigurationFilter">Filter by App or Owner:</label>
								<input type="search" class="form-control form-control-sm flex-grow-1" id="appConfigurationFilter" autocomplete="off">
							</div>
							<div class="col d-flex justify-content-end align-items-center gap-2">
								<button type="button" id="btnCreateApplication" class="btn btn-primary btn-sm" disabled>Create New Application</button>
							</div>
						</div>
						<div id="appRealmMessage" class="alert alert-info py-2 d-none" role="status"></div>
						<div class="table-scroll-region position-relative">
							<table id="appsTable" class="table table-hover bg-white align-middle">
								<thead>
									<tr>
										<th scope="col" aria-sort="ascending"><button type="button" class="app-table-sort" data-sort-key="appName">Alias <span aria-hidden="true">&#8593;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="registeredName">Name <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="owner">Owner <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" class="text-center" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="location">Storage <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" class="text-center" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="registered">Registered <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" class="text-center" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="advertised">Advertised <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" class="text-center" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="enabled">Enabled <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="lastUpdatedOn">Last Updated <span aria-hidden="true">&#8597;</span></button></th>
										<th class="text-end">Actions</th>
									</tr>
								</thead>
								<tbody id="appsTableBody"></tbody>
							</table>
						</div>
					</div>

					<!-- Environment URLs -->
					<div class="tab-pane fade" id="tab-environment-urls" role="tabpanel">
						<div id="tab-environment-urls-loading" class="admin-tab-loading d-none" role="status" aria-live="polite">
							<span class="spinner-border text-primary" aria-hidden="true"></span>
							<span class="visually-hidden">Loading environment URLs...</span>
						</div>
						<div class="d-flex justify-content-between align-items-center mb-2 mt-2">
							<div class="col-md-5 col-lg-4 d-flex align-items-center gap-2">
								<label class="form-label mb-0 text-nowrap" for="environmentUrlFilter">Filter by Key or URL:</label>
								<input type="search" class="form-control form-control-sm flex-grow-1" id="environmentUrlFilter" autocomplete="off">
							</div>
							<button type="button" id="btnAddEnvironmentUrl" class="btn btn-primary btn-sm">Add URL</button>
						</div>
						<div class="table-scroll-region">
							<table id="environmentUrlsTable" class="table table-hover bg-white align-middle">
								<thead>
									<tr>
										<th scope="col" aria-sort="ascending"><button type="button" class="app-table-sort" data-sort-key="endpointKey">Endpoint Key <span aria-hidden="true">&#8593;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="targetUrl">Target URL <span aria-hidden="true">&#8597;</span></button></th>
										<th class="text-end">Actions</th>
									</tr>
								</thead>
								<tbody id="environmentUrlsTableBody"></tbody>
							</table>
						</div>
					</div>

					<!-- Environment Keys -->
					<div class="tab-pane fade" id="tab-environment-keys" role="tabpanel">
						<div id="tab-environment-keys-loading" class="admin-tab-loading d-none" role="status" aria-live="polite">
							<span class="spinner-border text-primary" aria-hidden="true"></span>
							<span class="visually-hidden">Loading environment keys...</span>
						</div>
						<div class="d-flex justify-content-between align-items-center mb-2 mt-2">
							<div class="col-md-5 col-lg-4 d-flex align-items-center gap-2">
								<label class="form-label mb-0 text-nowrap" for="environmentKeyFilter">Filter by Name or Value:</label>
								<input type="search" class="form-control form-control-sm flex-grow-1" id="environmentKeyFilter" autocomplete="off">
							</div>
							<button type="button" id="btnAddEnvironmentKey" class="btn btn-primary btn-sm">Add Key</button>
						</div>
						<div id="environmentKeysCopyStatus" class="small mt-1 d-none" role="status" aria-live="polite"></div>
						<div class="table-scroll-region">
							<table id="environmentKeysTable" class="table table-hover bg-white align-middle">
								<thead>
									<tr>
										<th scope="col" aria-sort="ascending"><button type="button" class="app-table-sort" data-sort-key="apiKeyName">Key Name <span aria-hidden="true">&#8593;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="apiKeyValue">API Key Value <span aria-hidden="true">&#8597;</span></button></th>
										<th class="text-end">Actions</th>
									</tr>
								</thead>
								<tbody id="environmentKeysTableBody"></tbody>
							</table>
						</div>
					</div>

					<!-- Proxy Configurations -->
					<div class="tab-pane fade d-none" id="tab-proxy-configs" role="tabpanel" aria-labelledby="tab-proxy-configs-btn">
						<div id="tab-proxy-configs-loading" class="admin-tab-loading d-none" role="status" aria-live="polite">
							<span class="spinner-border text-primary" aria-hidden="true"></span>
							<span class="visually-hidden">Loading proxy configurations...</span>
						</div>
						<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 mt-2">
							<div class="d-flex flex-wrap align-items-center gap-2">
								<label class="form-label mb-0" for="proxyConfigFilter">Filter by Key:</label>
								<input type="search" class="form-control form-control-sm w-auto" id="proxyConfigFilter" autocomplete="off">
							</div>
							<div class="d-flex flex-wrap align-items-center gap-2">
								<label class="form-label mb-0" for="proxyRealmSelect">Realm:</label>
								<select class="form-select form-select-sm w-auto" id="proxyRealmSelect" disabled></select>
								<button type="button" id="btnAddProxyConfig" class="btn btn-primary btn-sm" disabled>Add Config</button>
							</div>
						</div>
						<div id="proxyConfigMessage" class="alert alert-info py-2 d-none" role="status" aria-live="polite"></div>
						<div class="table-scroll-region">
							<table id="proxyConfigsTable" class="table table-hover bg-white align-middle">
								<thead>
									<tr>
										<th scope="col" aria-sort="ascending"><button type="button" class="app-table-sort" data-sort-key="matchKey">Match Key <span aria-hidden="true">&#8593;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="maxCacheAgeSeconds">Cache Age (seconds) <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="targetEndpoint">Proxy Type <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="additionalUrlParams">URL Params <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="additionalHeaders">Headers <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" class="text-end">Actions</th>
									</tr>
								</thead>
								<tbody id="proxyConfigsTableBody"></tbody>
							</table>
						</div>
					</div>

					<!-- Notification management -->
					<div class="tab-pane fade d-none" id="tab-notifications" role="tabpanel" aria-labelledby="tab-notifications-btn">
						<div id="tab-notifications-loading" class="admin-tab-loading d-none" role="status" aria-live="polite">
							<span class="spinner-border text-primary" aria-hidden="true"></span>
							<span class="visually-hidden">Loading notifications...</span>
						</div>
						<div id="notificationMessage" class="alert alert-info py-2 d-none mt-3" role="status"></div>
						<div class="notification-summary-grid" aria-label="Notification summary">
							<div class="notification-summary-card"><span>Total</span><strong id="notificationTotal">0</strong></div>
							<div class="notification-summary-card"><span>Active</span><strong id="notificationActive">0</strong></div>
							<div class="notification-summary-card"><span>Scheduled</span><strong id="notificationScheduled">0</strong></div>
							<div class="notification-summary-card"><span>Expired</span><strong id="notificationExpired">0</strong></div>
						</div>
						<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 mt-2">
							<div class="d-flex flex-wrap align-items-center gap-2">
								<label class="form-label mb-0" for="notificationFilter">Search:</label>
								<input type="search" class="form-control form-control-sm notification-search" id="notificationFilter" placeholder="Title, realm, description, or ID" autocomplete="off">
								<label class="form-label mb-0" for="notificationRealmFilter">Realm:</label>
								<select class="form-select form-select-sm notification-select" id="notificationRealmFilter">
									<option value="">All realms</option>
								</select>
								<label class="form-label mb-0" for="notificationStatusFilter">Status:</label>
								<select class="form-select form-select-sm notification-select" id="notificationStatusFilter">
									<option value="">All statuses</option>
									<option value="Active">Active</option>
									<option value="Scheduled">Scheduled</option>
									<option value="Expired">Expired</option>
								</select>
							</div>
							<div class="d-flex gap-2">
								<button type="button" id="btnReloadNotifications" class="btn btn-outline-secondary btn-sm" disabled>Reload notifications</button>
								<button type="button" id="btnAddNotification" class="btn btn-primary btn-sm" disabled><span class="oi oi-plus" aria-hidden="true"></span> Add Notification</button>
							</div>
						</div>
						<div class="table-scroll-region">
							<table class="table table-hover bg-white align-middle notification-table">
								<thead>
									<tr>
										<th scope="col">Status</th>
										<th scope="col">Title</th>
										<th scope="col">Realm</th>
										<th scope="col">Start</th>
										<th scope="col">End</th>
										<th class="text-end">Actions</th>
									</tr>
								</thead>
								<tbody id="notificationsTableBody"></tbody>
							</table>
						</div>
						<div id="notificationEmptyState" class="notification-empty-state d-none">
							<span class="oi oi-bell" aria-hidden="true"></span>
							<strong>No notifications match these filters</strong>
							<span>Try changing the search text, instance, or status.</span>
						</div>
					</div>

					<!-- Analytics -->
					<div class="tab-pane fade d-none" id="tab-analytics" role="tabpanel" aria-labelledby="tab-analytics-btn">
						<div class="analytics-toolbar">
							<div class="d-flex flex-wrap align-items-center gap-2">
								<label class="form-label mb-0" for="analyticsRealmFilter">Realm:</label>
								<select class="form-select form-select-sm w-auto" id="analyticsRealmFilter">
									<option value="">All realms</option>
								</select>
								<label class="form-label mb-0" for="analyticsAppFilter">Application:</label>
								<select class="form-select form-select-sm w-auto analytics-app-filter" id="analyticsAppFilter">
									<option value="">All applications</option>
								</select>
								<div class="btn-group btn-group-sm" id="analyticsGranularity" role="group" aria-label="Analytics time period">
									<button type="button" class="btn btn-outline-primary active" data-granularity="day" aria-pressed="true">Day</button>
									<button type="button" class="btn btn-outline-primary" data-granularity="week" aria-pressed="false">Week</button>
									<button type="button" class="btn btn-outline-primary" data-granularity="month" aria-pressed="false">Month</button>
									<button type="button" class="btn btn-outline-primary" data-granularity="year" aria-pressed="false">Year</button>
								</div>
								<div class="d-flex align-items-center gap-1" aria-label="Custom analytics date range">
									<input type="date" class="form-control form-control-sm analytics-date-input" id="analyticsDateStart" aria-label="Analytics start date">
									<span aria-hidden="true">to</span>
									<input type="date" class="form-control form-control-sm analytics-date-input" id="analyticsDateEnd" aria-label="Analytics end date">
									<button type="button" class="btn btn-link btn-sm" id="btnAnalyticsDateClear">Clear</button>
								</div>
							</div>
							<div class="d-flex flex-wrap align-items-center gap-2">
								<span id="analyticsRefreshStatus" class="small text-muted" role="status">Last update: --</span>
								<button type="button" id="btnReloadAnalytics" class="btn btn-outline-secondary btn-sm"><span class="oi oi-reload" aria-hidden="true"></span> Reload</button>
							</div>
						</div>
						<div id="analyticsLoadingStatus" class="alert alert-info py-2 d-none" role="status">
							<div class="d-flex align-items-center gap-2">
								<span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
								<span>Loading analytics...</span>
							</div>
						</div>
						<div id="analyticsMessage" class="alert alert-info py-2 d-none" role="status"></div>
						<div class="table-scroll-region analytics-scroll-region">
							<div class="analytics-period-label" id="analyticsPeriodLabel"></div>

							<!-- KPI cards -->
							<div class="analytics-kpi-grid" id="analyticsKpiCards" aria-label="Key performance indicators"></div>
							<div class="analytics-kpi-detail-grid" id="analyticsKpiDetails"></div>

							<!-- Dashboard cards -->
							<div class="analytics-card-grid">
								<section class="analytics-card analytics-card-wide" data-view="dashboard-trend">
									<header class="analytics-card-header"><span class="oi oi-graph" aria-hidden="true"></span><div><h2>Usage Trend</h2><span>Events per period</span></div></header>
									<div class="analytics-card-body"><div class="analytics-chart-container"><canvas id="analyticsTrendChart"></canvas></div></div>
								</section>
								<section class="analytics-card" data-view="dashboard-applications">
									<header class="analytics-card-header"><span class="oi oi-list" aria-hidden="true"></span><div><h2>Top Applications</h2><span>Sessions in the selected period</span></div></header>
									<div class="analytics-card-body" id="analyticsTopApplications"></div>
								</section>
								<section class="analytics-card" data-view="session-duration">
									<header class="analytics-card-header"><span class="oi oi-clock" aria-hidden="true"></span><div><h2>Session Duration</h2><span>Average seconds by application</span></div></header>
									<div class="analytics-card-body"><div class="analytics-chart-container"><canvas id="analyticsSessionDurationChart"></canvas></div></div>
								</section>
								<section class="analytics-card" data-view="plugin-usage">
									<header class="analytics-card-header"><span class="oi oi-pulse" aria-hidden="true"></span><div><h2>Plugin Usage</h2><span>Interactions by plugin and action</span></div></header>
									<div class="analytics-card-body"><div class="analytics-chart-container"><canvas id="analyticsPluginUsageChart"></canvas></div></div>
								</section>
								<section class="analytics-card" data-view="user-agent-totals">
									<header class="analytics-card-header"><span class="oi oi-monitor" aria-hidden="true"></span><div><h2>User Agent Totals</h2><span>Sessions by browser and operating system</span></div></header>
									<div class="analytics-card-body"><div class="analytics-chart-container"><canvas id="analyticsUserAgentChart"></canvas></div></div>
								</section>
								<section class="analytics-card" data-view="daily-activity">
									<header class="analytics-card-header"><span class="oi oi-calendar" aria-hidden="true"></span><div><h2>Daily Activity</h2><span>Events by day</span></div></header>
									<div class="analytics-card-body"><div class="analytics-chart-container"><canvas id="analyticsDailyActivityChart"></canvas></div></div>
								</section>
								<section class="analytics-card analytics-card-wide" data-view="config-usage">
									<header class="analytics-card-header"><span class="oi oi-layers" aria-hidden="true"></span><div><h2>Config Usage</h2><span>Sessions by date per application configuration</span></div></header>
									<div class="analytics-card-body"><div class="analytics-chart-container"><canvas id="analyticsConfigUsageChart"></canvas></div></div>
								</section>

								<!-- Events with geometry map -->
								<section class="analytics-card analytics-card-full" data-view="events-with-geometry">
									<header class="analytics-card-header"><span class="oi oi-map-marker" aria-hidden="true"></span><div><h2>Events with Geometry</h2><span>Click the map for event details. Use Previous and Next when multiple events match.</span></div>
										<div class="analytics-map-filters">
											<select class="form-select form-select-sm" id="analyticsGeometryCategory" aria-label="Filter geometry events by category"><option value="">All categories</option></select>
											<select class="form-select form-select-sm" id="analyticsGeometryAction" aria-label="Filter geometry events by action"><option value="">All actions</option></select>
											<select class="form-select form-select-sm" id="analyticsBasemap" aria-label="Basemap">
												<option value="streets">ESRI Streets</option>
												<option value="imagery">ESRI Imagery</option>
											</select>
											<div class="form-check form-switch mb-0">
												<input class="form-check-input" type="checkbox" id="analyticsHeatmapToggle">
												<label class="form-check-label" for="analyticsHeatmapToggle">Heat map</label>
											</div>
										</div>
									</header>
									<div class="analytics-map-layout">
										<div class="analytics-map-wrapper">
											<div id="analyticsMap" class="analytics-map" role="region" aria-label="Map of analytics events with geometry"></div>
											<div id="analyticsMapPopup" class="analytics-map-popup d-none">
												<button type="button" class="btn-close btn-sm analytics-map-popup-close" aria-label="Close"></button>
												<div class="analytics-map-popup-content"></div>
											</div>
										</div>
										<div class="analytics-map-side">
											<div class="analytics-map-count"><span>Geometry events</span><strong id="analyticsGeometryCount">0</strong></div>
											<div class="analytics-chart-container"><canvas id="analyticsGeometryChart"></canvas></div>
										</div>
									</div>
								</section>
							</div>
						</div>
					</div>

					<!-- User Management -->
					<div class="tab-pane fade" id="tab-user-management" role="tabpanel">
						<div id="tab-user-management-loading" class="admin-tab-loading d-none" role="status" aria-live="polite">
							<span class="spinner-border text-primary" aria-hidden="true"></span>
							<span class="visually-hidden">Loading users...</span>
						</div>
						<div class="d-flex justify-content-between align-items-center mb-2 mt-2">
							<div class="col-md-5 col-lg-4 d-flex align-items-center gap-2">
								<label class="form-label mb-0 text-nowrap" for="userManagementFilter">Filter by Username, Type, or Email:</label>
								<input type="search" class="form-control form-control-sm flex-grow-1" id="userManagementFilter" autocomplete="off">
							</div>
							<button type="button" id="btnCreateUser" class="btn btn-primary btn-sm">Create User</button>
						</div>
						<div class="table-scroll-region">
							<table id="usersTable" class="table table-hover bg-white align-middle">
								<thead>
									<tr>
										<th scope="col" aria-sort="ascending"><button type="button" class="app-table-sort" data-sort-key="username">Username <span aria-hidden="true">&#8593;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="userType">User Type <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="userEmail">Email <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="allowedAppRealms">Allowed App Realms <span aria-hidden="true">&#8597;</span></button></th>
										<th scope="col" class="text-center" aria-sort="none"><button type="button" class="app-table-sort" data-sort-key="enabled">Enabled <span aria-hidden="true">&#8597;</span></button></th>
										<th class="text-end">Actions</th>
									</tr>
								</thead>
								<tbody id="usersTableBody"></tbody>
							</table>
						</div>
					</div>

				</div>
			</div>

		</div>

		<!-- Proxy Config Modal -->
		<div class="modal fade" id="proxyConfigModal" tabindex="-1" aria-labelledby="proxyConfigModalTitle" aria-hidden="true">
			<div class="modal-dialog modal-lg modal-dialog-scrollable">
				<form id="proxyConfigForm" class="modal-content" autocomplete="off">
					<div class="modal-header">
						<h5 class="modal-title" id="proxyConfigModalTitle">Add Proxy Config</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body">
						<div class="mb-3"><label class="form-label" for="proxyType">Proxy Type</label><select class="form-select" id="proxyType"><option value="direct">Direct URL Proxy</option><option value="named">Named Proxy</option></select></div>
						<div class="mb-3"><label class="form-label" id="proxyMatchKeyLabel" for="proxyMatchKey">Allowed hostname / path</label><input class="form-control" id="proxyMatchKey" type="text" maxlength="512" aria-describedby="proxyMatchKeyHelp" required><div class="form-text" id="proxyMatchKeyHelp"></div></div>
						<div class="mb-3"><label class="form-label" for="proxyCacheAge">Max Cache Age (seconds)</label><input class="form-control" id="proxyCacheAge" type="number" min="0" max="2147483647" step="1" required></div>
						<div class="mb-3" id="proxyTargetEndpointGroup"><label class="form-label" for="proxyTargetEndpoint">Target endpoint</label><input class="form-control" id="proxyTargetEndpoint" type="url" maxlength="2048"></div>
						<div class="mb-3" id="proxyUrlParamsGroup"><label class="form-label" for="proxyUrlParams">Additional URL Params (optional)</label><textarea class="form-control" id="proxyUrlParams" rows="2" spellcheck="false"></textarea></div>
						<div class="mb-3"><label class="form-label" for="proxyHeaders">Additional Headers (JSON, optional)</label><textarea class="form-control font-monospace" id="proxyHeaders" rows="4" spellcheck="false"></textarea></div>
						<div id="proxyConfigError" class="alert alert-danger py-2 d-none" role="alert"></div>
					</div>
					<div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button><button type="submit" id="btnSaveProxyConfig" class="btn btn-primary"><span class="oi oi-check" aria-hidden="true"></span> Save</button></div>
				</form>
			</div>
		</div>

		<!-- Delete Proxy Config Modal -->
		<div class="modal fade" id="deleteProxyConfigModal" tabindex="-1" aria-labelledby="deleteProxyConfigTitle" aria-hidden="true">
			<div class="modal-dialog"><div class="modal-content">
				<div class="modal-header"><h5 class="modal-title" id="deleteProxyConfigTitle">Delete Proxy Config</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div>
				<div class="modal-body">
					<p>Delete <strong id="deleteProxyConfigName" class="text-break"></strong> in realm <strong id="deleteProxyConfigRealm" class="text-break"></strong>?</p>
					<label class="form-label" for="confirmDeleteProxyConfigName">Confirm Match Key</label><input class="form-control" type="text" id="confirmDeleteProxyConfigName" autocomplete="off">
					<div id="deleteProxyConfigError" class="alert alert-danger py-2 mt-3 d-none" role="alert"></div>
				</div>
				<div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button><button type="button" id="btnConfirmDeleteProxyConfig" class="btn btn-danger" disabled><span class="oi oi-trash" aria-hidden="true"></span> Delete</button></div>
			</div></div>
		</div>

		<!-- Environment URL Modal -->
		<div class="modal fade" id="environmentUrlModal" tabindex="-1">
			<div class="modal-dialog modal-lg">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="environmentUrlModalTitle">Add Environment URL</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal"></button>
					</div>
					<div class="modal-body">
						<div class="row align-items-center mb-3">
							<label class="col-4 col-form-label" for="environmentUrlEndpointKey">Endpoint Key</label>
							<div class="col-8"><input type="text" class="form-control" id="environmentUrlEndpointKey" maxlength="100" pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,99}" required></div>
						</div>
						<div class="row align-items-center mb-3">
							<label class="col-4 col-form-label" for="environmentUrlTarget">Target URL</label>
							<div class="col-8"><input type="url" class="form-control" id="environmentUrlTarget" maxlength="2048" required></div>
						</div>
						<div id="environmentUrlError" class="alert alert-danger py-2 d-none"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnSaveEnvironmentUrl" class="btn btn-primary">Save</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Environment Key Modal -->
		<div class="modal fade" id="environmentKeyModal" tabindex="-1">
			<div class="modal-dialog modal-lg">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="environmentKeyModalTitle">Add Environment Key</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal"></button>
					</div>
					<div class="modal-body">
						<div class="row align-items-center mb-3">
							<label class="col-4 col-form-label" for="environmentKeyName">Key Name</label>
							<div class="col-8"><input type="text" class="form-control" id="environmentKeyName" maxlength="100" pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,99}" required></div>
						</div>
						<div class="row align-items-center mb-3">
							<label class="col-4 col-form-label" for="environmentKeyValue">API Key Value</label>
							<div class="col-8">
								<div class="input-group">
									<input type="password" class="form-control" id="environmentKeyValue" maxlength="2048" autocomplete="off" required>
									<button type="button" class="btn btn-outline-secondary" id="btnToggleEnvironmentKeyValue" aria-label="Show API key" title="Show API key" aria-pressed="false"><span class="oi oi-eye" aria-hidden="true"></span></button>
									<button type="button" class="btn btn-outline-secondary" id="btnCopyEnvironmentKeyValue" aria-label="Copy API key" title="Copy API key" disabled><span class="oi oi-clipboard" aria-hidden="true"></span></button>
								</div>
								<div id="environmentKeyModalCopyStatus" class="small mt-1 d-none" role="status" aria-live="polite"></div>
							</div>
						</div>
						<div id="environmentKeyError" class="alert alert-danger py-2 d-none"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnSaveEnvironmentKey" class="btn btn-primary">Save</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Resource modal -->
		<div class="modal fade" id="resourcesModal" tabindex="-1">
			<div class="modal-dialog modal-xl">
				<div class="modal-content resources-modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="resourcesModalTitle">Application Resources</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal"></button>
					</div>
					<div class="modal-body">
						<input type="file" id="resourceUploadInput" class="d-none" accept=".js,.css,.html,.geojson,.svg,.png,.jpg,.jpeg,.gif,.webp,.ico" multiple>
						<div id="resourceUploadStatus" class="d-none small mb-2" role="status" aria-live="polite"></div>
						<div id="resourceDownloadStatus" class="d-none small mb-2" role="status" aria-live="polite"></div>
						<nav id="resourceBreadcrumbs" aria-label="Resource folder"></nav>
						<div id="resourceUploadDropzone" class="resource-explorer">
							<div class="resource-drop-overlay" aria-hidden="true">
								<div class="resource-drop-message">
									<span class="resource-icon resource-drop-icon oi oi-cloud-upload" aria-hidden="true"></span>
									<strong>Drop files or folders to upload</strong>
									<span>Files will be added to the open folder</span>
								</div>
							</div>
							<div class="resource-list-scroll">
								<table class="table table-sm">
									<thead>
										<tr>
											<th>Name</th>
											<th>Version</th>
											<th>Active</th>
											<th>Owned By</th>
											<th>Updated By</th>
											<th>Updated On</th>
											<th class="text-end">Actions</th>
										</tr>
									</thead>
									<tbody id="resourcesTableBody"></tbody>
								</table>
							</div>
						</div>
						<div class="resource-upload-hint"><span>Drag files or folders onto the list to upload. Supported: .js, .css, .html, .geojson, mp4, and images.</span> <span id="resourceUploadLimits">PHP upload limits unavailable.</span></div>
					</div>
					<div class="modal-footer">
						<div class="form-check me-auto">
							<input class="form-check-input" type="checkbox" id="hideInactiveResourceVersions" checked>
							<label class="form-check-label" for="hideInactiveResourceVersions">Hide inactive versions</label>
						</div>
						<button type="button" class="btn btn-outline-primary btn-sm" id="btnDownloadResources">Download ZIP</button>
						<button type="button" class="btn btn-primary btn-sm" id="btnUploadResources">Upload files</button>
					</div>
					<div id="resourcesBusyOverlay" class="resources-busy-overlay d-none" role="status" aria-live="polite">
						<div class="text-center">
							<div class="spinner-border text-primary" aria-hidden="true"></div>
							<div id="resourcesBusyMessage" class="mt-2">Working...</div>
						</div>
					</div>
					<div class="resource-confirm-overlay d-none" id="deleteResourceVersionModal" role="dialog" aria-modal="true" aria-labelledby="deleteResourceVersionTitle" aria-describedby="deleteResourceVersionPrompt" tabindex="-1">
						<div class="resource-confirm-dialog modal-content">
							<div class="modal-header">
								<h5 class="modal-title" id="deleteResourceVersionTitle">Delete Resource Version</h5>
								<button type="button" class="btn-close" data-action="cancel-resource-delete" aria-label="Close"></button>
							</div>
							<div class="modal-body">
								<p id="deleteResourceVersionPrompt">Permanently delete this inactive resource version? This cannot be undone.</p>
								<p class="fw-bold mb-1" id="deleteResourceVersionPath"></p>
								<p>Version: <span id="deleteResourceVersionNumber"></span></p>
								<div id="deleteResourceVersionError" class="alert alert-danger py-2 d-none mt-3" role="alert"></div>
							</div>
							<div class="modal-footer">
								<button type="button" class="btn btn-secondary" data-action="cancel-resource-delete">Cancel</button>
								<button type="button" id="btnConfirmDeleteResourceVersion" class="btn btn-danger">Delete</button>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>

		<!-- Resource Editor Modal -->
		<div class="modal fade" id="resourceEditorModal" tabindex="-1">
			<div class="modal-dialog resource-editor-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<div>
							<h5 class="modal-title">Edit Resource</h5>
							<div id="resourceEditorPath" class="small text-muted"></div>
						</div>
						<button type="button" class="btn-close" data-bs-dismiss="modal"></button>
					</div>
					<div class="modal-body">
						<div id="resourceEditorContent" class="form-control resource-code-editor"></div>
						<div id="resourceEditorError" class="alert alert-danger py-2 d-none mt-3"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnSaveResource" class="btn btn-primary">Save as New Version</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Create Application Modal -->
		<div class="modal fade" id="createApplicationModal" tabindex="-1">
			<div class="modal-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title">Create New Application</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal"></button>
					</div>

					<div class="modal-body">
						<label class="form-label" for="newApplicationName">Application Name</label>
						<input type="text" class="form-control" id="newApplicationName" maxlength="255" required>
						<label class="form-label mt-3" for="newApplicationAcronym">Application Acronym (alias)</label>
						<input type="text" class="form-control" id="newApplicationAcronym" maxlength="100" pattern="(?=(?:[^A-Za-z]*[A-Za-z]){3})[A-Za-z0-9_\-]{3,100}" required>
						<div class="form-text">Use letters, numbers, underscores, or hyphens, including at least 3 letters.</div>
						<label class="form-label mt-3" for="newApplicationRealm">Application Realm</label>
						<select class="form-select" id="newApplicationRealm" required></select>
						<div id="customApplicationRequestNotice" class="alert alert-info py-2 d-none mt-3" role="status"></div>
						<div id="createApplicationError" class="alert alert-danger py-2 d-none mt-3"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnSubmitApplication" class="btn btn-primary">Create</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Notification Editor Modal -->
		<div class="modal fade" id="notificationEditorModal" tabindex="-1" aria-labelledby="notificationEditorTitle" aria-hidden="true">
			<div class="modal-dialog modal-lg modal-dialog-scrollable">
				<form id="notificationEditorForm" class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="notificationEditorTitle">Add Notification</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body">
						<div class="mb-3"><label class="form-label" for="notificationTitle">Title</label><input class="form-control" id="notificationTitle" maxlength="200" required></div>
						<div><label class="form-label" for="notificationRealm">Realm</label><select class="form-select" id="notificationRealm" required></select></div>
						<div class="mt-3"><label class="form-label" for="notificationDescription">Description</label><textarea class="form-control" id="notificationDescription" rows="4" maxlength="4000"></textarea></div>
						<div class="row g-3 mt-1">
							<div class="col-md-6"><label class="form-label" for="notificationStart">Start time</label><input class="form-control" id="notificationStart" type="datetime-local" step="60" required></div>
							<div class="col-md-6"><label class="form-label" for="notificationEnd">End time</label><input class="form-control" id="notificationEnd" type="datetime-local" step="60" required></div>
						</div>
						<div id="notificationEditorMessage" class="alert alert-danger py-2 d-none mt-3" role="status"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="submit" class="btn btn-primary">Save notification</button>
					</div>
				</form>
			</div>
		</div>

		<!-- Delete Application Modal -->
		<div class="modal fade" id="deleteApplicationModal" tabindex="-1" aria-labelledby="deleteApplicationModalTitle" aria-describedby="deleteApplicationWarning deleteApplicationPrompt">
			<div class="modal-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="deleteApplicationModalTitle">Delete Application</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body">
						<p id="deleteApplicationWarning">Deletions are permanent. It is recommended that you download a ZIP file of your configuration first.</p>
						<p id="deleteApplicationPrompt">To delete this application, enter its name below:</p>
						<p class="fw-bold" id="deleteApplicationName"></p>
						<label class="form-label" for="confirmDeleteApplicationName">Application Name</label>
						<input type="text" class="form-control" id="confirmDeleteApplicationName" autocomplete="off" spellcheck="false">
						<div id="deleteApplicationError" class="alert alert-danger py-2 d-none mt-3"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnConfirmDeleteApplication" class="btn btn-danger" disabled>Delete</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Final Delete Application Modal -->
		<div class="modal fade" id="deleteApplicationFinalModal" tabindex="-1" aria-labelledby="deleteApplicationFinalTitle" aria-describedby="deleteApplicationFinalPrompt" data-bs-backdrop="static" data-bs-keyboard="false">
			<div class="modal-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="deleteApplicationFinalTitle">Confirm Permanent Deletion</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body">
						<p id="deleteApplicationFinalPrompt">Permanently delete the database resources, all their versions, and the registration for <strong id="deleteApplicationFinalName"></strong> in realm <strong id="deleteApplicationFinalRealm"></strong>? Disk files will not be deleted.</p>
						<div id="deleteApplicationFinalError" class="alert alert-danger py-2 d-none"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnDeleteApplicationPermanently" class="btn btn-danger">Delete permanently</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Delete Environment URL Modal -->
		<div class="modal fade" id="deleteEnvironmentUrlModal" tabindex="-1" aria-labelledby="deleteEnvironmentUrlModalTitle" aria-describedby="deleteEnvironmentUrlPrompt">
			<div class="modal-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="deleteEnvironmentUrlModalTitle">Delete Environment URL</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body">
						<p id="deleteEnvironmentUrlPrompt">To delete this environment URL, enter its endpoint key below:</p>
						<p class="fw-bold" id="deleteEnvironmentUrlName"></p>
						<label class="form-label" for="confirmDeleteEnvironmentUrlName">Endpoint Key</label>
						<input type="text" class="form-control" id="confirmDeleteEnvironmentUrlName" autocomplete="off" spellcheck="false">
						<div id="deleteEnvironmentUrlError" class="alert alert-danger py-2 d-none mt-3"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnConfirmDeleteEnvironmentUrl" class="btn btn-danger" disabled>Delete</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Delete Environment Key Modal -->
		<div class="modal fade" id="deleteEnvironmentKeyModal" tabindex="-1" aria-labelledby="deleteEnvironmentKeyModalTitle" aria-describedby="deleteEnvironmentKeyPrompt">
			<div class="modal-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="deleteEnvironmentKeyModalTitle">Delete Environment Key</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body">
						<p id="deleteEnvironmentKeyPrompt">To delete this environment key, enter its name below:</p>
						<p class="fw-bold" id="deleteEnvironmentKeyName"></p>
						<label class="form-label" for="confirmDeleteEnvironmentKeyName">Key Name</label>
						<input type="text" class="form-control" id="confirmDeleteEnvironmentKeyName" autocomplete="off" spellcheck="false">
						<div id="deleteEnvironmentKeyError" class="alert alert-danger py-2 d-none mt-3"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnConfirmDeleteEnvironmentKey" class="btn btn-danger" disabled>Delete</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Delete User Modal -->
		<div class="modal fade" id="deleteUserModal" tabindex="-1" aria-labelledby="deleteUserModalTitle" aria-describedby="deleteUserPrompt">
			<div class="modal-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="deleteUserModalTitle">Delete User</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body">
						<p id="deleteUserPrompt">To delete this user, enter their username below:</p>
						<p class="fw-bold" id="deleteUserName"></p>
						<label class="form-label" for="confirmDeleteUserName">Username</label>
						<input type="text" class="form-control" id="confirmDeleteUserName" autocomplete="off" spellcheck="false">
						<div id="deleteUserError" class="alert alert-danger py-2 d-none mt-3"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnConfirmDeleteUser" class="btn btn-danger" disabled>Delete</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Add/edit user modal -->
		<div class="modal fade" id="userModal" tabindex="-1">
			<div class="modal-dialog">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="userModalTitle">Edit User</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal"></button>
					</div>
					<div class="modal-body">
						<div class="row align-items-center mb-3">
							<label class="col-5 col-form-label" for="userModalUsername">Username</label>
							<div class="col-7">
								<input type="text" class="form-control" id="userModalUsername" maxlength="128" required>
							</div>
						</div>
						<div class="row align-items-center mb-3">
							<label class="col-5 col-form-label" for="userModalType">User Type</label>
							<div class="col-7">
								<select class="form-select" id="userModalType" required>
									<option value="Administrator">Administrator</option>
									<option value="Regular">Regular</option>
								</select>
							</div>
						</div>
						<div class="row align-items-center mb-3">
							<label class="col-5 col-form-label" for="userModalEmail">Email</label>
							<div class="col-7">
								<input type="email" class="form-control" id="userModalEmail" maxlength="255">
							</div>
						</div>
						<fieldset class="row mb-3">
							<legend class="col-5 col-form-label">Allowed App Realms</legend>
							<div class="col-7">
								<div class="form-check">
									<input type="checkbox" class="form-check-input" id="userModalRealmInternal" name="userModalAppRealms" value="internal">
									<label class="form-check-label" for="userModalRealmInternal">internal</label>
								</div>
								<div class="form-check">
									<input type="checkbox" class="form-check-input" id="userModalRealmPublic" name="userModalAppRealms" value="public">
									<label class="form-check-label" for="userModalRealmPublic">public</label>
								</div>
								<div class="form-text">Select either, both, or neither.</div>
							</div>
						</fieldset>
						<div class="row align-items-center mb-3">
							<label class="col-5 col-form-label" for="userModalPassword">New Password</label>
							<div class="col-7">
								<input type="password" class="form-control" id="userModalPassword" autocomplete="new-password" minlength="8" maxlength="128">
							</div>
						</div>
						<div class="row align-items-center mb-3">
							<label class="col-5 col-form-label" for="userModalConfirmPassword">Confirm New Password</label>
							<div class="col-7">
								<input type="password" class="form-control" id="userModalConfirmPassword" autocomplete="new-password" minlength="8" maxlength="128">
							</div>
						</div>
						<div id="userModalError" class="alert alert-danger py-2 d-none"></div>
						<div class="mb-3 form-check form-switch">
							<input type="checkbox" class="form-check-input" id="userModalEnabled" checked>
							<label class="form-check-label" for="userModalEnabled">Enabled</label>
						</div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnSaveUser" class="btn btn-primary">Save</button>
					</div>
				</div>
			</div>
		</div>

		<!-- User Action Error Modal -->
		<div class="modal fade" id="userActionErrorModal" tabindex="-1" aria-labelledby="userActionErrorModalTitle" aria-describedby="userActionErrorMessage">
			<div class="modal-dialog modal-sm">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="userActionErrorModalTitle">Action not allowed</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
					</div>
					<div class="modal-body" id="userActionErrorMessage"></div>
					<div class="modal-footer">
						<button type="button" class="btn btn-primary" data-bs-dismiss="modal">OK</button>
					</div>
				</div>
			</div>
		</div>

		<!-- Registered Application Modal -->
		<div class="modal fade" id="registeredApplicationModal" tabindex="-1">
			<div class="modal-dialog modal-lg">
				<div class="modal-content">
					<div class="modal-header">
						<h5 class="modal-title" id="registeredApplicationModalTitle">App Registration</h5>
						<button type="button" class="btn-close" data-bs-dismiss="modal"></button>
					</div>
					<div class="modal-body">
						<div>
							<div class="row align-items-center mb-2">
								<label class="col-2 col-form-label" for="registeredApplicationName">Name</label>
								<div class="col-10 d-flex align-items-center gap-2"><input class="form-control" id="registeredApplicationName"><button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Name" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="Used as the application title on desktop devices."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
							<div class="row align-items-center mb-2">
								<label class="col-2 col-form-label" for="registeredApplicationShortName">Short Name</label>
								<div class="col-10 d-flex align-items-center gap-2"><input class="form-control" id="registeredApplicationShortName" maxlength="255"><button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Short Name" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="Used as the application title on mobile devices."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
							<div class="row align-items-center mb-2">
								<label class="col-2 col-form-label" for="registeredApplicationDescription">Description</label>
								<div class="col-10 d-flex align-items-start gap-2"><textarea class="form-control" id="registeredApplicationDescription" rows="3"></textarea><button type="button" class="btn btn-sm btn-link p-0 mt-1 text-secondary registration-help" aria-label="Help for Description" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="Shown with the application in the application catalogue."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
							<div class="row align-items-center mb-2">
								<label class="col-2 col-form-label" for="registeredApplicationAuthor">Author</label>
								<div class="col-10 d-flex align-items-center gap-2"><input class="form-control" id="registeredApplicationAuthor"><button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Author" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="Identifies the person or team responsible for the application."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
							<div class="row align-items-center mb-2">
								<label class="col-2 col-form-label" for="registeredApplicationGroup">Group</label>
								<div class="col-10 d-flex align-items-center gap-2"><select class="form-select" id="registeredApplicationGroup"></select><button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Group" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="Places the application in a top-level category in the application catalogue."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
							<div class="row align-items-center mb-2">
								<label class="col-2 col-form-label" for="registeredApplicationSubGroup">Subgroup</label>
								<div class="col-10 d-flex align-items-center gap-2"><select class="form-select" id="registeredApplicationSubGroup"></select><button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Subgroup" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="Places the application in a subsection within its group in the application catalogue."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
							<div class="row align-items-center mb-2">
								<label class="col-2 col-form-label" for="registeredApplicationDisplayOrder">Display Order</label>
								<div class="col-10 d-flex align-items-center gap-2"><input type="number" class="form-control" id="registeredApplicationDisplayOrder"><button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Display Order" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="Controls the order of applications in the catalogue. Lower numbers appear first; ties are ordered by name."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
							<div class="row g-3">
							<div class="col-md-6 form-check form-switch ms-2"><input type="checkbox" class="form-check-input" id="registeredApplicationAdvertised"><label class="form-check-label" for="registeredApplicationAdvertised">Advertised</label> <button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Advertised" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="When on, the application appears in the public application catalogue."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							<div class="col-md-6 form-check form-switch ms-2"><input type="checkbox" class="form-check-input" id="registeredApplicationEnabled"><label class="form-check-label" for="registeredApplicationEnabled">Enabled</label> <button type="button" class="btn btn-sm btn-link p-0 text-secondary registration-help" aria-label="Help for Enabled" data-bs-toggle="popover" data-bs-trigger="focus" data-bs-placement="top" data-bs-container="body" data-bs-content="When on, the application is available; when off, it is excluded from the application catalogue."><span class="oi oi-info" aria-hidden="true"></span></button></div>
							</div>
						</div>
						<div id="registeredApplicationError" class="alert alert-danger py-2 d-none mt-3"></div>
					</div>
					<div class="modal-footer">
						<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
						<button type="button" id="btnSaveRegisteredApplication" class="btn btn-primary">Save</button>
					</div>
				</div>
			</div>
		</div>

	</body>
</html>
