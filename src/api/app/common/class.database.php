<?php
class database {
	/**
	 * Class variables
	 */
	private $dbHost;
	private $dbPort;
	private $dbName;
	private $dbUser;
	private $dbPass;
	private $dbUserRO;
	private $dbPassRO;
	private $dbUserRW;
	private $dbPassRW;
	private $connectionType;
	private $connectionName;
	private $connectionId;
	private $dbConnection;
	
	/**
	 * Function: __construct
	 * @param (string) $connectionType (RW = Read/Write & RO = ReadOnly)
	 * @return () nothing
	 * Constructor
	 */	
	function __construct($connectionType) {
		// Get the connection info from the config file
		$this->dbHost = DB_HOST;
		$this->dbPort = DB_PORT;
		$this->dbName = DB_NAME;
		$this->dbUserRO = DB_RO_USER;
		$this->dbPassRO = DB_RO_PASS;
		$this->dbUserRW = DB_RW_USER;
		$this->dbPassRW = DB_RW_PASS;
		
		// Set the connection type
		$this->connectionType = $connectionType;
		
		// Set the connection name
		switch($this->connectionType) {
			case "RO":
				$this->connectionName = "READONLY";
				break;
			case "RW":
				$this->connectionName = "READ/WRITE";
				break;
			default:
				$this->connectionName = "UNKNOWN";
		}
		
		// Open a database connection
		$this->connect();
	}
	
	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		// Close the database connection
		$this->disconnect();
	}
	
	/**
	 * Function: connect
	 * @param () none
	 * @return () nothing
	 * Function to make a database connection
	 */	
	function connect() {
		// Define a random connection Id
		$this->connectionId = random_int(10000, 99999);
		
		// Define the host / port
		$serverName = $this->dbHost . "\\sqlexpress, " . $this->dbPort;
		
		// Define credentials based on passed connection type
		switch($this->connectionType) {
			case "RO":
				$connectionInfo = array(
					"Database"=>$this->dbName, 
					"UID"=>$this->dbUserRO, 
					"PWD"=>$this->dbPassRO,
					"Encrypt"=>true,
					"TrustServerCertificate"=>true
				);
				break;
			case "RW":
				$connectionInfo = array(
					"Database"=>$this->dbName, 
					"UID"=>$this->dbUserRW, 
					"PWD"=>$this->dbPassRW,
					"Encrypt"=>true,
					"TrustServerCertificate"=>true
				);
				break;	
			default:
				exitWithError(500, "Database Configuration Error"); 
		}
		
		// Make the database connection
		$this->dbConnection = sqlsrv_connect($serverName, $connectionInfo);
		if($this->dbConnection === false) {
			logError("Database connection failed: " . $this->lastError());
			exitWithError(500, "Database connection failed");
		} 
		logInfo($this->connectionName . " database connection opened (ID: " . $this->connectionId . ")");
	}
	
	/**
	 * Function: disconnect
	 * @param () none
	 * @return () nothing
	 * Function to close a database connection
	 */	
	function disconnect() {
		if (is_resource($this->dbConnection)) {
			logInfo($this->connectionName . " database connection closed (ID: " . $this->connectionId . ")");
			sqlsrv_close($this->dbConnection);
		}
	}
	
	/**
	 * Function: lastError
	 * @param () none
	 * @return (string) database error messages
	 * Function to return the last database error
	 */	
	function lastError() {
		$errors = array();
		foreach (sqlsrv_errors() as $error) {
			$errors[] = $error["message"];
		}
		return (join(" | ", $errors));
	}
	
	/**
	 * Function: query
	 * @param (string) $sql
	 * @param (array) $values
	 * @param (constant) $scrollable (default is SQLSRV_CURSOR_FORWARD for single-pass read loops; use SQLSRV_CURSOR_STATIC when you need sqlsrv_num_rows() support)
	 * @return (resource|boolean) query result or false on failure
	 * Function to query the database
	 */	
	function query($sql, $values, $scrollable = SQLSRV_CURSOR_FORWARD) {
		$result = sqlsrv_query($this->dbConnection, $sql, $values, array("Scrollable" => $scrollable));
		if($result === false ) {
			logError("Database query failed: " . $this->lastError() . " SQL: " . $sql);
			exitWithError(500, "Database query failed");
		}
		return $result;
	}

	/**
	 * Function: beginSerializableTransaction
	 * @param () none
	 * @return () nothing
	 * Function to begin a serializable transaction for write operations.
	 */	
	function beginSerializableTransaction() {
		$this->query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE", array());
		if (!sqlsrv_begin_transaction($this->dbConnection)) {
			logError("Could not begin database transaction: " . $this->lastError());
			exitWithError(500, "Could not begin database transaction");
		}
	}

	/**
	 * Function: commitTransaction
	 * @param () none
	 * @return () nothing
	 * Function to commit the current database transaction.
	 */	
	function commitTransaction() {
		if (!sqlsrv_commit($this->dbConnection)) {
			logError("Could not commit database transaction: " . $this->lastError());
			exitWithError(500, "Could not commit database transaction");
		}
	}

}

?>