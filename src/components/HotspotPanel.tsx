import React, { useMemo, useState } from "react";
import {
  Flame,
  FileCode2,
  Copy,
  Check,
  GitCommitHorizontal,
  GitMerge,
  Clock,
  User,
  Tag,
  GitBranch,
  ArrowUpRight,
} from "lucide-react";
import type { CommitNode, FileDiff } from "../types/git";
import { SegmentedControl } from "./ui/SegmentedControl";
import { RollingNumber } from "./ui/RollingNumber";

export type InspectorTab = "hotspots" | "diff" | "metadata";

interface HotspotPanelProps {
  commits: CommitNode[];
  currentIndex: number;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  activeDiff: FileDiff | null;
  diffContextLabel: string;
  diffLoading: boolean;
  onInspectFile: (filePath: string) => void;
  onJumpToSha: (sha: string) => void;
}

interface HotspotEntry {
  path: string;
  basename: string;
  dir: string;
  touches: number;
  insertions: number;
  deletions: number;
  churn: number;
  heat: number; // 0..1
  touchedInCurrent: boolean;
}

export const HotspotPanel: React.FC<HotspotPanelProps> = ({
  commits,
  currentIndex,
  activeTab,
  onTabChange,
  activeDiff,
  diffContextLabel,
  diffLoading,
  onInspectFile,
  onJumpToSha,
}) => {
  const [copiedSha, setCopiedSha] = useState(false);

  const activeCommit = commits[currentIndex] ?? null;

  // Compute live file hotspots strictly up to scrubber position `currentIndex`
  const hotspots = useMemo<HotspotEntry[]>(() => {
    const slice = commits.slice(0, currentIndex + 1);
    const currentFiles = new Set(activeCommit?.filesChanged.map((f) => f.path) ?? []);
    const map = new Map<string, { touches: number; ins: number; del: number }>();

    for (const c of slice) {
      for (const f of c.filesChanged) {
        const prev = map.get(f.path) ?? { touches: 0, ins: 0, del: 0 };
        prev.touches += 1;
        prev.ins += f.insertions;
        prev.del += f.deletions;
        map.set(f.path, prev);
      }
    }

    const entries = [...map.entries()].map(([path, stats]) => {
      const parts = path.split("/");
      const basename = parts.pop() || path;
      const dir = parts.join("/");
      const churn = stats.ins + stats.del;
      return {
        path,
        basename,
        dir,
        touches: stats.touches,
        insertions: stats.ins,
        deletions: stats.del,
        churn,
        score: stats.touches * 18 + churn,
        touchedInCurrent: currentFiles.has(path),
      };
    });

    const maxScore = Math.max(1, ...entries.map((e) => e.score));
    return entries
      .map((e) => ({
        path: e.path,
        basename: e.basename,
        dir: e.dir,
        touches: e.touches,
        insertions: e.insertions,
        deletions: e.deletions,
        churn: e.churn,
        heat: Math.min(1, e.score / maxScore),
        touchedInCurrent: e.touchedInCurrent,
      }))
      .sort((a, b) => b.heat - a.heat || b.churn - a.churn);
  }, [commits, currentIndex, activeCommit]);

  const copySha = async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 1400);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <aside className="w-[360px] xl:w-[400px] shrink-0 h-full tactile-surface border-y-0 border-r-0 flex flex-col overflow-hidden">
      {/* Header + Segmented Pill Switcher */}
      <div className="px-3 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <SegmentedControl<InspectorTab>
          layoutId="inspector-tab-pill"
          size="sm"
          value={activeTab}
          onChange={onTabChange}
          className="w-full justify-between"
          options={[
            { value: "hotspots", index: "01", label: "Hotspots" },
            { value: "diff", index: "02", label: "Diff" },
            { value: "metadata", index: "03", label: "Metadata" },
          ]}
        />
      </div>

      {/* TAB 01: FILE HOTSPOT HEATMAP */}
      {activeTab === "hotspots" ? (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="micro-label flex items-center gap-1.5">
                <Flame className="w-3 h-3 text-[#f59e0b]" />
                CUMULATIVE FILE HOTSPOTS @ T={String(currentIndex + 1).padStart(3, "0")}
              </div>
              <div className="text-[11px] text-[#777777] mt-0.5">
                Proportional churn heatmap • click tile to inspect diff
              </div>
            </div>
            <div className="font-mono text-[10px] text-[#888888] tabular-nums">
              {hotspots.length} files
            </div>
          </div>

          {/* Heat Scale Legend */}
          <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-[#666666] px-0.5">
            <span>COOL (#171717)</span>
            <div className="flex-1 h-1.5 rounded-full bg-gradient-to-r from-[#171717] via-[#21ffc0] to-[#f59e0b]" />
            <span>HOT (#F59E0B)</span>
          </div>

          {hotspots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] p-6 text-center text-xs text-[#777777]">
              No file churn recorded at this commit yet.
            </div>
          ) : (
            /* Proportional Treemap-Style Grid */
            <div className="grid grid-cols-6 gap-1.5 auto-rows-[minmax(64px,auto)]">
              {hotspots.slice(0, 16).map((item, idx) => {
                const spanCols =
                  idx === 0
                    ? "col-span-6"
                    : item.heat > 0.62
                      ? "col-span-4"
                      : item.heat > 0.34
                        ? "col-span-3"
                        : "col-span-2";

                const isAmberHot = item.heat >= 0.78;
                const isMintWarm = item.heat >= 0.32 && item.heat < 0.78;

                const bgStyle = isAmberHot
                  ? `linear-gradient(155deg, rgba(245, 158, 11, ${0.14 + item.heat * 0.18}) 0%, rgba(23, 23, 23, 0.95) 85%)`
                  : isMintWarm
                    ? `linear-gradient(155deg, rgba(33, 255, 192, ${0.09 + item.heat * 0.16}) 0%, rgba(23, 23, 23, 0.96) 85%)`
                    : "#171717";

                const borderColor = item.touchedInCurrent
                  ? "rgba(33, 255, 192, 0.65)"
                  : isAmberHot
                    ? "rgba(245, 158, 11, 0.42)"
                    : isMintWarm
                      ? "rgba(33, 255, 192, 0.28)"
                      : "rgba(250, 250, 250, 0.11)";

                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => onInspectFile(item.path)}
                    style={{ background: bgStyle, borderColor }}
                    className={`${spanCols} group relative rounded-lg border p-2 text-left flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]`}
                    title={`${item.path} — ${item.touches} edits, +${item.insertions}/-${item.deletions}`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="font-mono text-[11px] font-semibold text-[#fafafa] truncate">
                        {item.basename}
                      </span>
                      <span
                        className={`font-mono text-[9px] font-semibold px-1 py-0.2 rounded tabular-nums shrink-0 ${
                          isAmberHot
                            ? "bg-[#f59e0b]/20 text-[#f59e0b]"
                            : isMintWarm
                              ? "bg-[#21ffc0]/15 text-[#21ffc0]"
                              : "bg-white/[0.06] text-[#888888]"
                        }`}
                      >
                        {item.touches}x
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-1 text-[9px] font-mono">
                      <span className="text-[#777777] truncate">
                        {item.dir || "./"}
                      </span>
                      <span className="tabular-nums shrink-0">
                        <span className="text-[#21ffc0]">+{item.insertions}</span>
                        {item.deletions > 0 ? (
                          <span className="text-[#fb7185] ml-1">-{item.deletions}</span>
                        ) : null}
                      </span>
                    </div>

                    {item.touchedInCurrent ? (
                      <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[#21ffc0] shadow-[0_0_6px_#21ffc0]" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}

          {/* Ranked Churn Breakdown List */}
          <div className="mt-1 pt-2.5 border-t border-white/[0.08]">
            <div className="micro-label mb-2">TOP CHURN RANKING</div>
            <div className="flex flex-col gap-1">
              {hotspots.slice(0, 7).map((item, i) => (
                <button
                  key={`rank-${item.path}`}
                  type="button"
                  onClick={() => onInspectFile(item.path)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] text-[#5c5c5c] tabular-nums w-4">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <FileCode2 className="w-3.5 h-3.5 text-[#777777] shrink-0" />
                    <span className="font-mono text-[11px] text-[#d4d4d4] truncate">
                      {item.path}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-12 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          item.heat >= 0.78 ? "bg-[#f59e0b]" : "bg-[#21ffc0]"
                        }`}
                        style={{ width: `${Math.max(12, Math.round(item.heat * 100))}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-[#888888] tabular-nums w-9 text-right">
                      {Math.round(item.heat * 100)}%
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 02: SYNTAX-STYLED UNIFIED DIFF VIEWER */}
      {activeTab === "diff" ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-white/[0.08] bg-[#0e0e0e] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="micro-label truncate">{diffContextLabel}</div>
              <div className="font-mono text-[11px] text-[#fafafa] truncate mt-0.5">
                {activeDiff?.filePath || "Select a file or commit"}
              </div>
            </div>
            {activeDiff ? (
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold shrink-0">
                <RollingNumber
                  value={activeDiff.insertions}
                  prefix="+"
                  className="text-[#21ffc0]"
                />
                <span className="text-[#444444]">/</span>
                <RollingNumber
                  value={activeDiff.deletions}
                  prefix="-"
                  className="text-[#fb7185]"
                />
              </div>
            ) : null}
          </div>

          <div className="flex-1 overflow-auto bg-[#0a0a0a] font-mono text-[11px] leading-[1.6]">
            {diffLoading ? (
              <div className="p-6 text-center text-[#777777]">Computing unified diff...</div>
            ) : !activeDiff || activeDiff.lines.length === 0 ? (
              <div className="p-6 text-center text-[#666666]">
                No line changes to display for this selection.
              </div>
            ) : (
              <div className="min-w-max py-1">
                {activeDiff.lines.map((line, i) => {
                  if (line.kind === "header") {
                    return (
                      <div
                        key={i}
                        className="px-3 py-0.5 text-[10px] text-[#777777] bg-[#111111] border-y border-white/[0.04]"
                      >
                        {line.content}
                      </div>
                    );
                  }
                  if (line.kind === "hunk") {
                    return (
                      <div
                        key={i}
                        className="px-3 py-1 text-[10px] text-[#38bdf8] bg-[#38bdf8]/[0.07] border-y border-[#38bdf8]/15"
                      >
                        {line.content}
                      </div>
                    );
                  }

                  const isAdd = line.kind === "add";
                  const isDel = line.kind === "del";

                  return (
                    <div
                      key={i}
                      className={`flex items-stretch px-2 ${
                        isAdd
                          ? "bg-[#21ffc0]/[0.09] text-[#d9fff4]"
                          : isDel
                            ? "bg-[#fb7185]/[0.1] text-[#ffd4dc]"
                            : "text-[#a3a3a3] hover:bg-white/[0.02]"
                      }`}
                    >
                      <span className="w-8 pr-2 text-right text-[10px] text-[#525252] select-none tabular-nums shrink-0">
                        {line.oldLineno ?? ""}
                      </span>
                      <span className="w-8 pr-2 text-right text-[10px] text-[#525252] select-none tabular-nums shrink-0 border-r border-white/[0.06]">
                        {line.newLineno ?? ""}
                      </span>
                      <span
                        className={`w-5 text-center select-none font-bold shrink-0 ${
                          isAdd
                            ? "text-[#21ffc0]"
                            : isDel
                              ? "text-[#fb7185]"
                              : "text-[#404040]"
                        }`}
                      >
                        {isAdd ? "+" : isDel ? "-" : " "}
                      </span>
                      <span className="whitespace-pre pr-4">{line.content}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 03: COMMIT METADATA INSPECTOR */}
      {activeTab === "metadata" ? (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          {!activeCommit ? (
            <div className="p-6 text-center text-xs text-[#777777]">No commit selected.</div>
          ) : (
            <>
              <div className="tactile-card rounded-xl p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {activeCommit.isMerge ? (
                      <GitMerge className="w-4 h-4 text-[#f59e0b]" />
                    ) : (
                      <GitCommitHorizontal className="w-4 h-4 text-[#21ffc0]" />
                    )}
                    <span className="font-mono text-xs font-bold text-[#21ffc0]">
                      {activeCommit.shortSha}
                    </span>
                    {activeCommit.isHead ? (
                      <span className="px-1.5 py-0.5 rounded bg-[#21ffc0]/15 text-[#21ffc0] font-mono text-[9px] font-semibold">
                        HEAD
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => void copySha(activeCommit.sha)}
                    className="tactile-button px-2 py-1 rounded-md inline-flex items-center gap-1 font-mono text-[10px] text-[#aaaaaa] hover:text-[#fafafa] cursor-pointer"
                  >
                    {copiedSha ? (
                      <>
                        <Check className="w-3 h-3 text-[#21ffc0]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy SHA
                      </>
                    )}
                  </button>
                </div>

                <div className="text-sm font-semibold text-[#fafafa] tracking-tight leading-snug">
                  {activeCommit.summary}
                </div>

                {activeCommit.message !== activeCommit.summary ? (
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#999999] bg-[#0a0a0a] rounded-lg p-2 border border-white/[0.08]">
                    {activeCommit.message}
                  </pre>
                ) : null}

                {/* Branches & Tags */}
                {activeCommit.branches.length > 0 || activeCommit.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeCommit.branches.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#38bdf8]/12 border border-[#38bdf8]/35 font-mono text-[10px] text-[#38bdf8]"
                      >
                        <GitBranch className="w-2.5 h-2.5" />
                        {b}
                      </span>
                    ))}
                    {activeCommit.tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#f59e0b]/12 border border-[#f59e0b]/35 font-mono text-[10px] text-[#f59e0b]"
                      >
                        <Tag className="w-2.5 h-2.5" />
                        {t}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* Author & Timestamp Telemetry */}
              <div className="tactile-card rounded-xl p-3 flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#888888]">
                    <User className="w-3.5 h-3.5" />
                    Author
                  </span>
                  <span className="font-mono text-[11px] text-[#fafafa] truncate">
                    {activeCommit.authorName}{" "}
                    <span className="text-[#666666]">&lt;{activeCommit.authorEmail}&gt;</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#888888]">
                    <Clock className="w-3.5 h-3.5" />
                    Committed
                  </span>
                  <span className="font-mono text-[11px] text-[#d4d4d4] tabular-nums">
                    {new Date(activeCommit.timestamp * 1000).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#888888]">Full Hash</span>
                  <span className="font-mono text-[10px] text-[#777777] truncate max-w-[200px]">
                    {activeCommit.sha}
                  </span>
                </div>
              </div>

              {/* Parent Commits */}
              <div className="tactile-card rounded-xl p-3">
                <div className="micro-label mb-2">
                  PARENTS ({activeCommit.parents.length})
                </div>
                {activeCommit.parents.length === 0 ? (
                  <div className="font-mono text-[11px] text-[#666666]">
                    Root commit (no parents)
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {activeCommit.parents.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => onJumpToSha(p)}
                        className="tactile-button px-2 py-1 rounded-md inline-flex items-center gap-1 font-mono text-[11px] text-[#38bdf8] hover:text-[#21ffc0] cursor-pointer"
                      >
                        {p.slice(0, 7)}
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Files Changed in This Commit */}
              <div className="tactile-card rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="micro-label">
                    FILES CHANGED ({activeCommit.filesChanged.length})
                  </span>
                  <span className="font-mono text-[10px] tabular-nums">
                    <span className="text-[#21ffc0]">+{activeCommit.insertions}</span>
                    <span className="mx-1 text-[#555555]">/</span>
                    <span className="text-[#fb7185]">-{activeCommit.deletions}</span>
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  {activeCommit.filesChanged.map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => onInspectFile(f.path)}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-[#0e0e0e] hover:bg-white/[0.06] border border-white/[0.06] text-left cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-mono text-[9px] font-bold px-1 rounded ${
                            f.status === "Added"
                              ? "bg-[#21ffc0]/15 text-[#21ffc0]"
                              : f.status === "Deleted"
                                ? "bg-[#fb7185]/15 text-[#fb7185]"
                                : "bg-[#f59e0b]/15 text-[#f59e0b]"
                          }`}
                        >
                          {f.status[0]}
                        </span>
                        <span className="font-mono text-[11px] text-[#e5e5e5] truncate">
                          {f.path}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums shrink-0">
                        <span className="text-[#21ffc0]">+{f.insertions}</span>
                        {f.deletions > 0 ? (
                          <span className="text-[#fb7185] ml-1">-{f.deletions}</span>
                        ) : null}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}
    </aside>
  );
};
