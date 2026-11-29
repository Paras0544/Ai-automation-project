// npm run site  ->  builds the shop website into site/ (one page per reel, every item with a buy link)
// Cloudflare Pages runs this automatically on every push: build command "node scripts/site.mjs", output "site".
import { redirectLines } from "./lib/shortlinks.mjs";
import { isWearable } from "./lib/style.mjs";
import fs from "node:fs";
import path from "node:path";
import { paths } from "./lib/env.mjs";
import { affiliateUrl, affiliateConfig } from "./lib/affiliate.mjs";

const outDir = path.join(paths.root, "site");
const cfg = affiliateConfig();
const cache = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(paths.root, "data", "catalog.json"), "utf8"));
  } catch {
    return {};
  }
})();

// looks that failed in the run log are left out; every other "ready" look with links is shown
const failed = new Set();
const rendered = new Set();
const runsFile = path.join(paths.root, "data", "learning", "runs.jsonl");
if (fs.existsSync(runsFile)) {
  for (const line of fs.readFileSync(runsFile, "utf8").split("\n")) {
    try {
      const r = JSON.parse(line);
      if (r.rendered) rendered.add(r.id), failed.delete(r.id);
      else if (r.id && r.ok === false) failed.add(r.id);
    } catch {}
  }
}

// today's catalog (refreshed from the store feeds every run) vs the prices a look shows
const catalogNow = (() => { try { return JSON.parse(fs.readFileSync(path.join(paths.root, "data", "catalog.json"), "utf8")); } catch { return {}; } })();
const catalogById = new Map((Array.isArray(catalogNow) ? catalogNow : Object.values(catalogNow)).map((c) => [c.id, c]));
function staleLook(l) {
  return l.items.some((i) => {
    const c = i.catalogId && catalogById.get(i.catalogId);
    if (!c || c.source !== "shopify" || !c.checkedAt) return false;
    if (l.pricesCheckedAt && c.checkedAt < l.pricesCheckedAt) return false;
    return c.inStock === false || (c.price && c.price !== i.price);
  });
}

const looks = fs
  .readdirSync(paths.looks)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(paths.looks, f), "utf8")))
  .filter((l) => l.items?.length && l.items.every((i) => i.url) && !failed.has(l.id) && (rendered.has(l.id) || l.status === "ready"))
  .filter((l) => l.kind && l.kind !== "outfit") // old Amazon-era outfit looks (slim jeans etc.) are retired from the site
  .filter((l) => !staleLook(l)) // a sale ended or an item sold out since the reel: never show an old price on the site/feed
  .map((l) => ({ ...l, mtime: fs.statSync(path.join(paths.looks, `${l.id}.json`)).mtimeMs }))
  .sort((a, b) => b.mtime - a.mtime);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const total = (l) => l.items.reduce((s, i) => s + (i.price || 0), 0);
const isProduct = (l) => l.kind && l.kind !== "outfit";
// "More like this on Amazon": a tagged Amazon search link, no Amazon prices shown (Amazon only allows prices from its own API)
const AMAZON_Q = { "oversized-tee": "oversized t-shirt", "overshirt-linen": "linen shirt", "co-ord": "co-ord set", flannel: "flannel shirt", oxford: "oxford shirt" };
function amazonMore(l) {
  const tag = cfg.amazonTag;
  if (!tag || !l.type || l.type === "any") return "";
  const q = `men ${AMAZON_Q[l.type] || l.type}`;
  const u = new URL("https://www.amazon.in/s");
  u.searchParams.set("k", q);
  if (l.budget && l.kind !== "pricedrop") u.searchParams.set("rh", `p_36:-${l.budget * 100}`);
  u.searchParams.set("tag", tag);
  return `<p style="margin-top:14px"><a class="buy" rel="sponsored nofollow" target="_blank" href="${esc(u.toString())}">More ${esc(q.replace(/^men /, "").replace(/([^s])$/, "$1s"))} on Amazon${l.budget && l.kind !== "pricedrop" ? ` under ${inr(l.budget)}` : ""} →</a></p>`;
}
// "each under ₹1,499" for product reels, "₹4,200 total" for old outfit looks
const priceTag = (l) => (isProduct(l) ? (l.kind === "pricedrop" ? "price drops" : `each under ${inr(l.budget)}`) : inr(total(l)));
const imgOf = (i) => (i.catalogId && cache[i.catalogId]?.imageUrl) || (/^https?:/.test(i.image || "") ? i.image : "");

const css = `
*{box-sizing:border-box;margin:0}body{background:#F4EFE6;color:#2B2B2B;font:16px/1.5 Georgia,'Times New Roman',serif;-webkit-font-smoothing:antialiased}
a{color:inherit}main{max-width:560px;margin:0 auto;padding:28px 18px 56px}
header{text-align:center;margin-bottom:28px}header .brand{font-size:28px;letter-spacing:.04em}header p{font:14px/1.4 system-ui,sans-serif;color:#6b6259;margin-top:6px}
.card{display:block;background:#fffdf9;border:1px solid #e4dccf;border-radius:14px;padding:16px 18px;margin-bottom:12px;text-decoration:none}
.card h2{font-size:19px;font-weight:normal}.meta{font:13px system-ui,sans-serif;color:#6b6259;margin-top:4px}
.accent{color:#B5603A}.back{font:14px system-ui,sans-serif;text-decoration:none;color:#6b6259}
h1{font-size:26px;font-weight:normal;margin:14px 0 4px}.sub{font:15px system-ui,sans-serif;color:#6b6259;margin-bottom:20px}
.item{display:flex;gap:14px;align-items:center;background:#fffdf9;border:1px solid #e4dccf;border-radius:14px;padding:12px;margin-bottom:10px}
.item img{color:transparent;font-size:0}
.item img,.item .ph{width:84px;height:104px;object-fit:cover;border-radius:10px;background:#ebe3d6;flex:none}
.item .info{flex:1;min-width:0}.item .name{font-size:17px}.item .why{font:13px/1.35 system-ui,sans-serif;color:#6b6259;margin-top:2px}
.item .row{display:flex;justify-content:space-between;align-items:center;margin-top:8px;font:14px system-ui,sans-serif}
.buy{background:#2B2B2B;color:#F4EFE6;text-decoration:none;padding:8px 14px;border-radius:999px;font:600 13px system-ui,sans-serif}
.total{display:flex;justify-content:space-between;font-size:20px;border-top:1px solid #d9cfbf;padding-top:14px;margin-top:6px}
.note{font:12px/1.5 system-ui,sans-serif;color:#8a8076;margin-top:24px;text-align:center}
.top{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;background:#141414;color:#fff;padding:10px 16px;margin:-28px -18px 18px;font:600 14px system-ui,sans-serif}
.top .tg{background:#2AABEE;color:#fff;text-decoration:none;padding:7px 12px;border-radius:999px;font:700 13px system-ui,sans-serif}
.hero{position:relative;border-radius:18px;overflow:hidden;background:#141414;margin-bottom:18px}.hero video,.hero img{display:block;width:100%;max-height:78vh;object-fit:cover}
.hero .cap{position:absolute;left:0;right:0;bottom:0;padding:60px 16px 16px;background:linear-gradient(transparent,rgba(0,0,0,.85));color:#fff}
.hero .cap b{display:block;font:800 22px/1.2 system-ui,sans-serif}.hero .cap a{display:inline-block;margin-top:10px;background:#B5603A;color:#fff;text-decoration:none;padding:9px 16px;border-radius:999px;font:700 14px system-ui,sans-serif}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:22px}
.tile{position:relative;border-radius:14px;overflow:hidden;background:#ebe3d6;text-decoration:none;color:#fff;aspect-ratio:3/4}
.tile img{width:100%;height:100%;object-fit:cover;object-position:center 20%;display:block}
.tile .p{position:absolute;left:8px;bottom:40px;background:#B5603A;font:800 18px system-ui,sans-serif;padding:3px 10px;border-radius:8px}
.tile .m{position:absolute;left:8px;bottom:68px;font:600 12px system-ui,sans-serif;background:rgba(255,255,255,.92);color:#2B2B2B;padding:2px 8px;border-radius:999px}
.tile .n{position:absolute;left:0;right:0;bottom:0;padding:22px 8px 8px;font:600 12px/1.25 system-ui,sans-serif;background:linear-gradient(transparent,rgba(0,0,0,.8))}
.tile .low{position:absolute;top:8px;left:8px;background:#C0392B;font:700 11px system-ui,sans-serif;padding:3px 8px;border-radius:999px}
.sec{font:800 20px system-ui,sans-serif;margin:8px 0 12px}
.tgbox{display:block;text-align:center;background:#2AABEE;color:#fff;text-decoration:none;border-radius:16px;padding:16px;margin:6px 0 22px;font:700 16px/1.4 system-ui,sans-serif}
.lookcard{display:flex;gap:12px;align-items:center;background:#fffdf9;border:1px solid #e4dccf;border-radius:14px;padding:10px;margin-bottom:10px;text-decoration:none}
.lookcard img{width:76px;height:100px;object-fit:cover;border-radius:10px;flex:none;background:#ebe3d6}`;

const page = (title, body, desc = "Real outfits for Indian men, with real prices.") => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="p:domain_verify" content="2c59aa332c6afb144bc63d5fdeb52ffc"/><meta name="google-site-verification" content="EoDFCu0W-gHgRXJYsT1iUOzaAC0_rTg1bAypEUpJi_8" /><meta name="description" content="${esc(desc)}"><meta name="robots" content="index,follow">
<style>${css}</style></head><body><main>${body}
${body.includes('class="tgbox"') ? "" : `<a class="tgbox" style="margin-top:24px" href="${cfg.telegram || "https://t.me/wellpricedfit"}">🔔 Daily price drops on Telegram · @wellpricedfit</a>`}
<p class="note"><a href="/">Home</a> · <a href="/guides/">Guides</a> · <a href="/tools/">Tools</a> · <a href="/prices/">Price tracker</a> · <a href="/about/">About</a> · <a href="/privacy/">Privacy Policy</a></p>
<p class="note">#affiliate · Links on this page earn Well Priced a small commission, at no extra cost to you. Prices change; the store's price at checkout is final.</p>
</main></body></html>`;

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// Home page: visual first. Latest reel playing, then every current pick as a big photo tile that goes
// straight to the store (one tap), then the series. Telegram join is pinned at the top.
const tgUrl = cfg.telegram || "https://t.me/wellpricedfit";
const productLooks = looks
  .filter((l) => isProduct(l) && !l.retired && l.qc?.pass !== false)
  .sort((a, b) => String(b.publishedAt || b.createdAt || "").localeCompare(String(a.publishedAt || a.createdAt || "")));
const shown = productLooks;
const heroLook = productLooks.find((l) => l.videoUrl);
const hero = heroLook
  ? `<div class="hero"><video src="${esc(heroLook.videoUrl)}" ${heroLook.coverUrl ? `poster="${esc(heroLook.coverUrl)}"` : ""} autoplay muted loop playsinline preload="metadata"></video>
<div class="cap"><b>${esc(heroLook.hook)}</b><a href="/l/${heroLook.id}/">Shop this reel →</a></div></div>`
  : "";
const seen = new Set();
const tiles = productLooks
  .flatMap((l) => l.items.map((i) => ({ l, i })))
  .filter(({ i }) => !seen.has(i.url) && seen.add(i.url))
  .slice(0, 24)
  .map(({ l, i }) => {
    const img = imgOf(i);
    if (!img) return "";
    const mrp = i.mrp && i.mrp > i.price ? `<span class="m"><s>${inr(i.mrp)}</s> ${Math.round(((i.mrp - i.price) / i.mrp) * 100)}% off</span>` : "";
    const low = i.sizesInStock != null && i.sizesInStock <= 3 ? `<span class="low">Only ${i.sizesInStock} sizes left</span>` : "";
    return `<a class="tile" href="${esc(affiliateUrl(i.url, cfg, `site-${l.id}`))}" rel="sponsored nofollow noopener" target="_blank"><img src="${esc(img)}" alt="${esc(i.name)}" loading="lazy" referrerpolicy="no-referrer">${low}${mrp}<span class="p">${inr(i.price)}</span><span class="n">${esc(i.name)} · ${esc(i.store)}</span></a>`;
  })
  .join("");
const seriesName = { finds: "Finds", guess: "Guess the price", pricedrop: "Price drops", steal: "Steal the look" };
const looksList = shown
  .slice(0, 30)
  .map((l) => {
    const img = l.coverUrl || imgOf(l.items[0] || {});
    return `<a class="lookcard" href="/l/${l.id}/">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<div><div class="meta">${esc(seriesName[l.kind] || "Look")}</div><div style="font-size:17px">${esc(l.hook)}</div><div class="meta">${l.items.length} picks · <span class="accent">${priceTag(l)}</span></div></div></a>`;
  })
  .join("\n");
fs.writeFileSync(
  path.join(outDir, "index.html"),
  page(
    "Well Priced: trendy menswear that looks expensive, isn't",
    `<div class="top"><span style="letter-spacing:.15em">WELL PRICED</span><a class="tg" href="${esc(tgUrl)}">🔔 Join Telegram</a></div>
${hero}
${tiles ? `<div class="sec">Today's picks · tap to shop</div><div class="grid">${tiles}</div>` : ""}
<a class="tgbox" href="${esc(tgUrl)}">🔔 Get price drops before anyone else<br><span style="font-weight:400;font-size:14px">Join the free Telegram channel · @wellpricedfit</span></a>
<div class="sec">All reels</div>${looksList || `<p class="meta">New picks every day. Follow <a href="https://www.instagram.com/wellpriced.fit/">@wellpriced.fit</a>.</p>`}`,
    "Trendy budget menswear for Indian guys: jackets, hoodies, shirts and sneakers under a price cap, with real prices checked daily.",
  ),
);

for (const l of looks) {
  const tileGrid = `<div class="grid">${l.items
    .map((i) => {
      const img = imgOf(i);
      if (!img) return "";
      const mrp = i.mrp && i.mrp > i.price ? `<span class="m"><s>${inr(i.mrp)}</s> ${Math.round(((i.mrp - i.price) / i.mrp) * 100)}% off</span>` : "";
      const low = i.sizesInStock != null && i.sizesInStock <= 3 ? `<span class="low">Only ${i.sizesInStock} sizes left</span>` : "";
      return `<a class="tile" href="${esc(affiliateUrl(i.url, cfg, l.id))}" rel="sponsored nofollow noopener" target="_blank"><img src="${esc(img)}" alt="${esc(i.name)}" loading="lazy" referrerpolicy="no-referrer">${low}${mrp}<span class="p">${inr(i.price)}</span><span class="n">${esc(i.name)} · Tap to shop</span></a>`;
    })
    .join("")}</div>`;
  const items = (isProduct(l) ? tileGrid : "") + l.items
    .map((i) => {
      const img = imgOf(i);
      return `<div class="item">${img ? `<img src="${esc(img)}" alt="${esc(i.name)}" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ph"></div>`}
<div class="info"><div class="name">${esc(i.name)}</div>${i.why ? `<div class="why">${esc(i.why)}</div>` : ""}
<div class="row"><span>${inr(i.price)} · ${esc(i.store)}</span><a class="buy" href="${esc(affiliateUrl(i.url, cfg, l.id))}" rel="sponsored nofollow noopener" target="_blank">Shop</a></div></div></div>`;
    })
    .join("\n");
  const dir = path.join(outDir, "l", l.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "index.html"),
    page(
      `${l.hook} — Well Priced`,
      `<a class="back" href="/">← All looks</a><h1>${esc(l.hook)}</h1><p class="sub">${esc(l.subhook || l.occasion)}</p>${l.videoUrl ? `<video src="${esc(l.videoUrl)}" ${l.coverUrl ? `poster="${esc(l.coverUrl)}"` : ""} controls playsinline preload="none" style="width:100%;border-radius:14px;margin-bottom:14px;background:#ebe3d6"></video>` : ""}${items}${isProduct(l) ? `<p class="meta" style="margin-top:10px">Prices checked ${esc(new Date(l.pricesCheckedAt || l.publishedAt || Date.now()).toISOString().slice(0, 10))}; they can change.</p>${amazonMore(l)}` : `<div class="total"><span>Total</span><span class="accent">${inr(total(l))}</span></div>`}`,
      `${l.occasion}: ${l.items.map((i) => i.name).join(", ")}`,
    ),
  );
}
// ---- posting queue (for posting from your phone until auto-posting is approved) ----
{
  const postedLog = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(paths.root, "data", "learning", "posted.json"), "utf8"));
    } catch {
      return {};
    }
  })();
  const queue = looks.filter((l) => l.videoUrl);
  const rows = queue
    .map(
      (l) => `<div class="card" data-id="${esc(l.id)}"><h2>${esc(l.hook)}</h2><div class="meta">${esc(l.occasion)} · ${priceTag(l)}${postedLog[l.id]?.instagram ? ' · <span class="accent">✓ auto-posted to Instagram</span>' : ""}</div>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
<a class="buy" href="${esc(l.videoUrl)}" download>Download video</a>
<button class="buy" onclick="copyCap(this)">Copy Instagram caption</button>
<button class="buy" onclick="copyYt(this)">Copy YouTube title</button>
<button class="buy" style="background:#B5603A" onclick="done(this)">Mark posted</button></div>
<input class="yt" readonly style="position:absolute;left:-9999px" value="${esc((l.hook + (isProduct(l) ? "" : " | Full look " + inr(total(l))) + " #shorts").slice(0, 100))}">
<textarea readonly style="position:absolute;left:-9999px">${esc(l.postCaption || `${l.hook}\n\nShop every piece: link in bio.\n#affiliate`)}</textarea></div>`,
    )
    .join("\n");
  fs.mkdirSync(path.join(outDir, "post"), { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "post", "index.html"),
    page(
      "Posting queue — Well Priced",
      `<a class="back" href="/">← Home</a><h1>Posting queue</h1><p class="sub">Download → post on Instagram (add a trending sound, paste caption) and YouTube Shorts (paste title, caption as description) → Mark posted. Oldest first.</p>
${rows || '<p class="meta">Nothing to post yet.</p>'}
<script>
const KEY="wp-posted";const get=()=>{try{return JSON.parse(localStorage.getItem(KEY)||"[]")}catch{return[]}};
function hide(){const p=get();document.querySelectorAll("[data-id]").forEach(c=>{if(p.includes(c.dataset.id))c.style.display="none"})}
function done(b){const id=b.closest("[data-id]").dataset.id;const p=get();p.push(id);try{localStorage.setItem(KEY,JSON.stringify(p))}catch{}hide()}
async function copyCap(b){const t=b.closest("[data-id]").querySelector("textarea").value;try{await navigator.clipboard.writeText(t)}catch{const a=b.closest("[data-id]").querySelector("textarea");a.select();document.execCommand("copy")}b.textContent="Copied ✓"}
async function copyYt(b){const t=b.closest("[data-id]").querySelector(".yt").value;try{await navigator.clipboard.writeText(t)}catch{}b.textContent="Copied ✓"}
hide();
</script>`,
      "Posting queue",
    ).replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex">'),
  );
}

// ---- buying guides (written weekly by Claude into data/guides/*.json) ----
const guidesDir = path.join(paths.root, "data", "guides");
const guides = fs.existsSync(guidesDir)
  ? fs.readdirSync(guidesDir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(guidesDir, f), "utf8"))).sort((a, b) => String(b.updated).localeCompare(String(a.updated)))
  : [];
for (const g of guides) {
  const body = (g.sections || [])
    .map(
      (sec) => `<h2 style="font-weight:normal;font-size:21px;margin:24px 0 8px">${esc(sec.heading)}</h2>${sec.text ? `<p class="sub" style="font-size:15px;line-height:1.6;color:#2B2B2B">${esc(sec.text)}</p>` : ""}
${(sec.items || [])
  .map(
    (i) => `<div class="item">${i.image ? `<img src="${esc(i.image)}" alt="${esc(i.name)}" loading="lazy" referrerpolicy="no-referrer">` : ""}<div class="info"><div class="name">${esc(i.name)}</div>${i.why ? `<div class="why">${esc(i.why)}</div>` : ""}
<div class="row"><span>${i.price ? inr(i.price) + " · " : ""}${esc(i.store || "")}</span><a class="buy" href="${esc(affiliateUrl(i.url, cfg, "guide-" + g.slug))}" rel="sponsored nofollow noopener" target="_blank">Shop</a></div></div></div>`,
  )
  .join("\n")}`,
    )
    .join("\n");
  const dir = path.join(outDir, "guides", g.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "index.html"),
    page(
      `${g.title} — Well Priced`,
      `<a class="back" href="/guides/">← All guides</a><h1>${esc(g.title)}</h1><p class="sub">Updated ${esc(g.updated || "")}. Prices checked when written; the store's price is final.</p><p style="font:15px/1.6 system-ui,sans-serif;margin-bottom:8px">${esc(g.intro || "")}</p>${body}`,
      g.description || g.intro || g.title,
    ),
  );
}
fs.mkdirSync(path.join(outDir, "guides"), { recursive: true });
fs.writeFileSync(
  path.join(outDir, "guides", "index.html"),
  page(
    "Buying guides — Well Priced",
    `<a class="back" href="/">← Home</a><h1>Buying guides</h1><p class="sub">Honest picks for Indian men, with real prices.</p>${
      guides.map((g) => `<a class="card" href="/guides/${g.slug}/"><h2>${esc(g.title)}</h2><div class="meta">${esc(g.description || "")}</div></a>`).join("\n") || '<p class="meta">First guides coming this week.</p>'
    }`,
    "Buying guides for Indian men's fashion, with real prices",
  ),
);
// ---- price history pages (real daily prices = unique data Google rewards) ----
const history = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(paths.root, "data", "price-history.json"), "utf8"));
  } catch {
    return {};
  }
})();
const priceItems = Object.values(cache)
  .filter((c) => c.name && c.price && history[c.id]?.length && isWearable(c))
  .map((c) => {
    const pts = history[c.id];
    const prices = pts.map((p) => p[1]);
    const low = Math.min(...prices), high = Math.max(...prices);
    const recent = pts.filter((p) => Date.now() - Date.parse(p[0]) < 31 * 864e5).map((p) => p[1]);
    const ref = Math.max(...(recent.length ? recent : prices));
    const slug = `${String(c.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}-${c.id.slice(0, 4)}`;
    return { ...c, pts, low, high, drop: ref ? (ref - c.price) / ref : 0, slug };
  });
const spark = (pts) => {
  if (pts.length < 2) return "";
  const w = 320, h = 90, ps = pts.map((p) => p[1]), lo = Math.min(...ps), hi = Math.max(...ps), span = hi - lo || 1;
  const xy = pts.map((p, i) => `${(i / (pts.length - 1)) * w},${h - 8 - ((p[1] - lo) / span) * (h - 16)}`).join(" ");
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;margin:6px 0 12px" role="img" aria-label="Price history chart"><polyline fill="none" stroke="#B5603A" stroke-width="2.5" points="${xy}"/></svg>`;
};
for (const p of priceItems) {
  const atLow = p.price <= p.low * 1.03;
  const verdict = p.inStock === false ? "Out of stock right now." : p.pts.length < 5 ? "We started tracking this recently; check back for a fuller history." : atLow ? "Good time to buy: it's at or near its lowest price we've seen." : `It has been ${inr(p.low)} before. Wait if you're not in a hurry.`;
  const dir = path.join(outDir, "prices", p.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "index.html"),
    page(
      `${p.name} price history — Well Priced`,
      `<a class="back" href="/prices/">← Price tracker</a><h1>${esc(p.name)}: price history</h1><p class="sub">${esc(p.store || "")} · tracked daily since ${esc(p.pts[0][0])}</p>
<div class="item">${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="${esc(p.name)}" referrerpolicy="no-referrer">` : ""}<div class="info"><div class="name">Now ${inr(p.price)}</div><div class="why">Lowest ${inr(p.low)} · highest ${inr(p.high)}</div>
<div class="row"><span>${esc(verdict)}</span></div><div class="row"><span></span><a class="buy" href="${esc(affiliateUrl(p.url, cfg, "price-" + p.id))}" rel="sponsored nofollow noopener" target="_blank">Check price</a></div></div></div>
${spark(p.pts)}<p class="meta">Prices are checked once a day and can change any time; the store's price at checkout is final.</p>`,
      `${p.name} price history: now ${inr(p.price)}, lowest ${inr(p.low)}. Tracked daily.`,
    ),
  );
}
{
  const drops = priceItems.filter((p) => p.drop >= 0.05 && p.inStock !== false).sort((a, b) => b.drop - a.drop).slice(0, 20);
  const list = (arr) => arr.map((p) => `<a class="card" href="/prices/${p.slug}/"><h2>${esc(p.name)}</h2><div class="meta">${inr(p.price)}${p.drop >= 0.05 ? ` · <span class="accent">${Math.round(p.drop * 100)}% below its 30-day high</span>` : ` · lowest ${inr(p.low)}`}</div></a>`).join("\n");
  fs.mkdirSync(path.join(outDir, "prices"), { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "prices", "index.html"),
    page(
      "Men's fashion price tracker — Well Priced",
      `<a class="back" href="/">← Home</a><h1>Price tracker</h1><p class="sub">Daily prices for ${priceItems.length} men's fashion products. Buy at the low, not the hype.</p>
<h2 style="font-weight:normal;font-size:20px;margin:18px 0 10px">Biggest drops right now</h2>${list(drops) || '<p class="meta">No big drops today. We check every day.</p>'}
<h2 style="font-weight:normal;font-size:20px;margin:22px 0 10px">All tracked products</h2>${list([...priceItems].sort((a, b) => a.name.localeCompare(b.name)))}`,
      "Daily price history for men's fashion on Myntra, The Bear House and more",
    ),
  );
}

// ---- free tools (tools/*.html bodies, wrapped in the site layout) ----
const toolsSrc = path.join(paths.root, "tools");
const tools = fs.existsSync(toolsSrc)
  ? fs.readdirSync(toolsSrc).filter((f) => f.endsWith(".html")).map((f) => {
      const html = fs.readFileSync(path.join(toolsSrc, f), "utf8");
      const meta = JSON.parse((html.match(/<!--meta (\{.*?\}) -->/) || [, "{}"])[1]);
      return { ...meta, html: html.replace(/<!--meta .*? -->\n?/, "") };
    })
  : [];
for (const t of tools) {
  const dir = path.join(outDir, "tools", t.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), page(`${t.title} — Well Priced`, `<a class="back" href="/tools/">← All tools</a>${t.html}`, t.description));
}
fs.mkdirSync(path.join(outDir, "tools"), { recursive: true });
fs.writeFileSync(
  path.join(outDir, "tools", "index.html"),
  page("Free money tools — Well Priced", `<a class="back" href="/">← Home</a><h1>Free tools</h1><p class="sub">Simple calculators for your first salary.</p>${tools.map((t) => `<a class="card" href="/tools/${t.slug}/"><h2>${esc(t.title)}</h2><div class="meta">${esc(t.description)}</div></a>`).join("\n")}`, "Free salary and SIP calculators for India"),
);

// sitemap so Google finds every page
{
  const base = (cfg.siteUrl || "https://wellpriced.pages.dev").replace(/\/$/, "");
  const urls = ["/", "/guides/", "/tools/", "/prices/", "/about/", ...priceItems.map((p) => `/prices/${p.slug}/`), ...tools.map((t) => `/tools/${t.slug}/`), ...looks.map((l) => `/l/${l.id}/`), ...guides.map((g) => `/guides/${g.slug}/`)];
  fs.writeFileSync(path.join(outDir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${base}${u}</loc></url>`).join("")}</urlset>\n`);
  // RSS feed: Pinterest auto-publishes each new product reel as a pin (Settings → Bulk create Pins → Auto-publish)
  const xesc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const feedLooks = looks
    .filter((l) => isProduct(l) && l.coverUrl && !l.retired && l.qc?.pass !== false)
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")))
    .slice(0, 30);
  const rssItems = feedLooks.map((l) => {
    const desc = `${l.hook}. ${l.items.map((i) => `${i.name} ₹${i.price}`).join(" · ")}. Prices checked ${String(l.pricesCheckedAt || "").slice(0, 10)}. #affiliate`;
    return `<item><title>${xesc(l.occasion || l.hook)}</title><link>${base}/l/${l.id}/</link><guid isPermaLink="true">${base}/l/${l.id}/</guid><pubDate>${new Date(l.publishedAt || l.createdAt || Date.now()).toUTCString()}</pubDate><description>${xesc(desc)}</description><enclosure url="${xesc(l.coverUrl)}" type="image/jpeg" length="0"/><media:content url="${xesc(l.coverUrl)}" medium="image" type="image/jpeg"/></item>`;
  });
  fs.writeFileSync(
    path.join(outDir, "feed.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Well Priced: budget menswear finds</title><link>${base}/</link><description>Trendy menswear under a price cap, with real, checked prices.</description><language>en-in</language>${rssItems.join("")}</channel></rss>\n`,
  );
  fs.writeFileSync(path.join(outDir, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /post/\nSitemap: ${base}/sitemap.xml\n`);
}

fs.mkdirSync(path.join(outDir, "privacy"), { recursive: true });
fs.writeFileSync(
  path.join(outDir, "privacy", "index.html"),
  page(
    "Privacy Policy — Well Priced",
    `<a class="back" href="/">← All looks</a><h1>Privacy Policy</h1><div class="sub" style="font-size:14px;line-height:1.6">
<p>Well Priced (@wellpriced.fit) publishes outfit ideas with links to online stores. This site does not use accounts, forms, or tracking cookies of its own and does not collect personal information.</p><br>
<p>Shop links go to partner stores through affiliate networks (such as Cuelinks), which may set their own cookies to credit a purchase; their privacy policies apply on those sites.</p><br>
<p>Our automation connects only to our own social media accounts (Instagram, Facebook, Pinterest) to publish our posts and reply to comments on them. Access tokens are stored privately and never shared or sold. We do not collect or store data about other users beyond what is needed to send a reply someone asked for, such as a product link after a comment.</p><br>
<p><b>Pinterest, Instagram and Facebook data.</b> Our publishing tool uses the official Pinterest and Meta APIs only for our own business accounts: to create our own boards and posts, read our own posts and their performance, and reply to comments on our posts. We do not sell, rent or share this data, and we do not use it for advertising profiles.</p><br>
<p><b>Data retention and deletion.</b> Access tokens are kept only on our own computer and can be revoked at any time from the account's settings. Comment-reply data is kept for at most 30 days. To ask about or delete any data related to you, message @wellpriced.fit on Instagram and we will respond within 30 days.</p><br>
<p><b>Children.</b> This site is not directed at children under 13.</p><br>
<p><b>Changes.</b> We will update this page if our practices change.</p><br>
<p>Operator: Paras Miglani (Well Priced), Haryana, India. Contact: Instagram @wellpriced.fit. Last updated: 22 November 2026.</p></div>`,
    "Privacy Policy for Well Priced (wellpriced.pages.dev)",
  ),
);
fs.mkdirSync(path.join(outDir, "about"), { recursive: true });
fs.writeFileSync(
  path.join(outDir, "about", "index.html"),
  page(
    "About — Well Priced",
    `<a class="back" href="/">← All looks</a><h1>About Well Priced</h1><div class="sub" style="font-size:15px;line-height:1.6">
<p>Well Priced is an independent men's style page from India, run by Paras Miglani. The idea is simple: show complete outfits for real occasions that look expensive but aren't, with every piece and its real price.</p><br>
<p>We publish looks as short videos on Instagram (<a href="https://www.instagram.com/wellpriced.fit/">@wellpriced.fit</a>) and Pinterest, and every look has a page here listing each product with a link to buy it.</p><br>
<p>Some links are affiliate links: if you buy through them, we may earn a small commission at no extra cost to you. It never changes which products we pick.</p></div>`,
    "About Well Priced, men's outfits with real prices",
  ),
);
fs.writeFileSync(path.join(outDir, "google6b60ae15a0959df0.html"), "google-site-verification: google6b60ae15a0959df0.html");
// short links (/go/<product>-<code>) for DMs: same codes the DM bot computes
fs.writeFileSync(path.join(outDir, "_redirects"), redirectLines([...productLooks].sort((a, b) => b.mtime - a.mtime), ["dm"], cfg).join("\n") + "\n");
fs.writeFileSync(path.join(outDir, "_headers"), "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n");
const earning = looks.flatMap((l) => l.items).filter((i) => affiliateUrl(i.url, cfg) !== i.url).length;
const allItems = looks.reduce((s, l) => s + l.items.length, 0);
console.log(`Built site/ with ${looks.length} look page(s). ${earning}/${allItems} links are affiliate links${earning < allItems ? " (fill data/affiliate.json after Cuelinks approval)" : ""}.`);
