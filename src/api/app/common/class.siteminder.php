<?php
class siteMinder {
	/**
	 * Class variables
	 */
	public $user = null;
	
	/**
	 * Function: __construct
	 * @param () none
	 * @return () nothing
	 * Constructor
	 */	
	function __construct() {
		// Default
		$this->user = new stdClass();
		$this->user->isValidSession = false;
		
		// Inspect for and read SiteMinder header
		$this->read();
	}
	
	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		// Destroy user
		$this->user = null;
	}

	/**
	 * Function: respondWithJson
	 * @param () none
	 * @return (object) $user
	 * Function to respond to client with a SiteMinder user in JSON format
	 */	
	function respondWithJson() {
		exitWithJson($this->user);
	}
	
	/**
	 * Function: read
	 * @param () none
	 * @return () nothing
	 * Function to read specified feature
	 */	
	function read() {
		// Get headers (if they exist)
		$headers = (function_exists("getallheaders")) ? getallheaders() : array();

		// Authorization Method #1: SiteMinder (if SiteMinder headers exists)
		if (array_key_exists("SM_AUTHDIRNAME", $headers) && array_key_exists("SM_UNIVERSALID", $headers) && array_key_exists("SMGOV_USERGUID", $headers)) {
			$this->user->isValidSession = true;
			$this->user->userId = $headers["SM_UNIVERSALID"];
			$this->user->userDirectory = $headers["SM_AUTHDIRNAME"];
			$this->user->userGUID = $headers["SMGOV_USERGUID"];
			$this->user->userDisplayName = $headers["SMGOV_USERDISPLAYNAME"];
		}
		
		// If a valid & enabled user was found
		if (!empty($this->userId)) {
			logInfo(
				"Connected as SiteMinder authenticated user ("
				. $this->user->userDirectory . "\\" 
				. $this->user->userName
			);
		
		// If not a valid user, assume it's a public user
		} else {
			logInfo("Connected as anonymous user");
		}
	}
}