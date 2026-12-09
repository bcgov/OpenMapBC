<?php
class proxyConfigManagement {
	/**
	 * Class variables
	 */
	private $appRealm;
	private $dbRW;

	/**
	 * Function: __construct
	 * @param (integer) $userId
	 * @param (string) $requestedRealm
	 * @return () nothing
	 * Constructor
	 */
	function __construct($userId, $requestedRealm) {
		$this->appRealm = (new userManagement())->requireAppRealm($userId, $requestedRealm);
		$this->dbRW = new database("RW");
	}

	/**
	 * Function: validateId
	 * @param (string) $identifier
	 * @return (string) validated proxy configuration ID
	 * Function to validate a proxy configuration ID
	 */
	private function validateId($identifier) {
		// Validate the proxy configuration ID
		if (!is_string($identifier) || !preg_match('/\A[1-9][0-9]{0,18}\z/', $identifier) ||
			(strlen($identifier) === 19 && strcmp($identifier, "9223372036854775807") > 0)) {
			exitWithError(400, "Invalid proxy configuration ID");
		}

		// Return the validated proxy configuration ID
		return $identifier;
	}

	/**
	 * Function: optionalText
	 * @param (object) $payload
	 * @param (string) $field
	 * @return (string|null) validated optional text value
	 * Function to validate an optional text value from the request payload
	 */
	private function optionalText($payload, $field) {
		// Extract the value from the payload and handle null or empty cases
		$value = $payload->$field ?? null;
		if ($value === null || $value === "") return null;
		if (!is_string($value) || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $value)) {
			exitWithError(400, "Invalid " . $field);
		}

		// Return the validated optional text value
		return $value;
	}

	/**
	 * Function: validatePayload
	 * @param (object) $payload
	 * @return (array) validated proxy configuration values
	 * Function to validate proxy configuration fields and their constraints
	 */
	private function validatePayload($payload) {
		// Validate that the payload is an object
		if (!is_object($payload)) exitWithError(400, "Invalid request body");
		
		// Validate the match key
		$matchKey = $payload->matchKey ?? null;
		if (!is_string($matchKey) || trim($matchKey) !== $matchKey ||
			!preg_match('/\A[^\x00-\x20\x7f]{1,512}\z/u', $matchKey)) {
			exitWithError(400, "Match key must contain 1 to 512 characters without whitespace or control characters");
		}

		// Validate the maximum cache age in seconds
		$cacheAge = $payload->maxCacheAgeSeconds ?? null;
		if (!is_int($cacheAge) || $cacheAge < 0 || $cacheAge > 2147483647) {
			exitWithError(400, "Cache age must be an integer from 0 to 2147483647");
		}

		// Validate the target endpoint
		$endpoint = $this->optionalText($payload, "targetEndpoint");
		if ($endpoint !== null) {
			$parts = parse_url($endpoint);
			if (strlen($endpoint) > 2048 || filter_var($endpoint, FILTER_VALIDATE_URL) === false ||
				!is_array($parts) || !isset($parts["host"], $parts["scheme"]) ||
				!in_array(strtolower($parts["scheme"]), array("http", "https"), true) ||
				isset($parts["user"]) || isset($parts["pass"])) {
				exitWithError(400, "Target endpoint must be an HTTP or HTTPS URL without embedded credentials");
			}
		}

		// Validate the additional URL parameters
		$params = $this->optionalText($payload, "additionalUrlParams");
		if ($params !== null && preg_match('/[\r\n]/', $params)) exitWithError(400, "Invalid additional URL parameters");
		
		// Determine the proxy type, defaulting to "named" if a target endpoint is provided, otherwise "direct"
		$proxyType = $payload->proxyType ?? ($endpoint !== null ? "named" : "direct");
		if (!in_array($proxyType, array("named", "direct"), true)) {
			exitWithError(400, "Proxy type must be named or direct");
		}
		if ($proxyType === "named" && $endpoint === null) {
			exitWithError(400, "Named proxies require a target endpoint");
		}
		if ($proxyType === "direct") {
			if ($endpoint !== null || $params !== null) {
				exitWithError(400, "Direct URL proxies cannot have a target endpoint or additional URL parameters");
			}
			$parts = parse_url(strpos($matchKey, "://") !== false ? $matchKey : "https://" . $matchKey);
			if (!is_array($parts) || !isset($parts["host"], $parts["scheme"]) ||
				!in_array(strtolower($parts["scheme"]), array("http", "https"), true) ||
				isset($parts["user"]) || isset($parts["pass"]) ||
				(strpos($matchKey, "://") === false && (isset($parts["query"]) || isset($parts["fragment"])))) {
				exitWithError(400, "Direct URL proxies require an allowed hostname/path or a full HTTP or HTTPS URL without embedded credentials");
			}
		}

		// Validate the additional headers
		$headers = $this->optionalText($payload, "additionalHeaders");
		if ($headers !== null) {
			$decoded = json_decode($headers);
			if (json_last_error() !== JSON_ERROR_NONE || !is_object($decoded)) {
				exitWithError(400, "Additional headers must be a JSON object");
			}
			foreach ($decoded as $name => $value) {
				if (!preg_match('/\A[!#$%&\x27*+.^_`|~0-9A-Za-z-]+\z/', $name) ||
					!is_string($value) || preg_match('/[\x00-\x1f\x7f]/', $value)) {
					exitWithError(400, "Additional headers require valid header names and string values without control characters");
				}
			}
		}

		// Return the validated and processed proxy configuration components
		return array($matchKey, $cacheAge, $endpoint, $params, $headers);
	}

	/**
	 * Function: requireRecord
	 * @param (string) $identifier
	 * @return (string) validated proxy configuration ID
	 * Function to verify that a proxy configuration exists in the current realm
	 */
	private function requireRecord($identifier) {
		$identifier = $this->validateId($identifier);
		$result = $this->dbRW->query("SELECT [PROXY_CONFIG_ID] FROM [dbo].[PROXY_CONFIG] WHERE [APP_REALM] = ? AND [PROXY_CONFIG_ID] = ?", array($this->appRealm, $identifier));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		if (!is_array($record)) exitWithError(404, "Proxy configuration not found");
		return $identifier;
	}

	/**
	 * Function: requireUniqueKey
	 * @param (string) $matchKey
	 * @param (string|null) $identifier
	 * @return () nothing
	 * Function to ensure a match key is unique in the current realm
	 */
	private function requireUniqueKey($matchKey, $identifier = null) {
		// Query the database to check if the match key already exists in the current realm
		$result = $this->dbRW->query("SELECT [PROXY_CONFIG_ID] FROM [dbo].[PROXY_CONFIG] WHERE [APP_REALM] = ? AND [MATCH_KEY] = ?", array($this->appRealm, $matchKey));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		
		// If a record exists and its ID does not match the provided identifier, the match key is not unique
		if (is_array($record) && (string)$record["PROXY_CONFIG_ID"] !== $identifier) {
			exitWithError(409, "Match key already exists in this realm");
		}
	}

	/**
	 * Function: listConfigs
	 * @param () none
	 * @return () nothing
	 * Function to return all proxy configurations in the current realm
	 */
	function listConfigs() {
		// Query the database for all proxy configurations in the current realm
		$result = $this->dbRW->query("SELECT [PROXY_CONFIG_ID], [MATCH_KEY], [MAX_CACHE_AGE_SECONDS], [TARGET_ENDPOINT], [ADDITIONAL_URL_PARAMS], [ADDITIONAL_HEADERS] FROM [dbo].[PROXY_CONFIG] WHERE [APP_REALM] = ? ORDER BY [MATCH_KEY] ASC", array($this->appRealm));
		
		// Initialize an array to hold the proxy configurations
		$configs = array();
		
		// Loop through each record and add it to the configs array
		while ($record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			// Add each proxy configuration to the array
			$configs[] = array(
				"proxyConfigId" => (string)$record["PROXY_CONFIG_ID"],
				"matchKey" => $record["MATCH_KEY"],
				"maxCacheAgeSeconds" => (int)$record["MAX_CACHE_AGE_SECONDS"],
				"targetEndpoint" => $record["TARGET_ENDPOINT"],
				"additionalUrlParams" => $record["ADDITIONAL_URL_PARAMS"],
				"additionalHeaders" => $record["ADDITIONAL_HEADERS"]
			);
		}
		sqlsrv_free_stmt($result);

		// Return the list of proxy configurations as JSON
		header("Cache-Control: no-store, private");
		exitWithJson(array("proxyConfigs" => $configs));
	}

	/**
	 * Function: createConfig
	 * @param (object) $payload
	 * @return () nothing
	 * Function to validate and create a proxy configuration
	 */
	function createConfig($payload) {
		$values = $this->validatePayload($payload);
		$this->requireUniqueKey($values[0]);
		$this->dbRW->query("INSERT INTO [dbo].[PROXY_CONFIG] ([APP_REALM], [MATCH_KEY], [MAX_CACHE_AGE_SECONDS], [TARGET_ENDPOINT], [ADDITIONAL_URL_PARAMS], [ADDITIONAL_HEADERS]) VALUES (?, ?, ?, ?, ?, ?)", array_merge(array($this->appRealm), $values));
		exitWithJson(array("success" => true, "message" => "Proxy configuration created"));
	}

	/**
	 * Function: updateConfig
	 * @param (string) $identifier
	 * @param (object) $payload
	 * @return () nothing
	 * Function to validate and update a proxy configuration
	 */
	function updateConfig($identifier, $payload) {
		$identifier = $this->requireRecord($identifier);
		$values = $this->validatePayload($payload);
		$this->requireUniqueKey($values[0], $identifier);
		$this->dbRW->query("UPDATE [dbo].[PROXY_CONFIG] SET [MATCH_KEY] = ?, [MAX_CACHE_AGE_SECONDS] = ?, [TARGET_ENDPOINT] = ?, [ADDITIONAL_URL_PARAMS] = ?, [ADDITIONAL_HEADERS] = ? WHERE [APP_REALM] = ? AND [PROXY_CONFIG_ID] = ?", array_merge($values, array($this->appRealm, $identifier)));
		exitWithJson(array("success" => true, "message" => "Proxy configuration updated"));
	}

	/**
	 * Function: deleteConfig
	 * @param (string) $identifier
	 * @return () nothing
	 * Function to delete a proxy configuration
	 */
	function deleteConfig($identifier) {
		$identifier = $this->requireRecord($identifier);
		$this->dbRW->query("DELETE FROM [dbo].[PROXY_CONFIG] WHERE [APP_REALM] = ? AND [PROXY_CONFIG_ID] = ?", array($this->appRealm, $identifier));
		exitWithJson(array("success" => true, "message" => "Proxy configuration deleted"));
	}
}