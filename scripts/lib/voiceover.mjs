// Optional AI voiceover for product reels (experiment "voiceover": on/off in data/strategy.json).
// One free Gemini TTS call per reel reads the hook, each product's short name + price and the CTA;
// the audio is cut at the pauses into one clip per scene and placed on that scene (never earlier,
// never overlapping the previous clip). Music is ducked under the voice in ProductReel.
// If TTS fails (quota, no model), the reel renders without voice and is logged as voiceover "off",
// so the A/B numbers stay honest.
import fs from "node:fs";
import path from "node:path";
import { speak } from "./gemini.mjs";

// copy of productTiming in src/ProductReel.tsx (keep in sync)
export const PRODUCT_TIMING = { hook: 1.7, per: 1.9, perGuess: 2.7, perSteal: 2.0, grid: 3.4 };

// how Indians say prices out loud: 1299 -> "twelve ninety nine", 999 -> "nine ninety nine"
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const two = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : ""));
export function priceWords(p) {
  p = Math.round(p);
  if (p < 100) return `${two(p)} rupees`;
  if (p < 1000) return `${ONES[Math.floor(p / 100)]} ${p % 100 ? two(p % 100) : "hundred"}`;
  if (p < 10000) {
    const hi = Math.floor(p / 100), lo = p % 100;
    if (lo === 0 && hi % 10 === 0) return `${ONES[hi / 10]} thousand`;
    return `${two(hi)} ${lo === 0 ? "hundred" : lo < 10 ? "oh " + ONES[lo] : two(lo)}`;
  }
  return `${p} rupees`;
}

const short = (s, n = 4) => String(s || "").replace(/^men'?s?\s+/i, "").replace(/[|()].*$/, "").split(/\s+/).slice(0, n).join(" ");
const sayHook = (h) => String(h || "").replace(/₹\s?([\d,]+)/g, (_, d) => priceWords(Number(d.replace(/,/g, "")))).replace(/POV:/i, "P.O.V.").replace(/[^\p{L}\p{N}\s,.?!'-]/gu, "").trim();

// the lines, one per scene (hook, each item, grid)
export function voiceLines(look) {
  const items = look.items.map((it, i) =>
    look.kind === "guess" ? `Number ${ONES[i + 1]}, guess?` : `${short(it.name)}, ${priceWords(it.price)}.`,
  );
  const end = look.dmKeyword ? `Comment ${look.dmKeyword} for every link.` : look.kind === "guess" ? "How many did you get right?" : "Links in bio.";
  return [sayHook(look.hook), ...items, end];
}

// scene start times in seconds (must match src/ProductReel.tsx productTiming)
export function sceneStarts(look, t = PRODUCT_TIMING) {
  const per = look.kind === "guess" ? t.perGuess : look.kind === "steal" ? t.perSteal : t.per;
  return [0, ...look.items.map((_, i) => t.hook + i * per), t.hook + look.items.length * per];
}

// One TTS call for all lines (free quota is small), then cut at the N-1 longest pauses: the blank line
// between lines gives a clearly longer pause than any pause inside a line. (Gemini's own split by word
// position gave an 8 s hook and empty clips in the first cloud preview, 29 Nov 2026.)
export function splitAtLongestPauses(pcm, rate, lines) {
  const n = Math.floor(pcm.length / 2);
  const win = Math.floor(rate / 100); // 10 ms
  const loud = [];
  for (let s = 0; s + win <= n; s += win) { let m = 0; for (let j = s; j < s + win; j++) m = Math.max(m, Math.abs(pcm.readInt16LE(j * 2))); loud.push(m); }
  const thr = Math.max(...loud) * 0.04;
  let first = loud.findIndex((v) => v >= thr), last = loud.length - 1;
  while (last > 0 && loud[last] < thr) last--;
  const runs = [];
  for (let i = first; i <= last; i++) {
    if (loud[i] >= thr) continue;
    let j = i; while (j <= last && loud[j] < thr) j++;
    runs.push({ len: j - i, mid: Math.floor((i + j) / 2), a: i, b: j });
    i = j;
  }
  const cuts = runs.sort((x, y) => y.len - x.len).slice(0, lines.length - 1).sort((x, y) => x.mid - y.mid);
  if (cuts.length < lines.length - 1) throw new Error("not enough pauses to split the voiceover");
  const bounds = [[first, cuts[0]?.a ?? last + 1]];
  for (let k = 0; k < cuts.length; k++) bounds.push([cuts[k].b, cuts[k + 1]?.a ?? last + 1]);
  return lines.map((text, k) => {
    const clip = pcm.subarray(Math.max(0, bounds[k][0] - 3) * win * 2, Math.min(n, bounds[k][1] + 3) * win * 2);
    return { text, seconds: clip.length / 2 / rate, wav: wavHeader(clip, rate) };
  });
}

// silent stand-in for MOCK_AI runs (about 0.32 s per word, short pause between lines)
function mockClips(lines, rate = 24000) {
  const parts = lines.map((l) => Buffer.alloc(2 * Math.round(rate * 0.32 * l.split(/\s+/).length)));
  return lines.map((text, k) => ({ text, seconds: parts[k].length / 2 / rate, wav: wavHeader(parts[k], rate) }));
}
function wavHeader(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// Writes public/vo/<id>-<k>.wav and returns [{ src, from }] (seconds), or null on failure.
export async function buildVoiceover(look, publicDir) {
  const t = PRODUCT_TIMING;
  const per = look.kind === "guess" ? t.perGuess : look.kind === "steal" ? t.perSteal : t.per;
  const totalSeconds = t.hook + look.items.length * per + t.grid;
  const lines = voiceLines(look);
  let clips;
  if (process.env.MOCK_AI === "1") clips = mockClips(lines);
  else {
    const a = await speak(lines.join("\n\n"), { voice: process.env.WP_VOICE || "Puck" });
    clips = splitAtLongestPauses(a.pcm, a.rate, lines);
  }
  // sanity: every line must have plausible length (~0.2-0.7 s per word), else don't use a garbled voiceover
  const bad = clips.find((c) => { const w = c.text.split(/\s+/).length; return c.seconds < 0.15 * w || c.seconds > 0.9 * w + 0.8; });
  if (bad) throw new Error(`voice split looks wrong ("${bad.text}" got ${bad.seconds.toFixed(2)} s)`);
  const starts = sceneStarts(look, t);
  const dir = path.join(publicDir, "vo");
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  let free = 0.15;
  clips.forEach((c, k) => {
    const from = Math.max(starts[k] + (k ? 0.15 : 0.1), free);
    if (from + c.seconds > totalSeconds - 0.2) return; // no room left: skip the line rather than cut it mid-word
    const name = `vo/${look.id}-${k}.wav`;
    fs.writeFileSync(path.join(publicDir, name), c.wav);
    out.push({ src: name, from: Number(from.toFixed(2)), seconds: Number(c.seconds.toFixed(2)), text: c.text });
    free = from + c.seconds + 0.1;
  });
  return out.length >= 2 ? out : null;
}

