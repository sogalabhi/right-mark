# Payments (Razorpay) — backend

Passes: **Daily ₹19** (valid until the next 12:00 AM IST) and **Monthly ₹99** (30 days from purchase). Prices live in `public.plans` (amounts in paise); edit them there. Only **online tests** are paid; practice, materials and the quiz competition stay free.

| Piece | Where |
|---|---|
| Tables, expiry maths, grant function | `database/payments.sql` (applied to production as migration `online_test_passes_razorpay`) |
| `create-order` (student, JWT) | creates a Razorpay order at the database price |
| `verify-payment` (student, JWT) | checks the Checkout signature, asks Razorpay what was paid, grants the pass |
| `razorpay-webhook` (no JWT, HMAC) | safety net: grants on `payment.captured` / `order.paid` |
| Shared source | `supabase/functions/_shared/`, copied by `supabase/sync-shared.sh` |

## Secrets (Supabase → Edge Functions → Secrets). Never commit these.
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Without them every function fails closed.

## Razorpay dashboard
1. Webhook URL: `https://satcktnocakcvekxdkdu.supabase.co/functions/v1/razorpay-webhook`, events `payment.captured` and `order.paid`, with the same secret as `RAZORPAY_WEBHOOK_SECRET`.
2. Turn **auto-capture ON** (Settings → Payment Capture). Authorized-only payments are refunded automatically after 5 days.
3. Test with test-mode keys first, then one ₹1 live payment.

## Order statuses
`pending` → `paid` | `review` (amount/currency did not match; no access, look at it by hand) | `refunded` (set by the future admin refund; never grants access).

## Tests
`qa/payments/run-all.sh` runs the TypeScript unit tests and the SQL tests on a throwaway local Postgres. `qa/payments/payments.test.sql` can also be run against the real database: it always rolls back.
