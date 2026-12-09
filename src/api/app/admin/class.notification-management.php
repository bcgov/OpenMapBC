<?php
class notificationManagement {
	/**
	 * Class variables
	 */
	private $dbRW;

	/**
	 * Function: __construct
	 * @param () none
	 * @return () nothing
	 * Constructor
	 */
	function __construct() {
		$this->dbRW = new database("RW");
	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {
		if ($this->dbRW) $this->dbRW->disconnect();
	}

	/**
	 * Function: validateText
	 * @param (string) $value
	 * @param (integer) $maximumLength
	 * @param (string) $label
	 * @param (boolean) $required
	 * @return (string) validated text
	 * Function to validate and trim notification text within its maximum length
	 */
	private function validateText($value, $maximumLength, $label, $required = false) {
		if (!is_string($value)) exitWithError(400, $label . " must be a string");
		$value = trim($value);
		$characters = preg_split('//u', $value, -1, PREG_SPLIT_NO_EMPTY);
		if ($characters === false) exitWithError(400, $label . " must contain valid UTF-8");
		$length = 0;
		foreach ($characters as $character) {
			// SQL Server NVARCHAR lengths count UTF-16 code units.
			$length += strlen($character) === 4 ? 2 : 1;
		}
		if (($required && $value === "") || $length > $maximumLength) {
			exitWithError(400, $label . " must be " . ($required ? "between 1 and " : "no more than ") . $maximumLength . " characters");
		}
		return $value;
	}

	/**
	 * Function: validateTime
	 * @param (string) $value
	 * @return (DateTimeImmutable) validated notification time in UTC
	 * Function to validate an ISO 8601 notification time and convert it to UTC
	 */
	private function validateTime($value) {
		if (!is_string($value) || !preg_match('/\\A\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?(?:Z|[+-](?:0\\d|1[0-4]):[0-5]\\d)\\z/', $value)) {
			exitWithError(400, "Notification times must be ISO 8601 timestamps with a timezone");
		}
		$value = preg_replace('/Z$/', '+00:00', $value);
		$format = strpos($value, ".") === false ? "!Y-m-d\\TH:i:sP" : "!Y-m-d\\TH:i:s.uP";
		$date = DateTimeImmutable::createFromFormat($format, $value);
		$errors = DateTimeImmutable::getLastErrors();
		if ($date === false || ($errors !== false && ($errors["warning_count"] || $errors["error_count"]))) {
			exitWithError(400, "Invalid notification time");
		}
		$date = $date->setTimezone(new DateTimeZone("UTC"));
		if ((int)$date->format("Y") < 1 || (int)$date->format("Y") > 9999) exitWithError(400, "Notification time is outside the supported range");
		return $date;
	}

	/**
	 * Function: saveNotification
	 * @param (string|null) $identifier
	 * @param (string) $appRealm
	 * @param (object) $payload
	 * @param (string) $actorUsername
	 * @param (string|null) $targetRealm
	 * @return () nothing
	 * Function to validate and create or update a notification
	 */
	function saveNotification($identifier, $appRealm, $payload, $actorUsername, $targetRealm = null) {
		if (!is_object($payload)) exitWithError(400, "Invalid request body");
		if ($targetRealm === null) $targetRealm = $appRealm;
		if (!in_array($appRealm, array("internal", "public"), true) || !in_array($targetRealm, array("internal", "public"), true)) exitWithError(400, "Invalid notification realm");
		if ($identifier !== null && (!is_string($identifier) || !preg_match('/\\A[1-9][0-9]{0,18}\\z/', $identifier) ||
			(strlen($identifier) === 19 && strcmp($identifier, "9223372036854775807") > 0))) {
			exitWithError(400, "Invalid notification ID");
		}
		$title = $this->validateText($payload->title ?? null, 200, "Title", true);
		$description = $this->validateText($payload->description ?? "", 4000, "Description");
		$start = $this->validateTime($payload->start ?? null);
		$end = $this->validateTime($payload->end ?? null);
		if ($end <= $start) exitWithError(400, "The end time must be after the start time");
		$values = array($title, $description, $start->format("Y-m-d H:i:s.v"), $end->format("Y-m-d H:i:s.v"), $actorUsername);
		if ($identifier === null) {
			$sql = "INSERT INTO [dbo].[NOTIFICATIONS]
				([TITLE], [DESCRIPTION], [START_TIME], [END_TIME], [CREATED_BY], [UPDATED_BY], [APP_REALM])
				OUTPUT INSERTED.[NOTIFICATION_ID]
				VALUES (?, ?, ?, ?, ?, ?, ?)";
			$values[] = $actorUsername;
			$values[] = $appRealm;
		} else {
			$sql = "UPDATE [dbo].[NOTIFICATIONS]
				SET [TITLE] = ?, [DESCRIPTION] = ?, [START_TIME] = ?, [END_TIME] = ?,
					[UPDATED_BY] = ?, [APP_REALM] = ?, [UPDATED_ON] = SYSUTCDATETIME()
				OUTPUT INSERTED.[NOTIFICATION_ID]
				WHERE [NOTIFICATION_ID] = ? AND [APP_REALM] = ?";
			$values[] = $targetRealm;
			$values[] = $identifier;
			$values[] = $appRealm;
		}
		$result = $this->dbRW->query($sql, $values);
		$record = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC);
		sqlsrv_free_stmt($result);
		if ($record === false) exitWithError(500, "Could not read notification save result");
		if (!is_array($record)) exitWithError(404, "Notification not found in the requested realm");
		exitWithJson(array("success" => true, "id" => (string)$record["NOTIFICATION_ID"]), null, true);
	}
}
?>
