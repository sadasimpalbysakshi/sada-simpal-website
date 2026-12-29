import { supabase } from "@/lib/supabase";
import { SITE } from "@/lib/site";

// Razorpay Standard Checkout. Only the public Key ID ever reaches the browser
// (it is returned by the create-razorpay-order Edge Function); the Key Secret
// lives only in Supabase secrets.

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (r: any) => void) => void;
    };
  }
}

let scriptPromise: Promise<boolean> | null = null;
export const loadRazorpay = () => {
  if (window.Razorpay) return Promise.resolve(true);
  scriptPromise ??= new Promise<boolean>((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(s);
  });
  return scriptPromise;
};

export type PayResult = { status: "paid" } | { status: "cancelled" } | { status: "failed"; message: string };

const fnError = async (error: any, fallback: string) => {
  try {
    const body = await error?.context?.json?.();
    if (body?.error) return String(body.error);
  } catch {
    /* ignore */
  }
  return fallback;
};

/** Opens the Razorpay popup for an order that already exists in our database. */
export const payOnline = async (orderNumber: string): Promise<PayResult> => {
  const ready = await loadRazorpay();
  if (!ready || !window.Razorpay) {
    return { status: "failed", message: "Couldn't load the payment window. Check your internet and try again." };
  }

  const { data, error } = await supabase.functions.invoke("create-razorpay-order", {
    body: { order_number: orderNumber },
  });
  if (error || !data?.razorpay_order_id) {
    return { status: "failed", message: await fnError(error, "Couldn't start the payment. Please try again.") };
  }

  return new Promise<PayResult>((resolve) => {
    let settled = false;
    const done = (r: PayResult) => {
      if (!settled) {
        settled = true;
        resolve(r);
      }
    };

    const rzp = new window.Razorpay!({
      key: data.key_id,
      amount: data.amount,
      currency: data.currency,
      order_id: data.razorpay_order_id,
      name: SITE.name,
      description: `Order ${data.order_number}`,
      image: `${SITE.url}/icon-512.png`,
      prefill: { name: data.name, contact: data.contact, email: data.email },
      theme: { color: "#7a4b3a" },
      modal: { ondismiss: () => done({ status: "cancelled" }) },
      handler: async (resp: Record<string, string>) => {
        // Send all three values to the server, which checks the signature.
        const { data: v, error: vErr } = await supabase.functions.invoke("verify-razorpay-payment", {
          body: {
            razorpay_order_id: resp.razorpay_order_id,
            razorpay_payment_id: resp.razorpay_payment_id,
            razorpay_signature: resp.razorpay_signature,
          },
        });
        if (vErr || !v?.ok) {
          done({
            status: "failed",
            message: await fnError(
              vErr,
              "We couldn't confirm your payment yet. If money was deducted, don't pay again — message us on WhatsApp with your order number."
            ),
          });
          return;
        }
        done({ status: "paid" });
      },
    });
    rzp.on("payment.failed", (r: any) => {
      done({ status: "failed", message: r?.error?.description || "Payment failed. Please try again." });
    });
    rzp.open();
  });
};
