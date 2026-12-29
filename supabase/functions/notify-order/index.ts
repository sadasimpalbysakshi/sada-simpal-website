// Supabase Edge Function: sends an instant alert when a new order / custom request /
// message arrives. Triggered by a Database Webhook (see supabase/NOTIFICATIONS.md).
//
// Channels (each is optional — set its secrets to switch it on):
//   Telegram: TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID
//   Email (Resend): RESEND_API_KEY + NOTIFY_EMAIL_TO (comma separated) [+ NOTIFY_EMAIL_FROM]
// Required: WEBHOOK_SECRET — must match the "x-webhook-secret" header set on the webhook,
// so nobody else can trigger fake alerts.

const env = (k: string) => Deno.env.get(k) ?? "";
const SITE = "https://sadasimpalbysakshi.in";
const inr = (n: unknown) => "₹" + Number(n ?? 0).toLocaleString("en-IN");
const clip = (s: unknown, n = 400) => String(s ?? "").slice(0, n);

type Rec = Record<string, any>;

const orderText = (r: Rec) => {
  const items = Array.isArray(r.items) ? r.items : [];
  const lines = items.map((i: Rec) => {
    const opt = [i.size, i.color].filter((x) => x && x !== "One Size").join(", ");
    return `• ${i.quantity} × ${clip(i.name, 80)}${opt ? ` (${clip(opt, 60)})` : ""} — ${inr(i.price * i.quantity)}`;
  });
  const pay =
    r.payment_method === "online"
      ? "ONLINE (Razorpay) — wait for the 💳 PAID message before making it"
      : r.payment_method === "upi"
        ? "UPI / Bank transfer (to confirm on WhatsApp)"
        : "Cash on Delivery";
  return {
    subject: `New order ${r.order_number} — ${inr(r.total)}`,
    body: [
      `🛍 NEW ORDER ${r.order_number}`,
      `Total: ${inr(r.total)}  (shipping ${inr(r.shipping)})`,
      `Payment: ${pay}`,
      "",
      ...lines,
      "",
      `Name: ${clip(r.customer_name, 100)}`,
      `Phone: ${clip(r.phone, 20)}`,
      r.email ? `Email: ${clip(r.email, 120)}` : "",
      `Address: ${[r.address_line1, r.address_line2, r.city, r.state, r.pincode].filter(Boolean).map((x) => clip(x, 120)).join(", ")}`,
      r.notes ? `Notes: ${clip(r.notes)}` : "",
      "",
      `Open admin: ${SITE}/admin`,
    ].filter((l) => l !== "").join("\n"),
  };
};

const genericText = (table: string, r: Rec) => {
  const label = table === "contact_messages" ? "NEW MESSAGE" : table === "custom_requests" ? "NEW CUSTOM / BULK REQUEST" : `NEW ${table.toUpperCase()}`;
  const skip = new Set(["id", "created_at", "updated_at", "status"]);
  const rows = Object.entries(r)
    .filter(([k, v]) => !skip.has(k) && v !== null && v !== "" && typeof v !== "object")
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${clip(v)}`);
  return { subject: label, body: [`📩 ${label}`, ...rows, "", `Open admin: ${SITE}/admin`].join("\n") };
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const sendTelegram = async (text: string) => {
  const token = env("TELEGRAM_BOT_TOKEN"), chat = env("TELEGRAM_CHAT_ID");
  if (!token || !chat) return "telegram: not configured";
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
  });
  return `telegram: ${res.status}`;
};

const sendEmail = async (subject: string, text: string) => {
  const key = env("RESEND_API_KEY"), to = env("NOTIFY_EMAIL_TO");
  if (!key || !to) return "email: not configured";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      from: env("NOTIFY_EMAIL_FROM") || "Sada Simpal <onboarding@resend.dev>",
      to: to.split(",").map((s) => s.trim()).filter(Boolean),
      subject,
      html: `<pre style="font:15px/1.5 system-ui,sans-serif;white-space:pre-wrap">${esc(text)}</pre>`,
    }),
  });
  return `email: ${res.status}`;
};

Deno.serve(async (req) => {
  const secret = env("WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-webhook-secret") !== secret) {
    return new Response("forbidden", { status: 403 });
  }
  let payload: Rec;
  try { payload = await req.json(); } catch { return new Response("bad request", { status: 400 }); }
  if (payload.type !== "INSERT" || !payload.record) return new Response("ignored", { status: 200 });

  const { subject, body } = payload.table === "orders"
    ? orderText(payload.record)
    : genericText(String(payload.table), payload.record);

  const results = await Promise.allSettled([sendTelegram(body), sendEmail(subject, body)]);
  const out = results.map((r) => (r.status === "fulfilled" ? r.value : `error: ${r.reason}`));
  console.log(subject, out.join(" | "));
  return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
});
