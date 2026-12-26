#!/usr/bin/env bash
# Walks through the installed app with Maestro. When that fails, prints what the phone shows, what the
# app logged and what the test server was asked, so the build log alone says why.
# Usage: walk-through.sh <device id> <name for the pictures>
set -uo pipefail
cd "$(dirname "$0")/.."
device=$1
name=$2

maestro --device "$device" test --test-output-dir="walk-through/$name" .maestro && exit 0

echo "== On screen"
maestro --device "$device" hierarchy 2>/dev/null |
  grep -oE '"(text|accessibilityText|hintText)" *: *"[^"]+"' | sort -u | head -80
echo "== App log"
if [[ $device == emulator-* ]]; then
  adb -s "$device" logcat -d -s ReactNativeJS:V ReactNative:W AndroidRuntime:E | tail -60
else
  xcrun simctl spawn "$device" log show --last 5m --style compact \
    --predicate 'process == "StatlyFantasy" AND messageType >= 16' | tail -60
fi
echo "== Server log"
tail -40 "${STATLY_TEST_LOGS:-${RUNNER_TEMP:-/tmp}}/site.log"
exit 1
