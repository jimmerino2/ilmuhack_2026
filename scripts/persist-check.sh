#!/usr/bin/env bash
# Checks that data survives a redeploy (i.e. the deployment is not on the file driver).
#
# Before the redeploy: creates a worker named "Persist", reads it back, prints its id.
#   BASE_URL=https://your-app.vercel.app OWNER_TOKEN=secret bash scripts/persist-check.sh
# After the redeploy: confirms that worker still exists, then deletes it.
#   ID=w_xxxxxxxx BASE_URL=https://your-app.vercel.app OWNER_TOKEN=secret bash scripts/persist-check.sh
set -u
BASE="${BASE_URL:-http://localhost:3000}"
BASE="${BASE%/}"
TOKEN="${OWNER_TOKEN:-}"
ID="${ID:-}"
[ -z "$TOKEN" ] && { echo "Set OWNER_TOKEN (same value as the server)"; exit 2; }

# find_worker <id>: prints the worker's name if GET /api/workers lists it. Exits 1 on an API error.
find_worker() {
  curl -s -H "x-owner-token: $TOKEN" "$BASE/api/workers" | node -e '
    const res = JSON.parse(require("fs").readFileSync(0, "utf8"));
    if (!res.ok) { console.error("API error:", JSON.stringify(res.error)); process.exit(1); }
    const w = res.data.find((x) => x.id === process.argv[1]);
    if (w) console.log(w.name);
  ' "$1"
}

if [ -z "$ID" ]; then
  # Random digits so repeated runs don't hit the unique-phone check.
  PHONE="6019$(printf '%04d%04d' $((RANDOM % 10000)) $((RANDOM % 10000)))"
  OUT=$(curl -s -X POST "$BASE/api/workers" -H "x-owner-token: $TOKEN" -H "content-type: application/json" \
    -d "{\"name\":\"Persist\",\"phone\":\"$PHONE\",\"language\":\"en\"}")
  NEW_ID=$(echo "$OUT" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p' | head -1)
  [ -z "$NEW_ID" ] && { echo "FAIL create: $OUT"; exit 1; }
  NAME=$(find_worker "$NEW_ID") || exit 1
  [ "$NAME" = "Persist" ] || { echo "FAIL created $NEW_ID but GET /api/workers does not list it"; exit 1; }
  echo "PASS created and read back"
  echo "$NEW_ID"
  echo "Redeploy, then run: ID=$NEW_ID bash scripts/persist-check.sh"
  exit 0
fi

NAME=$(find_worker "$ID") || exit 1
if [ "$NAME" != "Persist" ]; then
  echo "FAIL worker $ID is gone: data did not persist (is STORE_DRIVER=redis set on the deployment?)"
  exit 1
fi
echo "PASS worker $ID still exists"
if curl -s -X DELETE -H "x-owner-token: $TOKEN" "$BASE/api/workers/$ID" | grep -q '"ok":true'; then
  echo "deleted $ID"
else
  echo "FAIL could not delete $ID"; exit 1
fi
