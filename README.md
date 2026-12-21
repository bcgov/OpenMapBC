# $\Huge\textcolor{#003366}{\boldsymbol{\mathsf{OpenMap}}}\textcolor{#FCBA19}{\boldsymbol{\mathsf{BC}}}$

OpenMapBC is a configurable web mapping platform built with OpenLayers, Apache,
PHP, and Microsoft SQL Server.

## OpenShift Deployment Steps

### Login and set the target OpenShift Project

You need Bash, the OpenShift CLI (`oc`), access to an OpenShift project, and a
configured SQL Server database. Log in and select the project before running
the commands below:

```bash
oc login <cluster-url>
oc project <project-name>
```

### Define Network Policies

Allow OpenShift ingress traffic to all pods in the selected project:

```bash
oc apply -f - <<'EOF'
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-from-openshift-ingress
  labels:
    template: quickstart-network-security-policy
spec:
  podSelector: {}
  policyTypes:
    - Ingress
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              network.openshift.io/policy-group: ingress
EOF
```

### Setup Database

Apply the [database schema](doc/database/schema.sql) to a new database. Review
the optional seed scripts in [doc/database](doc/database/) before using them.

### Create the Configuration Secret

Replace the placeholders with your deployment settings and run this command in
the selected OpenShift project. Entered secrets may remain in shell history;
do not commit them to the repository.

```bash
oc create secret generic openmapbc-web-conf \
  --from-file=openmapbc-web-conf.php=/dev/stdin \
  --dry-run=client -o yaml <<'PHP' | oc apply -f -
<?php

// Set the timezone
date_default_timezone_set("America/Vancouver");

// Application settings
DEFINE("APP_REALM", "public");
DEFINE("APP_ENVIRONMENT", "DEV");
DEFINE("APP_DEFAULT_TITLE", "OpenMapBC");
DEFINE("APP_DEFAULT_DESCRIPTION", "A configurable and quickly deployable webmap framework that provides spatial data visualization and discovery.");
DEFINE("APP_DEFAULT_AUTHOR", "OpenMapBC Product Team");
DEFINE("ADMIN_TOKEN_SECRET", "<unique-random-secret>");

// SQL Server Database connection settings
DEFINE("DB_HOST", "<sql-server-hostname>");
DEFINE("DB_PORT", 1433);
DEFINE("DB_NAME", "<database-name>");
DEFINE("DB_RW_USER", "<read-write-user>");
DEFINE("DB_RW_PASS", "<read-write-password>");
DEFINE("DB_RO_USER", "<read-only-user>");
DEFINE("DB_RO_PASS", "<read-only-password>");

// Log settings
DEFINE("LOG_OUTPUT", "stdout");
DEFINE("LOG_LEVEL", "INFO");

?>
PHP
```

The deployment mounts the Secret outside the web root and Apache points
`OMBC_CONFIG_FILE` to it. 

### Run the scripts

From the repository root:

```bash
# Build and deploy OpenMapBC.
bash scripts/manage-web.sh build+deploy

# Select and deploy a previous completed build.
bash scripts/rollback-web.sh

```

The deployment resources are named `openmapbc-web`. The deployment script
builds from the remote repository's `main` branch, not local uncommitted
changes. It creates a CPU autoscaler with 3 to 5 pods and a 5 GiB
`openmapbc-web-configuration` ReadWriteMany PVC using the
`netapp-file-standard` storage class. Each web pod mounts that claim read-only
at `/var/www/html/configuration`. Populate the claim separately with files
readable by the web pods; it is distinct from the configuration Secret.
Removal deletes the deployment resources but leaves the PVCs, configuration
Secret, and database in place. Rollback changes the deployed image, not the
PVCs, Secret, or database.

### Manage configuration files

The optional FileGator file browser manages the configuration PVC through an
HTTPS Route. Deploy the web application first to create the PVC. Create a
separate Secret for the initial `admin` password:

```bash
oc create secret generic openmapbc-filebrowser-admin \
  --from-literal='password=REPLACE_WITH_PASSWORD'
```

Replace `REPLACE_WITH_PASSWORD` with a strong password of at least 8 characters
without leading or trailing whitespace. Do not use the published default
`admin123`. The command can expose the password in shell history and process
arguments. Protect access to the Secret and the Route; anyone with these
credentials can modify the configuration files.

```bash
# Deploy the file browser.
bash scripts/manage-filebrowser.sh deploy
```

The configuration PVC must allow the OpenShift-assigned pod user to read and
write its contents, and files created by the file browser must be readable by
the web pods. The application pods continue to mount the PVC read-only.
FileGator's accounts and settings use temporary pod storage and reset when the
pod is replaced; the configuration files on the PVC remain. The Secret supplies
the initial password on each new pod. Changes to the Secret do not update a
running pod or an existing FileGator account; update the Secret and redeploy to
create a new pod with the new initial password.

The Route allows the subnets configured in `IP_ALLOWLIST` in the script. This
does not restrict direct access from inside the cluster.

## Documentation

- [Application architecture and workflows](doc/APP_ARCHITECTURE_AND_WORKFLOWS.md)
- [Apache and PHP configuration](compose/web/configuration.md)
- [Application configuration examples](src/application/app-config-examples.txt)
- [Database schema and seed scripts](doc/database/)

## OpenShift Removal Steps

### Run the scripts

From the repository root:

```bash

# Remove OpenMapBC deployment resources.
bash scripts/manage-web.sh remove

# Remove the file browser without deleting the PVC or Secret.
bash scripts/manage-filebrowser.sh remove

```

Delete associated PVCs and secrets.

## License

OpenMapBC is licensed under the [Apache License 2.0](LICENSE).
