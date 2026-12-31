// Razorpay helpers: signatures and payload parsing. No I/O, so they are unit-tested.
// SOURCE OF TRUTH. Run supabase/sync-shared.sh to copy into each function folder.

const enc = new TextEncoder();

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two strings of any length. */
export function timingSafeEqual(a: string, b: string): boolean {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Webhook: HMAC-SHA256 of the RAW request body with the webhook secret, hex. */
export async function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string): Promise<boolean> {
  if (!secret || !signature) return false;
  return timingSafeEqual(await hmacSha256Hex(secret, rawBody), signature.trim().toLowerCase());
}

/** Checkout success callback: HMAC-SHA256 of "order_id|payment_id" with the KEY SECRET, hex. */
export async function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string): Promise<boolean> {
  if (!keySecret || !orderId || !paymentId || !signature) return false;
  return timingSafeEqual(await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`), signature.trim().toLowerCase());
}

export interface CapturedPayment { orderId: string; paymentId: string; amountPaise: number; currency: string; paidAt: string }

/** Parse a Razorpay payment entity. Returns null unless it is a captured payment with a sane amount. */
export function parseCapturedPayment(p: unknown): CapturedPayment | null {
  const e = p as Record<string, unknown> | null;
  if (!e || typeof e !== 'object') return null;
  if (e.status !== 'captured') return null;
  if (typeof e.id !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(e.id)) return null;
  if (typeof e.order_id !== 'string' || !/^order_[A-Za-z0-9]+$/.test(e.order_id)) return null;
  if (typeof e.amount !== 'number' || !Number.isInteger(e.amount) || e.amount <= 0) return null;
  if (typeof e.currency !== 'string' || e.currency.length !== 3) return null;
  const created = typeof e.created_at === 'number' && e.created_at > 0 ? e.created_at * 1000 : Date.now();
  return { orderId: e.order_id, paymentId: e.id, amountPaise: e.amount, currency: e.currency.toUpperCase(), paidAt: new Date(created).toISOString() };
}

/** payment.captured and order.paid both carry payload.payment.entity. Anything else is ignored. */
export function extractCapturedPayment(event: unknown): CapturedPayment | null {
  const ev = event as { event?: string; payload?: { payment?: { entity?: unknown } } } | null;
  if (!ev || (ev.event !== 'payment.captured' && ev.event !== 'order.paid')) return null;
  return parseCapturedPayment(ev.payload?.payment?.entity);
}

export const isPlanCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z_]{0,30}$/.test(v);
export const basicAuth = (id: string, secret: string) => 'Basic ' + btoa(`${id}:${secret}`);
