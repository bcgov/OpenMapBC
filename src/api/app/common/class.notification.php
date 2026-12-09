<?php
class notification {
	/**
	 * Class variables
	 */
	private $appRealm;
	private $dbRO;

	/**
	 * Function: __construct
	 * @param (string) $appRealm
	 * @return () nothing
	 * Constructor
	 */
	function __construct($appRealm) {
		$this->appRealm = trim((string)$appRealm);
		if ($this->appRealm === "") exitWithError(500, "APP_REALM is not configured");
		$this->dbRO = new database("RO");
	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		if ($this->dbRO) $this->dbRO->disconnect();
	}

	/**
	 * Function: getRecords
	 * @param (boolean) $includeInactive
	 * @return (array) notification records
	 * Function to return notification records for the configured application realm
	 */
	function getRecords($includeInactive = false) {
		$sql = "SELECT [NOTIFICATION_ID], [APP_REALM], [TITLE], [DESCRIPTION], [START_TIME], [END_TIME]
			FROM [dbo].[NOTIFICATIONS] WHERE [APP_REALM] = ?";
		if (!$includeInactive) {
			$sql .= " AND [END_TIME] > SYSUTCDATETIME()";
		}
		$sql .= " ORDER BY [START_TIME] DESC, [NOTIFICATION_ID] DESC";
		$result = $this->dbRO->query($sql, array($this->appRealm));
		$notifications = array();
		while (true) {
			$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
			if ($record === false) exitWithError(500, "Could not read notifications");
			if ($record === null) break;
			$notifications[] = array(
				"id" => (string)$record["NOTIFICATION_ID"],
				"realm" => (string)$record["APP_REALM"],
				"title" => (string)$record["TITLE"],
				"description" => (string)($record["DESCRIPTION"] ?? ""),
				"start" => $this->formatUtcDate($record["START_TIME"]),
				"end" => $this->formatUtcDate($record["END_TIME"])
			);
		}
		sqlsrv_free_stmt($result);
		return $notifications;
	}

	/**
	 * Function: formatUtcDate
	 * @param (DateTime|string) $value
	 * @return (string) ISO 8601 UTC timestamp
	 * Function to format a notification date and time as an ISO 8601 UTC timestamp
	 */
	private function formatUtcDate($value) {
		// DATETIME2 has no timezone; these columns always store UTC.
		$text = $value instanceof DateTimeInterface ? $value->format("Y-m-d H:i:s.u") : (string)$value;
		$date = new DateTimeImmutable($text, new DateTimeZone("UTC"));
		return $date->format("Y-m-d\\TH:i:s.v\\Z");
	}

	/**
	 * Function: respondWithJson
	 * @param () none
	 * @return () nothing
	 * Function to return notification records for the configured application realm as JSON
	 */
	function respondWithJson() {
		exitWithJson(array("notifications" => $this->getRecords()), null, true);
	}
}
?>
