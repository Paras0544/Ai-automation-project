// Minimal Gemini client over REST (no SDK), asking for JSON that matches a schema.
// Set GEMINI_API_KEY in .env. Optional: GEMINI_MODEL (default below), MOCK_AI=1 to skip the API.
import { envFileFound, envFilePath } from "./env.mjs";

const BASE = process.env.GEMINI_BASE || "https://generativelanguage.googleapis.com/v1beta";
export const model = () => process.env.GEMINI_MODEL || "gemini-3.5-flash";

function key() {
  const k = process.env.GEMINI_API_KEY;
  if (!k) {
    throw new Error(
      envFileFound
        ? `Found the .env file but GEMINI_API_KEY is empty. Open it (notepad .env), put your key after GEMINI_API_KEY= and save.`
        : `No .env file at ${envFilePath}\nCreate it in PowerShell:\n  Copy-Item .env.example .env\n  notepad .env\nthen put your key after GEMINI_API_KEY= and save.`,
    );
  }
  return k;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fallback; // a backup model, picked automatically if the main one stays overloaded

// Busy servers (503/500) or a per-minute limit: wait and retry, then try a backup model.
// A daily quota ("quota"/"billing") is not retried.
const exhausted = new Set(); // models whose free daily allowance is used up (this run)
export let lastModel; // the model that answered the most recent generateJson call

// opts.mainOnly: never switch to the backup (lite) model on busy errors (used to re-check a lite QC verdict)

export async function generateJson(prompt, schema, opts = {}) {
  const delays = [5000, 15000, 30000, 60000];
  let lastErr;
  for (let i = 0; i <= delays.length; i++) {
    let m = i >= 2 && fallback && !opts.mainOnly ? fallback : model();
    if (exhausted.has(m)) m = await nextFreeModel().catch(() => m);
    try {
      const out = await callJson(m, prompt, schema, opts);
      lastModel = m;
      return out;
    } catch (e) {
      // network hiccup ("fetch failed", reset): retry like a busy server
      if (!e.status && /fetch failed|ECONNRESET|ETIMEDOUT|socket|network/i.test(e.message + (e.cause?.message || ""))) {
        e.retry = true;
        e.status = "network";
      }
      lastErr = e;
      if (e.daily) {
        exhausted.add(m);
        const next = await nextFreeModel().catch(() => undefined);
        if (next) {
          console.log(`  (${m} ${e.status === 404 ? "isn't available" : "used up its free daily limit"}; switching to ${next})`);
          i--; // doesn't count as a retry
          continue;
        }
        throw new Error(`All free Gemini models have hit today's limit. The rest of the ideas stay queued; run again tomorrow.\n${e.message}`);
      }
      if (!e.retry || i === delays.length) break;
      if (i === 1 && !fallback && !opts.mainOnly) fallback = await pickFallback().catch(() => undefined);
      console.log(`  (Gemini busy: ${e.status}. Retrying in ${delays[i] / 1000}s${i >= 1 && fallback && !opts.mainOnly ? ` with ${fallback}` : ""}…)`);
      await wait(delays[i]);
    }
  }
  throw lastErr;
}

// next text model with its own free daily allowance, best first
async function nextFreeModel() {
  const all = await listModels();
  const usable = all.filter((n) => /flash/i.test(n) && !/image|tts|audio|live|embed|exp|transcribe|computer|robotics|omni|banana/i.test(n) && !exhausted.has(n));
  const rank = (n) => (/lite/i.test(n) ? 1 : 0) + (/preview/i.test(n) ? 0.5 : 0);
  return usable.sort((a, b) => rank(a) - rank(b) || b.localeCompare(a, undefined, { numeric: true }))[0];
}

async function pickFallback() {
  const all = await listModels();
  const ok = all.filter((n) => /flash/i.test(n) && !/image|tts|audio|live|embed|preview|exp/i.test(n) && n !== model());
  return ok.find((n) => /lite/i.test(n)) || ok[0];
}

async function callJson(m, prompt, schema, { temperature = 0.9, images = [] } = {}) {
  const res = await fetch(`${BASE}/models/${m}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
    body: JSON.stringify({
      // images: [{ mimeType: "image/jpeg", data: <base64> }] for visual checks
      contents: [{ role: "user", parts: [...images.map((im) => ({ inlineData: im })), { text: prompt }] }],
      generationConfig: { temperature, responseMimeType: "application/json", responseSchema: schema },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || res.statusText;
    if (res.status === 404) throw Object.assign(new Error(`Model "${m}" not found. Run "npm run models" and set GEMINI_MODEL in .env.\n${msg}`), { daily: true, status: 404 }); // gone/retired: rotate like a used-up model
    const err = new Error(res.status === 429 ? `Free-tier limit hit, wait a minute and retry.\n${msg}` : `Gemini error ${res.status}: ${msg}`);
    err.status = res.status;
    err.retry = [500, 502, 503, 504].includes(res.status) || (res.status === 429 && !/per ?day|daily|billing/i.test(msg));
    err.daily = res.status === 429 && /per ?day|daily/i.test(msg);
    throw err;
  }
  const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Gemini did not return valid JSON:\n" + text.slice(0, 500));
  }
}

// Asks Gemini with Google Search turned on, so answers come from live web pages.
// Returns parsed JSON from the answer plus the source URLs Google used.
export async function searchJson(prompt) {
  const res = await fetch(`${BASE}/models/${model()}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.2 },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || res.statusText;
    if (res.status === 429) {
      throw new Error(
        /quota|billing/i.test(msg)
          ? "Google Search via Gemini is not included in the free tier. Turn on billing in AI Studio (5,000 searches/month stay free) and set a monthly spend cap, then run again. Unfinished looks resume automatically.\n" + msg
          : `Search limit hit, wait a minute and retry.\n${msg}`,
      );
    }
    throw new Error(`Gemini search error ${res.status}: ${msg}`);
  }
  const cand = body?.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text || "").join("") || "";
  const sources = (cand?.groundingMetadata?.groundingChunks || []).map((c) => c.web?.uri).filter(Boolean);
  const jsonText = (text.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, text])[1];
  const start = jsonText.search(/[[{]/);
  let data = null;
  try {
    data = JSON.parse(jsonText.slice(start));
  } catch {
    const arr = jsonText.slice(start).match(/\[[\s\S]*\]/);
    try {
      data = arr ? JSON.parse(arr[0]) : null;
    } catch {}
  }
  return { data, sources, text };
}

export async function listModels() {
  const res = await fetch(`${BASE}/models?pageSize=200`, { headers: { "x-goog-api-key": key() } });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message || res.statusText);
  return (body.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => m.name.replace("models/", ""));
}

// Text-to-speech with Gemini (free tier). Returns { wav: Buffer, seconds, rms: number[] (one value per frame at fps) }.
// Picks the newest model with "tts" in its name unless GEMINI_TTS_MODEL is set.
let ttsModel;
async function pickTtsModel() {
  if (process.env.GEMINI_TTS_MODEL) return process.env.GEMINI_TTS_MODEL;
  if (ttsModel) return ttsModel;
  const all = await listModels();
  const tts = all.filter((m) => /tts/i.test(m)).sort((a, b) => (/flash/.test(b) - /flash/.test(a)) || b.localeCompare(a));
  if (!tts.length) throw new Error("No Gemini text-to-speech model is available on this key");
  return (ttsModel = tts[0]);
}

export async function speak(text, { voice = "Puck", style = "", fps = 30 } = {}) {
  const delays = [5000, 15000, 30000];
  let lastErr;
  for (let i = 0; i <= delays.length; i++) {
    const m = await pickTtsModel();
    const res = await fetch(`${BASE}/models/${m}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      }),
    }).catch((e) => ({ ok: false, status: "network", json: async () => ({ error: { message: e.message } }) }));
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const part = body?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) throw new Error("Gemini TTS returned no audio");
      const pcm = Buffer.from(part.inlineData.data, "base64");
      const rate = Number((part.inlineData.mimeType || "").match(/rate=(\d+)/)?.[1] || 24000);
      return { pcm, rate, wav: wavFromPcm(pcm, rate), seconds: pcm.length / 2 / rate, rms: rmsPerFrame(pcm, rate, fps) };
    }
    lastErr = new Error(`Gemini TTS ${res.status}: ${body?.error?.message || ""}`);
    if (res.status === 404) { ttsModel = null; process.env.GEMINI_TTS_MODEL = ""; }
    if (i < delays.length && [429, 500, 503, "network"].includes(res.status) && !/per day|daily/i.test(lastErr.message)) { await wait(delays[i]); continue; }
    break;
  }
  throw lastErr;
}

function wavFromPcm(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// loudness per video frame (0..1), drives the mascot's mouth
function rmsPerFrame(pcm, rate, fps) {
  const per = Math.floor(rate / fps), n = Math.floor(pcm.length / 2);
  const out = [];
  for (let s = 0; s < n; s += per) {
    let sum = 0, c = 0;
    for (let j = s; j < Math.min(n, s + per); j++) { const v = pcm.readInt16LE(j * 2) / 32768; sum += v * v; c++; }
    out.push(Math.sqrt(sum / (c || 1)));
  }
  const max = Math.max(0.0001, ...out);
  return out.map((v) => +(Math.min(1, v / max) ** 0.7).toFixed(3));
}

// Voice a whole script in ONE request (saves the small free TTS quota), then cut it into one clip per
// segment at the pauses nearest to where each segment should end (by word count).
export async function speakSegments(segments, { voice = "Puck", fps = 30 } = {}) {
  const a = await speak(segments.join("\n\n"), { voice, fps });
  return splitBySilence(a.pcm, a.rate, segments, fps);
}

export function splitBySilence(pcm, rate, segments, fps = 30) {
  const n = Math.floor(pcm.length / 2);
  const win = Math.floor(rate / 100); // 10 ms windows
  const loud = [];
  for (let s = 0; s + win <= n; s += win) { let m = 0; for (let j = s; j < s + win; j++) m = Math.max(m, Math.abs(pcm.readInt16LE(j * 2))); loud.push(m); }
  const thr = Math.max(...loud) * 0.04;
  const words = segments.map((t) => t.trim().split(/\s+/).length);
  const total = words.reduce((x, y) => x + y, 0);
  const cuts = [];
  let cum = 0;
  for (let k = 0; k < segments.length - 1; k++) {
    cum += words[k];
    const expect = Math.round((cum / total) * loud.length);
    // longest quiet run within +-2s of the expected point
    let best = null;
    for (let i = Math.max(1, expect - 200); i < Math.min(loud.length - 1, expect + 200); i++) {
      if (loud[i] >= thr) continue;
      let j = i; while (j < loud.length && loud[j] < thr) j++;
      const len = j - i, mid = Math.floor((i + j) / 2);
      if (!best || len - Math.abs(mid - expect) / 50 > best.score) best = { score: len - Math.abs(mid - expect) / 50, mid };
      i = j;
    }
    cuts.push(best && best.mid > (cuts[cuts.length - 1] || 0) ? best.mid : expect);
  }
  const bounds = [0, ...cuts.map((c) => c * win), n];
  return segments.map((text, k) => {
    const clip = pcm.subarray(bounds[k] * 2, bounds[k + 1] * 2);
    return { text, wav: wavFromPcm(clip, rate), seconds: clip.length / 2 / rate, rms: rmsPerFrame(clip, rate, fps) };
  });
}
