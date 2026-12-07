#!/bin/sh
# Restore one demo scan and serve it. The demo worker answers demo.nyx.internal
# for this container only: /job names the scan, /source is the scanned commit as
# a GitHub tarball, /bundle is Nyx's config and database from the scan.
set -eu

ROOT=/tmp/nyxdemo
API=${NYX_DEMO_API:-http://demo.nyx.internal}

curl -fsS --retry 3 "$API/job" -o /tmp/job
read -r JOB NAME COMMIT < /tmp/job
case "$NAME" in
  ""|*/*|.*) echo "bad checkout name" >&2; exit 1 ;;
esac
echo "scan $JOB: $NAME at $COMMIT"

# The same paths the scan used in Actions: Nyx stores absolute paths.
SRC="$ROOT/src/$NAME"
mkdir -p "$SRC" "$ROOT/cache" "$ROOT/home"
curl -fsS --retry 3 "$API/source" -o /tmp/src.tar.gz
tar -xzf /tmp/src.tar.gz -C "$SRC" --strip-components=1 --no-same-owner --no-same-permissions
find "$SRC" -type l -delete
rm /tmp/src.tar.gz

curl -fsS --retry 3 "$API/bundle" -o /tmp/bundle.tar.gz
tar -xzf /tmp/bundle.tar.gz -C "$ROOT" --no-same-owner --no-same-permissions config data
rm /tmp/bundle.tar.gz

export XDG_CONFIG_HOME="$ROOT/config" XDG_DATA_HOME="$ROOT/data" XDG_CACHE_HOME="$ROOT/cache" HOME="$ROOT/home"
nyx serve "$SRC" --port 9750 --no-browser &
NYX=$!

# nginx starts listening only once Nyx is healthy, so the platform's readiness
# check (a request to port 8080) passes only when the UI works.
i=0
until curl -fsS http://127.0.0.1:9750/api/health >/dev/null 2>&1; do
  kill -0 "$NYX" 2>/dev/null || { echo "nyx serve exited" >&2; exit 1; }
  i=$((i + 1))
  [ "$i" -lt 120 ] || { echo "nyx serve did not become healthy" >&2; exit 1; }
  sleep 0.5
done

exec nginx -e stderr -c /etc/nyx-demo/nginx.conf -g 'daemon off;'
