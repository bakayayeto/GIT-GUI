import React, { useRef, useMemo } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { CommitNode } from "../types/git";
import { RollingNumber } from "./ui/RollingNumber";
import { SegmentedControl } from "./ui/SegmentedControl";

export type PlaybackSpeed = "1x" | "2x" | "5x";

interface TimelineScrubberProps {
  commits: CommitNode[];
  currentIndex: number;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  onIndexChange: (nextIndex: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
}

export const TimelineScrubber: React.FC<TimelineScrubberProps> = ({
  commits,
  currentIndex,
  isPlaying,
  speed,
  onIndexChange,
  onTogglePlay,
  onSpeedChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const total = commits.length;
  const safeIndex = total > 0 ? Math.max(0, Math.min(total - 1, currentIndex)) : 0;
  const activeCommit = commits[safeIndex];

  const maxChurn = useMemo(() => {
    return Math.max(
      1,
      ...commits.map((c) => Math.max(1, c.insertions + c.deletions))
    );
  }, [commits]);

  const scrubFromClientX = (clientX: number) => {
    if (!trackRef.current || total <= 1) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (total - 1));
    if (idx !== safeIndex) {
      onIndexChange(idx);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    scrubFromClientX(e.clientX);
  };

  const pct = total > 1 ? (safeIndex / (total - 1)) * 100 : 100;

  return (
    <div className="tactile-surface border-x-0 border-b-0 px-4 py-2.5 flex flex-col gap-2 shrink-0">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {/* Left: Transport Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onIndexChange(0)}
            disabled={safeIndex <= 0}
            className="tactile-button h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#999999] hover:text-[#fafafa] disabled:opacity-35 cursor-pointer"
            title="Jump to first commit"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onIndexChange(Math.max(0, safeIndex - 1))}
            disabled={safeIndex <= 0}
            className="tactile-button h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#fafafa] disabled:opacity-35 cursor-pointer"
            title="Step Back (←)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={total <= 1}
            className={`h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
              isPlaying ? "tactile-button-mint" : "tactile-button text-[#21ffc0] border-[#21ffc0]/35"
            }`}
            title="Play / Pause Time-Machine (Space)"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? "Pause" : "Replay"}</span>
          </button>

          <button
            type="button"
            onClick={() => onIndexChange(Math.min(total - 1, safeIndex + 1))}
            disabled={safeIndex >= total - 1}
            className="tactile-button h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#fafafa] disabled:opacity-35 cursor-pointer"
            title="Step Forward (→)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onIndexChange(Math.max(0, total - 1))}
            disabled={safeIndex >= total - 1}
            className="tactile-button h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#999999] hover:text-[#fafafa] disabled:opacity-35 cursor-pointer"
            title="Jump to latest commit"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <div className="ml-1.5">
            <SegmentedControl<PlaybackSpeed>
              layoutId="scrubber-speed-pill"
              size="sm"
              value={speed}
              onChange={onSpeedChange}
              options={[
                { value: "1x", label: "1x" },
                { value: "2x", label: "2x" },
                { value: "5x", label: "5x" },
              ]}
            />
          </div>
        </div>

        {/* Center: Active Commit Summary (shown only when ample width is available) */}
        <div className="hidden 2xl:flex items-center gap-2 min-w-0 flex-1 justify-center px-2 overflow-hidden">
          {activeCommit ? (
            <>
              <span className="px-1.5 py-0.5 rounded bg-[#21ffc0]/12 border border-[#21ffc0]/30 font-mono text-[10px] text-[#21ffc0] font-semibold shrink-0">
                {activeCommit.shortSha}
              </span>
              <span className="text-xs text-[#e5e5e5] font-medium truncate max-w-[260px]">
                {activeCommit.summary}
              </span>
              <span className="font-mono text-[10px] text-[#6e6e6e] shrink-0">
                {new Date(activeCommit.timestamp * 1000).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </>
          ) : null}
        </div>

        {/* Right: Mechanical Rolling Odometers */}
        <div className="flex items-center gap-3">
          <div className="tactile-card rounded-lg px-2.5 py-1 flex items-center gap-2">
            <span className="micro-label">COMMIT</span>
            <div className="flex items-baseline gap-1 text-xs font-semibold">
              <RollingNumber
                value={total > 0 ? safeIndex + 1 : 0}
                padLength={3}
                className="text-[#21ffc0]"
              />
              <span className="font-mono text-[10px] text-[#555555]">/</span>
              <RollingNumber value={total} padLength={3} className="text-[#888888]" />
            </div>
          </div>

          <div className="tactile-card rounded-lg px-2.5 py-1 flex items-center gap-2">
            <span className="micro-label">DELTA</span>
            <div className="flex items-baseline gap-1.5 text-xs font-semibold">
              <RollingNumber
                value={activeCommit?.insertions ?? 0}
                prefix="+"
                className="text-[#21ffc0]"
              />
              <span className="font-mono text-[10px] text-[#444444]">/</span>
              <RollingNumber
                value={activeCommit?.deletions ?? 0}
                prefix="-"
                className="text-[#fb7185]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Sparkline + Draggable Playhead Track */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className="relative h-9 rounded-lg bg-[#0a0a0a] border border-white/[0.1] px-2 flex items-end gap-[3px] cursor-ew-resize select-none overflow-hidden"
        title="Drag playhead to scrub commit history"
      >
        {/* Activity Sparkline Bars */}
        {commits.map((c, idx) => {
          const churn = c.insertions + c.deletions;
          const heightPct = Math.max(18, Math.round((Math.sqrt(churn) / Math.sqrt(maxChurn)) * 86));
          const isPast = idx <= safeIndex;
          const isCurrent = idx === safeIndex;
          return (
            <div
              key={c.sha}
              className="flex-1 h-full flex items-end py-1"
            >
              <div
                style={{ height: `${heightPct}%` }}
                className={`w-full rounded-t-[2px] transition-colors duration-150 ${
                  isCurrent
                    ? "bg-[#21ffc0] shadow-[0_0_10px_rgba(33,255,192,0.8)]"
                    : isPast
                      ? c.isMerge
                        ? "bg-[#f59e0b]/65"
                        : "bg-[#21ffc0]/38"
                      : "bg-white/[0.08]"
                }`}
              />
            </div>
          );
        })}

        {/* Active Progress Rail Glow */}
        <div
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-[#21ffc0] shadow-[0_0_10px_rgba(33,255,192,0.9)]"
          style={{ width: `${pct}%` }}
        />

        {/* Draggable Playhead Thumb */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[#21ffc0] shadow-[0_0_12px_rgba(33,255,192,0.95)]"
          style={{ left: `calc(${pct}% - 1px)` }}
        >
          <div className="absolute -top-0.5 -left-[5px] w-3 h-2.5 rounded-b-sm bg-[#21ffc0] border border-[#0a0a0a]" />
        </div>
      </div>
    </div>
  );
};
