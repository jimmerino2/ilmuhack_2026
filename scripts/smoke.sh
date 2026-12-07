#!/usr/bin/env bash
# Calls every P0 endpoint on a running server.
#   OWNER_TOKEN=secret bash scripts/smoke.sh                                  # http://localhost:3000
#   BASE_URL=https://your-app.vercel.app OWNER_TOKEN=secret bash scripts/smoke.sh
# OWNER_TOKEN must match the server's. Works in mock mode (no AI keys).
# It writes test data to whichever server you point it at: a deactivated worker named "Smoke"
# (with a briefing and a feedback draft), one lesson tagged "[smoke]" and today's closing check
# (allGood: true). With real AI keys it makes ~5 LLM calls (generate, publish, answer, starters, feedback).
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
# expect <name> <fixed string>: $OUT (from the last check) must contain it
expect() {
  if echo "$OUT" | grep -qF -- "$2"; then echo "PASS   $1"; else echo "FAIL   $1 (missing $2)"; FAIL=1; fi
}
# status <name> <expected-code> <curl args...>
status() {
  local name="$1" want="$2"; shift 2
  local got; got=$(curl -s -o /dev/null -w "%{http_code}" "$@")
  [ "$got" = "$want" ] && echo "PASS $name" || { echo "FAIL $name -> $got (want $want)"; FAIL=1; }
}

check "GET /api/health" GET /api/health "" none
expect "health lists mock flags" '"mock":{'
# No TTS key: /api/audio must refuse (422 NO_TTS_PROVIDER) instead of sending silence.
echo "$OUT" | grep -q '"tts":true' && TTS_NONE=1 || TTS_NONE=0
# Live WhatsApp keys: the smoke worker has a random phone number, so never call the endpoints that
# send real messages (invite, briefing send) unless SMOKE_ALLOW_LIVE_WA=1 is set on purpose.
if echo "$OUT" | grep -q '"whatsapp":false' && [ "${SMOKE_ALLOW_LIVE_WA:-0}" != 1 ]; then
  WA_LIVE=1; echo "NOTE   WhatsApp is LIVE on this server: skipping invite and briefing send (SMOKE_ALLOW_LIVE_WA=1 to include)"
else
  WA_LIVE=0
fi
check "GET /api/auth/check" GET /api/auth/check
status "GET /api/auth/check without token -> 401" 401 "$BASE/api/auth/check"
# The success case needs the server's OWNER_PHONE, so it is covered by ownerLogin.test.ts.
status "POST /api/auth/login with wrong details -> 401" 401 -X POST "$BASE/api/auth/login" \
  -H "content-type: application/json" -d '{"phone":"0","key":"wrong"}'
check "POST /api/auth/demo" POST /api/auth/demo "" none
status "POST /api/transcribe without token -> 401" 401 -X POST "$BASE/api/transcribe"

check "GET /api/stall" GET /api/stall
check "GET /api/workers" GET /api/workers
check "POST /api/workers" POST /api/workers "{\"name\":\"Smoke\",\"phone\":\"6019${RANDOM}${RANDOM}\",\"language\":\"en\"}"
WID=$(field id)
check "PATCH /api/workers/:id" PATCH "/api/workers/$WID" '{"optedIn":true}'
if [ "$WA_LIVE" = 0 ]; then
  check "POST /api/workers/:id/invite" POST "/api/workers/$WID/invite"
  expect "invite returns a wa.me link" '"waLink":"https://wa.me/'
fi

check "GET /api/lessons" GET "/api/lessons?status=published"
check "GET /api/lessons/:id?lang=ms" GET "/api/lessons/l_cup_clip?lang=ms"
expect "lesson detail speaks Malay" '"lang":"ms-MY"'
# "[smoke]" in the source text and title lets scripts/cleanup-smoke.sh find this lesson,
# even if the run stops before the PATCH.
check "POST /api/lessons/generate" POST /api/lessons/generate '{"text":"[smoke] Put the clip on the plate. Check the price clip."}'
LID=$(field id)
check "PATCH /api/lessons/:id" PATCH "/api/lessons/$LID" '{"title":"[smoke] Smoke lesson"}'
check "POST /api/lessons/:id/publish" POST "/api/lessons/$LID/publish"
check "POST /api/lessons/:id/translate" POST "/api/lessons/$LID/translate" '{"langs":["en","id"],"force":true}'
expect "translate reports English as skipped" '"skipped":["en"]'
check "POST /api/lessons/:id/answer" POST "/api/lessons/$LID/answer" '{"answers":[{"question":"Who puts the clip on the plate?","answer":"The owner puts the clip on the plate."}]}'
expect "answered lesson is a draft again" '"status":"draft"'
expect "answer kept in the source text" 'Owner answers:'

# Starter drafts are deleted straight away: cleanup-smoke.sh can't tell them from real ones.
check "POST /api/onboarding/starter-lessons" POST /api/onboarding/starter-lessons '{"count":2}'
expect "starter drafts are drafts" '"isStarter":true'
for sid in $(echo "$OUT" | grep -o '"id":"l_[^"]*"' | cut -d'"' -f4); do
  curl -s -X DELETE -H "x-owner-token: $TOKEN" "$BASE/api/lessons/$sid" >/dev/null
done

check "POST /api/briefings/generate" POST /api/briefings/generate '{}'
check "GET /api/briefings" GET /api/briefings
expect "briefings include link" '"link":"http'
expect "briefings include waShareLink" '"waShareLink":"https://wa.me/'
# Find the smoke worker's briefing token to exercise the worker endpoints.
BROW=$(echo "$OUT" | sed 's/},{/}\n{/g' | grep "\"workerId\":\"$WID\"")
BT=$(echo "$BROW" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
BID=$(echo "$BROW" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p' | head -1)
if [ "$WA_LIVE" = 0 ]; then
  check "POST /api/briefings/:id/send" POST "/api/briefings/$BID/send"
  expect "send returns waShareLink" '"waShareLink":"https://wa.me/'
fi
if [ -n "$BT" ]; then
  check "GET /api/b/:token" GET "/api/b/$BT" "" none
  expect "worker view has browser-speech text" '"speak":{"text":'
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

check "POST /api/feedback/draft" POST /api/feedback/draft "{\"workerId\":\"$WID\"}"
FID=$(field id)
check "GET /api/feedback?status=pending" GET "/api/feedback?status=pending"
expect "pending feedback lists the new draft" "\"id\":\"$FID\""

CODE=$(curl -s -o /tmp/smoke.audio -w "%{http_code} %{content_type}" "$BASE/api/audio?lesson=l_cup_clip&step=1&lang=ms")
if [ "$TTS_NONE" = 1 ]; then
  if [ "${CODE%% *}" = 422 ] && grep -q NO_TTS_PROVIDER /tmp/smoke.audio; then echo "PASS GET /api/audio -> 422 NO_TTS_PROVIDER (no TTS key)"
  else echo "FAIL GET /api/audio without TTS -> $CODE"; FAIL=1; fi
else
  case "$CODE" in "200 audio/mpeg") echo "PASS GET /api/audio";; *) echo "FAIL GET /api/audio -> $CODE"; FAIL=1;; esac
fi

# Auth must be enforced.
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/workers")
[ "$CODE" = 401 ] && echo "PASS owner auth rejects no token" || { echo "FAIL auth -> $CODE"; FAIL=1; }

# Leave nothing active behind; cleanup-smoke.sh deletes the worker (and its briefings, feedback).
curl -s -X PATCH "$BASE/api/workers/$WID" -H "x-owner-token: $TOKEN" -H "content-type: application/json" -d '{"active":false}' >/dev/null

[ "$FAIL" = 0 ] && echo "ALL PASSED" || echo "SOME FAILED"
exit "$FAIL"
