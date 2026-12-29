/**
 * ONE place for every business detail used across the site.
 * Edit here and the header, footer, checkout, WhatsApp links, policies,
 * contact page etc. all update together.
 */
export const SITE = {
  name: "Sada Simpal",
  nameHindi: "सादा simpal",
  byline: "by Sakshi",
  tagline: "Handcrafted crochet, made with love in Jhansi",
  // Your website address (used for SEO, share links, sitemap).
  url: "https://sadasimpalbysakshi.in",

  // ---- Contact (NOTE: your old code had 3 different WhatsApp numbers.
  // I used the one already shown publicly in the footer. Change if wrong.) ----
  whatsapp: "917388198240", // country code + number, no "+" or spaces
  phoneDisplay: "+91 73881 98240",
  email: "sadasimpalbysakshi54@gmail.com",
  address: ["Chirgaon, Jhansi", "Uttar Pradesh 284301, India"],
  instagram: "https://www.instagram.com/sadasimpalbysakshi/",
  instagramHandle: "@sadasimpalbysakshi",
  // Files you put in public/insta/ (see GO_LIVE_GUIDE). Just the file names, newest first.
  instagramVideos: [] as string[], // e.g. "reel1.mp4"  (max 3 shown)
  instagramPhotos: [] as string[], // e.g. "photo1.jpg" (max 6 shown; empty = use shop photos)
  facebook: "https://www.facebook.com/profile.php?id=61585877428311",

  // ---- Shipping & payment rules (edit to match what you actually do) ----
  shipping: {
    freeAbove: 999, // free shipping on orders at or above this amount (₹)
    flatFee: 60, // otherwise this flat fee (₹)
    dispatchDays: "4–5 business days", // handmade: time to make & pack
    deliveryDays: "5–8 business days", // courier transit
  },
  payments: {
    codEnabled: false, // Cash on Delivery is switched off
    codNote: "Pay in cash when your parcel arrives.",
    // Razorpay: UPI, cards, netbanking, wallets. Needs supabase/razorpay.sql + the 3 Edge Functions.
    onlineEnabled: true,
    onlineNote: "UPI, cards, netbanking & wallets — secure payment by Razorpay.",
    upiEnabled: false, // manual UPI / bank transfer is switched off (Pay online already covers UPI)
    upiId: "", // e.g. "sakshi@upi" – shown after checkout when set
    upiNote: "We'll share UPI / bank details on WhatsApp to confirm your order.",
  },
} as const;

export const whatsappLink = (message?: string) =>
  `https://wa.me/${SITE.whatsapp}${
    message ? `?text=${encodeURIComponent(message)}` : ""
  }`;
