# Turning on Pro payments (Stripe)

Pro checkout stays off ("opens very soon") until these steps are done. Start in Stripe's **test mode** to try it
with a test card, then repeat steps 2–4 with live keys.

1. Create a free account at https://dashboard.stripe.com and finish the business details Stripe asks for (needed
   before you can take real payments).
2. **API key:** Developers → API keys → copy the **Secret key** (`sk_test_…` or `sk_live_…`).
3. **Webhook:** Developers → Webhooks → Add endpoint
   - Endpoint URL: `https://wwqyqvkuaxchfcunajwt.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
     `customer.subscription.deleted`
   - Save, then copy the **Signing secret** (`whsec_…`).
4. In Supabase (project `the-sports-mattress`) → Edge Functions → Secrets, add:
   - `STRIPE_SECRET_KEY` = the secret key
   - `STRIPE_WEBHOOK_SECRET` = the signing secret
5. **Cancel page:** Stripe → Settings → Billing → Customer portal → turn on "Cancel subscriptions" and save
   (this is the page the site's "Manage or cancel" button opens).

You don't need to create products or prices: the site creates "Sports Mattress Pro" with $10/month and $90/year the
first time someone checks out. Never paste these keys into chat, code or GitHub; they only belong in Supabase.

To test: log in, open /pro/, choose a plan, and pay with Stripe's test card 4242 4242 4242 4242 (any future date,
any CVC). You should come back to /pro/ as a Pro member within a few seconds.
