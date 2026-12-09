<?php
class userManagement {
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
	 * Function: findUserIdByUsername
	 * @param (string) $username
	 * @return (integer) $userId - 0 if not found
	 * Function to look up a user id by username
	 */
	private function findUserIdByUsername($username) {
		$sql = "SELECT TOP 1 USER_ID FROM USERS WHERE USERNAME = ?";
		$result = $this->dbRW->query($sql, array($username));
		$row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		return (is_array($row) && isset($row["USER_ID"])) ? (int)$row["USER_ID"] : 0;
	}

	/**
	 * Function: normalizeAllowedAppRealms
	 * @param (string) $value
	 * @return (string) normalized allowed application realms
	 * Function to normalize and validate allowed application realms
	 */
	private function normalizeAllowedAppRealms($value) {
		// Validate that the value is a string
		if (!is_string($value)) exitWithError(400, "Allowed application realms must be a delimited string");
		
		// loop through each part of the delimited string and validate it
		$realms = array();
		foreach (preg_split('/[,;|]+/', $value) as $part) {
			$realm = trim($part);
			if ($realm === "") continue;
			if (!in_array($realm, array("internal", "public"), true)) {
				exitWithError(400, "Allowed application realms must be internal or public");
			}
			$realms[] = $realm;
		}

		// Return the normalized and validated allowed application realms as a comma-separated string
		return implode(",", array_values(array_intersect(array("internal", "public"), $realms)));
	}

	/**
	 * Function: getAllowedAppRealms
	 * @param (integer) $userId
	 * @return (array) allowed application realms
	 * Function to retrieve the enabled user's allowed application realms
	 */
	function getAllowedAppRealms($userId) {
		// Query the database for the allowed application realms of the enabled user
		$result = $this->dbRW->query("SELECT ALLOWED_APP_REALMS FROM USERS WHERE USER_ID = ? AND ENABLED = 1", array($userId));
		$row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);

		// If no row is returned, the user is not enabled or does not exist
		if (!is_array($row)) exitWithError(403, "Enabled user account required");
		$value = $this->normalizeAllowedAppRealms(isset($row["ALLOWED_APP_REALMS"]) ? $row["ALLOWED_APP_REALMS"] : "");
		
		// Return the allowed application realms as an array
		return $value === "" ? array() : explode(",", $value);
	}

	/**
	 * Function: requireAppRealm
	 * @param (integer) $userId
	 * @param (string|null) $requestedRealm
	 * @return (string) authorized application realm
	 * Function to require access to the requested or default application realm
	 */
	function requireAppRealm($userId, $requestedRealm) {
		// Retrieve the allowed application realms for the user
		$allowedRealms = $this->getAllowedAppRealms($userId);
		
		// If no specific realm is requested, use the default application realm
		if ($requestedRealm === null) $requestedRealm = APP_REALM;
		
		// Check if the requested realm is valid and allowed for the user
		if (!is_string($requestedRealm) || !in_array($requestedRealm, $allowedRealms, true)) {
			exitWithError(403, "You do not have access to the requested application realm");
		}

		// Return the authorized application realm
		return $requestedRealm;
	}

	/**
	 * Function: listUsers
	 * @param () none
	 * @return () nothing
	 * Function to list user accounts
	 */
	function listUsers() {
		// Build the SQL query to fetch all users
		$sql = "
			SELECT
				U.USERNAME,
				U.USER_TYPE,
				U.USER_EMAIL,
				U.ALLOWED_APP_REALMS,
				U.ENABLED
			FROM USERS U
			ORDER BY U.USERNAME ASC
		";

		// Execute the query to fetch all users	
		$result = $this->dbRW->query($sql, array());

		// Initialize an array to hold the user records
		$users = array();

		// Iterate through the result set and populate the user records array
		while ($row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			if (!isset($row["USERNAME"])) continue;
			$username = (string)$row["USERNAME"];
			if (!isset($users[$username])) {
				$users[$username] = array(
					"username" => $username,
					"userType" => isset($row["USER_TYPE"]) ? (string)$row["USER_TYPE"] : "",
					"userEmail" => isset($row["USER_EMAIL"]) ? (string)$row["USER_EMAIL"] : "",
					"allowedAppRealms" => isset($row["ALLOWED_APP_REALMS"]) ? (string)$row["ALLOWED_APP_REALMS"] : "",
					"enabled" => isset($row["ENABLED"]) ? (bool)$row["ENABLED"] : false
				);
			}
		}
		sqlsrv_free_stmt($result);

		// Return the list of users
		exitWithJson(array("users" => array_values($users)));
	}

	/**
	 * Function: createUser
	 * @param (string) $username
	 * @param (string) $userType
	 * @param (string) $userEmail
	 * @param (string) $password
	 * @param (string) $confirmPassword
	 * @param (string) $allowedAppRealms - comma-, semicolon-, or pipe-delimited realms
	 * @return () nothing
	 * Function to validate and create an enabled user account
	 */
	function createUser($username, $userType, $userEmail, $password, $confirmPassword, $allowedAppRealms = "") {
		// Normalize the allowed application realms
		$allowedAppRealms = $this->normalizeAllowedAppRealms($allowedAppRealms);
		
		// Validate the username
		if (!is_string($username)) exitWithError(400, "Username is required");
		$username = trim($username);
		if ($username === "" || strlen($username) > 128) exitWithError(400, "Username must be between 1 and 128 characters");
		
		// Validate the user type
		if (!is_string($userType) || !in_array(trim($userType), array("Administrator", "Regular"), true)) exitWithError(400, "Invalid user type");
		$userType = trim($userType);
		
		// Validate the user email
		if (!is_string($userEmail)) exitWithError(400, "User email must be a string");
		$userEmail = trim($userEmail);
		if (strlen($userEmail) > 255 || ($userEmail !== "" && filter_var($userEmail, FILTER_VALIDATE_EMAIL) === false)) {
			exitWithError(400, "Enter a valid email address no longer than 255 characters");
		}
		if ($userEmail === "") $userEmail = null;
		
		// Validate the password
		if (!is_string($password) || !is_string($confirmPassword) || $password === "") exitWithError(400, "A password is required");
		if (!hash_equals($password, $confirmPassword)) exitWithError(400, "The passwords do not match");
		
		// Check the password length
		$passwordLength = preg_match_all('/./us', $password, $characters);
		if ($passwordLength === false || $passwordLength < 8 || $passwordLength > 128) {
			exitWithError(400, "Passwords must be between 8 and 128 characters");
		}

		// Check if the username already exists
		if ($this->findUserIdByUsername($username) > 0) exitWithError(409, "Username already exists");

		// Hash the password and insert the new user into the database
		$passwordHash = password_hash($password, PASSWORD_DEFAULT);

		// Prepare the SQL statement for inserting the new user
		$insertSql = "INSERT INTO USERS (USERNAME, USER_TYPE, USER_EMAIL, ALLOWED_APP_REALMS, ENABLED, PASSWORD_HASH) VALUES (?, ?, ?, ?, 1, ?)";
		
		// Execute the SQL statement to insert the new user
		$this->dbRW->query($insertSql, array($username, $userType, $userEmail, $allowedAppRealms, $passwordHash), SQLSRV_CURSOR_FORWARD);
		
		// Return a success response
		exitWithJson(array("message" => "User created", "username" => $username, "success" => true));
	}

	/**
	 * Function: updateUser
	 * @param (string) $username
	 * @param (boolean) $enabled
	 * @param (string) $userType
	 * @param (string) $userEmail
	 * @param (string) $password
	 * @param (string) $confirmPassword
	 * @param (string) $actorUsername
	 * @param (string|null) $allowedAppRealms - null preserves the existing value
	 * @return () nothing
	 * Function to update a user's account type, email, enabled flag, and password
	 */
	function updateUser($username, $enabled, $userType, $userEmail, $password, $confirmPassword, $actorUsername, $allowedAppRealms = null) {
		// Normalize the allowed app realms if provided
		if ($allowedAppRealms !== null) $allowedAppRealms = $this->normalizeAllowedAppRealms($allowedAppRealms);
		
		// Validate username
		$username = trim((string)$username);
		if ($username === "") exitWithError(400, "Username is required");
		if (!is_string($userType)) exitWithError(400, "User type is required");
		
		// Validate user type
		$userType = trim($userType);
		if (!in_array($userType, array("Administrator", "Regular"), true)) exitWithError(400, "Invalid user type");
		
		// Validate user email
		if (!is_string($userEmail)) exitWithError(400, "User email must be a string");
		
		// Trim and validate the user email
		$userEmail = trim($userEmail);
		if (strlen($userEmail) > 255 || ($userEmail !== "" && filter_var($userEmail, FILTER_VALIDATE_EMAIL) === false)) {
			exitWithError(400, "Enter a valid email address no longer than 255 characters");
		}
		if ($userEmail === "") $userEmail = null;

		// Validate passwords
		if (!is_string($password) || !is_string($confirmPassword)) exitWithError(400, "Passwords must be strings");
		if (($password === "") !== ($confirmPassword === "")) exitWithError(400, "Enter and confirm the new password");
		if ($password !== "" && !hash_equals($password, $confirmPassword)) exitWithError(400, "The new passwords do not match");
		if ($password !== "") {
			$passwordLength = preg_match_all('/./us', $password, $characters);
			if ($passwordLength === false || $passwordLength < 8 || $passwordLength > 128) {
				exitWithError(400, "New passwords must be between 8 and 128 characters");
			}
		}
		if (!$enabled && strcasecmp($username, (string)$actorUsername) === 0) exitWithError(400, "You cannot disable your own account");

		// Find the user ID by username
		$userId = $this->findUserIdByUsername($username);
		if ($userId <= 0) exitWithError(404, "User not found");

		// Update the user record based on whether a new password is provided
		if ($password === "") {
			// Update user without changing the password
			$updateSql = "UPDATE USERS SET USER_TYPE = ?, USER_EMAIL = ?, ENABLED = ?, ALLOWED_APP_REALMS = COALESCE(?, ALLOWED_APP_REALMS) WHERE USER_ID = ?";
			$this->dbRW->query($updateSql, array($userType, $userEmail, $enabled ? 1 : 0, $allowedAppRealms, $userId), SQLSRV_CURSOR_FORWARD);
		} else {
			// Update user with new password
			$passwordHash = password_hash($password, PASSWORD_DEFAULT);
			$updateSql = "UPDATE USERS SET USER_TYPE = ?, USER_EMAIL = ?, ENABLED = ?, PASSWORD_HASH = ?, ALLOWED_APP_REALMS = COALESCE(?, ALLOWED_APP_REALMS) WHERE USER_ID = ?";
			$this->dbRW->query($updateSql, array($userType, $userEmail, $enabled ? 1 : 0, $passwordHash, $allowedAppRealms, $userId), SQLSRV_CURSOR_FORWARD);
		}

		// Return a success response
		exitWithJson(array("message" => "User updated", "username" => $username, "success" => true));
	}

	/**
	 * Function: deleteUser
	 * @param (string) $username
	 * @param (string) $actorUsername
	 * @return () nothing
	 * Function to delete a user account
	 */
	function deleteUser($username, $actorUsername) {
		// Validate username for deletion
		if (!is_string($username)) exitWithError(400, "Username is required");
		
		// Ensure actor username is a string
		if (!is_string($actorUsername)) exitWithError(400, "Actor username is required");
		$actorUsername = trim($actorUsername);

		$username = trim($username);
		if ($username === "" || strlen($username) > 128) exitWithError(400, "Username must be between 1 and 128 characters");
		if (strcasecmp($username, (string)$actorUsername) === 0) exitWithError(400, "You cannot delete your own account");

		// Build and execute the delete query
		$sql = "
			SET NOCOUNT ON;
			DELETE FROM [dbo].[USERS] WHERE USERNAME = ?;
			SELECT @@ROWCOUNT AS DELETED;
		";
		$result = $this->dbRW->query($sql, array($username));

		// Check if the delete operation affected any rows
		$row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);

		// If no rows were deleted, the user was not found
		if (!is_array($row) || empty($row["DELETED"])) exitWithError(404, "User not found");

		// Return a success response for the deletion
		exitWithJson(array("message" => "User deleted", "username" => $username, "success" => true));
	}
}
?>
