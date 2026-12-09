<?php
class environmentKeyManagement {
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
	 * Function: validateKeyName
	 * @param (string) $keyName
	 * @return (string) validated API key name
	 * Function to validate an API key name against the KEYS table format
	 */
	private function validateKeyName($keyName) {
		// Check if the key name is a valid string and matches the required pattern
		if (!is_string($keyName) || !preg_match('/\A[A-Za-z0-9][A-Za-z0-9_-]{0,99}\z/', $keyName)) {
			exitWithError(400, "Invalid API key name");
		}

		// Return the validated key name
		return $keyName;
	}

	/**
	 * Function: validateKeyValue
	 * @param (string) $keyValue
	 * @return (string) validated API key value
	 * Function to validate an API key value against the KEYS table format
	 */
	private function validateKeyValue($keyValue) {
		if (!is_string($keyValue) || $keyValue === "" || strlen($keyValue) > 2048 || strpos($keyValue, "\0") !== false) {
			exitWithError(400, "Invalid API key value");
		}
		return $keyValue;
	}

	/**
	 * Function: keyExists
	 * @param (string) $keyName
	 * @return (boolean) whether the API key exists
	 * Function to check whether the KEYS table contains an API key name
	 */
	private function keyExists($keyName) {
		// Check if the API key exists in the database
		$sql = "SELECT TOP 1 [API_KEY_NAME] FROM [dbo].[KEYS] WHERE [API_KEY_NAME] = ?";
		$result = $this->dbRW->query($sql, array($keyName));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		
		// Return whether the API key exists
		return is_array($record) && isset($record["API_KEY_NAME"]);
	}

	/**
	 * Function: listKeys
	 * @param () none
	 * @return () nothing
	 * Function to return all API key names and values
	 */
	function listKeys() {
		// Fetch all API keys from the database
		$sql = "SELECT 
					[API_KEY_NAME], 
					[API_KEY_VALUE] 
				FROM [dbo].[KEYS] 
				ORDER BY [API_KEY_NAME] ASC";
		$result = $this->dbRW->query($sql, array());
		
		// Initialize an array to hold the API keys
		$keys = array();

		// Loop through the result set and populate the keys array
		while ($record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			$keys[] = array(
				"apiKeyName" => (string)$record["API_KEY_NAME"],
				"apiKeyValue" => (string)$record["API_KEY_VALUE"]
			);
		}
		sqlsrv_free_stmt($result);

		// Return the list of API keys as a JSON response
		exitWithJson(array("keys" => $keys));
	}

	/**
	 * Function: createKey
	 * @param (string) $keyName
	 * @param (string) $keyValue
	 * @return () nothing
	 * Function to validate and create an API key
	 */
	function createKey($keyName, $keyValue) {
		// Validate the key name and value
		$keyName = $this->validateKeyName($keyName);
		$keyValue = $this->validateKeyValue($keyValue);
		if ($this->keyExists($keyName)) exitWithError(409, "API key name already exists");

		// Insert the new API key into the database
		$sql = "INSERT INTO [dbo].[KEYS] ([API_KEY_NAME], [API_KEY_VALUE]) VALUES (?, ?)";
		$this->dbRW->query($sql, array($keyName, $keyValue), SQLSRV_CURSOR_FORWARD);
		
		// Return a success response
		exitWithJson(array("message" => "Environment key created", "success" => true));
	}

	/**
	 * Function: updateKey
	 * @param (string) $originalKeyName
	 * @param (string) $keyName
	 * @param (string) $keyValue
	 * @return () nothing
	 * Function to validate and update an API key name and value
	 */
	function updateKey($originalKeyName, $keyName, $keyValue) {
		// Validate the original key name, new key name, and key value
		$originalKeyName = $this->validateKeyName($originalKeyName);
		$keyName = $this->validateKeyName($keyName);
		$keyValue = $this->validateKeyValue($keyValue);
		if (!$this->keyExists($originalKeyName)) exitWithError(404, "API key not found");
		
		// Check if the new key name already exists (if it's different from the original)
		if (strcasecmp($originalKeyName, $keyName) !== 0 && $this->keyExists($keyName)) {
			exitWithError(409, "API key name already exists");
		}

		// Update the API key in the database
		$sql = "UPDATE [dbo].[KEYS] SET [API_KEY_NAME] = ?, [API_KEY_VALUE] = ? WHERE [API_KEY_NAME] = ?";
		$this->dbRW->query($sql, array($keyName, $keyValue, $originalKeyName), SQLSRV_CURSOR_FORWARD);
		
		// Return a success response
		exitWithJson(array("message" => "Environment key updated", "success" => true));
	}

	/**
	 * Function: deleteKey
	 * @param (string) $keyName
	 * @return () nothing
	 * Function to validate and delete an API key
	 */
	function deleteKey($keyName) {
		// Validate the key name
		$keyName = $this->validateKeyName($keyName);
		if (!$this->keyExists($keyName)) exitWithError(404, "API key not found");

		// Delete the API key from the database
		$sql = "DELETE FROM [dbo].[KEYS] WHERE [API_KEY_NAME] = ?";
		$this->dbRW->query($sql, array($keyName), SQLSRV_CURSOR_FORWARD);

		// Return a success response
		exitWithJson(array("message" => "Environment key deleted", "success" => true));
	}
}
?>
