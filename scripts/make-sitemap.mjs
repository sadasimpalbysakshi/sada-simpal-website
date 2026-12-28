// Builds public/sitemap.xml from the live catalogue (products + categories) so new
// products you add in /admin appear for Google after the next deploy.
// If the database can't be reached, the existing sitemap.xml is left untouched.
import { readFileSync, writeFileSync } from "node:fs";

const SITE = "https://sadasimpalbysakshi.in";
const URL_ = process.env.VITE_SUPABASE_URL ?? "https://nxvhlqnjfhasknfmxegu.supabase.co";
const KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "sb_publishable_KYd0VNMPqQc_YpclSKNRig_JvGHXKbW";

const STATIC = [
  ["/", "1.0"], ["/shop", "0.9"], ["/about", "0.6"], ["/contact", "0.6"],
  ["/customize-order", "0.7"], ["/bulk-orders", "0.7"], ["/faqs", "0.4"],
  ["/shipping-returns", "0.4"], ["/care-instructions", "0.4"],
  ["/privacy-policy", "0.3"], ["/terms-of-service", "0.3"],
];

const get = async (path) => {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`${path} -> ${r.status}`);
  return r.json();
};

try {
  const [cats, prods] = await Promise.all([
    get("categories?select=slug&is_active=eq.true&order=sort_order"),
    get("products?select=slug,updated_at,product_variants(is_active)&is_active=eq.true&order=sort_order"),
  ]);
  const live = prods.filter((p) => p.product_variants?.some((v) => v.is_active !== false));
  if (cats.length === 0 || live.length === 0) throw new Error("empty catalogue, keeping old sitemap");
  const today = new Date().toISOString().slice(0, 10);
  const row = (loc, pri, mod = today) =>
    `  <url><loc>${SITE}${loc}</loc><lastmod>${mod}</lastmod><priority>${pri}</priority></url>`;
  const rows = [
    ...STATIC.slice(0, 2).map(([l, p]) => row(l, p)),
    ...cats.map((c) => row(`/collections/${c.slug}`, "0.8")),
    ...live.map((p) => row(`/product/${p.slug}`, "0.7", (p.updated_at ?? today).slice(0, 10))),
    ...STATIC.slice(2).map(([l, p]) => row(l, p)),
  ];
  writeFileSync(
    "public/sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join("\n")}\n</urlset>\n`
  );
  console.log(`sitemap: ${cats.length} categories, ${live.length} products`);
} catch (e) {
  console.warn("sitemap not updated:", e.message);
  readFileSync("public/sitemap.xml"); // fail loudly only if there's no fallback file at all
}
