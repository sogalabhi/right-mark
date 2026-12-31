import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { basicAuth } from "./razorpay.ts";
import { razorpayWebhook, type Deps } from "./handlers.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const keyId = env("RAZORPAY_KEY_ID"), keySecret = env("RAZORPAY_KEY_SECRET");

async function rz(path: string, init?: RequestInit) {
  const res = await fetch("https://api.razorpay.com/v1" + path, {
    ...init, headers: { authorization: basicAuth(keyId, keySecret), "content-type": "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  return res.ok ? await res.json() : null;
}
const must = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };

const deps: Deps = {
  keyId, keySecret, webhookSecret: env("RAZORPAY_WEBHOOK_SECRET"),
  getUser: async (jwt) => { const { data } = await db.auth.getUser(jwt); return data.user ? { id: data.user.id } : null; },
  getPlan: async (code) => must(await db.from("plans").select("code,name,amount_paise,active").eq("code", code).maybeSingle()),
  countRecentPending: async (id) => {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const r = await db.from("online_test_access").select("id", { count: "exact", head: true }).eq("student_id", id).eq("status", "pending").gte("created_at", since);
    if (r.error) throw new Error(r.error.message); return r.count ?? 0;
  },
  insertOrder: async (row) => { must(await db.from("online_test_access").insert({ ...row, status: "pending" })); },
  getOrder: async (orderId) => must(await db.from("online_test_access").select("student_id,amount,currency,status").eq("razorpay_order_id", orderId).maybeSingle()),
  grant: async (a) => must(await db.rpc("grant_online_access", { p_order_id: a.orderId, p_payment_id: a.paymentId, p_amount_paise: a.amountPaise, p_currency: a.currency, p_paid_at: a.paidAt })) as string,
  createRazorpayOrder: (b) => rz("/orders", { method: "POST", body: JSON.stringify(b) }),
  getRazorpayPayment: (id) => rz("/payments/" + encodeURIComponent(id)),
  log: (m, data) => console.log(JSON.stringify({ m, ...data })),
};

Deno.serve((req) => razorpayWebhook(req, deps).catch((e) => { console.error(String(e)); return new Response(JSON.stringify({ error: "server_error" }), { status: 500, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } }); }));
