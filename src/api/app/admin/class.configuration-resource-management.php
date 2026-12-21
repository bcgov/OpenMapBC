<?php
class configurationResourceManagement {
	/**
	 * Class variables
	 */	
	private $dbRW;
	private $appRealm;
	private $appName;
	private $actorUsername;
	private $actorUserType;

	/**
	 * Function: __construct
	 * @param (string) $appRealm
	 * @param (string) $appName
	 * @param (string|null) $actorUsername
	 * @param (string|null) $actorUserType
	 * @return () nothing
	 * Constructor that validates the application context and opens the writable database connection
	 */
	function __construct($appRealm, $appName, $actorUsername = null, $actorUserType = null) {
		$this->appRealm = trim((string)$appRealm);
		$this->appName = trim(str_replace("\\", "/", (string)$appName), "/");
		$this->actorUsername = ($actorUsername !== null && $actorUsername !== "") ? (string)$actorUsername : null;
		$this->actorUserType = ($actorUserType !== null && $actorUserType !== "") ? (string)$actorUserType : null;

		if ($this->appRealm === "") exitWithError(500, "APP_REALM is not configured");
		if (strpos($this->appRealm, "..") !== false) exitWithError(400, "Invalid app realm");
		if ($this->appName === "." || strpos($this->appName, "..") !== false || strpos($this->appName, "/") !== false) exitWithError(400, "Invalid app name");

		$this->dbRW = new database("RW");
	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor that closes the database connection
	 */
	function __destruct() {
		if ($this->dbRW) $this->dbRW->disconnect();
	}

	/**
	 * Function: assertResourcePathAccess
	 * @param (string) $path
	 * @param (boolean) $allowNew
	 * @param (integer|null) $targetVersion
	 * @return () nothing
	 * Function to assert that the actor has access to the specified resource path.
	 * Require ownership of every affected resource version. A new path may only
	 * be added by the owner of the application's registration.
	 * Throws an error and terminates execution if access is denied.
	 */
	private function assertResourcePathAccess($path, $allowNew = false, $targetVersion = null) {
		if ($this->actorUserType !== "Regular") return;
		$sql = "SELECT VERSION, IS_ACTIVE, CASE WHEN OWNED_BY = ? THEN 1 ELSE 0 END AS IS_OWNER FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? ORDER BY VERSION DESC, RESOURCE_ID DESC";
		$result = $this->dbRW->query($sql, array($this->actorUsername, $this->appRealm, $this->appName, $path));
		$hasVersions = false;
		$denied = false;
		while ($row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			$affected = (int)$row["IS_ACTIVE"] === 1 || ($targetVersion !== null ? (int)$row["VERSION"] === $targetVersion : !$hasVersions);
			if ($affected && (int)$row["IS_OWNER"] !== 1) $denied = true;
			$hasVersions = true;
		}
		sqlsrv_free_stmt($result);
		if ($hasVersions) {
			if ($denied) exitWithError(403, "Resource versions have another owner");
			return;
		}
		if (!$allowNew) exitWithError(404, "Resource not found");
		$sql = "SELECT TOP 1 REGISTERED_APPLICATION_ID FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND CONFIG_NAME = ? AND OWNED_BY = ?";
		$result = $this->dbRW->query($sql, array($this->appRealm, $this->appName, $this->actorUsername));
		$row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		if (!is_array($row)) exitWithError(403, "Only the application owner can add resources");
	}

	/**
	 * Function: assertApplicationDeletionAccess
	 * @param () none
	 * @return () nothing
	 * Function to assert that the actor has access to delete the application.
	 * Throws an error and terminates execution if access is denied.
	 */
	private function assertApplicationDeletionAccess() {
		if ($this->actorUserType !== "Regular") return;
		$sql = "SELECT CASE WHEN EXISTS (SELECT 1 FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND (OWNED_BY IS NULL OR OWNED_BY <> ?)) OR EXISTS (SELECT 1 FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND CONFIG_NAME = ? AND (OWNED_BY IS NULL OR OWNED_BY <> ?)) THEN 1 ELSE 0 END AS DENIED";
		$result = $this->dbRW->query($sql, array($this->appRealm, $this->appName, $this->actorUsername, $this->appRealm, $this->appName, $this->actorUsername));
		$row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		if (!is_array($row)) exitWithError(500, "Could not check application ownership");
		if ((int)$row["DENIED"] !== 0) exitWithError(403, "Cannot delete an application containing records owned by another user");
	}

	/**
	 * Function: beginWrite
	 * @param () none
	 * @return () nothing
	 * Function to begin a serializable transaction for write operations.
	 */
	private function beginWrite() {
		$this->dbRW->beginSerializableTransaction();
	}

	/**
	 * Function: commitWrite
	 * @param () none
	 * @return () nothing
	 * Function to commit the current write transaction.
	 */
	private function commitWrite() {
		$this->dbRW->commitTransaction();
	}

	/**
	 * Function: validateResourcePath
	 * @param (string) $path
	 * @return (string) normalized resource path
	 * Function to normalize a resource path and reject invalid or unsafe path segments
	 */
	private function validateResourcePath($path) {
		if (!is_string($path)) exitWithError(400, "Invalid resource path");
		$path = trim(str_replace("\\", "/", $path), "/");
		if ($path === "" || strlen($path) > 512 || strpos($path, "\0") !== false) exitWithError(400, "Invalid resource path");
		foreach (explode("/", $path) as $pathPart) {
			if ($pathPart === "" || $pathPart === "." || $pathPart === ".." || strpos($pathPart, ":") !== false) exitWithError(400, "Invalid resource path");
		}
		return $path;
	}

	/**
	 * Function: toUtcIsoString
	 * @param (DateTime|string|null) $value
	 * @return (string|null) UTC ISO 8601 timestamp or the original unparseable string
	 * Function to convert a database timestamp to an ISO 8601 string
	 */
	private function toUtcIsoString($value) {
		if ($value instanceof DateTime) $value = $value->format("Y-m-d H:i:s.u");
		if (is_string($value) && trim($value) !== "") {
			try {
				return (new DateTime($value, new DateTimeZone("UTC")))->format("c");
			} catch (Exception $e) {
				return $value;
			}
		}
		return null;
	}

	/**
	 * Function: listApps
	 * @param () none
	 * @return () nothing
	 * Function to return applications with owners, update timestamps, storage, and registration status
	 */
	function listApps() {
		$sql = "SELECT R.CONFIG_NAME, MAX(R.UPDATED_ON) AS LAST_UPDATED_ON, COUNT(DISTINCT CASE WHEN R.IS_ACTIVE = 1 THEN R.PATH END) AS ACTIVE_RESOURCE_COUNT, CASE WHEN COUNT(DISTINCT R.OWNED_BY) = 1 AND COUNT(R.OWNED_BY) = COUNT(*) THEN MIN(R.OWNED_BY) ELSE NULL END AS OWNER FROM RESOURCE R WHERE R.APP_REALM = ?";
		$params = array($this->appRealm);
		if ($this->actorUserType === "Regular") {
			$sql .= " AND R.OWNED_BY = ?";
			$params[] = $this->actorUsername;
		}
		$sql .= " GROUP BY R.APP_REALM, R.CONFIG_NAME ORDER BY R.CONFIG_NAME ASC";
		$result = $this->dbRW->query($sql, $params);
		$appsByName = array();
		while ($row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			if (!isset($row["CONFIG_NAME"])) continue;
			$appName = (string)$row["CONFIG_NAME"];
			$appsByName[$appName] = array(
				"appName" => $appName,
				"owner" => isset($row["OWNER"]) ? (string)$row["OWNER"] : null,
				"lastUpdatedOn" => isset($row["LAST_UPDATED_ON"]) ? $this->toUtcIsoString($row["LAST_UPDATED_ON"]) : null,
				"databaseStorage" => true,
				"databaseResourceCount" => (int)$row["ACTIVE_RESOURCE_COUNT"],
				"registered" => $this->actorUserType === "Regular" ? null : false
			);
		}
		sqlsrv_free_stmt($result);

		$sql = "SELECT CONFIG_NAME, OWNED_BY, UPDATED_ON FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ?";
		$params = array($this->appRealm);
		if ($this->actorUserType === "Regular") {
			$sql .= " AND OWNED_BY = ?";
			$params[] = $this->actorUsername;
		}
		$result = $this->dbRW->query($sql, $params);
		while ($row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			$appName = (string)$row["CONFIG_NAME"];
			if (!isset($appsByName[$appName])) {
				$appsByName[$appName] = array(
					"appName" => $appName,
					"owner" => isset($row["OWNED_BY"]) ? (string)$row["OWNED_BY"] : null,
					"lastUpdatedOn" => isset($row["UPDATED_ON"]) ? $this->toUtcIsoString($row["UPDATED_ON"]) : null,
					"databaseStorage" => $this->actorUserType === "Regular" ? null : false,
					"databaseResourceCount" => $this->actorUserType === "Regular" ? null : 0,
					"registered" => true
				);
			}
			$appsByName[$appName]["registered"] = true;
			$appsByName[$appName]["ownsRegistration"] = true;
		}
		sqlsrv_free_stmt($result);

		if ($this->actorUserType === "Regular") {
			$sql = "SELECT CONFIG_NAME, CASE WHEN IS_ACTIVE = 1 THEN 1 ELSE 0 END AS OTHER_ACTIVE_RESOURCE FROM RESOURCE WHERE APP_REALM = ? AND (OWNED_BY IS NULL OR OWNED_BY <> ?) UNION SELECT CONFIG_NAME, 0 AS OTHER_ACTIVE_RESOURCE FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND (OWNED_BY IS NULL OR OWNED_BY <> ?)";
			$result = $this->dbRW->query($sql, array($this->appRealm, $this->actorUsername, $this->appRealm, $this->actorUsername));
			while ($row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
				$appName = (string)$row["CONFIG_NAME"];
				if (!isset($appsByName[$appName])) continue;
				$appsByName[$appName]["hasOtherOwners"] = true;
				if ((int)$row["OTHER_ACTIVE_RESOURCE"] === 1) $appsByName[$appName]["databaseResourceCount"] = null;
			}
			sqlsrv_free_stmt($result);
			foreach ($appsByName as &$app) {
				$app["canDelete"] = empty($app["hasOtherOwners"]);
				$app["canEditRegistration"] = !empty($app["ownsRegistration"]) || empty($app["hasOtherOwners"]);
				if (empty($app["hasOtherOwners"])) {
					if ($app["databaseStorage"] === null) {
						$app["databaseStorage"] = false;
						$app["databaseResourceCount"] = 0;
					}
					if ($app["registered"] === null) $app["registered"] = false;
				}
				unset($app["ownsRegistration"], $app["hasOtherOwners"]);
			}
			unset($app);
		} else {
			foreach ($appsByName as &$app) unset($app["ownsRegistration"]);
			unset($app);
		}

		foreach ($appsByName as &$app) {
			$app["diskStorage"] = $this->appRealm === APP_REALM ? false : null;
			$app["diskResourceCount"] = $this->appRealm === APP_REALM ? 0 : null;
		}
		unset($app);

		// Disk configurations belong to the realm served by this deployment; do not
		// include them when an admin is viewing another realm's database applications.
		if ($this->appRealm === APP_REALM) {
			$configurationRoot = realpath(__DIR__ . DIRECTORY_SEPARATOR . ".." . DIRECTORY_SEPARATOR . ".." . DIRECTORY_SEPARATOR . ".." . DIRECTORY_SEPARATOR . "configuration");
			if ($configurationRoot === false || !is_dir($configurationRoot)) exitWithError(500, "Configuration directory not found");
			$configurationEntries = scandir($configurationRoot);
			if ($configurationEntries === false) exitWithError(500, "Could not list configuration directory");
			foreach ($configurationEntries as $entry) {
				if (!preg_match('/\A[A-Za-z0-9_-]{1,100}\z/', $entry)) continue;
				$diskAppPath = $configurationRoot . DIRECTORY_SEPARATOR . $entry;
				if (is_link($diskAppPath) || !is_dir($diskAppPath)) continue;
				if (!isset($appsByName[$entry]) && $this->actorUserType === "Regular") continue;
				$diskResourceCount = 0;
				try {
					$files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($diskAppPath, FilesystemIterator::SKIP_DOTS));
					foreach ($files as $file) {
						if (!$file->isLink() && $file->isFile()) $diskResourceCount++;
					}
				} catch (UnexpectedValueException $e) {
					exitWithError(500, "Could not count configuration files for " . $entry);
				}
				if (isset($appsByName[$entry])) {
					$appsByName[$entry]["diskStorage"] = true;
					$appsByName[$entry]["diskResourceCount"] = $diskResourceCount;
				} elseif ($this->actorUserType !== "Regular") {
					$appsByName[$entry] = array(
						"appName" => $entry,
						"owner" => null,
						"lastUpdatedOn" => null,
						"diskStorage" => true,
						"diskResourceCount" => $diskResourceCount,
						"databaseStorage" => false,
						"databaseResourceCount" => 0,
						"registered" => false
					);
				}
			}
		}
		foreach ($appsByName as &$app) {
			$locations = array();
			if ($app["diskStorage"] === true) $locations[] = "Disk";
			if ($app["databaseStorage"] === true) $locations[] = "Database";
			$app["location"] = implode(" and ", $locations);
		}
		unset($app);
		$apps = array_values($appsByName);
		/**
		 * Function: anonymous application comparison callback
		 * @param (array) $left
		 * @param (array) $right
		 * @return (integer) comparison result
		 * Function to compare application names without case sensitivity
		 */
		usort($apps, function($left, $right) {
			return strcasecmp($left["appName"], $right["appName"]);
		});
		exitWithJson(array("appRealm" => $this->appRealm, "apps" => $apps));
	}

	/**
	 * Function: createApplication
	 * @param (string) $appName
	 * @param (string|null) $customAppConfig
	 * @param (string) $displayName
	 * @return () nothing
	 * Function to create an enabled application with default template resources and registration metadata in this realm
	 */
	function createApplication($appName, $customAppConfig = null, $displayName = "") {
		if (!is_string($appName)) exitWithError(400, "Invalid application acronym (alias)");
		$appName = trim($appName);
		if (!preg_match('/\A(?=(?:[^A-Za-z]*[A-Za-z]){3})[A-Za-z0-9_-]{3,100}\z/', $appName)) {
			exitWithError(400, "Application acronym (alias) must contain at least 3 letters and use only letters, numbers, underscores, or hyphens");
		}
		if (!is_string($displayName)) exitWithError(400, "Invalid application name");
		$displayName = trim($displayName);
		$nameLength = preg_match_all('/./us', $displayName);
		$supplementaryCharacters = preg_match_all('/[\x{10000}-\x{10FFFF}]/u', $displayName);
		if ($nameLength === false || $supplementaryCharacters === false || $nameLength === 0 || $nameLength + $supplementaryCharacters > 255) {
			exitWithError(400, "Application name is required and must be at most 255 characters");
		}
		if ($customAppConfig !== null && (!is_string($customAppConfig) || strlen($customAppConfig) > 2097152)) {
			exitWithError(400, "Invalid custom application configuration");
		}
		// Escape the titles without surrounding quotes so they can be spliced into the template's quoted
		// JS strings: control characters are removed and backslashes doubled to keep the string literal
		// intact, then HTML-sensitive characters (including both quote types) are entity encoded.
		$desktopTitle = htmlspecialchars(str_replace("\\", "\\\\", preg_replace('/[\x00-\x1F\x7F]/u', " ", $displayName)), ENT_QUOTES, "UTF-8");
		$mobileTitle = htmlspecialchars($appName, ENT_QUOTES, "UTF-8");
		if ($desktopTitle === "" || $mobileTitle === "") exitWithError(400, "Could not encode application titles");

		$this->beginWrite();
		// Check both tables so an incomplete prior creation cannot be overwritten.
		$existingSql = "SELECT TOP 1 RESOURCE_ID FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ?";
		$existingResult = $this->dbRW->query($existingSql, array($this->appRealm, $appName));
		$existingRecord = sqlsrv_fetch_array($existingResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($existingResult);
		if (is_array($existingRecord) && isset($existingRecord["RESOURCE_ID"])) exitWithError(409, "Application '" . $appName . "' already exists in realm '" . $this->appRealm . "'. Choose a different configuration name.");
		$existingRegistrationSql = "SELECT TOP 1 REGISTERED_APPLICATION_ID FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND CONFIG_NAME = ?";
		$existingRegistrationResult = $this->dbRW->query($existingRegistrationSql, array($this->appRealm, $appName));
		$existingRegistration = sqlsrv_fetch_array($existingRegistrationResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($existingRegistrationResult);
		if (is_array($existingRegistration) && isset($existingRegistration["REGISTERED_APPLICATION_ID"])) exitWithError(409, "Application '" . $appName . "' already exists in realm '" . $this->appRealm . "'. Choose a different configuration name.");

		// Determine the path to the application template directory.	
		$templateRoot = realpath(__DIR__ . DIRECTORY_SEPARATOR . ".." . DIRECTORY_SEPARATOR . ".." . DIRECTORY_SEPARATOR . "tpl" . DIRECTORY_SEPARATOR . "new-application");
		if ($templateRoot === false || !is_dir($templateRoot)) exitWithError(500, "Application template directory not found");

		$resourceTemplates = array();
		$foundAppConfig = false;
		try {
			$directory = new RecursiveDirectoryIterator($templateRoot, FilesystemIterator::SKIP_DOTS);
			$entries = new RecursiveIteratorIterator($directory, RecursiveIteratorIterator::SELF_FIRST);
			foreach ($entries as $entry) {
				if ($entry->isLink()) exitWithError(500, "Application template contains a symbolic link");
				if ($entry->isDir()) continue;
				if (!$entry->isFile() || !$entry->isReadable()) exitWithError(500, "Application template resource is unavailable");
				$templatePath = $entry->getPathname();
				$resourcePath = str_replace(DIRECTORY_SEPARATOR, "/", substr($templatePath, strlen($templateRoot) + 1));
				$resourcePath = $this->validateResourcePath($resourcePath);
				$content = file_get_contents($templatePath);
				if ($content === false) exitWithError(500, "Could not read application template resource");
				if ($resourcePath === "app-config.js") {
					$foundAppConfig = true;
					if ($customAppConfig !== null) {
						$content = $customAppConfig . "\n;\napp.config.title = app.config.title || {};\n" .
							"app.config.title.desktop = \"" . $desktopTitle . "\";\n" .
							"app.config.title.mobile = \"" . $mobileTitle . "\";\n";
					} else {
						$content = strtr($content, array(
							"{{DESKTOP_TITLE}}" => $desktopTitle,
							"{{MOBILE_TITLE}}" => $mobileTitle,
							"{{CONFIG_NAME}}" => $appName
						));
					}
				}
				$content = configurationResource::encodeTemplateContent($content);
				$resourceTemplates[] = array($resourcePath, $content, hash("sha256", $content));
			}
		} catch (UnexpectedValueException $e) {
			logError("Could not read application template directory: " . $e->getMessage());
			exitWithError(500, "Could not read application template directory");
		}
		if (!$foundAppConfig) exitWithError(500, "Application template resource is unavailable");

		// Keep each batch below SQL Server's parameter limit.
		foreach (array_chunk($resourceTemplates, 250) as $resourceBatch) {
			$insertRows = array();
			$insertParams = array();
			foreach ($resourceBatch as $resourceTemplate) {
				$insertRows[] = "(?, ?, ?, ?, ?, 1, 1, ?, ?, ?)";
				$insertParams = array_merge($insertParams, array(
					$this->appRealm, $appName, $resourceTemplate[0], $resourceTemplate[1], $resourceTemplate[2],
					$this->actorUsername, $this->actorUsername, $this->actorUsername
				));
			}
			$insertSql = "INSERT INTO RESOURCE (APP_REALM, CONFIG_NAME, PATH, DATA, HASH, VERSION, IS_ACTIVE, OWNED_BY, CREATED_BY, UPDATED_BY) VALUES " . implode(", ", $insertRows);
			$this->dbRW->query($insertSql, $insertParams, SQLSRV_CURSOR_FORWARD);
		}
		
		// Register the new application in the REGISTERED_APPLICATIONS table.
		$registrationSql = "INSERT INTO REGISTERED_APPLICATIONS (APP_REALM, NAME, SHORT_NAME, CONFIG_NAME, ADVERTISED, DISPLAY_ORDER, ENABLED, OWNED_BY, CREATED_BY, UPDATED_BY) VALUES (?, ?, ?, ?, 0, 0, 1, ?, ?, ?)";
		$this->dbRW->query($registrationSql, array($this->appRealm, $displayName, $appName, $appName, $this->actorUsername, $this->actorUsername, $this->actorUsername), SQLSRV_CURSOR_FORWARD);
		$this->commitWrite();

		// Return a success response to the client.
		exitWithJson(array("message" => "Application created", "appName" => $appName, "success" => true));
	}

	/**
	 * Function: deleteApplication
	 * @param () none
	 * @return () nothing
	 * Function to delete all resource versions and registration metadata for this application in the current realm
	 */
	function deleteApplication() {
		// Validate the application name.
		if ($this->appName === "" || !preg_match('/\A[A-Za-z0-9_-]{1,100}\z/', $this->appName)) exitWithError(400, "Invalid application name");
		$this->beginWrite();
		$this->assertApplicationDeletionAccess();

		// Allow deletion of applications that have registration metadata but no resources.
		$existingSql = "
			SELECT CASE
				WHEN EXISTS (SELECT 1 FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ?)
					OR EXISTS (SELECT 1 FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND CONFIG_NAME = ?)
				THEN 1 ELSE 0
			END AS APPLICATION_EXISTS
		";
		$existingResult = $this->dbRW->query($existingSql, array($this->appRealm, $this->appName, $this->appRealm, $this->appName));
		$existingRecord = sqlsrv_fetch_array($existingResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($existingResult);
		if (!is_array($existingRecord) || (int)$existingRecord["APPLICATION_EXISTS"] !== 1) exitWithError(404, "Application not found in this realm");

		// Delete all resource versions for this application.
		$this->dbRW->query("DELETE FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ?", array($this->appRealm, $this->appName), SQLSRV_CURSOR_FORWARD);
		
		// Delete the application's registration metadata.
		$this->dbRW->query("DELETE FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND CONFIG_NAME = ?", array($this->appRealm, $this->appName), SQLSRV_CURSOR_FORWARD);
		$this->commitWrite();
		
		// Return a success response to the client.
		exitWithJson(array("message" => "Application deleted", "appName" => $this->appName, "success" => true));
	}

	/**
	 * Function: saveResourceVersion
	 * @param (string) $path
	 * @param (string) $content
	 * @param (boolean) $forceNewVersion
	 * @return (string) "unchanged" or "versionChanges"
	 * Function to save changed resource content as a new active database version
	 */
	private function saveResourceVersion($path, $content, $forceNewVersion = false) {
		$this->assertResourcePathAccess($path, true);
		$content = (string)$content;
		$hash = hash("sha256", $content);
		$existingSql = "SELECT TOP 1 RESOURCE_ID, DATA, VERSION, IS_ACTIVE, OWNED_BY FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? ORDER BY VERSION DESC, RESOURCE_ID DESC";
		$existingResult = $this->dbRW->query($existingSql, array($this->appRealm, $this->appName, $path));
		$existingRow = sqlsrv_fetch_array($existingResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($existingResult);
		$owner = $this->actorUsername;

		if (is_array($existingRow) && isset($existingRow["RESOURCE_ID"])) {
			$owner = $existingRow["OWNED_BY"];
			$activeSql = "SELECT TOP 1 OWNED_BY FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? AND IS_ACTIVE = 1 ORDER BY VERSION DESC, RESOURCE_ID DESC";
			$activeResult = $this->dbRW->query($activeSql, array($this->appRealm, $this->appName, $path));
			$activeRow = sqlsrv_fetch_array($activeResult, SQLSRV_FETCH_ASSOC);
			sqlsrv_free_stmt($activeResult);
			if (is_array($activeRow)) $owner = $activeRow["OWNED_BY"];
			// Retrieve the latest content for the resource.
			$latestContent = isset($existingRow["DATA"]) ? $existingRow["DATA"] : "";
			if (is_resource($latestContent)) $latestContent = stream_get_contents($latestContent);
			if ($latestContent === false || is_null($latestContent)) $latestContent = "";
			$latestContent = configurationResource::decodeBinaryContent((string)$latestContent, $path);
			if (!$forceNewVersion && (string)$latestContent === $content && (int)$existingRow["IS_ACTIVE"] === 1) return "unchanged";

			$deactivateSql = "UPDATE RESOURCE SET IS_ACTIVE = 0 WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? AND IS_ACTIVE = 1";
			$this->dbRW->query($deactivateSql, array($this->appRealm, $this->appName, $path), SQLSRV_CURSOR_FORWARD);
			$version = (int)$existingRow["VERSION"] + 1;
		} else {
			$version = 1;
		}

		// Insert the new resource version into the database.
		$insertSql = "INSERT INTO RESOURCE (APP_REALM, CONFIG_NAME, PATH, DATA, HASH, VERSION, IS_ACTIVE, OWNED_BY, CREATED_BY, UPDATED_BY) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)";
		$this->dbRW->query($insertSql, array($this->appRealm, $this->appName, $path, $content, $hash, $version, $owner, $this->actorUsername, $this->actorUsername), SQLSRV_CURSOR_FORWARD);
		return "versionChanges";
	}

	/**
	 * Function: uploadResources
	 * @param (array) $upload
	 * @param (string) $pathsJson
	 * @return () nothing
	 * Function to validate uploaded files and save each as a new active resource version
	 */
	function uploadResources($upload, $pathsJson) {
		// Validate the app name before proceeding with the upload.
		if ($this->appName === "") exitWithError(400, "Invalid app name");

		// Validate the uploaded files against the maximum allowed post size.
		$postMax = trim((string)ini_get("post_max_size"));
		if (function_exists("ini_parse_quantity")) {
			$postMaxBytes = ini_parse_quantity($postMax);
		} else {
			$units = array("K" => 1024, "M" => 1048576, "G" => 1073741824);
			$unit = strtoupper(substr($postMax, -1));
			$postMaxBytes = (float)$postMax * (isset($units[$unit]) ? $units[$unit] : 1);
		}
		$contentLength = isset($_SERVER["CONTENT_LENGTH"]) ? (float)$_SERVER["CONTENT_LENGTH"] : 0;
		if ($postMaxBytes > 0 && $contentLength > $postMaxBytes) {
			exitWithError(413, "Upload exceeds the maximum total request size of " . $postMax);
		}
		
		// Validate the structure of the uploaded files array.
		if (!is_array($upload) || !isset($upload["name"], $upload["tmp_name"], $upload["error"]) ||
			!is_array($upload["name"]) || !is_array($upload["tmp_name"]) || !is_array($upload["error"])) {
			exitWithError(400, "No files were uploaded");
		}

		// Decode the JSON-encoded paths array.
		$paths = json_decode((string)$pathsJson, true);

		// Validate the decoded paths array against the number of uploaded files.
		$fileCount = count($upload["name"]);
		if (!is_array($paths) || count($paths) !== $fileCount || $fileCount < 1) exitWithError(400, "Invalid uploaded file paths");

		// Check if the application already has any existing resource versions.
		$existingSql = "SELECT CASE WHEN EXISTS (SELECT 1 FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ?) OR EXISTS (SELECT 1 FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND CONFIG_NAME = ?) THEN 1 ELSE 0 END AS APPLICATION_EXISTS";
		$existingResult = $this->dbRW->query($existingSql, array($this->appRealm, $this->appName, $this->appRealm, $this->appName));
		$existingRecord = sqlsrv_fetch_array($existingResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($existingResult);
		if (!is_array($existingRecord) || (int)$existingRecord["APPLICATION_EXISTS"] !== 1) exitWithError(404, "Application not found in this realm");

		// Define the allowed file extensions for uploaded resources.
		$allowedExtensions = array("js", "css", "html", "svg", "png", "jpg", "jpeg", "gif", "webp", "ico", "geojson", "mp4");

		// Initialize an array to hold validated files before saving them and  process each uploaded file.
		$validatedFiles = array();
		for ($index = 0; $index < $fileCount; $index++) {
			// Validate the current uploaded file.
			$error = isset($upload["error"][$index]) ? (int)$upload["error"][$index] : UPLOAD_ERR_NO_FILE;
			if ($error !== UPLOAD_ERR_OK) {
				if ($error === UPLOAD_ERR_INI_SIZE) exitWithError(413, "File exceeds the maximum upload size of " . ini_get("upload_max_filesize"));
				if ($error === UPLOAD_ERR_FORM_SIZE) exitWithError(413, "File exceeds the form upload size limit");
				exitWithError(400, "A file upload did not complete successfully");
			}

			// Ensure the uploaded file has a valid path and extension.
			if (!isset($paths[$index]) || !is_string($paths[$index])) exitWithError(400, "Invalid uploaded file path");
			$path = $this->validateResourcePath($paths[$index]);
			$extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));
			if (!in_array($extension, $allowedExtensions, true)) exitWithError(415, "Unsupported file type: " . $path);

			// Retrieve the temporary path of the uploaded file and read its content.
			$tempPath = isset($upload["tmp_name"][$index]) ? $upload["tmp_name"][$index] : "";
			if (!is_string($tempPath) || $tempPath === "" || !is_uploaded_file($tempPath)) exitWithError(400, "Uploaded file is unavailable");
			$content = file_get_contents($tempPath);
			if ($content === false) exitWithError(500, "Could not read uploaded file");
			
			// Determine if the file is an image based on its extension.
			$isImage = in_array($extension, array("svg", "png", "jpg", "jpeg", "gif", "webp", "ico", "mp4"), true);
			$validatedFiles[] = array(
				"path" => $path,
				"content" => $isImage ? configurationResource::encodeBinaryContent($content) : $content
			);
		}

		// Save each validated file as a new resource version.
		$this->beginWrite();
		foreach ($validatedFiles as $file) $this->assertResourcePathAccess($file["path"], true);
		$results = array();
		foreach ($validatedFiles as $file) {
			$result = $this->saveResourceVersion($file["path"], $file["content"], true);
			logInfo("uploaded resource: " . $this->appName . "/" . $file["path"] . " (" . $result . ") by " . (string)$this->actorUsername);
			$results[] = array("path" => $file["path"], "result" => $result);
		}
		$this->commitWrite();

		// Return a JSON response indicating the result of the upload operation.
		exitWithJson(array("message" => count($results) . " file(s) uploaded", "appName" => $this->appName, "files" => $results, "success" => true));
	}

	/**
	 * Function: listResources
	 * @param () none
	 * @return () nothing
	 * Function to return all stored versions for the current application
	 */
	function listResources() {
		if ($this->appName === "") exitWithError(400, "Invalid app name");
		$sql = "SELECT RESOURCE_ID, PATH, VERSION, IS_ACTIVE, OWNED_BY, CREATED_BY, CREATED_ON, UPDATED_BY, UPDATED_ON FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ?";
		$params = array($this->appRealm, $this->appName);
		if ($this->actorUserType === "Regular") {
			$sql .= " AND OWNED_BY = ?";
			$params[] = $this->actorUsername;
		}
		$sql .= " ORDER BY PATH ASC, VERSION DESC";
		$result = $this->dbRW->query($sql, $params);
		$resources = array();
		while ($row = sqlsrv_fetch_object($result)) {
			$row->CREATED_ON = $this->toUtcIsoString($row->CREATED_ON);
			$row->UPDATED_ON = $this->toUtcIsoString($row->UPDATED_ON);
			$resources[] = sanitizeRecord($row);
		}
		sqlsrv_free_stmt($result);
		$uploadMaxFileSize = ini_get("upload_max_filesize");
		$postMaxSize = ini_get("post_max_size");
		if ($uploadMaxFileSize === false || $postMaxSize === false) exitWithError(500, "Could not read PHP upload limits");
		exitWithJson(array(
			"appRealm" => $this->appRealm,
			"appName" => $this->appName,
			"resources" => $resources,
			"uploadLimits" => array("perFile" => $uploadMaxFileSize, "perRequest" => $postMaxSize)
		));
	}

	/**
	 * Function: activateVersion
	 * @param (string) $path
	 * @param (integer|string) $version
	 * @return () nothing
	 * Function to make the requested resource version active
	 */
	function activateVersion($path, $version) {
		if ($this->appName === "") exitWithError(400, "Invalid app name");
		$path = $this->validateResourcePath($path);
		if (!is_numeric($version) || (int)$version <= 0) exitWithError(400, "Invalid version");
		$version = (int)$version;
		$this->beginWrite();
		$this->assertResourcePathAccess($path, false, $version);
		$findSql = "SELECT TOP 1 RESOURCE_ID FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? AND VERSION = ?";
		$findResult = $this->dbRW->query($findSql, array($this->appRealm, $this->appName, $path, $version));
		$findRow = sqlsrv_fetch_array($findResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($findResult);
		if (!is_array($findRow) || !isset($findRow["RESOURCE_ID"])) exitWithError(404, "Version not found");
		$this->dbRW->query("UPDATE RESOURCE SET IS_ACTIVE = 0 WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? AND IS_ACTIVE = 1", array($this->appRealm, $this->appName, $path), SQLSRV_CURSOR_FORWARD);
		$this->dbRW->query("UPDATE RESOURCE SET IS_ACTIVE = 1 WHERE RESOURCE_ID = ? AND APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ?", array($findRow["RESOURCE_ID"], $this->appRealm, $this->appName, $path), SQLSRV_CURSOR_FORWARD);
		$this->commitWrite();
		exitWithJson(array("message" => "Version activated", "appName" => $this->appName, "path" => $path, "version" => $version, "success" => true));
	}

	/**
	 * Function: deleteVersion
	 * @param (string) $path
	 * @param (integer|string) $version
	 * @param (boolean) $expectedActive
	 * @return () nothing
	 * Function to permanently delete an inactive or sole active resource version
	 */
	function deleteVersion($path, $version, $expectedActive = false) {
		if ($this->appName === "") exitWithError(400, "Invalid app name");
		$path = $this->validateResourcePath($path);
		if (!is_int($version) && !(is_string($version) && ctype_digit($version))) exitWithError(400, "Invalid version");
		$version = (int)$version;
		if ($version <= 0) exitWithError(400, "Invalid version");
		$this->beginWrite();
		$findSql = "SELECT TOP 1 RESOURCE_ID, IS_ACTIVE FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? AND VERSION = ?";
		$params = array($this->appRealm, $this->appName, $path, $version);
		if ($this->actorUserType === "Regular") {
			$findSql .= " AND OWNED_BY = ?";
			$params[] = $this->actorUsername;
		}
		$findResult = $this->dbRW->query($findSql, $params);
		$record = sqlsrv_fetch_array($findResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($findResult);
		if (!is_array($record) || !isset($record["RESOURCE_ID"])) exitWithError(404, "Version not found");
		$isActive = (int)$record["IS_ACTIVE"] === 1;
		if ($isActive !== $expectedActive) exitWithError(409, "Version status changed. Refresh the resource list and try again.");
		if ($isActive) {
			$countResult = $this->dbRW->query("SELECT COUNT(*) AS VERSION_COUNT FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ?", array($this->appRealm, $this->appName, $path));
			$countRow = sqlsrv_fetch_array($countResult, SQLSRV_FETCH_ASSOC);
			sqlsrv_free_stmt($countResult);
			if (!is_array($countRow) || !isset($countRow["VERSION_COUNT"])) exitWithError(500, "Could not check resource versions");
			if ((int)$countRow["VERSION_COUNT"] !== 1) exitWithError(409, "The active version can only be deleted when it is the only version");
		}
		$deleteSql = "DELETE FROM RESOURCE WHERE RESOURCE_ID = ? AND APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? AND VERSION = ? AND IS_ACTIVE = ?";
		$deleteResult = $this->dbRW->query($deleteSql, array($record["RESOURCE_ID"], $this->appRealm, $this->appName, $path, $version, $isActive ? 1 : 0), SQLSRV_CURSOR_FORWARD);
		$deletedRows = sqlsrv_rows_affected($deleteResult);
		sqlsrv_free_stmt($deleteResult);
		if ($deletedRows !== 1) exitWithError(409, "Version changed. Refresh the resource list and try again.");
		$this->commitWrite();
		exitWithJson(array("message" => "Resource version deleted", "path" => $path, "version" => $version, "success" => true));
	}

	/**
	 * Function: getActiveResourceRecord
	 * @param (string) $path
	 * @param (integer|null) $version - specific version to retrieve, or null for the active version
	 * @return (array|null) content and version, or null when not found
	 * Function to retrieve resource data from the database
	 */
	private function getActiveResourceRecord($path, $version = null) {
		$sql = "SELECT TOP 1 DATA, VERSION FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ?";
		$params = array($this->appRealm, $this->appName, $path);
		if ($version === null) {
			$sql .= " AND IS_ACTIVE = 1";
		} else {
			$sql .= " AND VERSION = ?";
			$params[] = $version;
		}
		if ($this->actorUserType === "Regular") {
			$sql .= " AND OWNED_BY = ?";
			$params[] = $this->actorUsername;
		}
		$sql .= " ORDER BY VERSION DESC, RESOURCE_ID DESC";
		$result = $this->dbRW->query($sql, $params);
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		if (!is_array($record)) return null;
		$content = isset($record["DATA"]) ? $record["DATA"] : "";
		if (is_resource($content)) $content = stream_get_contents($content);
		if ($content === false || is_null($content)) $content = "";
		$content = configurationResource::decodeBinaryContent((string)$content, $path);
		return array("content" => (string)$content, "version" => isset($record["VERSION"]) ? (int)$record["VERSION"] : 0);
	}

	/**
	 * Function: getActiveResourceContent
	 * @param (string) $path
	 * @param (string|null) $version - specific version to retrieve, or null for the active version
	 * @return () nothing
	 * Function to return resource content encoded for the admin API
	 */
	function getActiveResourceContent($path, $version = null) {
		if ($this->appName === "") exitWithError(400, "Invalid app name");
		$path = $this->validateResourcePath($path);
		$version = ($version === null) ? null : trim((string)$version);
		if ($version === "") $version = null;
		if ($version !== null) {
			if (!preg_match('/\A[0-9]{1,9}\z/', $version)) exitWithError(400, "Invalid resource version");
			$version = (int)$version;
		}
		$record = $this->getActiveResourceRecord($path, $version);
		if (!is_array($record)) exitWithError(404, $version === null ? "Active resource not found" : "Resource version not found");
		exitWithJson(array("appName" => $this->appName, "path" => $path, "contentBase64" => base64_encode($record["content"]), "version" => $record["version"]));
	}

	/**
	 * Function: updateResource
	 * @param (string) $path
	 * @param (string) $content
	 * @return () nothing
	 * Function to save edited resource content as a new database version
	 */
	function updateResource($path, $content) {
		if ($this->appName === "") exitWithError(400, "Invalid app name");
		$path = $this->validateResourcePath($path);
		if (!preg_match('/\.(html|js|css)$/iD', $path)) exitWithError(400, "Only HTML, JavaScript, and CSS resources can be edited");
		if (!is_string($content)) exitWithError(400, "Resource content must be a string");
		$this->beginWrite();
		if (!is_array($this->getActiveResourceRecord($path))) exitWithError(404, "Active resource not found");
		$result = $this->saveResourceVersion($path, $content);
		$this->commitWrite();
		logInfo("updated resource: " . $this->appName . "/" . $path . " (" . $result . ") by " . (string)$this->actorUsername);
		exitWithJson(array("message" => "Resource saved as a new version", "appName" => $this->appName, "path" => $path, "result" => $result, "success" => true));
	}
}
?>
