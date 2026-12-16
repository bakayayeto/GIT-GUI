import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  FolderOpen,
  DownloadCloud,
  ArrowDownToLine,
  ArrowUpFromLine,
  Volume2,
  VolumeX,
  Plus,
  Minus,
  RotateCcw,
  CheckCheck,
  GitCommitHorizontal,
  Terminal,
  Copy,
  Check,
  ChevronUp,
  ChevronDown,
  FileEdit,
  Save,
  X,
  Cpu,
  HardDrive,
  RefreshCw,
  Download,
} from "lucide-react";
import { RELEASES_LATEST_URL } from "../services/updater";
import type {
  CommandLogEntry,
  DemoRepoDescriptor,
  RepoTimelineData,
  WorkingFile,
  WorkingStatus,
} from "../types/git";
import { RollingNumber } from "./ui/RollingNumber";
import { TelemetryPill } from "./ui/TelemetryPill";
import { BranchStashWallet } from "./ui/BranchStashWallet";

interface TopToolbarProps {
  repo: RepoTimelineData | null;
  workingStatus: WorkingStatus;
  isTauri: boolean;
  demoRepos: DemoRepoDescriptor[];
  activeDemoId: string;
  syncLatencyMs: number;
  hotspotScore: number;
  isMuted: boolean;
  busyAction: string | null;
  checkingUpdate: boolean;
  updateVersion: string | null;
  onOpenFolder: () => void;
  onSelectDemoRepo: (demoId: string) => void;
  onOpenCloneModal: () => void;
  onPull: () => void;
  onPush: () => void;
  onCheckoutBranch: (branchName: string) => Promise<void>;
  onCreateBranch: (branchName: string) => Promise<void>;
  onStashSave: (message?: string) => Promise<void>;
  onStashPop: (index: number) => Promise<void>;
  onCheckUpdate: () => void;
  onToggleMute: () => void;
}

export const TopControlBar: React.FC<TopToolbarProps> = ({
  repo,
  workingStatus,
  isTauri,
  demoRepos,
  activeDemoId,
  syncLatencyMs,
  hotspotScore,
  isMuted,
  busyAction,
  checkingUpdate,
  updateVersion,
  onOpenFolder,
  onSelectDemoRepo,
  onOpenCloneModal,
  onPull,
  onPush,
  onCheckoutBranch,
  onCreateBranch,
  onStashSave,
  onStashPop,
  onCheckUpdate,
  onToggleMute,
}) => {
  const dirtyCount = workingStatus.staged.length + workingStatus.unstaged.length;

  return (
    <header className="tactile-surface border-x-0 border-t-0 px-3.5 py-2 flex items-center justify-between gap-3 shrink-0 z-40">
      {/* Left: Brand + Repo Picker + Quick Actions */}
      <div className="flex items-center gap-2 min-w-0">
        {/* Git UI Emblem */}
        <div className="flex items-center gap-2 pr-2 border-r border-white/[0.1]">
          <div className="relative h-8 w-8 rounded-lg bg-[#0d0d0d] border border-[#21ffc0]/40 flex items-center justify-center shadow-[inset_0_1px_0_rgba(33,255,192,0.2),0_0_16px_-4px_rgba(33,255,192,0.35)]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#21ffc0] shadow-[0_0_10px_#21ffc0]" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#38bdf8] border border-[#0a0a0a]" />
          </div>
          <div className="leading-tight hidden sm:block">
            <div className="text-sm font-bold tracking-display text-[#fafafa] flex items-center gap-1.5">
              Git UI
              <span
                className={`font-mono text-[9px] px-1.5 py-0.5 rounded border ${
                  isTauri
                    ? "bg-[#21ffc0]/12 border-[#21ffc0]/40 text-[#21ffc0]"
                    : "bg-[#38bdf8]/12 border-[#38bdf8]/35 text-[#38bdf8]"
                }`}
              >
                {isTauri ? "RUST NATIVE" : "LIVE SANDBOX"}
              </span>
            </div>
            <div className="font-mono text-[10px] text-[#777777] truncate max-w-[170px]">
              {repo?.repoName || "Loading repository..."}
            </div>
          </div>
        </div>

        {/* Open Folder (Desktop) or Demo Repo Selector (Web) */}
        {isTauri ? (
          <button
            type="button"
            onClick={onOpenFolder}
            className="tactile-button h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[#fafafa] cursor-pointer"
            title="Open local Git repository"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#21ffc0]" />
            <span>Open Folder</span>
          </button>
        ) : (
          <div className="relative flex items-center">
            <FolderOpen className="w-3.5 h-3.5 text-[#21ffc0] absolute left-2.5 pointer-events-none" />
            <select
              value={activeDemoId}
              onChange={(e) => onSelectDemoRepo(e.target.value)}
              style={{ WebkitAppearance: "none", MozAppearance: "none", appearance: "none" }}
              className="tactile-button h-9 pl-8 pr-7 rounded-lg text-xs font-mono text-[#fafafa] bg-[#161616] focus:outline-none focus:border-[#21ffc0]/50 cursor-pointer appearance-none"
              title="Switch interactive LightningFS demo repository"
            >
              {demoRepos.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#121212] text-[#fafafa]">
                  {d.slug}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#777777] absolute right-2 pointer-events-none" />
          </div>
        )}

        {/* Clone */}
        <button
          type="button"
          onClick={onOpenCloneModal}
          className="tactile-button h-9 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[#d4d4d4] hover:text-[#fafafa] cursor-pointer"
          title="Clone remote repository"
        >
          <DownloadCloud className="w-3.5 h-3.5 text-[#888888]" />
          <span className="hidden md:inline">Clone</span>
        </button>

        {/* Branch & Stash Wallet */}
        {repo ? (
          <BranchStashWallet
            headBranch={repo.headBranch}
            branches={repo.branches}
            stashes={repo.stashes}
            hasWorkingChanges={!workingStatus.clean}
            onCheckoutBranch={onCheckoutBranch}
            onCreateBranch={onCreateBranch}
            onStashSave={onStashSave}
            onStashPop={onStashPop}
          />
        ) : null}

        {/* Pull & Push */}
        <div className="flex items-center gap-1.5 pl-1">
          <button
            type="button"
            onClick={onPull}
            disabled={busyAction !== null}
            className="tactile-button h-9 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[#38bdf8] hover:border-[#38bdf8]/50 disabled:opacity-45 cursor-pointer"
            title="Fetch & fast-forward Pull from origin"
          >
            <ArrowDownToLine
              className={`w-3.5 h-3.5 ${busyAction === "pull" ? "animate-bounce" : ""}`}
            />
            <span>Pull</span>
          </button>

          <button
            type="button"
            onClick={onPush}
            disabled={busyAction !== null}
            className="tactile-button h-9 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[#fafafa] hover:border-[#21ffc0]/50 disabled:opacity-45 cursor-pointer"
            title="Push active branch commits to origin"
          >
            <ArrowUpFromLine
              className={`w-3.5 h-3.5 text-[#21ffc0] ${busyAction === "push" ? "animate-bounce" : ""}`}
            />
            <span>Push</span>
            {(repo?.unpushedCount ?? 0) > 0 ? (
              <span className="px-1.5 py-0.5 rounded bg-[#21ffc0]/15 border border-[#21ffc0]/35 text-[#21ffc0] text-[10px] font-semibold">
                <RollingNumber value={repo?.unpushedCount ?? 0} padLength={2} prefix="↑ " />
              </span>
            ) : null}
          </button>
        </div>
      </div>

      {/* Right: shipbits.dev Telemetry Pills + Audio Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden xl:flex items-center gap-2">
          <TelemetryPill
            index="01"
            label="REPOSITORY STATUS"
            value={workingStatus.clean ? "Optimal • Clean" : `${dirtyCount} Pending`}
            tone={workingStatus.clean ? "mint" : "amber"}
            pulse={!workingStatus.clean}
          />
          <TelemetryPill
            index="02"
            label="SYNC LATENCY"
            value={<RollingNumber value={syncLatencyMs} suffix="ms" />}
            sublabel={repo ? `${repo.storageKb}KB` : undefined}
            tone="cyan"
          />
          <TelemetryPill
            index="03"
            label="HOTSPOT SCORE"
            value={`${hotspotScore.toFixed(1)}%`}
            sublabel={repo ? `${repo.totalLocEstimate} LOC` : undefined}
            tone={hotspotScore > 75 ? "amber" : "mint"}
          />
        </div>

        {isTauri ? (
          <button
            type="button"
            onClick={onCheckUpdate}
            disabled={checkingUpdate}
            className={`tactile-button h-9 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              updateVersion
                ? "border-[#21ffc0]/55 text-[#21ffc0] shadow-mint-glow"
                : "text-[#aaaaaa] hover:text-[#fafafa]"
            }`}
            title={
              updateVersion
                ? `Update v${updateVersion} ready to install`
                : "Check for signed Ed25519 auto-updates"
            }
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? "animate-spin text-[#21ffc0]" : ""}`} />
            <span className="hidden 2xl:inline">
              {updateVersion ? `v${updateVersion}` : "Updates"}
            </span>
          </button>
        ) : (
          <a
            href={RELEASES_LATEST_URL}
            target="_blank"
            rel="noreferrer"
            className="tactile-button h-9 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[#21ffc0] border-[#21ffc0]/35 hover:border-[#21ffc0]/70 cursor-pointer"
            title="Download signed Windows auto-updating installer (.exe / .msi)"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Install .exe</span>
          </a>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          className={`tactile-button h-9 w-9 rounded-lg inline-flex items-center justify-center cursor-pointer ${
            isMuted ? "text-[#666666]" : "text-[#21ffc0] border-[#21ffc0]/35"
          }`}
          title={isMuted ? "Unmute mechanical tick & chime audio" : "Mute audio feedback"}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};

// ============================================================================
// Left Working Tree & Commit Composer Drawer
// ============================================================================

interface WorkingTreeDrawerProps {
  repo: RepoTimelineData | null;
  workingStatus: WorkingStatus;
  selectedDiffFile: { path: string; staged: boolean } | null;
  isTauri: boolean;
  repoFiles: string[];
  busyAction: string | null;
  onSelectWorkingFile: (path: string, staged: boolean) => void;
  onStageFile: (path: string) => void;
  onUnstageFile: (path: string) => void;
  onStageAll: () => void;
  onDiscardFile: (path: string) => void;
  onCreateCommit: (summary: string, description: string, amend: boolean) => Promise<void>;
  onReadDemoFile: (path: string) => Promise<string>;
  onWriteDemoFile: (path: string, content: string) => Promise<void>;
}

const STATUS_BADGE: Record<string, { letter: string; cls: string }> = {
  Modified: { letter: "M", cls: "bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/35" },
  Added: { letter: "A", cls: "bg-[#21ffc0]/15 text-[#21ffc0] border-[#21ffc0]/35" },
  Deleted: { letter: "D", cls: "bg-[#fb7185]/15 text-[#fb7185] border-[#fb7185]/35" },
  Untracked: { letter: "U", cls: "bg-[#38bdf8]/15 text-[#38bdf8] border-[#38bdf8]/35" },
  Renamed: { letter: "R", cls: "bg-[#c084fc]/15 text-[#c084fc] border-[#c084fc]/35" },
};

export const WorkingTreeDrawer: React.FC<WorkingTreeDrawerProps> = ({
  repo,
  workingStatus,
  selectedDiffFile,
  isTauri,
  repoFiles,
  busyAction,
  onSelectWorkingFile,
  onStageFile,
  onUnstageFile,
  onStageAll,
  onDiscardFile,
  onCreateCommit,
  onReadDemoFile,
  onWriteDemoFile,
}) => {
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [amend, setAmend] = useState(false);
  const [confirmDiscardPath, setConfirmDiscardPath] = useState<string | null>(null);

  // Built-in Demo Scratchpad editor state
  const [scratchOpen, setScratchOpen] = useState(false);
  const [scratchPath, setScratchPath] = useState("");
  const [scratchContent, setScratchContent] = useState("");
  const [scratchSaved, setScratchSaved] = useState(false);

  const openScratchpadFor = async (filePath: string) => {
    setScratchPath(filePath);
    const text = await onReadDemoFile(filePath);
    setScratchContent(text);
    setScratchOpen(true);
    setScratchSaved(false);
  };

  const handleSaveScratchpad = async () => {
    const cleanPath = scratchPath.trim().replace(/^\/+/, "");
    if (!cleanPath) return;
    await onWriteDemoFile(cleanPath, scratchContent);
    setScratchSaved(true);
    setTimeout(() => setScratchSaved(false), 1200);
  };

  const handleCommitSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!summary.trim()) return;
    if (!amend && workingStatus.staged.length === 0) return;
    await onCreateCommit(summary.trim(), description.trim(), amend);
    setSummary("");
    setDescription("");
    setAmend(false);
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void handleCommitSubmit();
    }
  };

  const renderFileRow = (file: WorkingFile) => {
    const badge = STATUS_BADGE[file.status] ?? STATUS_BADGE.Modified;
    const isSelected =
      selectedDiffFile?.path === file.path && selectedDiffFile?.staged === file.staged;
    const confirming = !file.staged && confirmDiscardPath === file.path;

    return (
      <div
        key={`${file.staged ? "s" : "u"}:${file.path}`}
        className={`group rounded-lg px-2 py-1.5 border transition-colors ${
          isSelected
            ? "bg-[#21ffc0]/[0.09] border-[#21ffc0]/40"
            : "bg-[#141414]/80 border-transparent hover:border-white/[0.1] hover:bg-[#1a1a1a]"
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => onSelectWorkingFile(file.path, file.staged)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            <span
              className={`font-mono text-[9px] font-bold w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${badge.cls}`}
            >
              {badge.letter}
            </span>
            <span className="font-mono text-[11px] text-[#e5e5e5] truncate" title={file.path}>
              {file.path}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {!isTauri ? (
              <button
                type="button"
                onClick={() => void openScratchpadFor(file.path)}
                className="p-1 rounded text-[#777777] hover:text-[#38bdf8] hover:bg-white/[0.06] cursor-pointer"
                title="Edit file in Demo Scratchpad"
              >
                <FileEdit className="w-3 h-3" />
              </button>
            ) : null}

            {file.staged ? (
              <button
                type="button"
                onClick={() => onUnstageFile(file.path)}
                className="p-1 rounded text-[#888888] hover:text-[#f59e0b] hover:bg-[#f59e0b]/15 cursor-pointer"
                title="Unstage file (-)"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmDiscardPath(confirming ? null : file.path)}
                  className={`p-1 rounded cursor-pointer ${
                    confirming
                      ? "bg-[#fb7185]/20 text-[#fb7185]"
                      : "text-[#777777] hover:text-[#fb7185] hover:bg-[#fb7185]/15"
                  }`}
                  title="Discard working-tree changes (↺)"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onStageFile(file.path)}
                  className="p-1 rounded text-[#888888] hover:text-[#21ffc0] hover:bg-[#21ffc0]/15 cursor-pointer"
                  title="Stage file (+)"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Inline Discard Confirmation (Zero Browser Alerts) */}
        <AnimatePresence>
          {confirming ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-1.5 pt-1.5 border-t border-[#fb7185]/25 flex items-center justify-between gap-2 text-[10px]">
                <span className="font-mono text-[#fb7185]">Revert to HEAD?</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscardPath(null)}
                    className="px-2 py-0.5 rounded bg-white/[0.06] text-[#aaaaaa] hover:text-[#fafafa] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDiscardPath(null);
                      onDiscardFile(file.path);
                    }}
                    className="px-2 py-0.5 rounded bg-[#fb7185]/20 border border-[#fb7185]/50 text-[#fb7185] font-semibold hover:bg-[#fb7185]/30 cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    );
  };

  const canCommit =
    summary.trim().length > 0 &&
    (amend || workingStatus.staged.length > 0) &&
    busyAction === null;

  return (
    <aside className="w-[310px] xl:w-[330px] shrink-0 h-full tactile-surface border-y-0 border-l-0 flex flex-col overflow-hidden">
      {/* Drawer Header */}
      <div className="px-3 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div>
          <div className="micro-label">WORKING TREE</div>
          <div className="text-xs font-semibold text-[#fafafa] mt-0.5 flex items-center gap-2">
            <span>Changes</span>
            <span className="font-mono text-[10px] text-[#888888] tabular-nums">
              {workingStatus.staged.length} staged • {workingStatus.unstaged.length} unstaged
            </span>
          </div>
        </div>
        {!isTauri ? (
          <button
            type="button"
            onClick={() => {
              if (!scratchOpen) {
                const defaultFile =
                  workingStatus.unstaged[0]?.path || repoFiles[0] || "src/scratchpad.ts";
                void openScratchpadFor(defaultFile);
              } else {
                setScratchOpen(false);
              }
            }}
            className={`tactile-button h-7 px-2 rounded-md inline-flex items-center gap-1 font-mono text-[10px] cursor-pointer ${
              scratchOpen ? "border-[#38bdf8]/50 text-[#38bdf8]" : "text-[#aaaaaa]"
            }`}
            title="Edit or create a file in Demo Mode"
          >
            <FileEdit className="w-3 h-3" />
            <span>{scratchOpen ? "Close Editor" : "Scratchpad"}</span>
          </button>
        ) : null}
      </div>

      {/* Optional Demo Mode Quick File Scratchpad */}
      <AnimatePresence>
        {scratchOpen && !isTauri ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-b border-white/[0.1] bg-[#0d0d0d] overflow-hidden"
          >
            <div className="p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-1.5">
                <select
                  value={repoFiles.includes(scratchPath) ? scratchPath : "__custom__"}
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") {
                      void openScratchpadFor(e.target.value);
                    }
                  }}
                  className="flex-1 h-7 rounded bg-[#141414] border border-white/[0.12] px-2 font-mono text-[10px] text-[#fafafa] focus:outline-none focus:border-[#21ffc0]/50"
                >
                  {repoFiles.map((f) => (
                    <option key={f} value={f} className="bg-[#121212]">
                      {f}
                    </option>
                  ))}
                  {!repoFiles.includes(scratchPath) ? (
                    <option value="__custom__">{scratchPath || "new file..."}</option>
                  ) : null}
                </select>
                <button
                  type="button"
                  onClick={() => setScratchOpen(false)}
                  className="p-1 text-[#777777] hover:text-[#fafafa] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <input
                type="text"
                value={scratchPath}
                onChange={(e) => setScratchPath(e.target.value)}
                placeholder="src/new-module.ts"
                className="h-7 rounded bg-[#141414] border border-white/[0.12] px-2 font-mono text-[10px] text-[#38bdf8] focus:outline-none focus:border-[#21ffc0]/50"
              />

              <textarea
                value={scratchContent}
                onChange={(e) => setScratchContent(e.target.value)}
                rows={5}
                spellCheck={false}
                className="w-full rounded-lg bg-[#080808] border border-white/[0.12] p-2 font-mono text-[10px] text-[#e5e5e5] leading-relaxed focus:outline-none focus:border-[#21ffc0]/50 resize-none"
              />

              <button
                type="button"
                onClick={() => void handleSaveScratchpad()}
                className="tactile-button-mint h-7 rounded-md inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold cursor-pointer"
              >
                {scratchSaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                <span>{scratchSaved ? "Saved to Working Tree" : "Save File to Working Tree"}</span>
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Scrollable Staged & Unstaged Lists */}
      <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-3">
        {/* STAGED SECTION */}
        <div>
          <div className="flex items-center justify-between px-1 mb-1.5">
            <span className="micro-label flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#21ffc0]" />
              STAGED ({workingStatus.staged.length})
            </span>
          </div>
          {workingStatus.staged.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.08] px-3 py-2.5 text-[11px] text-[#5e5e5e] text-center">
              Stage files below to include in next commit
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {workingStatus.staged.map(renderFileRow)}
            </div>
          )}
        </div>

        {/* UNSTAGED SECTION */}
        <div>
          <div className="flex items-center justify-between px-1 mb-1.5">
            <span className="micro-label flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b]" />
              UNSTAGED ({workingStatus.unstaged.length})
            </span>
            {workingStatus.unstaged.length > 0 ? (
              <button
                type="button"
                onClick={onStageAll}
                className="inline-flex items-center gap-1 font-mono text-[10px] text-[#21ffc0] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" />
                Stage All
              </button>
            ) : null}
          </div>
          {workingStatus.unstaged.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.08] px-3 py-2.5 text-[11px] text-[#5e5e5e] text-center">
              Working directory clean
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {workingStatus.unstaged.map(renderFileRow)}
            </div>
          )}
        </div>
      </div>

      {/* Repo Storage / LOC Mini Telemetry Strip */}
      {repo ? (
        <div className="px-3 py-1.5 border-t border-white/[0.07] bg-[#0e0e0e] flex items-center justify-between text-[10px] font-mono text-[#777777]">
          <span className="inline-flex items-center gap-1">
            <Cpu className="w-3 h-3 text-[#21ffc0]" />
            <RollingNumber value={repo.totalLocEstimate} formatCommas suffix=" LOC" />
          </span>
          <span className="inline-flex items-center gap-1">
            <HardDrive className="w-3 h-3 text-[#38bdf8]" />
            <RollingNumber value={repo.storageKb} formatCommas suffix=" KB" />
          </span>
        </div>
      ) : null}

      {/* Commit Composer */}
      <form
        onSubmit={handleCommitSubmit}
        onKeyDown={handleComposerKeyDown}
        className="p-3 border-t border-white/[0.1] bg-[#101010] flex flex-col gap-2"
      >
        <div className="flex items-center justify-between">
          <span className="micro-label">COMMIT COMPOSER</span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={amend}
              onChange={(e) => setAmend(e.target.checked)}
              className="accent-[#21ffc0] rounded cursor-pointer"
            />
            <span className="font-mono text-[10px] text-[#888888]">Amend HEAD</span>
          </label>
        </div>

        <input
          type="text"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder={
            amend ? "Amended commit summary..." : "feat(scope): concise commit summary"
          }
          className="h-8 rounded-lg bg-[#0a0a0a] border border-white/[0.12] px-2.5 text-xs text-[#fafafa] placeholder:text-[#555555] focus:outline-none focus:border-[#21ffc0]/60"
        />

        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="Optional commit body..."
          className="rounded-lg bg-[#0a0a0a] border border-white/[0.12] px-2.5 py-1.5 text-[11px] font-mono text-[#d4d4d4] placeholder:text-[#505050] focus:outline-none focus:border-[#21ffc0]/50 resize-none"
        />

        <button
          type="submit"
          disabled={!canCommit}
          className="tactile-button-mint h-9 rounded-lg inline-flex items-center justify-between px-3 text-xs font-bold disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <GitCommitHorizontal className="w-4 h-4" />
            <span>
              {busyAction === "commit"
                ? "Committing..."
                : amend
                  ? "Amend Commit"
                  : `Commit (${workingStatus.staged.length})`}
            </span>
          </span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/20 text-[#050505]">
            Ctrl+↵
          </kbd>
        </button>
      </form>
    </aside>
  );
};

// ============================================================================
// Live Git CLI Command Log Bar (Footer)
// ============================================================================

interface CommandLogBarProps {
  logs: CommandLogEntry[];
}

export const CommandLogBar: React.FC<CommandLogBarProps> = ({ logs }) => {
  const [expanded, setExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const latest = logs[0];

  const handleCopy = async (entry: CommandLogEntry) => {
    try {
      await navigator.clipboard.writeText(entry.command);
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId(null), 1200);
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative bg-[#080808] border-t border-white/[0.1] shrink-0 z-30">
      <AnimatePresence>
        {expanded ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="absolute bottom-full left-0 right-0 max-h-[220px] overflow-y-auto bg-[#0c0c0c] border-t border-white/[0.14] shadow-[0_-18px_40px_rgba(0,0,0,0.9)] px-4 py-2.5"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="micro-label">EQUIVALENT GIT CLI AUDIT TRAIL ({logs.length})</span>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="font-mono text-[10px] text-[#777777] hover:text-[#fafafa] cursor-pointer"
              >
                Collapse
              </button>
            </div>
            <div className="flex flex-col gap-1">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 font-mono text-[11px] py-1 px-2 rounded hover:bg-white/[0.04]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        entry.status === "error"
                          ? "bg-[#fb7185]"
                          : entry.status === "info"
                            ? "bg-[#38bdf8]"
                            : "bg-[#21ffc0]"
                      }`}
                    />
                    <span className="text-[#555555] shrink-0">{entry.timestamp}</span>
                    <span className="text-[#21ffc0] shrink-0">$</span>
                    <span className="text-[#e5e5e5] truncate">{entry.command}</span>
                    {entry.detail ? (
                      <span className="text-[#777777] truncate hidden md:inline">
                        — {entry.detail}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-[#666666] tabular-nums">
                      {entry.durationMs}ms
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(entry)}
                      className="text-[#666666] hover:text-[#fafafa] cursor-pointer"
                      title="Copy command"
                    >
                      {copiedId === entry.id ? (
                        <Check className="w-3 h-3 text-[#21ffc0]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="h-8 px-3.5 flex items-center justify-between gap-3 font-mono text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[#21ffc0] shrink-0" />
          <span className="text-[#666666] shrink-0">$</span>
          <span className="text-[#d4d4d4] truncate">
            {latest ? latest.command : "git status --short"}
          </span>
          {latest?.detail ? (
            <span className="text-[#6e6e6e] truncate hidden lg:inline">• {latest.detail}</span>
          ) : null}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {latest ? (
            <span className="text-[10px] text-[#666666] tabular-nums">{latest.durationMs}ms</span>
          ) : null}
          {latest ? (
            <button
              type="button"
              onClick={() => void handleCopy(latest)}
              className="text-[#777777] hover:text-[#fafafa] cursor-pointer"
              title="Copy latest git CLI command"
            >
              {copiedId === latest.id ? (
                <Check className="w-3 h-3 text-[#21ffc0]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[10px] text-[#888888] hover:text-[#21ffc0] cursor-pointer"
          >
            <span>Log ({logs.length})</span>
            {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          </button>
        </div>
      </div>
    </div>
  );
};
