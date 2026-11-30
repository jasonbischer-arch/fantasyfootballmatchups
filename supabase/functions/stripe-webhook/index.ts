// Stripe webhook: keeps public.subscriptions in sync, which is what turns Sports Mattress Pro on and off.
// Every request is checked against the webhook's signing secret (Stripe's signature), so nobody else can grant Pro.
// The secret comes from public.stripe_settings (saved there by the billing function when it created this webhook),
// or from a STRIPE_WEBHOOK_SECRET env var if one is set by hand.
// Events: checkout.session.completed, customer.subscription.created / updated / deleted.
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function signingSecrets() {
  const out = WEBHOOK_SECRET ? [WEBHOOK_SECRET] : [];
  const r = await fetch(`${SB_URL}/rest/v1/stripe_settings?select=webhook_secret`, { headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}` } });
  if (r.ok) for (const row of await r.json()) if (row.webhook_secret) out.push(row.webhook_secret);
  return out;
}
async function verified(raw: string, header: string, secrets: string[]) {
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=", 2) as [string, string]));
  const t = parts.t, sigs = header.split(",").filter((kv) => kv.startsWith("v1=")).map((kv) => kv.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  for (const secret of secrets) {
    const expected = await hmacHex(secret, `${t}.${raw}`);
    if (sigs.some((s) => safeEqual(s, expected))) return true;
  }
  return false;
}
async function stripeGet(path: string) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { headers: { Authorization: `Bearer ${STRIPE_KEY}` } });
  if (!r.ok) throw new Error(`Stripe ${r.status}`);
  return r.json();
}

// deno-lint-ignore no-explicit-any
async function saveSubscription(sub: any, fallbackUser?: string) {
  const uid = sub.metadata?.user_id || fallbackUser;
  if (!uid) { console.log("subscription without user_id", sub.id); return; }
  const item = sub.items?.data?.[0];
  const interval = item?.price?.recurring?.interval;
  const end = sub.current_period_end ?? item?.current_period_end;
  const row = {
    user_id: uid,
    status: sub.status,
    plan: sub.metadata?.plan === "yearly" || interval === "year" ? "yearly" : "monthly",
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
    stripe_subscription_id: sub.id,
    updated_at: new Date().toISOString(),
  };
  const r = await fetch(`${SB_URL}/rest/v1/subscriptions?on_conflict=user_id`, {
    method: "POST",
    headers: { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(row),
  });
  if (!r.ok) throw new Error(`save failed ${r.status} ${await r.text()}`);
  console.log("subscription saved", uid, row.status, row.plan);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  if (!STRIPE_KEY) return new Response("not configured", { status: 503 });
  const secrets = await signingSecrets();
  if (!secrets.length) return new Response("not configured", { status: 503 });
  const raw = await req.text();
  if (!(await verified(raw, req.headers.get("stripe-signature") ?? "", secrets))) return new Response("bad signature", { status: 400 });
  const event = JSON.parse(raw);
  try {
    const obj = event.data?.object ?? {};
    if (event.type === "checkout.session.completed" && obj.mode === "subscription" && obj.subscription) {
      await saveSubscription(await stripeGet(`subscriptions/${obj.subscription}`), obj.client_reference_id || obj.metadata?.user_id);
    } else if (event.type?.startsWith("customer.subscription.")) {
      await saveSubscription(obj);
    }
  } catch (e) {
    console.log("webhook error", String((e as Error).message));
    return new Response("error", { status: 500 });   // Stripe retries
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
