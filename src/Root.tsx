import React from "react";
import { Composition } from "remotion";
import { Reel, reelDurationInFrames } from "./Reel";
import { timing } from "./brand";
import type { Look } from "./types";
import sample from "../data/looks/office-day1.json";
import { ToolsReel, toolsDurationInFrames, type ToolsReelProps } from "./ToolsReel";
import toolsSample from "../data/tools/sample.json";

export const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="Reel"
    component={Reel as unknown as React.FC<Record<string, unknown>>}
    width={1080}
    height={1920}
    fps={timing.fps}
    durationInFrames={reelDurationInFrames(sample as Look)}
    defaultProps={sample as unknown as Record<string, unknown>}
    calculateMetadata={({ props }) => ({
      durationInFrames: reelDurationInFrames(props as unknown as Look),
    })}
  />
  <Composition
    id="ToolsReel"
    component={ToolsReel as unknown as React.FC<Record<string, unknown>>}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={toolsDurationInFrames(toolsSample as unknown as ToolsReelProps)}
    defaultProps={toolsSample as unknown as Record<string, unknown>}
    calculateMetadata={({ props }) => ({ durationInFrames: toolsDurationInFrames(props as unknown as ToolsReelProps) })}
  />
  </>
);
