<?php
class registeredApplicationManagement {
	/**
	 * Class variables
	 */
	private $appRealm;
	private $dbRW;

	/**
	 * Function: __construct
	 * @param (string) $appRealm
	 * @return () nothing
	 * Constructor that validates the application realm and opens the writable database connection
	 */
	function __construct($appRealm) {
		$this->appRealm = trim((string)$appRealm);
		if ($this->appRealm === "") exitWithError(500, "APP_REALM is not configured");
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
	 * Function: listApplications
	 * @param (string|null) $actorUsername
	 * @param (string|null) $actorUserType
	 * @return () nothing
	 * Function to return registered application metadata for the current realm
	 */
	function listApplications($actorUsername = null, $actorUserType = null) {
		// Build the SQL query to fetch registered applications for the current realm
		$sql = "
			SELECT
				A.REGISTERED_APPLICATION_ID,
				A.CONFIG_NAME,
				A.NAME,
				A.SHORT_NAME,
				A.DESCRIPTION,
				A.AUTHOR,
				A.GROUP_NAME,
				A.SUB_GROUP,
				A.ADVERTISED,
				A.DISPLAY_ORDER,
				A.ENABLED,
				A.OWNED_BY,
				A.UPDATED_BY,
				A.UPDATED_ON
			FROM REGISTERED_APPLICATIONS A
			WHERE A.APP_REALM = ?
		";

		// Initialize the parameters array with the application realm
		$params = array($this->appRealm);

		// If the actor is a regular user, restrict the query to applications owned by the actor
		if ($actorUserType === "Regular") {
			$sql .= " AND A.OWNED_BY = ?";
			$params[] = $actorUsername;
		}

		// Append the ORDER BY clause to the SQL query
		$sql .= " ORDER BY A.DISPLAY_ORDER ASC, A.NAME ASC";

		// Execute the query with the constructed SQL and parameters
		$result = $this->dbRW->query($sql, $params);
		
		// Initialize an array to hold the applications
		$applications = array();

		// Loop through each row in the result set and process it
		while ($row = sqlsrv_fetch_object($result)) {
			if ($row->UPDATED_ON instanceof DateTime) $row->UPDATED_ON = $row->UPDATED_ON->format("Y-m-d H:i:s.u");
			$row->REGISTERED_APPLICATION_ID = (int)$row->REGISTERED_APPLICATION_ID;
			$row->ADVERTISED = (int)$row->ADVERTISED;
			$row->DISPLAY_ORDER = (int)$row->DISPLAY_ORDER;
			$row->ENABLED = (int)$row->ENABLED;
			$applications[] = sanitizeRecord($row); // Sanitize and add the row to the applications array
		}
		sqlsrv_free_stmt($result);
		
		// Return the list of applications as JSON
		exitWithJson(array("applications" => $applications), null, true);
	}

	/**
	 * Function: saveApplication
	 * @param (object) $payload
	 * @param (string) $actorUsername
	 * @param (string|null) $actorUserType
	 * @return () nothing
	 * Function to validate and create or update registered application metadata
	 */
	function saveApplication($payload, $actorUsername, $actorUserType = null) {
		// Validate that the payload is an object
		if (!is_object($payload)) exitWithError(400, "Invalid request body");

		// Extract and sanitize application metadata from the payload.
		$name = trim((string)(isset($payload->NAME) ? $payload->NAME : ""));
		if (!isset($payload->SHORT_NAME) || !is_string($payload->SHORT_NAME)) exitWithError(400, "Short name is required");
		$shortName = trim($payload->SHORT_NAME);
		$shortNameLength = preg_match_all('/./us', $shortName);
		$shortNameSupplementaryCharacters = preg_match_all('/[\x{10000}-\x{10FFFF}]/u', $shortName);
		
		// Validate the short name length and character count.
		if ($shortNameLength === false || $shortNameSupplementaryCharacters === false || $shortNameLength === 0 || $shortNameLength + $shortNameSupplementaryCharacters > 255) {
			exitWithError(400, "Short name is required and must be at most 255 characters");
		}

		// Validate the config name format.
		$config = trim((string)(isset($payload->CONFIG_NAME) ? $payload->CONFIG_NAME : ""));
		$originalConfig = trim((string)(isset($payload->ORIGINAL_CONFIG_NAME) ? $payload->ORIGINAL_CONFIG_NAME : ""));
		if ($name === "" || $config === "") exitWithError(400, "Name and config are required");
		if (!preg_match('/\\A[A-Za-z0-9_-]{1,100}\\z/', $config)) exitWithError(400, "Invalid config identifier");

		// Extract and sanitize additional application metadata from the payload.
		$description = isset($payload->DESCRIPTION) ? (string)$payload->DESCRIPTION : "";
		$author = isset($payload->AUTHOR) ? (string)$payload->AUTHOR : "";
		$groupName = isset($payload->GROUP_NAME) ? (string)$payload->GROUP_NAME : "";
		$subGroup = isset($payload->SUB_GROUP) ? (string)$payload->SUB_GROUP : "";
		$advertised = !empty($payload->ADVERTISED) ? 1 : 0;
		$displayOrder = isset($payload->DISPLAY_ORDER) && is_numeric($payload->DISPLAY_ORDER) ? (int)$payload->DISPLAY_ORDER : 0;
		$enabled = !empty($payload->ENABLED) ? 1 : 0;

		// Begin a serializable transaction for the write operation.
		$this->dbRW->beginSerializableTransaction();
		$findSql = "SELECT TOP 1 REGISTERED_APPLICATION_ID, CASE WHEN OWNED_BY = ? THEN 1 ELSE 0 END AS IS_OWNER FROM REGISTERED_APPLICATIONS WHERE APP_REALM = ? AND CONFIG_NAME = ?";
		$lookupConfig = ($originalConfig !== "") ? $originalConfig : $config;
		$findResult = $this->dbRW->query($findSql, array($actorUsername, $this->appRealm, $lookupConfig));
		$existingRow = sqlsrv_fetch_array($findResult, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($findResult);
		if ($actorUserType === "Regular") {
			if ($config !== $lookupConfig) exitWithError(403, "Regular users cannot change an application's config name");
			if (is_array($existingRow) && (int)$existingRow["IS_OWNER"] !== 1) {
				exitWithError(403, "Regular users can only edit their own applications");
			}
			if (!is_array($existingRow)) {
				$sql = "SELECT COUNT(*) AS TOTAL, SUM(CASE WHEN OWNED_BY = ? THEN 0 ELSE 1 END) AS OTHER_OWNERS FROM RESOURCE WHERE APP_REALM = ? AND CONFIG_NAME = ?";
				$result = $this->dbRW->query($sql, array($actorUsername, $this->appRealm, $lookupConfig));
				$resources = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
				sqlsrv_free_stmt($result);
				if (!is_array($resources)) exitWithError(500, "Could not check resource ownership");
				if ((int)$resources["TOTAL"] === 0 || (int)$resources["OTHER_OWNERS"] !== 0) exitWithError(403, "Regular users can only register applications whose resources they own");
			}
		}

		// Check if the application already exists and determine the appropriate action (update or insert).
		if (is_array($existingRow) && isset($existingRow["REGISTERED_APPLICATION_ID"])) {
			$sql = "
				UPDATE REGISTERED_APPLICATIONS
					SET NAME = ?, 
					SHORT_NAME = ?, 
					CONFIG_NAME = ?, 
					DESCRIPTION = ?, 
					AUTHOR = ?, 
					GROUP_NAME = ?, 
					SUB_GROUP = ?,
					ADVERTISED = ?, 
					DISPLAY_ORDER = ?, 
					ENABLED = ?, 
					UPDATED_BY = ?, 
					UPDATED_ON = SYSUTCDATETIME()
				WHERE REGISTERED_APPLICATION_ID = ? AND APP_REALM = ?
			";
			$this->dbRW->query($sql, array(
				$name, $shortName, $config, $description, $author, $groupName, $subGroup, $advertised, $displayOrder,
				$enabled, $actorUsername, $existingRow["REGISTERED_APPLICATION_ID"], $this->appRealm
			), SQLSRV_CURSOR_FORWARD);
			$message = "Registered application updated";
		} else {
			// Insert a new registered application since it does not exist.
			$sql = "
				INSERT INTO REGISTERED_APPLICATIONS (
					APP_REALM, 
					NAME, 
					SHORT_NAME, 
					CONFIG_NAME, 
					DESCRIPTION, 
					AUTHOR, 
					GROUP_NAME, 
					SUB_GROUP, 
					ADVERTISED, 
					DISPLAY_ORDER, 
					ENABLED, 
					OWNED_BY, 
					CREATED_BY, 
					UPDATED_BY
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			";
			$this->dbRW->query($sql, array(
				$this->appRealm, $name, $shortName, $config, $description, $author, $groupName, $subGroup,
				$advertised, $displayOrder, $enabled, $actorUsername, $actorUsername, $actorUsername
			), SQLSRV_CURSOR_FORWARD);
			$message = "Registered application created";
		}

		// Commit the transaction and return a success response to the client.
		$this->dbRW->commitTransaction();
		exitWithJson(array("message" => $message, "config" => $config, "success" => true));
	}
}
?>
