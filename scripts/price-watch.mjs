// After posting: posted reels can't be edited, but store prices change (sales end, sizes sell out).
// For every reel posted in the last 14 days, re-check each product live; if a price went up or an item
// sold out, log it in data/learning/price-watch.json. Posting a public "price update" comment on the reel
// is OFF unless Paras opts in (repo variable PRICE_WATCH_COMMENT=1). The site/feed already hide such looks (scripts/site.mjs staleLook)
// and DMs quote live prices (scripts/dm.mjs). Weekly review reads the log.
import fs from "node:fs";
import path from "node:path";
import { paths } from "./lib/env.mjs";
import { liveProduct } from "./lib/shopify.mjs";

const token = (process.env.IG_ACCESS_TOKEN || "").trim();
const igLogin = /^IG/.test(token);
const API = process.env.IG_API_BASE || (igLogin ? "https://graph.instagram.com/v23.0" : "https://graph.facebook.com/v23.0");
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
const logFile = path.join(paths.root, "data", "learning", "price-watch.json");
const posted = readJson(path.join(paths.root, "data", "learning", "posted.json"), {});
const log = readJson(logFile, {});
const since = Date.now() - 14 * 864e5;
const dry = process.argv.includes("--dry") || !token || process.env.PRICE_WATCH_COMMENT !== "1";

for (const [id, p] of Object.entries(posted)) {
  const mediaId = p.instagram?.id;
  if (!mediaId || Date.parse(p.instagram.at) < since) continue;
  const look = readJson(path.join(paths.looks, `${id}.json`), null);
  if (!look?.items?.length) continue;
  const changes = [];
  let failed = 0;
  for (const it of look.items) {
    if (!it.url || !/\/products\//.test(it.url)) continue;
    try {
      const live = await liveProduct(it.url);
      if (!live.sizesInStock) changes.push({ name: it.name, was: it.price, now: null });
      else if (live.price && live.price > it.price) changes.push({ name: it.name, was: it.price, now: live.price });
    } catch (e) {
      failed++;
      console.log(`  ${id}: couldn't check ${it.url} (${e.message})`);
    }
  }
  const key = JSON.stringify(changes.map((c) => [c.name, c.now]));
  const entry = (log[id] ||= { comments: [] });
  entry.checkedAt = new Date().toISOString();
  entry.changes = changes;
  // keep a history (first time each distinct set of changes was seen) so the weekly review can see
  // price swings even after they recover; capped so the file stays small
  const hist = (entry.history ||= []);
  if (changes.length && hist.at(-1)?.key !== key) hist.push({ at: entry.checkedAt, key, changes });
  else if (!changes.length && !failed && hist.length && hist.at(-1).key !== "[]") hist.push({ at: entry.checkedAt, key: "[]", changes: [] });
  if (hist.length > 20) hist.splice(0, hist.length - 20);
  if (!changes.length || entry.lastKey === key) continue;
  const day = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const text = [`Price update ${day}: the store changed these since this reel 👇`, ...changes.map((c) => `• ${c.name}: ${c.now ? `now ${inr(c.now)} (was ${inr(c.was)})` : "sold out"}`), "Comment LINK and the DM shows today's prices."].join("\n").slice(0, 2000);
  console.log(`${id}: ${changes.length} change(s)${dry ? " (logged only, no comment)" : ""}\n${text}`);
  if (dry) continue;
  try {
    const u = new URL(`${API}/${mediaId}/comments`);
    u.searchParams.set("access_token", token);
    const res = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
    entry.comments.push({ id: data.id, at: new Date().toISOString(), text });
    entry.lastKey = key;
  } catch (e) {
    console.log(`  ${id}: couldn't comment (${e.message})`);
    entry.error = e.message;
  }
}
fs.writeFileSync(logFile, JSON.stringify(log, null, 2) + "\n");
