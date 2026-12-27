#!/usr/bin/env bash
# Checks the public pages on statly.com.au, then visits every page in the sitemap once, so no visitor
# waits for a page's first build. Run after anything that empties Firebase Hosting's CDN.
# No pipefail: grep -q may stop reading a pipe early, which is not a failure here.
set -e

SITE="https://statly.com.au"
if ! curl -sI -m 15 "$SITE/" | tr -d '\r' | grep -qi '^server: Google Frontend$'; then
  echo "statly.com.au is not yet cut over to Firebase Hosting (Google Frontend); skipping public page warm-up."
  exit 0
fi

for path in / /afl/trades /afl/trades/method /afl/trades/general-managers /draft/trades; do
  code=$(curl --silent --retry 2 --max-time 60 --output /tmp/page.html --write-out '%{http_code}' "$SITE$path" || true)
  if [ "$code" = 200 ] && grep -q '<main' /tmp/page.html; then
    echo "ok   $code $path"
  else
    echo "::warning::$path answered $code on $SITE."
  fi
done

curl --fail --silent --show-error --max-time 60 "$SITE/sitemap.xml" \
  | grep -oE '<loc>[^<]+</loc>' | sed -E 's#</?loc>##g' > /tmp/urls.txt || true
total=$(wc -l < /tmp/urls.txt | tr -d ' ')
[ "$total" -gt 0 ] || { echo "::warning::The sitemap listed no pages to warm."; exit 0; }
xargs -P 4 -I {} curl --silent --max-time 60 --output /dev/null \
  --write-out '%{http_code} %{url}\n' {} < /tmp/urls.txt > /tmp/results.txt || true
bad=$(grep -cv '^200 ' /tmp/results.txt || true)
echo "Warmed $((total - bad)) of $total public pages into Firebase Hosting CDN."
