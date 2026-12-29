# Sada Simpal — online shop

Handmade crochet from Chirgaon, Jhansi. Live at https://sadasimpalbysakshi.in

**Stack:** React 18 + Vite + TypeScript + Tailwind · Supabase (database, login, image storage) · Cloudflare Pages (hosting).
Online payments (Razorpay) are planned, not built yet — today checkout supports Cash on Delivery and UPI/Bank transfer.

## Everyday tasks (no code)
| I want to… | Do this |
|---|---|
| Add / edit products, photos, prices, stock | `https://sadasimpalbysakshi.in/admin` |
| See and update orders, read customer messages | `/admin` → Orders / Inbox |
| Approve a customer review | Supabase → Table Editor → `reviews` → set `approved` = true |

## Where things live
- `src/lib/site.ts` — business details: phone, email, Instagram, shipping fee/free-above, dispatch & delivery days, Instagram videos/photos file names.
- `src/data/products.ts` — fallback products/categories shown only if the database is unreachable.
- `src/components/layout/Header.tsx` — top menu (categories come from the database; "Bulk & Corporate" is added here).
- `src/pages/` — one file per page. `src/pages/admin/` — the shop manager.
- `public/` — files served as-is (favicons, `insta/` videos & photos, collection images, `robots.txt`, `sitemap.xml`).
- `supabase/functions/` — Edge Functions (`notify-order` = new-order alerts, see `supabase/NOTIFICATIONS.md`).
- `supabase/` — SQL to run in Supabase → SQL Editor. `schema_v2.sql` is the main schema; other files are one-off updates.
- `scripts/make-sitemap.mjs` — runs automatically before every build and rewrites `public/sitemap.xml` from the live products.

## Publish a change
```
git add . && git commit -m "what changed" && git push
```
Cloudflare Pages rebuilds in 1–2 minutes. Then hard-refresh (Cmd+Shift+R).

## Run on your computer
```
npm install
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
```
Never put the Supabase **secret / service_role** key anywhere in this project. The URL and publishable key in `src/lib/supabase.ts` are meant to be public.

## Changelog
- **Dec 2026** — Reviews on the home page are now a single sliding row, newest first, with arrows, swipe and a gentle auto-roll (pauses on hover/touch).
- **Dec 2026** — New-order alerts: Supabase Edge Function `supabase/functions/notify-order` sends Telegram (and optional email) when an order, custom/bulk request or message arrives. Setup steps in `supabase/NOTIFICATIONS.md`.
- **Dec 2026** — Admin: on a product, tap ☆ Cover on any photo to make it the cover picture of its category (applies on Save; change any time).
- **Dec 2026** — Category "Gifting" shown as **Gift Hampers** (run `supabase/update_gift_hampers.sql` once; address `/collections/gifting` unchanged) with a "Customise a hamper" button. **Bulk & Corporate** added to the top menu. Dispatch time now **4–5 business days**, delivery **5–8 business days**. Product page says "Made to order · dispatched in 4–5 business days". Footer/contact email set to `sadasimpalbysakshi54@gmail.com`. Sitemap now generated automatically from the database at build time.
- **Nov 2026** — Logo favicon and share image; "Loved by our customers" reviews section and "Follow us on Instagram" section (self-hosted videos/photos from `public/insta/`).
- **Nov 2026** — Live on sadasimpalbysakshi.in (Cloudflare Pages); products, variants, stock, orders and admin panel in Supabase.
