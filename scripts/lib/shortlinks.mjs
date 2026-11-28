// Short, readable links on our own domain: wellpriced.pages.dev/go/off-white-polo-k3f9 → affiliate link.
// Codes are deterministic (product + channel), so the site build (which writes the _redirects file) and the
// DM/Telegram bots compute the same link without sharing any state.
import crypto from "node:crypto";
import { affiliateUrl, affiliateConfig } from "./affiliate.mjs";

const slug = (s) => {
  const words = String(s || "item").toLowerCase().replace(/\b(men|mens|fit|regular|solid)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/);
  let out = "";
  for (const w of words) if ((out + "-" + w).length <= 24) out = out ? `${out}-${w}` : w;
  return out || "item";
};

export function shortPath(item, subid) {
  const h = crypto.createHash("sha1").update(`${item.url}|${subid}`).digest("hex");
  return `/go/${slug(item.name)}-${parseInt(h.slice(0, 8), 16).toString(36).slice(0, 4)}`;
}

export const shortUrl = (item, subid, cfg = affiliateConfig()) => `${cfg.siteUrl}${shortPath(item, subid)}`;

// lines for Cloudflare Pages' _redirects (limit ~2000; newest looks first)
export function redirectLines(looks, channels = ["dm"], cfg = affiliateConfig(), max = 1800) {
  const out = [];
  for (const l of looks) {
    for (const it of l.items || []) {
      if (!it.url) continue;
      for (const ch of channels) {
        const subid = `${ch}-${l.id}`;
        out.push(`${shortPath(it, subid)} ${affiliateUrl(it.url, cfg, subid)} 302`);
      }
    }
    if (out.length >= max) break;
  }
  return [...new Set(out)].slice(0, max);
}

// use the short link only once the site actually serves it (a fresh look may not be deployed yet)
const live = new Map();
export async function bestLink(item, subid, cfg = affiliateConfig()) {
  const s = shortUrl(item, subid, cfg);
  if (!live.has(s)) {
    let ok = false;
    try {
      const r = await fetch(s, { redirect: "manual" });
      ok = [301, 302, 307, 308].includes(r.status) && !/\/go\//.test(r.headers.get("location") || "");
    } catch {}
    live.set(s, ok);
  }
  return live.get(s) ? s : affiliateUrl(item.url, cfg, subid);
}
