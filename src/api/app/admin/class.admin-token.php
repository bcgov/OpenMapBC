<?php
class adminToken {
	/**
	 * Class variables
	 */
	private static $ttlSeconds = 28800; // 8 hours

	/**
	 * Function: __construct
	 * @param () none
	 * @return () nothing
	 * Constructor
	 */
	function __construct() {

	}

	/**
	 * Function: __destruct
	 * @param () none
	 * @return () nothing
	 * Destructor
	 */
	function __destruct() {

	}

	/**
	 * Function: ttlSeconds
	 * @param () none
	 * @return (integer) ttl in seconds
	 * Function to expose the token lifetime to callers that need to report it
	 */
	static function ttlSeconds() {
		return self::$ttlSeconds;
	}

	/**
	 * Function: issue
	 * @param (integer) $userId
	 * @param (string) $username
	 * @return (string) token
	 * Function to issue a short-lived, HMAC-signed, self-contained bearer token
	 */
	static function issue($userId, $username) {
		$payload = array(
			"uid" => (int)$userId,
			"usr" => (string)$username,
			"exp" => time() + self::$ttlSeconds
		);
		$payloadEncoded = self::base64UrlEncode(json_encode($payload));
		return $payloadEncoded . "." . self::sign($payloadEncoded);
	}

	/**
	 * Function: verify
	 * @param (string) $token
	 * @return (array|null) array("userId" => int, "username" => string) or null if invalid/expired
	 * Function to verify a bearer token's signature and expiry without any DB/session lookup
	 */
	static function verify($token) {
		// Validate token format
		if (empty($token) || strpos($token, ".") === false) return null;

		// Split token into payload and signature
		list($payloadEncoded, $signature) = explode(".", $token, 2);
		if ($payloadEncoded === "" || $signature === "") return null;

		// Verify signature
		if (!hash_equals(self::sign($payloadEncoded), $signature)) return null;

		// Decode and validate payload
		$payload = json_decode(self::base64UrlDecode($payloadEncoded), true);
		if (!is_array($payload) || !isset($payload["uid"], $payload["usr"], $payload["exp"])) return null;
		if (!is_numeric($payload["uid"]) || (int)$payload["uid"] <= 0 || !is_string($payload["usr"]) || $payload["usr"] === "") return null;
		if (!is_numeric($payload["exp"]) || (int)$payload["exp"] <= time()) return null;

		// Return the verified user information
		return array("userId" => (int)$payload["uid"], "username" => (string)$payload["usr"]);
	}

	/**
	 * Function: sign
	 * @param (string) $data
	 * @return (string) base64url-encoded HMAC-SHA256 signature
	 * Function to sign data using the server-side admin token secret
	 */
	private static function sign($data) {
		$secret = defined("ADMIN_TOKEN_SECRET") ? ADMIN_TOKEN_SECRET : "";
		if (!is_string($secret) || strlen($secret) < 32) exitWithError(500, "ADMIN_TOKEN_SECRET must contain at least 32 bytes");
		return self::base64UrlEncode(hash_hmac("sha256", $data, $secret, true));
	}

	/**
	 * Function: base64UrlEncode
	 * @param (string) $data
	 * @return (string) $encoded
	 * Function to encode data using the URL-safe Base64 alphabet without padding
	 */
	private static function base64UrlEncode($data) {
		return rtrim(strtr(base64_encode($data), "+/", "-_"), "=");
	}

	/**
	 * Function: base64UrlDecode
	 * @param (string) $data
	 * @return (string) $decoded
	 * Function to decode a URL-safe Base64 string after restoring its padding
	 */
	private static function base64UrlDecode($data) {
		$padded = str_pad($data, strlen($data) + (4 - strlen($data) % 4) % 4, "=");
		return base64_decode(strtr($padded, "-_", "+/"));
	}
}
?>
