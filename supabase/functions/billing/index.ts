// Sports Mattress Pro billing (Stripe).
// GET                               -> { configured, ready, mode }   (also finishes Stripe setup the first time)
// POST { action: "checkout", plan }  -> { url }   Stripe Checkout for "monthly" ($10/mo) or "yearly" ($90/yr)
// POST { action: "portal" }          -> { url }   Stripe customer portal (change card, cancel)
// The caller must be signed in (their Supabase access token in Authorization). Pro itself is switched on by the
// stripe-webhook function once Stripe confirms the payment, never by this function.
//
// Only STRIPE_SECRET_KEY has to be added by hand. The first time it's present, this function creates, in Stripe:
// the webhook endpoint (and keeps its signing secret in public.stripe_settings, readable only by the server), the
// customer portal configuration, and (at first checkout) the "Sports Mattress Pro" product with both prices.
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const MODE = STRIPE_KEY.startsWith("sk_live") || STRIPE_KEY.startsWith("rk_live") ? "live" : "test";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://sportsmattress.io/";
const WEBHOOK_URL = `${SB_URL}/functions/v1/stripe-webhook`;
const WEBHOOK_EVENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];
const ORIGINS = ["https://sportsmattress.io", "https://www.sportsmattress.io", "http://localhost:8765"];
const PLANS: Record<string, { amount: number; interval: string; lookup: string; label: string }> = {
  monthly: { amount: 1000, interval: "month", lookup: "tsm_pro_monthly", label: "Monthly" },
  yearly: { amount: 9000, interval: "year", lookup: "tsm_pro_yearly", label: "Yearly" },
};
const PRODUCT_ID = "tsm_pro";

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Vary": "Origin",
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });

type Params = Record<string, string> | [string, string][];
async function stripe(path: string, params?: Params, method = params ? "POST" : "GET") {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${STRIPE_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params && method === "POST" ? new URLSearchParams(params) : undefined,
  });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data?.error?.message ?? `Stripe ${r.status}`), { status: r.status });
  return data;
}

// ---- server-only settings row (service role)
const sbHeaders = { apikey: SB_SERVICE, Authorization: `Bearer ${SB_SERVICE}`, "Content-Type": "application/json" };
async function getSettings() {
  const r = await fetch(`${SB_URL}/rest/v1/stripe_settings?select=*&mode=eq.${MODE}`, { headers: sbHeaders });
  const rows = r.ok ? await r.json() : [];
  return (rows[0] ?? {}) as { webhook_id?: string; webhook_secret?: string; portal_config_id?: string };
}
async function saveSettings(patch: Record<string, string>) {
  const r = await fetch(`${SB_URL}/rest/v1/stripe_settings?on_conflict=mode`, {
    method: "POST", headers: { ...sbHeaders, Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ mode: MODE, ...patch, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`settings save failed ${r.status}`);
}

// Create the webhook and the customer portal in Stripe if they aren't there yet. Safe to call often.
let setupDone = false;
async function ensureSetup() {
  if (setupDone) return true;
  const s = await getSettings();
  if (!s.webhook_secret) {
    // A webhook we made before but whose secret we no longer have can't be used: replace it.
    const list = await stripe("webhook_endpoints?limit=100");
    for (const w of list.data ?? []) if (w.url === WEBHOOK_URL) await stripe(`webhook_endpoints/${w.id}`, undefined, "DELETE");
    const params: [string, string][] = [["url", WEBHOOK_URL], ["description", "Sports Mattress Pro (created automatically)"]];
    WEBHOOK_EVENTS.forEach((e) => params.push(["enabled_events[]", e]));
    const w = await stripe("webhook_endpoints", params);
    await saveSettings({ webhook_id: w.id, webhook_secret: w.secret });
    console.log("created Stripe webhook", MODE, w.id);
  }
  if (!s.portal_config_id) {
    const c = await stripe("billing_portal/configurations", {
      "business_profile[headline]": "Manage your Sports Mattress Pro subscription",
      "business_profile[privacy_policy_url]": `${SITE}privacy/`,
      "business_profile[terms_of_service_url]": `${SITE}terms/`,
      "default_return_url": `${SITE}account/`,
      "features[subscription_cancel][enabled]": "true",
      "features[subscription_cancel][mode]": "at_period_end",
      "features[payment_method_update][enabled]": "true",
      "features[invoice_history][enabled]": "true",
      "features[customer_update][enabled]": "true",
      "features[customer_update][allowed_updates][0]": "email",
    });
    await saveSettings({ portal_config_id: c.id });
    console.log("created Stripe customer portal", MODE, c.id);
  }
  setupDone = true;
  return true;
}

// The product and its two prices are created in Stripe the first time they're needed.
async function priceFor(plan: string) {
  const P = PLANS[plan];
  const found = await stripe(`prices?active=true&lookup_keys[]=${P.lookup}`);
  if (found.data?.length) return found.data[0].id as string;
  try { await stripe(`products/${PRODUCT_ID}`); } catch (e) {
    if ((e as { status?: number }).status !== 404) throw e;
    await stripe("products", { id: PRODUCT_ID, name: "Sports Mattress Pro", description: "Sports betting picks, the Pro team dashboard, preseason draft kits, no ads." });
  }
  const price = await stripe("prices", {
    product: PRODUCT_ID, currency: "usd", unit_amount: String(P.amount), "recurring[interval]": P.interval,
    lookup_key: P.lookup, nickname: `Pro ${P.label}`,
  });
  return price.id as string;
}

async function currentUser(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey: SB_ANON } });
  return r.ok ? await r.json() : null;
}
async function customerId(uid: string) {
  const r = await fetch(`${SB_URL}/rest/v1/subscriptions?select=stripe_customer_id&user_id=eq.${uid}`, { headers: sbHeaders });
  const rows = r.ok ? await r.json() : [];
  return rows[0]?.stripe_customer_id as string | undefined;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  if (req.method === "GET") {
    if (!STRIPE_KEY) return json(req, { configured: false });
    try { await ensureSetup(); return json(req, { configured: true, ready: true, mode: MODE }); }
    catch (e) { console.log("setup error", String((e as Error).message)); return json(req, { configured: true, ready: false, mode: MODE, error: String((e as Error).message) }); }
  }
  if (!STRIPE_KEY) return json(req, { error: "Payments aren't set up yet." }, 503);
  const user = await currentUser(req);
  if (!user?.id) return json(req, { error: "Log in first." }, 401);
  let body: { action?: string; plan?: string };
  try { body = await req.json(); } catch { return json(req, { error: "Bad request" }, 400); }
  try {
    await ensureSetup();
    const cus = await customerId(user.id);
    if (body.action === "portal") {
      if (!cus) return json(req, { error: "No subscription found for this account." }, 404);
      const { portal_config_id } = await getSettings();
      const params: Record<string, string> = { customer: cus, return_url: `${SITE}account/` };
      if (portal_config_id) params.configuration = portal_config_id;
      const s = await stripe("billing_portal/sessions", params);
      return json(req, { url: s.url });
    }
    if (body.action !== "checkout" || !PLANS[body.plan ?? ""]) return json(req, { error: "Bad request" }, 400);
    const params: Record<string, string> = {
      mode: "subscription",
      "line_items[0][price]": await priceFor(body.plan!),
      "line_items[0][quantity]": "1",
      success_url: `${SITE}pro/?checkout=success`,
      cancel_url: `${SITE}pro/?checkout=cancel`,
      client_reference_id: user.id,
      "metadata[user_id]": user.id,
      "subscription_data[metadata][user_id]": user.id,
      "subscription_data[metadata][plan]": body.plan!,
      allow_promotion_codes: "true",
    };
    if (cus) params.customer = cus; else if (user.email) params.customer_email = user.email;
    const s = await stripe("checkout/sessions", params);
    return json(req, { url: s.url });
  } catch (e) {
    console.log("billing error", String((e as Error).message));
    return json(req, { error: "Couldn't reach the payment system. Try again in a minute." }, 502);
  }
});
