#!/usr/bin/env bash
# Deploy the brain function and prove the deployed source matches the file.
# Needs SUPABASE_ACCESS_TOKEN in the environment. Nothing else.
set -euo pipefail

REF=vvalcsltjdorurabznbc
ROOT=/workspace/robot-builder
CLI=/workspace/supacli/node_modules/.bin/supabase
SRC=$ROOT/supabase/functions/brain/index.ts
OUT=/tmp/brain-deployed.ts

: "${SUPABASE_ACCESS_TOKEN:?set SUPABASE_ACCESS_TOKEN first}"

echo "== deploying =="
"$CLI" functions deploy brain \
  --remote "$REF" \
  --use-api \
  --yes \
  --workdir "$ROOT"

echo "== reading the deployed source back through the Management API =="
curl -sS -f \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/$REF/functions/brain/body" \
  -o "$OUT"

echo "deployed bytes: $(wc -c < "$OUT")  source bytes: $(wc -c < "$SRC")"

echo "== diff (empty means identical) =="
if diff -u "$SRC" "$OUT"; then
  echo "IDENTICAL"
else
  echo "DIFFERS - do not trust the deploy"
  exit 2
fi
