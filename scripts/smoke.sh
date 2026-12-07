#!/usr/bin/env bash
# Calls every P0 endpoint on a running server.
#   OWNER_TOKEN=secret bash scripts/smoke.sh                                  # http://localhost:3000
#   BASE_URL=https://your-app.vercel.app OWNER_TOKEN=secret bash scripts/smoke.sh
# OWNER_TOKEN must match the server's. Works in mock mode (no AI keys).
# It writes test data to whichever server you point it at: a deactivated worker named "Smoke",
# one lesson tagged "[smoke]" and today's closing check (allGood: true).
# Remove the worker and lesson afterwards with scripts/cleanup-smoke.sh.
set -u
BASE="${BASE_URL:-http://localhost:3000}"
BASE="${BASE%/}"
TOKEN="${OWNER_TOKEN:-}"
[ -z "$TOKEN" ] && { echo "Set OWNER_TOKEN (same value as the server)"; exit 2; }

FAIL=0
# check <name> <method> <path> [json-body] [auth: owner|none]; sets $OUT
check() {
  local name="$1" method="$2" path="$3" body="${4:-}" auth="${5:-owner}"
  local args=(-s -X "$method" "$BASE$path")
  [ "$auth" = owner ] && args+=(-H "x-owner-token: $TOKEN")
  [ -n "$body" ] && args+=(-H "content-type: application/json" -d "$body")
  OUT=$(curl "${args[@]}")
  if echo "$OUT" | grep -q '"ok":true'; then echo "PASS $name"
  else echo "FAIL $name -> $OUT"; FAIL=1; fi
}
# field <json-key>: first value of "key":"value" in $OUT
field() { echo "$OUT" | sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p" | head -1; }

check "GET /api/stall" GET /api/stall
check "GET /api/workers" GET /api/workers
check "POST /api/workers" POST /api/workers "{\"name\":\"Smoke\",\"phone\":\"6019${RANDOM}${RANDOM}\",\"language\":\"en\"}"
WID=$(field id)
check "PATCH /api/workers/:id" PATCH "/api/workers/$WID" '{"optedIn":true}'

check "GET /api/lessons" GET "/api/lessons?status=published"
check "GET /api/lessons/:id?lang=ms" GET "/api/lessons/l_cup_clip?lang=ms"
# "[smoke]" in the source text and title lets scripts/cleanup-smoke.sh find this lesson,
# even if the run stops before the PATCH.
check "POST /api/lessons/generate" POST /api/lessons/generate '{"text":"[smoke] Put the clip on the plate. Check the price clip."}'
LID=$(field id)
check "PATCH /api/lessons/:id" PATCH "/api/lessons/$LID" '{"title":"[smoke] Smoke lesson"}'
check "POST /api/lessons/:id/publish" POST "/api/lessons/$LID/publish"

check "POST /api/briefings/generate" POST /api/briefings/generate '{}'
check "GET /api/briefings" GET /api/briefings
# Find the smoke worker's briefing token to exercise the worker endpoints.
BT=$(echo "$OUT" | sed 's/},{/}\n{/g' | grep "\"workerId\":\"$WID\"" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
if [ -n "$BT" ]; then
  check "GET /api/b/:token" GET "/api/b/$BT" "" none
  check "POST /api/b/:token/start" POST "/api/b/$BT/start" "" none
  check "POST /api/b/:token/hygiene" POST "/api/b/$BT/hygiene" '{"items":{"mask":true}}' none
  check "POST /api/b/:token/understood" POST "/api/b/$BT/understood" '{"understood":true}' none
else
  echo "FAIL no briefing token for smoke worker"; FAIL=1
fi

check "POST /api/mistakes" POST /api/mistakes "{\"workerId\":\"$WID\",\"mistakeTypeId\":\"wrong_customer\",\"note\":\"smoke\"}"
MID=$(field id)
check "GET /api/mistakes" GET "/api/mistakes?workerId=$WID"
check "POST /api/closing-check" POST /api/closing-check '{"allGood":true}'
check "GET /api/dashboard" GET /api/dashboard
check "DELETE /api/mistakes/:id" DELETE "/api/mistakes/$MID"

CODE=$(curl -s -o /tmp/smoke.mp3 -w "%{http_code} %{content_type}" "$BASE/api/audio?lesson=l_cup_clip&step=1&lang=ms")
case "$CODE" in "200 audio/mpeg") echo "PASS GET /api/audio";; *) echo "FAIL GET /api/audio -> $CODE"; FAIL=1;; esac

# Auth must be enforced.
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/workers")
[ "$CODE" = 401 ] && echo "PASS owner auth rejects no token" || { echo "FAIL auth -> $CODE"; FAIL=1; }

# Leave nothing active behind: there is no DELETE /api/workers, so deactivate the smoke worker.
curl -s -X PATCH "$BASE/api/workers/$WID" -H "x-owner-token: $TOKEN" -H "content-type: application/json" -d '{"active":false}' >/dev/null

[ "$FAIL" = 0 ] && echo "ALL PASSED" || echo "SOME FAILED"
exit "$FAIL"
