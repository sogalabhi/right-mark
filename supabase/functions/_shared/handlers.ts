// Request handlers with every outside dependency injected, so they are unit-tested with fakes.
// SOURCE OF TRUTH. Run supabase/sync-shared.sh to copy into each function folder.
import { extractCapturedPayment, isPlanCode, parseCapturedPayment, verifyCheckoutSignature, verifyWebhookSignature } from './razorpay.ts';

export interface Plan { code: string; name: string; amount_paise: number; active: boolean }
export interface OrderRow { student_id: string; amount: number; currency: string; status: string }
export interface Deps {
  keyId: string; keySecret: string; webhookSecret: string;
  getUser(jwt: string): Promise<{ id: string } | null>;
  getPlan(code: string): Promise<Plan | null>;
  countRecentPending(userId: string): Promise<number>;
  insertOrder(row: { student_id: string; razorpay_order_id: string; amount: number; currency: string; plan_code: string }): Promise<void>;
  getOrder(orderId: string): Promise<OrderRow | null>;
  grant(a: { orderId: string; paymentId: string; amountPaise: number; currency: string; paidAt: string }): Promise<string>;
  createRazorpayOrder(body: Record<string, unknown>): Promise<{ id?: string; amount?: number; currency?: string } | null>;
  getRazorpayPayment(paymentId: string): Promise<unknown>;
  log(msg: string, data?: Record<string, unknown>): void;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const bearer = (req: Request) => (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
async function body(req: Request): Promise<Record<string, unknown> | null> {
  try { const v = await req.json(); return v && typeof v === 'object' ? v as Record<string, unknown> : null; } catch { return null; }
}
const GRANTED = new Set(['granted', 'already_granted']);

export async function createOrder(req: Request, d: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!d.keyId || !d.keySecret) { d.log('create-order: razorpay keys missing'); return json(503, { error: 'payments_not_configured' }); }
  const jwt = bearer(req);
  const user = jwt ? await d.getUser(jwt) : null;
  if (!user) return json(401, { error: 'login_required' });
  const b = await body(req);
  if (!b || !isPlanCode(b.plan_code)) return json(400, { error: 'invalid_plan' });
  // The price comes from the database. Any amount sent by the browser is ignored.
  const plan = await d.getPlan(b.plan_code);
  if (!plan || !plan.active) return json(404, { error: 'plan_not_found' });
  if (await d.countRecentPending(user.id) >= 5) return json(429, { error: 'too_many_pending_orders' });
  const order = await d.createRazorpayOrder({
    amount: plan.amount_paise, currency: 'INR',
    receipt: `rm_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`,
    notes: { user_id: user.id, plan_code: plan.code },
  });
  if (!order?.id || order.amount !== plan.amount_paise || order.currency !== 'INR') {
    d.log('create-order: razorpay order invalid', { got: order });
    return json(502, { error: 'razorpay_order_failed' });
  }
  await d.insertOrder({ student_id: user.id, razorpay_order_id: order.id, amount: plan.amount_paise, currency: 'INR', plan_code: plan.code });
  return json(200, { order_id: order.id, amount: plan.amount_paise, currency: 'INR', key_id: d.keyId, plan: { code: plan.code, name: plan.name } });
}

/** Called by the browser after Razorpay Checkout succeeds. The webhook remains the safety net. */
export async function verifyPayment(req: Request, d: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!d.keyId || !d.keySecret) return json(503, { error: 'payments_not_configured' });
  const jwt = bearer(req);
  const user = jwt ? await d.getUser(jwt) : null;
  if (!user) return json(401, { error: 'login_required' });
  const b = await body(req);
  const orderId = b?.razorpay_order_id, paymentId = b?.razorpay_payment_id, sig = b?.razorpay_signature;
  if (typeof orderId !== 'string' || !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      typeof sig !== 'string' || !/^[0-9a-fA-F]{64}$/.test(sig)) return json(400, { error: 'invalid_request' });
  const row = await d.getOrder(orderId);
  if (!row || row.student_id !== user.id) return json(404, { error: 'order_not_found' });
  if (!(await verifyCheckoutSignature(orderId, paymentId, sig, d.keySecret))) {
    d.log('verify-payment: bad signature', { orderId });
    return json(400, { error: 'bad_signature' });
  }
  // Never trust the browser for the amount: ask Razorpay what was actually paid.
  const raw = await d.getRazorpayPayment(paymentId) as Record<string, unknown> | null;
  if (!raw || raw.order_id !== orderId) return json(400, { error: 'payment_mismatch' });
  if (raw.status === 'authorized') return json(202, { status: 'processing' }); // webhook grants on capture
  const paid = parseCapturedPayment(raw);
  if (!paid) return json(402, { status: 'not_paid' });
  const result = await d.grant({ ...paid });
  if (!GRANTED.has(result)) { d.log('verify-payment: not granted', { orderId, result }); return json(409, { status: result }); }
  return json(200, { status: 'granted' });
}

export async function razorpayWebhook(req: Request, d: Deps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const raw = await req.text(); // the signature is over the exact bytes received
  if (!(await verifyWebhookSignature(raw, req.headers.get('x-razorpay-signature'), d.webhookSecret))) {
    d.log('webhook: bad signature');
    return json(400, { error: 'bad_signature' });
  }
  let event: unknown;
  try { event = JSON.parse(raw); } catch { return json(400, { error: 'bad_json' }); }
  const paid = extractCapturedPayment(event);
  if (!paid) return json(200, { ignored: true });
  let result: string;
  try { result = await d.grant({ ...paid }); }
  catch (e) { d.log('webhook: grant failed', { error: String(e) }); return json(500, { error: 'try_again' }); } // Razorpay retries
  if (!GRANTED.has(result)) d.log('webhook: payment needs attention', { orderId: paid.orderId, paymentId: paid.paymentId, result });
  return json(200, { status: result }); // 200 even when parked: retrying cannot fix a mismatch
}
