// "Versus" reels (trend scout 1-2 Dec 2026): two complete outfits side by side, viewers pick one in the
// comments. Side-by-side outfit comparisons were the biggest non-pinned reels on the top Indian menswear
// pages we study (1.8M-2.4M views vs 60-235K for single-category posters). Our own look: cream poster,
// terracotta Anton type, cut-outs stacked top -> bottom -> shoes. No models, no other page's design.
// Scenes: both fits (from frame 0) -> fit 1 up close -> fit 2 up close -> both fits + "comment 1 or 2".
import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { brand, inr } from "./brand";
import type { Item, Look } from "./types";

const { colors, fonts } = brand;
const POSTER = "'Anton', 'Impact', 'Arial Narrow', sans-serif";
const CREAM = "#F4EFE6";
const SIDE_BG = ["#EAE1D1", "#2B2B2B"]; // light fit vs dark panel, so the two looks read apart at a glance
const SIDE_INK = [colors.ink, CREAM];
const RED = colors.accent;
const INK = colors.ink;

export const versusTiming = { poster: 3.0, per: 2.6, end: 3.4 };
export const versusScenes = () => [versusTiming.poster, versusTiming.per, versusTiming.per, versusTiming.end];
export const versusDurationInFrames = () => Math.round(versusScenes().reduce((a, b) => a + b, 0) * 30);

// items are [fit 1 top, bottom, shoes, fit 2 top, bottom, shoes]
export const fitsOf = (look: Look): Item[][] => [look.items.slice(0, 3), look.items.slice(3, 6)];
const sideName = (look: Look, i: number) => look.sides?.[i] || `Fit ${i + 1}`;
const totalOf = (items: Item[]) => items.reduce((s, it) => s + (it.price || 0), 0);
const hidePrices = (look: Look) => look.priceDisplay === "dm-only";

const useIn = (delay = 0) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: f - delay, fps, config: { damping: 15, stiffness: 140 } });
};

const Photo: React.FC<{ item: Item; w: number; h: number; tile: string }> = ({ item, w, h, tile }) => {
  const src = item.cutout || item.image;
  return (
    <div style={{ width: w, height: h, position: "relative", borderRadius: 22, overflow: "hidden", background: item.cutout ? "transparent" : tile }}>
      <Img
        src={staticFile(src)}
        style={item.cutout ? { position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%)", maxWidth: "100%", maxHeight: "100%", objectFit: "contain" } : { width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 20%" }}
      />
    </div>
  );
};

// one outfit as a column: top (largest), bottom, shoes
const FitColumn: React.FC<{ look: Look; side: number; w: number; h: number; delay?: number; instant?: boolean; footer?: React.ReactNode }> = ({ look, side, w, h, delay = 0, instant = false, footer }) => {
  const s0 = useIn(delay);
  const s = instant ? 1 : s0;
  const [top, bottom, shoes] = fitsOf(look)[side];
  const inner = w - 40;
  const avail = h - 130 - (footer ? 90 : 0);
  return (
    <div style={{ width: w, height: h, borderRadius: 32, background: SIDE_BG[side], display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 22, opacity: Math.min(1, s * 1.3), transform: `translateY(${(1 - s) * 50}px)` }}>
      <div style={{ fontFamily: POSTER, fontSize: 58, color: side ? CREAM : RED, textTransform: "uppercase", lineHeight: 1.1, textAlign: "center", padding: "0 12px" }}>{sideName(look, side)}</div>
      <div style={{ marginTop: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        {top ? <Photo item={top} w={inner} h={Math.round(avail * 0.44)} tile={CREAM} /> : null}
        {bottom ? <Photo item={bottom} w={inner} h={Math.round(avail * 0.36)} tile={CREAM} /> : null}
        {shoes ? <Photo item={shoes} w={Math.round(inner * 0.7)} h={Math.round(avail * 0.17)} tile={CREAM} /> : null}
      </div>
      {footer ? <div style={{ marginTop: "auto", marginBottom: 22 }}>{footer}</div> : null}
    </div>
  );
};

const VsBadge: React.FC<{ y: number }> = ({ y }) => {
  const s = useIn(4);
  return (
    <div style={{ position: "absolute", left: 540 - 70, top: y - 70, width: 140, height: 140, borderRadius: 999, background: RED, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: POSTER, fontSize: 64, border: `8px solid ${CREAM}`, transform: `scale(${0.6 + 0.4 * s})` }}>VS</div>
  );
};

const Handle: React.FC = () => (
  <div style={{ position: "absolute", bottom: 54, left: 0, right: 0, textAlign: "center", fontFamily: fonts.sans, fontWeight: 600, fontSize: 30, letterSpacing: 6, color: INK, opacity: 0.55 }}>{brand.handle.toUpperCase()}</div>
);

const Poster: React.FC<{ look: Look }> = ({ look }) => {
  const t = useIn(0);
  return (
    <AbsoluteFill style={{ background: CREAM, alignItems: "center", paddingTop: 110 }}>
      <div style={{ fontFamily: POSTER, fontSize: look.hook.length > 26 ? 84 : 104, lineHeight: 1, color: INK, textTransform: "uppercase", textAlign: "center", padding: "0 60px", transform: `scale(${0.94 + 0.06 * t})` }}>{look.hook}</div>
      {look.subhook ? <div style={{ marginTop: 12, fontFamily: fonts.sans, fontWeight: 600, fontSize: 38, color: RED }}>{look.subhook}</div> : null}
      <div style={{ marginTop: 40, display: "flex", gap: 24 }}>
        <FitColumn look={look} side={0} w={490} h={1340} instant />
        <FitColumn look={look} side={1} w={490} h={1340} instant />
      </div>
      <VsBadge y={1010} />
      <Handle />
    </AbsoluteFill>
  );
};

const PriceTag: React.FC<{ look: Look; item: Item; side: number }> = ({ look, item, side }) => (
  <div style={{ background: side ? CREAM : INK, color: side ? INK : CREAM, fontFamily: fonts.sans, fontWeight: 800, fontSize: 34, padding: "6px 18px", borderRadius: 999, whiteSpace: "nowrap" }}>
    {hidePrices(look) ? "Price in DM 📩" : inr(item.price)}
  </div>
);

const clean = (name: string) => name.replace(/^(men'?s?|mens)\s+/i, "");

// one fit up close: three rows, photo + name + price
const FitClose: React.FC<{ look: Look; side: number }> = ({ look, side }) => {
  const items = fitsOf(look)[side];
  const s = useIn(0);
  const total = totalOf(items);
  return (
    <AbsoluteFill style={{ background: SIDE_BG[side], alignItems: "center", paddingTop: 90 }}>
      <div style={{ fontFamily: POSTER, fontSize: 120, color: side ? CREAM : RED, textTransform: "uppercase", lineHeight: 1, opacity: s }}>{sideName(look, side)}</div>
      <div style={{ marginTop: 40, display: "flex", flexDirection: "column", gap: 26 }}>
        {items.map((it, i) => {
          const si = useIn(3 + i * 4);
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 30, width: 940, opacity: si, transform: `translateX(${(1 - si) * (side ? 60 : -60)}px)` }}>
              <div style={{ background: CREAM, borderRadius: 26 }}>
                <Photo item={it} w={440} h={i === 2 ? 300 : 440} tile={CREAM} />
              </div>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16, alignItems: "flex-start" }}>
                <div style={{ fontFamily: POSTER, fontSize: clean(it.name).length > 20 ? 50 : 60, color: SIDE_INK[side], textTransform: "uppercase", lineHeight: 1.05 }}>{clean(it.name)}</div>
                <PriceTag look={look} item={it} side={side} />
              </div>
            </div>
          );
        })}
      </div>
      {!hidePrices(look) ? (
        <div style={{ position: "absolute", bottom: 130, background: RED, color: "#fff", fontFamily: fonts.sans, fontWeight: 800, fontSize: 46, padding: "12px 34px", borderRadius: 999 }}>Full fit: {inr(total)}</div>
      ) : null}
      <div style={{ position: "absolute", bottom: 54, left: 0, right: 0, textAlign: "center", fontFamily: fonts.sans, fontWeight: 600, fontSize: 30, letterSpacing: 6, color: SIDE_INK[side], opacity: 0.55 }}>{brand.handle.toUpperCase()}</div>
    </AbsoluteFill>
  );
};

const End: React.FC<{ look: Look }> = ({ look }) => {
  const cta = useIn(12);
  const kw = look.dmKeyword || "LINK";
  const fits = fitsOf(look);
  const foot = (side: number) => (
    <div style={{ background: side ? CREAM : INK, color: side ? INK : CREAM, fontFamily: POSTER, fontSize: 46, padding: "4px 22px", borderRadius: 12 }}>
      {hidePrices(look) ? `Comment ${side + 1}` : inr(totalOf(fits[side]))}
    </div>
  );
  return (
    <AbsoluteFill style={{ background: CREAM, alignItems: "center", paddingTop: 100 }}>
      <div style={{ fontFamily: POSTER, fontSize: 110, color: RED, textTransform: "uppercase", lineHeight: 1 }}>Which fit wins?</div>
      <div style={{ marginTop: 34, display: "flex", gap: 24 }}>
        <FitColumn look={look} side={0} w={490} h={1180} delay={2} footer={foot(0)} />
        <FitColumn look={look} side={1} w={490} h={1180} delay={5} footer={foot(1)} />
      </div>
      <VsBadge y={860} />
      <div style={{ marginTop: 30, opacity: cta, transform: `scale(${0.85 + 0.15 * cta})`, background: RED, color: "#fff", fontFamily: fonts.sans, fontWeight: 800, fontSize: 46, padding: "18px 36px", borderRadius: 24, textAlign: "center" }}>
        {look.dmKeyword ? `Vote 1 or 2 · comment ${kw} to get the fits` : `Comment 1 or 2 · ${look.cta}`}
      </div>
      <div style={{ marginTop: 14, fontFamily: fonts.sans, fontSize: 28, color: INK, opacity: 0.6 }}>#affiliate</div>
    </AbsoluteFill>
  );
};

export const VersusReel: React.FC<Look> = (look) => {
  const f = (sec: number) => Math.round(sec * 30);
  const sc = versusScenes();
  const starts = sc.map((_, i) => sc.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <Sequence durationInFrames={f(sc[0])}><Poster look={look} /></Sequence>
      <Sequence from={f(starts[1])} durationInFrames={f(sc[1])}><FitClose look={look} side={0} /></Sequence>
      <Sequence from={f(starts[2])} durationInFrames={f(sc[2])}><FitClose look={look} side={1} /></Sequence>
      <Sequence from={f(starts[3])}><End look={look} /></Sequence>
      {look.music ? <Audio src={staticFile(look.music)} volume={0.55} loop /> : null}
    </AbsoluteFill>
  );
};
