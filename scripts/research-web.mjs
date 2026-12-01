// Cloud research fallback: runs in GitHub Actions when the Instagram route (Business Discovery) is blocked or
// produced nothing this week. No laptop, no Meta token: Gemini + Google Search reads the live web.
// Two questions every run:
//   1. What is selling / trending in Indian budget menswear right now (types, colours, vibes, hooks)?
//   2. How do successful automated / AI-run / faceless fashion pages operate (formats, cadence, monetisation, tools)?
// Writes data/research/insights.json (same shape the planner already reads), web.json (raw + sources),
// and appends history.jsonl. If Google Search isn't available on the key, it writes needs-web-research.json so the
// Sunday cloud review (Claude, with web search) does the same research by hand.
//   node scripts/research-web.mjs [--force]      (needs GEMINI_API_KEY)
import fs from "node:fs";
import path from "node:path";
import { searchJson, generateJson } from "./lib/gemini.mjs";
import { readStrategy } from "./lib/strategy.mjs";

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = path.join(root, "data", "research");
fs.mkdirSync(dir, { recursive: true });
const insightsPath = path.join(dir, "insights.json");
const flagPath = path.join(dir, "needs-web-research.json");
const force = process.argv.includes("--force");
const today = new Date().toISOString().slice(0, 10);
const month = new Date().toLocaleString("en-IN", { month: "long", year: "numeric" });
const TYPES = Object.keys(readStrategy().caps || {});

const old = fs.existsSync(insightsPath) ? JSON.parse(fs.readFileSync(insightsPath, "utf8")) : {};
const ageDays = old.updated ? (Date.now() - Date.parse(old.updated)) / 864e5 : 999;
if (!force && ageDays < 6 && !/web/.test(old.method || "")) {
  console.log(`Insights are ${ageDays.toFixed(1)} days old from ${old.method || "Instagram"}: no fallback needed.`);
  process.exit(0);
}

const asks = {
  trends: `Search the web for what is trending and selling in Indian men's budget fashion right now (${month}): Myntra/Ajio/Flipkart trend reports, Instagram menswear reels, "outfit ideas for men" coverage, winter/festive/wedding season.
Return ONLY JSON: {"types":[{"type":"<one of: ${TYPES.join(", ")} or a plain garment word>","why":"..."}],"colours":["..."],"vibes":["..."],"avoid":["items that look dated now"],"hooks":["hook/title patterns menswear reels use now, with <placeholders>"],"seasonal":"one sentence on what the season demands"}`,
  pages: `Search the web for successful automated, AI-generated or faceless Instagram fashion / menswear pages (including pages run with AI tools like Claude, ChatGPT, n8n, AI voiceovers or AI models) and case studies about them, plus how Indian menswear affiliate pages earn (Wishlink, Myntra affiliate on Instagram, Amazon, comment-to-DM).
Return ONLY JSON: {"pages":[{"name":"page or case study","what":"what they post","result":"followers/earnings if stated"}],"formats":["reel formats that work for them"],"cadence":"how often they post","monetisation":["what actually earns, India first"],"automation":["tools/workflow patterns they use"],"mistakes":["what fails"],"ideasForUs":["concrete changes for an automated Indian budget menswear reel page"]}`,
};

const raw = {};
const sources = new Set();
let blocked = null;
for (const [k, prompt] of Object.entries(asks)) {
  try {
    const r = await searchJson(prompt);
    raw[k] = r.data;
    r.sources.forEach((s) => sources.add(s));
    console.log(`${k}: ${r.data ? "ok" : "unparsed"}, ${r.sources.length} sources`);
    if (!r.data) raw[k + "Text"] = r.text.slice(0, 4000);
  } catch (e) {
    console.log(`${k}: ${e.message.split("\n")[0]}`);
    if (/free tier|billing|quota|429/i.test(e.message)) blocked = e.message.split("\n")[0];
  }
}

if (!raw.trends && !raw.pages) {
  fs.writeFileSync(flagPath, JSON.stringify({ date: today, reason: blocked || "web search returned nothing", ask: "Sunday cloud review: do the trends + automated-pages research with web search and update insights.json (method: web, by Claude)." }, null, 2) + "\n");
  console.log("Web research unavailable: flagged for the Sunday cloud review. Insights unchanged.");
  process.exit(0);
}
if (fs.existsSync(flagPath)) fs.rmSync(flagPath);

const SCHEMA = {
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
    avoid: { type: "array", items: { type: "string" } },
    businessIdeas: { type: "array", items: { type: "string" } },
  },
  required: ["winningTypes", "colours", "vibes", "hooks", "presentation", "pricesOnScreen", "formatIdeas", "plannerNotes", "avoid", "businessIdeas"],
};

const merged = await generateJson(`You run strategy for "Well Priced" (@wellpriced.fit): fully automated Indian budget menswear reels (Hindi voiceover, cut-out product posters, comment-LINK-to-DM affiliate links; products: ${TYPES.join(", ")}).
Fresh web research this week:
${JSON.stringify(raw, null, 1).slice(0, 14000)}
Last insights (from Instagram, keep what still holds):
${JSON.stringify({ colours: old.colours, vibes: old.vibes, hooks: old.hooks, presentation: old.presentation, formatIdeas: old.formatIdeas }, null, 1).slice(0, 3000)}
Produce updated insights. winningTypes use ONLY these words: ${TYPES.join(", ")} (strength 0-1). Hooks with <placeholders>. presentation: 2-5 concrete rules. formatIdeas: 0-3 concrete new reel formats. plannerNotes: 3-6 short instructions for the AI picking products and writing hooks. avoid: dated items/looks. businessIdeas: 0-4 concrete changes to how the page earns or runs (from what successful automated pages do), for the weekly review.`, SCHEMA, { temperature: 0.3 });

const boost = {};
for (const t of merged.winningTypes || []) if (TYPES.includes(t.type)) boost[t.type] = +Math.min(1.4, 0.85 + 0.55 * Math.max(0, Math.min(1, t.strength))).toFixed(2);
const out = { updated: today, method: "web research (Gemini + Google Search, cloud fallback)", sources: [...sources].slice(0, 25), outliersAnalysed: 0, typeBoost: boost, ...merged };
fs.writeFileSync(insightsPath, JSON.stringify(out, null, 2) + "\n");
fs.writeFileSync(path.join(dir, "web.json"), JSON.stringify({ date: today, raw, sources: [...sources] }, null, 2) + "\n");
fs.appendFileSync(path.join(dir, "history.jsonl"), JSON.stringify({ date: today, method: "web", typeBoost: boost, vibes: merged.vibes, colours: merged.colours }) + "\n");
console.log(`✓ web insights: types ${JSON.stringify(boost)}; ${merged.businessIdeas.length} business ideas for the review`);
