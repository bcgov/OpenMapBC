<?php
class analyticsManagement {
	/**
	 * Class variables
	 */
	private $dbRW;
	private $views = array(
		"kpi" => "ANALYTICS_KPI_VW",
		"config-usage" => "ANALYTICS_CONFIG_USAGE_VW",
		"session-duration" => "ANALYTICS_SESSION_DURATION_VW",
		"plugin-usage" => "ANALYTICS_PLUGIN_USAGE_VW",
		"user-agent-totals" => "ANALYTICS_USER_AGENT_TOTALS_VW",
		"geometry-events" => "ANALYTICS_EVENTS_VW",
		"geometry-counts" => "ANALYTICS_GEOMETRY_COUNTS_VW"
	);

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
	 * Function: resolveRealms
	 * @param (integer) $userId
	 * @param (string|null) $requestedRealm
	 * @return (array) permitted realms (the requested realm only, when one is given)
	 * Function to resolve the application realms accessible to the user
	 */
	function resolveRealms($userId, $requestedRealm) {
		$users = new userManagement();
		if ($requestedRealm === null || $requestedRealm === "") return $users->getAllowedAppRealms($userId);
		return array($users->requireAppRealm($userId, $requestedRealm));
	}

	/**
	 * Function: listApplications
	 * @param (array) $realms
	 * @param (string|null) $actorUsername
	 * @param (string|null) $actorUserType
	 * @return () nothing
	 * Function to respond with every registered or tracked application in the permitted realms
	 */
	function listApplications($realms, $actorUsername = null, $actorUserType = null) {
		$apps = array();
		if (!count($realms)) exitWithJson($apps);
		if ($actorUserType === "Regular") exitWithJson($this->getOwnedApplications($realms, $actorUsername));
		$placeholders = implode(",", array_fill(0, count($realms), "?"));
		$sql = "SELECT APP_REALM, CONFIG_NAME FROM RESOURCE WHERE APP_REALM IN (" . $placeholders . ")"
			. " UNION SELECT APP_REALM, CONFIG_NAME FROM ANALYTICS WHERE APP_REALM IN (" . $placeholders . ") AND CONFIG_NAME IS NOT NULL AND CONFIG_NAME <> ''"
			. " UNION SELECT APP_REALM, CONFIG_NAME FROM ANALYTICS_DAILY_APP_SUMMARY WHERE APP_REALM IN (" . $placeholders . ") AND CONFIG_NAME IS NOT NULL AND CONFIG_NAME <> ''"
			. " ORDER BY APP_REALM, CONFIG_NAME";
		$result = $this->dbRW->query($sql, array_merge(array_values($realms), array_values($realms), array_values($realms)));
		while ($row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			if (!isset($row["APP_REALM"], $row["CONFIG_NAME"]) || $row["CONFIG_NAME"] === "") continue;
			$apps[] = array("appRealm" => (string)$row["APP_REALM"], "appName" => (string)$row["CONFIG_NAME"]);
		}
		sqlsrv_free_stmt($result);
		exitWithJson($apps);
	}

	/**
	 * Function: getOwnedApplications
	 * @param (array) $realms
	 * @param (string) $actorUsername
	 * @return (array) applications owned by the actor in the permitted realms
	 * Function to retrieve applications owned by the actor
	 */
	private function getOwnedApplications($realms, $actorUsername) {
		if (!count($realms)) return array();
		$placeholders = implode(",", array_fill(0, count($realms), "?"));
		$sql = "SELECT APP_REALM, CONFIG_NAME FROM REGISTERED_APPLICATIONS WHERE APP_REALM IN (" . $placeholders . ") AND OWNED_BY = ? ORDER BY APP_REALM, CONFIG_NAME";
		$params = array_merge(array_values($realms), array($actorUsername));
		$result = $this->dbRW->query($sql, $params);
		$apps = array();
		while ($row = sqlsrv_fetch_array($result, SQLSRV_FETCH_ASSOC)) {
			$apps[] = array("appRealm" => (string)$row["APP_REALM"], "appName" => (string)$row["CONFIG_NAME"]);
		}
		sqlsrv_free_stmt($result);
		return $apps;
	}

	/**
	 * Function: respondWithView
	 * @param (string) $name - analytics source name
	 * @param (array) $realms
	 * @param (integer) $offset
	 * @param (integer) $limit
	 * @param (string|null) $actorUsername
	 * @param (string|null) $actorUserType
	 * @param (string|null) $startDate
	 * @param (string|null) $endDate
	 * @return () nothing
	 * Function to respond with analytics view rows limited to the permitted realms
	 */
	function respondWithView($name, $realms, $offset, $limit, $actorUsername = null, $actorUserType = null, $startDate = null, $endDate = null) {
		// Validate analytics view name
		if (!isset($this->views[$name])) exitWithError(400, "Unknown analytics view");

		// Validate realms - ensure at least one realm is provided
		if (!count($realms)) exitWithJson(array());
		
		// Prepare SQL filter for realms
		$params = array_values($realms);
		$filter = "APP_REALM IN (" . implode(",", array_fill(0, count($realms), "?")) . ")";
		if ($startDate !== null || $endDate !== null) {
			foreach (array($startDate, $endDate) as $date) {
				if (!is_string($date) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $date, $parts)
					|| !checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1])) {
					exitWithError(400, "Invalid analytics date range");
				}
			}
			if ($startDate > $endDate) exitWithError(400, "Invalid analytics date range");
			$filter .= " AND DATE >= CONVERT(date, ?, 23) AND DATE <= CONVERT(date, ?, 23)";
			array_push($params, $startDate, $endDate);
		}

		// Prepare SQL filter for actor user type
		if ($actorUserType === "Regular") {
			$sql = "SELECT V.* FROM " . $this->views[$name] . " V WHERE " . $filter . " AND EXISTS (SELECT 1 FROM REGISTERED_APPLICATIONS A WHERE A.APP_REALM = V.APP_REALM AND A.CONFIG_NAME = V.CONFIG_NAME AND A.OWNED_BY = ?) ORDER BY V.ANALYTIC_ID ASC OFFSET ? ROWS FETCH FIRST ? ROWS ONLY";
			$params = array_merge($params, array($actorUsername, $offset, $limit));
			$result = $this->dbRW->query($sql, $params);
			$rows = array();
			while ($row = sqlsrv_fetch_object($result)) $rows[] = sanitizeRecord($row);
			sqlsrv_free_stmt($result);
			exitWithJson($rows);
		}

		// If actor user type is not "Regular", proceed with default view response
		$records = new view($this->views[$name], "ANALYTIC_ID", $filter, $params);
		$records->respondWithJson($offset, $limit);
	}
}
