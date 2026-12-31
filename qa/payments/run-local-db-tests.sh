#!/usr/bin/env bash
# Runs database/payments.sql and its tests on a throwaway local Postgres. No network, no Supabase.
set -euo pipefail
cd "$(dirname "$0")"; ROOT="$(cd ../.. && pwd)"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
D=$(mktemp -d); chown postgres "$D"; P=54329
trap 'su postgres -c "$PGBIN/pg_ctl -D $D/data stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
su postgres -c "$PGBIN/initdb -D $D/data -A trust" >/dev/null
su postgres -c "$PGBIN/pg_ctl -D $D/data -o '-p $P -k $D' -l $D/log -w start" >/dev/null
PSQL="psql -h $D -p $P -U postgres -v ON_ERROR_STOP=1 -q -X"
$PSQL -c "create database t" postgres; PSQL="$PSQL -d t"
$PSQL -f local-db-stub.sql
$PSQL -f "$ROOT/database/payments.sql"
$PSQL -f "$ROOT/database/payments.sql" && echo "payments.sql applied twice OK"
set +e; OUT=$($PSQL -f payments.test.sql 2>&1); set -e
echo "$OUT" | tail -3
echo "$OUT" | grep -q "RESULT: PASS" || { echo "SQL TESTS FAILED"; exit 1; }
