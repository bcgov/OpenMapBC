<?php
class configurationResource {
	/**
	 * Class variables
	 */
	private $dbRO;
	private $appRealm;
	private $appName;
	private $resourcePath;
	private $configurationRoot;
	private $resource;
	private $cacheDir;
	private $cacheDirLock;
	private $cacheFilePath;
	private static $binaryContentPrefix = "BINARY_BASE64_V1__:";
	private static $templateBinaryContentPrefix = "TEMPLATE_BASE64_V1__:";
	private $cacheMaxBytes = 52428800; // 50 MB - maximum size for cache before considered too large
	private $cacheMaxIdleSeconds = 604800; // 7 days in seconds - maximum idle time for cache before considered stale

	/**
	 * Function: __construct
	 * @param (string) $appRealm
	 * @param (string) $appName
	 * @param (string) $resourcePath
	 * @return () nothing
	 * Constructor
	 */
	function __construct($appRealm, $appName, $resourcePath) {
		// Initialize the cache directory for resource files
		$this->cacheDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . "resource" . DIRECTORY_SEPARATOR;

		// Transform parameters to strings and trim whitespace
		$this->appRealm = trim((string)$appRealm);
		$this->appName = trim((string)$appName);
		$this->resourcePath = trim(str_replace("\\", "/", (string)$resourcePath), "/");

		// Check for issues with the parameters
		if (empty($this->appRealm)) exitWithError(500, "APP_REALM is not configured");
		if (empty($this->appName)) exitWithError(400, "Missing CONFIG_NAME parameter");
		if ($this->appName === "." || strpos($this->appName, "/") !== false || strpos($this->appName, "\\") !== false) exitWithError(400, "Invalid app name");
		if (empty($this->resourcePath)) exitWithError(400, "Missing resource_path parameter");
		if (strpos($this->appRealm, "..") !== false || strpos($this->appName, "..") !== false || strpos($this->resourcePath, "..") !== false) exitWithError(400, "Invalid resource path");
		if (preg_match('/[\x00]/', $this->appRealm . $this->appName . $this->resourcePath)) exitWithError(400, "Invalid resource path");
	
		// Build the empty resource object
		$this->resource = (object)array(
			"appName" => $this->appName,
			"resourcePath" => $this->resourcePath,
			"content" => null,
			"contentType" => null,
			"contentSource" => null
		);

		// Set configuration root directory
		$this->configurationRoot = realpath(implode(DIRECTORY_SEPARATOR, [__DIR__, "..", "..", "..", "configuration"]));

		// Get the resource
		$this->getResource();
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
	 * Function: returnContentTypeByPath
	 * @param (string) $resourcePath
	 * @return (string) mime type
	 * Function to infer a content type from the resource path
	 */
	function returnContentTypeByPath($resourcePath) {
		$resourcePath = strtolower(trim((string)$resourcePath));
		$extension = pathinfo($resourcePath, PATHINFO_EXTENSION);
		switch ($extension) {
			case "js": return "application/javascript; charset=UTF-8";
			case "css": return "text/css; charset=UTF-8";
			case "html":
			case "htm": return "text/html; charset=UTF-8";
			case "json": return "application/json; charset=UTF-8";
			case "geojson": return "application/geo+json; charset=UTF-8";
			case "svg": return "image/svg+xml";
			case "png": return "image/png";
			case "jpg":
			case "jpeg": return "image/jpeg";
			case "gif": return "image/gif";
			case "webp": return "image/webp";
			case "ico": return "image/x-icon";
			case "txt": return "text/plain; charset=UTF-8";
			case "xml": return "application/xml; charset=UTF-8";
			case "woff": return "font/woff";
			case "woff2": return "font/woff2";
			case "ttf": return "font/ttf";
			case "otf": return "font/otf";
			case "mp4": return "video/mp4";
			default: return "application/octet-stream";
		}
	}

	/**
	 * Function: encodeBinaryContent
	 * @param (string) $content
	 * @return (string) encoded content suitable for the text-backed RESOURCE table
	 * Function to preserve uploaded binary resources in the existing text column
	 */
	public static function encodeBinaryContent($content) {
		return self::$binaryContentPrefix . base64_encode((string)$content);
	}

	/**
	 * Function to preserve arbitrary template bytes in the text-backed RESOURCE table.
	 */
	public static function encodeTemplateContent($content) {
		if (preg_match('/[\x00\x80-\xFF]/', $content) === 0 &&
			strpos($content, self::$binaryContentPrefix) !== 0 &&
			strpos($content, self::$templateBinaryContentPrefix) !== 0) return $content;
		return self::$templateBinaryContentPrefix . hash("sha256", $content) . ":" . base64_encode($content);
	}

	/**
	 * Function: decodeBinaryContent
	 * @param (string) $content
	 * @param (string|null) $resourcePath
	 * @return (string) original binary content when marked, otherwise the input
	 * Function to restore binary resource bytes from the text-backed RESOURCE table
	 */
	public static function decodeBinaryContent($content, $resourcePath = null) {
		if (is_string($content) && preg_match('/\A' . self::$templateBinaryContentPrefix . '([a-f0-9]{64}):(.*)\z/s', $content, $matches)) {
			$decoded = base64_decode($matches[2], true);
			if ($decoded === false || !hash_equals($matches[1], hash("sha256", $decoded))) {
				logError("Invalid encoded template resource content");
				exitWithError(500, "Invalid encoded resource content");
			}
			return $decoded;
		}
		if (!is_string($content) || strpos($content, self::$binaryContentPrefix) !== 0) return $content;
		if ($resourcePath !== null) {
			$extension = strtolower(pathinfo((string)$resourcePath, PATHINFO_EXTENSION));
			if (!in_array($extension, array("svg", "png", "jpg", "jpeg", "gif", "webp", "ico"), true)) return $content;
		}
		$decoded = base64_decode(substr($content, strlen(self::$binaryContentPrefix)), true);
		return $decoded === false ? $content : $decoded;
	}

	/**
	 * Function: openCache
	 * @param (array) $record
	 * @return (boolean) whether the cache is available
	 * Function to open the cache directory and select the active version's cache file
	 */
	private function openCache($record) {
		// Ensure the parent directory of the cache is not a symbolic link
		if (is_link(dirname($this->cacheDir))) {
			logWarn("Resource cache parent directory is a symbolic link");
			return false;
		}

		// Ensure the cache directory exists and is writable
		if (!is_dir($this->cacheDir) && !@mkdir($this->cacheDir, 0700, true) && !is_dir($this->cacheDir)) {
			logWarn("Could not create resource cache directory");
			return false;
		}

		// Ensure the cache directory is not a symbolic link
		if (is_link($this->cacheDir)) {
			logWarn("Resource cache directory is a symbolic link");
			return false;
		}

		// Ensure the cache directory has appropriate permissions and ownership on non-Windows systems
		if (DIRECTORY_SEPARATOR !== "\\") {
			$permissions = @fileperms($this->cacheDir);
			$owner = @fileowner($this->cacheDir);
			if ($permissions === false || ($permissions & 0077) !== 0 ||
				(function_exists("posix_geteuid") && ($owner === false || $owner !== posix_geteuid()))) {
				logWarn("Resource cache directory is not private");
				return false;
			}
		}

		// Keep cache cleanup from removing files while a request is using the directory.
		$lockPath = $this->cacheDir . DIRECTORY_SEPARATOR . ".lock";
		if (is_link($lockPath)) {
			logWarn("Resource cache directory lock is a symbolic link");
			return false;
		}

		$directoryLock = @fopen($lockPath, "c+b");
		if ($directoryLock === false) {
			logWarn("Could not open resource cache directory lock");
			return false;
		}
		if (!@chmod($lockPath, 0600) || !flock($directoryLock, LOCK_SH)) {
			fclose($directoryLock);
			logWarn("Could not secure or lock resource cache directory");
			return false;
		}
		$this->cacheDirLock = $directoryLock;

		// Versioned paths keep concurrent fills of different versions independent.
		$key = hash("sha256", serialize(array(
			__DIR__, DB_HOST, DB_PORT, DB_NAME, $this->appRealm, $this->appName, $this->resourcePath,
			(string)$record["RESOURCE_ID"], (string)$record["VERSION"]
		)));
		$file = $this->cacheDir . DIRECTORY_SEPARATOR . $key;
		if (is_link($file)) {
			logWarn("Resource cache file is a symbolic link");
			$this->closeCacheDirectory(false);
			return false;
		}

		$this->cacheFilePath = $file;
		return true;
	}

	/**
	 * Function: closeCacheDirectory
	 * @param (boolean) $collect
	 * @return () nothing
	 * Function to release the directory lock and optionally collect idle cache files
	 */
	private function closeCacheDirectory($collect) {
		// Check if the cache directory lock is a valid resource before attempting to release it
		if (!is_resource($this->cacheDirLock)) return;

		// Release the shared lock on the cache directory before closing it
		flock($this->cacheDirLock, LOCK_UN);
		
		// Perform garbage collection on idle cache files in the resource cache directory (only files 
		// matching the cache key pattern of 64-character SHA-256 hashes with optional ".lock" suffix)
		garbageCollector($this->cacheDir, $this->cacheMaxIdleSeconds, '/\A[a-f0-9]{64}(?:\.lock)?\z/', $this->cacheDirLock);

		// Close the cache directory lock after garbage collection
		fclose($this->cacheDirLock);
		$this->cacheDirLock = null;
	}

	/**
	 * Function: readCache
	 * @param (array) $record
	 * @return (string|boolean) cached content or false
	 * Function to read cached content matching the active resource version
	 */
	private function readCache($record) {
		if (!file_exists($this->cacheFilePath)) return false;
		$handle = @fopen($this->cacheFilePath, "rb");
		if ($handle === false) {
			logWarn("Could not open resource cache file");
			return false;
		}
		try {
			// Get the size of the cache file
			$size = fstat($handle);
			if ($size === false) {
				logWarn("Could not inspect resource cache file");
				return false;
			}
			if ($size["size"] === 0) return false;
			if ($size["size"] > $this->cacheMaxBytes + 1024) {
				logWarn("Resource cache file exceeds the size limit");
				return false;
			}

			// Read and validate the cache file header containing metadata
			$header = fgets($handle, 1024);
			$metadata = $header === false ? null : json_decode($header, true);
			if (!is_array($metadata) || !isset($metadata["id"], $metadata["version"], $metadata["length"], $metadata["hash"]) ||
				!is_string($metadata["id"]) || !is_string($metadata["version"]) ||
				!is_int($metadata["length"]) || !is_string($metadata["hash"])) {
				logWarn("Invalid resource cache metadata");
				return false;
			}
			if ((string)$metadata["id"] !== (string)$record["RESOURCE_ID"] ||
				(string)$metadata["version"] !== (string)$record["VERSION"]) return false;
		
			$content = stream_get_contents($handle);
			if ($content === false || strlen($content) !== $metadata["length"] || hash("sha256", $content) !== $metadata["hash"]) {
				logWarn("Invalid resource cache content");
				return false;
			}

			// Update the last-used time of the cache file to indicate recent access
			if (!@touch($this->cacheFilePath)) logWarn("Could not update resource cache last-used time");
			return $content;
		} finally {
			fclose($handle);
		}
	}

	/**
	 * Function: writeCache
	 * @param (array) $record
	 * @param (string) $content
	 * @return () nothing
	 * Function to cache resource content with its version and integrity metadata
	 */
	private function writeCache($record, $content) {
		// Skip caching if the content exceeds the maximum allowed cache size
		if (strlen($content) > $this->cacheMaxBytes) return;
		
		// Prepare the cache file header with metadata
		$header = json_encode(array(
			"id" => (string)$record["RESOURCE_ID"],
			"version" => (string)$record["VERSION"],
			"length" => strlen($content),
			"hash" => hash("sha256", $content)
		)) . "\n";

		// Ensure the cache directory exists and is writable
		$directory = realpath(dirname($this->cacheFilePath));
		if ($directory === false || !is_writable($directory)) {
			logWarn("Resource cache directory is not writable: " . dirname($this->cacheFilePath));
			return;
		}

		// Determine the temporary file name for writing the cache content
		$tempFileName = @tempnam($directory, "resource_");
		if ($tempFileName === false) {
			logWarn("Could not create temporary resource cache file in: " . $directory);
			return;
		}

		// Verify that the temporary file is within the cache directory and secure it
		if (realpath(dirname($tempFileName)) !== $directory) {
			$error = "Temporary resource cache file was created outside the cache directory";
		} elseif (!@chmod($tempFileName, 0600)) {
			$error = "Could not secure temporary resource cache file";
		} elseif (@file_put_contents($tempFileName, $header) !== strlen($header)) {
			$error = "Could not write temporary resource cache metadata";
		} elseif (@file_put_contents($tempFileName, $content, FILE_APPEND) !== strlen($content)) {
			$error = "Could not write temporary resource cache content";
		} elseif (!@rename($tempFileName, $this->cacheFilePath)) {
			$error = "Could not replace resource cache file";
		} else {
			return;
		}

		// If an error occurred, attempt to remove the temporary file and log the error
		if (!@unlink($tempFileName)) logWarn("Could not remove temporary resource cache file: " . $tempFileName);
		logWarn($error . ": " . $this->cacheFilePath);
	}

	/**
	 * Function: getResource
	 * @param () none
	 * @return () nothing
	 * Function to get a resource for a specified app and relative path
	 */
	function getResource() {
		// Check if the requested resource exists on disk (return it if it does)
		if ($this->configurationRoot !== false) {
			// Construct the disk path for the requested app within the configuration root
			$diskAppPath = $this->configurationRoot . DIRECTORY_SEPARATOR . str_replace("/", DIRECTORY_SEPARATOR, $this->appName);
			if (is_link($diskAppPath)) exitWithError(400, "Invalid resource path");
			$appRoot = realpath($diskAppPath);
			$configPrefix = rtrim($this->configurationRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
			if ($appRoot !== false && strncasecmp($appRoot, $configPrefix, strlen($configPrefix)) !== 0) exitWithError(400, "Invalid resource path");
			
			// Ensure the resolved app root is within the configuration root to prevent directory traversal attacks
			$diskPath = $diskAppPath . DIRECTORY_SEPARATOR . str_replace("/", DIRECTORY_SEPARATOR, $this->resourcePath);
			$pathParts = explode("/", $this->resourcePath);
			$pathCursor = $diskAppPath;
			foreach ($pathParts as $pathPart) {
				$pathCursor .= DIRECTORY_SEPARATOR . $pathPart;
				if (is_link($pathCursor)) exitWithError(400, "Invalid resource path");
			}

			// Resolve the full disk path for the requested resource and ensure it is within the app root
			$resolvedPath = realpath($diskPath);
			$appPrefix = ($appRoot !== false) ? rtrim($appRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR : "";
			if ($resolvedPath !== false && $appPrefix !== "" && strncasecmp($resolvedPath, $appPrefix, strlen($appPrefix)) !== 0) exitWithError(400, "Invalid resource path");
			if ($resolvedPath !== false && is_file($resolvedPath) && is_readable($resolvedPath)) {
				$content = file_get_contents($resolvedPath);
				if ($content !== false) {
					$this->resource->content = $content;
					$this->resource->contentType = $this->returnContentTypeByPath($this->resourcePath);
					$this->resource->contentSource = "Disk";
					return;
				}
			}
		}

		// Requested resource does not exist on disk, so check the active database version.
		$this->dbRO = new database("RO");
		$sql = "
			SELECT TOP 1
				RESOURCE_ID,
				VERSION
			FROM
				RESOURCE
			WHERE
				APP_REALM = ? AND CONFIG_NAME = ? AND PATH = ? AND IS_ACTIVE = 1
			ORDER BY VERSION DESC, RESOURCE_ID DESC
		";
		$result = $this->dbRO->query($sql, array($this->appRealm, $this->appName, $this->resourcePath));
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);

		// Ensure a valid record was retrieved from the database before proceeding
		if ($record === false) exitWithError(500, "Could not read resource version");
		if (!is_array($record)) exitWithError(404, "Resource not found");

		// Read versioned cache entries without taking the per-resource lock.
		$cacheAvailable = $this->openCache($record);
		$content = $cacheAvailable ? $this->readCache($record) : false;
		$resourceLock = false;
		if ($cacheAvailable && $content === false) {
			// Wait for one version-specific fill, then reuse its cache entry if available.
			$resourceLock = openCacheFillLock(
				$this->cacheFilePath . ".lock",
				function() use ($record) { return $this->readCache($record); },
				$content
			);
		}
		$this->resource->contentSource = $content === false ? "Database" : "Database (cached)";
		
		// If the resource is not found in the cache, read it from the database
		if ($content === false) {
			// Query the database for the selected resource content
			$sql = "
				SELECT 
					RESOURCE_ID, 
					VERSION, 
					DATA
				FROM RESOURCE
				WHERE RESOURCE_ID = ?
			";
			$result = $this->dbRO->query($sql, array($record["RESOURCE_ID"]));
			$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
			sqlsrv_free_stmt($result);
			
			// Ensure a valid record was retrieved from the database before proceeding
			if ($record === false) exitWithError(500, "Could not read resource content");
			if (!is_array($record) || !array_key_exists("DATA", $record)) exitWithError(404, "Resource not found");
			
			// Extract the resource content from the database record
			$content = $record["DATA"];
			if (is_resource($content)) $content = stream_get_contents($content);
			if ($content === false || is_null($content)) exitWithError(404, "Resource not found");
			$content = self::decodeBinaryContent((string)$content, $this->resourcePath);

			// Write only when this request holds the lock for the cache miss.
			if ($resourceLock !== false) $this->writeCache($record, $content);
		}

		// Release cache locks if they were opened
		if ($resourceLock !== false) {
			closeCacheFillLock($this->cacheFilePath . ".lock", $resourceLock);
		}
		if ($cacheAvailable) {
			$this->closeCacheDirectory(true);
		}

		// Set the resource content and content type for the response
		$this->resource->content = $content;
		$this->resource->contentType = $this->returnContentTypeByPath($this->resourcePath);
		$this->dbRO->disconnect();
	}

	/**
	 * Function: respondWithResource
	 * @param () none
	 * @return () nothing
	 * Function to respond to client with a resource
	 */	
	function respondWithResource() {
		$additionalHeaders = [
			"Content-Source: " . $this->resource->contentSource
		];
		exitWithContent($this->resource->content, $this->resource->contentType, 10, $additionalHeaders);
	}
}
?>
