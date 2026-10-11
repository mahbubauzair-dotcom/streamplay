#!/usr/bin/env bash
# One-shot StreamPlay deploy: sync env vars -> link project -> production deploy.
# Credentials/token are NEVER stored here — pass them as env vars:
#   VERCEL_TOKEN=<token> bash scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${VERCEL_TOKEN:-}" ]]; then
  echo "ERROR: VERCEL_TOKEN env var required (generate a Vercel token, use once, revoke)."
  exit 1
fi

PROJECT_ID="prj_bjCpn7VSAjPxshr29asMV4jvqqa1"

echo "==> 1/3 Syncing env vars from .env.local (Zeo lines + Supabase)"
python3 scripts/vercel_env.py .env.local "$PROJECT_ID"

echo "==> 2/3 Linking project (fetch team id, write .vercel/project.json)"
ACCOUNT_ID=$(curl -s -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v9/projects/$PROJECT_ID" | python3 -c "import json,sys; print(json.load(sys.stdin)['accountId'])")
mkdir -p .vercel
cat > .vercel/project.json <<EOF
{"projectId":"$PROJECT_ID","orgId":"$ACCOUNT_ID"}
EOF
echo "    linked to team $ACCOUNT_ID"

echo "==> 3/3 Deploying to production (uploads data/zeo/zeo.db ~58MB, honors .vercelignore)"
bunx vercel deploy --prod --yes --token "$VERCEL_TOKEN"
