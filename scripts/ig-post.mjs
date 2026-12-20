// Posts the next unposted reel to Instagram (Instagram API with Instagram Login: no Facebook Page needed).
// Needs IG_ACCESS_TOKEN (from Meta app dashboard → Instagram → API setup → Generate token).
// Runs in the daily cloud workflow: IG_POSTS_PER_RUN (default 1). Records posts in data/learning/posted.json.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { paths } from "./lib/env.mjs";
import { liveProduct } from "./lib/shopify.mjs";
import { styleOf } from "./lib/style.mjs";

// Right before posting: every product must still be in stock at exactly the price the reel shows.
// A piece the style guide has since marked "out" (weekly refresh) never goes out either: the reel was made under
// older rules (20 Dec 2026: a Batmobile-print sweatshirt waited in the queue after character prints were ruled out).
export function nowOutOfStyle(look) {
  const it = (look.items || []).find((i) => styleOf({ title: i.productTitle || "", name: i.name, category: i.category }).verdict === "out");
  return it ? `${it.name} is off-style now (${styleOf({ title: it.productTitle || "", name: it.name, category: it.category }).why})` : null;
}

async function stillAccurate(look) {
  const offStyle = nowOutOfStyle(look);
  if (offStyle) return offStyle;
  for (const it of look.items) {
    try {
      const live = await liveProduct(it.url);
      if (!live.inStock) return `${it.name} is sold out in most sizes`;
      if (live.price !== it.price) return `${it.name} now costs ₹${live.price} (reel says ₹${it.price})`;
    } catch (e) {
      return `couldn't re-check ${it.name} (${e.message})`;
    }
  }
  return null;
}

const token = (process.env.IG_ACCESS_TOKEN || "").trim();
// Instagram-login tokens start with "IG" and use graph.instagram.com + /me.
// Facebook / system-user tokens (Unified login) use graph.facebook.com + the IG account id.
const igLogin = /^IG/.test(token);
const API = process.env.IG_API_BASE || (igLogin ? "https://graph.instagram.com/v23.0" : "https://graph.facebook.com/v23.0");
const RUPLOAD = process.env.IG_RUPLOAD_BASE || "https://rupload.facebook.com/ig-api-upload/v23.0";
let igUser = process.env.IG_USER_ID || (igLogin ? "me" : "");

// find the Instagram account id for a Facebook-style token
async function resolveUser() {
  if (igUser) return igUser;
  const tries = [
    async () => (await ig("GET", `${API}/me/accounts`, { fields: "instagram_business_account" })).data?.find((p) => p.instagram_business_account)?.instagram_business_account.id,
    async () => {
      const biz = (await ig("GET", `${API}/me/businesses`, {})).data || [];
      for (const b of biz) {
        const a = (await ig("GET", `${API}/${b.id}/owned_instagram_accounts`, { fields: "id,username" })).data?.[0]
          || (await ig("GET", `${API}/${b.id}/instagram_business_accounts`, { fields: "id,username" })).data?.[0];
        if (a) return a.id;
      }
    },
  ];
  for (const t of tries) {
    try { const id = await t(); if (id) return (igUser = id); } catch {}
  }
  throw new Error("couldn't find the Instagram account id: set IG_USER_ID secret");
}
const perRun = Number(process.env.IG_POSTS_PER_RUN ?? 1);
const postedFile = path.join(paths.root, "data", "learning", "posted.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ig(method, url, params) {
  const u = new URL(url);
  const opts = { method };
  if (method === "GET") {
    for (const [k, v] of Object.entries({ ...params, access_token: token })) u.searchParams.set(k, v);
  } else {
    opts.body = new URLSearchParams({ ...params, access_token: token });
  }
  const res = await fetch(u, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Instagram ${res.status}: ${data.error?.message || JSON.stringify(data)}`);
  return data;
}

// Ramp guard (account safety): however many triggers fire (a late GitHub cron plus a backup dispatch),
// never post more than the ramp allows per IST day, and keep posts at least MIN_GAP_H apart.
const RAMP = [["2026-12-12", 3], ["2026-12-05", 2], ["0000", 1]];
const MIN_GAP_H = 3;
// no posts in the dead of night (IST): 2 Dec 2026 a GitHub cron 18 h late posted a reel at 03:40 IST, when the
// audience is asleep and the first-hour signals Instagram ranks on are weakest. The reel waits for the next run.
const QUIET_IST = [0, 8]; // [from, to) hours
export function rampAllowance(posted, strategy = {}, now = new Date()) {
  const istDay = (t) => new Date(Date.parse(t) + 5.5 * 36e5).toISOString().slice(0, 10);
  const today = istDay(now.toISOString());
  const times = Object.values(posted).map((p) => p?.instagram?.at).filter(Boolean);
  const cap = strategy.rampPaused ? 1 : RAMP.find(([from]) => today >= from)[1];
  const todayCount = times.filter((t) => istDay(t) === today).length;
  const gapH = times.length ? (now - Math.max(...times.map(Date.parse))) / 36e5 : Infinity;
  const istHour = new Date(now.getTime() + 5.5 * 36e5).getUTCHours();
  const quiet = istHour >= QUIET_IST[0] && istHour < QUIET_IST[1];
  const left = gapH < MIN_GAP_H || quiet ? 0 : Math.max(0, cap - todayCount);
  return { left, cap, todayCount, gapH, quiet };
}

export async function postNext() {
  if (!token) return console.log("Instagram: no IG_ACCESS_TOKEN set, skipping auto-post.");
  const posted = fs.existsSync(postedFile) ? JSON.parse(fs.readFileSync(postedFile, "utf8")) : {};
  let strategy = {};
  try { strategy = JSON.parse(fs.readFileSync(path.join(paths.root, "data", "strategy.json"), "utf8")); } catch {}
  const ramp = rampAllowance(posted, strategy);
  if (!ramp.left && process.env.IG_IGNORE_RAMP !== "1") {
    if (ramp.quiet) return console.log(`Instagram: quiet hours (${QUIET_IST[0]}:00-${QUIET_IST[1]}:00 IST), not posting now; the reel waits for the next run.`);
    return console.log(`Instagram: ramp guard: ${ramp.todayCount}/${ramp.cap} posted today (IST), last ${ramp.gapH.toFixed(1)} h ago (min ${MIN_GAP_H} h). Not posting.`);
  }
  const queue = fs
    .readdirSync(paths.looks)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(paths.looks, f), "utf8")))
    // only the single-category "finds" reels go to Instagram; old full-outfit looks stay on the site only
    .filter((l) => l.videoUrl && l.kind && l.kind !== "outfit" && !l.retired && l.qc?.pass !== false && !posted[l.id]?.instagram)
    // newest first: fresher prices
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
  if (!queue.length) return console.log("Instagram: nothing new to post.");
  let user;
  try { user = await resolveUser(); } catch (e) { console.log(`✗ Instagram: ${e.message}`); process.exitCode = 1; return; }

  let done = 0;
  for (const look of queue) {
    if (done >= perRun || (done >= ramp.left && process.env.IG_IGNORE_RAMP !== "1")) break;
    const problem = await stillAccurate(look);
    if (problem) {
      // never post a reel with a wrong price or a sold-out product; retire it
      console.log(`- skipping ${look.id}: ${problem}`);
      const f = path.join(paths.looks, `${look.id}.json`);
      const fresh = JSON.parse(fs.readFileSync(f, "utf8"));
      fresh.retired = `inaccurate ${new Date().toISOString().slice(0, 10)}: ${problem}`;
      fs.writeFileSync(f, JSON.stringify(fresh, null, 2));
      continue;
    }
    try {
      // 1) download the video (hosted on the GitHub release)
      const res = await fetch(look.videoUrl);
      if (!res.ok) throw new Error(`couldn't download video (${res.status})`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const caption = (look.postCaption || `${look.hook}\n\nShop every piece: link in bio.\n#affiliate`).slice(0, 2200);
      // 2) create a resumable reel container, upload bytes to Meta
      const c = await ig("POST", `${API}/${user}/media`, {
        media_type: "REELS",
        upload_type: "resumable",
        caption,
        share_to_feed: "true",
        // thumbnail: the frame chosen at render time (all products + prices), not Instagram's random first frame
        ...(look.thumbSeconds ?? look.coverSeconds ? { thumb_offset: String(Math.round((look.thumbSeconds ?? look.coverSeconds) * 1000)) } : {}),
      });
      const up = await fetch(`${RUPLOAD}/${c.id}`, {
        method: "POST",
        headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(bytes.length) },
        body: bytes,
      });
      if (!up.ok) throw new Error(`upload failed (${up.status}): ${(await up.text()).slice(0, 200)}`);
      // 3) wait for Instagram to process, then publish
      let status = "IN_PROGRESS";
      for (let i = 0; i < 40 && status !== "FINISHED"; i++) {
        await sleep(i ? 15000 : 5000);
        status = (await ig("GET", `${API}/${c.id}`, { fields: "status_code" })).status_code;
        if (status === "ERROR" || status === "EXPIRED") throw new Error(`Instagram couldn't process the video (${status})`);
      }
      if (status !== "FINISHED") throw new Error("Instagram processing timed out");
      const pub = await ig("POST", `${API}/${user}/media_publish`, { creation_id: c.id });
      posted[look.id] = { ...(posted[look.id] || {}), instagram: { id: pub.id, at: new Date().toISOString() } };
      fs.mkdirSync(path.dirname(postedFile), { recursive: true });
      fs.writeFileSync(postedFile, JSON.stringify(posted, null, 2));
      console.log(`✓ Instagram: posted ${look.id} (${pub.id})`);
      done++;
    } catch (e) {
      console.log(`✗ Instagram: ${look.id}: ${e.message}`);
      process.exitCode = 1;
      break;
    }
  }
}

// keep the 60-day token alive; prints the new token only to a file for the workflow to store as a secret
export async function refreshToken() {
  if (!token || !igLogin) return; // Facebook/system-user tokens don't use this refresh
  try {
    const d = await ig("GET", `${API.replace(/\/v[\d.]+$/, "")}/refresh_access_token`, { grant_type: "ig_refresh_token" });
    if (d.access_token) fs.writeFileSync(path.join(os.tmpdir(), "ig_token"), d.access_token);
    console.log("Instagram token refreshed (valid ~60 days).");
  } catch (e) {
    console.log(`(token refresh skipped: ${e.message.split("\n")[0]})`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  if (process.argv[2] === "refresh") await refreshToken();
  else if (process.argv[2] === "check") {
    // read-only: confirms the token works and which account it posts to
    if (!token) { console.log("✗ no IG_ACCESS_TOKEN"); process.exit(1); }
    try {
      const user = await resolveUser();
      const me = await ig("GET", `${API}/${user}`, { fields: "id,username" });
      const lim = await ig("GET", `${API}/${user}/content_publishing_limit`, { fields: "quota_usage,config" }).catch((e) => ({ err: e.message }));
      console.log(`✓ token works (${igLogin ? "Instagram login" : "Facebook/system-user"} token) → @${me.username} (${me.id})`);
      console.log("publishing limit:", JSON.stringify(lim));
    } catch (e) { console.log(`✗ ${e.message}`); process.exit(1); }
  }
  else await postNext();
}
