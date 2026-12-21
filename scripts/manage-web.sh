
#!/usr/bin/env bash
set -euo pipefail

# --------------------------------------------------
# Configuration
# --------------------------------------------------

APP="openmapbc-web"
REPO="https://github.com/bcgov/OpenMapBC.git"
BRANCH="main"
DOCKERFILE="compose/web/Dockerfile"
CONFIG_SECRET="openmapbc-web-conf"
CONFIGURATION_PVC="${APP}-configuration"
CONFIGURATION_PVC_SIZE="500M"
CONFIGURATION_MOUNT_PATH="/var/www/html/configuration"
CACHE_PVC="${APP}-cache"
CACHE_PVC_SIZE="500M"
CACHE_MOUNT_PATH="/var/cache/ombc"
MIN_REPLICAS=1
MAX_REPLICAS=2
CPU_TARGET=75

# --------------------------------------------------
# Validate action
# --------------------------------------------------

ACTION="${1:-}"

case "$ACTION" in
    build+deploy|remove) ;;
    *)
        echo
        echo "Usage: $(basename "$0") build+deploy|remove"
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

    echo ">>> Removing OpenMapBC..."

    oc delete hpa "${APP}" --ignore-not-found
    oc delete route "${APP}" --ignore-not-found
    oc delete service "${APP}" --ignore-not-found
    oc delete deployment "${APP}" --ignore-not-found
    oc delete buildconfig "${APP}" --ignore-not-found
    oc delete imagestream "${APP}" --ignore-not-found

    echo
    echo ">>> OpenMapBC removed."
    exit 0
fi

# --------------------------------------------------
# Verify configuration Secret
# --------------------------------------------------

echo ">>> Checking application configuration Secret..."

if ! oc get secret "${CONFIG_SECRET}" >/dev/null 2>&1; then
    echo "ERROR: Secret '${CONFIG_SECRET}' does not exist."
    echo "Create the configuration Secret before deploying."
    exit 1
fi

# --------------------------------------------------
# Create shared configuration PVC
# --------------------------------------------------

echo ">>> Creating/updating shared configuration PVC..."

oc apply -f - <<EOF
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ${CONFIGURATION_PVC}
  labels:
    app: ${APP}
spec:
  accessModes:
    - ReadWriteMany
  storageClassName: netapp-file-standard
  resources:
    requests:
      storage: ${CONFIGURATION_PVC_SIZE}
EOF

# --------------------------------------------------
# Create shared cache PVC
# --------------------------------------------------

echo ">>> Creating/updating shared cache PVC..."

oc apply -f - <<EOF
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ${CACHE_PVC}
  labels:
    app: ${APP}
spec:
  accessModes:
    - ReadWriteMany
  storageClassName: netapp-file-standard
  resources:
    requests:
      storage: ${CACHE_PVC_SIZE}
EOF

# --------------------------------------------------
# Create ImageStream
# --------------------------------------------------

echo ">>> Creating ImageStream..."

oc apply -f - <<EOF
apiVersion: image.openshift.io/v1
kind: ImageStream
metadata:
  name: ${APP}
  labels:
    app: ${APP}
EOF

# --------------------------------------------------
# Create BuildConfig
# --------------------------------------------------

echo ">>> Creating BuildConfig..."

oc apply -f - <<EOF
apiVersion: build.openshift.io/v1
kind: BuildConfig
metadata:
  name: ${APP}
  labels:
    app: ${APP}
spec:
  runPolicy: Serial
  source:
    type: Git
    git:
      uri: ${REPO}
      ref: ${BRANCH}
  strategy:
    type: Docker
    dockerStrategy:
      dockerfilePath: ${DOCKERFILE}
  output:
    to:
      kind: ImageStreamTag
      name: ${APP}:latest
EOF

# --------------------------------------------------
# Build image
# --------------------------------------------------

echo ">>> Starting image build..."

oc start-build "${APP}" --follow

# --------------------------------------------------
# Clean up old build pods
# --------------------------------------------------

echo ">>> Cleaning up completed OpenMapBC build pods..."

while IFS= read -r BUILD; do

    [[ -z "$BUILD" ]] && continue

    oc delete pods \
        -l "openshift.io/build.name=${BUILD}" \
        --field-selector=status.phase=Succeeded \
        --ignore-not-found \
        --wait=false

    oc delete pods \
        -l "openshift.io/build.name=${BUILD}" \
        --field-selector=status.phase=Failed \
        --ignore-not-found \
        --wait=false

done < <(
    oc get builds \
        -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}' \
        | grep "^${APP}-" || true
)

echo ">>> Build pod cleanup complete."

# --------------------------------------------------
# Get immutable image digest
# --------------------------------------------------

echo ">>> Retrieving newly built image..."

IMAGE=$(oc get istag "${APP}:latest" \
    -o jsonpath='{.image.dockerImageReference}')

if [[ -z "${IMAGE}" ]]; then
    echo "ERROR: Could not retrieve the latest image digest."
    exit 1
fi

echo "Using image: ${IMAGE}"

# --------------------------------------------------
# Create or update Deployment
# --------------------------------------------------

echo ">>> Creating/updating Deployment..."

REPLICAS=$(oc get deployment "${APP}" --ignore-not-found -o jsonpath='{.spec.replicas}')
if [[ -z "$REPLICAS" ]] || (( REPLICAS < MIN_REPLICAS )); then
    REPLICAS=$MIN_REPLICAS
fi

oc apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${APP}
  labels:
    app: ${APP}
spec:
  replicas: ${REPLICAS}
  minReadySeconds: 20
  selector:
    matchLabels:
      app: ${APP}
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: ${APP}
    spec:
      affinity:
        podAntiAffinity:
          preferredDuringSchedulingIgnoredDuringExecution:
            - weight: 100
              podAffinityTerm:
                labelSelector:
                  matchLabels:
                    app: ${APP}
                topologyKey: kubernetes.io/hostname
      containers:
        - name: ${APP}
          image: ${IMAGE}
          imagePullPolicy: IfNotPresent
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
            - name: app-config
              mountPath: /opt/app/config
              readOnly: true
            - name: app-configuration
              mountPath: ${CONFIGURATION_MOUNT_PATH}
              readOnly: true
            - name: app-cache
              mountPath: ${CACHE_MOUNT_PATH}
          resources:
            requests:
              cpu: 250m
              memory: 512Mi
            limits:
              cpu: "1"
              memory: 1Gi
      volumes:
        - name: app-config
          secret:
            secretName: ${CONFIG_SECRET}
        - name: app-configuration
          persistentVolumeClaim:
            claimName: ${CONFIGURATION_PVC}
        - name: app-cache
          persistentVolumeClaim:
            claimName: ${CACHE_PVC}
EOF

# --------------------------------------------------
# Create or update autoscaler
# --------------------------------------------------

echo ">>> Creating/updating HorizontalPodAutoscaler..."

oc apply -f - <<EOF
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: ${APP}
  labels:
    app: ${APP}
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: ${APP}
  minReplicas: ${MIN_REPLICAS}
  maxReplicas: ${MAX_REPLICAS}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: ${CPU_TARGET}
EOF

# --------------------------------------------------
# Create Service
# --------------------------------------------------

echo ">>> Creating Service..."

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
      targetPort: 8080
      protocol: TCP
EOF

# --------------------------------------------------
# Create Route
# --------------------------------------------------

echo ">>> Creating HTTPS Route..."

EXISTING_ROUTE_HOST=$(oc get route "${APP}" --ignore-not-found -o jsonpath='{.spec.host}')

oc apply -f - <<EOF
apiVersion: route.openshift.io/v1
kind: Route
metadata:
  name: ${APP}
  labels:
    app: ${APP}
  annotations:
    haproxy.router.openshift.io/disable_cookies: "true"
    haproxy.router.openshift.io/balance: roundrobin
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

# --------------------------------------------------
# Wait for deployment
# --------------------------------------------------

echo ">>> Waiting for application rollout..."

oc rollout status deployment/"${APP}" --timeout=300s

# --------------------------------------------------
# Final status
# --------------------------------------------------

echo
echo "========================================"
echo " OpenMapBC deployment complete!"
echo
echo " URL:   https://${SERVICE_HOSTNAME}"
echo " Image: ${IMAGE}"
echo "========================================"
echo

oc get pods -l app="${APP}"
oc get hpa "${APP}"
