<?php
class url {
	/**
	 * Class variables
	 */
	private $endpointKey;
	private $dbRO;

	/**
	 * Function: __construct
	 * @param (string) $endpointKey
	 * @return () nothing
	 * Constructor
	 */
	function __construct($endpointKey) {
		// Validate and store the endpoint key
		$this->endpointKey = trim((string)$endpointKey);
		if ($this->endpointKey === "") exitWithError(400, "Missing endpoint key");
		
		// Connect to the database in read-only mode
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
	 * Function to return one URL record from the URLS table for the passed endpoint key
	 */
	function respondWithJson() {
		// Prepare the SQL query to fetch the URL record for the given endpoint key	
		$sql = "
			SELECT TOP 1
				[ENDPOINT_KEY],
				[TARGET_URL]
			FROM [dbo].[URLS]
			WHERE [ENDPOINT_KEY] = ?
		";

		// Execute the query to fetch the URL record for the given endpoint key
		$result = $this->dbRO->query($sql, array($this->endpointKey));
		
		// Fetch the URL record from the query result
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);

		// Check if the URL record was found
		if (!is_array($record)) exitWithError(404, "Endpoint key not found");

		// Validate the URL to ensure it does not contain credentials
		$urlValue = (string)($record["TARGET_URL"] ?? "");
		$urlParts = parse_url($urlValue);
		if (is_array($urlParts) && (isset($urlParts["user"]) || isset($urlParts["pass"]))) {
			exitWithError(500, "Configured endpoint URL contains credentials");
		}

		// Return the URL record as JSON
		exitWithJson((object)array(
			"endpointKey" => (string)($record["ENDPOINT_KEY"] ?? ""),
			"url" => $urlValue
		));
	}
}
?>
