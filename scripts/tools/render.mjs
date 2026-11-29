// Render Bit reels: node scripts/tools/render.mjs [id ...]  (default: every reel without an mp4)
// Writes out/tools/<id>.mp4, <id>.cover.jpg and <id>.sheet.jpg (frames for review).
import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import sharp from "sharp";

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "../..");
const dir = path.join(root, "data/tools/reels");
const out = path.join(root, "out/tools");
fs.mkdirSync(out, { recursive: true });
const browserExecutable = process.env.BROWSER_EXECUTABLE || null;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).filter((id) => !fs.existsSync(path.join(out, `${id}.mp4`)));
if (!ids.length) { console.log("Nothing to render."); process.exit(0); }
const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
for (const id of ids) {
  const props = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), "utf8"));
  const composition = await selectComposition({ serveUrl, id: "ToolsReel", inputProps: props, browserExecutable });
  const mp4 = path.join(out, `${id}.mp4`);
  await renderMedia({ composition, serveUrl, codec: "h264", outputLocation: mp4, inputProps: props, browserExecutable, crf: 23, x264Preset: "veryfast" });
  // review frames: middle of each scene
  let at = 0;
  const marks = props.segments.map((s) => { const len = Math.ceil((s.seconds + 0.2) * 30); const m = at + Math.floor(len * 0.7); at += len; return m; });
  const stills = [];
  for (const [i, frame] of marks.entries()) {
    const f = path.join(out, `${id}.f${i}.png`);
    await renderStill({ composition, serveUrl, output: f, frame, inputProps: props, browserExecutable });
    stills.push(f);
  }
  fs.copyFileSync(stills[0], path.join(out, `${id}.cover.png`));
  await sharp(stills[0]).jpeg({ quality: 85 }).toFile(path.join(out, `${id}.cover.jpg`));
  const tiles = await Promise.all(stills.map((f) => sharp(f).resize(270, 480).toBuffer()));
  await sharp({ create: { width: 270 * tiles.length, height: 480, channels: 3, background: "#000" } }).composite(tiles.map((b, i) => ({ input: b, left: i * 270, top: 0 }))).jpeg({ quality: 80 }).toFile(path.join(out, `${id}.sheet.jpg`));
  for (const f of stills) fs.unlinkSync(f);
  console.log(`✓ ${mp4} (${(composition.durationInFrames / 30).toFixed(1)}s)`);
}
