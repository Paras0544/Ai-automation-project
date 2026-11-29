// Second page ("Bit"): make N tool-list reels end to end, without posting.
//   node scripts/tools/make.mjs 3            -> data/tools/reels/<id>.json + public/tools/<id>/*.wav
// Steps: GitHub search (fresh, maintained, open-licensed repos) -> Gemini picks 5 and writes lines ONLY from
// each repo's own README -> checks -> Gemini TTS per segment (exact timings + mouth movement).
// MOCK_AI=1 skips Gemini (silent placeholder audio) for local render tests.
import fs from "node:fs";
import path from "node:path";
import { generateJson, speakSegments } from "../lib/gemini.mjs";

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "../..");
const ch = JSON.parse(fs.readFileSync(path.join(root, "data/tools/channel.json"), "utf8"));
const usedFile = path.join(root, "data/tools/used.json");
const used = fs.existsSync(usedFile) ? JSON.parse(fs.readFileSync(usedFile, "utf8")) : {};
const reelsDir = path.join(root, "data/tools/reels");
fs.mkdirSync(reelsDir, { recursive: true });
const FPS = 30;
const MOCK = process.env.MOCK_AI === "1";
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);

async function gh(p, accept = "application/vnd.github+json") {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const r = await fetch(`https://api.github.com${p}`, { headers: { Accept: accept, "User-Agent": "bit-tools", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!r.ok) throw new Error(`GitHub ${r.status} ${p}`);
  return accept.includes("raw") ? r.text() : r.json();
}

const clean = (md) => md.replace(/<[^>]+>/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/```[\s\S]*?```/g, " ").replace(/[#>*_`|-]{2,}/g, " ").replace(/\s+/g, " ").trim();

// fresh, maintained, licensed, not used in the last 120 days
async function candidates(theme) {
  const q = `${theme.q} stars:>150 pushed:>${daysAgo(45)} archived:false`;
  const res = await gh(`/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=40`);
  const recentCut = daysAgo(120);
  const list = res.items
    .filter((r) => r.license && r.license.spdx_id !== "NOASSERTION" && !r.fork && r.description)
    .filter((r) => !used[r.full_name] || used[r.full_name] < recentCut)
    .slice(0, 14);
  const out = [];
  for (const r of list) {
    let readme = "";
    try { readme = clean(await gh(`/repos/${r.full_name}/readme`, "application/vnd.github.raw")).slice(0, 1800); } catch {}
    if (readme.length < 200) continue;
    out.push({ repo: r.full_name, name: r.name, description: r.description, stars: r.stargazers_count, license: r.license.spdx_id, url: r.html_url, homepage: r.homepage || "", topics: r.topics || [], readme });
  }
  return out;
}

const SCHEMA = {
  type: "object",
  properties: {
    hook: { type: "string" },
    hookVoice: { type: "string" },
    picks: { type: "array", items: { type: "object", properties: { repo: { type: "string" }, title: { type: "string" }, line: { type: "string" }, voice: { type: "string" } }, required: ["repo", "title", "line", "voice"] } },
    caption: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } },
  },
  required: ["hook", "hookVoice", "picks", "caption", "hashtags"],
};

async function plan(theme, cands) {
  if (MOCK) {
    const picks = cands.slice(0, ch.items).map((c) => ({ repo: c.repo, title: c.name, line: c.description.split(" ").slice(0, 10).join(" "), voice: c.description }));
    return { hook: `${ch.items} free tools for ${theme.id}`, hookVoice: `Here are ${ch.items} free tools you need.`, picks, caption: theme.angle, hashtags: ["ai", "coding"] };
  }
  const list = cands.map((c, i) => `#${i + 1} ${c.repo} | ★${c.stars} | ${c.license}\nDESCRIPTION: ${c.description}\nREADME: ${c.readme}`).join("\n\n");
  const prompt = `You write a 30-second Instagram reel for "${ch.name}", a faceless page about free AI & developer tools (audience: developers, students, creators worldwide; English).
Theme: ${theme.angle}.
Pick the ${ch.items} most useful, impressive tools from the list (each must clearly fit the theme). Order them so the strongest is #1 and a surprising one is last.
Rules (accuracy is everything, tech audiences call out mistakes):
- Describe each tool ONLY with facts in its own DESCRIPTION/README below. No invented features, numbers, comparisons or company claims.
- "title": the tool's name as people say it (2-4 words max).
- "line": on-screen text, max 10 words, what it does for the viewer.
- "voice": spoken, 9-14 words, natural and punchy like a friend talking, starts with the tool name. No filler ("delivers", "provides", "offers").
- "hook": on-screen, max 8 words, specific and curiosity-driven (e.g. "${ch.items} free tools that replace paid AI apps"). No fake urgency, no "illegal", no lies.
- "hookVoice": spoken version of the hook, max 11 words.
- "caption": 2-3 short lines + "Comment ${ch.keyword} and I'll DM you all ${ch.items} links."
- "hashtags": 6-10 relevant, no #.
- "repo" must be copied exactly from the list.

TOOLS:
${list}`;
  return generateJson(prompt, SCHEMA);
}

const words = (s) => s.trim().split(/\s+/).length;
function check(p, cands) {
  const byRepo = new Map(cands.map((c) => [c.repo, c]));
  const problems = [];
  if (!p.picks || p.picks.length !== ch.items) problems.push(`needs exactly ${ch.items} picks`);
  if (new Set(p.picks.map((x) => x.repo)).size !== p.picks.length) problems.push("duplicate tool");
  for (const x of p.picks || []) {
    if (!byRepo.has(x.repo)) problems.push(`unknown repo ${x.repo}`);
    if (words(x.line) > 12) problems.push(`line too long: ${x.title}`);
    if (words(x.voice) > 17) problems.push(`voice too long: ${x.title}`);
  }
  if (words(p.hook) > 10) problems.push("hook too long");
  if (words(p.hookVoice || "") > 14) problems.push("hookVoice too long");
  return problems;
}

async function voiceAll(id, segs) {
  const dir = path.join(root, "public/tools", id);
  fs.mkdirSync(dir, { recursive: true });
  if (MOCK) {
    return segs.map((text) => {
      const seconds = Math.max(1.6, words(text) * 0.36);
      return { text, audio: null, seconds: +seconds.toFixed(2), rms: Array.from({ length: Math.ceil(seconds * FPS) }, (_, f) => +(0.5 + 0.5 * Math.sin(f / 2)).toFixed(2)) };
    });
  }
  const clips = await speakSegments(segs, { voice: ch.voice, fps: FPS });
  return clips.map((c, i) => {
    fs.writeFileSync(path.join(dir, `seg-${i}.wav`), c.wav);
    return { text: c.text, audio: `tools/${id}/seg-${i}.wav`, seconds: +c.seconds.toFixed(2), rms: c.rms };
  });
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);

export async function makeOne(theme) {
  console.log(`\n=== ${theme.id}: ${theme.angle} ===`);
  const cands = await candidates(theme);
  if (cands.length < ch.items + 2) throw new Error(`only ${cands.length} fresh repos for ${theme.id}`);
  let p, problems = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    p = await plan(theme, cands);
    problems = check(p, cands);
    if (!problems.length) break;
    console.log(`  retry: ${problems.join("; ")}`);
  }
  if (problems.length) throw new Error(`couldn't plan ${theme.id}: ${problems.join("; ")}`);
  const byRepo = new Map(cands.map((c) => [c.repo, c]));
  const id = `${today}-${slug(p.hook)}`;
  const segs = [p.hookVoice, ...p.picks.map((x, i) => `${["One", "Two", "Three", "Four", "Five", "Six"][i]}. ${x.voice}`), `Comment ${ch.keyword} and I'll send you all ${ch.items} links.`];
  const voice = await voiceAll(id, segs);
  const reel = {
    id, theme: theme.id, made: today, channel: { name: ch.name, handle: ch.handle, keyword: ch.keyword },
    hook: p.hook, caption: `${p.caption}\n\n${p.hashtags.map((h) => "#" + h.replace(/^#/, "")).join(" ")}`,
    items: p.picks.map((x) => {
      const c = byRepo.get(x.repo);
      return { repo: c.repo, title: x.title, line: x.line, stars: c.stars, license: c.license, url: c.url, homepage: c.homepage, card: process.env.TOOLS_NO_CARDS ? null : `https://opengraph.githubassets.com/${id}/${c.repo}` };
    }),
    segments: voice,
  };
  fs.writeFileSync(path.join(reelsDir, `${id}.json`), JSON.stringify(reel, null, 2));
  for (const x of reel.items) used[x.repo] = today;
  fs.writeFileSync(usedFile, JSON.stringify(used, null, 2));
  console.log(`✓ ${id}: ${reel.items.map((x) => x.title).join(", ")} (${voice.reduce((t, s) => t + s.seconds, 0).toFixed(1)}s)`);
  return reel;
}

if (process.argv[1] && process.argv[1].endsWith("make.mjs")) {
  const n = Number(process.argv[2] || 1);
  const only = process.argv[3];
  const themes = only ? ch.themes.filter((t) => t.id === only) : [...ch.themes].sort(() => Math.random() - 0.5);
  let made = 0;
  for (const t of themes) {
    if (made >= n) break;
    try { await makeOne(t); made++; } catch (e) { console.log(`- skipped ${t.id}: ${e.message}`); if (/quota|RESOURCE_EXHAUSTED/i.test(e.message)) break; }
  }
  console.log(`\nMade ${made} reel(s).`);
}
