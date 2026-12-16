<?php
class analytics {
	/**
	 * Class variables
	 */
	private $dbRW;
	private $appRealm;
	private $cacheDir; // Directory for caching rate limit and analytics token files
	private $cacheMaxIdleSeconds = 1200; // 20 minutes - maximum idle time for cache before considered stale
	private $maxEventsPerRequest = 10; // Maximum number of events allowed per request
	private static $maxMetaLength = 4000; // Maximum length of metadata per event
	private static $maxTokenRequestsPerMinutePerIp = 120; // Maximum number of token requests allowed per minute per IP; clients renew a token every five minutes per tab
	private static $maxRecordRequestsPerMinutePerIp = 60; // Maximum number of record requests allowed per minute per IP; legitimate clients flush ~4 times/min/tab
	private static $tokenTtlSeconds = 360; // Token time-to-live in seconds

	/**
	 * Function: __construct
	 * @param (string) $appRealm
	 * @return () nothing
	 * Constructor
	 */
	function __construct($appRealm) {
		// Initialize the cache directory for rate limiting and analytics tokens
		$this->cacheDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . "analytics" . DIRECTORY_SEPARATOR;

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
		// Enforce IP-based rate limit for token requests
		self::enforceIpRateLimit("token", self::$maxTokenRequestsPerMinutePerIp);

		// Respond with a newly generated token as JSON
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
	 * Function: enforceIpRateLimit
	 * @param (string) $scope - distinguishes independent counters per endpoint (e.g. "token" vs "record")
	 * @param (integer) $limit - max requests allowed per IP per minute for this scope
	 * @return () nothing - exits with 429 if the client IP has exceeded the allowed request rate
	 * Function that caps requests per IP using a file-backed counter. Uses flock() so concurrent
	 * requests from the same IP can't race past the check (read-then-write is otherwise not atomic).
	 */
	private function enforceIpRateLimit($scope, $limit) {
		// Get the client's IP address, defaulting to "unknown" if not available
		$ip = getClientIP();

		// Ensure the cache directory exists, fail open if it can't be created
		if (!is_dir($this->cacheDir) && !@mkdir($this->cacheDir, 0700) && !is_dir($this->cacheDir)) return; // fail open rather than block legitimate traffic
		
		// Acquire a lock on the cache directory to prevent concurrent modifications
		$directoryLock = openCacheDirectoryLock($this->cacheDir);
		if ($directoryLock === false) return;
		
		// Try to ensure the directory lock is released properly
		try {
			// Perform garbage collection on idle rate limit files in the analytics cache directory
			// matching the cache key pattern of "RATE_" prefixed files
			garbageCollector($this->cacheDir, $this->cacheMaxIdleSeconds, '/^RATE_.*/', $directoryLock);
			if (!flock($directoryLock, LOCK_SH)) {
				logWarn("Could not lock analytics cache directory");
				return;
			}

			// Open the rate limit file for this IP and scope, creating it if it doesn't exist
			try {
				$cacheFile = $this->cacheDir . DIRECTORY_SEPARATOR . "RATE_" . $scope . "_" . md5($ip);
				$handle = @fopen($cacheFile, "c+");
				if ($handle === false) {
					logWarn("Could not open analytics rate limit file");
					return;
				}
				try {
					if (!flock($handle, LOCK_EX)) {
						logWarn("Could not lock analytics rate limit file");
						return;
					}

					$now = time();
					$contents = stream_get_contents($handle);
					$timestamps = json_decode((string)$contents, true);
					if (!is_array($timestamps)) $timestamps = array();
					$timestamps = array_values(array_filter($timestamps, function($timestamp) use ($now) { return ($now - $timestamp) < 60; }));

					$limitExceeded = count($timestamps) >= $limit;
					if (!$limitExceeded) {
						$timestamps[] = $now;
						ftruncate($handle, 0);
						rewind($handle);
						fwrite($handle, json_encode($timestamps));
						fflush($handle);
					}
					flock($handle, LOCK_UN);
				} finally {
					fclose($handle);
				}
			} finally {
				flock($directoryLock, LOCK_UN);
			}
		} finally {
			fclose($directoryLock);
		}

		// If the rate limit was exceeded, send a Retry-After header and exit with an error
		if ($limitExceeded) {
			$retryAfter = max(1, 60 - ($now - min($timestamps)));
			header("Retry-After: " . $retryAfter);
			exitWithError(429, "Too many analytics requests");
		}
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
		$payload = json_decode((string)$rawPostData);
		if (json_last_error() !== JSON_ERROR_NONE || !is_object($payload) || !isset($payload->events) || !is_array($payload->events)) {
			exitWithError(400, "Invalid analytics payload");
		}
		if (!$this->isTokenValid(isset($payload->token) ? $payload->token : null)) {
			exitWithError(401, "Invalid or expired analytics token");
		}
		self::enforceIpRateLimit("record", self::$maxRecordRequestsPerMinutePerIp);

		$events = array_slice($payload->events, 0, $this->maxEventsPerRequest);
		$userAgent = isset($_SERVER["HTTP_USER_AGENT"]) ? substr($_SERVER["HTTP_USER_AGENT"], 0, 500) : null;
		if ($this->isBotUserAgent($userAgent)) {
			exitWithJson(array("received" => count($events), "inserted" => 0, "rejected" => "bot_user_agent"));
		}

		$userAgentInfo = $this->parseUserAgent($userAgent);

		$this->dbRW = new database("RW");

		$insertSql = "
			INSERT INTO ANALYTICS
				(APP_REALM, CONFIG_NAME, SESSION_ID, CATEGORY, ACTION, LABEL, META, GEOMETRY, USER_AGENT, BROWSER, OPERATING_SYSTEM)
			VALUES (?, ?, ?, ?, ?, ?, ?, geometry::STGeomFromText(?, 4326).MakeValid(), ?, ?, ?)
		";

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

		exitWithJson(array("received" => count($events), "inserted" => $insertedCount));
	}

}
?>
