<?php
class analytics {
	/**
	 * Class variables
	 */
	private $dbRW;
	private $appRealm;
	private $maxEventsPerRequest = 10; // Maximum number of events allowed per request
	private static $maxMetaLength = 4000; // Maximum length of metadata per event
	private static $maxTokenRequestsPerMinutePerSession = 120; // Clients renew a token every five minutes per tab
	private static $maxRecordRequestsPerMinutePerSession = 60; // Legitimate clients flush ~4 times/min/tab
	private static $tokenTtlSeconds = 360; // Token time-to-live in seconds

	/**
	 * Function: __construct
	 * @param (string) $appRealm
	 * @return () nothing
	 * Constructor
	 */
	function __construct($appRealm) {
		// Trim and validate the app realm
		$this->appRealm = trim((string)$appRealm);
		if ($this->appRealm === "") exitWithError(500, "APP_REALM is not configured");
	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		
	}

	/**
	 * Function: generateToken
	 * @param () none
	 * @return (string) $token
	 * Function that issues a short-lived analytics token, storing it in the PHP
	 * session so it can later be matched/expired without any shared secret. The
	 * previous token is kept (until its own TTL lapses) so an in-flight POST built
	 * with it doesn't get rejected just because a renewal was issued concurrently.
	 */
	public function generateToken() {
		// Ensure the session is active before generating a token
		if (session_status() !== PHP_SESSION_ACTIVE) session_start();

		// Generate a new random token for analytics
		$token = bin2hex(random_bytes(16));

		// Preserve the current token as the previous token if it exists
		if (!empty($_SESSION["analyticsToken"]["token"])) {
			$_SESSION["analyticsPreviousToken"] = $_SESSION["analyticsToken"];
		}

		// Store the newly generated token in the session with its issuance time
		$_SESSION["analyticsToken"] = array("token" => $token, "issued" => time());

		// Return the newly generated token to the caller
		return $token;
	}

	/**
	 * Function: isTokenValid
	 * @param (string) $token
	 * @return (bool) true if the token matches the current or previous session token and hasn't expired
	 * Function that verifies a token was issued by this session and hasn't expired. Accepts the
	 * immediately preceding token too, so a request racing a concurrent renewal isn't rejected.
	 */
	private function isTokenValid($token) {
		// Validate the input token
		if (empty($token) || !is_string($token)) return false;

		// Ensure the session is active before checking the token
		if (session_status() !== PHP_SESSION_ACTIVE) session_start();

		// Check the current and previous tokens for validity
		foreach (array("analyticsToken", "analyticsPreviousToken") as $key) {
			if (empty($_SESSION[$key]) || empty($_SESSION[$key]["token"])) continue;
			if (!hash_equals($_SESSION[$key]["token"], $token)) continue;
			if ((time() - (int)$_SESSION[$key]["issued"]) > self::$tokenTtlSeconds) continue;
			return true;
		}

		// If no valid token was found, return false
		return false;
	}

	/**
	 * Function: respondWithToken
	 * @param () none
	 * @return () nothing
	 * Function that returns a freshly issued analytics token as JSON
	 */
	public function respondWithToken() {
		// Enforce a per-session rate limit for token requests
		self::enforceSessionRateLimit("token", self::$maxTokenRequestsPerMinutePerSession);

		// Respond with a newly issued analytics token as JSON
		exitWithJson(array("token" => $this->generateToken()));
	}

	/**
	 * Function: parseToWkt
	 * @param (mixed) $geomInput - The geometry input (WKT string, coordinate string, or GeoJSON)
	 * @return (string|null) WKT representation of the geometry, or null if invalid
	 * Function that parses geometry input to WKT format
	 */
	private function parseToWkt($geomInput) {
		// Return null if the geometry input is empty
		if (empty($geomInput)) return null;

		// Convert arrays to objects for uniform handling
		if (is_array($geomInput) || is_object($geomInput)) {
			$geomObj = (object)$geomInput;
		} else if (is_string($geomInput)) {
			// Trim the input string and check if it's empty
			$trimmed = trim($geomInput);
			if ($trimmed === "") return null;

			// Check if the input is already in WKT format (starts with POINT, LINESTRING, POLYGON, etc.)
			if (preg_match('/^(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\s*\(/i', $trimmed)) {
				return $trimmed;
			}

			// Check if the input is a coordinate string formatted as "lon, lat" or "lon lat" (e.g. "-123.456, 48.789")
			if (preg_match('/^\s*(-?\d+(?:\.\d+)?)\s*[\s,]\s*(-?\d+(?:\.\d+)?)\s*$/', $trimmed, $matches)) {
				return "POINT(" . $matches[1] . " " . $matches[2] . ")";
			}

			// Try decoding the input as a GeoJSON string
			$decoded = json_decode($trimmed);
			if (json_last_error() === JSON_ERROR_NONE && (is_object($decoded) || is_array($decoded))) {
				$geomObj = (object)$decoded;
			} else {
				return null;
			}
		} else {
			return null;
		}

		// Check if the decoded object has a valid GeoJSON type and coordinates
		if (isset($geomObj->type) && isset($geomObj->coordinates)) {
			$type = strtoupper($geomObj->type);
			if ($type === "POINT" && is_array($geomObj->coordinates) && count($geomObj->coordinates) >= 2
				&& is_numeric($geomObj->coordinates[0]) && is_numeric($geomObj->coordinates[1])) {
				return "POINT(" . $geomObj->coordinates[0] . " " . $geomObj->coordinates[1] . ")";
			}
		}

		// If no valid WKT could be generated from the input, return null
		return null;
	}

	/**
	 * Function: isBotUserAgent
	 * @param (string) $userAgent - The user agent string to check
	 * @return (bool) true if the user agent is a bot, false otherwise
	 * Function that checks if the user agent belongs to a bot
	 */
	private function isBotUserAgent($userAgent) {
		// Return true if the user agent is empty
		if (empty($userAgent)) return true;

		// Normalize the user agent string for comparison
		$ua = strtolower(trim((string)$userAgent));
		if ($ua === "") return true;

		// Define patterns that indicate a bot user agent
		$botPatterns = array("bot", "crawler", "spider", "slurp", "bingpreview", "headless", "python-requests", "wget", "curl");
		
		// Check if the user agent contains any of the bot patterns
		foreach ($botPatterns as $pattern) {
			if (strpos($ua, $pattern) !== false) return true;
		}

		// If none of the bot patterns matched, return false
		return false;
	}

	/**
	 * Function: parseUserAgent
	 * @param (string|null) $userAgent - The user agent string to classify
	 * @return (array) array("browser" => string, "os" => string)
	 * Function that classifies the user agent into a browser and operating system
	 */
	private function parseUserAgent($userAgent) {
		// Return "Unknown" for both browser and OS if the user agent is null
		if ($userAgent === null) return array("browser" => "Unknown", "os" => "Unknown");

		// Order matters: Edge/Opera UAs also contain "Chrome/" and "Safari/".
		if (stripos($userAgent, "Edg/") !== false) $browser = "Edge";
		else if (stripos($userAgent, "OPR/") !== false || stripos($userAgent, "Opera") !== false) $browser = "Opera";
		else if (stripos($userAgent, "Chrome/") !== false) $browser = "Chrome";
		else if (stripos($userAgent, "Firefox/") !== false) $browser = "Firefox";
		else if (stripos($userAgent, "Safari/") !== false) $browser = "Safari";
		else $browser = "Other";

		// iOS UAs contain "Mac OS X", so check iPhone/iPad first.
		if (stripos($userAgent, "Windows") !== false) $os = "Windows";
		else if (stripos($userAgent, "iPhone") !== false || stripos($userAgent, "iPad") !== false) $os = "iOS";
		else if (stripos($userAgent, "Mac OS X") !== false) $os = "macOS";
		else if (stripos($userAgent, "Android") !== false) $os = "Android";
		else if (stripos($userAgent, "Linux") !== false) $os = "Linux";
		else $os = "Other";

		// Return the classified browser and operating system as an associative array
		return array("browser" => $browser, "os" => $os);
	}

	/**
	 * Function: enforceSessionRateLimit
	 * @param (string) $scope - distinguishes independent counters per endpoint (e.g. "token" vs "record")
	 * @param (integer) $limit - max requests allowed per session per minute for this scope
	 * @return () nothing - exits with 429 if the session has exceeded the allowed request rate
	 * Function that caps requests per PHP session using rolling timestamp counters.
	 */
	private function enforceSessionRateLimit($scope, $limit) {
		if (session_status() !== PHP_SESSION_ACTIVE) session_start();

		$now = time();
		if (!isset($_SESSION["analyticsRateLimit"]) || !is_array($_SESSION["analyticsRateLimit"])) {
			$_SESSION["analyticsRateLimit"] = array();
		}
		$timestamps = isset($_SESSION["analyticsRateLimit"][$scope]) && is_array($_SESSION["analyticsRateLimit"][$scope])
			? $_SESSION["analyticsRateLimit"][$scope]
			: array();
		$timestamps = array_values(array_filter($timestamps, function($timestamp) use ($now) {
			return is_int($timestamp) && $timestamp <= $now && ($now - $timestamp) < 60;
		}));

		if (count($timestamps) >= $limit) {
			$_SESSION["analyticsRateLimit"][$scope] = $timestamps;
			$retryAfter = max(1, 60 - ($now - min($timestamps)));
			header("Retry-After: " . $retryAfter);
			exitWithError(429, "Too many analytics requests");
		}

		$timestamps[] = $now;
		$_SESSION["analyticsRateLimit"][$scope] = $timestamps;
	}

	/**
	 * Function: recordEvents
	 * @param (string) $rawPostData - JSON encoded { events: [ {...}, ... ] }
	 * @return () nothing
	 * Function that validates and inserts a batch of analytics events
	 * Repairs accepted but invalid spatial geometry for analytics display; repairs
	 * can change the geometry type. Malformed WKT still fails during construction.
	 */
	function recordEvents($rawPostData) {
		// Decode the raw POST data as JSON
		$payload = json_decode((string)$rawPostData);
		
		// Ensure payload is an object with an events array
		if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload) || !isset($payload->events) || !is_array($payload->events)) {
			exitWithError(400, "Invalid analytics payload");
		}

		// Validate the analytics token
		if (!$this->isTokenValid(isset($payload->token) ? $payload->token : null)) {
			exitWithError(401, "Invalid or expired analytics token");
		}
		
		// Enforce session rate limit for recording events
		self::enforceSessionRateLimit("record", self::$maxRecordRequestsPerMinutePerSession);

		// Limit the number of events processed per request
		$events = array_slice($payload->events, 0, $this->maxEventsPerRequest);
		
		// Check if the user agent is a bot and reject if so
		$userAgent = isset($_SERVER["HTTP_USER_AGENT"]) ? substr($_SERVER["HTTP_USER_AGENT"], 0, 500) : null;
		if ($this->isBotUserAgent($userAgent)) {
			exitWithJson(array("received" => count($events), "inserted" => 0, "rejected" => "bot_user_agent"));
		}

		// Parse the user agent for browser and OS information
		$userAgentInfo = $this->parseUserAgent($userAgent);

		// Initialize the database connection for read/write operations
		$this->dbRW = new database("RW");

		// Prepare the SQL statement for inserting analytics events
		$insertSql = "
			INSERT INTO ANALYTICS
				(APP_REALM, CONFIG_NAME, SESSION_ID, CATEGORY, ACTION, LABEL, META, GEOMETRY, USER_AGENT, BROWSER, OPERATING_SYSTEM)
			VALUES (?, ?, ?, ?, ?, ?, ?, geometry::STGeomFromText(?, 4326).MakeValid(), ?, ?, ?)
		";

		// Iterate over each event and insert it into the database
		$insertedCount = 0;
		foreach ($events as $event) {
			if (!is_object($event)) continue;

			$category = isset($event->category) ? substr(trim((string)$event->category), 0, 50) : "";
			$action = isset($event->action) ? substr(trim((string)$event->action), 0, 50) : "";
			$sessionId = isset($event->sessionId) ? substr(trim((string)$event->sessionId), 0, 64) : "";
			if ($category === "" || $action === "" || $sessionId === "") continue;

			$configName = isset($event->configName) ? substr(trim((string)$event->configName), 0, 100) : null;
			$label = isset($event->label) ? substr(trim((string)$event->label), 0, 255) : null;
			$meta = (isset($event->meta) && !is_null($event->meta)) ? substr(json_encode($event->meta), 0, self::$maxMetaLength) : null;
			$geometry = isset($event->geometry) ? $this->parseToWkt($event->geometry) : null;

			$this->dbRW->query($insertSql, array($this->appRealm, $configName, $sessionId, $category, $action, $label, $meta, $geometry, $userAgent, $userAgentInfo["browser"], $userAgentInfo["os"]), SQLSRV_CURSOR_FORWARD);
			$insertedCount++;
		}

		$this->dbRW->disconnect();

		// Return the result as JSON
		exitWithJson(array("received" => count($events), "inserted" => $insertedCount));
	}

}
?>
