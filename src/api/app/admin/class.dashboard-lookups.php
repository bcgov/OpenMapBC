<?php
class dashboardLookups {
	/**
	 * Class variables
	 */	
	private $dbRO;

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
	 * Destructor that closes the database connection
	 */
	function __destruct() {
		if ($this->dbRO) $this->dbRO->disconnect();
	}

	/**
	 * Function: listDashboardLookups
	 * @param () none
	 * @return () nothing
	 * Function to return the dashboard group and subgroup values used by application registration
	 */
	function listDashboardLookups() {
		// Query the database for various dashboard lookup values
		$sql = "SELECT 
					[LOOKUP_DOMAIN], 
					[LOOKUP_VALUE] 
				FROM [dbo].[LOOKUP] 
				WHERE [LOOKUP_DOMAIN] IN (?, ?) 
				ORDER BY [LOOKUP_DOMAIN] ASC, [LOOKUP_VALUE] ASC";
		$result = $this->dbRO->query($sql, array("dashboard-group", "dashboard-subgroup"));
		
		// Initialize the lookups array
		$lookups = array();
		
		// Loop thru the result to build the lookups array
		while ($record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			// Skip records that do not have the required fields
			if (!isset($record["LOOKUP_DOMAIN"]) || !isset($record["LOOKUP_VALUE"])) continue;

			// Initialize the array for this lookup domain if it doesn't exist yet
			if (!array_key_exists($record["LOOKUP_DOMAIN"], $lookups)) {
				$lookups[$record["LOOKUP_DOMAIN"]] = array();
			}
			
			// Add the lookup value to the appropriate domain array
			if (array_key_exists($record["LOOKUP_DOMAIN"], $lookups)) {
				$lookups[$record["LOOKUP_DOMAIN"]][] = (string)$record["LOOKUP_VALUE"];
			}
		}
		sqlsrv_free_stmt($result);

		// Return the lookups as a JSON response
		exitWithJson($lookups);
	}
}
?>
