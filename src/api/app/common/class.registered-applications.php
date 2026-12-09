<?php
class registeredApplications {
	/**
	 * Class variables
	 */
	private $appRealm;
	private $dbRO;

	/**
	 * Function: __construct
	 * @param (string) $appRealm
	 * @return () nothing
	 * Constructor
	 */
	function __construct($appRealm) {
		// Validate the application realm
		$this->appRealm = trim((string)$appRealm);
		if ($this->appRealm === "") exitWithError(500, "APP_REALM is not configured");

		// Initialize the read-only database connection
		$this->dbRO = new database("RO");
	}

	/**
	 * Function: respondWithJson
	 * @param () none
	 * @return () nothing
	 * Function to return the legacy registered-applications.json payload from database records
	 */
	function respondWithJson() {	
		// Prepare the SQL query to fetch registered applications for the current realm
		$sql = "
			SELECT
				[NAME],
				[CONFIG_NAME],
				[DESCRIPTION],
				[AUTHOR],
				[GROUP_NAME],
				[SUB_GROUP],
				[ADVERTISED]
			FROM [dbo].[REGISTERED_APPLICATIONS]
			WHERE [APP_REALM] = ?
				AND [ENABLED] = 1
			ORDER BY [DISPLAY_ORDER] ASC, [NAME] ASC
		";

		// Execute the query
		$result = $this->dbRO->query($sql, array($this->appRealm));

		// Fetch each record and build the applications array
		$applications = array();
		while ($record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			$applications[] = array(
				"name" => (string)($record["NAME"] ?? ""),
				"config" => (string)($record["CONFIG_NAME"] ?? ""),
				"meta" => array(
					"description" => (string)($record["DESCRIPTION"] ?? ""),
					"author" => (string)($record["AUTHOR"] ?? ""),
					"group" => (string)($record["GROUP_NAME"] ?? ""),
					"subGroup" => (string)($record["SUB_GROUP"] ?? "")
				),
				"advertised" => ((int)($record["ADVERTISED"] ?? 0) === 1)
			);
		}

		// Return the applications array as JSON
		exitWithJson((object)array("applications" => $applications));
	}

	/**
	 * Function: getApplication
	 * @param (string) $config
	 * @return (array|null) registration metadata or null if not registered
	 * Function to return registration metadata in the current realm
	 */
	function getApplication($config) {
		// Validate the config identifier
		$config = trim((string)$config);
		if (!preg_match('/\A[A-Za-z0-9_-]{1,100}\z/', $config)) exitWithError(400, "Invalid config identifier");

		// Prepare the SQL query to fetch the application metadata for the given config
		$sql = "
			SELECT TOP 1 [ENABLED], [NAME], [SHORT_NAME], [DESCRIPTION], [AUTHOR]
			FROM [dbo].[REGISTERED_APPLICATIONS]
			WHERE [APP_REALM] = ? AND [CONFIG_NAME] = ?
		";

		// Execute the query to fetch the application metadata for the given config
		$result = $this->dbRO->query($sql, array($this->appRealm, $config));
		
		// Check if the query returned a result
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		if ($record === false) {
			sqlsrv_free_stmt($result);
			logError("Failed to fetch registered application metadata");
			exitWithError(500, "Could not read application metadata");
		}
		sqlsrv_free_stmt($result);

		// If no record was found, return null
		if (!is_array($record)) return null;

		// Build and return the application metadata array
		return array(
			"enabled" => (int)$record["ENABLED"] === 1,
			"name" => (string)$record["NAME"],
			"shortName" => (string)$record["SHORT_NAME"],
			"description" => isset($record["DESCRIPTION"]) && trim((string)$record["DESCRIPTION"]) !== "" ? (string)$record["DESCRIPTION"] : APP_DEFAULT_DESCRIPTION,
			"author" => isset($record["AUTHOR"]) && trim((string)$record["AUTHOR"]) !== "" ? (string)$record["AUTHOR"] : APP_DEFAULT_AUTHOR
		);
	}

	/**
	 * Function: respondWithStatus
	 * @param (string) $config
	 * @return () nothing
	 * Function to return registration status and metadata for enabled applications
	 */
	function respondWithStatus($config) {	
		// Fetch the application metadata for the given config
		$record = $this->getApplication($config);

		// Respond with the registration status and metadata for the application
		exitWithJson(array(
			"registered" => is_array($record),
			"enabled" => is_array($record) && $record["enabled"],
			"metadata" => is_array($record) && $record["enabled"] ? array(
				"name" => $record["name"],
				"shortName" => $record["shortName"],
				"description" => $record["description"],
				"author" => $record["author"]
			) : null
		), null, true);
	}
}
?>
