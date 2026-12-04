#!/usr/bin/env bash
# Remove the demo of a line (its containers, its network, its files):   bash .github/scripts/remove-demo.sh <line> [--image]
set -uo pipefail
LINE="${1:-8.1.4.1}"
case "${LINE}" in 8.1.4.1|8.0.5.2) ;; *) echo "No line ${LINE}: the demo has 8.1.4.1 and 8.0.5.2." ; exit 1 ;; esac
ROOT="$(cd "$(dirname "$0")/../.." && pwd)" ; TAG="${LINE//./-}" ; NAME="rails-steps-${TAG}"
docker rm -f "${NAME}" "${NAME}-mail" > /dev/null 2>&1 ; docker network rm "${NAME}-net" > /dev/null 2>&1
rm -rf "${ROOT}/demo-app/${TAG}"
[ "${2:-}" = --image ] && docker rmi "${NAME}" > /dev/null 2>&1
echo "The demo of Rails ${LINE} is removed."
