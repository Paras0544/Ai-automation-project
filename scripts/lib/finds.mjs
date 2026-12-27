// "Finds" reels: ONE kind of product (jackets, hoodies, cargos…), 4-5 picks, every one under a price cap.
// Products, prices and stock come from the stores' live feeds (shopify.mjs), so what the reel shows is what the link sells.
// Idea line format (data/ideas.txt):   Hoodies under ₹1,499 | hoodie | 1499
import { styleOf, aestheticFit, styleBrief } from "./style.mjs";
import fs from "node:fs";
import path from "node:path";
import { generateJson } from "./gemini.mjs";
import { paths, slugify } from "./env.mjs";
import { readCache, markUsed, readHistory } from "./catalog.mjs";
import { rulesForPrompt } from "./learning.mjs";
import { ensureImage, shortName } from "./shopify.mjs";
import { pickVariant, readStrategy, readInsights } from "./strategy.mjs";

const HOOK_STYLE = {
  question: "Write the hook as a direct question to the viewer.",
  "bold-claim": "Write the hook as a bold, confident claim (true, no exaggeration).",
  pov: 'Write the hook as a "POV:" line the viewer relates to.',
  number: "Start the hook with the number of picks or the price cap.",
  banter: 'Write the hook as a short relationship/banter line a guy would send to friends (e.g. "She: you have zero knowledge about fashion" — then these pieces fix it). Playful, never insulting, no price in the hook.',
  versus: 'Write the hook as a playful two-sided banter line that sets the two fits against each other ("Her Ex vs You", "His Move vs Your Counter", "Bro A vs Bro B"). Max 6 words, never insulting, no price, no occasion.',
  identity: 'Write the hook as an upgrade/identity promise a guy would send to a friend ("Jackets every man should have", "4 shirts that instantly upgrade your wardrobe"). No price in the hook.',
};

export const MIN_FINDS = 4;
const MAX_FINDS = 5;
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
const COLOURS = /\b(black|white|off-white|cream|beige|navy|blue|light blue|sky|green|olive|sage|brown|tan|grey|gray|charcoal|maroon|red|pink|purple|lilac|yellow|mustard|orange|rust|teal|khaki|camel|ecru)\b/gi;

// same design in another colour = same style (Bear House: jude-cr, jude-bk…); one per style keeps reels varied
const styleKey = (c) => (c.title || "").toLowerCase().replace(COLOURS, "").replace(/\b(men|mens|&|and)\b/g, "").replace(/[^a-z]+/g, " ").trim();

function onePerStyle(list) {
  const seen = new Set();
  return list.filter((c) => {
    const k = styleKey(c);
    const img = (c.imageUrl || "").split("?")[0];
    // same style in another colour: Bear House handles are <style>[-<colour code>] (blend / blend-wh)
    const base = "h:" + ((c.url || "").match(/\/products\/([^/?#]+)/)?.[1] || "").replace(/-[a-z]{1,3}\d?$/, "");
    if (seen.has(k) || (img && seen.has(img)) || (base !== "h:" && seen.has(base))) return false;
    seen.add(k);
    if (img) seen.add(img);
    if (base !== "h:") seen.add(base);
    return true;
  });
}

export function findsCandidates(types, cap) {
  const want = new Set(String(types).split(/[,\s]+/).filter(Boolean));
  const any = want.has("any") || want.size === 0;
  return onePerStyle(
    Object.values(readCache())
      .filter((c) => c.source === "shopify" && c.inStock !== false && (any || want.has(c.type)) && c.price && c.price <= cap && c.imageUrl)
      // margin over the pre-post check (3 sizes): a product on its last 3 sizes often sells one before the reel goes out
      .filter((c) => (c.sizesInStock ?? 9) >= 4)
      .map((c) => ({ ...c, style: styleOf(c) }))
      .filter((c) => c.style.verdict !== "out") // skinny fits, loud prints etc. never make a reel
      .sort((a, b) => b.style.score - a.style.score || (a.timesUsed || 0) - (b.timesUsed || 0) || a.price - b.price),
  );
}

// Real price drops from OUR OWN daily price history: today's price vs the highest price we saw in the last 30 days.
export function priceDrops(minPct = 10, days = 30) {
  const h = readHistory();
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const c of Object.values(readCache())) {
    if (c.source !== "shopify" || c.inStock === false || !c.price || !c.imageUrl) continue;
    const pts = (h[c.id] || []).filter((p) => p[0] >= since && p[2] !== 0);
    if (pts.length < 2) continue;
    const top = pts.reduce((m, p) => (p[1] > m[1] ? p : m), pts[0]);
    const pct = Math.round(((top[1] - c.price) / top[1]) * 100);
    if (pct >= minPct && top[1] > c.price) out.push({ ...c, wasPrice: top[1], wasDate: top[0], dropPct: pct, trackedSince: pts[0][0] });
  }
  // same style rules as finds (2 Dec 2026: the only "drops" were 3 slim-fit formal trousers, which are out)
  return onePerStyle(
    out
      .filter((c) => (c.sizesInStock ?? 9) >= 4)
      .map((c) => ({ ...c, style: styleOf(c) }))
      .filter((c) => c.style.verdict !== "out")
      .sort((a, b) => b.dropPct - a.dropPct),
  );
}

const S = (type, extra = {}) => ({ type, ...extra });
const schema = S("OBJECT", {
  properties: {
    hook: S("STRING", { description: "On-screen hook, max 8 words. Specific and confident. No numbers except the price cap." }),
    subhook: S("STRING", { description: "Short Hinglish line, lowercase, max 6 words" }),
    caption: S("STRING", { description: "1 short line, Hinglish ok, no prices, no hashtags" }),
    sides: S("ARRAY", { items: S("STRING"), description: "Versus reels only: the two fit names that match the hook, max 3 words each (e.g. [\"Her Ex\", \"You\"])" }),
    hashtags: S("ARRAY", { items: S("STRING"), description: "5 hashtags without #" }),
    picks: S("ARRAY", {
      // 3 = the smallest format minimum (guess/drop/pricedrop/steal); validate() enforces each format's own.
      // minItems 4 with only 3 price drops made Gemini repeat a product until the reel was skipped (1-2 Dec 2026)
      minItems: 3,
      maxItems: 6, // versus = 2 fits x 3 pieces; other formats are cut to their own maximum below
      items: S("OBJECT", {
        properties: {
          id: S("STRING", { description: "Product id copied exactly from the list" }),
          label: S("STRING", { description: "Display name, max 5 words, made ONLY from words in the product's name (shorten it; never add colours, fabrics or features)" }),
          why: S("STRING", { description: "Max 5 words on how to wear it or why it looks good. Styling only: never claim fabric, warmth, quality, fit or features." }),
          side: S("INTEGER", { description: "Versus reels only: 1 or 2, which fit this piece belongs to" }),
        },
        required: ["id", "label", "why"],
      }),
    }),
  },
  required: ["hook", "subhook", "caption", "hashtags", "picks"],
});

const FORMAT_BRIEF = {
  finds: (topic, cap) => `Make ONE "finds" reel: "${topic}". Every product must cost at most ${inr(cap)}. The reel shows each product with its price, then all of them together.`,
  guess: (topic, cap) => `Make ONE "guess the price" reel: "${topic}". Each product appears with "guess the price?" before its real price is revealed. Pick products that LOOK more expensive than they are (clean, premium-looking), with DIFFERENT prices so guessing is fun. The hook should dare viewers to guess. Every product costs at most ${inr(cap)}.`,
  steal: (topic, cap) => `Make ONE "steal the look" reel: "${topic}". Build ONE complete outfit in that aesthetic from exactly 3 pieces: one top, one bottom, one pair of footwear. The pieces must go together (colours, vibe). Total of all pieces must be at most ${inr(cap)}: add up the prices before answering (check the sum). The hook should make the look feel aspirational and the price feel like a steal.`,
  drop: (topic, cap) => `Make ONE "drop" reel: "${topic}". One clothing category, shown as a clean poster series. Pick 3 or 4 pieces that look premium and are clearly DIFFERENT from each other (colour, texture, cut) so the set feels curated. Every product costs at most ${inr(cap)}. The hook is about upgrading his style, not about price.`,
  versus: (topic, cap) => `Make ONE "versus" reel: "${topic}". Build TWO complete outfits in that aesthetic that viewers will argue about: fit 1 and fit 2, each exactly 3 pieces (one top, one bottom, one pair of footwear), shown side by side. The two fits must look clearly DIFFERENT from each other (colour story, layer, cut) while both looking good, so "which one?" is a real choice. Each fit's total must be at most ${inr(cap)} (add up the prices). Never use the same product in both fits. Give each pick side 1 or 2, and name the sides in "sides" to match the hook.`,
  pricedrop: (topic) => `Make ONE "price drop" reel: "${topic}". These products are cheaper today than the highest price we recorded in the last 30 days (shown as "was"). The hook should create urgency without exaggerating.`,
};

function prompt(topic, cap, list, problem, format = "finds", hook = null) {
  return `You run "Well Priced" (@wellpriced.fit), an honest Indian menswear page for guys aged 18-28 on a budget. Promise: looks expensive, costs little.
${FORMAT_BRIEF[format](topic, cap)}${hook && HOOK_STYLE[hook] ? `\nHook style: ${HOOK_STYLE[hook]}` : ""}${(() => {
    const ins = readInsights();
    if (!ins.updated) return "";
    return `\nWhat is winning on top Indian menswear pages right now (research ${ins.updated}, ${ins.method?.includes("web") ? "web" : ins.sources?.join(", ")}): vibes ${(ins.vibes || []).join(", ")}; colours ${(ins.colours || []).join(", ")}. ${(ins.plannerNotes || []).join(" ")}${ins.avoid?.length ? ` Looks dated now, avoid: ${ins.avoid.join(", ")}.` : ""} Prefer picks that fit this.`;
  })()}

${format === "steal" ? "Pick EXACTLY 3 products — one [top], one [bottom], one [footwear] —" : format === "versus" ? "Pick EXACTLY 6 products — for EACH side one [top], one [bottom], one [footwear] —" : format === "guess" || format === "drop" ? "Pick 3 or 4 products" : `Pick ${MIN_FINDS} to ${MAX_FINDS} products`} ONLY from this list (id | name | price | sizes in stock | times used before):
${list}

Rules:
- Pick the ones a stylish 22-year-old would actually want right now: trendy but wearable, clean colours, no loud slogans or cartoon prints.
- Make the set varied: different colours AND visibly different styles (never 3 near-identical items), and prefer products used fewer times.
- Labels: shorten the product name; keep EVERY colour in it and never invent colours, fabrics or features that aren't in the name.
- ${styleBrief()}
- The hook describes only what's in the reel: never add an occasion or use (office, work, gym, wedding, date, college…) that isn't in the topic "${topic}" — store photos rarely match one.
- Never mention celebrities. Never claim you wore or tested anything. Don't state prices in the hook other than "under ${inr(cap)}".${rulesForPrompt()}${problem ? `\n\nYour previous answer was rejected: ${problem}. Fix it.` : ""}`;
}

// occasions the AI likes to bolt onto a hook ("office trousers") when the products don't show one (QC 29 Nov 2026)
const OCCASION = /\b(office|work(?:wear)?|formal|interview|gym|wedding|shaadi|mehendi|sangeet|date|college|party|festive|diwali|vacation|beach)\b/gi;
export function hookProblem(hook = "", topic = "") {
  const extra = [...new Set((`${hook}`.match(OCCASION) || []).map((w) => w.toLowerCase()))].filter((w) => !new RegExp(`\\b${w}`, "i").test(topic));
  return extra.length ? `the hook says "${extra.join(", ")}" but the topic is "${topic}"; describe only the products` : null;
}

function validate(ai, byId, cap, need = MIN_FINDS, format = "finds", topic = "") {
  // a repeated id is dropped rather than failing the whole reel; the count check below still applies
  const once = new Set();
  if (ai?.picks) ai.picks = ai.picks.filter((p) => (once.has(p?.id) ? false : once.add(p?.id)));
  const picks = ai?.picks || [];
  const hp = hookProblem(ai?.hook, topic);
  if (hp) return hp;
  if (picks.length < need) return `pick at least ${need} products`;
  if (format === "versus") {
    const fits = [1, 2].map((side) => {
      const seenCat = new Set();
      return picks.filter((p) => Number(p.side) === side).filter((p) => {
        const k = byId.get(p.id)?.category;
        if (!k || !["top", "bottom", "footwear"].includes(k) || seenCat.has(k)) return false;
        seenCat.add(k);
        return true;
      });
    });
    for (const [i, fit] of fits.entries()) {
      if (fit.length !== 3) return `fit ${i + 1} needs exactly one top, one bottom and one footwear (side ${i + 1})`;
      const total = fit.reduce((s, p) => s + (byId.get(p.id)?.price || 0), 0);
      if (total > cap) return `fit ${i + 1} adds up to ${inr(total)}, over ${inr(cap)}`;
    }
    const order = { top: 0, bottom: 1, footwear: 2 };
    ai.picks = fits.flatMap((fit) => fit.sort((a, b) => order[byId.get(a.id).category] - order[byId.get(b.id).category]));
    return null;
  }
  if (format === "steal") {
    const seenCat = new Set();
    ai.picks = picks.filter((p) => {
      const k = byId.get(p.id)?.category;
      if (!k || !["top", "bottom", "footwear"].includes(k) || seenCat.has(k)) return false;
      seenCat.add(k);
      return true;
    });
    const cats = ai.picks.map((p) => byId.get(p.id)?.category);
    if (new Set(cats).size !== cats.length) return "use exactly one piece per category";
    if (!cats.includes("top") || !cats.includes("bottom") || !cats.includes("footwear")) return "the look needs a top, a bottom and footwear";
    const total = ai.picks.reduce((s, p) => s + (byId.get(p.id)?.price || 0), 0);
    if (total > cap) return `the pieces add up to ${inr(total)}, over ${inr(cap)}`;
    return null;
  }
  const seen = new Set();
  for (const p of picks) {
    const c = byId.get(p.id);
    if (!c) return `"${p.id}" is not an id from the list`;
    if (seen.has(p.id)) return `"${p.id}" picked twice`;
    seen.add(p.id);
    if (format !== "steal" && c.price > cap) return `${p.id} costs ${inr(c.price)}, over ${inr(cap)}`;
  }
  return null;
}

// keep the AI's label only if its colours exactly match the product name's (none added, none dropped)
function safeLabel(label, title) {
  // the AI sometimes copies the store's "Men …" prefix ("Men Flannel Casual Shirt", 25 Dec 2026)
  label = String(label || "").replace(/^\s*(men'?s?|mens|for men)\b\s*/i, "").trim();
  const has = new Set((title.match(COLOURS) || []).map((x) => x.toLowerCase()));
  const got = new Set((label.match(COLOURS) || []).map((x) => x.toLowerCase()));
  const adds = [...got].some((x) => !has.has(x)) || [...has].some((x) => !got.has(x));
  const tooLong = label.split(/\s+/).length > 6;
  return !label || adds || tooLong ? shortName(title) : label.charAt(0).toUpperCase() + label.slice(1);
}

export const FORMATS = ["finds", "guess", "pricedrop", "steal", "drop", "versus"];
export const minFor = (format) => (format === "versus" ? 6 : format === "guess" || format === "pricedrop" || format === "steal" || format === "drop" ? 3 : MIN_FINDS);

// keep the sort order within each product type but alternate types, so 10 slots aren't all flannels
function byTypeRoundRobin(list) {
  const groups = new Map();
  for (const c of list) { const k = c.type || c.category; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  const out = [];
  for (let i = 0; out.length < list.length; i++) for (const g of groups.values()) if (g[i]) out.push(g[i]);
  return out;
}

export function candidatesFor(format, types, cap) {
  if (format === "pricedrop") return priceDrops().filter((c) => c.price <= cap).slice(0, 25);
  if (format === "steal" || format === "versus") {
    // pieces that fit the aesthetic ("old money" → knits, pleated trousers, loafers); each piece gets what the
    // budget leaves after the cheapest possible other two pieces
    const cats = ["top", "bottom", "footwear"];
    // a jacket / sweater / hoodie (catalog "outerwear") is the look's top piece: without this, "winter layers"
    // could only ever pick shirts (30 Nov 2026: a checked shirt under a "winter fit" hook)
    const every = findsCandidates("any", 2999).map((c) => (c.category === "outerwear" ? { ...c, category: "top" } : c)).map((c) => ({ ...c, fit: aestheticFit(c, types) }));
    const pool = Object.fromEntries(cats.map((k) => {
      const inCat = every.filter((c) => c.category === k);
      const good = inCat.filter((c) => c.fit >= 1);
      const ok = inCat.filter((c) => c.fit > 0);
      return [k, (good.length >= 2 ? good : ok.length ? ok : inCat).sort((a, b) => b.fit - a.fit || b.style.score - a.style.score || (a.timesUsed || 0) - (b.timesUsed || 0) || a.price - b.price)];
    }));
    if (cats.some((k) => !pool[k].length)) return [];
    const min = Object.fromEntries(cats.map((k) => [k, Math.min(...pool[k].map((c) => c.price))]));
    const floor = cats.reduce((t, k) => t + min[k], 0);
    if (floor > cap) throw new Error(`only 0 usable looks: the cheapest "${types}" top+bottom+shoes is ${inr(floor)}, over ${inr(cap)}`);
    return cats.flatMap((k) => byTypeRoundRobin(pool[k].filter((c) => c.price <= cap - (floor - min[k]))).slice(0, 10));
  }
  return findsCandidates(types, cap).slice(0, 25);
}

export async function planFinds(topic, types, cap, format = "finds") {
  cap = Number(cap);
  if (!FORMATS.includes(format)) throw new Error(`unknown format "${format}"`);
  const need = minFor(format);
  const cands = candidatesFor(format, types, cap);
  if (cands.length < need) throw new Error(`only ${cands.length} usable products for ${format} "${types}" under ${inr(cap)} right now`);
  const byId = new Map(cands.map((c) => [c.id, c]));
  const list = cands.map((c) => `${c.id} | ${format === "steal" || format === "versus" ? `[${c.category}] ` : ""}${c.style?.verdict === "in" ? "[in] " : ""}${c.title} | ${inr(c.price)}${c.wasPrice ? ` (was ${inr(c.wasPrice)}, -${c.dropPct}%)` : ""} | ${c.sizesInStock ?? "?"} sizes | used ${c.timesUsed || 0}x`).join("\n");

  const hookStyle = format === "drop" ? "identity" : format === "versus" ? "versus" : pickVariant("hook");
  // prices on screen vs only in the DM (curiosity drives "LINK" comments): tested on finds + drop reels
  const priceDisplay = (format === "finds" || format === "drop" || format === "versus") && (readStrategy().dm || {}).enabled ? process.env.FORCE_PRICE || pickVariant("price") || "shown" : "shown";
  const hashtagStyle = pickVariant("hashtags");
  const voiceover = format === "versus" ? "off" : process.env.FORCE_VOICEOVER || pickVariant("voiceover") || "off"; // versus has 4 scenes, not one per item: no voiceover yet // FORCE_VOICEOVER: preview runs only
  let ai, problem = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    ai = process.env.MOCK_AI === "1"
      ? { hook: `${topic}.`, subhook: "sab budget mein", caption: "Save karo, baad mein kaam aayega.", hashtags: ["mensfashion", "budgetfashion", "indianmen", "winterfashion", "outfitideas"], sides: ["Fit 1", "Fit 2"], picks: (format === "versus" ? [0, 1].flatMap((n) => ["top", "bottom", "footwear"].map((k) => ({ ...cands.filter((c) => c.category === k)[n], side: n + 1 }))).filter((c) => c.id) : format === "steal" ? ["top", "bottom", "footwear"].map((k) => cands.find((c) => c.category === k)).filter(Boolean) : cands.slice(0, format === "guess" ? 4 : 5)).map((c) => ({ id: c.id, label: c.name, why: "Layer it over a tee", side: c.side })) }
      : await generateJson(prompt(topic, cap, list, problem, format, hookStyle), schema, { temperature: 0.7 });
    problem = validate(ai, byId, cap, need, format, topic);
    if (!problem) break;
    console.log(`  finds retry: ${problem}`);
  }
  if (problem && format === "steal") {
    // fall back to the cheapest valid look (one per category) so the series doesn't skip a day
    const mine = Object.fromEntries((ai?.picks || []).map((p) => byId.get(p.id)).filter(Boolean).map((c) => [c.category, c]));
    const cheapest = (k) => cands.filter((c) => c.category === k).sort((a, b) => a.price - b.price)[0];
    let pick = ["top", "bottom", "footwear"].map((k) => mine[k] || cheapest(k));
    // still over budget: swap the priciest AI piece for the cheapest of its category until it fits
    for (let i = 0; i < 3 && pick.every(Boolean) && pick.reduce((t, c) => t + c.price, 0) > cap; i++) {
      const j = pick.reduce((m, c, k) => (c.price - cheapest(c.category).price > pick[m].price - cheapest(pick[m].category).price ? k : m), 0);
      pick[j] = cheapest(pick[j].category);
    }
    if (pick.every(Boolean) && pick.reduce((t, c) => t + c.price, 0) <= cap) {
      ai = { ...(ai || {}), picks: pick.map((c) => ({ id: c.id, label: c.name, why: "" })) };
      ai.hook ||= topic; ai.subhook ||= ""; ai.caption ||= topic; ai.hashtags ||= ["mensfashion", "budgetfashion", "stealthelook"];
      problem = null;
      console.log("  steal: repaired the look to fit the budget");
    }
  }
  if (problem && format === "versus" && !hookProblem(ai?.hook, topic)) {
    // keep the AI's hook and side names, rebuild both fits from the cheapest pieces of each category
    // (cheapest -> fit 1, second cheapest -> fit 2) so the format doesn't skip a day over a few rupees
    const byPrice = (k) => cands.filter((c) => c.category === k).sort((a, b) => a.price - b.price);
    const fits = [0, 1].map((n) => ["top", "bottom", "footwear"].map((k) => byPrice(k)[n]));
    if (fits.every((fit) => fit.every(Boolean) && fit.reduce((t, c) => t + c.price, 0) <= cap)) {
      ai = { ...(ai || {}), picks: fits.flatMap((fit, n) => fit.map((c) => ({ id: c.id, label: c.name, why: "", side: n + 1 }))) };
      ai.hook ||= topic; ai.subhook ||= ""; ai.caption ||= topic; ai.hashtags ||= ["mensfashion", "budgetfashion", "outfitideas"];
      problem = null;
      console.log("  versus: repaired both fits to fit the budget");
    }
  }
  // only the hook is still wrong: use the topic as the hook rather than drop the reel
  if (problem && ai?.hook && hookProblem(ai.hook, topic) && !validate({ ...ai, hook: topic }, byId, cap, need, format, topic)) {
    ai.hook = topic;
    problem = null;
  }
  if (problem) throw new Error(`couldn't plan "${topic}": ${problem}`);

  const items = [];
  for (const p of ai.picks.slice(0, format === "versus" ? 6 : format === "guess" || format === "drop" ? 4 : MAX_FINDS)) {
    const c = byId.get(p.id);
    try {
      const image = await ensureImage(c);
      items.push({
        catalogId: c.id, name: safeLabel(p.label, c.title), why: p.why, store: c.store, price: c.price, image, url: c.url, productTitle: c.title, type: c.type,
        category: c.category, sizesInStock: c.sizesInStock, ...(c.mrp && c.mrp > c.price ? { mrp: c.mrp } : {}),
        ...(c.wasPrice ? { wasPrice: c.wasPrice, wasDate: c.wasDate, dropPct: c.dropPct } : {}),
      });
    } catch (e) {
      console.log(`  skipped ${c.id}: ${e.message}`);
    }
  }
  if (items.length < need) throw new Error(`only ${items.length} product photos downloaded for "${topic}"`);

  let id = slugify(topic) || "finds";
  while (fs.existsSync(path.join(paths.looks, `${id}.json`))) id = id.replace(/(-\d+)?$/, (m) => `-${(Number(m.slice(1)) || 1) + 1}`);
  const stores = [...new Set(items.map((i) => i.store))];
  const look = {
    id,
    kind: format,
    format,
    source: "catalog",
    status: "ready",
    occasion: topic,
    type: types,
    budget: cap, // per-item cap
    hook: ai.hook,
    subhook: ai.subhook,
    ...(format === "versus" ? { sides: (ai.sides?.length === 2 && ai.sides.every((s) => s && String(s).split(/\s+/).length <= 3) ? ai.sides.map(String) : ["Fit 1", "Fit 2"]) } : {}),
    ...(() => {
      const dm = readStrategy().dm || {};
      const kw = (dm.keyword || "LINK").toUpperCase();
      if (dm.enabled) return { dmKeyword: kw, cta: format === "versus" ? `Vote 1 or 2 · comment ${kw} to get the fits` : format === "guess" ? `Guessed right? Comment ${kw} to get them` : priceDisplay === "dm-only" ? `Comment ${kw} for prices + links` : `Comment ${kw}, we'll DM them all` };
      return { cta: format === "guess" ? "How many did you guess right? 👇" : `Links in bio · ${stores.join(" & ")}` };
    })(),
    caption: ai.caption,
    hashtags: (() => {
      const tags = ai.hashtags.map((h) => h.replace(/^#/, "").replace(/\s+/g, ""));
      const broad = ["mensfashion", "menswear", "budgetfashion"];
      if (hashtagStyle === "none") return [];
      if (hashtagStyle === "niche-3") return tags.filter((t) => !broad.includes(t.toLowerCase())).slice(0, 3);
      return tags.slice(0, 5);
    })(),
    hookStyle,
    hashtagStyle,
    voiceover,
    priceDisplay,
    mode: "board",
    fitImages: [],
    pricesCheckedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    items,
  };
  fs.mkdirSync(paths.looks, { recursive: true });
  fs.writeFileSync(path.join(paths.looks, `${id}.json`), JSON.stringify(look, null, 2) + "\n");
  markUsed(items.map((i) => i.catalogId));
  return look;
}
