# OpenMapBC

<p align="center">
  <img src="doc/OpenMapBC-logo.png" alt="British Columbia and OpenMapBC logo" width="700">
</p>

OpenMapBC (OMBC) is a configurable web mapping platform for quickly deploying spatial data applications across multiple audiences and environments.

It combines a browser-based OpenLayers map client, PHP application and API services, and a SQL Server database. One shared codebase supports many independently configured applications, including public and internal deployments, while an administration dashboard manages applications, configuration resources, users, notifications, proxies, and usage data.

## Key capabilities

- Interactive maps built with OpenLayers
- Configurable base maps, overlays, map views, menus, and plugins
- Public and internal deployment realms
- Disk-backed and database-backed application resources
- Versioned configuration resources with active-resource selection
- Registered application metadata and enabled/disabled application states
- Domain and realm-scoped API proxying
- Application analytics and administration
- Realm-specific notifications
- Custom application creation from an optional wizard
- Desktop and mobile interfaces
- Ownership and realm-based access control in the administration dashboard

## Technology

OpenMapBC uses:

- **Browser:** JavaScript, OpenLayers, jQuery, Bootstrap, and other bundled client libraries
- **Web server:** Apache HTTP Server
- **Application/API:** PHP
- **Database:** Microsoft SQL Server
- **Configuration:** PHP environment configuration, JavaScript application files, and SQL Server records

The third-party client libraries are bundled under `src/application/lib/`. OpenMapBC does not currently require a JavaScript package manager or application build step for the browser client.

## Repository layout

```text
src/
  index.php                 Public application entry point and HTML shell
  admin/
    index.php               Administration dashboard
    inc/                    Dashboard JavaScript
  api/
    router.php              API and configuration resource router
    app/                    API, database, proxy, and management classes
    tpl/                    Templates used when creating applications
  application/
    inc/                    Core JavaScript and PHP helpers
    css/                    Shared application styles
    img/                    Shared images
    lib/                    Bundled third-party libraries
    plugins/                Optional application feature modules
  data/
    styles/                 Data and style resources

doc/
  APP_ARCHITECTURE_AND_WORKFLOWS.md
  OMBC_Architecture_InfoGraphic.jpg
  database/
    schema.sql
    seed-dashboard-default-admin-account.sql
    seed-lookup-table.sql
  webserver/
    configuration.md

LICENSE
```

The contents of `src/` represent the deployable web application. Apache configuration and deployment-specific PHP settings are documented separately because they should remain outside the web-accessible document root.

## Architecture

An application request is handled in several stages:

1. Apache serves `src/index.php`.
2. PHP loads deployment settings from the file identified by `OMBC_CONFIG_FILE`.
3. The browser loads the shared JavaScript libraries and initialization code.
4. When `?c=<application>` is present, the client validates the application status through the API.
5. The application configuration is loaded from `/configuration/<application>/app-config.js`.
6. Core code creates the OpenLayers map and loads the plugins selected by the application configuration.

```mermaid
flowchart LR
    Browser[Web browser] --> Apache[Apache web server]
    Apache --> Shell[src/index.php]
    Apache --> API[src/api/router.php]
    Shell --> Core[Shared JavaScript]
    Core --> Plugins[Application plugins]
    Core --> Map[OpenLayers map]
    Core --> API
    API --> Disk[Disk configuration resources]
    API --> DB[(SQL Server)]
    Disk --> Config[app-config.js and related files]
    DB --> Config
```

For detailed startup, administration, resource, proxy, and ownership workflows, see [Application Architecture and Workflows](doc/APP_ARCHITECTURE_AND_WORKFLOWS.md).

## Application configuration

Each application has a configuration identifier and resources under a configuration directory. The primary resource is:

```text
configuration/<application-acronym>/app-config.js
```

The configuration JavaScript controls:

- Desktop and mobile titles
- Contact metadata
- Optional application CSS and logo overrides
- Menu entries
- Map center and zoom levels
- Base map and overlay layers
- State persistence and URL rewriting
- Sidebar behavior
- Plugins and plugin options
- Custom initialization logic

Use [src/application/app-config-examples.txt](src/application/app-config-examples.txt) as the configuration reference. Plugin-specific examples are available beside plugins in:

```text
src/application/plugins/<PluginName>/plugin-config-example.txt
```

Application resources may be stored on disk or in the SQL Server `RESOURCE` table. Disk resources take precedence for a matching configuration path. Database-only resources are selected using the deployment realm, configuration name, resource path, and active version.

## Administration dashboard

The dashboard is available at:

```text
/admin/
```

It uses authenticated `/api/admin/*` routes and supports:

- Application and registration management
- Versioned resource editing
- Realm assignment
- User management
- Environment URL and key management
- Proxy configuration
- Notifications
- Usage analytics

The dashboard performs ownership and realm checks for supported operations. A deployment may allow users to manage only the applications and realms assigned to their account.

## Deployment

OpenMapBC requires Apache, PHP, and access to a Microsoft SQL Server database.

### 1. Configure Apache

The deployable application is under `src/`. Point Apache's virtual host document root at that directory or copy its contents into the deployment web root.

Route `/api` and `/configuration` requests through `src/api/router.php` and set:

```apache
SetEnv OMBC_CONFIG_FILE "${ServerRoot}/vhosts/<hostname>-app-conf.php"
```

The PHP configuration file must be outside the HTTP document root and readable by the Apache service account.

See [Apache and PHP Configuration](doc/webserver/configuration.md) for the complete virtual-host and PHP examples.

### 2. Create the PHP configuration

`OMBC_CONFIG_FILE` loads deployment settings into the application. Common settings include:

- `APP_REALM`
- `APP_ENVIRONMENT`
- `APP_DEFAULT_TITLE`
- `APP_DEFAULT_DESCRIPTION`
- `APP_DEFAULT_AUTHOR`
- `ADMIN_TOKEN_SECRET`
- SQL Server host, port, database, and credentials
- `LOG_ROOT` and `LOG_LEVEL`

Keep real database credentials and token secrets outside source control.

### 3. Initialize SQL Server

Create or select a database, then apply the repository schema:

```text
doc/database/schema.sql
```

The schema defines realm-scoped users, resources, registrations, proxy settings, notifications, analytics, and supporting lookup data.

Optional seed scripts are provided under `doc/database/`:

- `seed-dashboard-default-admin-account.sql`
- `seed-lookup-table.sql`

Review seed credentials and values before applying them. Existing databases may require a constraint migration for realm-scoped resource versions; the schema comments and [architecture document](doc/APP_ARCHITECTURE_AND_WORKFLOWS.md) describe the affected constraints.

### 4. Configure upload limits

For larger application resources, configure PHP:

```ini
upload_max_filesize = 50M
post_max_size = 50M
```

Restart Apache after changing PHP configuration.

### 5. Verify the deployment

After Apache, PHP, and SQL Server are configured:

1. Restart or reload Apache.
2. Open the host root and confirm the landing page loads.
3. Open `/admin/` and verify authentication.
4. Request a known application with `?c=<application-acronym>`.
5. Verify application resources through `/configuration/<application-acronym>/app-config.js`.
6. Check the PHP log location configured by `LOG_ROOT`.

## Configuration precedence and realms

Applications may exist independently in disk storage and in SQL Server:

- Disk resources are read from the configuration directory first.
- Database resources are used when a matching disk file is absent.
- Resources are isolated by realm, configuration name, path, and version.
- Registrations are identified by realm and configuration name.
- Disk-only applications and database applications may not be identical representations of the same app.

The default realm is selected with `APP_REALM`. The configured value is commonly `internal` or `public`, but the database supports normalized realm names for allowed deployments.

Realm names used in proxy configuration and cached resources must contain only letters, numbers, underscores, or hyphens and be limited to 100 characters.

## Plugin development

Plugins live under `src/application/plugins/<PluginName>/`.

A plugin may supply:

- `plugin.js`
- Configuration examples
- Plugin-specific styles
- Images or other resources

Plugins are loaded according to the `plugins` array in an application's `app-config.js`. Reuse the existing plugin structure and configuration conventions when adding a plugin.

## Documentation

- [Application Architecture and Workflows](doc/APP_ARCHITECTURE_AND_WORKFLOWS.md)
- [Apache and PHP Configuration](doc/webserver/configuration.md)
- [Database Schema](doc/database/schema.sql)
- [Application Configuration Example](src/application/app-config-examples.txt)

## License

OpenMapBC is licensed under the Apache License 2.0. See [LICENSE](LICENSE) for the full terms.
