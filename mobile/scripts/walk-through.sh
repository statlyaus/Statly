#!/usr/bin/env bash
# Walks through the installed app with Maestro and prints a small copy of each picture as a data URL.
# When it fails, also prints what the phone shows, what the app logged and what the test server was
# asked, so the build log alone says why.
# Usage: walk-through.sh <device id> <name for the pictures>
set -uo pipefail
cd "$(dirname "$0")/.."
device=$1
name=$2

maestro --device "$device" test --test-output-dir="walk-through/$name" .maestro
result=$?

echo "::group::Pictures"
node scripts/print-pictures.cjs "walk-through/$name"
echo "::endgroup::"
[[ $result == 0 ]] && exit 0

echo "== Maestro log"
log=$(find "$HOME/.maestro" "walk-through/$name" -name 'maestro*.log' -exec ls -t {} + 2>/dev/null | head -1)
[[ -n $log ]] && grep -vE '^\s+at (java|jdk|kotlin|io\.grpc|okhttp)' "$log" | tail -60 | cut -c1-400
echo "== On screen"
maestro --device "$device" hierarchy 2>/dev/null |
  grep -oE '"(text|accessibilityText|hintText)" *: *"[^"]+"' | sort -u | head -80
echo "== App log"
if [[ $device == emulator-* ]]; then
  adb -s "$device" logcat -d -b main,system,crash ReactNativeJS:V ReactNative:W AndroidRuntime:E \
    DEBUG:F libc:F ActivityManager:I ActivityTaskManager:I '*:S' |
    grep -E 'ReactNative|AndroidRuntime|DEBUG|libc|statly' | tail -80 | cut -c1-400
else
  xcrun simctl spawn "$device" log show --last 5m --style compact \
    --predicate 'process == "StatlyFantasy" AND messageType >= 16' | tail -60
fi
echo "== Server log"
tail -40 "${STATLY_TEST_LOGS:-${RUNNER_TEMP:-/tmp}}/site.log"
exit 1
