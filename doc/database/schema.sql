/*==========================================================================
  OMBC - Core Schema
==========================================================================*/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/*==========================================================================
  TABLE: dbo.USERS
  Purpose:
    Stores API users and password hashes.
==========================================================================*/
CREATE TABLE [dbo].[USERS] (
    [USER_ID]            BIGINT IDENTITY(1,1) NOT NULL,
    [USERNAME]           NVARCHAR(128) NOT NULL,
    [USER_TYPE]          NVARCHAR(50) NOT NULL, -- Contains the type of user (e.g., Administrator, Regular)
    [USER_EMAIL]         NVARCHAR(255) NULL,
    [PASSWORD_HASH]      NVARCHAR(255) NOT NULL,
    [ENABLED]            BIT NOT NULL CONSTRAINT [DF_USERS_ENABLED] DEFAULT ((1)),
    [ALLOWED_APP_REALMS] NVARCHAR(MAX) NULL, -- API field allowedAppRealms: 'internal', 'public', 'internal,public', or ''. Omitted/null on update preserves the value; comma/semicolon/pipe input is normalized.
    CONSTRAINT [PK_USERS] PRIMARY KEY CLUSTERED ([USER_ID] ASC),
    CONSTRAINT [UQ_USERS_USERNAME] UNIQUE NONCLUSTERED ([USERNAME] ASC)
) ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.RESOURCE
  Purpose:
    Stores versioned configuration resources by app + path.
==========================================================================*/
CREATE TABLE [dbo].[RESOURCE] (
    [RESOURCE_ID] BIGINT IDENTITY(1,1) NOT NULL,
    [APP_REALM]   NVARCHAR(100) NOT NULL,
    [CONFIG_NAME]    NVARCHAR(100) NOT NULL,
    [PATH]        NVARCHAR(512) NOT NULL,
    [DATA]        NVARCHAR(MAX) NULL,
    [HASH]        CHAR(64) NULL,
    [VERSION]     INT NOT NULL CONSTRAINT [DF_RESOURCE_VERSION] DEFAULT ((1)),
    [IS_ACTIVE]   BIT NOT NULL CONSTRAINT [DF_RESOURCE_IS_ACTIVE] DEFAULT ((1)),
    [OWNED_BY]    NVARCHAR(128) NULL,
    [CREATED_BY]  NVARCHAR(128) NULL,
    [CREATED_ON]  DATETIME2(3) NOT NULL CONSTRAINT [DF_RESOURCE_CREATED_ON] DEFAULT (SYSUTCDATETIME()),
    [UPDATED_BY]  NVARCHAR(128) NULL,
    [UPDATED_ON]  DATETIME2(3) NOT NULL CONSTRAINT [DF_RESOURCE_UPDATED_ON] DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_RESOURCE] PRIMARY KEY CLUSTERED ([RESOURCE_ID] ASC),
    CONSTRAINT [UQ_RESOURCE_APP_REALM_CONFIG_NAME_PATH_VERSION] UNIQUE NONCLUSTERED ([APP_REALM] ASC, [CONFIG_NAME] ASC, [PATH] ASC, [VERSION] ASC)
) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.REGISTERED_APPLICATIONS
  Purpose:
    Stores registered application metadata
==========================================================================*/
CREATE TABLE [dbo].[REGISTERED_APPLICATIONS] (
    [REGISTERED_APPLICATION_ID] BIGINT IDENTITY(1,1) NOT NULL,
    [APP_REALM]                 NVARCHAR(100) NOT NULL,
	[CONFIG_NAME]               NVARCHAR(100) NOT NULL,
    [NAME]                      NVARCHAR(255) NOT NULL,
    [SHORT_NAME]                NVARCHAR(255) NOT NULL,
    [DESCRIPTION]               NVARCHAR(MAX) NULL,
    [AUTHOR]                    NVARCHAR(255) NULL,
    [GROUP_NAME]                NVARCHAR(255) NULL,
    [SUB_GROUP]                 NVARCHAR(255) NULL,
    [ADVERTISED]                BIT NOT NULL CONSTRAINT [DF_REGISTERED_APPLICATIONS_ADVERTISED] DEFAULT ((0)),
    [DISPLAY_ORDER]             INT NOT NULL CONSTRAINT [DF_REGISTERED_APPLICATIONS_DISPLAY_ORDER] DEFAULT ((0)),
    [ENABLED]                   BIT NOT NULL CONSTRAINT [DF_REGISTERED_APPLICATIONS_ENABLED] DEFAULT ((1)),
    [OWNED_BY]                  NVARCHAR(128) NULL,
    [CREATED_BY]                NVARCHAR(128) NULL,
    [CREATED_ON]                DATETIME2(3) NOT NULL CONSTRAINT [DF_REGISTERED_APPLICATIONS_CREATED_ON] DEFAULT (SYSUTCDATETIME()),
    [UPDATED_BY]                NVARCHAR(128) NULL,
    [UPDATED_ON]                DATETIME2(3) NOT NULL CONSTRAINT [DF_REGISTERED_APPLICATIONS_UPDATED_ON] DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_REGISTERED_APPLICATIONS] PRIMARY KEY CLUSTERED ([REGISTERED_APPLICATION_ID] ASC),
    CONSTRAINT [UQ_REGISTERED_APPLICATIONS_APP_REALM_CONFIG_NAME] UNIQUE NONCLUSTERED ([APP_REALM] ASC, [CONFIG_NAME] ASC)
) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.NOTIFICATIONS
  Purpose:
    Stores realm-wide notifications managed by the admin dashboard.
    APP_REALM uses realm keys (e.g., 'internal' or 'public'), not display labels.
    START_TIME and END_TIME are UTC; status is derived from this time window.
==========================================================================*/
CREATE TABLE [dbo].[NOTIFICATIONS] (
    [NOTIFICATION_ID] BIGINT IDENTITY(1,1) NOT NULL,
    [APP_REALM]       NVARCHAR(100) NOT NULL,
    [TITLE]           NVARCHAR(200) NOT NULL,
    [DESCRIPTION]     NVARCHAR(4000) NULL,
    [START_TIME]      DATETIME2(3) NOT NULL,
    [END_TIME]        DATETIME2(3) NOT NULL,
    [CREATED_BY]      NVARCHAR(128) NULL,
    [CREATED_ON]      DATETIME2(3) NOT NULL CONSTRAINT [DF_NOTIFICATIONS_CREATED_ON] DEFAULT (SYSUTCDATETIME()),
    [UPDATED_BY]      NVARCHAR(128) NULL,
    [UPDATED_ON]      DATETIME2(3) NOT NULL CONSTRAINT [DF_NOTIFICATIONS_UPDATED_ON] DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_NOTIFICATIONS] PRIMARY KEY CLUSTERED ([NOTIFICATION_ID] ASC),
    CONSTRAINT [CK_NOTIFICATIONS_APP_REALM] CHECK (LEN(LTRIM(RTRIM([APP_REALM]))) > 0),
    CONSTRAINT [CK_NOTIFICATIONS_TITLE] CHECK (LEN(LTRIM(RTRIM([TITLE]))) > 0),
    CONSTRAINT [CK_NOTIFICATIONS_TIME_WINDOW] CHECK ([END_TIME] > [START_TIME])
) ON [PRIMARY];
GO

CREATE NONCLUSTERED INDEX [IX_NOTIFICATIONS_APP_REALM_START_TIME_END_TIME]
    ON [dbo].[NOTIFICATIONS] ([APP_REALM] ASC, [START_TIME] ASC, [END_TIME] ASC);
GO

/*==========================================================================
  TABLE: dbo.PROXY_CONFIG
  Purpose:
    Stores realm-specific proxy settings formerly loaded from INI files.
==========================================================================*/
CREATE TABLE [dbo].[PROXY_CONFIG] (
    [PROXY_CONFIG_ID]       BIGINT IDENTITY(1,1) NOT NULL,
    [APP_REALM]             NVARCHAR(100) NOT NULL,
    [MATCH_KEY]             NVARCHAR(512) NOT NULL,
    [MAX_CACHE_AGE_SECONDS] INT NOT NULL CONSTRAINT [DF_PROXY_CONFIG_MAX_CACHE_AGE_SECONDS] DEFAULT ((0)),
    [TARGET_ENDPOINT]       NVARCHAR(2048) NULL,
    [ADDITIONAL_URL_PARAMS] NVARCHAR(MAX) NULL,
    [ADDITIONAL_HEADERS]    NVARCHAR(MAX) NULL,
    CONSTRAINT [PK_PROXY_CONFIG] PRIMARY KEY CLUSTERED ([PROXY_CONFIG_ID] ASC),
    CONSTRAINT [UQ_PROXY_CONFIG_APP_REALM_MATCH_KEY] UNIQUE NONCLUSTERED ([APP_REALM] ASC, [MATCH_KEY] ASC),
    CONSTRAINT [CK_PROXY_CONFIG_MAX_CACHE_AGE_SECONDS] CHECK ([MAX_CACHE_AGE_SECONDS] >= 0),
    CONSTRAINT [CK_PROXY_CONFIG_ADDITIONAL_HEADERS_JSON] CHECK ([ADDITIONAL_HEADERS] IS NULL OR ISJSON([ADDITIONAL_HEADERS]) = 1)
) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.URLS
  Purpose:
    Stores environment-specific endpoint URL mappings.
==========================================================================*/
CREATE TABLE [dbo].[URLS] (
    [ENDPOINT_KEY] VARCHAR(100) NOT NULL,
    [TARGET_URL]   VARCHAR(2048) NOT NULL,
    CONSTRAINT [PK_URLS] PRIMARY KEY CLUSTERED ([ENDPOINT_KEY] ASC)
) ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.KEYS
  Purpose:
    Stores named API keys for use by application integrations.
==========================================================================*/
CREATE TABLE [dbo].[KEYS] (
    [API_KEY_NAME]  VARCHAR(100) NOT NULL,
    [API_KEY_VALUE] VARCHAR(2048) NOT NULL,
    CONSTRAINT [PK_KEYS] PRIMARY KEY CLUSTERED ([API_KEY_NAME] ASC)
) ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.LOOKUP
  Purpose:
    Stores reusable values grouped by lookup domain (e.g., Dashboard-Group).
==========================================================================*/
CREATE TABLE [dbo].[LOOKUP] (
    [LOOKUP_ID]     BIGINT IDENTITY(1,1) NOT NULL,
    [LOOKUP_DOMAIN] NVARCHAR(100) NOT NULL,
    [LOOKUP_VALUE]  NVARCHAR(255) NOT NULL,
    CONSTRAINT [PK_LOOKUP] PRIMARY KEY CLUSTERED ([LOOKUP_ID] ASC),
    CONSTRAINT [UQ_LOOKUP_DOMAIN_VALUE] UNIQUE NONCLUSTERED ([LOOKUP_DOMAIN] ASC, [LOOKUP_VALUE] ASC)
) ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.ANALYTICS
  Purpose:
    Stores analytics events for application interactions.
==========================================================================*/
CREATE TABLE ANALYTICS (
    EVENT_ID            BIGINT IDENTITY(1,1) PRIMARY KEY,
    APP_REALM           VARCHAR(100)  NOT NULL,
    CONFIG_NAME         VARCHAR(100)  NULL,
    SESSION_ID          VARCHAR(64)   NOT NULL,
    CATEGORY            VARCHAR(50)   NOT NULL,
    ACTION              VARCHAR(50)   NOT NULL,
    LABEL               VARCHAR(255)  NULL,
    META                NVARCHAR(MAX) NULL,
    GEOMETRY            geometry NULL,
    [TIMESTAMP]         DATETIME2 NOT NULL DEFAULT (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'Pacific Standard Time'),
    [DATE]              AS CAST([TIMESTAMP] AS DATE) PERSISTED,
    [HOUR]              AS DATEPART(HOUR, [TIMESTAMP]) PERSISTED,
    USER_AGENT          VARCHAR(500)  NULL,
    BROWSER             VARCHAR(20)   NULL,
    OPERATING_SYSTEM    VARCHAR(20)   NULL
);
GO

/*==========================================================================
  INDEXES: dbo.ANALYTICS
  Purpose: Provides indexes to optimize common query patterns on the ANALYTICS table.
==========================================================================*/
CREATE INDEX IX_ANALYTICS_REALM_DATE_SESSION_TIME
ON dbo.ANALYTICS (
    APP_REALM,
    [DATE],
    SESSION_ID,
    [TIMESTAMP]
)
INCLUDE (
    CONFIG_NAME,
    CATEGORY,
    ACTION
);
CREATE INDEX IX_ANALYTICS_REALM_DATE_CONFIG_SESSION
ON dbo.ANALYTICS (
    APP_REALM,
    [DATE],
    CONFIG_NAME,
    SESSION_ID
)
INCLUDE ([TIMESTAMP]);
CREATE INDEX IX_ANALYTICS_REALM_DATE_CATEGORY_ACTION_SESSION
ON dbo.ANALYTICS (
    APP_REALM,
    [DATE],
    CATEGORY,
    ACTION,
    SESSION_ID
)
INCLUDE ([TIMESTAMP]);
GO

/*==========================================================================
  TABLE: dbo.ANALYTICS_DAILY_APP_SUMMARY
  Purpose:
    Stores event, load, and session totals per Pacific day, realm, and app.
    Retains total duration and session count for weighted period averages.
==========================================================================*/
CREATE TABLE [dbo].[ANALYTICS_DAILY_APP_SUMMARY] (
    [DATE]                         DATE         NOT NULL,
    [APP_REALM]                    VARCHAR(100) NOT NULL,
    [CONFIG_NAME]                  VARCHAR(100) NULL,
    [EVENT_COUNT]                  BIGINT       NOT NULL,
    [APP_LOAD_COUNT]               BIGINT       NOT NULL,
    [SESSION_COUNT]                BIGINT       NOT NULL,
    [SESSION_DURATION_SECONDS_SUM] BIGINT       NOT NULL,
    [AVG_SESSION_DURATION_SECONDS] AS CAST(
        CAST([SESSION_DURATION_SECONDS_SUM] AS DECIMAL(28, 6))
        / NULLIF([SESSION_COUNT], 0) AS DECIMAL(18, 2)
    ),
    CONSTRAINT [UQ_ANALYTICS_DAILY_APP_SUMMARY] UNIQUE CLUSTERED
        ([DATE], [APP_REALM], [CONFIG_NAME]),
    CONSTRAINT [CK_ANALYTICS_DAILY_APP_SUMMARY_COUNTS] CHECK (
        [SESSION_COUNT] BETWEEN 1 AND [EVENT_COUNT]
        AND [APP_LOAD_COUNT] BETWEEN 0 AND [EVENT_COUNT]
        AND [SESSION_DURATION_SECONDS_SUM] >= 0
    )
) ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.ANALYTICS_DAILY_PLUGIN_SUMMARY
  Purpose:
    Stores daily event and distinct session counts by plugin category/action.
==========================================================================*/
CREATE TABLE [dbo].[ANALYTICS_DAILY_PLUGIN_SUMMARY] (
    [DATE]          DATE         NOT NULL,
    [APP_REALM]     VARCHAR(100) NOT NULL,
    [CONFIG_NAME]   VARCHAR(100) NULL,
    [CATEGORY]      VARCHAR(50)  NOT NULL,
    [ACTION]        VARCHAR(50)  NOT NULL,
    [EVENT_COUNT]   BIGINT       NOT NULL,
    [SESSION_COUNT] BIGINT       NOT NULL,
    CONSTRAINT [UQ_ANALYTICS_DAILY_PLUGIN_SUMMARY] UNIQUE CLUSTERED
        ([DATE], [APP_REALM], [CONFIG_NAME], [CATEGORY], [ACTION]),
    CONSTRAINT [CK_ANALYTICS_DAILY_PLUGIN_SUMMARY_COUNTS] CHECK (
        [CATEGORY] <> 'Application'
        AND [SESSION_COUNT] BETWEEN 1 AND [EVENT_COUNT]
    )
) ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.ANALYTICS_DAILY_BROWSER_OS_SUMMARY
  Purpose:
    Stores daily event and distinct session counts by browser and OS.
==========================================================================*/
CREATE TABLE [dbo].[ANALYTICS_DAILY_BROWSER_OS_SUMMARY] (
    [DATE]             DATE         NOT NULL,
    [APP_REALM]        VARCHAR(100) NOT NULL,
    [CONFIG_NAME]      VARCHAR(100) NULL,
    [BROWSER]          VARCHAR(20)  NOT NULL,
    [OPERATING_SYSTEM] VARCHAR(20)  NOT NULL,
    [EVENT_COUNT]      BIGINT       NOT NULL,
    [SESSION_COUNT]    BIGINT       NOT NULL,
    CONSTRAINT [UQ_ANALYTICS_DAILY_BROWSER_OS_SUMMARY] UNIQUE CLUSTERED
        ([DATE], [APP_REALM], [CONFIG_NAME], [BROWSER], [OPERATING_SYSTEM]),
    CONSTRAINT [CK_ANALYTICS_DAILY_BROWSER_OS_SUMMARY_COUNTS] CHECK (
        [SESSION_COUNT] BETWEEN 1 AND [EVENT_COUNT]
    )
) ON [PRIMARY];
GO

/*==========================================================================
  TABLE: dbo.ANALYTICS_GEOMETRY_EVENTS
  Purpose:
    Retains events with geometry under their original analytics event IDs.
==========================================================================*/
CREATE TABLE [dbo].[ANALYTICS_GEOMETRY_EVENTS] (
    [EVENT_ID]    BIGINT        NOT NULL,
    [APP_REALM]   VARCHAR(100)  NOT NULL,
    [CONFIG_NAME] VARCHAR(100)  NULL,
    [SESSION_ID]  VARCHAR(64)   NOT NULL,
    [CATEGORY]    VARCHAR(50)   NOT NULL,
    [ACTION]      VARCHAR(50)   NOT NULL,
    [LABEL]       VARCHAR(255)  NULL,
    [META]        NVARCHAR(MAX) NULL,
    [GEOMETRY]    geometry      NOT NULL,
    [TIMESTAMP]   DATETIME2     NOT NULL,
    [DATE]        AS CAST([TIMESTAMP] AS DATE) PERSISTED,
    CONSTRAINT [PK_ANALYTICS_GEOMETRY_EVENTS] PRIMARY KEY CLUSTERED ([EVENT_ID])
) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY];
GO

CREATE NONCLUSTERED INDEX [IX_ANALYTICS_GEOMETRY_EVENTS_REALM_DATE]
    ON [dbo].[ANALYTICS_GEOMETRY_EVENTS] ([APP_REALM], [DATE]);
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_LIVE_EVENTS_VW
  Purpose:
    Uses raw events for today and for past app-days not yet summarized.
    For existing databases, apply the analytics view batches after the four
    destination tables exist. Purge raw days only after all destinations have
    been populated and verified; reports cannot reconstruct purged raw events.
==========================================================================*/
CREATE OR ALTER VIEW dbo.ANALYTICS_LIVE_EVENTS_VW AS
SELECT A.*
FROM dbo.ANALYTICS A
WHERE A.[DATE] = CONVERT(DATE, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific Standard Time')
   OR NOT EXISTS (
       SELECT 1
       FROM dbo.ANALYTICS_DAILY_APP_SUMMARY S
       WHERE S.[DATE] = A.[DATE] AND S.APP_REALM = A.APP_REALM
         AND (S.CONFIG_NAME = A.CONFIG_NAME OR (S.CONFIG_NAME IS NULL AND A.CONFIG_NAME IS NULL))
   );
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_APP_TOTALS_VW
  Purpose:
    Aggregates live session data and historical daily summaries for app-level totals.
==========================================================================*/
CREATE OR ALTER VIEW dbo.ANALYTICS_APP_TOTALS_VW AS
WITH LIVE_SESSIONS AS (
    SELECT APP_REALM, CONFIG_NAME, [DATE], SESSION_ID,
           MIN([TIMESTAMP]) AS SESSION_START, MAX([TIMESTAMP]) AS SESSION_END,
           COUNT_BIG(*) AS EVENT_COUNT,
           COUNT_BIG(CASE WHEN ACTION = 'Initial Load' THEN 1 END) AS APP_LOAD_COUNT
    FROM dbo.ANALYTICS_LIVE_EVENTS_VW
    GROUP BY APP_REALM, CONFIG_NAME, [DATE], SESSION_ID
)
SELECT APP_REALM, CONFIG_NAME, [DATE], COUNT_BIG(*) AS SESSION_COUNT,
       SUM(EVENT_COUNT) AS EVENT_COUNT, SUM(APP_LOAD_COUNT) AS APP_LOAD_COUNT,
       SUM(DATEDIFF_BIG(SECOND, SESSION_START, SESSION_END)) AS SESSION_DURATION_SECONDS_SUM,
       MIN(SESSION_START) AS FIRST_SEEN, MAX(SESSION_END) AS LAST_SEEN,
       COUNT_BIG(CASE WHEN [DATE] = CONVERT(DATE, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific Standard Time')
                       AND SESSION_END >= DATEADD(MINUTE, -30, CONVERT(DATETIME2, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific Standard Time'))
                      THEN 1 END) AS ACTIVE_SESSIONS
FROM LIVE_SESSIONS
GROUP BY APP_REALM, CONFIG_NAME, [DATE]
UNION ALL
SELECT APP_REALM, CONFIG_NAME, [DATE], SESSION_COUNT, EVENT_COUNT, APP_LOAD_COUNT,
       SESSION_DURATION_SECONDS_SUM, NULL, NULL, CAST(0 AS BIGINT)
FROM dbo.ANALYTICS_DAILY_APP_SUMMARY
WHERE [DATE] < CONVERT(DATE, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific Standard Time');
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_GEOMETRY_SOURCE_VW
  Purpose:
    Provides a unified source of geometry-related analytics events, combining
    live events and historical data for mapping and spatial analysis.
==========================================================================*/
CREATE OR ALTER VIEW dbo.ANALYTICS_GEOMETRY_SOURCE_VW AS
SELECT EVENT_ID, APP_REALM, CONFIG_NAME, SESSION_ID, CATEGORY, ACTION, LABEL, META,
       GEOMETRY, [DATE], [TIMESTAMP]
FROM dbo.ANALYTICS_GEOMETRY_EVENTS
UNION ALL
SELECT A.EVENT_ID, A.APP_REALM, A.CONFIG_NAME, A.SESSION_ID, A.CATEGORY, A.ACTION, A.LABEL, A.META,
       A.GEOMETRY, A.[DATE], A.[TIMESTAMP]
FROM dbo.ANALYTICS A
WHERE A.GEOMETRY IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.ANALYTICS_GEOMETRY_EVENTS G WHERE G.EVENT_ID = A.EVENT_ID);
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_GEOMETRY_COUNTS_VW
  Purpose:
    Provides aggregated counts of geometry-related analytics events per app
    realm, app config, category, action, and day, based on the unified source
    of geometry events.
==========================================================================*/
CREATE OR ALTER VIEW dbo.ANALYTICS_GEOMETRY_COUNTS_VW AS
SELECT ROW_NUMBER() OVER (ORDER BY [DATE], APP_REALM, CONFIG_NAME, CATEGORY, ACTION) AS ANALYTIC_ID,
       APP_REALM, CONFIG_NAME, [DATE], CATEGORY, ACTION, COUNT_BIG(*) AS EVENT_COUNT
FROM dbo.ANALYTICS_GEOMETRY_SOURCE_VW
GROUP BY [DATE], APP_REALM, CONFIG_NAME, CATEGORY, ACTION;
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_KPI_VW
  Purpose:
    Provides headline KPI values as one metric row per app realm, app config and day.
==========================================================================*/
CREATE OR ALTER VIEW dbo.ANALYTICS_KPI_VW AS
WITH GEOMETRY_TOTALS AS (
    SELECT APP_REALM, CONFIG_NAME, [DATE], SUM(EVENT_COUNT) AS MAP_INTERACTIONS,
           SUM(CASE WHEN ACTION = 'Find Route' THEN EVENT_COUNT ELSE 0 END) AS ROUTES_GENERATED
    FROM dbo.ANALYTICS_GEOMETRY_COUNTS_VW
    GROUP BY APP_REALM, CONFIG_NAME, [DATE]
), PLUGIN_COUNTS AS (
    SELECT APP_REALM, CONFIG_NAME, [DATE], CATEGORY, ACTION, COUNT_BIG(*) AS EVENT_COUNT
    FROM dbo.ANALYTICS_LIVE_EVENTS_VW
    WHERE CATEGORY <> 'Application'
    GROUP BY APP_REALM, CONFIG_NAME, [DATE], CATEGORY, ACTION
    UNION ALL
    SELECT APP_REALM, CONFIG_NAME, [DATE], CATEGORY, ACTION, EVENT_COUNT
    FROM dbo.ANALYTICS_DAILY_PLUGIN_SUMMARY
    WHERE [DATE] < CONVERT(DATE, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific Standard Time')
), PLUGIN_RANKS AS (
    SELECT APP_REALM, CONFIG_NAME, [DATE], CATEGORY, ACTION, EVENT_COUNT,
           ROW_NUMBER() OVER (PARTITION BY APP_REALM, CONFIG_NAME, [DATE]
                              ORDER BY EVENT_COUNT DESC, CATEGORY, ACTION) AS USAGE_RANK
    FROM PLUGIN_COUNTS
)
SELECT
    ROW_NUMBER() OVER (
        ORDER BY D.APP_REALM, D.[DATE], D.CONFIG_NAME, K.KPI_ORDER
    ) AS ANALYTIC_ID,
    D.APP_REALM,
    D.CONFIG_NAME,
    D.[DATE] AS [DATE],
    K.KPI_NAME,
    K.KPI_VALUE
FROM dbo.ANALYTICS_APP_TOTALS_VW D
LEFT JOIN GEOMETRY_TOTALS G ON G.APP_REALM = D.APP_REALM AND G.[DATE] = D.[DATE]
    AND (G.CONFIG_NAME = D.CONFIG_NAME OR (G.CONFIG_NAME IS NULL AND D.CONFIG_NAME IS NULL))
LEFT JOIN PLUGIN_RANKS P ON P.APP_REALM = D.APP_REALM AND P.[DATE] = D.[DATE] AND P.USAGE_RANK = 1
    AND (P.CONFIG_NAME = D.CONFIG_NAME OR (P.CONFIG_NAME IS NULL AND D.CONFIG_NAME IS NULL))
CROSS APPLY (VALUES
    (1,  'TOTAL_USERS',                  CAST(D.SESSION_COUNT AS VARCHAR(255))),
    (2,  'TODAY_APP_LOADS',              CAST(D.APP_LOAD_COUNT AS VARCHAR(255))),
    (3,  'MAP_INTERACTIONS',             CAST(ISNULL(G.MAP_INTERACTIONS, 0) AS VARCHAR(255))),
    (4,  'AVG_SESSION_DURATION_SECONDS', CAST(CAST(CAST(D.SESSION_DURATION_SECONDS_SUM AS DECIMAL(28,6))
                                             / NULLIF(D.SESSION_COUNT, 0) AS DECIMAL(18,2)) AS VARCHAR(255))),
    (5,  'PLUGIN_INTERACTIONS',          CAST(D.EVENT_COUNT AS VARCHAR(255))),
    (6,  'ACTIVE_SESSIONS',              CAST(D.ACTIVE_SESSIONS AS VARCHAR(255))),
    (7,  'MOST_USED_APP',                CAST(D.CONFIG_NAME AS VARCHAR(255))),
    (8,  'MOST_USED_APP_SESSIONS',       CAST(D.SESSION_COUNT AS VARCHAR(255))),
    (9,  'MOST_USED_PLUGIN',             CAST(CASE WHEN P.CATEGORY IS NOT NULL THEN CONCAT(P.CATEGORY, ': ', P.ACTION) END AS VARCHAR(255))),
    (10, 'MOST_USED_PLUGIN_EVENTS',      CAST(P.EVENT_COUNT AS VARCHAR(255))),
    (11, 'ROUTES_GENERATED',             CAST(ISNULL(G.ROUTES_GENERATED, 0) AS VARCHAR(255)))
) K (KPI_ORDER, KPI_NAME, KPI_VALUE);
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_SESSION_DURATION_VW
  Purpose:
    Returns daily totals for weighted session-duration reporting.
==========================================================================*/
CREATE OR ALTER VIEW ANALYTICS_SESSION_DURATION_VW AS
SELECT
    ROW_NUMBER() OVER (ORDER BY [DATE], APP_REALM, CONFIG_NAME) AS ANALYTIC_ID,
    APP_REALM,
    CONFIG_NAME,
    [DATE],
    CAST(CAST(SESSION_DURATION_SECONDS_SUM AS DECIMAL(28,6))
         / NULLIF(SESSION_COUNT, 0) AS DECIMAL(18,2)) AS SESSION_DURATION_SECONDS,
    SESSION_DURATION_SECONDS_SUM,
    SESSION_COUNT,
    EVENT_COUNT
FROM dbo.ANALYTICS_APP_TOTALS_VW;
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_PLUGIN_USAGE_VW
  Purpose:
    Returns daily plugin event and session totals.
==========================================================================*/
CREATE OR ALTER VIEW ANALYTICS_PLUGIN_USAGE_VW AS
WITH TOTALS AS (
    SELECT APP_REALM, CONFIG_NAME, CATEGORY, ACTION, [DATE],
           COUNT_BIG(*) AS EVENT_COUNT, COUNT_BIG(DISTINCT SESSION_ID) AS SESSION_COUNT,
           MIN([TIMESTAMP]) AS FIRST_SEEN, MAX([TIMESTAMP]) AS LAST_SEEN
    FROM dbo.ANALYTICS_LIVE_EVENTS_VW
    WHERE CATEGORY <> 'Application'
    GROUP BY APP_REALM, CONFIG_NAME, [DATE], CATEGORY, ACTION
    UNION ALL
    SELECT APP_REALM, CONFIG_NAME, CATEGORY, ACTION, [DATE], EVENT_COUNT, SESSION_COUNT, NULL, NULL
    FROM dbo.ANALYTICS_DAILY_PLUGIN_SUMMARY
    WHERE [DATE] < CONVERT(DATE, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific Standard Time')
)
SELECT ROW_NUMBER() OVER (ORDER BY [DATE], APP_REALM, CONFIG_NAME, CATEGORY, ACTION) AS ANALYTIC_ID,
       APP_REALM, CONFIG_NAME, CATEGORY, ACTION, [DATE], EVENT_COUNT, SESSION_COUNT, FIRST_SEEN, LAST_SEEN
FROM TOTALS;
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_USER_AGENT_TOTALS_VW
  Purpose:
    Session/event totals per browser and operating system, per app realm,
    app config and day, so totals can be filtered by application and period.
==========================================================================*/
CREATE OR ALTER VIEW ANALYTICS_USER_AGENT_TOTALS_VW AS
WITH USER_AGENT_CATEGORIES AS (
SELECT
    APP_REALM,
    CONFIG_NAME,
    ISNULL(BROWSER, 'Unknown') AS BROWSER,
    ISNULL(OPERATING_SYSTEM, 'Unknown') AS OPERATING_SYSTEM,
    SESSION_ID,
    [DATE]
FROM dbo.ANALYTICS_LIVE_EVENTS_VW
), TOTALS AS (
  SELECT
    APP_REALM,
    CONFIG_NAME,
    BROWSER,
    OPERATING_SYSTEM,
    [DATE],
    COUNT_BIG(*) AS EVENT_COUNT,
    COUNT_BIG(DISTINCT SESSION_ID) AS SESSION_COUNT
  FROM USER_AGENT_CATEGORIES
GROUP BY
    APP_REALM,
    CONFIG_NAME,
    [DATE],
    BROWSER,
    OPERATING_SYSTEM
  UNION ALL
  SELECT APP_REALM, CONFIG_NAME, BROWSER, OPERATING_SYSTEM, [DATE], EVENT_COUNT, SESSION_COUNT
  FROM dbo.ANALYTICS_DAILY_BROWSER_OS_SUMMARY
  WHERE [DATE] < CONVERT(DATE, SYSDATETIMEOFFSET() AT TIME ZONE 'Pacific Standard Time')
)
SELECT ROW_NUMBER() OVER (ORDER BY APP_REALM, [DATE], CONFIG_NAME, BROWSER, OPERATING_SYSTEM) AS ANALYTIC_ID,
       APP_REALM, CONFIG_NAME, BROWSER, OPERATING_SYSTEM, [DATE], EVENT_COUNT, SESSION_COUNT
FROM TOTALS;
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_DAILY_ACTIVITY_VW
  Purpose:
    Daily rollup of sessions/events per app config, useful for a usage
    trend chart (visits per day) on a dashboard.
==========================================================================*/
CREATE OR ALTER VIEW ANALYTICS_DAILY_ACTIVITY_VW AS
SELECT
  ROW_NUMBER() OVER (ORDER BY CONFIG_NAME, [DATE], APP_REALM) AS ANALYTIC_ID,
    APP_REALM,
    CONFIG_NAME,
    [DATE],
    SESSION_COUNT,
    EVENT_COUNT
FROM dbo.ANALYTICS_APP_TOTALS_VW;
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_CONFIG_USAGE_VW
  Purpose:
    Totals sessions/events per app config, useful for comparing usage
    across the different map products sharing this OMBC instance.
==========================================================================*/
CREATE OR ALTER VIEW ANALYTICS_CONFIG_USAGE_VW AS
SELECT
  ROW_NUMBER() OVER (ORDER BY CONFIG_NAME, [DATE], APP_REALM) AS ANALYTIC_ID,
    APP_REALM,
    CONFIG_NAME,
    [DATE],
    SESSION_COUNT,
    EVENT_COUNT,
    FIRST_SEEN,
    LAST_SEEN
FROM dbo.ANALYTICS_APP_TOTALS_VW;
GO

/*==========================================================================
  VIEW: dbo.ANALYTICS_EVENTS_WITH_GEOMETRY_VW
  Purpose:
    Events that captured a location/route (Map Click, Find Route, etc.),
    useful for plotting user activity hotspots on a map.
==========================================================================*/
CREATE OR ALTER VIEW ANALYTICS_EVENTS_WITH_GEOMETRY_VW AS
SELECT
    EVENT_ID AS ANALYTIC_ID,
    EVENT_ID,
    APP_REALM,
    CONFIG_NAME,
    SESSION_ID,
    CATEGORY,
    ACTION,
    LABEL,
    META,
    GEOMETRY,
    [DATE],
    [TIMESTAMP] AS [TIMESTAMP]
FROM dbo.ANALYTICS_GEOMETRY_SOURCE_VW
WHERE NOT (CATEGORY = 'Application' AND ACTION = 'Initial Load');
GO
/*==========================================================================
  VIEW: dbo.ANALYTICS_EVENTS_VW
  Purpose:
    Events that captured a location/route (Map Click, Find Route, etc.),
    useful for plotting user activity hotspots on a map. General view without geometry.
==========================================================================*/
CREATE OR ALTER VIEW ANALYTICS_EVENTS_VW AS
SELECT
    EVENT_ID AS ANALYTIC_ID,
    EVENT_ID,
    APP_REALM,
    CONFIG_NAME,
    SESSION_ID,
    CATEGORY,
    ACTION,
    LABEL,
    META,
    [DATE],
    [TIMESTAMP]
FROM dbo.ANALYTICS_EVENTS_WITH_GEOMETRY_VW;
GO
