// Renders every look in data/looks/*.json to out/<id>.mp4
// Usage:  npm run render            (all looks)
//         npm run render -- office-day1   (one look by id)
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const looksDir = path.join(root, "data", "looks");
const publicDir = path.join(root, "public");
const outDir = path.join(root, "out");
fs.mkdirSync(outDir, { recursive: true });

const only = process.argv[2];
// Optional: use an installed Chrome instead of letting Remotion download one
const browserExecutable = process.env.BROWSER_EXECUTABLE || null;
const files = fs
  .readdirSync(looksDir)
  .filter((f) => f.endsWith(".json"))
  .filter((f) => !only || f === `${only}.json`);

if (files.length === 0) {
  console.error(only ? `No look called ${only}.json in data/looks` : "No looks in data/looks");
  process.exit(1);
}

// Catch mistakes before spending time rendering
function check(look, file) {
  const problems = [];
  for (const key of ["id", "hook", "cta"]) if (!look[key]) problems.push(`missing "${key}"`);
  if (!Array.isArray(look.items) || look.items.length < 1) problems.push("needs at least 1 item");
  if (look.fitImages && !Array.isArray(look.fitImages)) problems.push('"fitImages" must be a list');
  const images = [...(look.fitImages || []), ...(look.items || []).map((i) => i.image)];
  for (const img of images) {
    if (!img || !fs.existsSync(path.join(publicDir, img))) problems.push(`image not found in public/: ${img}`);
  }
  for (const it of look.items || []) if (typeof it.price !== "number") problems.push(`price must be a number: ${it.name}`);
  if (problems.length) {
    console.error(`\n✗ ${file} is not ready:\n  - ${problems.join("\n  - ")}\n  (run "npm run status" to see what each look needs)`);
    return false;
  }
  return true;
}

// Caption file ready to paste into Instagram/Pinterest, with disclosure and AI label included
function writeCaption(look) {
  const tags = (look.hashtags || []).map((h) => "#" + h).join(" ");
  const total = look.items.reduce((s, i) => s + i.price, 0);
  const finds = look.kind && look.kind !== "outfit";
  const checked = new Date(look.pricesCheckedAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const lines = [
    look.caption || look.hook,
    "",
    ...look.items.map((i, n) => `${finds ? `${n + 1}.` : "•"} ${i.name} – ₹${i.price.toLocaleString("en-IN")}${i.wasPrice ? ` (was ₹${i.wasPrice.toLocaleString("en-IN")} on ${i.wasDate})` : ""} (${i.store})`),
    look.kind === "versus" ? `Fit 1: ₹${look.items.slice(0, 3).reduce((s, i) => s + i.price, 0).toLocaleString("en-IN")} · Fit 2: ₹${look.items.slice(3).reduce((s, i) => s + i.price, 0).toLocaleString("en-IN")} · prices checked ${checked}` : look.kind === "steal" ? `Full look: ₹${total.toLocaleString("en-IN")} · prices checked ${checked}` : finds ? `Prices checked ${checked}; they can change.` : `Total: ₹${total.toLocaleString("en-IN")}`,
    "",
    look.cta,
    "🔔 Daily price drops & new finds on Telegram: t.me/wellpricedfit (link in bio)",
    "",
    "#affiliate · I may earn a small commission from these links.",
    ...((look.fitImages || []).length ? ["Images created using AI. Products are real."] : []),
    // Instagram (2 Dec 2026): unlabeled realistic AI content, which some reports say includes realistic AI audio, loses
    // recommendations; the label itself doesn't cost reach. The Graph API has no AI-label field, so disclose in the caption.
    ...(look.voiceover === "on" && look.vo?.length ? ["Voiceover is AI-generated. Products, photos and prices are real."] : []),
    tags,
  ];
  const dest = path.join(outDir, `${look.id}.caption.txt`);
  fs.writeFileSync(dest, lines.join("\n").trim() + "\n");
  console.log(`✓ ${dest}`);
}

// AI voiceover experiment: made before bundling so the clips are inside the bundle's public folder
for (const file of files) {
  const fp = path.join(looksDir, file);
  const look = JSON.parse(fs.readFileSync(fp, "utf8"));
  if (look.voiceover !== "on" || !look.kind || look.kind === "outfit" || look.kind === "versus") continue; // versus: no voiceover yet
  if (look.vo?.length && look.vo.every((v) => fs.existsSync(path.join(publicDir, v.src)))) continue;
  try {
    const { buildVoiceover } = await import("./lib/voiceover.mjs");
    look.vo = await buildVoiceover(look, publicDir);
    if (!look.vo) throw new Error("too few lines fit the reel");
    console.log(`  voiceover: ${look.vo.length} lines`);
  } catch (e) {
    console.log(`  voiceover skipped, reel logged as voiceover off (${e.message.split("\n")[0]})`);
    look.vo = undefined;
    look.sceneSeconds = undefined;
    look.voiceover = "off";
    look.voiceoverError = e.message.split("\n")[0].slice(0, 200);
  }
  fs.writeFileSync(fp, JSON.stringify(look, null, 2) + "\n");
}

// "drop" poster reels: cut each photo out of its background (rembg via Python). If that isn't
// available the reel still renders, with framed photos instead of cut-outs.
{
  const jobs = [];
  const dropLooks = [];
  const shoeLooks = [];
  for (const file of files) {
    const fp = path.join(looksDir, file);
    const look = JSON.parse(fs.readFileSync(fp, "utf8"));
    // steal-the-look shows photos, not cut-outs, but its shoe photo gets the same shoe-only check below
    // (4 Dec 2026: an office-smart loafer tile showed mostly quilted trousers and QC failed it 3/10)
    if (look.kind === "steal" && !look.videoUrl) {
      shoeLooks.push([fp, look]);
      for (const it of look.items.filter((i) => i.category === "footwear" && i.image)) {
        const rel = `cutout/${path.basename(it.image).replace(/\.[a-z]+$/i, "")}.png`;
        if (!fs.existsSync(path.join(publicDir, rel))) jobs.push([path.join(publicDir, it.image), path.join(publicDir, rel)]);
      }
      continue;
    }
    if (look.kind !== "drop" && look.kind !== "versus") continue;
    dropLooks.push([fp, look]);
    shoeLooks.push([fp, look]);
    for (const it of look.items) {
      const rel = `cutout/${path.basename(it.image).replace(/\.[a-z]+$/i, "")}.png`;
      // bottoms: keep just the trousers, not the model's shirt and shoes (versus QC fails 4 and 10 Dec 2026)
      if (!fs.existsSync(path.join(publicDir, rel))) jobs.push([...(it.category === "bottom" ? ["--garment=lower"] : []), path.join(publicDir, it.image), path.join(publicDir, rel)]);
    }
  }
  if (jobs.length) {
    fs.mkdirSync(path.join(publicDir, "cutout"), { recursive: true });
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync("python3", [path.join(root, "scripts", "cutout.py"), ...jobs.flat()], { encoding: "utf8", timeout: 600000 });
    console.log(`  cut-outs: ${(r.stdout || "").split("\n").filter((l) => l.startsWith("cutout ok")).length}/${jobs.length}${r.status ? ` (${(r.stderr || "").trim().split("\n").pop()})` : ""}`);
  }
  // versus, drop and steal: a shoe tile must show shoes. Store galleries often open on a full-body shot, so the "loafers"
  // tile showed jeans (2 Dec 2026 preview). When the footwear cut-out is missing or taller than wide, try the
  // product's other photos (Shopify /products/<handle>.js) until one cuts out as a wide shoe shot.
  for (const [fp, look] of shoeLooks) {
    const sharp = (await import("sharp")).default;
    const { download } = await import("./lib/scrape.mjs");
    const { spawnSync } = await import("node:child_process");
    const isWide = async (rel) => {
      if (!rel || !fs.existsSync(path.join(publicDir, rel))) return false;
      const m = await sharp(path.join(publicDir, rel)).metadata();
      return m.width >= m.height * 1.1;
    };
    const own = (it) => `cutout/${path.basename(it.image).replace(/\.[a-z]+$/i, "")}.png`;
    let changed = false;
    for (const it of look.items) {
      if (it.category !== "footwear" || !it.url || (await isWide(own(it)))) continue;
      let gallery = [];
      try {
        const u = new URL(it.url);
        const res = await fetch(`${u.origin}${u.pathname.replace(/\/$/, "")}.js`);
        gallery = ((await res.json()).images || []).map((s) => (s.startsWith("//") ? "https:" + s : s)).slice(1, 7);
      } catch (e) {
        console.log(`  shoe photo: couldn't read gallery for ${it.name} (${e.message})`);
      }
      for (const [k, src] of gallery.entries()) {
        const base = `${path.basename(it.image).replace(/\.[a-z]+$/i, "")}-g${k + 1}`;
        const jpg = path.join(publicDir, "catalog", `${base}.jpg`);
        try {
          if (!fs.existsSync(jpg)) {
            await download(src, jpg + ".src");
            await sharp(jpg + ".src").resize({ width: 900, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 84 }).toFile(jpg);
            fs.rmSync(jpg + ".src", { force: true });
          }
          const rel = `cutout/${base}.png`;
          if (!fs.existsSync(path.join(publicDir, rel))) spawnSync("python3", [path.join(root, "scripts", "cutout.py"), jpg, path.join(publicDir, rel)], { encoding: "utf8", timeout: 120000 });
          if (await isWide(rel)) {
            it.image = `catalog/${base}.jpg`;
            changed = true;
            console.log(`  shoe photo: ${it.name} -> gallery image ${k + 2}`);
            break;
          }
        } catch (e) {
          console.log(`  shoe photo: gallery image ${k + 2} failed (${e.message.split("\n")[0]})`);
        }
      }
    }
    if (changed) fs.writeFileSync(fp, JSON.stringify(look, null, 2) + "\n");
  }
  for (const [fp, look] of dropLooks) {
    let changed = false;
    for (const it of look.items) {
      const rel = `cutout/${path.basename(it.image).replace(/\.[a-z]+$/i, "")}.png`;
      if (fs.existsSync(path.join(publicDir, rel)) && it.cutout !== rel) { it.cutout = rel; changed = true; }
    }
    if (changed) fs.writeFileSync(fp, JSON.stringify(look, null, 2) + "\n");
  }
}

console.log("Bundling…");
const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir });

// Background music: drop royalty-free tracks (licensed for commercial social use) into public/music/.
// Each reel gets one, picked from its id so re-renders keep the same track.
const tracks = fs.existsSync(path.join(publicDir, "music")) ? fs.readdirSync(path.join(publicDir, "music")).filter((f) => /\.(mp3|m4a|wav)$/i.test(f)).sort() : [];
// the learning loop picks the track (better-scoring tracks more often, new ones still tried)
const { pickVariant } = await import("./lib/strategy.mjs");
const pickTrack = () => (tracks.length ? `music/${pickVariant("music", tracks)}` : undefined);

// second at which QC samples the first product card: opening scene length (as DropReel/ProductReel compute it,
// stretched by a voiceover) plus time for the card's entrance animation to settle
export function qcCardSecond(look) {
  if (look.kind === "versus") return 3.0 + 1.6; // versus scenes are fixed length
  const base = look.kind === "drop" ? 2.6 : 1.7;
  const n = look.items?.length ?? 0;
  const vo = Array.isArray(look.sceneSeconds) && look.sceneSeconds.length === n + 2 ? look.sceneSeconds[0] : 0;
  const settle = look.kind === "drop" ? 1.0 : look.kind === "guess" ? 2.2 : 1.4;
  return Math.max(base, vo) + settle;
}

for (const file of files) {
  const look = JSON.parse(fs.readFileSync(path.join(looksDir, file), "utf8"));
  if (!look.music && tracks.length && look.kind && look.kind !== "outfit") look.music = pickTrack();
  if (!check(look, file)) continue;
  const composition = await selectComposition({ serveUrl, id: "Reel", inputProps: look, browserExecutable });
  const outputLocation = path.join(outDir, `${look.id}.mp4`);
  console.log(`Rendering ${look.id} (${(composition.durationInFrames / composition.fps).toFixed(1)}s)…`);
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    inputProps: look,
    outputLocation,
    browserExecutable,
    onProgress: ({ progress }) => process.stdout.write(`\r  ${Math.round(progress * 100)}%`),
  });
  console.log(`\n✓ ${outputLocation}`);
  // cover image for Pinterest: the last frames show every piece and the total
  const coverFrame = Math.max(0, composition.durationInFrames - 20);
  try {
    await renderStill({ composition, serveUrl, inputProps: look, output: path.join(outDir, `${look.id}.cover.jpg`), frame: coverFrame, imageFormat: "jpeg", browserExecutable });
    look.coverSeconds = Number((coverFrame / composition.fps).toFixed(2));
    fs.writeFileSync(path.join(looksDir, file), JSON.stringify(look, null, 2));
  } catch (e) {
    console.log(`  (cover image skipped: ${e.message.split("\n")[0]})`);
  }
  // visual quality check: hook, first product, end grid; failed reels are never posted
  if (look.kind && look.kind !== "outfit") {
    try {
      const { qcReel } = await import("./lib/qc.mjs");
      const f = (sec) => Math.round(sec * composition.fps);
      const frames = [
        [f(1.0), path.join(outDir, `${look.id}.qc-hook.jpg`)],
        // first product card, sampled once its entrance animation has settled (versus/drop scenes start with a
        // spring-in, so sampling 0.1 s into the scene showed a blank panel and failed both versus reels, 3-4 Dec)
        // The opening scene's real length comes from sceneSeconds when a voiceover stretched it (11 Dec 2026: a drop
        // hook ran 3.59 s, the fixed 2.6 + 1.0 s sample hit card 01's first frame and QC failed a fine reel 3/10).
        [f(qcCardSecond(look)), path.join(outDir, `${look.id}.qc-card.jpg`)],
      ];
      for (const [frame, output] of frames) await renderStill({ composition, serveUrl, inputProps: look, output, frame, imageFormat: "jpeg", jpegQuality: 70, browserExecutable });
      const qc = await qcReel(look, [...frames.map(([, o]) => o), path.join(outDir, `${look.id}.cover.jpg`)]);
      look.qc = { ...qc, at: new Date().toISOString() };
      fs.writeFileSync(path.join(looksDir, file), JSON.stringify(look, null, 2));
      fs.mkdirSync(path.join(root, "data", "learning"), { recursive: true });
      fs.appendFileSync(path.join(root, "data", "learning", "qc.jsonl"), JSON.stringify({ id: look.id, kind: look.kind, type: look.type, ...look.qc }) + "\n");
      console.log(`  QC ${qc.pass ? "passed" : "FAILED"}${qc.score ? ` (${qc.score}/10)` : ""}${qc.issues?.length ? ": " + qc.issues.join("; ") : ""}`);
    } catch (e) {
      console.log(`  (QC skipped: ${e.message.split("\n")[0]})`);
    }
  }
  writeCaption(look);
}
