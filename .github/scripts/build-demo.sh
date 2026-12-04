#!/usr/bin/env bash
# The demo of this pack's own suite: a line of the framework on the official Ruby image by its digest, its app made in
# the image (demo/rails-demo-app.sh), in development mode, capped at 512 MB, its mail to a mail catcher beside it
# (Mailpit, by digest, capped at 128 MB), run as the image's own user (the app is the image's), its secret_key_base from the environment into a file only you can read
# (never from a command line; it refuses to start without one).
#   RAILS_DEMO_SECRET_KEY_BASE=… bash .github/scripts/build-demo.sh <line>     (8.1.4.1 or 8.0.5.2)
set -uo pipefail
LINE="${1:-8.1.4.1}"
RUBY='docker.io/library/ruby@sha256:5ac6b9f959a3356af5fc4f6a80a30106d99fd51785633f8a365be73cbe84e199'   # 4.0.10-slim-bookworm
MAILPIT='docker.io/axllent/mailpit@sha256:1c0beb8db617aa61841cfcbb166529a6c246f606059038e3b0bf08d609fbfb3d'   # v1.34.1
case "${LINE}" in
  8.1.4.1) PORT=8780 ; MAIL=8790 ;;
  8.0.5.2) PORT=8781 ; MAIL=8791 ;;
  *) echo "No line ${LINE}: the demo has 8.1.4.1 and 8.0.5.2." ; exit 1 ;;
esac
if [ "${#RAILS_DEMO_SECRET_KEY_BASE}" -lt 64 ] ; then
  echo "Set RAILS_DEMO_SECRET_KEY_BASE in the environment (64 characters or more): the demo never runs without its secret." ; exit 1
fi
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TAG="${LINE//./-}" ; NAME="rails-steps-${TAG}" ; DIR="${ROOT}/demo-app/${TAG}" ; NET="${NAME}-net"
docker rm -f "${NAME}" "${NAME}-mail" > /dev/null 2>&1 ; docker network rm "${NET}" > /dev/null 2>&1
rm -rf "${DIR}" ; mkdir -p "${DIR}" ; chmod 700 "${DIR}"
( umask 077 ; printf '%s' "${RAILS_DEMO_SECRET_KEY_BASE}" > "${DIR}/secret_key_base" )
docker image inspect "${NAME}" > /dev/null 2>&1 || docker build -q -t "${NAME}" --build-arg RAILS_VERSION="${LINE}" \
  --build-arg RUBY_IMAGE="${RUBY}" "${ROOT}/demo" > /dev/null || { echo "The demo's image could not be built." ; exit 1 ; }
docker network create "${NET}" > /dev/null || exit 1
docker run -d --name "${NAME}-mail" --network "${NET}" --network-alias mail --memory 128m --memory-swap 128m \
  -p "127.0.0.1:${MAIL}:8025" "${MAILPIT}" > /dev/null || exit 1
docker run -d --name "${NAME}" --network "${NET}" --memory 512m --memory-swap 512m -p "127.0.0.1:${PORT}:3000" \
  -e APP_HOST="127.0.0.1:${PORT}" -e APP_PROTOCOL=http -e SMTP_HOST=mail -e SMTP_PORT=1025 -e SIGN_IN_RATE_LIMIT=500 \
  -e SECRET_KEY_BASE_FILE=/run/demo/secret_key_base -v "${DIR}/secret_key_base:/run/demo/secret_key_base:ro" \
  "${NAME}" > /dev/null || exit 1
for i in $(seq 1 90) ; do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/up")" = 200 ] && curl -fs -o /dev/null "http://127.0.0.1:${MAIL}/api/v1/info" ; then
    echo "The demo of Rails ${LINE} is up at http://127.0.0.1:${PORT} (its mail at http://127.0.0.1:${MAIL})." ; exit 0
  fi
  sleep 1
done
echo "The demo of Rails ${LINE} did not answer." ; docker logs --tail 40 "${NAME}" 2>&1 | sed -E 's/[0-9a-fA-F]{32,}/…/g' ; exit 1
