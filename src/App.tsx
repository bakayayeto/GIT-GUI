import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DownloadCloud, FolderOpen, X, AlertTriangle, Sparkles, RefreshCw } from "lucide-react";
import { gitBridge, isTauriRuntime, pickLocalFolder } from "./services/gitBridge";
import { checkForAppUpdate, type UpdateAvailability } from "./services/updater";
import { timeMachineAudio } from "./audio/timeMachineAudio";
import type {
  CommandLogEntry,
  FileDiff,
  RepoTimelineData,
  WorkingStatus,
} from "./types/git";
import {
  CommandLogBar,
  TopControlBar,
  WorkingTreeDrawer,
} from "./components/GitControlDeck";
import { CommitDagCanvas } from "./components/CommitDagCanvas";
import { TimelineScrubber, type PlaybackSpeed } from "./components/TimelineScrubber";
import { HotspotPanel, type InspectorTab } from "./components/HotspotPanel";

const EMPTY_STATUS: WorkingStatus = { staged: [], unstaged: [], clean: true };

function nowClock(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function App() {
  const isTauri = useMemo(() => isTauriRuntime(), []);

  const [activeDemoId, setActiveDemoId] = useState<string>("ya-yey");
  const [repo, setRepo] = useState<RepoTimelineData | null>(null);
  const [workingStatus, setWorkingStatus] = useState<WorkingStatus>(EMPTY_STATUS);
  const [repoFiles, setRepoFiles] = useState<string[]>([]);

  // Scrubber & selection state
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>("1x");
  const [highlightSha, setHighlightSha] = useState<string | null>(null);

  // Inspector & Diff state
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("hotspots");
  const [activeDiff, setActiveDiff] = useState<FileDiff | null>(null);
  const [diffContextLabel, setDiffContextLabel] = useState<string>("COMMIT DIFF");
  const [diffLoading, setDiffLoading] = useState<boolean>(false);
  const [selectedWorkingFile, setSelectedWorkingFile] = useState<{
    path: string;
    staged: boolean;
  } | null>(null);

  // Telemetry, Audio, Modals & Logs
  const [syncLatencyMs, setSyncLatencyMs] = useState<number>(12);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [logs, setLogs] = useState<CommandLogEntry[]>([]);

  // Signed Auto-Updater State (Tauri Desktop)
  const [availableUpdate, setAvailableUpdate] = useState<UpdateAvailability | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [installingUpdate, setInstallingUpdate] = useState<boolean>(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);

  // Clone Modal
  const [cloneOpen, setCloneOpen] = useState<boolean>(false);
  const [cloneUrl, setCloneUrl] = useState<string>("https://github.com/bakayayeto/ya-yey.git");
  const [cloneTarget, setCloneTarget] = useState<string>("");
  const [cloneToken, setCloneToken] = useState<string>("");

  const pushLog = useCallback(
    (
      command: string,
      durationMs: number,
      status: CommandLogEntry["status"] = "ok",
      detail?: string
    ) => {
      const clampedMs = Math.max(1, Math.round(durationMs));
      setSyncLatencyMs(clampedMs);
      setLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          command,
          timestamp: nowClock(),
          status,
          durationMs: clampedMs,
          detail,
        },
        ...prev.slice(0, 49),
      ]);
    },
    []
  );

  const loadCommitDiff = useCallback(
    async (repoPath: string, commitSha: string, filePath?: string) => {
      setDiffLoading(true);
      try {
        const diff = await gitBridge.getCommitDiff(repoPath, commitSha, filePath);
        setActiveDiff(diff);
        setDiffContextLabel(
          filePath
            ? `COMMIT ${commitSha.slice(0, 7)} • ${filePath}`
            : `COMMIT ${commitSha.slice(0, 7)} FULL PATCH`
        );
      } catch (err) {
        setErrorBanner(String(err));
      } finally {
        setDiffLoading(false);
      }
    },
    []
  );

  const loadRepository = useCallback(
    async (pathOrDemoId: string, cliLabel?: string, jumpToEnd = true) => {
      const t0 = performance.now();
      setBusyAction("open");
      setErrorBanner(null);
      setIsPlaying(false);
      try {
        const data = await gitBridge.openRepository(pathOrDemoId);
        const status = await gitBridge.getWorkingStatus(data.repoPath);
        const files = !isTauri ? await gitBridge.listRepoFiles(data.repoPath) : [];

        setRepo(data);
        setWorkingStatus(status);
        setRepoFiles(files);
        setSelectedWorkingFile(null);

        const targetIdx = jumpToEnd
          ? Math.max(0, data.commits.length - 1)
          : Math.min(currentIndex, Math.max(0, data.commits.length - 1));
        setCurrentIndex(targetIdx);

        const elapsed = performance.now() - t0;
        pushLog(
          cliLabel || `git log --graph --all --stat (${data.repoName})`,
          elapsed,
          "ok",
          `${data.commits.length} commits • ${data.branches.length} branches`
        );

        const activeCommit = data.commits[targetIdx];
        if (activeCommit) {
          void loadCommitDiff(data.repoPath, activeCommit.sha);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorBanner(msg);
        pushLog(`git open ${pathOrDemoId}`, performance.now() - t0, "error", msg);
      } finally {
        setBusyAction(null);
      }
    },
    [currentIndex, isTauri, loadCommitDiff, pushLog]
  );

  // Initial load on mount: auto-load ya-yey demo in Web mode
  const didBootRef = useRef(false);
  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;
    if (!isTauri) {
      void loadRepository("ya-yey", "git status && git log --graph --all (bakayayeto/ya-yey)");
    }
  }, [isTauri, loadRepository]);

  // Automatic silent Ed25519 signed update check on desktop launch
  const handleCheckUpdate = useCallback(
    async (silent = false) => {
      if (!isTauri) return;
      const t0 = performance.now();
      setCheckingUpdate(true);
      try {
        const found = await checkForAppUpdate();
        setAvailableUpdate(found);
        if (found) {
          timeMachineAudio.playPull();
          pushLog(
            `git-ui-updater --verify-ed25519`,
            performance.now() - t0,
            "info",
            `v${found.version} ready to install`
          );
        } else if (!silent) {
          pushLog(
            `git-ui-updater --check`,
            performance.now() - t0,
            "ok",
            "Git UI is up to date"
          );
        }
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : String(err);
          pushLog("git-ui-updater --check", performance.now() - t0, "error", msg);
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [isTauri, pushLog]
  );

  const handleInstallUpdate = async () => {
    if (!availableUpdate || installingUpdate) return;
    setInstallingUpdate(true);
    setUpdateProgress(0);
    setErrorBanner(null);
    try {
      await availableUpdate.install((pct) => setUpdateProgress(pct));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(`Auto-update failed: ${msg}`);
      setInstallingUpdate(false);
    }
  };

  useEffect(() => {
    if (!isTauri) return;
    const timer = window.setTimeout(() => {
      void handleCheckUpdate(true);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [isTauri, handleCheckUpdate]);

  const handleSelectDemoRepo = (demoId: string) => {
    setActiveDemoId(demoId);
    const desc = gitBridge.demoRepos.find((d) => d.id === demoId);
    void loadRepository(demoId, `git switch-repo ${desc?.slug ?? demoId}`);
  };

  const handleOpenFolder = async () => {
    const picked = await pickLocalFolder();
    if (!picked) return;
    await loadRepository(picked, `cd "${picked}" && git log --graph --all`);
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneUrl.trim()) return;
    const t0 = performance.now();
    setBusyAction("clone");
    setErrorBanner(null);
    try {
      const target =
        cloneTarget.trim() ||
        cloneUrl
          .trim()
          .split("/")
          .pop()
          ?.replace(/\.git$/, "") ||
        "cloned-repo";
      const data = await gitBridge.cloneRepository(
        cloneUrl.trim(),
        target,
        cloneToken.trim() || undefined
      );
      const status = await gitBridge.getWorkingStatus(data.repoPath);
      const files = !isTauri ? await gitBridge.listRepoFiles(data.repoPath) : [];
      setRepo(data);
      setWorkingStatus(status);
      setRepoFiles(files);
      setCurrentIndex(Math.max(0, data.commits.length - 1));
      setCloneOpen(false);
      timeMachineAudio.playPull();
      pushLog(`git clone ${cloneUrl.trim()} ${target}`, performance.now() - t0, "ok", data.repoName);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog(`git clone ${cloneUrl.trim()}`, performance.now() - t0, "error", msg);
    } finally {
      setBusyAction(null);
    }
  };

  // Scrubber index step with mechanical tick / merge chime
  const handleScrubTo = useCallback(
    (nextIdx: number) => {
      if (!repo || repo.commits.length === 0) return;
      const clamped = Math.max(0, Math.min(repo.commits.length - 1, nextIdx));
      if (clamped === currentIndex) return;
      setCurrentIndex(clamped);
      setSelectedWorkingFile(null);

      const commit = repo.commits[clamped];
      if (commit?.isMerge) {
        timeMachineAudio.playMerge();
      } else {
        const pitch = 0.88 + (clamped / Math.max(1, repo.commits.length - 1)) * 0.28;
        timeMachineAudio.playTick(pitch);
      }

      if (commit && inspectorTab === "diff") {
        void loadCommitDiff(repo.repoPath, commit.sha);
      }
    },
    [repo, currentIndex, inspectorTab, loadCommitDiff]
  );

  // Sync commit diff whenever switching to Diff tab with no working file selected
  useEffect(() => {
    if (inspectorTab === "diff" && repo && !selectedWorkingFile) {
      const commit = repo.commits[currentIndex];
      if (commit) {
        void loadCommitDiff(repo.repoPath, commit.sha);
      }
    }
  }, [inspectorTab, repo, currentIndex, selectedWorkingFile, loadCommitDiff]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying || !repo || repo.commits.length <= 1) return;
    const intervalMs = speed === "5x" ? 160 : speed === "2x" ? 380 : 760;
    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => {
        if (prev >= repo.commits.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        const next = prev + 1;
        const c = repo.commits[next];
        if (c?.isMerge) {
          timeMachineAudio.playMerge();
        } else {
          timeMachineAudio.playTick(0.9 + (next / Math.max(1, repo.commits.length - 1)) * 0.25);
        }
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speed, repo]);

  // Global keyboard shortcuts: Space (Play/Pause), Left/Right arrows (Step)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditing) return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((playing) => {
          if (!playing && repo && currentIndex >= repo.commits.length - 1) {
            setCurrentIndex(0);
          }
          return !playing;
        });
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIsPlaying(false);
        handleScrubTo(currentIndex - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        handleScrubTo(currentIndex + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentIndex, handleScrubTo, repo]);

  // Working Tree Actions
  const handleSelectWorkingFile = async (filePath: string, staged: boolean) => {
    if (!repo) return;
    setSelectedWorkingFile({ path: filePath, staged });
    setInspectorTab("diff");
    setDiffLoading(true);
    const t0 = performance.now();
    try {
      const diff = await gitBridge.getFileDiff(repo.repoPath, filePath, staged);
      setActiveDiff(diff);
      setDiffContextLabel(staged ? "STAGED INDEX DIFF" : "WORKING TREE DIFF");
      pushLog(
        staged ? `git diff --cached -- ${filePath}` : `git diff -- ${filePath}`,
        performance.now() - t0
      );
    } catch (err) {
      setErrorBanner(String(err));
    } finally {
      setDiffLoading(false);
    }
  };

  const handleStageFile = async (filePath: string) => {
    if (!repo) return;
    const t0 = performance.now();
    try {
      const status = await gitBridge.stageFile(repo.repoPath, filePath);
      setWorkingStatus(status);
      timeMachineAudio.playTick(1.18);
      pushLog(`git add -- ${filePath}`, performance.now() - t0);
    } catch (err) {
      setErrorBanner(String(err));
    }
  };

  const handleUnstageFile = async (filePath: string) => {
    if (!repo) return;
    const t0 = performance.now();
    try {
      const status = await gitBridge.unstageFile(repo.repoPath, filePath);
      setWorkingStatus(status);
      timeMachineAudio.playTick(0.86);
      pushLog(`git restore --staged -- ${filePath}`, performance.now() - t0);
    } catch (err) {
      setErrorBanner(String(err));
    }
  };

  const handleStageAll = async () => {
    if (!repo) return;
    const t0 = performance.now();
    try {
      const status = await gitBridge.stageAll(repo.repoPath);
      setWorkingStatus(status);
      timeMachineAudio.playTick(1.24);
      pushLog("git add -A", performance.now() - t0, "ok", `${status.staged.length} staged`);
    } catch (err) {
      setErrorBanner(String(err));
    }
  };

  const handleDiscardFile = async (filePath: string) => {
    if (!repo) return;
    const t0 = performance.now();
    try {
      const status = await gitBridge.discardFileChanges(repo.repoPath, filePath);
      setWorkingStatus(status);
      timeMachineAudio.playDiscard();
      if (selectedWorkingFile?.path === filePath) {
        setSelectedWorkingFile(null);
      }
      pushLog(`git checkout -- ${filePath}`, performance.now() - t0, "info", "Reverted to HEAD");
    } catch (err) {
      setErrorBanner(String(err));
    }
  };

  const handleCreateCommit = async (summary: string, description: string, amend: boolean) => {
    if (!repo) return;
    const fullMessage = description ? `${summary}\n\n${description}` : summary;
    const t0 = performance.now();
    setBusyAction("commit");
    setErrorBanner(null);
    try {
      const created = await gitBridge.createCommit(repo.repoPath, fullMessage, amend);
      const updatedRepo = await gitBridge.openRepository(repo.repoPath);
      const status = await gitBridge.getWorkingStatus(repo.repoPath);

      setRepo(updatedRepo);
      setWorkingStatus(status);
      setSelectedWorkingFile(null);

      const newIdx = updatedRepo.commits.findIndex((c) => c.sha === created.sha);
      setCurrentIndex(newIdx >= 0 ? newIdx : Math.max(0, updatedRepo.commits.length - 1));
      setHighlightSha(created.sha);
      timeMachineAudio.playCommit();

      const safeSummary = summary.replace(/"/g, '\\"');
      pushLog(
        amend ? `git commit --amend -m "${safeSummary}"` : `git commit -m "${safeSummary}"`,
        performance.now() - t0,
        "ok",
        created.shortSha
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog(`git commit -m "${summary}"`, performance.now() - t0, "error", msg);
    } finally {
      setBusyAction(null);
    }
  };

  // Branch & Stash Actions
  const handleCheckoutBranch = async (branchName: string) => {
    if (!repo) return;
    const t0 = performance.now();
    setErrorBanner(null);
    try {
      const data = await gitBridge.checkoutBranch(repo.repoPath, branchName);
      const status = await gitBridge.getWorkingStatus(repo.repoPath);
      setRepo(data);
      setWorkingStatus(status);
      const headIdx = data.commits.findIndex((c) => c.isHead);
      if (headIdx >= 0) setCurrentIndex(headIdx);
      timeMachineAudio.playTick(1.1);
      pushLog(`git checkout ${branchName}`, performance.now() - t0, "ok", `HEAD -> ${branchName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog(`git checkout ${branchName}`, performance.now() - t0, "error", msg);
    }
  };

  const handleCreateBranch = async (branchName: string) => {
    if (!repo) return;
    const t0 = performance.now();
    setErrorBanner(null);
    try {
      const activeCommit = repo.commits[currentIndex];
      const data = await gitBridge.createBranch(repo.repoPath, branchName, activeCommit?.sha);
      setRepo(data);
      timeMachineAudio.playCommit();
      pushLog(
        `git checkout -b ${branchName}${activeCommit ? ` ${activeCommit.shortSha}` : ""}`,
        performance.now() - t0,
        "ok",
        `Created & switched to ${branchName}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog(`git checkout -b ${branchName}`, performance.now() - t0, "error", msg);
    }
  };

  const handleStashSave = async (message?: string) => {
    if (!repo) return;
    const t0 = performance.now();
    setErrorBanner(null);
    try {
      const bas = await gitBridge.stashSave(repo.repoPath, message);
      const status = await gitBridge.getWorkingStatus(repo.repoPath);
      setRepo((prev) => (prev ? { ...prev, branches: bas.branches, stashes: bas.stashes } : prev));
      setWorkingStatus(status);
      timeMachineAudio.playTick(0.95);
      pushLog(
        message ? `git stash push -u -m "${message}"` : "git stash push -u",
        performance.now() - t0,
        "ok",
        `Saved to stash@{0}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog("git stash push -u", performance.now() - t0, "error", msg);
    }
  };

  const handleStashPop = async (index: number) => {
    if (!repo) return;
    const t0 = performance.now();
    setErrorBanner(null);
    try {
      const bas = await gitBridge.stashPop(repo.repoPath, index);
      const status = await gitBridge.getWorkingStatus(repo.repoPath);
      setRepo((prev) => (prev ? { ...prev, branches: bas.branches, stashes: bas.stashes } : prev));
      setWorkingStatus(status);
      timeMachineAudio.playPull();
      pushLog(`git stash pop stash@{${index}}`, performance.now() - t0, "ok", "Restored working changes");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog(`git stash pop stash@{${index}}`, performance.now() - t0, "error", msg);
    }
  };

  // Remote Sync (Pull & Push)
  const handlePull = async () => {
    if (!repo) return;
    const t0 = performance.now();
    setBusyAction("pull");
    setErrorBanner(null);
    try {
      const res = await gitBridge.gitPull(repo.repoPath);
      const updated = await gitBridge.openRepository(repo.repoPath);
      const status = await gitBridge.getWorkingStatus(repo.repoPath);
      setRepo(updated);
      setWorkingStatus(status);
      if (res.updatedCommits > 0) {
        setCurrentIndex(Math.max(0, updated.commits.length - 1));
        setHighlightSha(updated.headSha);
      }
      timeMachineAudio.playPull();
      pushLog(res.command, performance.now() - t0, "ok", res.summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog(`git pull origin ${repo.headBranch}`, performance.now() - t0, "error", msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePush = async () => {
    if (!repo) return;
    const t0 = performance.now();
    setBusyAction("push");
    setErrorBanner(null);
    try {
      const res = await gitBridge.gitPush(repo.repoPath);
      const updated = await gitBridge.openRepository(repo.repoPath);
      setRepo(updated);
      timeMachineAudio.playPush();
      pushLog(res.command, performance.now() - t0, "ok", res.summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(msg);
      pushLog(`git push origin ${repo.headBranch}`, performance.now() - t0, "error", msg);
    } finally {
      setBusyAction(null);
    }
  };

  // Demo Scratchpad File I/O
  const handleReadDemoFile = async (filePath: string) => {
    if (!repo) return "";
    return gitBridge.readRepoFile(repo.repoPath, filePath);
  };

  const handleWriteDemoFile = async (filePath: string, content: string) => {
    if (!repo) return;
    const t0 = performance.now();
    await gitBridge.writeRepoFile(repo.repoPath, filePath, content);
    const status = await gitBridge.getWorkingStatus(repo.repoPath);
    const files = await gitBridge.listRepoFiles(repo.repoPath);
    setWorkingStatus(status);
    setRepoFiles(files);
    timeMachineAudio.playTick(1.15);
    pushLog(`# saved working-tree edits -> ${filePath}`, performance.now() - t0, "info");
    void handleSelectWorkingFile(filePath, false);
  };

  // Compute live Hotspot Concentration Score for TelemetryPill 03
  const hotspotScore = useMemo(() => {
    if (!repo || repo.commits.length === 0) return 0;
    const slice = repo.commits.slice(0, currentIndex + 1);
    const counts = new Map<string, number>();
    let total = 0;
    for (const c of slice) {
      for (const f of c.filesChanged) {
        const w = Math.max(1, f.insertions + f.deletions);
        counts.set(f.path, (counts.get(f.path) ?? 0) + w);
        total += w;
      }
    }
    if (total === 0) return 100;
    const sorted = [...counts.values()].sort((a, b) => b - a);
    const top3 = sorted.slice(0, 3).reduce((a, b) => a + b, 0);
    return Math.min(99.9, Math.max(42.0, (top3 / total) * 100));
  }, [repo, currentIndex]);

  const activeCommit = repo?.commits[currentIndex] ?? null;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0a0a0a] text-[#fafafa] overflow-hidden">
      {/* Top Quick-Action Toolbar & Telemetry Pills */}
      <TopControlBar
        repo={repo}
        workingStatus={workingStatus}
        isTauri={isTauri}
        demoRepos={gitBridge.demoRepos}
        activeDemoId={activeDemoId}
        syncLatencyMs={syncLatencyMs}
        hotspotScore={hotspotScore}
        isMuted={isMuted}
        busyAction={busyAction}
        checkingUpdate={checkingUpdate}
        updateVersion={availableUpdate?.version ?? null}
        onOpenFolder={() => void handleOpenFolder()}
        onSelectDemoRepo={handleSelectDemoRepo}
        onOpenCloneModal={() => setCloneOpen(true)}
        onPull={() => void handlePull()}
        onPush={() => void handlePush()}
        onCheckoutBranch={handleCheckoutBranch}
        onCreateBranch={handleCreateBranch}
        onStashSave={handleStashSave}
        onStashPop={handleStashPop}
        onCheckUpdate={() => void handleCheckUpdate(false)}
        onToggleMute={() => setIsMuted(timeMachineAudio.toggleMute())}
      />

      {/* Signed Auto-Update Ready Banner (Tauri Desktop) */}
      <AnimatePresence>
        {availableUpdate ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-[#21ffc0]/10 border-b border-[#21ffc0]/35 px-4 py-1.5 flex items-center justify-between gap-3 text-xs shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#21ffc0] shrink-0" />
              <span className="font-mono text-[11px] text-[#21ffc0] font-semibold shrink-0">
                v{availableUpdate.version} AVAILABLE
              </span>
              <span className="text-[#d4d4d4] text-[11px] truncate">
                Signed Ed25519 update ready ({availableUpdate.currentVersion} → {availableUpdate.version})
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {installingUpdate ? (
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#21ffc0]">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {updateProgress !== null ? `Downloading ${updateProgress}%` : "Installing..."}
                  </span>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleInstallUpdate()}
                    className="tactile-button-mint h-7 px-3 rounded-md text-[11px] font-bold cursor-pointer"
                  >
                    Update &amp; Restart
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvailableUpdate(null)}
                    className="text-[#888888] hover:text-[#fafafa] cursor-pointer"
                    title="Dismiss update banner"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Non-blocking Error Banner */}
      <AnimatePresence>
        {errorBanner ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-[#fb7185]/12 border-b border-[#fb7185]/35 px-4 py-1.5 flex items-center justify-between gap-2 text-xs text-[#ffd4dc] shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-[#fb7185] shrink-0" />
              <span className="font-mono text-[11px] truncate">{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-[#fb7185] hover:text-[#fafafa] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Main 3-Pane Studio Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left: Working Tree & Commit Composer */}
        <WorkingTreeDrawer
          repo={repo}
          workingStatus={workingStatus}
          selectedDiffFile={selectedWorkingFile}
          isTauri={isTauri}
          repoFiles={repoFiles}
          busyAction={busyAction}
          onSelectWorkingFile={(p, s) => void handleSelectWorkingFile(p, s)}
          onStageFile={(p) => void handleStageFile(p)}
          onUnstageFile={(p) => void handleUnstageFile(p)}
          onStageAll={() => void handleStageAll()}
          onDiscardFile={(p) => void handleDiscardFile(p)}
          onCreateCommit={handleCreateCommit}
          onReadDemoFile={handleReadDemoFile}
          onWriteDemoFile={handleWriteDemoFile}
        />

        {/* Center: High-DPI Commit DAG Canvas + Bottom Time-Machine Scrubber */}
        <section className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
          {!repo && isTauri ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="tactile-surface rounded-2xl p-8 max-w-md flex flex-col items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-[#0d0d0d] border border-[#21ffc0]/40 flex items-center justify-center shadow-mint-glow">
                  <FolderOpen className="w-6 h-6 text-[#21ffc0]" />
                </div>
                <div>
                  <h1 className="text-lg font-bold tracking-display">
                    Open a Local Git Repository
                  </h1>
                  <p className="text-xs text-[#888888] mt-1 leading-relaxed">
                    Git UI runs natively on Rust + libgit2 for instant 60fps DAG traversal,
                    time-machine scrubbing, and staging.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleOpenFolder()}
                    className="tactile-button-mint h-9 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Open Local Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setCloneOpen(true)}
                    className="tactile-button h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <DownloadCloud className="w-4 h-4 text-[#38bdf8]" />
                    Clone URL
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <CommitDagCanvas
              commits={repo?.commits ?? []}
              currentIndex={currentIndex}
              selectedSha={activeCommit?.sha ?? null}
              highlightSha={highlightSha}
              onSelectCommit={(idx) => {
                setIsPlaying(false);
                handleScrubTo(idx);
              }}
            />
          )}

          {/* Bottom Time-Machine Scrubber */}
          <TimelineScrubber
            commits={repo?.commits ?? []}
            currentIndex={currentIndex}
            isPlaying={isPlaying}
            speed={speed}
            onIndexChange={(next) => {
              setIsPlaying(false);
              handleScrubTo(next);
            }}
            onTogglePlay={() => {
              setIsPlaying((playing) => {
                if (!playing && repo && currentIndex >= repo.commits.length - 1) {
                  setCurrentIndex(0);
                }
                return !playing;
              });
            }}
            onSpeedChange={setSpeed}
          />
        </section>

        {/* Right: Hotspots / Diff / Metadata Inspector */}
        <HotspotPanel
          commits={repo?.commits ?? []}
          currentIndex={currentIndex}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          activeDiff={activeDiff}
          diffContextLabel={diffContextLabel}
          diffLoading={diffLoading}
          onInspectFile={(filePath) => {
            if (!repo || !activeCommit) return;
            setSelectedWorkingFile(null);
            setInspectorTab("diff");
            void loadCommitDiff(repo.repoPath, activeCommit.sha, filePath);
          }}
          onJumpToSha={(sha) => {
            if (!repo) return;
            const idx = repo.commits.findIndex((c) => c.sha === sha);
            if (idx >= 0) handleScrubTo(idx);
          }}
        />
      </main>

      {/* Live Equivalent Git CLI Command Log Footer */}
      <CommandLogBar logs={logs} />

      {/* Clone Repository Modal */}
      <AnimatePresence>
        {cloneOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setCloneOpen(false);
            }}
          >
            <motion.form
              initial={{ scale: 0.96, y: 12, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.96, y: 8, opacity: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              onSubmit={handleCloneSubmit}
              className="w-full max-w-md tactile-surface rounded-2xl p-5 flex flex-col gap-3.5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="micro-label">CLONE REMOTE REPOSITORY</div>
                  <h2 className="text-sm font-bold text-[#fafafa] mt-0.5">
                    {isTauri ? "Clone to Local Disk (libgit2)" : "Clone into Browser Sandbox"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCloneOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/[0.06] text-[#888888] hover:text-[#fafafa] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col gap-1">
                <label className="micro-label">REPOSITORY URL</label>
                <input
                  type="text"
                  required
                  value={cloneUrl}
                  onChange={(e) => setCloneUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo.git"
                  className="h-9 rounded-lg bg-[#0a0a0a] border border-white/[0.12] px-3 font-mono text-xs text-[#fafafa] focus:outline-none focus:border-[#21ffc0]/60"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="micro-label">
                  {isTauri ? "TARGET FOLDER PATH" : "SANDBOX WORKSPACE NAME"}
                </label>
                <input
                  type="text"
                  value={cloneTarget}
                  onChange={(e) => setCloneTarget(e.target.value)}
                  placeholder={isTauri ? "C:\\Projects\\my-repo" : "optional-folder-name"}
                  className="h-9 rounded-lg bg-[#0a0a0a] border border-white/[0.12] px-3 font-mono text-xs text-[#fafafa] focus:outline-none focus:border-[#21ffc0]/60"
                />
              </div>

              {isTauri ? (
                <div className="flex flex-col gap-1">
                  <label className="micro-label">PERSONAL ACCESS TOKEN (OPTIONAL)</label>
                  <input
                    type="password"
                    value={cloneToken}
                    onChange={(e) => setCloneToken(e.target.value)}
                    placeholder="ghp_... (for private HTTPS repos)"
                    className="h-9 rounded-lg bg-[#0a0a0a] border border-white/[0.12] px-3 font-mono text-xs text-[#fafafa] focus:outline-none focus:border-[#21ffc0]/60"
                  />
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCloneOpen(false)}
                  className="tactile-button h-9 px-3.5 rounded-lg text-xs font-medium text-[#aaaaaa] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction === "clone"}
                  className="tactile-button-mint h-9 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <DownloadCloud className="w-3.5 h-3.5" />
                  <span>{busyAction === "clone" ? "Cloning..." : "Clone Repository"}</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default App;
