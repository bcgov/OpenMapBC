<?php

/*-------------------------------------------------------------
###############################################################

           File: class.proxy.php
        Creator: Volker Schunicht
        Purpose: PHP class to proxy and cache GET requests.
	   Required: dbo.PROXY_CONFIG and application database settings
		  Notes: This endpoint proxies data requests for the
                 the following reasons:
					- to avoid CORS restrictions.
					- cache results to remove burden from
					  upstream services
					- hide API keys or tokens from end user by 
					  injecting those keys/tokens at the proxy
 				 It ONLY allows configured proxies for APP_REALM.
				 Database settings are cached server-side for five minutes.
				 
		  Usage: https://example.com/api/proxy?src=<base64 encoded url to be proxied>
				 
				 https://example.com/api/proxy?src=MyNamedConfig&a=1&b=2
                         
###############################################################
-------------------------------------------------------------*/

class proxy {
	/**
	 * Class variables
	 */
	private $cacheDir; // The directory where proxy cache files are stored
	private $proxyConfigCacheKey; // The unique cache key for the proxy configuration
	private $proxyConfigCacheFileName; // The full cache file name for the proxy configuration
	private $proxyConfigCacheFileMaxAgeSeconds = 300; // 5 minutes - maximum age for proxy configuration cache before reloading from database
	private $proxyCacheFilesMaxAgeSeconds = 1; // Extended by the longest configured cache duration for individual proxy entries

	private $allProxyConfigs; // Array of all proxy configurations for the given application realm
	private $proxyConfig; // The selected proxy configuration for the current request
	private $startTimestamp; // The timestamp when the proxy request started
	private $package; // The content package retrieved from the cache or source
	
	/**
	 * Function: __construct
	 * @param (string) $appRealm (the server-configured application realm)
	 * @param (string) $src (a base64 encoded URL or a named proxy configuration)
	 * @return () nothing
	 * Constructor
	 */
	function __construct($appRealm, $src) {
		// Set the cache directory for proxy cache files
		$this->cacheDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . "proxy" . DIRECTORY_SEPARATOR;
		
		// Validate the application realm
		if (!is_string($appRealm) || trim($appRealm) === "") exitWithError(500, "APP_REALM is not configured");
		if (!preg_match('/\A[A-Za-z0-9_-]{1,100}\z/', $appRealm)) exitWithError(500, "APP_REALM must contain 1-100 letters, digits, underscores, or hyphens");
		
		// Generate a unique cache key for the proxy configuration based on the application realm and database connection details
		$this->proxyConfigCacheKey = hash("sha256", json_encode(array(__DIR__, DB_HOST, DB_PORT, DB_NAME, $appRealm)));

		// Determine the full cache file name for the proxy configuration based on the application realm
		$this->proxyConfigCacheFileName = $this->cacheDir . "_PROXY_CONFIG_" . $appRealm . ".json";
		
		// Load all proxy configurations for the given application realm
		$this->allProxyConfigs = $this->loadProxyConfigurations($appRealm);
		
		// Start timestamp
		$this->startTimestamp = microtime(true);

		// If the contents of $src are base64 encoded, then assume it's a URL to be directly proxied
		if ($this->isBase64Encoded($src)) {
			$remainder = strlen($src) % 4;
			$padded = $remainder !== 0 ? str_pad($src, strlen($src) + (4 - $remainder), '=') : $src;
			$url = base64_decode($padded);
			$this->getProxyConfiguration($url);

		// If the contents of $src is a regular string, assume its referencing a named config to be proxied
		} else {
			$this->getProxyConfiguration($src);
			$url = $this->proxyConfig->targetEndPoint;
			$url .= (!empty($this->proxyConfig->additionalUrlParams)) ? "?" . $this->proxyConfig->additionalUrlParams : "?";
			foreach ($_GET as $key => $value) {
				if ($key != "src") {
					if (substr($url, -1) != "&" ) $url .= "&";
					$url .= $key . "=" . $value;
				}
			}
		}

		// Open a lock on the cache directory to ensure safe concurrent access
		$directoryLock = openCacheDirectoryLock($this->cacheDir);
		$cacheLock = false;
		$cacheLockPath = null;
		
		// Attempt to acquire a lock on the cache directory for safe concurrent access
		try {
			$this->package = false;
			$cacheAvailable = $directoryLock !== false;
			
			// Perform garbage collection on the cache directory to remove old cache files
			if ($cacheAvailable) {
				garbageCollector($this->cacheDir, $this->proxyCacheFilesMaxAgeSeconds, '/^[0-9a-f]{64}$/', $directoryLock);
				if (flock($directoryLock, LOCK_SH)) {
					try {
						$this->package = $this->getCachedContent($url);
					} finally {
						flock($directoryLock, LOCK_UN);
					}
				} else {
					logWarn("Could not lock proxy cache directory for reading");
					$cacheAvailable = false;
				}
			}

			// If the package is not available in the cache, attempt to acquire a lock for filling the cache
			if ($this->package === false && $cacheAvailable && $this->proxyConfig->maxCacheAgeSeconds != 0) {
				$cacheLockPath = $this->generateCacheFilePath($url) . ".lock";
				$cacheLock = openCacheFillLock(
					$cacheLockPath,
					function() use ($url) { return $this->getCachedContent($url); },
					$this->package
				);
			}

			// Do not hold the directory lock while fetching the upstream response.
			if ($this->package === false) {
				$this->package = $this->getRemoteContent($url);
				if ($this->package !== false && $cacheAvailable && $cacheLock !== false) {
					if (flock($directoryLock, LOCK_SH)) {
						try {
							$this->cacheResponse($url, $this->package->content);
						} finally {
							flock($directoryLock, LOCK_UN);
						}
					} else {
						logWarn("Could not lock proxy cache directory for writing");
					}
				}
			}
		} finally {
			if ($cacheLock !== false) closeCacheFillLock($cacheLockPath, $cacheLock);
			if ($directoryLock !== false) fclose($directoryLock);
		}

		// Bail if the content retrieval failed
		if ($this->package === false) {
			exitWithError(500, "Could not retrieve content");
		}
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
	 * Function: loadProxyConfigurations
	 * @param (string) $appRealm application realm
	 * @return (array) proxy configurations
	 * Function to load proxy configurations from the cache or database
	 */
	private function loadProxyConfigurations($appRealm) {
		// Ensure the cache directory exists and is writable
		$directory = dirname($this->proxyConfigCacheFileName);
		if (!is_dir($directory) && !@mkdir($directory, 0700) && !is_dir($directory)) {
			exitWithError(500, "Could not create proxy configuration cache directory");
		}

		// Attempt to read the proxy configuration cache before acquiring the lock
		$configs = $this->readProxyConfigurationCache();
		if ($configs !== false) return $configs;

		// Acquire a lock on the proxy configuration cache to safely fill it if necessary
		$lockPath = $this->proxyConfigCacheFileName . ".lock";
		$cacheLock = openCacheFillLock(
			$lockPath,
			function() { return $this->readProxyConfigurationCache(); },
			$configs
		);
		if ($configs !== false) return $configs;

		// Load fresh configurations only after this request owns the cache-fill marker.
		$dbRO = new database("RO");
		$result = $dbRO->query("SELECT [MATCH_KEY], [MAX_CACHE_AGE_SECONDS], [TARGET_ENDPOINT], [ADDITIONAL_URL_PARAMS], [ADDITIONAL_HEADERS] FROM [dbo].[PROXY_CONFIG] WHERE [APP_REALM] = ? ORDER BY [PROXY_CONFIG_ID] ASC", array($appRealm));
		$configs = array();
		while (true) {
			$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
			if ($record === null) break;
			if ($record === false) exitWithError(500, "Could not read proxy configurations");
			$config = array("maxCacheAgeSeconds" => (string)$record["MAX_CACHE_AGE_SECONDS"]);
			foreach (array("TARGET_ENDPOINT" => "targetEndPoint", "ADDITIONAL_URL_PARAMS" => "additionalUrlParams", "ADDITIONAL_HEADERS" => "additionalHeaders") as $column => $property) {
				if ($record[$column] !== null && $record[$column] !== "") $config[$property] = $record[$column];
			}
			$configs[$record["MATCH_KEY"]] = $config;
		}
		sqlsrv_free_stmt($result);
		$dbRO->disconnect();

		// Close the cache-fill lock and write the cache if this request owns the lock
		if ($cacheLock !== false) {
			$cacheWritten = $this->writeProxyConfigurationCache($configs);
			closeCacheFillLock($lockPath, $cacheLock);
			if (!$cacheWritten) exitWithError(500, "Could not write proxy configuration cache");
		}

		// Return the loaded configurations to the caller
		return $configs;
	}

	/**
	 * Read a valid cached proxy configuration set.
	 * @return (array|boolean) configurations or false when the cache is missing or stale
	 */
	private function readProxyConfigurationCache() {
		if (is_link($this->proxyConfigCacheFileName)) {
			logWarn("Proxy configuration cache is a symbolic link");
			return false;
		}
		$handle = @fopen($this->proxyConfigCacheFileName, "rb");
		if ($handle === false) return false;
		try {
			$encoded = stream_get_contents($handle);
		} finally {
			fclose($handle);
		}
		if ($encoded === false) {
			logWarn("Could not read proxy configuration cache");
			return false;
		}
		$cached = json_decode($encoded, true);
		if (!is_array($cached) || !isset($cached["cacheKey"], $cached["fetchedAt"], $cached["configs"]) ||
			$cached["cacheKey"] !== $this->proxyConfigCacheKey ||
			!is_int($cached["fetchedAt"]) || !is_array($cached["configs"]) ||
			$cached["fetchedAt"] > time() || time() - $cached["fetchedAt"] >= $this->proxyConfigCacheFileMaxAgeSeconds) {
			return false;
		}
		return $cached["configs"];
	}

	/**
	 * Atomically write the proxy configuration cache.
	 * @param (array) $configs
	 * @return (boolean) whether the cache was written
	 */
	private function writeProxyConfigurationCache($configs) {
		$encoded = json_encode(array(
			"cacheKey" => $this->proxyConfigCacheKey,
			"fetchedAt" => time(),
			"configs" => $configs
		));
		if ($encoded === false) {
			logWarn("Could not encode proxy configuration cache");
			return false;
		}

		$directory = realpath(dirname($this->proxyConfigCacheFileName));
		if ($directory === false || !is_writable($directory)) {
			logWarn("Proxy configuration cache directory is not writable");
			return false;
		}
		$tempFileName = @tempnam($directory, "proxy_config_");
		if ($tempFileName === false) {
			logWarn("Could not create temporary proxy configuration cache file");
			return false;
		}

		if (realpath(dirname($tempFileName)) !== $directory) {
			$error = "Temporary proxy configuration cache file was created outside the cache directory";
		} elseif (!@chmod($tempFileName, 0600)) {
			$error = "Could not secure temporary proxy configuration cache file";
		} elseif (@file_put_contents($tempFileName, $encoded) !== strlen($encoded)) {
			$error = "Could not write temporary proxy configuration cache file";
		} elseif (!@rename($tempFileName, $this->proxyConfigCacheFileName)) {
			$error = "Could not replace proxy configuration cache file";
		} else {
			return true;
		}

		if (!@unlink($tempFileName)) logWarn("Could not remove temporary proxy configuration cache file: " . $tempFileName);
		logWarn($error . ": " . $this->proxyConfigCacheFileName);
		return false;
	}

	/**
	 * Function: generateCacheFilePath
	 * @param (string) $source The source URL for which to generate the proxy cache file path.
	 * @return (string) The full path to the proxy cache file.
	 * Function to generate the proxy cache file path for a given source URL.
	 */	
	private function generateCacheFilePath($source) {
		return $this->cacheDir . hash("sha256", json_encode(array($this->proxyConfigCacheKey, $this->proxyConfig, $source)));
	}
	
	/**
	 * Function: returnContent
	 * @param () none
	 * @return () nothing
	 * Function to deliver retrieved content to the client
	 */
	public function returnContent() {
		http_response_code(200);
		header("Proxy-Duration-Seconds: ". round(microtime(true) - $this->startTimestamp, 3));
		header("Content-Source: ". $this->package->contentSource);
		header("Cache-Control: public, max-age=" . $this->package->contentMaxAge);
		header("Expires: " . gmdate("D, d M Y H:i:s", $this->package->contentExpires) . " GMT");
		header("Content-Type: " . $this->package->contentType);
		header("Content-Length: " . strlen($this->package->content));
		exit($this->package->content);
	}

	/**
	 * Function: getRemoteContent
	 * @param (string) $source
	 * @return (object) response containing content and contentType
	 * Function to retrieve remote content
	 */
	private function getRemoteContent($source) {
		// Try to get the content and content type
		$ch = curl_init($source);

		// Prepare headers if additionalHeaders is set in the config
		$headers = [];
		if (isset($this->proxyConfig->additionalHeaders) && !empty($this->proxyConfig->additionalHeaders)) {
			$decodedHeaders = json_decode($this->proxyConfig->additionalHeaders, true);
			if (is_array($decodedHeaders)) {
				foreach ($decodedHeaders as $headerKey => $headerValue) {
					$headers[] = $headerKey . ': ' . $headerValue;
				}
			}
		}

		// Set cURL options for the request
		curl_setopt_array($ch, [
			CURLOPT_RETURNTRANSFER => true,
			CURLOPT_FOLLOWLOCATION => false,
			CURLOPT_SSL_VERIFYPEER => false,
			CURLOPT_SSL_VERIFYHOST => 0,
			CURLOPT_USERAGENT => "OpenMapBC/2.X",
			CURLOPT_TIMEOUT => 45,
			CURLOPT_ENCODING => ""
		]);

		// Apply additional headers if any were prepared
		if (!empty($headers)) {
			curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
		}

		// Execute the cURL request to fetch the remote content
		$content = curl_exec($ch);

		// Check for errors
		if (curl_errno($ch)) {
			exitWithError(500, "cURL Error: " . curl_error($ch));
		} else {
			$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
			$contentType = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
			if ($httpCode < 200 || $httpCode >= 300) {
				logError("Error from upstream service: " . $content);
				exitWithError($httpCode, "Error from upstream service");
			}
		}
		curl_close($ch);

		// Build response
		$response = new stdClass();
		$response->content = $content;
		$response->contentType = $contentType;
		$response->contentSource = "Live from upstream source";
		$response->contentMaxAge = $this->proxyConfig->maxCacheAgeSeconds;
		$response->contentExpires = time() + $this->proxyConfig->maxCacheAgeSeconds;
		$response->contentLastModified = $response->contentExpires;
		
		// Return the response object containing the fetched content and metadata
		return $response;
	}

	/**
	 * Function: getCachedContent
	 * @param (string) $source
	 * @return (object|boolean) response containing content and contentType, or false
	 * Function to retrieve a locally cached file if available and not expired
	 */
	private function getCachedContent($source) {
		// Ensure the fileinfo extension is loaded for MIME type detection
		if (!extension_loaded("fileinfo")) return false;

		// Return false if caching is disabled
		if ($this->proxyConfig->maxCacheAgeSeconds == 0) return false;

		// Generate the cache file path for the given source URL
		$cacheFileName = $this->generateCacheFilePath($source);

		// Check if the cache file exists and is still valid
		if (file_exists($cacheFileName)) {
			// Check if the cache file is still valid based on its modification time
			$cacheFileModified = filemtime($cacheFileName);
			if ($cacheFileModified === false) return false;
			
			// Calculate the remaining cache age for the cache file
			$now = time();
			$cacheAge = max(0, $now - $cacheFileModified);
			$remainingCacheAge = $this->proxyConfig->maxCacheAgeSeconds - $cacheAge;
			if ($remainingCacheAge <= 0) return false;
			
			// Read the cached content from the cache file
			$content = @file_get_contents($cacheFileName);
			if ($content === false) return false;
			
			// Define the response object to hold the cached content and metadata
			$response = new stdClass();
			$response->content = $content;

			// Determine the MIME type of the cached content
			$finfo = finfo_open(FILEINFO_MIME_TYPE);
			$response->contentType = finfo_file($finfo, $cacheFileName);
			$response->contentSource = "Cache";
			$response->contentMaxAge = $remainingCacheAge;
			$response->contentExpires = $now + $remainingCacheAge;
			$response->contentLastModified = $cacheFileModified;
			
			// Return the cached response object containing the content and metadata
			return $response;
		}

		// Cache file does not exist or is expired, return false
		return false;
	}

	/**
	 * Function: cacheResponse
	 * @param (string) $source
	 * @param (string) $content
	 * @return (boolean|null) false if caching is disabled, otherwise nothing
	 * Function to cache a response if configured to do so
	 */
	private function cacheResponse($source, $content) {
		// Return false if caching is disabled
		if ($this->proxyConfig->maxCacheAgeSeconds == 0) return false;
		
		// Generate the cache file path for the given source URL
		$cacheFileName = $this->generateCacheFilePath($source);

		// Write a complete temporary file in the cache directory before replacing the cache entry
		$directory = realpath($this->cacheDir);
		if ($directory === false || !is_writable($directory)) {
			logWarn("Proxy cache directory is not writable: " . $this->cacheDir);
			return;
		}

		$tempFileName = @tempnam($directory, "proxy_");
		if ($tempFileName === false) {
			logWarn("Could not create temporary proxy cache file in: " . $directory);
			return;
		}

		// tempnam can fall back to the system temporary directory if the requested directory is unavailable
		if (realpath(dirname($tempFileName)) !== $directory) {
			$error = "Temporary proxy cache file was created outside the cache directory";
		} elseif (@file_put_contents($tempFileName, $content) !== strlen($content)) {
			$error = "Could not write temporary proxy cache file";
		} elseif (!@rename($tempFileName, $cacheFileName)) {
			$error = "Could not replace proxy cache file";
		} else {
			return;
		}

		if (!@unlink($tempFileName)) logWarn("Could not remove temporary proxy cache file: " . $tempFileName);
		logWarn($error . ": " . $cacheFileName);
	}

	/**
	 * Function: isBase64Encoded
	 * @param (string) $string
	 * @return (boolean) isBase64Encoded
	 * Function to test whether a string is Base64 encoded
	 */
	private function isBase64Encoded($string) {
		// Return false if the string is empty
		if (empty($string)) return false;

		// Pad to a multiple of 4 if needed (= signs are often stripped from URLs)
		$remainder = strlen($string) % 4;
		if ($remainder !== 0) {
			$string = str_pad($string, strlen($string) + (4 - $remainder), '=');
		}

		// Must match the Base64 character set (A-Z, a-z, 0-9, +, /) with optional padding "="
		if (!preg_match('/^[A-Za-z0-9+\/]+=*$/', $string)) {
			return false;
		}

		// Decode the string with strict mode enabled
		$decoded = base64_decode($string, true);
		if ($decoded === false) {
			return false; // Decoding failed
		}

		// Check if the decoded value contains only printable characters
		// (Optional, adjust this check based on your use case)
		if (!preg_match('/^[\x20-\x7E]*$/', $decoded)) {
			return false; // Decoded result contains non-printable characters
		}

		// Re-encode the decoded result and compare it to the padded string
		return base64_encode($decoded) === $string;
	}

	/**
	 * Function: getProxyConfiguration
	 * @param (string) $pattern (the configuration match key or requested URL)
	 * @return () nothing
	 * Function to select the proxy configuration by name or URL pattern
	 */
	private function getProxyConfiguration($pattern) {
		// Build the default proxy config object
		$conf = new stdClass();
		$conf->allowed = false;
		$conf->name = "unknown";
		$conf->maxCacheAgeSeconds = 0;

		// Loop thru all of the proxy configurations to find the longest cache
		// setting.  Use this to set the garbage collector max cache age
		foreach ($this->allProxyConfigs as $key => $config) {
			if (array_key_exists("maxCacheAgeSeconds", $config)) {
				if (ctype_digit($config["maxCacheAgeSeconds"])) {
					if (((int) $config["maxCacheAgeSeconds"]) > $this->proxyCacheFilesMaxAgeSeconds) {
						$this->proxyCacheFilesMaxAgeSeconds = ((int) $config["maxCacheAgeSeconds"]);
					}
				}
			}
		}

		// Loop thru all of the proxy configurations to find and return
		// an EXACT match (i.e. [ICIS-FortisBC])
		foreach ($this->allProxyConfigs as $key => $config) {
			if (strtolower($pattern) == strtolower($key)) {
				$conf->allowed = true;
				$conf->name = $key;
				$this->proxyConfig = (object) array_merge((array) $conf, (array) $config);
				return;
			}
		}

		// Match URL entries by hostname and an optional path boundary.
		$parsedUrl = parse_url($pattern);
		if (
			$parsedUrl !== false &&
			isset($parsedUrl["scheme"], $parsedUrl["host"]) &&
			in_array(strtolower($parsedUrl["scheme"]), ["http", "https"], true) &&
			!isset($parsedUrl["user"]) &&
			!isset($parsedUrl["pass"])
		) {
			$requestHost = strtolower($parsedUrl["host"]);
			$requestPath = $parsedUrl["path"] ?? "/";

			// Loop through all proxy configurations to find a matching URL pattern
			foreach ($this->allProxyConfigs as $url => $config) {
				// Named proxies and full URLs are handled by the exact-match loop.
				if (isset($config["targetEndPoint"]) || strpos($url, "://") !== false) {
					continue;
				}

				// Parse the allowed URL to extract the host and path components
				$allowedUrl = parse_url("https://" . $url);
				if ($allowedUrl === false || !isset($allowedUrl["host"])) {
					continue;
				}

				// Skip if the allowed URL does not have a valid host component
				$allowedHost = strtolower($allowedUrl["host"]);

				// Preserve the www alias without allowing arbitrary subdomains.
				if ($requestHost !== $allowedHost && $requestHost !== "www." . $allowedHost) {
					continue;
				}

				// Preserve the request path for comparison with the allowed path
				$allowedPath = rtrim($allowedUrl["path"] ?? "", "/");

				// Skip if the request path does not match the allowed path exactly or as a subpath
				if ($allowedPath !== "" && $requestPath !== $allowedPath && strpos($requestPath, $allowedPath . "/") !== 0) {
					continue;
				}

				// If we reach this point, the request matches the allowed host and path
				$conf->allowed = true;
				$conf->name = $url;
				$this->proxyConfig = (object) array_merge((array) $conf, (array) $config);
				return;
			}
		}

		// Exit if the pattern is not allowed to be proxied, bail.
		exitWithError(400, "Registered proxy calls only! [" . $pattern . "] not allowed");
	}

}

?>