// Supabase Edge Function: create-razorpay-order
// Called by the checkout page after place_order() has saved the order.
// The AMOUNT IS READ FROM THE DATABASE — the browser can't choose what it pays.
//
// Secrets (Edge Functions → Secrets): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const keyId = Deno.env.get("RAZORPAY_KEY_ID") ?? "";
  const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET") ?? "";
  if (!keyId || !keySecret) return json({ error: "Online payments are not configured yet." }, 500);

  let orderNumber = "";
  try {
    orderNumber = String((await req.json()).order_number ?? "").trim();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  if (!/^SS-[0-9]{6}-[A-Z0-9]{4}$/.test(orderNumber)) return json({ error: "Invalid order number." }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: order, error } = await db
    .from("orders")
    .select("id, order_number, total, payment_method, payment_status, status, razorpay_order_id, customer_name, phone, email")
    .eq("order_number", orderNumber)
    .maybeSingle();
  if (error || !order) return json({ error: "Order not found." }, 404);
  if (order.payment_method !== "online") return json({ error: "This order is not an online-payment order." }, 400);
  if (order.payment_status === "paid") return json({ error: "This order is already paid." }, 409);
  if (order.status === "cancelled") return json({ error: "This order was cancelled." }, 409);

  const amount = Math.round(Number(order.total) * 100); // paise
  if (!Number.isFinite(amount) || amount < 100) return json({ error: "Amount must be at least ₹1." }, 400);

  const auth = "Basic " + btoa(`${keyId}:${keySecret}`);

  // Re-use the Razorpay order if one was already made for this order (e.g. retry after closing the popup)
  if (order.razorpay_order_id) {
    return json({
      key_id: keyId,
      razorpay_order_id: order.razorpay_order_id,
      amount,
      currency: "INR",
      order_number: order.order_number,
      name: order.customer_name,
      contact: order.phone,
      email: order.email ?? "",
    });
  }

  let res: Response;
  try {
    res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: auth },
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt: order.order_number,
        notes: { order_number: order.order_number },
      }),
    });
  } catch (e) {
    console.error("razorpay unreachable", e);
    return json({ error: "Could not reach the payment gateway. Please try again." }, 500);
  }
  const rp = await res.json().catch(() => ({}));
  if (res.status === 401) {
    console.error("razorpay auth failed — check RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET");
    return json({ error: "Payment gateway authentication failed." }, 401);
  }
  if (!res.ok || !rp.id) {
    console.error("razorpay order error", res.status, JSON.stringify(rp));
    return json({ error: "Could not start the payment. Please try again." }, 500);
  }

  const { error: upErr } = await db.from("orders").update({ razorpay_order_id: rp.id }).eq("id", order.id);
  if (upErr) {
    console.error("could not save razorpay_order_id", upErr);
    return json({ error: "Could not start the payment. Please try again." }, 500);
  }

  return json({
    key_id: keyId, // public by design
    razorpay_order_id: rp.id,
    amount: rp.amount,
    currency: rp.currency,
    order_number: order.order_number,
    name: order.customer_name,
    contact: order.phone,
    email: order.email ?? "",
  });
});
