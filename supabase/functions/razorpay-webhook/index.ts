// Supabase Edge Function: razorpay-webhook
// Safety net: if a customer pays but closes the tab before the browser can call
// verify-razorpay-payment, Razorpay tells us directly and we still mark the order paid.
//
// Deploy with "Verify JWT" turned OFF (Razorpay can't send a Supabase token).
// Razorpay Dashboard → Settings → Webhooks → URL:
//   https://<project-ref>.supabase.co/functions/v1/razorpay-webhook
// Events: payment.captured, order.paid, payment.failed. Secret = RAZORPAY_WEBHOOK_SECRET.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "";
  if (!secret) return new Response("not configured", { status: 500 });

  const raw = await req.text(); // must verify against the exact raw body
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!sig || !safeEqual(await hmacHex(secret, raw), sig.toLowerCase())) {
    return new Response("invalid signature", { status: 400 });
  }

  let evt: any;
  try {
    evt = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const payment = evt?.payload?.payment?.entity;
  const orderId: string = payment?.order_id ?? evt?.payload?.order?.entity?.id ?? "";
  if (!orderId) return new Response("ignored", { status: 200 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: order } = await db
    .from("orders")
    .select("id, order_number, total, payment_status, status")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (!order) return new Response("unknown order", { status: 200 });

  if (evt.event === "payment.captured" || evt.event === "order.paid") {
    // amount must match what we asked for
    const paid = Number(payment?.amount ?? evt?.payload?.order?.entity?.amount_paid ?? 0);
    if (paid !== Math.round(Number(order.total) * 100)) {
      console.error("amount mismatch", order.order_number, paid);
      return new Response("amount mismatch", { status: 200 });
    }
    if (order.payment_status !== "paid") {
      await db.from("orders").update({
        payment_status: "paid",
        razorpay_payment_id: payment?.id ?? null,
        paid_at: new Date().toISOString(),
        status: order.status === "pending" ? "confirmed" : order.status,
      }).eq("id", order.id);
    }
  } else if (evt.event === "payment.failed" && order.payment_status === "unpaid") {
    await db.from("orders").update({ payment_status: "failed" }).eq("id", order.id);
  }
  return new Response("ok", { status: 200 });
});
