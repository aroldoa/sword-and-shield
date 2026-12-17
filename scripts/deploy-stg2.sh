#!/bin/zsh
# Deploys the site to stg2.theswordandshield.org (D3ES-WEB08, 172.25.4.107). Adapted from
# cornerstone-umbraco/astro-site/scripts/deploy-stg2.sh, which deploys to the same server.
#
# IIS runs the site's Node server itself (web.config → AspNetCoreModuleV2 → start.mjs), so a deploy is:
# build, upload next to the live copy, then swap folders behind app_offline.htm. IIS restarts Node
# when app_offline.htm goes away. If the site doesn't answer afterwards, the old copy is put back.
#
# stg2 runs on two servers behind a load balancer: run this once per server share
# (D3BS-WEB07 at smb://172.25.4.107/Websites, D3BS-WEB08 at smb://172.25.4.108/Websites).
# Needs: the share smb://172.25.4.107/stg2.theswordandshield.org mounted (default path below) and the
# PUBLIC_SANITY_* settings in .env (they are built into the bundle).
#
# Usage: scripts/deploy-stg2.sh [mounted share path]
# Production: SITE_URL=https://www.theswordandshield.org/ SERVER_ROOT=file:///C:/Websites/www.theswordandshield.org/ \
#   scripts/deploy-stg2.sh /Volumes/<share>/www.theswordandshield.org   (WEB11 172.26.31.11, WEB12 172.26.31.12)
set -euo pipefail

SHARE=${1:-/Volumes/stg2.theswordandshield.org}
SITE_URL=${SITE_URL:-https://stg2.theswordandshield.org/}
SERVER_ROOT=${SERVER_ROOT:-file:///C:/Websites/stg2.theswordandshield.org/}
ROOT=${0:A:h:h}
STAMP=$(date +%Y%m%d-%H%M%S)

# Refuse to deploy a branch that is missing work from main. Set ALLOW_STALE_BRANCH=1 to deploy anyway.
if [[ ${ALLOW_STALE_BRANCH:-} != 1 ]] && ! git -C "$ROOT" merge-base --is-ancestor main HEAD; then
  echo "The checked-out branch ($(git -C "$ROOT" rev-parse --abbrev-ref HEAD)) is missing these commits from main:"
  git -C "$ROOT" log --oneline HEAD..main | head -10
  echo "Deploy from main, or merge main into this branch first (git merge main). Nothing was deployed."
  exit 1
fi

[[ -f $SHARE/start.mjs && -f $SHARE/web.config ]] || { echo "stg2 share not mounted at $SHARE"; exit 1; }
# A dist-next with no files (left by a deploy stopped before uploading any) is reused; one with files in it isn't.
if [[ -e $SHARE/dist-next ]] && [[ -n $(find $SHARE/dist-next -type f | head -1) ]]; then
  echo "$SHARE/dist-next already exists and isn't empty; remove it first"; exit 1
fi

echo "Building…"
cd $ROOT
rm -rf dist
# --mode staging so the build reads .env (Sanity project and dataset) the same way cornerstone's does.
ASTRO_ADAPTER=node npx astro build --mode staging >/dev/null

# The build records this Mac's folders as file:// URLs; Node on Windows needs the server's.
LOCAL_ROOT="file://$ROOT/"
grep -rl -- "$LOCAL_ROOT" dist/server | while read -r file; do
  LC_ALL=C sed -i '' "s#${LOCAL_ROOT}#${SERVER_ROOT}#g" "$file"
done
if grep -rq -- "file://$HOME" dist/server; then echo "Mac paths left in the build; stopping"; exit 1; fi
# The Sanity project ID must be built in (stg2 supplies no settings of its own).
if ! grep -rq "euqufp3t" dist/server; then echo "Sanity project ID missing from the build; stopping"; exit 1; fi

echo "Uploading…"
for attempt in 1 2 3 4 5; do
  rsync -rt --partial --exclude '.DS_Store' dist/ "$SHARE/dist-next/" && break
  echo "  upload interrupted, retrying ($attempt)"; sleep 3
done
local_count=$(find dist -type f | wc -l | tr -d ' ')
remote_count=$(find "$SHARE/dist-next" -type f | wc -l | tr -d ' ')
[[ $local_count == $remote_count ]] || { echo "Upload incomplete ($remote_count of $local_count files)"; exit 1; }

# The load balancer probes /health.txt on each server and drops a server that 404s on it (and if both
# drop, the site resets every connection). Each server's file is unique to it, so carry it forward
# from the build being replaced, or from the site folder.
health="$SHARE/dist/client/health.txt"; [[ -f $health ]] || health="$SHARE/health.txt"
[[ -f $health ]] || { echo "No health.txt in $SHARE (needed by the load balancer). Nothing was deployed."; exit 1; }
cp "$health" "$SHARE/dist-next/client/health.txt"

echo "Swapping…"
print '<html><body>Updating, back in a minute.</body></html>' > "$SHARE/app_offline.htm"
sleep 5
mv "$SHARE/dist" "$SHARE/dist-prev-$STAMP"
mv "$SHARE/dist-next" "$SHARE/dist"
rm "$SHARE/app_offline.htm"

for attempt in {1..24}; do
  code=$(curl -s -o /dev/null -m 60 -w '%{http_code}' $SITE_URL || true)
  if [[ $code == 200 ]]; then
    echo "Live: $SITE_URL (previous build kept as dist-prev-$STAMP)"
    exit 0
  fi
  sleep 5
done

echo "Site not answering; rolling back. Latest Node log:"
tail -n 15 "$SHARE/logs/$(ls -t $SHARE/logs | head -1)" || true
print '<html><body>Updating, back in a minute.</body></html>' > "$SHARE/app_offline.htm"
sleep 5
mv "$SHARE/dist" "$SHARE/dist-failed-$STAMP"
mv "$SHARE/dist-prev-$STAMP" "$SHARE/dist"
rm "$SHARE/app_offline.htm"
exit 1
