// "Drop" poster reels (learned from top menswear pages): one category per reel, a bold poster title,
// clean cut-out photos on our cream background, and (in the dm-only test) no prices on screen:
// prices come in the DM after a LINK comment.
// Scenes: poster with all pieces -> each piece big -> grid + call to action.
import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { brand, inr } from "./brand";
import type { Item, Look } from "./types";

const { colors, fonts } = brand;
const POSTER = "'Anton', 'Impact', 'Arial Narrow', sans-serif";
const CREAM = "#F4EFE6";
const TILE = "#EAE1D1";
const RED = colors.accent; // terracotta
const INK = colors.ink;

export const dropTiming = { poster: 2.6, per: 1.8, end: 3.2 };
export const dropScenes = (look: Look) => {
  const base = [dropTiming.poster, ...look.items.map(() => dropTiming.per), dropTiming.end];
  return look.sceneSeconds && look.sceneSeconds.length === base.length ? base.map((b, i) => Math.max(b, look.sceneSeconds![i])) : base;
};
export const dropDurationInFrames = (look: Look) => Math.round(dropScenes(look).reduce((a, b) => a + b, 0) * 30);

const PLURAL: Record<string, string> = { "oversized-tee": "Oversized Tees", "overshirt-linen": "Linen Shirts", "co-ord": "Co-ord Sets", flannel: "Flannels", oxford: "Oxford Shirts", polo: "Polos", jeans: "Jeans", cargo: "Cargos", trousers: "Trousers", sneakers: "Sneakers", loafers: "Loafers", jacket: "Jackets", hoodie: "Hoodies", sweatshirt: "Sweatshirts", sweater: "Sweaters", shacket: "Shackets" };
const clean = (name: string) => name.replace(/^(men'?s?|mens)\s+/i, "");
const titleFor = (look: Look) => (look.type && PLURAL[look.type]) || (look.type ? `${look.type[0].toUpperCase()}${look.type.slice(1)}s` : look.hook);

const useIn = (delay = 0) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: f - delay, fps, config: { damping: 15, stiffness: 140 } });
};

// cut-out sits on the tile's floor; without a cut-out the photo fills the tile
const Piece: React.FC<{ item: Item; w: number; h: number; delay?: number; tile?: boolean; instant?: boolean }> = ({ item, w, h, delay = 0, tile = true, instant = false }) => {
  const s0 = useIn(delay);
  const s = instant ? 1 : s0; // poster pieces are on screen from frame 0 (the first frame must already show product)
  const src = item.cutout || item.image;
  return (
    <div style={{ width: w, height: h, position: "relative", borderRadius: 28, overflow: "hidden", background: tile ? TILE : "transparent", opacity: Math.min(1, s * 1.3), transform: `translateY(${(1 - s) * 60}px)` }}>
      <Img src={staticFile(src)} style={item.cutout ? { position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%)", maxWidth: "96%", maxHeight: "96%", objectFit: "contain" } : { width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 20%" }} />
    </div>
  );
};

const Handle: React.FC = () => (
  <div style={{ position: "absolute", bottom: 64, left: 0, right: 0, textAlign: "center", fontFamily: fonts.sans, fontWeight: 600, fontSize: 32, letterSpacing: 6, color: INK, opacity: 0.55 }}>{brand.handle.toUpperCase()}</div>
);

const Poster: React.FC<{ look: Look }> = ({ look }) => {
  const t = useIn(0);
  const items = look.items;
  return (
    <AbsoluteFill style={{ background: CREAM, alignItems: "center", paddingTop: 150 }}>
      <div style={{ fontFamily: POSTER, fontSize: titleFor(look).length > 11 ? 150 : 190, lineHeight: 0.95, color: RED, textTransform: "uppercase", letterSpacing: 2, transform: `scale(${0.92 + 0.08 * t})`, textAlign: "center" }}>{titleFor(look)}</div>
      <div style={{ marginTop: 18, fontFamily: fonts.sans, fontWeight: 700, fontSize: 44, color: INK, textAlign: "center", padding: "0 80px" }}>{look.hook}</div>
      <div style={{ marginTop: 56, display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
        <Piece item={items[0]} w={620} h={700} instant />
        <div style={{ display: "flex", gap: 24 }}>
          {items.slice(1, 3).map((it, i) => <Piece key={i} item={it} w={items.length > 2 ? 470 : 620} h={470} instant />)}
        </div>
      </div>
      <Handle />
    </AbsoluteFill>
  );
};

const One: React.FC<{ look: Look; item: Item; n: number; secs?: number }> = ({ look, item, n, secs = dropTiming.per }) => {
  const f = useCurrentFrame();
  const s = useIn(0);
  const zoom = interpolate(f, [0, secs * 30], [1, 1.04]);
  return (
    <AbsoluteFill style={{ background: CREAM, alignItems: "center" }}>
      <div style={{ position: "absolute", top: 70, left: 70, fontFamily: POSTER, fontSize: 150, color: RED, lineHeight: 1 }}>{String(n).padStart(2, "0")}</div>
      <div style={{ marginTop: 260, transform: `scale(${zoom})` }}>
        <Piece item={item} w={900} h={1100} />
      </div>
      <div style={{ marginTop: 40, fontFamily: POSTER, fontSize: clean(item.name).length > 22 ? 68 : 84, color: INK, textTransform: "uppercase", textAlign: "center", padding: "0 60px", lineHeight: 1.05, opacity: s, transform: `translateY(${(1 - s) * 30}px)` }}>{clean(item.name)}</div>
      <div style={{ marginTop: 22, opacity: useIn(5) }}>
        <div style={{ background: RED, color: "#fff", fontFamily: fonts.sans, fontWeight: 800, fontSize: 46, padding: "12px 30px", borderRadius: 999 }}>
          {look.priceDisplay === "dm-only" ? "Price in DM 📩" : inr(item.price)}
        </div>
      </div>
      <Handle />
    </AbsoluteFill>
  );
};

const End: React.FC<{ look: Look }> = ({ look }) => {
  const items = look.items;
  const cols = items.length === 4 ? 2 : items.length;
  const w = cols === 2 ? 470 : 310;
  const h = cols === 2 ? 560 : 520;
  const cta = useIn(14);
  const kw = look.dmKeyword || "LINK";
  return (
    <AbsoluteFill style={{ background: CREAM, alignItems: "center", paddingTop: 140 }}>
      <div style={{ fontFamily: POSTER, fontSize: 120, color: RED, textTransform: "uppercase", textAlign: "center", lineHeight: 1 }}>Which one's yours?</div>
      <div style={{ marginTop: 50, display: "grid", gridTemplateColumns: `repeat(${cols}, ${w}px)`, gap: 22 }}>
        {items.map((it, i) => (
          <div key={i} style={{ position: "relative" }}>
            <Piece item={it} w={w} h={h} delay={2 + i * 3} />
            <div style={{ position: "absolute", top: 14, left: 14, background: INK, color: CREAM, fontFamily: POSTER, fontSize: 40, padding: "2px 16px", borderRadius: 10 }}>{look.priceDisplay === "dm-only" ? `#${i + 1}` : inr(it.price)}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 56, opacity: cta, transform: `scale(${0.85 + 0.15 * cta})`, background: RED, color: "#fff", fontFamily: fonts.sans, fontWeight: 800, fontSize: 54, padding: "22px 44px", borderRadius: 24, textAlign: "center" }}>
        {look.dmKeyword ? (look.priceDisplay === "dm-only" ? `Comment ${kw} for prices + links` : `Comment ${kw}, we'll DM them all`) : look.cta}
      </div>
      <div style={{ marginTop: 20, fontFamily: fonts.sans, fontSize: 30, color: INK, opacity: 0.6 }}>#affiliate</div>
      <Handle />
    </AbsoluteFill>
  );
};

export const DropReel: React.FC<Look> = (look) => {
  const f = (sec: number) => Math.round(sec * 30);
  const sc = dropScenes(look);
  const starts = sc.map((_, i) => sc.slice(0, i).reduce((a, b) => a + b, 0));
  const last = sc.length - 1;
  return (
    <AbsoluteFill style={{ background: CREAM }}>
      <Sequence durationInFrames={f(sc[0])}><Poster look={look} /></Sequence>
      {look.items.map((it, i) => (
        <Sequence key={i} from={f(starts[i + 1])} durationInFrames={f(sc[i + 1])}><One look={look} item={it} n={i + 1} secs={sc[i + 1]} /></Sequence>
      ))}
      <Sequence from={f(starts[last])}><End look={look} /></Sequence>
      {look.music ? <Audio src={staticFile(look.music)} volume={look.vo?.length ? 0.14 : 0.55} loop /> : null}
      {(look.vo || []).map((v, i) => (
        <Sequence key={`vo${i}`} from={f(v.from)} durationInFrames={Math.max(1, f(v.seconds + 0.2))}>
          <Audio src={staticFile(v.src)} volume={1} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
