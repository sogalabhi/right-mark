// Unit tests for the Razorpay Edge Function logic. Run: node --experimental-strip-types --test qa/payments/payments.test.ts
// All data here is a TEST FIXTURE. No network, no real keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createOrder, razorpayWebhook, verifyPayment, type Deps, type OrderRow, type Plan } from '../../supabase/functions/_shared/handlers.ts';
import { extractCapturedPayment, parseCapturedPayment, timingSafeEqual, verifyCheckoutSignature, verifyWebhookSignature } from '../../supabase/functions/_shared/razorpay.ts';

const KEY_SECRET = 'test_key_secret', WEBHOOK_SECRET = 'test_webhook_secret';
const hmac = (secret: string, msg: string) => createHmac('sha256', secret).update(msg).digest('hex');
const DAILY: Plan = { code: 'daily', name: 'Day pass', amount_paise: 1900, active: true };
const MONTHLY: Plan = { code: 'monthly', name: 'Monthly', amount_paise: 9900, active: true };

function makeDeps(over: Partial<Deps> = {}) {
  const calls = { grants: [] as unknown[], inserts: [] as unknown[], rzOrders: [] as unknown[], logs: [] as string[] };
  const orders = new Map<string, OrderRow>();
  const deps: Deps = {
    keyId: 'rzp_test_FIXTURE', keySecret: KEY_SECRET, webhookSecret: WEBHOOK_SECRET,
    getUser: async (jwt) => (jwt === 'jwt-alice' ? { id: 'alice' } : jwt === 'jwt-bob' ? { id: 'bob' } : null),
    getPlan: async (c) => (c === 'daily' ? DAILY : c === 'monthly' ? MONTHLY : c === 'old' ? { ...DAILY, code: 'old', active: false } : null),
    countRecentPending: async () => 0,
    insertOrder: async (r) => { calls.inserts.push(r); },
    getOrder: async (id) => orders.get(id) ?? null,
    grant: async (a) => { calls.grants.push(a); return 'granted'; },
    createRazorpayOrder: async (b) => { calls.rzOrders.push(b); return { id: 'order_TEST1', amount: b.amount as number, currency: 'INR' }; },
    getRazorpayPayment: async () => null,
    log: (m) => { calls.logs.push(m); },
    ...over,
  };
  return { deps, calls, orders };
}
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://x.test/fn', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const authed = (body: unknown, jwt = 'jwt-alice') => post(body, { authorization: `Bearer ${jwt}` });
const captured = (over: Record<string, unknown> = {}) => ({ id: 'pay_TEST1', order_id: 'order_TEST1', amount: 1900, currency: 'INR', status: 'captured', created_at: 1798740000, ...over });
const webhookReq = (event: unknown, secret = WEBHOOK_SECRET) => {
  const raw = JSON.stringify(event);
  return post(raw, { 'x-razorpay-signature': hmac(secret, raw) });
};
const capturedEvent = (p = captured()) => ({ event: 'payment.captured', payload: { payment: { entity: p } } });

// ---------------------------------------------------------------- signatures
test('hmac helpers agree with node:crypto and reject tampering', async () => {
  const raw = '{"a":1}';
  assert.equal(await verifyWebhookSignature(raw, hmac(WEBHOOK_SECRET, raw), WEBHOOK_SECRET), true);
  assert.equal(await verifyWebhookSignature(raw, hmac(WEBHOOK_SECRET, raw).toUpperCase(), WEBHOOK_SECRET), true, 'case-insensitive hex');
  assert.equal(await verifyWebhookSignature(raw + ' ', hmac(WEBHOOK_SECRET, raw), WEBHOOK_SECRET), false, 'body changed');
  assert.equal(await verifyWebhookSignature(raw, hmac('other', raw), WEBHOOK_SECRET), false, 'wrong secret');
  assert.equal(await verifyWebhookSignature(raw, null, WEBHOOK_SECRET), false, 'missing header');
  assert.equal(await verifyWebhookSignature(raw, hmac(WEBHOOK_SECRET, raw), ''), false, 'unset secret never validates');
});
test('checkout signature is HMAC(order|payment) with the key secret', async () => {
  const good = hmac(KEY_SECRET, 'order_A|pay_B');
  assert.equal(await verifyCheckoutSignature('order_A', 'pay_B', good, KEY_SECRET), true);
  assert.equal(await verifyCheckoutSignature('order_A', 'pay_C', good, KEY_SECRET), false);
  assert.equal(await verifyCheckoutSignature('order_X', 'pay_B', good, KEY_SECRET), false);
  assert.equal(await verifyCheckoutSignature('order_A', 'pay_B', good, ''), false);
});
test('timingSafeEqual', () => {
  assert.equal(timingSafeEqual('abc', 'abc'), true);
  assert.equal(timingSafeEqual('abc', 'abd'), false);
  assert.equal(timingSafeEqual('abc', 'abcd'), false);
  assert.equal(timingSafeEqual('', ''), true);
});

// ---------------------------------------------------------------- parsing
test('only captured, well-formed payments parse', () => {
  assert.ok(parseCapturedPayment(captured()));
  assert.equal(parseCapturedPayment(captured({ status: 'authorized' })), null);
  assert.equal(parseCapturedPayment(captured({ status: 'failed' })), null);
  assert.equal(parseCapturedPayment(captured({ amount: 0 })), null);
  assert.equal(parseCapturedPayment(captured({ amount: -5 })), null);
  assert.equal(parseCapturedPayment(captured({ amount: 19.5 })), null);
  assert.equal(parseCapturedPayment(captured({ amount: '1900' })), null);
  assert.equal(parseCapturedPayment(captured({ order_id: null })), null);
  assert.equal(parseCapturedPayment(captured({ id: 'x; drop table' })), null);
  assert.equal(parseCapturedPayment(null), null);
  assert.equal(parseCapturedPayment('x'), null);
});
test('paidAt comes from Razorpay created_at, in UTC ISO', () => {
  assert.equal(parseCapturedPayment(captured({ created_at: 1798740000 }))!.paidAt, new Date(1798740000 * 1000).toISOString());
});
test('events: payment.captured and order.paid are used, others ignored', () => {
  assert.ok(extractCapturedPayment(capturedEvent()));
  assert.ok(extractCapturedPayment({ event: 'order.paid', payload: { payment: { entity: captured() } } }));
  assert.equal(extractCapturedPayment({ event: 'payment.failed', payload: { payment: { entity: captured() } } }), null);
  assert.equal(extractCapturedPayment({ event: 'refund.processed', payload: {} }), null);
  assert.equal(extractCapturedPayment({}), null);
});

// ---------------------------------------------------------------- create-order
test('create-order: price comes from the database, never from the browser', async () => {
  const { deps, calls } = makeDeps();
  const res = await createOrder(authed({ plan_code: 'daily', amount: 1, amount_paise: 1 }), deps);
  assert.equal(res.status, 200);
  assert.equal((calls.rzOrders[0] as { amount: number }).amount, 1900);
  const out = await res.json();
  assert.deepEqual([out.order_id, out.amount, out.currency, out.key_id], ['order_TEST1', 1900, 'INR', 'rzp_test_FIXTURE']);
  assert.equal(JSON.stringify(out).includes(KEY_SECRET), false, 'key secret never returned');
  assert.deepEqual(calls.inserts[0], { student_id: 'alice', razorpay_order_id: 'order_TEST1', amount: 1900, currency: 'INR', plan_code: 'daily' });
});
test('create-order: monthly is 9900 paise', async () => {
  const { deps, calls } = makeDeps();
  await createOrder(authed({ plan_code: 'monthly' }), deps);
  assert.equal((calls.rzOrders[0] as { amount: number }).amount, 9900);
});
test('create-order: a price change in the plans table applies to the next order', async () => {
  const { deps, calls } = makeDeps({ getPlan: async () => ({ ...DAILY, amount_paise: 2500 }) });
  await createOrder(authed({ plan_code: 'daily' }), deps);
  assert.equal((calls.rzOrders[0] as { amount: number }).amount, 2500);
});
test('create-order: login, plan and method are enforced', async () => {
  const { deps, calls } = makeDeps();
  assert.equal((await createOrder(post({ plan_code: 'daily' }), deps)).status, 401, 'no token');
  assert.equal((await createOrder(authed({ plan_code: 'daily' }, 'bad'), deps)).status, 401, 'bad token');
  assert.equal((await createOrder(authed({ plan_code: 'nope' }), deps)).status, 404, 'unknown plan');
  assert.equal((await createOrder(authed({ plan_code: 'old' }), deps)).status, 404, 'inactive plan');
  assert.equal((await createOrder(authed({ plan_code: "daily'; --" }), deps)).status, 400, 'bad plan code');
  assert.equal((await createOrder(authed('not json'), deps)).status, 400);
  assert.equal((await createOrder(new Request('https://x.test', { method: 'GET' }), deps)).status, 405);
  assert.equal((await createOrder(new Request('https://x.test', { method: 'OPTIONS' }), deps)).status, 204);
  assert.equal(calls.rzOrders.length, 0, 'no Razorpay call for any rejected request');
});
test('create-order: throttles pending orders and fails closed without keys', async () => {
  assert.equal((await createOrder(authed({ plan_code: 'daily' }), makeDeps({ countRecentPending: async () => 5 }).deps)).status, 429);
  assert.equal((await createOrder(authed({ plan_code: 'daily' }), makeDeps({ keySecret: '' }).deps)).status, 503);
});
test('create-order: a Razorpay order with the wrong amount is refused and not saved', async () => {
  const { deps, calls } = makeDeps({ createRazorpayOrder: async () => ({ id: 'order_X1', amount: 100, currency: 'INR' }) });
  assert.equal((await createOrder(authed({ plan_code: 'daily' }), deps)).status, 502);
  assert.equal(calls.inserts.length, 0);
  const none = makeDeps({ createRazorpayOrder: async () => null });
  assert.equal((await createOrder(authed({ plan_code: 'daily' }), none.deps)).status, 502);
});

// ---------------------------------------------------------------- verify-payment
const vpBody = (o = 'order_TEST1', p = 'pay_TEST1', s = hmac(KEY_SECRET, `${o}|${p}`)) => ({ razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s });
function vpDeps(payment: unknown = captured()) {
  const m = makeDeps();
  m.orders.set('order_TEST1', { student_id: 'alice', amount: 1900, currency: 'INR', status: 'pending' });
  m.deps.getRazorpayPayment = async () => payment;
  return m;
}
test('verify-payment: grants using the amount Razorpay reports', async () => {
  const { deps, calls } = vpDeps();
  const res = await verifyPayment(authed(vpBody()), deps);
  assert.equal(res.status, 200);
  assert.deepEqual(calls.grants[0], { orderId: 'order_TEST1', paymentId: 'pay_TEST1', amountPaise: 1900, currency: 'INR', paidAt: new Date(1798740000 * 1000).toISOString() });
});
test('verify-payment: a client-supplied amount is ignored', async () => {
  const { deps, calls } = vpDeps(captured({ amount: 100 }));
  await verifyPayment(authed({ ...vpBody(), amount: 1900 }), deps);
  assert.equal((calls.grants[0] as { amountPaise: number }).amountPaise, 100, 'the database then rejects it as amount_mismatch');
});
test('verify-payment: bad signature, other users order, malformed ids', async () => {
  const { deps, calls } = vpDeps();
  assert.equal((await verifyPayment(authed(vpBody('order_TEST1', 'pay_TEST1', 'a'.repeat(64))), deps)).status, 400);
  assert.equal((await verifyPayment(authed(vpBody(), 'jwt-bob'), deps)).status, 404, "bob cannot claim alice's order");
  assert.equal((await verifyPayment(authed(vpBody('order_NONE', 'pay_TEST1')), deps)).status, 404);
  assert.equal((await verifyPayment(authed({ ...vpBody(), razorpay_signature: 'short' }), deps)).status, 400);
  assert.equal((await verifyPayment(authed({ ...vpBody(), razorpay_payment_id: 'pay_x y' }), deps)).status, 400);
  assert.equal((await verifyPayment(post(vpBody()), deps)).status, 401);
  assert.equal(calls.grants.length, 0);
});
test('verify-payment: payment for a different order, authorized-only, failed', async () => {
  assert.equal((await verifyPayment(authed(vpBody()), vpDeps(captured({ order_id: 'order_OTHER' })).deps)).status, 400);
  const auth = vpDeps(captured({ status: 'authorized' }));
  const res = await verifyPayment(authed(vpBody()), auth.deps);
  assert.equal(res.status, 202); assert.equal(auth.calls.grants.length, 0);
  const failed = vpDeps(captured({ status: 'failed' }));
  assert.equal((await verifyPayment(authed(vpBody()), failed.deps)).status, 402); assert.equal(failed.calls.grants.length, 0);
  assert.equal((await verifyPayment(authed(vpBody()), vpDeps(null).deps)).status, 400);
});
test('verify-payment: database says not granted -> 409, already granted -> 200', async () => {
  const mm = vpDeps(); mm.deps.grant = async () => 'amount_mismatch';
  assert.equal((await verifyPayment(authed(vpBody()), mm.deps)).status, 409);
  const again = vpDeps(); again.deps.grant = async () => 'already_granted';
  assert.equal((await verifyPayment(authed(vpBody()), again.deps)).status, 200);
});

// ---------------------------------------------------------------- webhook
test('webhook: valid captured payment grants once per delivery and is safe to repeat', async () => {
  const { deps, calls } = makeDeps();
  let n = 0; deps.grant = async (a) => { calls.grants.push(a); return n++ === 0 ? 'granted' : 'already_granted'; };
  const r1 = await razorpayWebhook(webhookReq(capturedEvent()), deps);
  const r2 = await razorpayWebhook(webhookReq(capturedEvent()), deps);
  assert.deepEqual([r1.status, (await r1.json()).status, r2.status, (await r2.json()).status], [200, 'granted', 200, 'already_granted']);
  assert.deepEqual(calls.grants[0], { orderId: 'order_TEST1', paymentId: 'pay_TEST1', amountPaise: 1900, currency: 'INR', paidAt: new Date(1798740000 * 1000).toISOString() });
});
test('webhook: forged or unsigned requests are rejected and grant nothing', async () => {
  const { deps, calls } = makeDeps();
  assert.equal((await razorpayWebhook(webhookReq(capturedEvent(), 'attacker-secret'), deps)).status, 400);
  assert.equal((await razorpayWebhook(post(capturedEvent()), deps)).status, 400, 'no signature header');
  assert.equal((await razorpayWebhook(post(capturedEvent(), { 'x-razorpay-signature': 'f'.repeat(64) }), deps)).status, 400);
  const raw = JSON.stringify(capturedEvent());
  const tampered = post(raw.replace('1900', '1'), { 'x-razorpay-signature': hmac(WEBHOOK_SECRET, raw) });
  assert.equal((await razorpayWebhook(tampered, deps)).status, 400, 'body edited after signing');
  assert.equal((await razorpayWebhook(webhookReq(capturedEvent(), ''), makeDeps({ webhookSecret: '' }).deps)).status, 400, 'unset secret fails closed');
  assert.equal((await razorpayWebhook(new Request('https://x.test', { method: 'GET' }), deps)).status, 405);
  assert.equal(calls.grants.length, 0);
});
test('webhook: non-payment events are acknowledged and ignored', async () => {
  const { deps, calls } = makeDeps();
  for (const ev of [{ event: 'payment.failed', payload: { payment: { entity: captured({ status: 'failed' }) } } }, { event: 'refund.processed', payload: {} }, capturedEvent(captured({ status: 'authorized' }))]) {
    const res = await razorpayWebhook(webhookReq(ev), deps);
    assert.equal(res.status, 200); assert.equal((await res.json()).ignored, true);
  }
  assert.equal(calls.grants.length, 0);
});
test('webhook: database errors return 500 so Razorpay retries; mismatches return 200 and log', async () => {
  const boom = makeDeps(); boom.deps.grant = async () => { throw new Error('db down'); };
  assert.equal((await razorpayWebhook(webhookReq(capturedEvent()), boom.deps)).status, 500);
  const mm = makeDeps(); mm.deps.grant = async () => 'amount_mismatch';
  const res = await razorpayWebhook(webhookReq(capturedEvent()), mm.deps);
  assert.equal(res.status, 200); assert.equal((await res.json()).status, 'amount_mismatch');
  assert.ok(mm.calls.logs.some((l) => l.includes('needs attention')));
});
test('webhook: invalid JSON with a valid signature is rejected', async () => {
  const raw = 'not json';
  assert.equal((await razorpayWebhook(post(raw, { 'x-razorpay-signature': hmac(WEBHOOK_SECRET, raw) }), makeDeps().deps)).status, 400);
});

// ---------------------------------------------------------------- deploy hygiene
test('function folders hold exact copies of the shared source', () => {
  for (const f of ['create-order', 'verify-payment', 'razorpay-webhook'])
    for (const file of ['razorpay.ts', 'handlers.ts'])
      assert.equal(readFileSync(`supabase/functions/${f}/${file}`, 'utf8'), readFileSync(`supabase/functions/_shared/${file}`, 'utf8'), `${f}/${file} is stale: run supabase/sync-shared.sh`);
});
test('no secret-looking value is committed in function sources', () => {
  for (const f of ['create-order', 'verify-payment', 'razorpay-webhook', '_shared'])
    for (const file of ['index.ts', 'razorpay.ts', 'handlers.ts']) {
      let src = ''; try { src = readFileSync(`supabase/functions/${f}/${file}`, 'utf8'); } catch { continue; }
      assert.equal(/rzp_(live|test)_[A-Za-z0-9]{8,}|sb_secret_|eyJ[A-Za-z0-9_-]{20,}\./.test(src), false, `${f}/${file}`);
    }
});
