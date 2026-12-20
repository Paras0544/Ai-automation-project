// Posts each new product reel to the Well Priced Telegram channel: cover image + every item with its price and buy link.
// Needs GitHub secrets TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_CHAT_ID (e.g. @wellpricedfit).
// Links carry subid "tg-<look id>" so Cuelinks reports show what Telegram earned separately from Instagram/site.
// Only reels that already passed QC and the live price check (i.e. were posted to Instagram) go out,
// except while Instagram is blocked: then the newest QC-passed reel goes out here alone (see below).
import fs from "node:fs";
import path from "node:path";
import { paths } from "./lib/env.mjs";
import { affiliateUrl, affiliateConfig } from "./lib/affiliate.mjs";
import { liveProduct } from "./lib/shopify.mjs";
import { rampAllowance, nowOutOfStyle } from "./ig-post.mjs";

const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
const chat = (process.env.TELEGRAM_CHAT_ID || "").trim();
const postedFile = path.join(paths.root, "data", "learning", "posted.json");
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
// Telegram's 1,024-char caption limit counts the text AFTER HTML parsing, so long affiliate hrefs don't count.
// Never cut the raw HTML: a cut inside <a href="..."> is an "Unclosed start tag" error (7 Dec 2026: the
// 6-item versus caption failed that way). Drop whole lines from the middle instead, keeping hook and disclosure.
const visibleLen = (html) => html.replace(/<[^>]*>/g, "").replace(/&(lt|gt|amp|quot);/g, "x").length;
function fitCaption(html, limit = 1024) {
  const lines = html.split("\n");
  while (visibleLen(lines.join("\n")) > limit && lines.length > 3) lines.splice(lines.length - 3, 1);
  return lines.join("\n");
}

// One network blip ("fetch failed", 18 Dec 2026) cost that day's only lock-mode post: retry connection errors
// (not API errors) twice with a short wait, and log the underlying cause.
export async function fetchRetry(url, opts, tries = 3) {
  for (let n = 1; ; n++) {
    try { return await fetch(url, opts); } catch (e) {
      const why = `${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ""}`;
      if (n >= tries) throw new Error(why);
      console.log(`  network error (${why}), retry ${n}/${tries - 1}`);
      await new Promise((r) => setTimeout(r, Number(process.env.TG_RETRY_MS || 5000) * n));
    }
  }
}

async function tg(method, body) {
  const url = `${process.env.TELEGRAM_API || "https://api.telegram.org"}/bot${token}/${method}`;
  let res;
  if (body.photoFile) {
    // upload the image itself (Telegram can't fetch GitHub release links, which redirect)
    const form = new FormData();
    for (const [k, v] of Object.entries(body)) if (k !== "photoFile") form.append(k, String(v));
    form.append("photo", new Blob([body.photoFile], { type: "image/jpeg" }), "cover.jpg");
    res = await fetchRetry(url, { method: "POST", body: form });
  } else {
    res = await fetchRetry(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(data.description || `HTTP ${res.status}`);
  return data.result;
}

if (!token || !chat) {
  console.log("Telegram: not set up (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID), skipping.");
} else {
  const cfg = affiliateConfig();
  const posted = fs.existsSync(postedFile) ? JSON.parse(fs.readFileSync(postedFile, "utf8")) : {};
  const perRun = Number(process.env.TG_POSTS_PER_RUN || 2);
  let queue = Object.entries(posted)
    .filter(([, p]) => p.instagram && !p.telegram)
    .sort((a, b) => String(b[1].instagram.at).localeCompare(String(a[1].instagram.at)))
    .slice(0, perRun);
  // Instagram blocked (dm.json accountBlocked, set while the Graph API can't load the account): Telegram stops
  // waiting for Instagram and posts the newest QC-passed reel itself, one per run, so the channel and its
  // links keep working during a lock (6 Dec 2026 weekly review: day 4 of the lock, nothing went out anywhere).
  // Instagram can still post the same reel later; the live price re-check below applies either way.
  const blocked = (() => { try { return JSON.parse(fs.readFileSync(path.join(paths.root, "data", "learning", "dm.json"), "utf8")).accountBlocked?.since; } catch { return null; } })();
  // Same account-safety timing as Instagram (rampAllowance: no posts 00:00-08:00 IST, per-day cap, 3 h gap),
  // counting Telegram-only posts: 11/14/16 Dec 2026 GitHub's late crons put lock-mode posts out at 00:07-05:25 IST.
  let strategy = {};
  try { strategy = JSON.parse(fs.readFileSync(path.join(paths.root, "data", "strategy.json"), "utf8")); } catch {}
  const tgOnly = Object.fromEntries(Object.entries(posted).filter(([, p]) => p.telegram?.id && !p.instagram).map(([k, p]) => [k, { instagram: { at: p.telegram.at } }]));
  const ramp = rampAllowance(tgOnly, strategy);
  if (!queue.length && blocked && process.env.TG_WHEN_IG_BLOCKED !== "0" && !ramp.left) {
    console.log(ramp.quiet ? "Telegram: Instagram blocked and it's quiet hours (00:00-08:00 IST); the reel waits for the next run."
      : `Telegram: Instagram blocked; ramp guard: ${ramp.todayCount}/${ramp.cap} Telegram-only posts today (IST), last ${ramp.gapH.toFixed(1)} h ago. Not posting.`);
  } else if (!queue.length && blocked && process.env.TG_WHEN_IG_BLOCKED !== "0") {
    const fresh = fs.readdirSync(paths.looks).filter((f) => f.endsWith(".json"))
      .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(paths.looks, f), "utf8")); } catch { return null; } })
      .filter((l) => l && l.kind && l.kind !== "outfit" && l.videoUrl && !l.retired && l.qc?.pass === true && !posted[l.id]?.telegram && Date.now() - Date.parse(l.createdAt || 0) < 5 * 864e5)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    queue = fresh.slice(0, 1).map((l) => [l.id]);
    for (const [id] of queue) posted[id] ||= {};
    if (queue.length) console.log(`Telegram: Instagram blocked since ${blocked}, posting ${queue[0][0]} on Telegram only`);
  }
  for (const [id] of queue) {
    const f = path.join(paths.looks, `${id}.json`);
    if (!fs.existsSync(f)) continue;
    const look = JSON.parse(fs.readFileSync(f, "utf8"));
    // same accuracy rule as Instagram: re-check every price now
    let bad = nowOutOfStyle(look);
    if (!bad) for (const it of look.items) {
      try {
        const live = await liveProduct(it.url);
        if (!live.inStock || live.price !== it.price) { bad = `${it.name}: now ${live.inStock ? inr(live.price) : "sold out"}`; break; }
      } catch (e) { bad = `${it.name}: ${e.message}`; break; }
    }
    if (bad) {
      console.log(`- Telegram skip ${id}: ${bad}`);
      posted[id].telegram = { skipped: bad, at: new Date().toISOString() };
      continue;
    }
    const lines = look.items.map((it, n) => `${n + 1}. <a href="${esc(affiliateUrl(it.url, cfg, `tg-${id}`))}">${esc(it.name)}</a>: <b>${inr(it.price)}</b>${it.wasPrice ? ` (was ${inr(it.wasPrice)})` : ""}`);
    let caption = [
      `<b>${esc(look.hook)}</b>`,
      "",
      ...lines,
      "",
      `Prices checked today · ${esc([...new Set(look.items.map((i) => i.store))].join(", "))}`,
      `<i>#affiliate: we may earn a small commission</i>`,
    ].join("\n");
    caption = fitCaption(caption);
    try {
      let photoFile = null;
      const local = path.join(paths.out, `${id}.cover.jpg`);
      if (fs.existsSync(local)) photoFile = fs.readFileSync(local);
      else if (look.coverUrl) {
        const r = await fetchRetry(look.coverUrl).catch(() => null); // follows GitHub's redirect; no cover -> text post
        if (r?.ok) photoFile = Buffer.from(await r.arrayBuffer());
      }
      const msg = photoFile
        ? await tg("sendPhoto", { chat_id: chat, photoFile, caption, parse_mode: "HTML" })
        : await tg("sendMessage", { chat_id: chat, text: caption, parse_mode: "HTML", disable_web_page_preview: true });
      posted[id].telegram = { id: msg.message_id, at: new Date().toISOString() };
      console.log(`✓ Telegram: posted ${id}`);
    } catch (e) {
      console.log(`✗ Telegram ${id}: ${e.message}`);
      process.exitCode = 1;
    }
  }
  fs.writeFileSync(postedFile, JSON.stringify(posted, null, 2) + "\n");
}
