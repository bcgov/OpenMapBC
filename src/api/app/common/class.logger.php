<?php
class logger {
	/**
	 * Class variables
	 */
	private $logFolder;
	private $logFile;
	private $logOutput;
	private $logName;
	private $logLevel; // One of [INFO, WARN, ERROR]
	private $severityLevels = array("INFO", "WARN", "ERROR");
	private $requestGUID;
	private $startTimestamp;
	
	/**
	 * Function: __construct
	 * @param (string) $name
	 * @return () nothing
	 * Constructor
	 */	
	function __construct($name) {
		// Set the log output, level, and name
		$this->logOutput = defined("LOG_OUTPUT") ? LOG_OUTPUT : "file";
		if (!in_array($this->logOutput, array("file", "stdout"), true)) throw new RuntimeException("Invalid LOG_OUTPUT");
		$this->logLevel = strtoupper(LOG_LEVEL);
		$this->logName = $name;
		
		// If log level does not exist, default to first level
		if (array_search($this->logLevel, $this->severityLevels) === false) $this->logLevel = $this->severityLevels[0];
		
		if ($this->logOutput === "file") {
			// Build the full log filename/path and test writability
			$this->logFolder = LOG_ROOT . DIRECTORY_SEPARATOR;
			$this->logFile = $this->logFolder . date("Ymd") . "_" . $this->logName . ".log";
			if (!is_writable($this->logFolder)) exitWithError(500, "Log folder is not writable");
		}
		
		// Define the request GUID
		$this->requestGUID = substr(md5($this->getIP() . microtime(true)), 0, 10);
		
		// Define the start timestamp
		$this->startTimestamp = microtime(true);
		
		// Add log entry
		$this->info("Request started");
	}
	
	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		$this->info("Request completed.  Duration: " . round((microtime(true) - $this->startTimestamp), 3) . " seconds");
	}

	/**
	 * Function: getIP
	 * @param () none
	 * @return (string) client IP address
	 * Function to return IP address of client
	 */	
	function getIP() {	
		if (!empty($_SERVER['HTTP_CLIENT_IP'])) {
			return $_SERVER['HTTP_CLIENT_IP'];
		} elseif (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
			return $_SERVER['HTTP_X_FORWARDED_FOR'];
		} elseif (!empty($_SERVER['HTTP_X_FORWARDED'])) {
			return $_SERVER['HTTP_X_FORWARDED'];
		} elseif (!empty($_SERVER['HTTP_X_CLUSTER_CLIENT_IP'])) {
			return $_SERVER['HTTP_X_CLUSTER_CLIENT_IP'];
		} elseif (!empty($_SERVER['HTTP_FORWARDED_FOR'])) {
			return $_SERVER['HTTP_FORWARDED_FOR'];
		} elseif (!empty($_SERVER['HTTP_FORWARDED'])) {
			return $_SERVER['HTTP_FORWARDED'];
		} elseif (!empty($_SERVER['REMOTE_ADDR'])) {
			return $_SERVER['REMOTE_ADDR'];
		} else {
			return "?";
		}
	}
	
	/**
	 * Function: getUrl
	 * @param () none
	 * @return (string) requested url
	 * Function to return requested url
	 */	
	function getUrl() {
		if (isset($_SERVER["SERVER_NAME"]) && isset($_SERVER["REQUEST_URI"])) {
			$url = "http";
			if (isset($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] == "on") {$url .= "s";}
			$url .= "://";
			if (!in_array($_SERVER["SERVER_PORT"], ["80", "443"])) {
				$url .= $_SERVER["SERVER_NAME"].":".$_SERVER["SERVER_PORT"].$_SERVER["REQUEST_URI"];
			} else {
				$url .= $_SERVER["SERVER_NAME"].$_SERVER["REQUEST_URI"];
			}
			return $url;
		} else {
			return "?";
		}
	}
	
	/**
	 * Function: getRequestType
	 * @param () none
	 * @return (string) request type
	 * Function to return request type
	 */	
	function getRequestType() {
		if (isset($_SERVER["REQUEST_METHOD"])) {
			return strtoupper($_SERVER["REQUEST_METHOD"]);
		} else {
			return "?";
		}
	}
	
	/**
	 * Function: getTimestamp
	 * @param () none
	 * @return (string) current timestamp
	 * Function to return current timestamp
	 */	
	function getTimestamp() {
		return "[" . date("Y-m-d H:i:s") . "]";
	}
	
	/**
	 * Function: writeLogEntry
	 * @param (string) $severity
	 * @param (string) $message
	 * @return () nothing
	 * Function to write a line to the log file
	 */	
	function writeLogEntry($severity, $message) {
		$severityIndex = array_search($severity, $this->severityLevels);
		$logIndex = array_search($this->logLevel, $this->severityLevels);
		if ($severityIndex >= $logIndex) {
			$line = implode (" - ", [
				$this->getIP(), 
				$this->getTimestamp(),
				$this->requestGUID,
				$this->getRequestType(), 
				$this->getUrl(), 
				$severity, 
				$message
			]) . PHP_EOL;
			if ($this->logOutput === "stdout") {
				if (@file_put_contents("php://stdout", $line) !== strlen($line)) {
					error_log("Could not write application log to stdout");
				}
				return;
			}
			$writeSuccess = false;
			$writeAttempt = 0;
			while ($writeSuccess === false) {
				$writeSuccess = file_put_contents($this->logFile, $line, FILE_APPEND | LOCK_EX);
				$writeAttempt++;
				if ($writeAttempt >= 3 && $writeSuccess === false) {
					exitWithError(500, "Cannot write entry to log file");
					break;
				}
			}
		}
	}
	
	/**
	 * Function: info
	 * @param (string) $message
	 * @return () nothing
	 * Function to log information
	 */	
	function info($message) {
		$this->writeLogEntry("INFO", $message);
	}
	
	/**
	 * Function: warn
	 * @param (string) $message
	 * @return () nothing
	 * Function to log a warning
	 */	
	function warn($message) {
		$this->writeLogEntry("WARN", $message);
	}
		
	/**
	 * Function: error
	 * @param (string) $message
	 * @return () nothing
	 * Function to log an error
	 */	
	function error($message) {
		$this->writeLogEntry("ERROR", $message);
	}
}