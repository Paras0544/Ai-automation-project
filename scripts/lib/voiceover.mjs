// Optional AI voiceover for product reels (experiment "voiceover": on/off in data/strategy.json).
// One free Gemini TTS call per reel reads the hook, each product's short name + price and the CTA;
// the audio is cut at the pauses into one clip per scene and placed on that scene (never earlier,
// never overlapping the previous clip). Music is ducked under the voice in ProductReel.
// If TTS fails (quota, no model), the reel renders without voice and is logged as voiceover "off",
// so the A/B numbers stay honest.
import fs from "node:fs";
import path from "node:path";
import { speakSegments } from "./gemini.mjs";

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
    look.kind === "guess" ? `Number ${i + 1}. Guess?` : `${short(it.name)}, ${priceWords(it.price)}.`,
  );
  const end = look.dmKeyword ? `Comment ${look.dmKeyword} for every link.` : look.kind === "guess" ? "How many did you get right?" : "Links in bio.";
  return [sayHook(look.hook), ...items, end];
}

// scene start times in seconds (must match src/ProductReel.tsx productTiming)
export function sceneStarts(look, t = PRODUCT_TIMING) {
  const per = look.kind === "guess" ? t.perGuess : look.kind === "steal" ? t.perSteal : t.per;
  return [0, ...look.items.map((_, i) => t.hook + i * per), t.hook + look.items.length * per];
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
  const clips = process.env.MOCK_AI === "1" ? mockClips(lines) : await speakSegments(lines, { voice: process.env.WP_VOICE || "Puck" });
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

