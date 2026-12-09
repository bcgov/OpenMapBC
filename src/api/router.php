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
/**
 * Function: anonymous GET /proxy handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /proxy requests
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
/**
 * Function: anonymous GET /sm/session handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /sm/session requests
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
/**
 * Function: anonymous POST /analytics handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /analytics requests
 */
$restApi->post("/analytics", function($request){
	$analytics = new analytics(APP_REALM);
	$analytics->recordEvents($request->rawPostData);
});
/**
 * Function: anonymous GET /analytics/token handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /analytics/token requests
 */
$restApi->get("/analytics/token", function($request){
	$analytics = new analytics(APP_REALM);	
	$analytics->respondWithToken();
});

/**
 * -------------------------
 * ROUTE: /notifications
 * -------------------------
 */
/**
 * Function: anonymous GET /notifications handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /notifications requests
 */
$restApi->get("/notifications", function($request){
	(new notification(APP_REALM))->respondWithJson();
});

/**
 * -------------------------
 * ROUTE: /registered-applications.json
 * -------------------------
 */
/**
 * Function: anonymous GET /registered-applications.json handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /registered-applications.json requests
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
/**
 * Function: anonymous GET /application-status/{config} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /application-status/{config} requests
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
/**
 * Function: anonymous GET /url/{endpoint_key} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /url/{endpoint_key} requests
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
/**
 * Function: anonymous GET /configuration/{app_name}/{resource_path} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /configuration/{app_name}/{resource_path} requests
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
/**
 * Function: anonymous GET /admin/whoami handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/whoami requests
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
/**
 * Function: anonymous GET /admin/app-realms handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/app-realms requests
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
/**
 * Function: anonymous GET /admin/notifications handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/notifications requests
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

/**
 * Function: anonymous POST /admin/notifications handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/notifications requests
 */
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

/**
 * Function: anonymous PUT /admin/notifications/{id} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle PUT /admin/notifications/{id} requests
 */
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
/**
 * Function: anonymous GET /admin/analytics/apps handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/analytics/apps requests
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
/**
 * Function: anonymous GET /admin/analytics/{name} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/analytics/{name} requests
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
/**
 * Function: anonymous GET /admin/configuration/apps handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/configuration/apps requests
 */
$restApi->get("/admin/configuration/apps", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	$configurationSync = new configurationResourceManagement($appRealm, "", $actorUsername, $userType);
	$configurationSync->listApps();
});

/**
 * Function: anonymous POST /admin/configuration/apps handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/configuration/apps requests
 */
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

/**
 * Function: anonymous DELETE /admin/configuration/{app_name} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle DELETE /admin/configuration/{app_name} requests
 */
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
/**
 * Function: anonymous GET /admin/configuration/{app_name}/resources handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/configuration/{app_name}/resources requests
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

/**
 * Function: anonymous POST /admin/configuration/{app_name}/resources handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/configuration/{app_name}/resources requests
 */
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
/**
 * Function: anonymous POST /admin/configuration/{app_name}/activate handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/configuration/{app_name}/activate requests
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

/**
 * Function: anonymous POST /admin/configuration/{app_name}/delete-version handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/configuration/{app_name}/delete-version requests
 */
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

/**
 * Function: anonymous GET /admin/configuration/{app_name}/resource handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/configuration/{app_name}/resource requests
 */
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

/**
 * Function: anonymous PUT /admin/configuration/{app_name}/resource handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle PUT /admin/configuration/{app_name}/resource requests
 */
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
/**
 * Function: anonymous GET /admin/users handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/users requests
 */
$restApi->get("/admin/users", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new userManagement())->listUsers();
});

/**
 * Function: anonymous POST /admin/users handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/users requests
 */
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

/**
 * Function: anonymous DELETE /admin/users/{username} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle DELETE /admin/users/{username} requests
 */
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
/**
 * Function: anonymous GET /admin/environment-urls handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/environment-urls requests
 */
$restApi->get("/admin/environment-urls", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentUrlManagement())->listUrls();
});
/**
 * Function: anonymous POST /admin/environment-urls handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/environment-urls requests
 */
$restApi->post("/admin/environment-urls", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new environmentUrlManagement())->createUrl(
		isset($payload->endpointKey) ? $payload->endpointKey : "",
		isset($payload->targetUrl) ? $payload->targetUrl : ""
	);
});
/**
 * Function: anonymous PUT /admin/environment-urls/{endpoint_key} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle PUT /admin/environment-urls/{endpoint_key} requests
 */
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
/**
 * Function: anonymous DELETE /admin/environment-urls/{endpoint_key} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle DELETE /admin/environment-urls/{endpoint_key} requests
 */
$restApi->delete("/admin/environment-urls/{endpoint_key}", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentUrlManagement())->deleteUrl($request->getRouteParameter("endpoint_key", "STRING"));
});

/**
 * -------------------------
 * ROUTE: /admin/environment-keys
 * -------------------------
 */
/**
 * Function: anonymous GET /admin/environment-keys handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/environment-keys requests
 */
$restApi->get("/admin/environment-keys", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentKeyManagement())->listKeys();
});
/**
 * Function: anonymous POST /admin/environment-keys handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/environment-keys requests
 */
$restApi->post("/admin/environment-keys", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	(new environmentKeyManagement())->createKey(
		isset($payload->apiKeyName) ? $payload->apiKeyName : "",
		isset($payload->apiKeyValue) ? $payload->apiKeyValue : null
	);
});
/**
 * Function: anonymous PUT /admin/environment-keys/{key_name} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle PUT /admin/environment-keys/{key_name} requests
 */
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
/**
 * Function: anonymous DELETE /admin/environment-keys/{key_name} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle DELETE /admin/environment-keys/{key_name} requests
 */
$restApi->delete("/admin/environment-keys/{key_name}", function($request){
	(new authorization())->isAdministratorRequest("OpenMapBC Admin");

	(new environmentKeyManagement())->deleteKey($request->getRouteParameter("key_name", "STRING"));
});
/**
 * Function: anonymous GET /key/{key_name} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /key/{key_name} requests
 */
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
/**
 * Function: anonymous GET /admin/lookups/dashboard handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/lookups/dashboard requests
 */
$restApi->get("/admin/lookups/dashboard", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	(new dashboardLookups())->listDashboardLookups();
});

/**
 * Function: anonymous GET /admin/registered-applications handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/registered-applications requests
 */
$restApi->get("/admin/registered-applications", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	(new registeredApplicationManagement($appRealm))->listApplications($actorUsername, $userType);
});
/**
 * Function: anonymous POST /admin/registered-applications handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/registered-applications requests
 */
$restApi->post("/admin/registered-applications", function($request){
	$userId = null;
	$userType = null;
	$actorUsername = (new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);

	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");

	$appRealm = (new userManagement())->requireAppRealm($userId, $request->getUrlQueryParameter("realm"));
	(new registeredApplicationManagement($appRealm))->saveApplication($payload, $actorUsername, $userType);
});

/**
 * Function: anonymous GET /admin/proxy-configs handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle GET /admin/proxy-configs requests
 */
$restApi->get("/admin/proxy-configs", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->listConfigs();
});
/**
 * Function: anonymous POST /admin/proxy-configs handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle POST /admin/proxy-configs requests
 */
$restApi->post("/admin/proxy-configs", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->createConfig($payload);
});
/**
 * Function: anonymous PUT /admin/proxy-configs/{id} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle PUT /admin/proxy-configs/{id} requests
 */
$restApi->put("/admin/proxy-configs/{id}", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	$payload = json_decode((string)$request->rawPostData);
	if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload)) exitWithError(400, "Invalid request body");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->updateConfig($request->getRouteParameter("id", "STRING"), $payload);
});
/**
 * Function: anonymous DELETE /admin/proxy-configs/{id} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle DELETE /admin/proxy-configs/{id} requests
 */
$restApi->delete("/admin/proxy-configs/{id}", function($request){
	$userId = null;
	$userType = null;
	(new authorization())->isAuthenticatedRequest("OpenMapBC Admin", $userId, $userType);
	if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
	(new proxyConfigManagement($userId, $request->getUrlQueryParameter("realm")))->deleteConfig($request->getRouteParameter("id", "STRING"));
});

/**
 * Function: anonymous PUT /admin/users/{username} handler
 * @param (restApi) $request
 * @return () nothing
 * Function to handle PUT /admin/users/{username} requests
 */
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