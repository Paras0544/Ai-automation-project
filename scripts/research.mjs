// Competitor research loop: what is winning on top menswear pages right now, and how we change because of it.
// 1. Reads public business/creator pages from data/research/watchlist.json through Instagram's official
//    Business Discovery API (no scraping): followers, recent posts, likes, comments.
// 2. Finds each page's outliers (engagement well above that page's own median) — the posts the algorithm pushed.
// 3. Gemini looks at each outlier's image + caption: presentation, product types, colours, hook, price shown?
// 4. Writes data/research/latest.json (raw) and data/research/insights.json (what to copy), which the planner
//    reads (prompt + product-type boost). Bigger ideas (new formats) are left for the Sunday review.
//   node scripts/research.mjs            (needs IG_ACCESS_TOKEN, GEMINI_API_KEY)
import fs from "node:fs";
import path from "node:path";
import { generateJson } from "./lib/gemini.mjs";
import { readStrategy } from "./lib/strategy.mjs";

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = path.join(root, "data", "research");
fs.mkdirSync(dir, { recursive: true });
const token = (process.env.IG_ACCESS_TOKEN || "").trim();
const me = process.env.IG_USER_ID || "17841461989685675";
const API = "https://graph.facebook.com/v23.0";
const watch = JSON.parse(fs.readFileSync(path.join(dir, "watchlist.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function discover(username) {
  const fields = `business_discovery.username(${username}){username,name,biography,followers_count,media_count,media.limit(40){id,caption,like_count,comments_count,media_type,media_product_type,permalink,timestamp,media_url,thumbnail_url}}`;
  const u = new URL(`${API}/${me}`);
  u.searchParams.set("fields", fields);
  u.searchParams.set("access_token", token);
  const r = await fetch(u);
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`);
  return j.business_discovery;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

async function imageOf(m) {
  const url = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url;
  if (!url) return null;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return { mimeType: r.headers.get("content-type")?.split(";")[0] || "image/jpeg", data: Buffer.from(await r.arrayBuffer()).toString("base64") };
  } catch { return null; }
}

const TYPES = Object.keys(readStrategy().caps || {});
const POST_SCHEMA = {
  type: "object",
  properties: {
    presentation: { type: "string" },
    titleOnImage: { type: "string" },
    productTypes: { type: "array", items: { type: "string" } },
    colours: { type: "array", items: { type: "string" } },
    vibe: { type: "string" },
    hookPattern: { type: "string" },
    pricesShown: { type: "boolean" },
    whyItWorks: { type: "string" },
  },
  required: ["presentation", "productTypes", "colours", "vibe", "hookPattern", "pricesShown", "whyItWorks"],
};

async function analysePost(page, m, img) {
  return generateJson(`This is the cover/thumbnail of a top-performing Instagram ${m.media_product_type === "REELS" ? "reel" : "post"} from the Indian menswear page @${page} (${m.like_count} likes, ${m.comments_count} comments — far above the page's usual).
Caption: """${(m.caption || "").slice(0, 600)}"""
Describe what made it work, concretely:
- presentation: layout and visual style (e.g. "beige poster, big red condensed title, 3 garment cut-outs", "model in studio, dark background").
- titleOnImage: the text on the image, if any.
- productTypes: garments shown, using these words where they fit: ${TYPES.join(", ")} (else a plain word).
- colours: main garment colours.
- vibe: the aesthetic in 2-4 words (e.g. "old money", "streetwear", "korean minimal").
- hookPattern: the pattern of the hook/title (e.g. "N <items> every man should have").
- pricesShown: are prices visible on the image?
- whyItWorks: one sentence.`, POST_SCHEMA, { temperature: 0.2, images: [img] });
}

const INSIGHT_SCHEMA = {
  type: "object",
  properties: {
    winningTypes: { type: "array", items: { type: "object", properties: { type: { type: "string" }, strength: { type: "number" } }, required: ["type", "strength"] } },
    colours: { type: "array", items: { type: "string" } },
    vibes: { type: "array", items: { type: "string" } },
    hooks: { type: "array", items: { type: "string" } },
    presentation: { type: "array", items: { type: "string" } },
    pricesOnScreen: { type: "string" },
    formatIdeas: { type: "array", items: { type: "string" } },
    plannerNotes: { type: "array", items: { type: "string" } },
  },
  required: ["winningTypes", "colours", "vibes", "hooks", "presentation", "pricesOnScreen", "formatIdeas", "plannerNotes"],
};

const pages = [];
for (const w of watch.pages) {
  try {
    const d = await discover(w.username);
    const media = (d.media?.data || []).map((m) => ({ ...m, eng: (m.like_count || 0) + 3 * (m.comments_count || 0) }));
    const med = median(media.map((m) => m.eng)) || 1;
    const outliers = media.filter((m) => m.eng >= 2 * med).sort((a, b) => b.eng - a.eng).slice(0, 4);
    console.log(`@${w.username}: ${d.followers_count} followers, ${media.length} posts read, median engagement ${med}, ${outliers.length} outliers`);
    const analysed = [];
    for (const m of outliers) {
      const img = await imageOf(m);
      if (!img) continue;
      try {
        const a = await analysePost(w.username, m, img);
        analysed.push({ permalink: m.permalink, likes: m.like_count, comments: m.comments_count, times: +(m.eng / med).toFixed(1), date: m.timestamp?.slice(0, 10), ...a });
      } catch (e) { console.log(`  analysis failed: ${e.message.split("\n")[0]}`); }
      await sleep(1500);
    }
    pages.push({ username: w.username, followers: d.followers_count, posts: d.media_count, medianEngagement: med, outliers: analysed });
  } catch (e) {
    console.log(`@${w.username}: couldn't read (${e.message})`);
    pages.push({ username: w.username, error: e.message });
  }
}

const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(dir, "latest.json"), JSON.stringify({ date: today, pages }, null, 2) + "\n");
const all = pages.flatMap((p) => (p.outliers || []).map((o) => ({ page: p.username, ...o })));
if (!all.length) { console.log("No outliers analysed: insights unchanged."); process.exit(0); }

const insights = await generateJson(`You run strategy for "Well Priced" (@wellpriced.fit): automated Indian menswear reels with affiliate links (products from Bear House: ${TYPES.join(", ")}).
These are this week's breakout posts from top Indian menswear pages, with what made them work:
${JSON.stringify(all, null, 1).slice(0, 14000)}
Summarise what we should copy (never copy their images or exact designs, only the patterns):
- winningTypes: our product types (use ONLY these words: ${TYPES.join(", ")}) that appear in breakout posts, strength 0-1.
- colours, vibes: what's winning now.
- hooks: 3-6 hook patterns to reuse (with a placeholder like <items>).
- presentation: 2-5 concrete presentation rules.
- pricesOnScreen: what the winners do about prices, one sentence.
- formatIdeas: 0-3 new reel formats worth building (for the weekly review), concrete.
- plannerNotes: 3-6 short instructions for the AI that picks products and writes hooks for our next reels.`, INSIGHT_SCHEMA, { temperature: 0.3 });

// product-type boost from the research: 0.85-1.4, read by the strategy when it picks what to make
const boost = {};
for (const t of insights.winningTypes || []) if (TYPES.includes(t.type)) boost[t.type] = +Math.min(1.4, 0.85 + 0.55 * Math.max(0, Math.min(1, t.strength))).toFixed(2);
const out = { updated: today, sources: pages.filter((p) => !p.error).map((p) => `@${p.username}`), outliersAnalysed: all.length, typeBoost: boost, ...insights };
fs.writeFileSync(path.join(dir, "insights.json"), JSON.stringify(out, null, 2) + "\n");
fs.appendFileSync(path.join(dir, "history.jsonl"), JSON.stringify({ date: today, outliers: all.length, typeBoost: boost, vibes: insights.vibes, colours: insights.colours }) + "\n");
console.log(`✓ insights from ${all.length} breakout posts: types ${JSON.stringify(boost)}`);
