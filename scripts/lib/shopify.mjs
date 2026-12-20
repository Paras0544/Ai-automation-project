// Imports products straight from stores' own live feeds (Shopify /products.json).
// Prices and stock come from the store itself, refreshed every run, so reels never show stale prices.
// Products land in data/catalog.json with source:"shopify" and a finds `type` (jacket, hoodie, …).
// Photos are NOT downloaded here (that would be hundreds of files); planFinds downloads only the ones it uses.
import { affiliateConfig, isEarning } from "./affiliate.mjs";
import fs from "node:fs";
import path from "node:path";
import { paths } from "./env.mjs";
import { UA, download, sleep } from "./scrape.mjs";
import { readCache, writeCache, recordPrice } from "./catalog.mjs";

const MACRO = {
  jacket: "outerwear", hoodie: "outerwear", sweatshirt: "outerwear", sweater: "outerwear", shacket: "outerwear",
  flannel: "top", "overshirt-linen": "top", oxford: "top", polo: "top", "oversized-tee": "top", "co-ord": "top",
  cargo: "bottom", jeans: "bottom", trouser: "bottom", sneaker: "footwear", loafer: "footwear",
};
export const sourcesFile = () => path.join(paths.root, "data", "sources.json");
export const readSources = () => (fs.existsSync(sourcesFile()) ? JSON.parse(fs.readFileSync(sourcesFile(), "utf8")) : { shopify: [] });

// "Black Regular Fit Pleated Formal Trousers with Tab Waist" -> "Black pleated formal trousers"
export function shortName(s) {
  // a print or embroidery named only in the "with …" tail must survive as one word, or the label drops a feature:
  // "Grey Relaxed Fit Crew Neck Sweatshirt with Vintage Batmobile Print" read "Grey crew neck sweatshirt" (20 Dec 2026)
  const tailClause = (String(s || "").match(/\bwith\b(.*)$/i) || [])[1] || "";
  const feature = /print|graphic/i.test(tailClause) && !/trim|tipping|piping|detailing/i.test(tailClause) ? "graphic" : /embroider/i.test(tailClause) ? "embroidered" : "";
  let t = String(s || "")
    .replace(/\b(men'?s|for men|mens|regular|slim|relaxed|relax|oversized|boxy|straight|tapered|comfort)\s+fit\b/gi, "")
    .replace(/\b(men'?s|mens|men|for men|casual|premium|pure|solid)\b/gi, "")
    .replace(/\bwith\b.*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const words = t.split(" ");
  if (words.length > 5) {
    // keep the leading colour words + the garment at the end: "Green & Grey … Checked Flannel Shirt"
    const colourish = /^(&|and|light|dark|off|navy|black|white|cream|beige|blue|green|olive|brown|tan|grey|gray|charcoal|maroon|red|pink|purple|lilac|yellow|mustard|orange|rust|teal|khaki|camel|ecru|sage|sky|wine|stone|sand|indigo)$/i;
    const lead = [];
    for (const w of words) { if (colourish.test(w) && lead.length < 3) lead.push(w); else break; }
    // never start the garment part on a dangling "Fit" ("Dark Brown Solid Relax Fit Utility Cargo" gave "Dark brown fit utility cargo", 17 Dec 2026)
    const tail = words.slice(-3).filter((w) => !lead.includes(w));
    while (tail.length > 1 && /^(fit|solid)$/i.test(tail[0])) tail.shift();
    t = [...lead, ...tail].join(" ");
  }
  if (feature && !/print|graphic|embroider/i.test(t)) {
    const w = t.split(" ");
    let i = 0;
    while (i < w.length - 1 && /^(&|and|light|dark|off|navy|black|white|cream|beige|blue|green|olive|brown|tan|grey|gray|charcoal|maroon|red|pink|purple|lilac|lavender|yellow|mustard|orange|rust|teal|khaki|camel|ecru|sage|sky|ice|wine|stone|sand|indigo|dusty|off-white)$/i.test(w[i])) i++;
    w.splice(i, 0, feature);
    t = w.join(" ");
  }
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

// one product's live state (used again right before posting)
export function summarize(p, minSizes = 3) {
  const vars = p.variants || [];
  const avail = vars.filter((v) => v.available);
  const prices = (avail.length ? avail : vars).map((v) => Number(v.price)).filter(Boolean);
  const cmp = (avail.length ? avail : vars).map((v) => Number(v.compare_at_price || v.compareAt || 0)).filter(Boolean);
  return {
    mrp: cmp.length ? Math.round(Math.max(...cmp)) : null,
    price: prices.length ? Math.round(Math.min(...prices)) : null,
    sizesInStock: avail.length,
    inStock: avail.length >= Math.min(minSizes, vars.length || 1),
    image: p.images?.[0]?.src || p.image?.src || null,
    name: p.vendor && p.vendor.split(" ").length >= 3 ? p.vendor : p.title, // Bear House keeps the readable name in "vendor"
  };
}

export async function liveProduct(url) {
  // https://store.com/products/<handle>  ->  https://store.com/products/<handle>.js (Shopify, public)
  const u = new URL(url);
  const data = await getJson(`${u.origin}${u.pathname.replace(/\/$/, "")}.js`);
  // .js format uses cents and `available`
  const vars = (data.variants || []).map((v) => ({ price: v.price / 100, compare_at_price: v.compare_at_price ? v.compare_at_price / 100 : 0, available: v.available }));
  return summarize({ ...data, variants: vars, images: (data.images || []).map((s) => ({ src: s.startsWith("//") ? "https:" + s : s })) });
}

export async function importShopify({ log = console.log } = {}) {
  const { shopify = [] } = readSources();
  const cache = readCache();
  const seen = new Set();
  let added = 0, updated = 0;
  const failed = new Set(); // "domain|type" feeds that couldn't be read this run: keep their products as they were
  const aff = affiliateConfig();
  for (const src of shopify) {
    // only stores whose links pay AND whose campaign allows social media (everything imported can end up in a reel)
    if (src.enabled === false) continue;
    if (!isEarning(`https://${src.domain}/`, aff)) { log(`  ${src.store}: skipped (no paying affiliate link yet)`); continue; }
    if (aff.social?.[src.domain.replace(/^www\./, "")] === false) { log(`  ${src.store}: skipped (campaign doesn't allow social media)`); continue; }
    for (const [type, handle] of Object.entries(src.collections || {})) {
      let list = [];
      try {
        // up to 4 pages (1,000 products): budget items are often further down the store's own sort order
        for (let page = 1; page <= (src.pages || 4); page++) {
          const got = (await getJson(`https://${src.domain}/collections/${handle}/products.json?limit=250&page=${page}`)).products || [];
          list.push(...got);
          if (got.length < 250) break;
          await sleep(500);
        }
      } catch (e) {
        if (!list.length) { log(`  ${src.store}/${handle}: couldn't read (${e.message})`); failed.add(`${src.domain}|${type}`); continue; }
      }
      let kept = 0;
      const maxPrice = src.maxPriceByType?.[type] || src.maxPrice || 99999; // pricier categories (loafers, knits) can get their own cap
      for (const p of list) {
        if (kept >= (src.perCollection || 30)) break;
        const s = summarize(p, src.minSizes || 3);
        const id = `${src.domain.split(".")[0]}-${p.handle}`.slice(0, 60);
        if (!s.price || !s.image || !s.inStock || s.price > maxPrice) {
          // already in our catalog but now pricier than the cap (a sale ended) or sold out: record that, so
          // nothing keeps showing the old price (before 29 Nov the old price stayed in the catalog as "in stock")
          if (cache[id] && !seen.has(id)) Object.assign(cache[id], { price: s.price || cache[id].price, mrp: s.mrp && s.mrp > s.price ? s.mrp : null, sizesInStock: s.sizesInStock, inStock: false, offReason: !s.inStock ? "sold out" : `₹${s.price} is over the ₹${maxPrice} cap`, checkedAt: new Date().toISOString() });
          continue;
        }
        if (seen.has(id)) continue; // same product in two collections: first type wins
        seen.add(id);
        const c = cache[id] || { id, timesUsed: 0, source: "shopify" };
        if (!cache[id]) added++; else updated++;
        Object.assign(c, {
          source: "shopify",
          url: `https://${src.domain}/products/${p.handle}`,
          store: src.store,
          title: s.name,
          name: shortName(s.name),
          type,
          category: MACRO[type] || "top",
          tags: [type],
          price: s.price,
          mrp: s.mrp && s.mrp > s.price ? s.mrp : null,
          sizesInStock: s.sizesInStock,
          inStock: true,
          imageUrl: s.image.startsWith("//") ? "https:" + s.image : s.image,
          checkedAt: new Date().toISOString(),
          offReason: undefined,
        });
        cache[id] = c;
        recordPrice(id, c);
        kept++;
      }
      log(`  ${src.store} · ${type}: ${kept} in stock under ₹${maxPrice}`);
      await sleep(800);
    }
  }
  // products that dropped out of every feed (sold out / delisted / now too pricey) stop being used
  // (a feed that failed to load this run says nothing about stock, so its products are left alone)
  for (const c of Object.values(cache)) {
    if (c.source !== "shopify" || seen.has(c.id)) continue;
    const domain = (c.url || "").match(/https:\/\/([^/]+)/)?.[1];
    if (failed.has(`${domain}|${c.type}`)) continue;
    c.inStock = false;
  }
  writeCache(cache);
  return { added, updated, live: seen.size };
}

// download a product photo the first time a reel uses it
export async function ensureImage(c) {
  const rel = c.image || `catalog/${c.id}.jpg`;
  const abs = path.join(paths.public, rel);
  if (!fs.existsSync(abs)) {
    if (!c.imageUrl) throw new Error(`no photo for ${c.id}`);
    const tmp = abs + ".src";
    await download(c.imageUrl, tmp);
    const sharp = (await import("sharp")).default; // webp/png -> small jpg the renderer always handles
    await sharp(tmp).resize({ width: 900, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 84 }).toFile(abs);
    fs.rmSync(tmp, { force: true });
  }
  return rel;
}
