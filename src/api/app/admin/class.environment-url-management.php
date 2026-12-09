<?php
class environmentUrlManagement {
	/**
	 * Class variables
	 */
	private $dbRW;

	/**
	 * Function: __construct
	 * @param () none
	 * @return () nothing
	 * Constructor
	 */
	function __construct() {
		$this->dbRW = new database("RW");
	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		if ($this->dbRW) $this->dbRW->disconnect();
	}

	/**
	 * Function: validateEndpointKey
	 * @param (string) $endpointKey
	 * @return (string) validated endpoint key
	 * Function to validate an endpoint key against the URLS table format
	 */
	private function validateEndpointKey($endpointKey) {
		// Check if the endpoint key is a valid string and matches the required pattern
		if (!is_string($endpointKey) || !preg_match('/\\A[A-Za-z0-9][A-Za-z0-9_-]{0,99}\\z/', $endpointKey)) {
			exitWithError(400, "Invalid endpoint key");
		}

		// Return the validated endpoint key
		return $endpointKey;
	}

	/**
	 * Function: validateTargetUrl
	 * @param (string) $targetUrl
	 * @return (string) validated HTTP or HTTPS URL
	 * Function to validate a target URL against the URLS table format
	 */
	private function validateTargetUrl($targetUrl) {
		// Check if the target URL is a valid string and matches the required pattern
		if (!is_string($targetUrl) || strlen($targetUrl) > 2048 || filter_var($targetUrl, FILTER_VALIDATE_URL) === false) {
			exitWithError(400, "Invalid target URL");
		}

		// Parse the URL and validate its components
		$urlParts = parse_url($targetUrl);
		if (!is_array($urlParts) || !isset($urlParts["scheme"], $urlParts["host"]) ||
			!in_array(strtolower($urlParts["scheme"]), array("http", "https"), true)) {
			exitWithError(400, "Target URL must use HTTP or HTTPS");
		}

		// Ensure the URL does not contain embedded credentials
		if (isset($urlParts["user"]) || isset($urlParts["pass"])) {
			exitWithError(400, "Target URL cannot contain embedded credentials");
		}

		// Return the validated target URL
		return $targetUrl;
	}

	/**
	 * Function: endpointKeyExists
	 * @param (string) $endpointKey
	 * @return (boolean) whether the endpoint key exists
	 * Function to check whether the URLS table contains an endpoint key
	 */
	private function endpointKeyExists($endpointKey) {
		// Check if the endpoint key exists in the database
		$sql = "SELECT TOP 1 [ENDPOINT_KEY] FROM [dbo].[URLS] WHERE [ENDPOINT_KEY] = ?";
		$result = $this->dbRW->query($sql, array($endpointKey));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		
		// Return whether the endpoint key exists in the database
		return is_array($record) && isset($record["ENDPOINT_KEY"]);
	}

	/**
	 * Function: listUrls
	 * @param () none
	 * @return () nothing
	 * Function to return all endpoint keys and target URLs
	 */
	function listUrls() {
		// Fetch all endpoint URLs from the database
		$sql = "SELECT [ENDPOINT_KEY], [TARGET_URL] FROM [dbo].[URLS] ORDER BY [ENDPOINT_KEY] ASC";
		$result = $this->dbRW->query($sql, array());
		
		// Initialize an array to hold the URLs
		$urls = array();

		// Loop through the result set and populate the URLs array
		while ($record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			$urls[] = array(
				"endpointKey" => (string)$record["ENDPOINT_KEY"],
				"targetUrl" => (string)$record["TARGET_URL"]
			);
		}
		sqlsrv_free_stmt($result);

		// Return the URLs as a JSON response
		exitWithJson(array("urls" => $urls));
	}

	/**
	 * Function: createUrl
	 * @param (string) $endpointKey
	 * @param (string) $targetUrl
	 * @return () nothing
	 * Function to validate and create an endpoint URL
	 */
	function createUrl($endpointKey, $targetUrl) {
		// Validate the endpoint key and target URL
		$endpointKey = $this->validateEndpointKey($endpointKey);
		$targetUrl = $this->validateTargetUrl($targetUrl);
		if ($this->endpointKeyExists($endpointKey)) exitWithError(409, "Endpoint key already exists");

		// Insert the new endpoint key and target URL into the database
		$sql = "INSERT INTO [dbo].[URLS] ([ENDPOINT_KEY], [TARGET_URL]) VALUES (?, ?)";
		$this->dbRW->query($sql, array($endpointKey, $targetUrl), SQLSRV_CURSOR_FORWARD);
		
		// Return success message
		exitWithJson(array("message" => "URL created", "success" => true));
	}

	/**
	 * Function: updateUrl
	 * @param (string) $originalEndpointKey
	 * @param (string) $endpointKey
	 * @param (string) $targetUrl
	 * @return () nothing
	 * Function to validate and update an endpoint key and target URL
	 */
	function updateUrl($originalEndpointKey, $endpointKey, $targetUrl) {
		// Validate the original endpoint key, new endpoint key, and target URL
		$originalEndpointKey = $this->validateEndpointKey($originalEndpointKey);
		$endpointKey = $this->validateEndpointKey($endpointKey);
		$targetUrl = $this->validateTargetUrl($targetUrl);
		if (!$this->endpointKeyExists($originalEndpointKey)) exitWithError(404, "Endpoint key not found");
		if (strcasecmp($originalEndpointKey, $endpointKey) !== 0 && $this->endpointKeyExists($endpointKey)) {
			exitWithError(409, "Endpoint key already exists");
		}

		// Update the endpoint key and target URL in the database
		$sql = "UPDATE [dbo].[URLS] SET [ENDPOINT_KEY] = ?, [TARGET_URL] = ? WHERE [ENDPOINT_KEY] = ?";
		$this->dbRW->query($sql, array($endpointKey, $targetUrl, $originalEndpointKey), SQLSRV_CURSOR_FORWARD);
		
		// Return success message
		exitWithJson(array("message" => "URL updated", "success" => true));
	}

	/**
	 * Function: deleteUrl
	 * @param (string) $endpointKey
	 * @return () nothing
	 * Function to validate and delete an endpoint URL
	 */
	function deleteUrl($endpointKey) {
		// Validate the endpoint key
		$endpointKey = $this->validateEndpointKey($endpointKey);
		if (!$this->endpointKeyExists($endpointKey)) exitWithError(404, "Endpoint key not found");

		// Delete the endpoint key from the database
		$sql = "DELETE FROM [dbo].[URLS] WHERE [ENDPOINT_KEY] = ?";
		$this->dbRW->query($sql, array($endpointKey), SQLSRV_CURSOR_FORWARD);
		
		// Return success message
		exitWithJson(array("message" => "URL deleted", "success" => true));
	}
}
?>