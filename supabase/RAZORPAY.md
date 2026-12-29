# Razorpay online payments — setup guide

**How it works (all amounts are decided on the server, never by the browser):**

1. Customer picks **Pay online** → `place_order()` saves the order (unpaid) and holds the stock.
2. `create-razorpay-order` reads the total from the database and creates a Razorpay order.
3. Razorpay popup opens (UPI / cards / netbanking / wallets).
4. On success the browser sends `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature` to
   `verify-razorpay-payment`, which checks `HMAC-SHA256(order_id|payment_id, KEY_SECRET)`.
   Only a matching signature marks the order **paid** (and status → *confirmed*). A mismatch returns 400.
5. `razorpay-webhook` is a safety net: if the customer pays but closes the tab, Razorpay tells us directly.

Key Secret exists **only** in Supabase secrets. The Key ID is public by design and is returned by the function.

## One-time setup

1. **SQL** — Supabase → SQL Editor → paste `supabase/razorpay.sql` → Run (safe to re-run).
2. **Secrets** — Edge Functions → Secrets → add:
   - `RAZORPAY_KEY_ID` (starts `rzp_test_` while testing)
   - `RAZORPAY_KEY_SECRET`
   - `RAZORPAY_WEBHOOK_SECRET` (any long random text you invent; used again in step 4)
3. **Deploy 3 functions** (Edge Functions → Deploy a new function → Via Editor), pasting each `index.ts`:
   | Name (exact) | File | Verify JWT |
   |---|---|---|
   | `create-razorpay-order` | `functions/create-razorpay-order/index.ts` | ON (default) |
   | `verify-razorpay-payment` | `functions/verify-razorpay-payment/index.ts` | ON (default) |
   | `razorpay-webhook` | `functions/razorpay-webhook/index.ts` | **OFF** |
   Also re-deploy `notify-order` (small wording change).
4. **Webhook** — Razorpay Dashboard → Settings → Webhooks → Add:
   URL `https://nxvhlqnjfhasknfmxegu.supabase.co/functions/v1/razorpay-webhook`, secret = `RAZORPAY_WEBHOOK_SECRET`,
   events `payment.captured`, `order.paid`, `payment.failed`.
5. Push the website code (`git add . && git commit && git push`).

## Testing (Test Mode)
Use test keys. Cards: `4111 1111 1111 1111`, any future expiry, any CVV; on the fake bank page click **Success**.
UPI test: `success@razorpay` (success) / `failure@razorpay` (failure).
Check: order shows **✅ PAID online** in /admin → Orders; Telegram says "💳 PAID ONLINE".

## Going live
Razorpay approval → Live Mode → generate **live** Key ID + Secret → replace the two secrets in Supabase
(no code change) → create the webhook again in Live Mode (new secret → update `RAZORPAY_WEBHOOK_SECRET`) → do one real ₹1–₹10 test order, refund it.

## Good to know
- Unpaid online orders keep the stock reserved. In /admin they show **⏳ Online — NOT paid yet**; cancel them (stock returns automatically) if the customer never pays.
- Turn online payments off any time: `onlineEnabled: false` in `src/lib/site.ts`.
