#!/usr/bin/env bash
# Copies the shared source of truth into each function folder (the Supabase deploy only sees one folder).
set -euo pipefail; cd "$(dirname "$0")/functions"
for f in create-order verify-payment razorpay-webhook; do cp _shared/razorpay.ts _shared/handlers.ts "$f/"; done
echo "synced"
