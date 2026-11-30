# Pro payments (Stripe)

The only thing to add by hand is your Stripe secret key. Everything else is created automatically.

1. Stripe dashboard → Developers → API keys → copy the **Secret key** (`sk_test_…` in test mode, `sk_live_…` live).
2. Supabase (project `the-sports-mattress`) → Edge Functions → Secrets → set `STRIPE_SECRET_KEY` to it.
   Never paste it into chat, code or GitHub.

The first time the `billing` function runs with a key (any visit to /pro/ is enough), it creates in Stripe:

- the **webhook** `https://wwqyqvkuaxchfcunajwt.supabase.co/functions/v1/stripe-webhook` with the events
  `checkout.session.completed` and `customer.subscription.created / updated / deleted`. Its signing secret is saved in
  `public.stripe_settings`, which only the server can read, and the `stripe-webhook` function checks every request
  against it;
- the **customer portal** (manage card, see invoices, cancel at the end of the period), used by "Manage or cancel";
- at the first checkout, the **"Sports Mattress Pro"** product with $10/month and $90/year prices.

Test and live mode are set up separately, so switching `STRIPE_SECRET_KEY` from a test key to a live key creates the
live webhook and portal on the next visit.

**Test a purchase (test mode):** log in, open /pro/, pick a plan, pay with card 4242 4242 4242 4242 (any future date,
any CVC, any ZIP). You should land back on /pro/ as a Pro member within a few seconds.

**Go live:** finish activating your Stripe account (business details, bank account), then replace `STRIPE_SECRET_KEY`
with the live secret key.

Check status anytime: `https://wwqyqvkuaxchfcunajwt.supabase.co/functions/v1/billing` shows
`{"configured":true,"ready":true,"mode":"test"|"live"}` when everything is in place.
