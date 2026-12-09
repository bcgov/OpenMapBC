<?php
class view {
	/**
	 * Class variables
	 */
	private $dbRO;
	private $name;
	private $viewName;
	private $viewPK;
	private $records;
	private $filter;
	private $filterParams;
	
	/**
	 * Function: __construct
	 * @param (string) $viewName
	 * @param (string) $primaryKey
	 * @param (string) $filter
	 * @param (array) $filterParams - values bound to "?" placeholders in $filter
	 * @return () nothing
	 * Constructor
	 */	
	function __construct($viewName, $primaryKey, $filter = null, $filterParams = array()) {
		if (empty($viewName) || empty($primaryKey)) exitWithError(400);
		
		// Connect to the database
		$this->dbRO = new database("RO");
		
		// Set filter (used only for reading records)
		$this->filter = $filter;
		$this->filterParams = is_array($filterParams) ? array_values($filterParams) : array();
		
		// Set view metadata supplied by the router
		$this->viewName = $viewName;
		$this->viewPK = $primaryKey;
	}
	
	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		// Disconnect from the database
		$this->dbRO->disconnect();
	}
	
	/**
	 * Function: respondWithJson
	 * @param (integer) $offset
	 * @param (integer) $limit
	 * @return () nothing
	 * Function to respond to client with records in a JSON format
	 */	
	function respondWithJson($offset, $limit) {
		$this->read($offset, $limit);
		exitWithJson($this->records);
	}
	
	/**
	 * Function: isSafeFilter
	 * @param (string) $filter
	 * @return (bool) true if the filter is a plain column-comparison expression, false otherwise
	 * Function that whitelists the filter to simple comparisons only, blocking SQL injection
	 * since $filter is concatenated directly into the query rather than bound as a parameter
	 */
	private function isSafeFilter($filter) {
		if (!preg_match('/^[A-Za-z0-9_\s\'".,()=<>!%?-]+$/', $filter)) return false;
		$lower = strtolower($filter);
		$bannedTokens = array(";", "--", "/*", "*/", "xp_", "sp_", "exec", "execute", "union", "select", "insert", "update", "delete", "drop", "alter", "declare", "truncate", "merge");
		foreach ($bannedTokens as $token) {
			if (strpos($lower, $token) !== false) return false;
		}
		return true;
	}

	/**
	 * Function: read
	 * @param (integer) $offset
	 * @param (integer) $limit
	 * @return () nothing
	 * Function to gets records within specified view or table
	 */	
	function read($offset, $limit) {
		// Formulate the additional condition if a filter was specified
		$cond = "";
		if (!empty($this->filter)) {
			if (!$this->isSafeFilter($this->filter)) exitWithError(400, "Invalid filter");
			$cond = " WHERE " . $this->filter . " ";
		}

		// Query the respective view
		$sql = 	 "SELECT * FROM "
					.$this->viewName . $cond . " "
				."ORDER BY "
					.$this->viewPK . " ASC "
				."OFFSET ? ROWS FETCH FIRST ? ROWS ONLY";
		$result = $this->dbRO->query($sql, array_merge($this->filterParams, [$offset, $limit]));
		
		// Assemble the result
		$this->records = array();
		while($row = sqlsrv_fetch_object($result)) {
			$record = sanitizeRecord($row);
			$this->records[] = $record;
		}
	}
}