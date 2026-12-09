<?php
/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 *
 *          File: router.php
 *       Creator: Volker Schunicht
 *		 Purpose: Act as a rest api front end to route requests.
 *         Notes: Requires apache mod_rewrite and the below apache configuration:
 *                  
 * 				  # Route both /api/... and /configuration/... to the same PHP router
 * 				  RewriteEngine On
 * 				  RewriteRule ^(.*?/)?api/router\.php$ - [L,NC]
 * 				  RewriteRule ^(.*?/)?(api|configuration)(/.*)?$ $1api/router.php [QSA,L,NC]
 * 
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

// Common functions include
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "common.php"]));

// Common class object includes
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.database.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.analytics.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.configuration-resource.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.logger.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.notification.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.proxy.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.registered-applications.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.url.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.key.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.rest-api.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.siteminder.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "common", "class.view.php"]));

// Admin class object includes
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.authorization.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.admin-token.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.configuration-resource-management.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.user-management.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.registered-application-management.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.environment-url-management.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.environment-key-management.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.proxy-config-management.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.dashboard-lookups.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.notification-management.php"]));
include(implode(DIRECTORY_SEPARATOR,[__DIR__, "app", "admin", "class.analytics-management.php"]));

// Start the PHP session
session_start();

// Configuration include (pulled from the apache config file)
$configFile = getenv("OMBC_CONFIG_FILE");
if ($configFile !== false && file_exists($configFile)) {
	include($configFile);
} else {
	exit("Configuration file not found!");
}

// Instantiate the Logger
$log = new logger("ombc");

// Instantiate the Rest API 
$restApi = new restApi(array("/api/", "/configuration/"));

// If the request method is OPTIONS, exit with success (which simply 
// returns the headers set in the apache config).
if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") exitWithSuccess(); 

/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 *
 *                             APPLICATION ROUTES
 *
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

/**
 * -------------------------
 * ROUTE: /proxy
 * -------------------------
 */
$restApi->get("/proxy", function($request){
	$src = $request->getUrlQueryParameter("src");
	$proxy = new proxy(APP_REALM, $src);
	$proxy->returnContent();
});

/**
 * -------------------------
 * ROUTE: /sm/session
 * -------------------------
 */
$restApi->get("/sm/session", function($request){
	$siteminder = new siteMinder();
	$siteminder->respondWithJson();
});

/**
 * -------------------------
 * ROUTE: /analytics
 * -------------------------
 */
$restApi->post("/analytics", function($request){
	$analytics = new analytics(APP_REALM);
	$analytics->recordEvents($request->rawPostData);
});
$restApi->get("/analytics/token", function($request){
	$analytics = new analytics(APP_REALM);	
	$analytics->respondWithToken();
});

/**
 * -------------------------
 * ROUTE: /notifications
 * -------------------------
 */
$restApi->get("/notifications", function($request){
	(new notification(APP_REALM))->respondWithJson();
});

/**
 * -------------------------
 * ROUTE: /registered-applications.json
 * -------------------------
 */
$restApi->get("/registered-applications.json", function($request){
	$registeredApplications = new registeredApplications(APP_REALM);
	$registeredApplications->respondWithJson();
});

/**
 * -------------------------
 * ROUTE: /application-status/{config}
 * -------------------------
 */
$restApi->get("/application-status/{config}", function($request){
	$config = $request->getRouteParameter("config", "STRING");
	$registeredApplications = new registeredApplications(APP_REALM);
	$registeredApplications->respondWithStatus($config);
});

/**
 * -------------------------
 * ROUTE: /url/{endpoint_key}
 * -------------------------
 */
$restApi->get("/url/{endpoint_key}", function($request){
	$endpointKey = $request->getRouteParameter("endpoint_key", "STRING");
	$url = new url($endpointKey);
	$url->respondWithJson();
});

/**
 * -------------------------
 * ROUTE: /configuration/{app_name}/{resource_path}
 * -------------------------
 */
$restApi->get("/configuration/{app_name}/{resource_path}", function($request){
	$appName = $request->getRouteParameter("app_name", "STRING");
	$resourcePath = $request->getRouteParameter("resource_path", "STRING");
	$configurationResource = new configurationResource(APP_REALM, $appName, $resourcePath);
	$configurationResource->respondWithResource();
});

/**
 * ##############################################################################
 * ------------------------------------------------------------------------------
 *
 *                           ADMIN DASHBOARD ROUTES
 *
 * ------------------------------------------------------------------------------
 * ##############################################################################
 */

/**
 * -------------------------
 * ROUTE: /admin/whoami
 * -------------------------
 */
$restApi->get("/admin/whoami", function($request){
	$userId = null;
	$userType = null;
	$username = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	$token = adminToken::issue($userId, $username);
	exitWithJson(array("username" => $username, "userType" => $userType, "token" => $token, "expiresInSeconds" => adminToken::ttlSeconds()));
});

/**
 * -------------------------
 * ROUTE: /admin/app-realms
 * -------------------------
 */
$restApi->get("/admin/app-realms", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	$realms = (new userManagement())->getAllowedAppRealms($userId);
	exitWithJson(array("realms" => $realms, "defaultRealm" => in_array(APP_REALM, $realms, true) ? APP_REALM : (isset($realms[0]) ? $realms[0] : null)));
});

/**
 * -------------------------
 * ROUTE: /admin/notifications
 * -------------------------
 */
$restApi->get("/admin/notifications", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	$users = new userManagement();
	$requestedRealm = $request->getUrlQueryParameter("realm");
	$realms = $requestedRealm === null ? $users->getAllowedAppRealms($userId) : array($users->requireAppRealm($userId, $requestedRealm));
	$records = array();
	foreach ($realms as $realm) {
		$records = array_merge($records, (new notification($realm))->getRecords(true));
	}
	exitWithJson(array("notifications" => $records), null, true);
});
$restApi->post("/admin/notifications", function($request){
	$userId = null;
	$userType = null;
	$actor = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	$realm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");
	(new notificationManagement())->saveNotification(null, $realm, $payload, $actor);
});
$restApi->put("/admin/notifications/{id}", function($request){
	$userId = null;
	$userType = null;
	$actor = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	$realm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");
	if (property_exists($payload, "realm") && !is_string($payload->realm)) exitWithError(400, "Notification realm must be a string");
	$targetRealm = property_exists($payload, "realm") ? (new userManagement())->requireAppRealm($userId, $payload->realm) : $realm;
	(new notificationManagement())->saveNotification($request->getRouteParameter("id", "STRING"), $realm, $payload, $actor, $targetRealm);
});

/**
 * -------------------------
 * ROUTE: /admin/analytics/apps
 * -------------------------
 */
$restApi->get("/admin/analytics/apps", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	$analytics = new analyticsManagement();
	$analytics->listApplications($analytics->resolveRealms($userId, $request->getUrlQueryParameter("realm")), $actorUsername, $userType);
});

/**
 * -------------------------
 * ROUTE: /admin/analytics/{name}
 * -------------------------
 */
$restApi->get("/admin/analytics/{name}", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	$analytics = new analyticsManagement();
	$realms = $analytics->resolveRealms($userId, $request->getUrlQueryParameter("realm"));
	$analytics->respondWithView($request->getRouteParameter("name", "STRING"), $realms, $request->offset, $request->limit, $actorUsername, $userType,
		$request->getUrlQueryParameter("startDate"), $request->getUrlQueryParameter("endDate"));
});

/**
 * -------------------------
 * ROUTE: /admin/configuration/apps
 * -------------------------
 */
$restApi->get("/admin/configuration/apps", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, "", $actorUsername, $userType);
	$configurationSync->listApps();
});
$restApi->post("/admin/configuration/apps", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, "", $actorUsername, $userType);
	$configurationSync->createApplication(
		isset($payload->appName) ? $payload->appName : "",
		isset($payload->appConfig) ? $payload->appConfig : null,
		isset($payload->displayName) ? $payload->displayName : ""
	);
});
$restApi->delete("/admin/configuration/{app_name}", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	$appName = $request->getRouteParameter("app_name", "STRING");
	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, $appName, $actorUsername, $userType);
	$configurationSync->deleteApplication();
});

/**
 * -------------------------
 * ROUTE: /admin/configuration/{app_name}/resources
 * -------------------------
 */
$restApi->get("/admin/configuration/{app_name}/resources", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$appName = $request->getRouteParameter("app_name", "STRING");
	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, $appName, $actorUsername, $userType);
	$configurationSync->listResources();
});
$restApi->post("/admin/configuration/{app_name}/resources", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$appName = $request->getRouteParameter("app_name", "STRING");
	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, $appName, $actorUsername, $userType);
	$configurationSync->uploadResources(isset($_FILES["files"]) ? $_FILES["files"] : null, isset($_POST["paths"]) ? $_POST["paths"] : "");
});

/**
 * -------------------------
 * ROUTE: /admin/configuration/{app_name}/activate
 * -------------------------
 */
$restApi->post("/admin/configuration/{app_name}/activate", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	$appName = $request->getRouteParameter("app_name", "STRING");
	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, $appName, $actorUsername, $userType);
	$configurationSync->activateVersion(
		isset($payload->path) ? $payload->path : "",
		isset($payload->version) ? $payload->version : 0
	);
});
$restApi->post("/admin/configuration/{app_name}/delete-version", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	$appName = $request->getRouteParameter("app_name", "STRING");
	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, $appName, $actorUsername, $userType);
	$configurationSync->deleteInactiveVersion(
		isset($payload->path) ? $payload->path : "",
		isset($payload->version) ? $payload->version : 0
	);
});
$restApi->get("/admin/configuration/{app_name}/resource", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$appName = $request->getRouteParameter("app_name", "STRING");
	$path = $request->getUrlQueryParameter("path");
	$version = $request->getUrlQueryParameter("version");
	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, $appName, $actorUsername, $userType);
	$configurationSync->getActiveResourceContent($path, $version);
});
$restApi->put("/admin/configuration/{app_name}/resource", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	$appName = $request->getRouteParameter("app_name", "STRING");
	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, $appName, $actorUsername, $userType);
	$configurationSync->updateResource(
		isset($payload->path) ? $payload->path : "",
		isset($payload->content) ? $payload->content : null
	);
});

/**
 * -------------------------
 * ROUTE: /admin/users
 * -------------------------
 */
$restApi->get("/admin/users", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new userManagement())->listUsers();
});
$restApi->post("/admin/users", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new userManagement())->createUser(
		isset($payload->username) ? $payload->username : "",
		isset($payload->userType) ? $payload->userType : "",
		isset($payload->userEmail) ? $payload->userEmail : "",
		isset($payload->password) ? $payload->password : "",
		isset($payload->confirmPassword) ? $payload->confirmPassword : "",
		property_exists($payload, "allowedAppRealms") ? $payload->allowedAppRealms : ""
	);
});
$restApi->delete("/admin/users/{username}", function($request){
	$actorUsername = (new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new userManagement())->deleteUser(
		$request->getRouteParameter("username", "STRING"),
		$actorUsername
	);
});

/**
 * -------------------------
 * ROUTE: /admin/environment-urls
 * -------------------------
 */
$restApi->get("/admin/environment-urls", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentUrlManagement())->listUrls();
});
$restApi->post("/admin/environment-urls", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new environmentUrlManagement())->createUrl(
		isset($payload->endpointKey) ? $payload->endpointKey : "",
		isset($payload->targetUrl) ? $payload->targetUrl : ""
	);
});
$restApi->put("/admin/environment-urls/{endpoint_key}", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new environmentUrlManagement())->updateUrl(
		$request->getRouteParameter("endpoint_key", "STRING"),
		isset($payload->endpointKey) ? $payload->endpointKey : "",
		isset($payload->targetUrl) ? $payload->targetUrl : ""
	);
});
$restApi->delete("/admin/environment-urls/{endpoint_key}", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentUrlManagement())->deleteUrl($request->getRouteParameter("endpoint_key", "STRING"));
});

/**
 * -------------------------
 * ROUTE: /admin/environment-keys
 * -------------------------
 */
$restApi->get("/admin/environment-keys", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentKeyManagement())->listKeys();
});
$restApi->post("/admin/environment-keys", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new environmentKeyManagement())->createKey(
		isset($payload->apiKeyName) ? $payload->apiKeyName : "",
		isset($payload->apiKeyValue) ? $payload->apiKeyValue : null
	);
});
$restApi->put("/admin/environment-keys/{key_name}", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new environmentKeyManagement())->updateKey(
		$request->getRouteParameter("key_name", "STRING"),
		isset($payload->apiKeyName) ? $payload->apiKeyName : "",
		isset($payload->apiKeyValue) ? $payload->apiKeyValue : null
	);
});
$restApi->delete("/admin/environment-keys/{key_name}", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentKeyManagement())->deleteKey($request->getRouteParameter("key_name", "STRING"));
});
$restApi->get("/key/{key_name}", function($request){
	$keyName = $request->getRouteParameter("key_name", "STRING");
	$key = new keyUrl($keyName);
	$key->respondWithJson();
});

/**
 * -------------------------
 * ROUTE: /admin/registered-applications
 * -------------------------
 */
$restApi->get("/admin/lookups/dashboard", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	(new dashboardLookups())->listDashboardLookups();
});
$restApi->get("/admin/registered-applications", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	(new registeredApplicationManagement($appRealm))->listApplications($actorUsername, $userType);
});
$restApi->post("/admin/registered-applications", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	(new registeredApplicationManagement($appRealm))->saveApplication($payload, $actorUsername, $userType);
});
$restApi->get("/admin/proxy-configs", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->listConfigs();
});
$restApi->post("/admin/proxy-configs", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->createConfig($payload);
});
$restApi->put("/admin/proxy-configs/{id}", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->updateConfig($request->getRouteParameter("id", "STRING"), $payload);
});
$restApi->delete("/admin/proxy-configs/{id}", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->deleteConfig($request->getRouteParameter("id", "STRING"));
});
$restApi->put("/admin/users/{username}", function($request){
	$actorUsername = (new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new userManagement())->updateUser(
		$request->getRouteParameter("username", "STRING"),
		!empty($payload->enabled),
		isset($payload->userType) ? $payload->userType : "",
		isset($payload->userEmail) ? $payload->userEmail : "",
		isset($payload->password) ? $payload->password : "",
		isset($payload->confirmPassword) ? $payload->confirmPassword : "",
		$actorUsername,
		property_exists($payload, "allowedAppRealms") ? $payload->allowedAppRealms : null
	);
});

/**
 * -------------------------
 * Catch all bad requests as errors
 * -------------------------
 */
exitWithError(400);

?>