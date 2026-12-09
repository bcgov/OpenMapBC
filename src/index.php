<?php

// Function and class includes
include_once("application/inc/functions.php");
include_once("api/app/common/common.php");
include_once("api/app/common/class.analytics.php");
include_once("api/app/common/class.registered-applications.php");

// Configuration include (pulled from the apache config file)
$configFile = getenv("OMBC_CONFIG_FILE");
if ($configFile !== false && file_exists($configFile)) {
	include($configFile);
} else {
	exit("Configuration file not found!");
}

// Analytics class include (used to issue the initial client-side analytics token)
$analytics = new analytics(APP_REALM);	
$analyticsToken = $analytics->generateToken();

// Get revision from file
$revision = trim(file_get_contents("application/revision.txt"));

// Render registered application metadata for the HTML head section
$title = APP_DEFAULT_TITLE;
$description = APP_DEFAULT_DESCRIPTION;
$author = APP_DEFAULT_AUTHOR;
$configId = isset($_GET["c"]) && is_string($_GET["c"]) ? trim($_GET["c"]) : "";
$isLandingPage = $configId === "";
if ($configId !== "" && $configId !== "wizard" && preg_match('/\A[A-Za-z0-9_-]{1,100}\z/', $configId)) {
	include_once("api/app/common/class.database.php");
	include_once("api/app/common/class.logger.php");
	$log = new logger("ombc");
	$registration = (new registeredApplications(APP_REALM))->getApplication($configId);
	
	// If the registration exists and is enabled, use its metadata
	if ($registration !== null && $registration["enabled"]) {
		$title = $registration["name"];
		$description = $registration["description"];
		$author = $registration["author"];

	// Extract metadata from the configuration file if the registration is not found
	} elseif ($registration === null) {
		$title = extractValueFromConfig('/title:\s*{[^}]*desktop:\s*"([^"]+)"/') ?: $title;
		$description = extractValueFromConfig('/meta:\s*{[^}]*description:\s*"([^"]+)"/') ?: $description;
		$author = extractValueFromConfig('/meta:\s*{[^}]*author:\s*"([^"]+)"/') ?: $author;
	}
}

// Minify the php output
ob_start("sanitize_output");

?>
<!DOCTYPE html>
<html lang="en">
	<head>
		<!-- Meta -->
		<meta charset="utf-8" />
		<meta name="description" content="<?php echo htmlspecialchars($description, ENT_QUOTES, 'UTF-8'); ?>">
		<meta name="author" content="<?php echo htmlspecialchars($author, ENT_QUOTES, 'UTF-8'); ?>">
		<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, shrink-to-fit=no, user-scalable=no">
				
		<!-- Title -->
		<title><?php echo htmlspecialchars($title, ENT_QUOTES, 'UTF-8'); ?></title>
		
		<!-- Favicon -->
		<link rel="icon" type="image/png" sizes="32x32" href="application/img/browser-icon.png?v=<?php echo $revision; ?>&amp;icon=3">
		<link rel="icon" type="image/png" sizes="192x192" href="application/img/favicon.png?v=<?php echo $revision; ?>&amp;icon=3">
		<link rel="apple-touch-icon" sizes="180x180" href="application/img/apple-touch-icon.png?v=<?php echo $revision; ?>&amp;icon=2">
		
		<!-- 3rd Party CSS -->
		<link rel="stylesheet" href="application/lib/jquery-ui-1.13.2/jquery-ui.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/jquery-scrolling-tabs-2.6.1/jquery.scrolling-tabs.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/bootstrap-5.3.3/css/bootstrap.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/bs5treeview-1.2.0/dist/css/bstreeview.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/open-iconic-1.1.1/font/css/open-iconic-bootstrap.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/openlayers-10.11.0/ol.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/spin.js/spin.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/jquery-color-pick/colorPick.min.css?v=<?php echo $revision; ?>">
		<link rel="stylesheet" href="application/lib/bootstrap-select-1.14.0-beta3/bootstrap-select.min.css?v=<?php echo $revision; ?>">
				
		<!-- Custom CSS -->
		<link rel="stylesheet" href="application/css/styles.css?v=<?php echo $revision; ?>">
		<?php if (isset($_GET["c"]) && $_GET["c"] === "default") { ?>
		<link rel="stylesheet" href="configuration/default/app-style.css">
		<?php } ?>
		
		<!-- Global -->
		<script type="text/javascript">
			var app = new Object();
			app.revision = <?php echo $revision; ?>;
			app.realm = "<?php echo APP_REALM; ?>";
			app.environment = "<?php echo APP_ENVIRONMENT; ?>";
			app.token = new Object();
			app.token.analytics = "<?php echo $analyticsToken; ?>";
		</script>
		
		<!-- 3rd Party JS -->
		<script type="text/javascript" src="application/lib/jquery/jquery-3.7.1.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/jquery-ui-1.13.2/jquery-ui.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/jquery-scrolling-tabs-2.6.1/jquery.scrolling-tabs.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/md5.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/qrcodejs-1.0.0/qrcode.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/moment-with-locales.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/bootstrap-5.3.3/js/bootstrap.bundle.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/bs5treeview-1.2.0/dist/js/bstreeview.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/bootbox-6.0.0/bootbox.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/bootbox-6.0.0/bootbox.locales.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/openlayers-10.11.0/ol.js?v=<?php echo $revision; ?>"></script>
				<script type="text/javascript" src="application/lib/openlayers-10.11.0/ol-full-build-shim.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/ol-mapbox-style-13.10.0/dist/olms.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/proj4js-2.9.2/proj4.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/turf-6.5.0/turf.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/spin.js/spin.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/jquery-color-pick/colorPick.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/bootstrap-input-spinner-2.1.2/src/bootstrap-input-spinner.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/chartjs-4.4.1/chart.umd.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/chartjs-plugin-datalabels-2.2.0/chartjs-plugin-datalabels.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/d3-7.8.5/d3.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/bootstrap-select-1.14.0-beta3/bootstrap-select.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/isdark-1.4.0/isdark-min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/filesaver-2.0.4/dist/FileSaver.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/tinymce-7.4.1/tinymce.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/togeojson-5.8.1/togeojson.umd.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/jszip-3.10.1/jszip.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/shpjs-4.0.4/shp.min.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/lib/shpwrite-0.4.3/shpwrite.js?v=<?php echo $revision; ?>"></script>
		
		<!-- Custom JS -->
		<script type="text/javascript" src="application/inc/common.js?v=<?php echo $revision; ?>"></script>
		<script type="text/javascript" src="application/inc/init.js?v=<?php echo $revision; ?>"></script>
		
		<!-- Convert posted content to JavaScript object -->
		<?php if (!empty(convertPostedContentToJavaScriptObject())) { ?><script type="text/javascript">var post = <?php echo convertPostedContentToJavaScriptObject(); ?>;</script><?php } ?>
		
	</head>
	<body<?php echo $isLandingPage ? ' class="ombc-landing-mode"' : ''; ?>>
		<!-- Header -->
		<nav class="navbar navbar-expand-md navbar-dark fixed-top ombc-header">
			<div class="container-fluid">
				<img id="appImage" class="d-inline-block align-top" src="application/img/header-logo.png" alt="Application logo">
				<a class="navbar-brand" href="#" tabindex=-1>
					<span id="appTitle" class="menu-collapsed<?php echo $isLandingPage ? " ombc-brand-title" : ""; ?>"><?php echo $isLandingPage ? "OpenMap<span class='ombc-brand-accent'>BC</span>" : htmlspecialchars($title, ENT_QUOTES, 'UTF-8'); ?></span>
				</a>
				<div id="headerToolbox" class="ms-auto d-flex flex-nowrap">
					<!-- UberSearch -->
					<form id="frmUberSearch" class="form-inline mt-1 ms-2 me-2" style="display:none;">
						<div class="input-group input-group-sm flex-nowrap">
							<input id="uberSearch" class="form-control" type="text" placeholder="Search" aria-label="Search">
							<button id="uberSearchClearBtn" class="btn btn-secondary" type="button" title="Clear"><span class="oi oi-x"></span></button>
						</div>
					</form>
				
					<!-- Menu -->
					<div id="mainMenu" class="dropdown" style="display:none;">
						<button type="button" class="btn" data-bs-toggle="dropdown" aria-expanded="false">
							<span class="navbar-toggler-icon"></span>
						</button>
						<div id="mainMenuOptions" class="dropdown-menu dropdown-menu-end">
							<!-- Menu items get inserted here -->
						</div>
					</div>
					<div id="notificationCenter" class="dropdown" style="display:none;">
						<button type="button" class="btn position-relative" id="notificationToggle" data-bs-toggle="dropdown" aria-expanded="false">
							<img src="application/img/oi--bell.png" alt="Notifications" style="width: 18px; height: 18px;">
						</button>
						<div id="notificationMenuOptions" class="dropdown-menu dropdown-menu-end">
							<!-- Notification items will be dynamically inserted here -->
						</div>
					</div>
				</div>
			</div>
		</nav>

		<!-- Main -->
		<div class="container-fluid h-100">
			<div id="ombc-content" class="h-100">
			
				<!-- Sidebar -->
				<div id="sidebar" class="sidebar">
					<!-- Sidebar Collapser -->
					<div class="sidebar-collapse-btn">
						<span class="oi oi-x"></span>
					</div>
				
					<!-- Tab Container -->
					<div class="sidebar-tab-container">
						<ul id="sidebar-tab-navs" class="nav nav-tabs sidebar-tabs" role="tablist"></ul>
						<div id="sidebar-tab-content" class="tab-content card"></div>
						<div id="appVersion" class="app-version">OMBC Version 2.3 (<?php echo $revision; ?>)</div>
					</div>
				</div>
				
				<!-- Sidebar Expander -->
				<div id="sidebar-expander" class="sidebar-expander">
					<div class="sidebar-expand-btn">
						<span class="oi oi-media-play"></span>
						<span class="oi oi-media-play"></span>
						<span class="oi oi-media-play"></span>
						<span class="oi oi-media-play"></span>
					</div>
				</div>

				<!-- Content -->
				<div id="content" class="content">
					<!-- Map -->
					<div id="map" class="map"></div>

					<!-- Bottom Bar -->
					<div id="bottom-bar" class="bottom-bar" style="display:none;">
						<div class="bottom-bar-drag-handle"></div>
						<!-- Add bottom bar content here -->
					</div>
					<div id="bottom-bar-expander" class="bottom-bar-expander" style="display:none;">
						<div class="bottom-bar-expand-btn">
							<span class="oi oi-media-play" style="transform: rotate(-90deg); display: inline-block;"></span>
							<span class="oi oi-media-play" style="transform: rotate(-90deg); display: inline-block;"></span>
							<span class="oi oi-media-play" style="transform: rotate(-90deg); display: inline-block;"></span>
							<span class="oi oi-media-play" style="transform: rotate(-90deg); display: inline-block;"></span>
						</div>
					</div>
				</div>
				
			</div>
		</div>

		<!-- Popup (moved outside of main container) -->
		<div id="popup" class="ol-popup">
			<div id="popup-closer" class="ol-popup-closer"><span class="oi oi-x"></span></div>
			<div id="popup-content" class="ol-popup-content"></div>
		</div>
		
	</body>
</html>