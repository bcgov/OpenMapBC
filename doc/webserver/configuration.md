# Apache and PHP Configuration

OpenMapBC uses an Apache environment variable to point the application and API
at a PHP configuration file outside the web-accessible DocumentRoot.

## Apache virtual host

Replace the `<placeholders>` below with values appropriate for the deployment.
The example uses HTTP port 80; use HTTPS or a different port when required.

```apache
<VirtualHost *:80>
    Define HOSTNAME <example.gov.bc.ca>
    Define PORT 80

    ServerName ${HOSTNAME}
    ServerAlias <example.gov.bc.ca>

    DocumentRoot "vhosts/${HOSTNAME}/www"

    CustomLog "|apache/bin/rotatelogs.exe -l ${LogRoot}/${HOSTNAME}_${PORT}/%Y%m%d_access.log 86400" combinedio
    ErrorLog  "|apache/bin/rotatelogs.exe -l ${LogRoot}/${HOSTNAME}_${PORT}/%Y%m%d_error.log 86400"

    ServerSignature Off

    <Directory "vhosts/${HOSTNAME}/www">
        Options Indexes
        AllowOverride All
        Require all granted
    </Directory>

    # Route /api and /configuration requests through the PHP API router.
    RewriteEngine On
    RewriteRule ^(.*?/)?api/router\.php$ - [L,NC]
    RewriteRule ^(.*?/)?(api|configuration)(/.*)?$ $1api/router.php [QSA,L,NC]

    # Keep the PHP configuration outside DocumentRoot and set the shared
    # application environment variable.
    SetEnv OMBC_CONFIG_FILE "${ServerRoot}/vhosts/<hostname>-app-conf.php"
</VirtualHost>
```

`OMBC_CONFIG_FILE` is the only configuration environment variable used by
OpenMapBC.

### Optional access restrictions

If the host should only accept traffic from reverse proxies or approved
networks, add an appropriate `<Location "/">` restriction:

```apache
<Location "/">
    Require ip <trusted-subnet/cidr>
    Require ip <additional-trusted-subnet/cidr>
</Location>
```

List every trusted reverse-proxy subnet that can forward requests to the host.
Do not add this restriction unless the deployment requires it.

## PHP configuration file

Create a file outside `DocumentRoot`, for example:

```text
${ServerRoot}/vhosts/<hostname>-app-conf.php
```

The Apache `OMBC_CONFIG_FILE` value must identify this file. It must be readable
by the Apache service account but not accessible through HTTP.

Copy the following template, replace all placeholder values, and restrict file
permissions so only required service accounts can read it.

```php
<?php
/**
 * OpenMapBC application configuration
 *
 * Store this file outside the Apache DocumentRoot.
 * Configure its location with OMBC_CONFIG_FILE in Apache.
 */

// Set the timezone
date_default_timezone_set("America/Vancouver");

// Application settings
DEFINE("APP_REALM", "<internal|public>");
DEFINE("APP_ENVIRONMENT", "<DEV|TEST|PROD>");
DEFINE("APP_DEFAULT_TITLE", "OpenMapBC");
DEFINE("APP_DEFAULT_DESCRIPTION", "A configurable and quickly deployable webmap framework that provides spatial data visualization and discovery.");
DEFINE("APP_DEFAULT_AUTHOR", "OpenMapBC Product Team");
DEFINE("ADMIN_TOKEN_SECRET", "<long-random-secret>");

// Database connection settings
DEFINE("DB_HOST", "<sql-server-hostname>");
DEFINE("DB_PORT", <sql-server-port>);
DEFINE("DB_NAME", "<database-name>");
DEFINE("DB_RW_USER", "<read-write-user>");
DEFINE("DB_RW_PASS", "<read-write-password>");
DEFINE("DB_RO_USER", "<read-only-user>");
DEFINE("DB_RO_PASS", "<read-only-password>");

// Log settings
DEFINE("LOG_OUTPUT", "file"); // file or stdout
DEFINE("LOG_ROOT", "/path/to/logfile/root"); // Required for file output
DEFINE("LOG_LEVEL", "INFO"); // INFO, WARN, or ERROR
?>
```

## Configuration notes

- `APP_REALM` identifies the deployment realm, commonly `internal` or `public`.
- `APP_ENVIRONMENT` identifies the environment and should match the deployment.
- `DB_RW_USER` and `DB_RW_PASS` require read/write database access.
- `DB_RO_USER` and `DB_RO_PASS` require read-only database access.
- `LOG_OUTPUT` selects `file` or `stdout`; it defaults to `file` when omitted.
- `LOG_ROOT` must exist and be writable by the Apache/PHP process for file output.
- `LOG_LEVEL` controls application logging detail.
- `ADMIN_TOKEN_SECRET` should be unique to each deployment and sufficiently
  random. Do not commit real secrets to source control.

## PHP upload limits

Set the following directives in the `php.ini` file used by Apache:

```ini
upload_max_filesize = 50M
post_max_size = 50M
```

These are PHP runtime settings; do not add them to the application PHP
configuration file. Reload or restart Apache after changing `php.ini`.

## Restart and verification

1. Place the PHP configuration file outside `DocumentRoot`.
2. Set `OMBC_CONFIG_FILE` in the Apache virtual host.
3. Confirm Apache can read the PHP file as the Apache service account.
4. Restart or reload Apache.
5. Request the application host and verify that the deployment starts without a
   `Configuration file not found!` error.