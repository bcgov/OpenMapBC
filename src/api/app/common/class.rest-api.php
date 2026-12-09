<?php
class restApi {
	/**
	 * Class variables
	 */
	public $method;
	public $route;
	private $routeParts = array();
	private $requestParts = array();
	private $originalRequestParts = array();
	private $defaultOffset = 0;
	private $defaultLimit = 500;
	private $maxLimit = 500;
	public $offset;
	public $limit;
	public $rawPostData;
	public $rawPutData;
	
	/**
	 * Function: __construct
	 * @param (array) $basePaths
	 * @return () nothing
	 * Constructor
	 */	
	function __construct($basePaths) {
		// Get request uri
		$uri = parse_url($_SERVER["REQUEST_URI"], PHP_URL_PATH);

		if (!is_array($basePaths) || count($basePaths) < 1) exitWithError(500, "Invalid API base path configuration");

		$matched = false;
		foreach ($basePaths as $basePath) {
			if (!is_string($basePath) || $basePath === "") continue;
			if (strpos($uri, $basePath) === false) continue;

			$uriSuffix = explode($basePath, $uri, 2)[1];
			$baseToken = trim($basePath, "/");

			// Keep /api/ behavior unchanged, and preserve non-api prefixes such as /configuration/
			if ($baseToken === "api") {
				$uri = $uriSuffix;
			} else {
				$uri = $baseToken . "/" . $uriSuffix;
			}

			$matched = true;
			break;
		}

		if (!$matched) exitWithError(400, "Bad Request");
		
		// Break the uri into uri parts		
		$uriParts = explode("/", $uri);
		
		// Transform into a request parts array (lowercase for literal route matching; original case preserved
		// separately so route parameter VALUES like app names/usernames aren't mangled - see getRouteParameter())
		foreach ($uriParts as $index => $uriPart) {
			if ($uriPart == "") continue;
			$this->originalRequestParts[] = $uriPart;
			$this->requestParts[] = strtolower($uriPart);
		}
		
		// Get specified GET/POST offset and limit (if any)
		$this->offset = (!empty($this->getUrlQueryParameter("offset"))) ? $this->getUrlQueryParameter("offset") : $this->getPostParameter("offset");
		$this->limit = (!empty($this->getUrlQueryParameter("limit"))) ? $this->getUrlQueryParameter("limit") : $this->getPostParameter("limit");
		
		// Set default offset/limit if not specified, set a default
		if (empty($this->offset)) $this->offset = $this->defaultOffset;
		if (empty($this->limit)) $this->limit = $this->defaultLimit;
		
		// Check if offset and limit are valid - reset if required
		if (!is_numeric($this->offset)) exitWithError(400, "Invalid offset value");
		if (!is_numeric($this->limit)) exitWithError(400, "Invalid limit value");
		if ($this->offset < 0) $this->offset = exitWithError(400, "Offset out of range (0 ... N)");
		if ($this->limit < 1 || $this->limit > $this->maxLimit) exitWithError(400, "Limit out of range (1 ... ".$this->maxLimit.")");
		
		// Lastly, make sure offset and limit are integers
		$this->offset = intval($this->offset);
		$this->limit = intval($this->limit);
	}
	
	/**
	 * Function: isPost
	 * @param () none
	 * @return (boolean) is a POST request
	 * Function to determine if the request is a POST request
	 */	
	private function isPost() {
		return (strtoupper($_SERVER["REQUEST_METHOD"]) == "POST");
	}
	
	/**
	 * Function: isGet
	 * @param () none
	 * @return (boolean) is a GET request
	 * Function to determine if the request is a GET request
	 */	
	private function isGet() {
		return (strtoupper($_SERVER["REQUEST_METHOD"]) == "GET");
	}
	
	/**
	 * Function: isPut
	 * @param () none
	 * @return (boolean) is a PUT request
	 * Function to determine if the request is a PUT request
	 */	
	private function isPut() {
		return (strtoupper($_SERVER["REQUEST_METHOD"]) == "PUT");
	}
	
	/**
	 * Function: isDelete
	 * @param () none
	 * @return (boolean) is a DELETE request
	 * Function to determine if the request is a DELETE request
	 */	
	private function isDelete() {
		return (strtoupper($_SERVER["REQUEST_METHOD"]) == "DELETE");
	}
	
	/**
	 * Function: routeMatches
	 * @param (string) $route
	 * @return (boolean) route matches request
	 * Function to determine if the passed route matches the request
	 */	
	private function routeMatches($route) {
		// Set class variable
		$this->route = $route;
		
		// Remove the first slash ("/") if present
		if (substr($route, 0, 1) == "/") $route = ltrim($route, "/");

		// Split the route into parts
		$this->routeParts = explode("/", $route);
		$lastRoutePartIndex = count($this->routeParts) - 1;
		$lastRoutePart = ($lastRoutePartIndex >= 0) ? $this->routeParts[$lastRoutePartIndex] : null;
		$lastRoutePartIsVariable = !is_null($lastRoutePart) && substr($lastRoutePart, 0, 1) == "{" && substr($lastRoutePart, -1) == "}";
		
		// Fail if the route part count does not match the request part count,
		// unless the last route part is a variable that can consume the remaining path.
		if (!$lastRoutePartIsVariable && count($this->routeParts) != count($this->requestParts)) return false;
		if ($lastRoutePartIsVariable && count($this->requestParts) < count($this->routeParts)) return false;
		
		// Now do a deep dive to check each part individually
		$requiredMatchCount = count($this->routeParts);
		$actualMatchCount = 0;
		foreach ($this->routeParts as $routePartIndex => $routePart) {
			if ($lastRoutePartIsVariable && $routePartIndex == $lastRoutePartIndex) {
				$remainingRequestParts = array_slice($this->requestParts, $routePartIndex);
				if (count($remainingRequestParts) > 0) {
					$actualMatchCount++;
				}
				continue;
			}

			// If the route part is a variable (i.e. {variable} ), make sure it contains something
			if (substr($routePart, 0, 1) == "{" && substr($routePart, -1) == "}") {
				if (!empty($this->requestParts[$routePartIndex])) {
					$actualMatchCount++;
				}
				
			// Else, make sure the route part matches the request part exactly
			} else {
				if ($routePart == $this->requestParts[$routePartIndex]) {
					$actualMatchCount++;
				}
			}
		}

		// Return match as boolean
		return ($requiredMatchCount == $actualMatchCount);
	}
	
	/**
	 * Function: getRouteParameter
	 * @param (string) $name
	 * @param (string) $datatype - optional
	 * @return (variable) $value
	 * Function to return a route parameter value
	 */	
	function getRouteParameter($name, $datatype = null) {
		// Define the default value
		$value = null;
		$lastRoutePartIndex = count($this->routeParts) - 1;
		
		// Find the route part value (if any)
		foreach ($this->routeParts as $routePartIndex => $routePart) {
			if (substr($routePart, 0, 1) == "{" && substr($routePart, -1) == "}") {
				if (substr($routePart, 1, -1) == $name) {
					if ($routePartIndex == $lastRoutePartIndex) {
						$value = implode("/", array_slice($this->originalRequestParts, $routePartIndex));
					} else {
						$value = $this->originalRequestParts[$routePartIndex];
					}
				}
			}
		}

		// Validate the datatype
		switch (strtoupper($datatype)) {
			case "INTEGER":
				if (empty($value)) exitWithError(400, "{".$name."} not defined");
				if (!ctype_digit($value)) exitWithError(400, "specified {".$name."} is not an integer");
				break;
			case "NUMBER":
				if (empty($value)) exitWithError(400, "{".$name."} not defined");
				if (!is_numeric($value)) exitWithError(400, "specified {".$name."} is not a number");
				break;
		}
		
		// Bail if value is null
		if (is_null($value)) exitWithError(400, "specified {".$name."} cannot be null");
		
		// Return the value
		return $value;
	}
	
	/**
	 * Function: getUrlQueryParameter
	 * @param (string) $parameter
	 * @return (mixed|null) $_GET variable value or null if absent
	 * Function to retrieve a URL query parameter
	 */ 
	function getUrlQueryParameter($parameter) {
		foreach ($_GET as $key => $value) {
			if (strtoupper($parameter) == strtoupper($key)) return $_GET[$key];
		}
		return null;
	}
	
	/**
	 * Function: getPostParameter
	 * @param (string) $parameter
	 * @return (mixed|null) $_POST variable value or null if absent
	 * Function to retrieve a POST parameter
	 */ 
	function getPostParameter($parameter) {
		foreach ($_POST as $key => $value) {
			if (strtoupper($parameter) == strtoupper($key)) return $_POST[$key];
		}
		return null;
	}
	
	/**
	 * Function: post
	 * @param (string) $route
	 * @param (callable) $function
	 * @return (boolean|null) false if the request does not match, otherwise nothing
	 * Function to handle a CREATE request
	 */	
	function post($route, $function) {
		// Bail if not a POST request
		if (!$this->isPost()) return false;
		
		// Set method
		$this->method = "POST";
		
		// Bail if route does not match
		if (!$this->routeMatches($route)) return false;
		
		// Get any posted data
		$this->rawPostData = file_get_contents("php://input");
		
		// Execute the passed function
		$function($this);
	}
	
	/**
	 * Function: get
	 * @param (string) $route
	 * @param (callable) $function
	 * @return (boolean|null) false if the request does not match, otherwise nothing
	 * Function to handle a READ request
	 */	
	function get($route, $function) {
		// Bail if not a GET request
		if (!$this->isGet()) return false;
		
		// Set method
		$this->method = "GET";
		
		// Bail if route does not match
		if (!$this->routeMatches($route)) return false;
		
		// Execute the passed function
		$function($this);
	}
	
	/**
	 * Function: put
	 * @param (string) $route
	 * @param (callable) $function
	 * @return (boolean|null) false if the request does not match, otherwise nothing
	 * Function to handle an UPDATE request
	 */	
	function put($route, $function) {
		// Bail if not a PUT request
		if (!$this->isPut()) return false;
		
		// Set method
		$this->method = "PUT";
		
		// Bail if route does not match
		if (!$this->routeMatches($route)) return false;
		
		// Get any posted data
		$this->rawPostData = file_get_contents("php://input");
		
		// Execute the passed function
		$function($this);
	}
	
	/**
	 * Function: delete
	 * @param (string) $route
	 * @param (callable) $function
	 * @return (boolean|null) false if the request does not match, otherwise nothing
	 * Function to handle a DELETE request
	 */	
	function delete($route, $function) {
		// Bail if not a DELETE request
		if (!$this->isDelete()) return false;
		
		// Set method
		$this->method = "DELETE";
		
		// Bail if route does not match
		if (!$this->routeMatches($route)) return false;
		
		// Execute the passed function
		$function($this);
	}
	
}