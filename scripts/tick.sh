#!/usr/bin/env bash
# Our own scheduler (called every few minutes by the Comment-to-DM loop): starts "Daily reels" at 09:17 IST and the
# "Extra posts" slots (19:17 IST from 2026-12-05, 14:17 IST from 2026-12-12) if they haven't started today.
# Needs GH_TOKEN (github.token with actions: write) and REPO. NOW=<epoch> overrides the clock for testing; DRY=1 only prints.
set -euo pipefail
now=${NOW:-$(date +%s)}
ist() { TZ=Asia/Kolkata date -d "@$now" "$@"; }
today=$(ist +%F); hm=$(ist +%H%M)
midnight_utc=$(TZ=Asia/Kolkata date -d "$today 00:00" -u +%FT%TZ)
slot_utc() { TZ=Asia/Kolkata date -d "$today $1" -u +%FT%TZ; }

started_since() { # workflow file, UTC ISO time -> number of runs created since then
  gh api "repos/$REPO/actions/workflows/$1/runs?per_page=20&created=>=$2" --jq '.total_count'
}
dispatch() {
  echo "tick: starting $1 ($2)"
  [ "${DRY:-0}" = 1 ] || gh api -X POST "repos/$REPO/actions/workflows/$1/dispatches" -f ref=main
}

if [ "$hm" -ge 0917 ] && [ "$(started_since daily.yml "$midnight_utc")" = 0 ]; then
  dispatch daily.yml "no Daily reels run yet today ($today IST)"
fi

paused=$(node -e 'try{console.log(require("./data/strategy.json").rampPaused?"1":"0")}catch{console.log("0")}')
[ "$paused" = 1 ] && exit 0
for slot in "1917 2026-12-05" "1417 2026-12-12"; do
  set -- $slot
  [ "$today" \< "$2" ] && continue
  [ "$hm" -lt "$1" ] && continue
  since=$(slot_utc "${1:0:2}:${1:2:2}")
  # a later slot's run counts for an earlier one only if it started after that slot's time (it did, by construction)
  [ "$(started_since post.yml "$since")" = 0 ] && { dispatch post.yml "${1:0:2}:${1:2:2} IST slot"; break; }
done
exit 0
