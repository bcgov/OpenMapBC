<?php
class authorization {
	/**
	 * Class variables
	 */
	private $dbRO;

	// Sentinel Basic Auth username used to carry a signed bearer token instead of real credentials.
	// Apache reliably populates PHP_AUTH_USER/PW for Basic Auth even when raw header forwarding
	// (CGIPassAuth) isn't configured, which is not true for other Authorization schemes.
	const TOKEN_MARKER_USERNAME = "__token__";

	/**
	 * Function: __construct
	 * @param () none
	 * @return () nothing
	 * Constructor
	 */
	function __construct() {
		$this->dbRO = new database("RO");
	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		if ($this->dbRO) $this->dbRO->disconnect();
	}

	/**
	 * Function: isAuthenticatedRequest
	 * @param (string) $realm
	 * @param (integer) &$userId - set to the authenticated user's id on success
	 * @param (string|null) &$userType - set to the authenticated user's current type on success
	 * @return (string) username
	 * Function to authenticate credentials, require an enabled account, and allow only supported user types
	 */
	function isAuthenticatedRequest($realm = "OpenMapBC API", &$userId = null, &$userType = null) {
		// Retrieve basic auth credentials
		$credentials = $this->getBasicAuthCredentials();
		if (!is_array($credentials)) $this->challenge($realm);

		// Initialize user ID and type
		$userId = 0;
		$userType = null;
		
		// Check if the request uses a token instead of real credentials
		if (strcasecmp($credentials["username"], self::TOKEN_MARKER_USERNAME) === 0) {
			// Verify the token and extract claims
			$claims = adminToken::verify($credentials["password"]);
			if (!is_array($claims)) exitWithError(401, "Invalid or expired token");
			$userId = (int)$claims["userId"];
			$username = $claims["username"];
		} else {
			// Validate user credentials against the database
			if (!$this->isValidUser($credentials["username"], $credentials["password"], $userId, $userType)) $this->challenge($realm);
			$username = $credentials["username"];
		}

		// Ensure a valid user ID was obtained
		if ((int)$userId <= 0) $this->challenge($realm);

		// Retrieve the user's record from the database to ensure the account is enabled and get the current user type
		$sql = "SELECT TOP 1 USER_ID, USER_TYPE FROM USERS WHERE USER_ID = ? AND ENABLED = 1";
		$result = $this->dbRO->query($sql, array((int)$userId));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		if (!is_array($record) || !isset($record["USER_ID"])) $this->challenge($realm);
		$userType = isset($record["USER_TYPE"]) ? (string)$record["USER_TYPE"] : "";
		if (!in_array($userType, array("Administrator", "Regular"), true)) exitWithError(403, "Unsupported user type");

		// At this point, the user is authenticated and has a supported user type - return the username
		return $username;
	}

	/**
	 * Function: isAdministratorRequest
	 * @param (string) $realm
	 * @param (string|null) &$username - set to the authenticated username on success
	 * @return (string) username
	 * Function to authenticate an enabled account and require Administrator user type
	 */
	function isAdministratorRequest($realm = "OpenMapBC Admin", &$username = null) {
		$userId = null;
		$userType = null;
		$username = $this->isAuthenticatedRequest($realm, $userId, $userType);
		if ($userType !== "Administrator") exitWithError(403, "Administrator account required");
		return $username;
	}

	/**
	 * Function: getBasicAuthCredentials
	 * @param () none
	 * @return (array|null) credentials
	 * Function to read basic auth credentials from server variables and headers
	 */
	private function getBasicAuthCredentials() {
		if (isset($_SERVER["PHP_AUTH_USER"]) && isset($_SERVER["PHP_AUTH_PW"])) {
			return array(
				"username" => (string)$_SERVER["PHP_AUTH_USER"],
				"password" => (string)$_SERVER["PHP_AUTH_PW"]
			);
		}

		$header = "";
		if (isset($_SERVER["HTTP_AUTHORIZATION"])) $header = (string)$_SERVER["HTTP_AUTHORIZATION"];
		if ($header === "" && isset($_SERVER["REDIRECT_HTTP_AUTHORIZATION"])) $header = (string)$_SERVER["REDIRECT_HTTP_AUTHORIZATION"];

		if ($header === "" || stripos($header, "Basic ") !== 0) return null;

		$encoded = substr($header, 6);
		$decoded = base64_decode($encoded, true);
		if ($decoded === false) return null;

		$parts = explode(":", $decoded, 2);
		if (count($parts) !== 2) return null;

		return array(
			"username" => (string)$parts[0],
			"password" => (string)$parts[1]
		);
	}

	/**
	 * Function: isValidUser
	 * @param (string) $username
	 * @param (string) $password
	 * @param (integer) &$userId - set to the matching user id on success
	 * @param (string|null) &$userType - set to the matching user type on success
	 * @return (boolean) valid
	 * Function to validate a user against USERS and password hash
	 */
	private function isValidUser($username, $password, &$userId = 0, &$userType = null) {
		$username = trim((string)$username);
		$password = (string)$password;
		$userId = 0;
		$userType = null;

		if ($username === "" || $password === "") return false;

		$sql = "
			SELECT TOP 1
				USER_ID,
				USERNAME,
				USER_TYPE,
				PASSWORD_HASH,
				ENABLED
			FROM USERS
			WHERE USERNAME = ?
			ORDER BY USER_ID DESC
		";

		$result = $this->dbRO->query($sql, array($username));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);

		if (!is_array($record)) return false;
		if (!isset($record["USER_ID"])) return false;
		if (!isset($record["ENABLED"]) || (int)$record["ENABLED"] !== 1) return false;
		if (!isset($record["PASSWORD_HASH"])) return false;

		if (!password_verify($password, (string)$record["PASSWORD_HASH"])) return false;

		$userId = (int)$record["USER_ID"];
		$userType = isset($record["USER_TYPE"]) ? (string)$record["USER_TYPE"] : "";
		if (!in_array($userType, array("Administrator", "Regular"), true)) return false;
		return true;
	}

	/**
	 * Function: challenge
	 * @param (string) $realm
	 * @return () nothing
	 * Function to send a 401 challenge for HTTP Basic Auth
	 */
	private function challenge($realm) {
		$isAjax = isset($_SERVER["HTTP_X_REQUESTED_WITH"]) && strtolower($_SERVER["HTTP_X_REQUESTED_WITH"]) === "xmlhttprequest";
		if (!$isAjax) header('WWW-Authenticate: Basic realm="' . str_replace('"', '', (string)$realm) . '"');
		exitWithError(401, "authorization required");
	}
}
?>
