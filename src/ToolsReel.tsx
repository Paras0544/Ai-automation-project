// "Bit" page: faceless AI & dev-tool list reels with an original mascot.
// Hook (mascot big) -> one scene per tool (GitHub card, name, what it does, stars/licence) -> "Comment TOOLS" CTA.
// Each scene lasts exactly as long as its voice line; the mascot's mouth follows the voice loudness.
import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export type ToolsSegment = { text: string; audio: string | null; seconds: number; rms: number[] };
export type ToolsItem = { repo: string; title: string; line: string; stars: number; license: string; url: string; card: string | null };
export type ToolsReelProps = {
  id: string;
  hook: string;
  channel: { name: string; handle: string; keyword: string };
  items: ToolsItem[];
  segments: ToolsSegment[];
};

const FPS = 30;
const GAP = 0.2; // breath between lines
const C = { bg1: "#0A0E1C", bg2: "#151B38", mint: "#3DFFC5", sky: "#4DA8FF", yellow: "#FFD84D", ink: "#F4F7FF", dim: "#9AA6C8", card: "#1B2246" };
const FONT = "'Inter', 'Helvetica Neue', Arial, sans-serif";

const segFrames = (s: ToolsSegment) => Math.ceil((s.seconds + GAP) * FPS);
export const toolsDurationInFrames = (p: ToolsReelProps) => p.segments.reduce((t, s) => t + segFrames(s), 0) + 12;

const kfmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

// ---------- the mascot: "Bit", a little screen-headed robot ----------
const Bit: React.FC<{ rms: number[]; size: number; wave?: boolean }> = ({ rms, size, wave }) => {
  const f = useCurrentFrame();
  const open = rms[Math.min(rms.length - 1, f)] ?? 0;
  const mouthH = 8 + open * 46;
  const blink = f % 96 > 90 ? 0.15 : 1;
  const bob = Math.sin(f / 9) * 8;
  const tilt = Math.sin(f / 23) * 3;
  const arm = wave ? Math.sin(f / 4) * 25 - 20 : Math.sin(f / 14) * 6;
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 400 460" style={{ transform: `translateY(${bob}px) rotate(${tilt}deg)`, overflow: "visible" }}>
      <defs>
        <linearGradient id="bitBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3DFFC5" />
          <stop offset="1" stopColor="#2B8CFF" />
        </linearGradient>
        <radialGradient id="bitGlow"><stop offset="0" stopColor="#FFF6B0" /><stop offset="1" stopColor="#FFB800" /></radialGradient>
      </defs>
      {/* antenna */}
      <line x1="200" y1="62" x2="200" y2="18" stroke="#2B8CFF" strokeWidth="10" strokeLinecap="round" />
      <circle cx="200" cy="16" r={16 + Math.sin(f / 5) * 2} fill="url(#bitGlow)" />
      {/* arms */}
      <g transform={`rotate(${-arm} 70 300)`}><rect x="22" y="285" width="60" height="26" rx="13" fill="#2B8CFF" /></g>
      <g transform={`rotate(${wave ? arm : -arm} 330 300)`}><rect x="318" y="285" width="60" height="26" rx="13" fill="#2B8CFF" /></g>
      {/* body */}
      <rect x="120" y="330" width="160" height="90" rx="30" fill="url(#bitBody)" />
      <rect x="168" y="352" width="64" height="12" rx="6" fill="#0A0E1C" opacity="0.35" />
      {/* head */}
      <rect x="40" y="60" width="320" height="270" rx="70" fill="url(#bitBody)" />
      <rect x="72" y="96" width="256" height="198" rx="48" fill="#0B1024" />
      {/* eyes */}
      <rect x="128" y={160 - 26 * blink} width="40" height={52 * blink} rx="18" fill="#3DFFC5" />
      <rect x="232" y={160 - 26 * blink} width="40" height={52 * blink} rx="18" fill="#3DFFC5" />
      {/* cheeks */}
      <circle cx="112" cy="222" r="12" fill="#FF7AB6" opacity="0.55" />
      <circle cx="288" cy="222" r="12" fill="#FF7AB6" opacity="0.55" />
      {/* mouth */}
      <rect x="170" y={238 - mouthH / 2} width="60" height={mouthH} rx={Math.min(30, mouthH / 2)} fill="#3DFFC5" />
    </svg>
  );
};

const Bg: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1200px 900px at 50% ${30 + Math.sin(f / 60) * 4}%, ${C.bg2}, ${C.bg1})` }}>
      <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(77,168,255,0.07) 2px, transparent 2px), linear-gradient(90deg, rgba(77,168,255,0.07) 2px, transparent 2px)", backgroundSize: "90px 90px", backgroundPosition: `0 ${f % 90}px` }} />
    </AbsoluteFill>
  );
};

const Pop: React.FC<{ delay?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ delay = 0, children, style }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - delay, fps, config: { damping: 13, stiffness: 160 } });
  return <div style={{ transform: `scale(${0.6 + 0.4 * s}) translateY(${(1 - s) * 40}px)`, opacity: Math.min(1, s * 1.4), ...style }}>{children}</div>;
};

// words light up roughly in time with the voice
const Karaoke: React.FC<{ text: string; frames: number; size: number; color?: string; hi?: string }> = ({ text, frames, size, color = C.ink, hi = C.mint }) => {
  const f = useCurrentFrame();
  const w = text.split(" ");
  const upto = Math.floor(interpolate(f, [4, frames * 0.85], [0, w.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  return (
    <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: 1.12, color, textAlign: "center", letterSpacing: -1 }}>
      {w.map((x, i) => <span key={i} style={{ color: i < upto ? hi : color, transition: "none" }}>{x}{i < w.length - 1 ? " " : ""}</span>)}
    </div>
  );
};

const Chip: React.FC<{ children: React.ReactNode; bg: string; fg?: string }> = ({ children, bg, fg = "#0A0E1C" }) => (
  <div style={{ background: bg, color: fg, fontFamily: FONT, fontWeight: 800, fontSize: 40, padding: "12px 28px", borderRadius: 999 }}>{children}</div>
);

const Progress: React.FC<{ total: number }> = ({ total }) => {
  const f = useCurrentFrame();
  return <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(f / total) * 100}%`, background: `linear-gradient(90deg, ${C.mint}, ${C.sky})` }} />;
};

const Hook: React.FC<{ p: ToolsReelProps; seg: ToolsSegment; frames: number }> = ({ p, seg, frames }) => (
  <AbsoluteFill style={{ alignItems: "center", padding: "300px 70px 0" }}>
    <Pop><Chip bg={C.yellow}>100% FREE · SAVE THIS 🔖</Chip></Pop>
    <div style={{ height: 50 }} />
    <Pop delay={3}><Karaoke text={p.hook} frames={frames} size={p.hook.length > 44 ? 92 : p.hook.length > 32 ? 106 : 124} /></Pop>
    <div style={{ position: "absolute", bottom: 110, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <Bit rms={seg.rms} size={560} />
    </div>
  </AbsoluteFill>
);

const Tool: React.FC<{ it: ToolsItem; n: number; total: number; seg: ToolsSegment; frames: number }> = ({ it, n, total, seg, frames }) => {
  const f = useCurrentFrame();
  const slide = interpolate(f, [0, 10], [120, 0], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ alignItems: "center", padding: "190px 50px 0" }}>
      <Pop><Chip bg={C.mint}>#{n} of {total}</Chip></Pop>
      <div style={{ height: 36 }} />
      <div style={{ transform: `translateX(${slide}px)`, opacity: interpolate(f, [0, 8], [0, 1], { extrapolateRight: "clamp" }), borderRadius: 36, overflow: "hidden", boxShadow: "0 30px 80px rgba(0,0,0,0.55)", border: `4px solid ${C.sky}`, background: "#fff", width: 980, height: 490 }}>
        {it.card ? <Img src={it.card} style={{ width: 980, height: 490, objectFit: "cover" }} /> : <div style={{ width: 960, height: 480, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT, fontWeight: 800, fontSize: 56, color: "#0A0E1C" }}>{it.repo}</div>}
      </div>
      <div style={{ height: 44 }} />
      <Pop delay={4}><div style={{ fontFamily: FONT, fontWeight: 900, fontSize: it.title.length > 18 ? 76 : it.title.length > 12 ? 90 : 104, color: C.ink, textAlign: "center", letterSpacing: -2 }}>{it.title}</div></Pop>
      <div style={{ height: 20 }} />
      <div style={{ width: 900 }}><Karaoke text={it.line} frames={frames} size={66} color={C.dim} hi={C.ink} /></div>
      <div style={{ height: 34 }} />
      <Pop delay={10} style={{ display: "flex", gap: 18 }}>
        <Chip bg={C.yellow}>★ {kfmt(it.stars)} stars</Chip>
        <Chip bg={C.card} fg={C.ink}>{it.license}</Chip>
        <Chip bg={C.mint}>FREE</Chip>
      </Pop>
      <div style={{ position: "absolute", right: 30, bottom: 20 }}><Bit rms={seg.rms} size={320} /></div>
    </AbsoluteFill>
  );
};

const Cta: React.FC<{ p: ToolsReelProps; seg: ToolsSegment }> = ({ p, seg }) => (
  <AbsoluteFill style={{ alignItems: "center", padding: "220px 70px 0" }}>
    <Pop><div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 96, color: C.ink, textAlign: "center", lineHeight: 1.1 }}>Comment<br /><span style={{ color: C.mint, fontSize: 150 }}>{p.channel.keyword}</span></div></Pop>
    <div style={{ height: 30 }} />
    <Pop delay={6}><div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 54, color: C.dim, textAlign: "center" }}>and I'll DM you all {p.items.length} links 📩</div></Pop>
    <div style={{ position: "absolute", bottom: 230, left: 0, right: 0, display: "flex", justifyContent: "center" }}><Bit rms={seg.rms} size={480} wave /></div>
    <div style={{ position: "absolute", bottom: 110, fontFamily: FONT, fontWeight: 800, fontSize: 48, color: C.yellow }}>Follow {p.channel.handle} for one every day</div>
  </AbsoluteFill>
);

export const ToolsReel: React.FC<ToolsReelProps> = (p) => {
  const total = toolsDurationInFrames(p);
  let at = 0;
  const scenes = p.segments.map((seg, i) => {
    const frames = segFrames(seg);
    const from = at;
    at += frames;
    const body = i === 0 ? <Hook p={p} seg={seg} frames={frames} /> : i <= p.items.length ? <Tool it={p.items[i - 1]} n={i} total={p.items.length} seg={seg} frames={frames} /> : <Cta p={p} seg={seg} />;
    return (
      <Sequence key={i} from={from} durationInFrames={i === p.segments.length - 1 ? frames + 12 : frames}>
        {body}
        {seg.audio ? <Audio src={staticFile(seg.audio)} /> : null}
      </Sequence>
    );
  });
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <Bg />
      {scenes}
      <Progress total={total} />
    </AbsoluteFill>
  );
};
