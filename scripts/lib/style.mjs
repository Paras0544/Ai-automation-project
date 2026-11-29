// Style guide: is this product something an 18-28 Indian guy would actually buy right now?
// Rules live in data/style.json (refreshed by the weekly review), so taste can change without code changes.
import fs from "node:fs";
import path from "node:path";

const file = path.join(path.dirname(new URL(import.meta.url).pathname), "../../data/style.json");
let cache;
export const styleRules = () => (cache ||= JSON.parse(fs.readFileSync(file, "utf8")));

const text = (c) => `${c.title || ""} ${c.name || ""} ${c.type || ""}`.toLowerCase().replace(/-/g, " ");
const hits = (t, words = []) => words.filter((w) => t.includes(w.toLowerCase().replace(/-/g, " ")));

// { verdict: "out" | "in" | "core", score, why }
export function styleOf(c) {
  const r = styleRules();
  const t = text(c);
  const cat = c.category || (/jean|chino|trouser|pant|cargo|jogger|short/.test(t) ? "bottom" : /sneaker|loafer|shoe|boot|derby|sandal|slide/.test(t) ? "footwear" : "top");
  const out = [...hits(t, r.out.any), ...hits(t, r.out[cat])];
  if (out.length) return { verdict: "out", score: 0, why: out.join(", ") };
  const inn = [...new Set([...hits(t, r.in.any), ...hits(t, r.in[cat])])];
  const demoted = [...hits(t, r.demote?.any), ...hits(t, r.demote?.[cat])];
  if (demoted.length) return { verdict: "core", score: 0.4, why: `basic (${demoted.join(", ")})` };
  return inn.length ? { verdict: "in", score: Math.min(1, 0.6 + 0.15 * inn.length), why: inn.slice(0, 3).join(", ") } : { verdict: "core", score: 0.4, why: "" };
}

export const isWearable = (c) => styleOf(c).verdict !== "out";

// how well a piece fits a steal-the-look aesthetic ("old money", "streetwear"…): 0 = wrong vibe
export function aestheticFit(c, aesthetic) {
  const a = styleRules().aesthetics?.[String(aesthetic).toLowerCase()];
  if (!a) return 0.5;
  const t = text(c);
  if (hits(t, a.avoid).length) return 0;
  return hits(t, a[c.category] || []).length ? 1 : 0.2;
}

// short version for AI prompts and QC
export function styleBrief() {
  const r = styleRules();
  return `Style guide (${r.updated}): in now — relaxed/straight/wide/pleated bottoms, oversized or boxy tops, knits, textured fabrics, overshirts, clean minimal sneakers, loafers. Never — ${r.out.any.slice(0, 8).join(", ")}, slim/skinny bottoms. Items tagged [in] are on-trend; prefer them, at most 1 in 3 untagged basics.`;
}
