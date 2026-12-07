#!/usr/bin/env bash
# Deletes, through the API, what scripts/smoke.sh leaves behind:
#   every worker named "Smoke" (DELETE also removes their briefings, mistakes and feedback)
#   every lesson whose title or source text starts with "[smoke]"
#
#   OWNER_TOKEN=secret bash scripts/cleanup-smoke.sh
#   BASE_URL=https://your-app.vercel.app OWNER_TOKEN=secret bash scripts/cleanup-smoke.sh
#
# Not removed (no API for it): today's closing check that smoke.sh posts.
set -u
BASE="${BASE_URL:-http://localhost:3000}"
BASE="${BASE%/}"
TOKEN="${OWNER_TOKEN:-}"
[ -z "$TOKEN" ] && { echo "Set OWNER_TOKEN (same value as the server)"; exit 2; }

get() { curl -s -H "x-owner-token: $TOKEN" "$BASE$1"; }

# ids <json> <js filter on item x>: prints matching ids, one per line. Exits 1 on an API error.
ids() {
  node -e '
    const res = JSON.parse(process.argv[1]);
    if (!res.ok) { console.error("API error:", JSON.stringify(res.error)); process.exit(1); }
    const keep = new Function("x", "return " + process.argv[2]);
    for (const x of res.data) if (keep(x)) console.log(x.id);
  ' "$1" "$2"
}

FAIL=0
delete_all() { # <label> <path-prefix> <ids...>
  local label="$1" prefix="$2"; shift 2
  local n=0
  for id in "$@"; do
    if curl -s -X DELETE -H "x-owner-token: $TOKEN" "$BASE$prefix/$id" | grep -q '"ok":true'; then
      n=$((n + 1))
    else
      echo "FAIL delete $label $id"; FAIL=1
    fi
  done
  echo "deleted $n $label"
}

WORKERS=$(ids "$(get /api/workers)" 'x.name === "Smoke"') || exit 1
# shellcheck disable=SC2086
delete_all "worker(s) named Smoke" /api/workers $WORKERS

LESSONS=$(ids "$(get /api/lessons)" 'x.title.startsWith("[smoke]") || x.sourceText.startsWith("[smoke]")') || exit 1
# shellcheck disable=SC2086
delete_all "[smoke] lesson(s)" /api/lessons $LESSONS

exit "$FAIL"
