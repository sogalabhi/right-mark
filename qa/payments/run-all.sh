#!/usr/bin/env bash
set -euo pipefail; cd "$(dirname "$0")/../.."
supabase/sync-shared.sh
node --experimental-strip-types --test qa/payments/payments.test.ts 2>&1 | grep -E "^# (tests|pass|fail)"
qa/payments/run-local-db-tests.sh 2>&1 | grep -E "RESULT|FAILED|applied twice"
