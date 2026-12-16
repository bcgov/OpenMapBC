<?php

/**
 * Function: getConfigValue
 * @param (string) $name
 * @return (string) $value
 * Function to get configuration value for passed name
 */
function getConfigValue($name) {
	global $config;
	return $config->getValue($name);
}

/**
 * Function: logInfo
 * @param (string) $message
 * @return () nothing
 * Function to log info
 */
function logInfo($message) {
	global $log;
	$log->info($message);
}

/**
 * Function: logWarn
 * @param (string) $message
 * @return () nothing
 * Function to log a warning
 */
function logWarn($message) {
	global $log;
	$log->warn($message);
}

/**
 * Function: logError
 * @param (string) $message
 * @return () nothing
 * Function to log an error
 */
function logError($message) {
	global $log;
	$log->error($message);
}

/**
 * Open a stable directory lock for coordinating cache access and cleanup.
 * @param (string) $directory
 * @return (resource|boolean) lock handle or false
 */
function openCacheDirectoryLock($directory) {
	$path = rtrim($directory, "/\\") . DIRECTORY_SEPARATOR . ".lock";
	if (is_link($path)) {
		logWarn("Cache directory lock is a symbolic link: " . $path);
		return false;
	}
	$handle = @fopen($path, "c+b");
	if ($handle === false) {
		logWarn("Could not open cache directory lock: " . $path);
		return false;
	}
	if (!@chmod($path, 0600)) {
		fclose($handle);
		logWarn("Could not secure cache directory lock: " . $path);
		return false;
	}
	return $handle;
}

/**
 * Open a temporary marker for a cache fill, waiting for another fill to finish.
 * @param (string) $lockPath
 * @param (callable) $cacheReader
 * @param (mixed) &$cachedValue
 * @param (integer) $staleSeconds
 * @return (resource|boolean) marker handle, or false if the cache was filled or locking failed
 */
function openCacheFillLock($lockPath, $cacheReader, &$cachedValue, $staleSeconds = 60) {
	$nextStaleCheck = 0;
	$createFailures = 0;
	while (true) {
		clearstatcache(true, $lockPath);
		if (is_link($lockPath)) {
			logWarn("Cache fill lock is a symbolic link: " . $lockPath);
			return false;
		}

		if (!file_exists($lockPath)) {
			$cachedValue = call_user_func($cacheReader);
			if ($cachedValue !== false) return false;

			$handle = @fopen($lockPath, "x+b");
			if ($handle !== false) {
				if (!flock($handle, LOCK_EX | LOCK_NB)) {
					@unlink($lockPath);
					fclose($handle);
					logWarn("Could not lock cache fill marker: " . $lockPath);
					return false;
				}
				if (!@chmod($lockPath, 0600)) {
					@unlink($lockPath);
					flock($handle, LOCK_UN);
					fclose($handle);
					logWarn("Could not secure cache fill marker: " . $lockPath);
					return false;
				}
				$cachedValue = call_user_func($cacheReader);
				if ($cachedValue !== false) {
					closeCacheFillLock($lockPath, $handle);
					return false;
				}
				return $handle;
			}

			clearstatcache(true, $lockPath);
			if (!file_exists($lockPath)) {
				$createFailures++;
				if ($createFailures >= 3) {
					logWarn("Could not create cache fill marker: " . $lockPath);
					return false;
				}
				usleep(100000);
				continue;
			}
		}

		$createFailures = 0;
		if (microtime(true) >= $nextStaleCheck) {
			$nextStaleCheck = microtime(true) + 1;
			clearstatcache(true, $lockPath);
			$staleHandle = @fopen($lockPath, "r+b");
			if ($staleHandle !== false) {
				$stat = fstat($staleHandle);
				$isStale = $stat !== false && time() - $stat["mtime"] >= $staleSeconds;
				if ($isStale && flock($staleHandle, LOCK_EX | LOCK_NB)) {
					if (!@unlink($lockPath)) {
						flock($staleHandle, LOCK_UN);
						fclose($staleHandle);
						logWarn("Could not remove stale cache fill marker: " . $lockPath);
						return false;
					}
					flock($staleHandle, LOCK_UN);
					fclose($staleHandle);
					continue;
				}
				fclose($staleHandle);
			}
		}

		usleep(100000);
	}
}

/**
 * Remove a cache-fill marker after filling or rechecking the cache.
 * @param (string) $lockPath
 * @param (resource) $handle
 * @return () nothing
 */
function closeCacheFillLock($lockPath, $handle) {
	if (!@unlink($lockPath)) logWarn("Could not remove cache fill marker: " . $lockPath);
	flock($handle, LOCK_UN);
	fclose($handle);
}

/**
 * Function: garbageCollector
 * @param (string) $directory
 * @param (integer) $maxCacheAge - measured in seconds
 * @param (string) $filePattern
 * @param (resource|null) $directoryLock
 * @return () nothing
 * Function to remove up to two old cache files, optionally coordinating with readers
 */
function garbageCollector($directory, $maxCacheAge, $filePattern, $directoryLock = null) {
	// Only run the garbage collector 50% of the time it is invoked to keep it cheap
	if (random_int(1, 2) !== 1) return;

	// Attempt to acquire an exclusive lock on the directory if a lock resource is provided
	if ($directoryLock !== null && !flock($directoryLock, LOCK_EX | LOCK_NB)) return;

	// If we acquired the lock, proceed with garbage collection
	try {
		$files = @scandir($directory);
		if ($files === false) {
			logWarn("Could not scan cache directory: " . $directory);
			return;
		}
		
		// Loop through the files and remove up to two old cache files
		$removed = 0;
		foreach ($files as $file) {
			// Skip files that do not match the specified pattern
			if (!preg_match($filePattern, $file)) continue;
			
			// Construct the full path to the cache file
			$path = rtrim($directory, "/\\") . DIRECTORY_SEPARATOR . $file;
			
			// Clear the file status cache for the current path to ensure fresh file metadata is used
			clearstatcache(true, $path);
			
			// Skip symbolic links and non-regular files
			if (is_link($path) || !is_file($path)) continue;
			
			// Get the last modified time of the cache file
			$modified = @filemtime($path);
			if ($modified === false) {
				logWarn("Could not inspect cache file: " . $path);
				continue;
			}

			// Skip files that are not older than the maximum cache age
			if (time() - $modified <= $maxCacheAge) continue;
			
			// Attempt to remove the cache file
			if (!@unlink($path)) {
				logWarn("Could not remove cache file: " . $path);
				continue;
			}
			
			// Increment the count of removed files
			$removed++;

			// Stop after removing 4 old cache files
			if ($removed >= 4) break;
		}

	// Finish up
	} finally {
		// Release the directory lock if it was acquired
		if ($directoryLock !== null) flock($directoryLock, LOCK_UN);

		// Log the completion of the garbage collection process
		logInfo("Garbage collection completed for directory: " . $directory . ". Removed files: " . $removed);
	}
}

/**
 * Function: sanitizeRecord
 * @param (object) $record
 * @param (array) $additionalColumnsToRemove
 * @return (object) $sanitizedRecord
 * Function to sanitize a record by stripping any unnecessary columns
 * and converting JSON strings to JSON objects
 */
function sanitizeRecord($record, $additionalColumnsToRemove = array()) {
	// Define an empty record
	$sanitizedRecord = new stdClass();
	
	// Define unwanted columns
	$defaultColumnNamesToRemove = array(
		"DB_CREATE_TIMESTAMP",
		"DB_CREATE_USERID",
		"DB_LAST_UPDATE_TIMESTAMP",
		"DB_LAST_UPDATE_USERID"
	);
	$columnNamesToRemove = array_merge($defaultColumnNamesToRemove, $additionalColumnsToRemove);
	
	// Remove unwanted columns
	foreach ($record as $key => $value) {
		if (!in_array($key, $columnNamesToRemove)) {
			$sanitizedRecord->$key = $value;
		}
	}
	
	// Convert JSON strings to JSON objects (if exists)
	$columnNamesToDecode = array(
		"GEOMETRY",
		"ERROR_REPORT"
	);
	foreach($columnNamesToDecode as $columnName) {
		if (property_exists($sanitizedRecord, $columnName)) {
			if (!empty($sanitizedRecord->$columnName)) {
				$decodedValue = json_decode($sanitizedRecord->$columnName);
				if (json_last_error() === JSON_ERROR_NONE) $sanitizedRecord->$columnName = $decodedValue;
			}
		}
	}
	
	// Return the sanitized record
	return $sanitizedRecord;
}

/**
 * Function: escapeSqlSpecialCharacters
 * @param (string) $sql
 * @return (string) $escaped_sql
 * Function to escape SQL special characters
 */ 
function escapeSqlSpecialCharacters($sql) {
	// Escape single quote when it follows a letter or number (SQL safe) - i.e Earl's
	$sql = preg_replace("/([a-zA-Z0-9])'/", "$1''", $sql); 
	
	// Return escaped sql
	return $sql;
}

/**
 * Function: exitWithSuccess
 * @param (string) $message 
 * @return () nothing
 * Function to exit with a success message
 */
function exitWithSuccess($message = null) {
	http_response_code(200);
	if (empty($message)) $message = "Success";
	logInfo($message);
	exit($message);
}

/**
 * Function: exitWithError
 * @param (integer) $code
 * @param (string) $error
 * @return () nothing
 * Function to exit with an error
 */
function exitWithError($code, $error = null) {
	http_response_code($code);
	switch($code) {
		case 400:
			if (empty($error)) $error = "Bad Request";
			break;
		case 401:
			if (empty($error)) $error = "Unauthorized";
			break;
		case 403:
			if (empty($error)) $error = "Forbidden";
			break;
		case 404:
			if (empty($error)) $error = "Not Found";
			break;
		case 429:
			if (empty($error)) $error = "Too Many Requests";
			break;
		case 500:
			if (empty($error)) $error = "Internal Server Error";
			break;
		default:
			if (empty($error)) $error = "Unknown";
			break;
	}
	logError($error);
	
	// If this is a web based call, exit
	if (php_sapi_name() != "cli") {  
		exit($error);
	}
}

/**
 * Function: exitWithJson
 * @param (object) $json
 * @param (integer) $expiresInSeconds
 * @param (boolean) $preserveNumericStrings - retain string IDs and numeric-looking text
 * @return () nothing
 * Function to exit successfully with a JSON package
 */
function exitWithJson($json, $expiresInSeconds = null, $preserveNumericStrings = false) {
	$encoded = json_encode($json, JSON_INVALID_UTF8_SUBSTITUTE | ($preserveNumericStrings ? 0 : JSON_NUMERIC_CHECK));
	if ($encoded === false) {
        logError("JSON encoding error: " . json_last_error_msg());
		exitWithError(500, "Failed to encode JSON");
    } else {
		http_response_code(200);
		header("Content-type: application/json");
		if (!is_null($expiresInSeconds)) {
			header("Expires: " . gmdate("D, d M Y H:i:s", time() + $expiresInSeconds) . " GMT");
			header("Cache-Control: private, max-age=" . max(0, (int)$expiresInSeconds));
		} else {
			header("Cache-Control: no-store, private");
		}
		logInfo("Returned JSON response (" . strlen($encoded) . " bytes)");
		exit($encoded);
	}
}

/**
 * Function: exitWithContent
 * @param (string) $content
 * @param (string) $contentType
 * @param (integer) $expiresInSeconds
 * @param (array) $headers
 * @return () nothing
 * Function to exit successfully with arbitrary content
 */
function exitWithContent($content, $contentType, $expiresInSeconds = null, $headers = []) {
	while (ob_get_level() > 0) {
		ob_end_clean();
	}
	http_response_code(200);
	header("Content-type: " . $contentType);
	foreach ($headers as $header) {
		header($header);
	}	
	if (!is_null($expiresInSeconds)) header("Expires: " . gmdate("D, d M Y H:i:s", time() + $expiresInSeconds) . " GMT");
	logInfo("Returned content type '" . $contentType . "'");
	exit($content);
}

/**
 * Function: exitWithImage
 * @param (object) $imageData
 * @param (string) $mimeType
 * @param (integer) $expiresInSeconds
 * @return () nothing
 * Function to exit successfully with an image
 */
function exitWithImage($imageData, $mimeType, $expiresInSeconds = null) {
	http_response_code(200);
	header("Content-type: " . $mimeType);
	if (!is_null($expiresInSeconds)) header("Expires: " . gmdate("D, d M Y H:i:s", time() + $expiresInSeconds) . " GMT");
	exit($imageData);
}

/**
 * Function: getContent
 * @param (string) $requestType (GET or POST)
 * @param (string) $source (filename or URL)
 * @param (string|null) $username (optional for basic auth)
 * @param (string|null) $password (optional for basic auth)
 * @param (object|null) $postObject (required for POST; contains content and contentType)
 * @return (object|boolean) response containing content and contentType, or false on failure
 * Function to get content from the passed URL.  Enhances the regular 
 * file_get_contents by doing additional error handling and optional
 * BASIC AUTH authentication.
 */
function getContent($requestType, $source, $username = null, $password = null, $postObject = null) {
	// Check if request type is allowed
	if (!in_array($requestType, ["GET", "POST"])) {
		logError("Invalid request type: " . $requestType);
		return false;
	}

	// Define options based on request type
	switch($requestType) {
		// Post request
		case "POST":
			$options = array(
				"http" => array(
					"method" => "POST", 
					"timeout" => 90,
					"header" => array(
						"Content-Type: ".$postObject->contentType,
					),
					"content" => $postObject->content,
					"verify_peer" => false, 
					"verify_peer_name" => false
				)
			);
			break;
		
		// Always fall back to GET
		default:
			$options = array(
				"http" => array(
					"method" => "GET", 
					"timeout" => 90,
					"header" => array(),
					"verify_peer" => false, 
					"verify_peer_name" => false
				)
			);
			break;
	}
	
	// Add basic auth creds if specified
	if (!empty($username) && !empty($password)) {
		$auth = base64_encode($username . ":" . $password);
		$options["http"]["header"][] = "Authorization: Basic " . $auth;
	}
	
	// Create a stream context
	$context = stream_context_create($options);

	// Try to get the content and content type
	try {
		$content = @file_get_contents($source, false, $context);
		if (!empty($postObject->content)) logInfo("Posted Content: " . $postObject->content); 
		if ($content === false) {
			logError("Error retrieving content from " . $source . " using " . $requestType . " request");
			//logError("HTTP Headers: " . json_encode($http_response_header));
			return false;
		}
		if (empty($http_response_header)) {
			logError("Unknown server response encountered from " . $source . " using " . $requestType . " request");
			return false;
		}
		$contentType = "application/octet-stream";
		foreach ($http_response_header as $value) {
			if (preg_match('/^Content-Type:/i', $value)) {
				$contentType = $value;
			}
		}
		$response = new stdClass();
		$response->content = $content;
		$response->contentType = $contentType;
		logInfo("Got content from " . $source . " using " . $requestType . " request");
		return $response;
	
	// Handle errors
	} catch (Exception $e) {
		logError($e);
		return false;
	}
}

/**
 * Function: getClientIP
 * @param () none
 * @return (string) $ip
 * Function to get the clients IP
 */
function getClientIP() {
    $ip = "";
    // Check for shared internet/ISP IPs first
    if (!empty($_SERVER["HTTP_CLIENT_IP"]) && filter_var($_SERVER["HTTP_CLIENT_IP"], FILTER_VALIDATE_IP)) {
        $ip = $_SERVER["HTTP_CLIENT_IP"];
    }
    // Check for IPs passed from proxies
    elseif (!empty($_SERVER["HTTP_X_FORWARDED_FOR"])) {
        // Sometimes multiple IPs are listed in X-Forwarded-For
        $ips = explode(",", $_SERVER["HTTP_X_FORWARDED_FOR"]);
        foreach ($ips as $ipAddr) {
            $ipAddr = trim($ipAddr);
            if (filter_var($ipAddr, FILTER_VALIDATE_IP)) {
                $ip = $ipAddr;
                break;
            }
        }
    }
    // Fall back to REMOTE_ADDR
    elseif (!empty($_SERVER['REMOTE_ADDR']) && filter_var($_SERVER['REMOTE_ADDR'], FILTER_VALIDATE_IP)) {
        $ip = $_SERVER['REMOTE_ADDR'];
    }
    return $ip;
}

?>