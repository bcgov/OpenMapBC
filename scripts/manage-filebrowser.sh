#!/usr/bin/env bash
set -euo pipefail

# --------------------------------------------------
# Configuration
# --------------------------------------------------

APP="openmapbc-filebrowser"
IMAGE="docker.io/filegator/filegator:v8.1.4"
AUTH_SECRET="${APP}-admin"
CONFIGURATION_PVC="openmapbc-web-configuration"
CONFIGURATION_MOUNT_PATH="/data/repository"
IP_ALLOWLIST="142.34.53.0/24 142.22.0.0/15 142.24.0.0/13 142.32.0.0/13"

# --------------------------------------------------
# Validate action
# --------------------------------------------------

ACTION="${1:-}"

case "$ACTION" in
    deploy|remove) ;;
    *)
        echo
        echo "Usage: $(basename "$0") deploy|remove"
        echo
        exit 1
        ;;
esac

# --------------------------------------------------
# OpenShift project
# --------------------------------------------------

PROJ=$(oc project -q)

echo
echo "========================================"
echo " Application:  ${APP}"
echo " Project:      ${PROJ}"
echo " Action:       ${ACTION}"
echo "========================================"
echo

read -r -p "Continue? [y/N]: " CONFIRM
[[ "$CONFIRM" =~ ^[Yy]$ ]] || exit 0

# --------------------------------------------------
# Remove deployment
# --------------------------------------------------

if [[ "$ACTION" == "remove" ]]; then
    echo ">>> Removing file browser..."
    oc delete route "${APP}" --ignore-not-found
    oc delete service "${APP}" --ignore-not-found
    oc delete deployment "${APP}" --ignore-not-found
    echo ">>> File browser removed; the PVC and Secret were retained."
    exit 0
fi

# --------------------------------------------------
# Verify existing PVC and authentication Secret
# --------------------------------------------------

echo ">>> Checking configuration PVC..."
oc get pvc "${CONFIGURATION_PVC}" >/dev/null

echo ">>> Checking administrator Secret..."
ADMIN_PASSWORD=$(oc get secret "${AUTH_SECRET}" -o 'jsonpath={.data.password}' | base64 --decode && printf '.')
ADMIN_PASSWORD="${ADMIN_PASSWORD%.}"
if (( ${#ADMIN_PASSWORD} < 8 )) || [[ "$ADMIN_PASSWORD" == "admin123" ]] \
    || [[ "$ADMIN_PASSWORD" =~ ^[[:space:]]|[[:space:]]$ ]]; then
    echo "ERROR: Secret '${AUTH_SECRET}' must contain a non-default password of at least 8 characters without leading or trailing whitespace."
    echo "See the file browser setup instructions in README.md."
    exit 1
fi
unset ADMIN_PASSWORD

# --------------------------------------------------
# Create or update Deployment
# --------------------------------------------------

echo ">>> Creating/updating Deployment..."
oc apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${APP}
  labels:
    app: ${APP}
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels:
      app: ${APP}
  template:
    metadata:
      labels:
        app: ${APP}
    spec:
      initContainers:
        - name: prepare-filegator
          image: ${IMAGE}
          command:
            - /bin/sh
            - -ec
            - |
              cp /data/private/users.json.sample /state/users.json.sample
              printf '%s\n' '{"security":{"secure_cookies":true}}' > /state/config.json
          volumeMounts:
            - name: filegator-state
              mountPath: /state
      containers:
        - name: ${APP}
          image: ${IMAGE}
          command:
            - /bin/sh
            - -ec
            - |
              if [ "\${#FILEGATOR_ADMIN_PASSWORD}" -lt 8 ] || [ "\$FILEGATOR_ADMIN_PASSWORD" = "admin123" ]; then
                echo "ERROR: FileGator administrator password is invalid." >&2
                exit 1
              fi
              case "\$FILEGATOR_ADMIN_PASSWORD" in
                [[:space:]]*|*[[:space:]])
                  echo "ERROR: FileGator administrator password must not start or end with whitespace." >&2
                  exit 1
                  ;;
              esac
              exec /usr/local/bin/filegator -init -addr 0.0.0.0:8080 -config /data/private/config.json
          env:
            - name: FILEGATOR_ADMIN_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: ${AUTH_SECRET}
                  key: password
          ports:
            - name: http
              containerPort: 8080
              protocol: TCP
          readinessProbe:
            httpGet:
              path: /
              port: http
            periodSeconds: 10
          volumeMounts:
            - name: configuration
              mountPath: ${CONFIGURATION_MOUNT_PATH}
            - name: filegator-state
              mountPath: /data/private
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
      volumes:
        - name: configuration
          persistentVolumeClaim:
            claimName: ${CONFIGURATION_PVC}
        - name: filegator-state
          emptyDir: {}
EOF

# --------------------------------------------------
# Create Service and HTTPS Route
# --------------------------------------------------

echo ">>> Creating/updating Service..."
oc apply -f - <<EOF
apiVersion: v1
kind: Service
metadata:
  name: ${APP}
  labels:
    app: ${APP}
spec:
  selector:
    app: ${APP}
  ports:
    - name: http
      port: 8080
      targetPort: http
      protocol: TCP
EOF

echo ">>> Creating/updating HTTPS Route..."
EXISTING_ROUTE_HOST=$(oc get route "${APP}" --ignore-not-found -o jsonpath='{.spec.host}')

oc apply -f - <<EOF
apiVersion: route.openshift.io/v1
kind: Route
metadata:
  name: ${APP}
  annotations:
    haproxy.router.openshift.io/ip_allowlist: "${IP_ALLOWLIST}"
  labels:
    app: ${APP}
spec:
${EXISTING_ROUTE_HOST:+  host: ${EXISTING_ROUTE_HOST}}
  to:
    kind: Service
    name: ${APP}
  port:
    targetPort: http
  tls:
    termination: edge
    insecureEdgeTerminationPolicy: Redirect
EOF

SERVICE_HOSTNAME=$(oc get route "${APP}" -o jsonpath='{.spec.host}')
if [[ -z "${SERVICE_HOSTNAME}" ]]; then
    echo "ERROR: Route '${APP}' has no assigned hostname." >&2
    exit 1
fi

# Restart to pick up any changes to the authentication Secret.
oc rollout restart deployment/"${APP}"
oc rollout status deployment/"${APP}" --timeout=300s

echo
echo "========================================"
echo " File browser deployment complete!"
echo " URL: https://${SERVICE_HOSTNAME}"
echo "========================================"
echo

oc get pods -l app="${APP}"
