// Supabase Edge Function: verify-razorpay-payment
// The checkout page sends razorpay_order_id, razorpay_payment_id, razorpay_signature.
// We recompute HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET) and only mark the
// order PAID when it matches. A wrong/missing signature never marks anything as paid.
//
// Secrets: RAZORPAY_KEY_SECRET (+ optional TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID for a "paid" alert)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const hmacHex = async (secret: string, message: string) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
};
const safeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("RAZORPAY_KEY_SECRET") ?? "";
  if (!secret) return json({ error: "Online payments are not configured yet." }, 500);

  let b: Record<string, unknown> = {};
  try {
    b = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const orderId = String(b.razorpay_order_id ?? "");
  const paymentId = String(b.razorpay_payment_id ?? "");
  const signature = String(b.razorpay_signature ?? "");
  if (!orderId || !paymentId || !signature) return json({ error: "Missing payment details." }, 400);

  const expected = await hmacHex(secret, `${orderId}|${paymentId}`);
  if (!safeEqual(expected, signature.toLowerCase())) {
    console.error("signature mismatch for", orderId);
    return json({ error: "Payment could not be verified." }, 400); // NOT marked paid
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: order } = await db
    .from("orders")
    .select("id, order_number, total, payment_status, status")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (!order) return json({ error: "Order not found." }, 404);

  if (order.payment_status !== "paid") {
    const { error } = await db
      .from("orders")
      .update({
        payment_status: "paid",
        razorpay_payment_id: paymentId,
        paid_at: new Date().toISOString(),
        status: order.status === "pending" ? "confirmed" : order.status,
      })
      .eq("id", order.id);
    if (error) {
      console.error("could not mark paid", error);
      return json({ error: "Payment received but we could not update the order. We will confirm it shortly." }, 500);
    }
    // optional Telegram alert
    const token = Deno.env.get("TELEGRAM_BOT_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
    if (token && chat) {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: `💳 PAID ONLINE: ${order.order_number} — ₹${Number(order.total).toLocaleString("en-IN")} (Razorpay ${paymentId})` }),
      }).catch(() => {});
    }
  }
  return json({ ok: true, order_number: order.order_number });
});
