# OpenMapBC (OMBC) - Architecture and Workflows

## 1) What this app is

This codebase is a configurable web mapping platform where one core application is reused by many map products.

- The browser client is mostly JavaScript (OpenLayers + jQuery + Bootstrap).
- The shell page is rendered by PHP and loads shared libraries plus app core scripts.
- Behavior is driven by per-application config files in configuration/<app-name>/app-config.js.
- Features are extended through plugins in application/plugins/<PluginName>/plugin.js.
- A separate admin dashboard is served from admin/index.php and uses the same API router
  for realm-scoped configuration, registration, and operational management.
- There are two mirrored deployments:
  - internal/ (internal audience)
  - public/ (public audience)

## 2) High-level system map

The dashboard and API load the deployment configuration from the Apache
`OMBC_CONFIG_FILE` environment variable.

The admin dashboard's Applications tab has a realm selector populated by
`GET /api/admin/app-realms` from the signed-in user's `USERS.ALLOWED_APP_REALMS`.
It shows only assigned realms (`internal`, `public`), including a single option
when only one is assigned. With no assigned realms, application creation is disabled.
The configured `APP_REALM` is selected initially if allowed; otherwise the first
allowed realm is selected. Application configuration and registration admin API
requests carry `?realm=...`, which is checked against the user's current assignments
on every request. Ownership is checked independently within each permitted realm.
Disk configurations belong to the deployment's configured `APP_REALM` and are
only included in that realm's application list. Selecting another realm does not
include local disk folders or use them to label database applications.
Regular users do not receive disk-only entries without database ownership.
Sign-in and public map endpoints continue to use their existing behavior.
The Applications table labels the configuration identifier as Alias and displays
the registered display name as Name; unregistered entries show a dash.
Storage indicates whether a disk configuration directory or database resource
records are present. The disk icon counts files recursively, excluding symbolic
links; the database icon counts distinct active resource paths, not historical
versions. Counts do not establish that either configuration is complete or that
the two copies match. Registered separately indicates whether the application
has a registration. A question mark indicates an unknown status or count: disk
storage cannot be checked for another realm, and regular users cannot see
database resources or registrations owned by others.
The Resources editor supports active HTML, JavaScript, and CSS files only.
Other supported resource types can still be uploaded and downloaded.
Folder actions download the folder's active resources, including subfolders, as
a ZIP. The Resources footer can download the currently open folder or all resources.
An inactive resource version can be deleted individually. An active version can
be deleted only if it is the sole version for that resource, including versions
not visible to the current user. Deleting it can affect the live application.

Dashboard administrators can manage all records in their assigned realms.
Regular users can see and edit a registration only when its `OWNED_BY` matches
their username, and can see individual resource versions only when their
`OWNED_BY` matches. A `NULL` owner is accessible only to administrators; no
automatic backfill from `CREATED_BY` is performed. New applications and their
template resources belong to the creator. Application creation recursively copies
files from `api/tpl/new-application`, including hidden files and relative paths;
empty directories require a placeholder file. A new version retains the active
resource's owner, or the latest version's owner if no version is active; a new
resource path belongs to its creator and regular users may add one only to a
registration they own. Changing content or activating a version also requires
ownership of every version affected by the operation. Deleting an application
requires ownership of every resource version and registration being deleted.
Regular users can register an existing unregistered application only when it has
resources and they own all of them. Dashboard analytics for regular users are
limited to applications whose registrations they own. These checks do not change
the public map and resource endpoints.
Ownership is stored by username, not user ID. Deleting a user does not change
owned records; an account recreated with the same username inherits that ownership.

Application configuration names are unique within a realm, not across realms.
Resource versions are unique by `(APP_REALM, CONFIG_NAME, PATH, VERSION)`, and
registrations by `(APP_REALM, CONFIG_NAME)`. Existing databases with the old
`UQ_RESOURCE_CONFIG_NAME_PATH_VERSION` constraint must be upgraded to match the
realm-scoped constraint declared in `database/schema.sql`. That schema creates
the current tables; applying it does not replace constraints in an existing database.
Creating a duplicate name within the selected realm returns HTTP 409 and identifies
the conflicting application and realm.

When creating an application, the required Application Acronym is the configuration
identifier (`RESOURCE.CONFIG_NAME` and `REGISTERED_APPLICATIONS.CONFIG_NAME`). It
allows letters, numbers, underscores, and hyphens, including at least three
letters, and is limited to 100 characters. The required Application Name is the display
name stored in `REGISTERED_APPLICATIONS.NAME` (up to 255 UTF-16 code units).
The creation API accepts these as `appName` and `displayName`, respectively.
For new application configurations, the desktop title uses Application Name and the
mobile title uses Application Acronym, including configurations created from custom requests.

```mermaid
flowchart LR
    U[User Browser] --> P1[internal/index.php or public/index.php]
    P1 --> C1[Core JS: environments.js common.js init.js]
    C1 --> PLUG[application/plugins/*/plugin.js]
    C1 --> MAP[OpenLayers Map + Layers + UI]

    C1 -->|application status and config resources| API[api/router.php]
    API --> STATUS[/api/application-status/{config}]
    API --> RESOURCE[/configuration/{app}/{resource}]
    RESOURCE --> DISK[configuration/<app> files first]
    RESOURCE --> CFG[app-config.js or other resource]
    RESOURCE --> DBRESOURCE[(RESOURCE table: active version by realm)]

    MAP -->|WMS/WFS/XYZ| EXT[External Geospatial Services]
    MAP -->|HTTP| API
    API --> APROXY[/api/proxy route]
    APROXY --> EXT

    API --> APPS[/api/registered-applications.json]
    APPS --> REG[(REGISTERED_APPLICATIONS table)]
    STATUS --> REG
```

### Admin dashboard workflow

`admin/index.php` serves the dashboard UI; its scripts call the `/api/admin/*`
routes in `api/router.php`. The dashboard authenticates through
`GET /api/admin/whoami`, then loads the user's assigned realms through
`GET /api/admin/app-realms`. Realm-scoped requests are checked against the
enabled user's current `USERS.ALLOWED_APP_REALMS` on every request. The API
supports configuration/resource version management, application registration,
users, environment URLs and keys, proxy settings, notifications, and analytics.

```mermaid
sequenceDiagram
    participant Admin as Admin Browser
    participant UI as admin/index.php + admin scripts
    participant API as api/router.php
    participant DB as SQL Database

    Admin->>UI: Open /admin/
    UI->>API: GET /api/admin/whoami
    API->>DB: Authenticate administrator and issue dashboard token
    UI->>API: GET /api/admin/app-realms
    API->>DB: Read allowed realms for enabled user
    Admin->>UI: Choose realm and manage application data
    UI->>API: /api/admin/*?realm=<selected realm>
    API->>DB: Re-check realm assignment and perform operation
```

## 3) Folder responsibilities

- internal/index.php and public/index.php
  - Server-rendered HTML shell.
  - Loads third-party libs and core JS.
  - Loads deployment configuration and issues the initial analytics token.
  - Extracts title/meta from selected app config where possible.

- internal/application/inc/init.js
  - Main boot sequence.
  - Loads core scripts, selected app config, custom CSS/logo, map/layers, menu, notification center, plugins, and init event hooks.

- internal/application/inc/common.js
  - Shared runtime utilities (logging, storage, menu, state persistence, plugin loader, layer registration, dialogs, etc.).

- internal/application/inc/environments.js
  - Environment detection and environment-specific endpoint/key resolution.

- internal/api/router.php
  - REST front door for both `/api/*` and `/configuration/*` requests.
  - Defines application routes (status, registered applications, configuration
    resources, proxy, analytics, notifications, and SiteMinder session) plus
    authenticated `/admin/*` management routes.

- internal/api/app/common/class.rest-api.php
  - Lightweight router and request parsing helper class.

- internal/api/app/common/class.proxy.php
  - API proxy with realm-scoped configuration, allowlist-based routing, and caching.
  - Stores proxy configuration in `proxy/_PROXY_CONFIG_<realm>.json`
    under the PHP temporary directory. Realm names must contain only letters,
    digits, underscores, or hyphens, and be at most 100 characters. Cached
    configuration is checked against the deployment and database identity and
    has a five-minute lifetime. Cache reads do not take an exclusive lock; a
    miss uses a temporary marker, rechecks, fetches from the database, and
    atomically replaces the cache file.
  - Upstream responses are cached by proxy configuration and source URL for the
    configured cache duration. Cache hits do not take a per-resource lock. A
    miss creates a temporary marker, rechecks the cache, fetches the upstream
    response once, atomically writes it, then removes the marker. Both proxy
    caches reclaim markers older than 60 seconds only if no process holds their
    `flock`. The shared cache filesystem must support cross-pod exclusive file
    creation, `flock`, and same-directory atomic rename. A single directory lock
    file remains for garbage-collection coordination. All pods must access the
    private cache directory with a compatible effective UID.

- internal/api/app/common/class.configuration-resource.php
  - Serves configuration resources from the local configuration directory first;
    if the file is absent, reads the newest active version from the realm-scoped
    `RESOURCE` table.
  - Caches decoded database content in `resource` under the PHP
    temporary directory, up to 50 MiB per resource. Cache keys include the
    deployment and database identity plus the active `RESOURCE_ID` and `VERSION`,
    so each immutable version has its own cache file. Each request checks the
    active version before using its cache entry. Cache hits update the last-used
    time; entries unused for seven days are eligible for opportunistic cleanup.
    Cache hits do not take a per-resource lock. On a miss, requests take an
    exclusive-create marker for that version. Other requests wait for the marker
    to disappear; the creator rechecks the cache, then fetches and atomically
    writes the resource if it is still missing. The marker is removed after the
    fill; markers older than 60 seconds are reclaimed only if no process holds
    their `flock`. The shared cache filesystem must support cross-pod exclusive
    file creation, `flock`, and same-directory atomic rename. All pods must also
    access the private cache directory with a compatible effective UID. A single
    directory lock file remains for garbage-collection coordination.
    Resource content must not be changed in place without creating a new version.
    The `Content-Source` response header reports `Disk`, `Database`, or
    `Database (cached)` according to where the content was read.
    Cache failures are logged and fall back to the database. The web server's
    temporary directory must be private to the application. Cleanup runs on a
    sample of resource requests and removes up to two idle entries per run.
  - Run the isolated cache checks with
    `php api/tests/configuration-resource-cache.php` and
    `php api/tests/cache-garbage-collector.php`, and
    `php api/tests/proxy-config-cache.php` from a local checkout.

- internal/configuration/*
  - Per-application config resources served directly from disk when present.
  - Resources stored only in the database are served by the same
    `/configuration/<app>/<resource>` endpoint; database resources are selected
    by `APP_REALM`, app name, path, and active version.
  - App card metadata is loaded from the database-backed
    `/api/registered-applications.json` endpoint.

- internal/application/plugins/*
  - Feature modules loaded at runtime from app config plugin list.

- internal/admin/*
  - Admin dashboard shell and client scripts; management operations are handled
    by the API rather than direct database access from the browser.

- internal/doc/database/schema.sql
  - SQL Server schema, including realm-scoped resource, registration, proxy,
    and notification records.

Note: The same patterns exist under public/ with mirrored structure.

## 4) End-to-end startup workflow

```mermaid
sequenceDiagram
    participant User as Browser User
    participant PHP as index.php
    participant Core as init.js/common.js
    participant API as api/router.php
    participant Config as configuration/<c>/app-config.js
    participant Map as OpenLayers Map
    participant Plugins as Plugin Loader

    User->>PHP: Open /?c=<app-name>
    PHP-->>User: HTML shell + libs + environments.js/common.js/init.js
    User->>Core: Document ready
    Core->>Core: Load projections.js, definitions.js, extensions.js, classes.js
    alt No app name requested
        Core->>Core: Show advertised application gallery
    else Custom wizard requested and enabled
        Core->>Core: Load wizard configuration
    else Named app requested
        Core->>API: GET /api/application-status/<name>
        alt Registered app is disabled
            Core->>Core: Show advertised application gallery
        else Status verified and app may load
            Core->>Config: GET /configuration/<name>/app-config.js
        end
    end
    alt Configuration loaded
        Core->>Core: Apply optional override CSS/logo
        Core->>Map: Build map view and controls
        Core->>Map: Add base layers then overlay layers
        Core->>Core: Build menu and notification center
        Core->>Plugins: Load enabled plugin scripts and instantiate in order
        Plugins-->>Core: callback -> init()
        Core->>Core: Restore state, register events, finalize layout
    else Config missing or invalid
      Core->>Core: showAdvertisedApplications()
      Core-->>User: App card gallery from /api/registered-applications.json
    end
```

If the status endpoint cannot be reached or returns an invalid response, startup
shows a retry message instead of proceeding with an unverified status. A
registered-but-disabled app returns to the gallery; an app not registered in
the database can still load if its configuration resource is available (for
example, a disk-based config).

For an enabled registered application, the page title, desktop header title,
description, and author come from its realm's `REGISTERED_APPLICATIONS` row;
`SHORT_NAME` supplies the mobile header title and can be edited in the
registration editor. New applications and registrations default to their
configuration identifier as the short name. Missing or blank descriptions and authors use
the deployment's `APP_DEFAULT_DESCRIPTION` and `APP_DEFAULT_AUTHOR` values.
The initial landing-page title uses `APP_DEFAULT_TITLE`. Define all three in
each environment and realm's PHP configuration file. The initial HTML includes these values for
clients that do not execute JavaScript, and the status response provides them
again to the running application. Unregistered configurations retain their
app-config title and metadata as a fallback; disabled registrations are not
displayed.

## 5) Request and data flow patterns

### 5.1 Browser to map service (direct)

```mermaid
flowchart TD
    B[Browser map layer] --> O[OpenLayers source]
    O --> W[External WMS/WFS/XYZ endpoint]
    W --> O
    O --> B
```

Used when service CORS/auth allows direct browser access.

### 5.2 Browser through API proxy

```mermaid
flowchart TD
    B[Browser / app plugin] --> R[GET /api/proxy?src=...]
    R --> PR[api/router.php route /proxy]
    PR --> PX[class.proxy.php]
    PX --> CFG[Realm-scoped PROXY_CONFIG allowlist + cache settings]
    PX --> U[Upstream service]
    U --> PX
    PX --> B
```

Use cases:
- CORS restrictions
- Hide API keys/tokens from client
- Response caching to reduce upstream load

Administrators select **Named Proxy** or **Direct URL Proxy** in the proxy
configuration editor. The type is derived from `TARGET_ENDPOINT`; no type column
is stored. Named proxies require a target endpoint and can append additional URL
parameters. Direct URL proxies store a hostname/path allowlist entry (or a full
HTTP(S) URL for exact matching), with a null target endpoint and no additional URL
parameters. Both types support cache age and additional headers. Switching to
Direct URL Proxy requires confirmation before clearing named-proxy fields.
The management API validates these rules; callers that omit `proxyType` have the
type inferred from the target endpoint.

## 6) Plugin runtime model

Plugin loading is config-driven via app.config.plugins in each app-config.js.

```mermaid
flowchart LR
    A[app.config.plugins] --> F{enabled?}
    F -->|yes| L[Load application/plugins/<name>/plugin.js]
    F -->|no| S[Skip]
    L --> C[Resolve class by name]
    C --> I[Instantiate plugin]
    I --> REG[Store in app.plugins[name]]
    REG --> READY[Application init proceeds]
```

Important behavior:
- Plugins are loaded first, then instantiated in configured order.
- After all enabled plugins are registered, init() runs.
- Plugins share global app state and map object.

## 7) UI and state model

```mermaid
stateDiagram-v2
    [*] --> Bootstrap
    Bootstrap --> ConfigLoaded
    Bootstrap --> AppGallery: No valid config
    ConfigLoaded --> MapReady
    MapReady --> PluginsReady
    PluginsReady --> Running
    Running --> SavingState: map move / layer change / user actions
    SavingState --> Running
    Running --> RestoringState: reload with rememberState
    RestoringState --> Running
```

State persistence details:
- Stored in localStorage, keyed by app name.
- Includes map center/zoom, layer visibility/order/opacity, and sidebar settings.
- If revision changes, stored state is cleared to avoid schema drift issues.

The optional URL parameter `focus=<layer title>|<field name>|<field value>`
finds exact field matches, highlights them, and fits the map to their combined
extent after state restoration. For example:
`?c=cwm&focus=MoTI%20Districts%7CDISTRICT_NUMBER%7C10`.
Use the exact overlay title and field name; URL-encode special characters.
Pipes in the field value are supported, but not in the title or field name.
WMS layers require a WFS endpoint supporting GeoJSON and CQL; configured WFS
filters are retained. A single WFS request retrieves matches; server-imposed
result limits can prevent it from returning all matches and are logged when
detectable. Vector and clustered vector sources must load their full
dataset and report completion. Extent-dependent vector URL functions are
supported only when they identify a WFS endpoint; raster and vector tile
sources are not supported. Errors and no matches are recorded in the
application log without displaying a dialog. URL rewriting retains `focus`.

## 8) Multi-application configuration model

Each app is a thin configuration layer over the shared engine.

```mermaid
flowchart TD
    REG[(REGISTERED_APPLICATIONS table)] --> LIST[/api/registered-applications.json]
    LIST --> SEL[User chooses app card or ?c=name]
    SEL --> APP[app-config.js from disk or database resource]
    APP --> TITLE[Branding: title/logo/style]
    APP --> MAPCFG[Map defaults + layers + field metadata]
    APP --> MENU[Menu options and app init callback]
    APP --> PLUGCFG[Plugin enablement + plugin config blocks]
```

This is why one codebase can support many products (default, status, rdm, vip, etc.) with minimal engine changes.

## 9) Internal vs Public deployment model

```mermaid
flowchart LR
    CORE[Shared architecture and code shape]
    CORE --> INT[internal/ tree]
    CORE --> PUB[public/ tree]
    INT --> ICFG[Internal app configs and endpoints]
    PUB --> PCFG[Public app configs and endpoints]
```

Operationally important:
- Core bootstrap and plugin patterns are mirrored.
- Some config sets and available applications differ between internal and public.
- Changes to shared engine behavior often need parity checks across both trees.

## 10) Example feature path: Chart plugin

The ChartPlugin is one example of a runtime extension that uses shared plugin infrastructure.

```mermaid
sequenceDiagram
    participant Config as app-config.js
    participant Loader as loadPlugins()
    participant Chart as ChartPlugin
    participant UI as Floating Window UI
    participant Data as Layer/Selection Data

    Config->>Loader: Enable ChartPlugin
    Loader->>Chart: Instantiate class
    Chart->>UI: Register plugin UI/actions
    UI->>Data: User selects/summarizes data
    Data-->>Chart: labels + values
    Chart->>UI: Render Chart.js chart
    UI->>Chart: optional download/save
```

## 11) Security and reliability notes

- Domain checks in client-side environment helper gate valid hostnames for app runtime.
- Analytics endpoints rate-limit token and event requests per PHP session. Rolling 60-second limits allow 120 token requests and 60 event POSTs; analytics 429 responses include a `Retry-After` delay in seconds. These session-scoped limits do not replace gateway/IP rate limiting because clients can create multiple sessions.
- Analytics tokens renew every five minutes and expire after six minutes.
- Proxy endpoints enforce source allowlisting via server-side config and can cache responses.
- Local state/version checks reduce stale client-state issues after deployments.

## 12) Practical mental model for developers

Think of OMBC as:

1. A shared mapping engine (application/inc + libraries)
2. A config layer per product (configuration/<name>/app-config.js)
3. A plugin extension layer (application/plugins/*)
4. Optional server-side helpers for proxy/API concerns (api/ and data/)

This separation is the reason the platform can ship many map applications from one framework.
