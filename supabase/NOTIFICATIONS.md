# New-order alerts (Telegram + optional email)

When a customer places an order, sends a custom/bulk request or a contact message, you get an
instant alert on your phone. Nothing here touches the website itself — it all lives in Supabase.

## A. Telegram (free, instant phone notification) — recommended
1. In Telegram, search **@BotFather** → send `/newbot` → give it a name (e.g. "Sada Simpal Orders")
   and a username ending in `bot`. BotFather replies with a **token** (looks like `123456:ABC…`).
   Keep it private — it is a password.
2. Create a Telegram **group** (e.g. "Sada Simpal Orders"), add Sakshi and yourself, then add your new bot
   to the group.
3. Send any message in the group. Then open
   `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates` in a browser (replace `<YOUR_TOKEN>`).
   Find `"chat":{"id":-100…` — that number (with the minus) is the **chat id**.

## B. Email (optional) via Resend
1. Sign up free at resend.com → API Keys → create a key (**RESEND_API_KEY**).
2. Without a verified domain, Resend only delivers to your own sign-up email — fine for yourself.
   To email other addresses (e.g. Sakshi), verify `sadasimpalbysakshi.in` in Resend (it gives DNS
   records to add in Cloudflare) and set `NOTIFY_EMAIL_FROM` to e.g. `Sada Simpal <orders@sadasimpalbysakshi.in>`.

## C. Put the function in Supabase (no command line needed)
1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**. Name it exactly
   `notify-order`. Paste the full contents of `supabase/functions/notify-order/index.ts`. Deploy.
   Leave "Verify JWT" on.
2. Edge Functions → **Secrets** → add:
   - `WEBHOOK_SECRET` = any long random text you make up (e.g. 30 random letters/numbers)
   - `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (from A)
   - optional: `RESEND_API_KEY`, `NOTIFY_EMAIL_TO` (comma-separated), `NOTIFY_EMAIL_FROM`
3. **Integrations → Database Webhooks → Create a new hook**, once for each table you want alerts for:
   `orders` (most important), `custom_requests`, `contact_messages`.
   - Events: **Insert** only
   - Type: **Supabase Edge Functions** → function `notify-order`
   - HTTP Headers: add `x-webhook-secret` = the same value as `WEBHOOK_SECRET`
4. Test: place a Cash on Delivery order on the website. The alert should arrive within seconds.
   If not: Edge Functions → notify-order → **Logs**.

Never paste the Telegram token, Resend key or WEBHOOK_SECRET into chat or into the website code.
