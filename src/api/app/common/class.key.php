<?php
class keyUrl {
	/**
	 * Class variables
	 */
	private $keyName;
	private $dbRO;

	/**
	 * Function: __construct
	 * @param (string) $keyName
	 * @return () nothing
	 * Constructor
	 */
	function __construct($keyName) {
		// Trim and validate the API key name
		$this->keyName = trim((string)$keyName);
		if ($this->keyName === "") exitWithError(400, "Missing API key name");

		// Initialize the read-only database connection
		$this->dbRO = new database("RO");
	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		// Disconnect from the database if connected
		if ($this->dbRO) $this->dbRO->disconnect();
	}

	/**
	 * Function: respondWithJson
	 * @param () none
	 * @return () nothing
	 * Function to return one API key record from the KEYS table for the passed key name
	 */
	function respondWithJson() {
		// Prepare SQL query to fetch API key record
		$sql = "
			SELECT TOP 1
				[API_KEY_NAME],
				[API_KEY_VALUE]
			FROM [dbo].[KEYS]
			WHERE [API_KEY_NAME] = ?
		";

		// Execute SQL query to fetch API key record
		$result = $this->dbRO->query($sql, array($this->keyName));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);

		// Check if the record was found
		if (!is_array($record)) exitWithError(404, "API key not found");

		// Return the API key record as JSON
		exitWithJson((object)array(
			"keyName" => (string)($record["API_KEY_NAME"] ?? ""),
			"keyValue" => (string)($record["API_KEY_VALUE"] ?? "")
		));
	}
}
?>
