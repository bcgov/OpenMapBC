
#!/usr/bin/env bash
set -euo pipefail

# --------------------------------------------------
# Configuration
# --------------------------------------------------

APP="openmapbc-web"
DEPLOYMENT="openmapbc-web"
CONTAINER="openmapbc-web"

# --------------------------------------------------
# OpenShift project
# --------------------------------------------------

PROJECT=$(oc project -q)

echo
echo "========================================"
echo " Application:  ${APP}"
echo " Project:      ${PROJECT}"
echo " Action:       Rollback"
echo "========================================"
echo

# --------------------------------------------------
# Verify deployment exists
# --------------------------------------------------

echo ">>> Checking OpenMapBC deployment..."

if ! oc get deployment "${DEPLOYMENT}" >/dev/null 2>&1; then
    echo "ERROR: Deployment '${DEPLOYMENT}' not found."
    exit 1
fi

# --------------------------------------------------
# List available builds
# --------------------------------------------------

echo ">>> Available completed builds (newest first):"
echo

BUILDS=()

while IFS='|' read -r CREATED NAME STATUS; do

    [[ "$NAME" == "${APP}-"* ]] || continue
    [[ "$STATUS" == "Complete" ]] || continue

    BUILDS+=("$NAME")

    INDEX=${#BUILDS[@]}
    DATE=${CREATED%%.*}
    DATE=${DATE/T/ }

    printf "  %2d) %-20s %s\n" "$INDEX" "$NAME" "$DATE"

done < <(
    oc get builds \
        -o jsonpath='{range .items[*]}{.metadata.creationTimestamp}{"|"}{.metadata.name}{"|"}{.status.phase}{"\n"}{end}' \
        | sort -r
)

if [[ ${#BUILDS[@]} -eq 0 ]]; then
    echo "No completed OpenMapBC builds found."
    exit 1
fi

# --------------------------------------------------
# Select build
# --------------------------------------------------

echo
echo "  0) Cancel"
echo

read -r -p "Select a build to deploy: " SELECTION

[[ "$SELECTION" =~ ^[0-9]+$ ]] || {
    echo "Invalid selection."
    exit 1
}

[[ "$SELECTION" -ne 0 ]] || exit 0

if (( SELECTION < 1 || SELECTION > ${#BUILDS[@]} )); then
    echo "Invalid selection."
    exit 1
fi

BUILD="${BUILDS[$((SELECTION - 1))]}"

echo
echo "Selected build: ${BUILD}"

# --------------------------------------------------
# Retrieve immutable image digest
# --------------------------------------------------

echo ">>> Retrieving image from selected build..."

DIGEST=$(oc get build "${BUILD}" \
    -o jsonpath='{.status.output.to.imageDigest}')

if [[ -z "$DIGEST" ]]; then
    echo "ERROR: No image digest found for ${BUILD}."
    echo "The build image may no longer be available."
    exit 1
fi

IMAGE="image-registry.openshift-image-registry.svc:5000/${PROJECT}/${APP}@${DIGEST}"

echo
echo "Image to deploy:"
echo "${IMAGE}"
echo

# --------------------------------------------------
# Display current deployment
# --------------------------------------------------

CURRENT_IMAGE=$(oc get deployment "${DEPLOYMENT}" \
    -o jsonpath='{.spec.template.spec.containers[?(@.name=="openmapbc-web")].image}')

echo "Currently deployed image:"
echo "${CURRENT_IMAGE}"
echo

# --------------------------------------------------
# Confirm rollback
# --------------------------------------------------

read -r -p "Deploy ${BUILD}? [y/N]: " CONFIRM

[[ "$CONFIRM" =~ ^[Yy]$ ]] || {
    echo "Deployment cancelled."
    exit 0
}

# --------------------------------------------------
# Deploy selected build
# --------------------------------------------------

echo
echo ">>> Deploying ${BUILD}..."

oc set image deployment/"${DEPLOYMENT}" \
    "${CONTAINER}=${IMAGE}"

# --------------------------------------------------
# Wait for deployment
# --------------------------------------------------

echo
echo ">>> Waiting for application rollout..."

oc rollout status deployment/"${DEPLOYMENT}" --timeout=300s

# --------------------------------------------------
# Final status
# --------------------------------------------------

echo
echo "========================================"
echo " OpenMapBC rollback successful!"
echo
echo " Build: ${BUILD}"
echo " Image: ${DIGEST}"
echo "========================================"
echo

oc get pods -l app="${APP}"
