import React, { useState, useRef, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  GitBranch,
  Layers,
  Plus,
  Check,
  ArchiveRestore,
  Archive,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import type { BranchInfo, StashEntry } from "../../types/git";
import { SegmentedControl } from "./SegmentedControl";

interface BranchStashWalletProps {
  headBranch: string;
  branches: BranchInfo[];
  stashes: StashEntry[];
  hasWorkingChanges: boolean;
  onCheckoutBranch: (branchName: string) => Promise<void>;
  onCreateBranch: (branchName: string) => Promise<void>;
  onStashSave: (message?: string) => Promise<void>;
  onStashPop: (index: number) => Promise<void>;
}

/**
 * shipbits.dev-inspired layered physical Wallet Drawer for Branches & Stashes.
 * Stacked cards overlap subtly in resting state and fan out smoothly on hover/focus
 * for one-click Checkout or Stash Pop.
 */
export const BranchStashWallet: React.FC<BranchStashWalletProps> = ({
  headBranch,
  branches,
  stashes,
  hasWorkingChanges,
  onCheckoutBranch,
  onCreateBranch,
  onStashSave,
  onStashPop,
}) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"branches" | "stashes">("branches");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [newBranchName, setNewBranchName] = useState("");
  const [stashMessage, setStashMessage] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener("mousedown", onPointerDown);
    }
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const handleCheckout = async (name: string) => {
    if (name === headBranch) return;
    setBusyKey(`branch:${name}`);
    try {
      await onCheckoutBranch(name);
      setOpen(false);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newBranchName.trim().replace(/\s+/g, "-");
    if (!cleaned) return;
    setBusyKey("create-branch");
    try {
      await onCreateBranch(cleaned);
      setNewBranchName("");
      setOpen(false);
    } finally {
      setBusyKey(null);
    }
  };

  const handleStashSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey("stash-save");
    try {
      await onStashSave(stashMessage.trim() || undefined);
      setStashMessage("");
      setTab("stashes");
    } finally {
      setBusyKey(null);
    }
  };

  const handleStashPop = async (index: number) => {
    setBusyKey(`stash:${index}`);
    try {
      await onStashPop(index);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`tactile-button h-9 px-3 rounded-lg inline-flex items-center gap-2 text-xs font-medium cursor-pointer ${
          open ? "border-[#21ffc0]/50 shadow-mint-glow" : ""
        }`}
        title="Open Branch & Stash Wallet"
      >
        <GitBranch className="w-3.5 h-3.5 text-[#21ffc0]" />
        <span className="font-mono text-[#fafafa] max-w-[130px] truncate">{headBranch}</span>
        {stashes.length > 0 ? (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#f59e0b]/15 text-[#f59e0b] font-mono text-[10px] tabular-nums">
            <Layers className="w-2.5 h-2.5" />
            {stashes.length}
          </span>
        ) : null}
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#888888] transition-transform duration-200 ${
            open ? "rotate-180 text-[#21ffc0]" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="absolute left-0 top-11 z-50 w-[356px] rounded-xl tactile-surface p-3 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.95)]"
          >
            {/* Header + Tab Switcher */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
              <div>
                <div className="micro-label">BRANCH & STASH WALLET</div>
                <div className="text-[11px] text-[#999999] mt-0.5">
                  Hover stack to fan cards • click to checkout or pop
                </div>
              </div>
              <SegmentedControl
                layoutId="wallet-tab-pill"
                size="sm"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "branches", label: "Branches", badge: branches.length },
                  { value: "stashes", label: "Stashes", badge: stashes.length },
                ]}
              />
            </div>

            {tab === "branches" ? (
              <div className="mt-3">
                {/* New Branch Inline Input */}
                <form onSubmit={handleCreateBranch} className="flex items-center gap-1.5 mb-3">
                  <input
                    type="text"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="feat/new-branch-name"
                    className="flex-1 h-8 rounded-lg bg-[#0a0a0a] border border-white/[0.12] px-2.5 font-mono text-[11px] text-[#fafafa] placeholder:text-[#555555] focus:outline-none focus:border-[#21ffc0]/60"
                  />
                  <button
                    type="submit"
                    disabled={!newBranchName.trim() || busyKey === "create-branch"}
                    className="tactile-button-mint h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Branch
                  </button>
                </form>

                {/* Stacked Physical Branch Cards */}
                <div
                  className="relative flex flex-col pt-1 max-h-[268px] overflow-y-auto pr-0.5"
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {branches.map((branch, idx) => {
                    const isHead = branch.isHead || branch.name === headBranch;
                    const isMain = branch.name === "main" || branch.name === "master";
                    const isHovered = hoveredIdx === idx;
                    const pushDown = hoveredIdx !== null && idx > hoveredIdx ? 10 : 0;

                    return (
                      <motion.button
                        key={branch.name}
                        type="button"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onClick={() => void handleCheckout(branch.name)}
                        disabled={busyKey !== null}
                        animate={{
                          y: isHovered ? -4 : pushDown,
                          scale: isHovered ? 1.015 : 1,
                        }}
                        transition={{ type: "spring", stiffness: 420, damping: 28 }}
                        style={{
                          marginTop: idx === 0 ? 0 : -10,
                          zIndex: isHovered ? 30 : idx + 1,
                        }}
                        className={`relative w-full text-left rounded-xl px-3 py-2.5 border transition-colors cursor-pointer ${
                          isHead
                            ? "bg-gradient-to-b from-[#172621] to-[#121715] border-[#21ffc0]/45 shadow-[inset_0_1px_0_rgba(33,255,192,0.22),0_10px_22px_-10px_rgba(0,0,0,0.9)]"
                            : "bg-gradient-to-b from-[#1b1b1b] to-[#141414] border-white/[0.13] hover:border-[#38bdf8]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_10px_20px_-10px_rgba(0,0,0,0.9)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-mono text-[9px] tabular-nums ${
                                isHead ? "text-[#21ffc0]" : "text-[#666666]"
                              }`}
                            >
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <GitBranch
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isHead
                                  ? "text-[#21ffc0]"
                                  : isMain
                                    ? "text-[#fafafa]"
                                    : "text-[#38bdf8]"
                              }`}
                            />
                            <span className="font-mono text-xs font-semibold text-[#fafafa] truncate">
                              {branch.name}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {branch.ahead > 0 ? (
                              <span className="font-mono text-[10px] text-[#21ffc0] tabular-nums">
                                ↑{branch.ahead}
                              </span>
                            ) : null}
                            {branch.behind > 0 ? (
                              <span className="font-mono text-[10px] text-[#38bdf8] tabular-nums">
                                ↓{branch.behind}
                              </span>
                            ) : null}
                            {isHead ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#21ffc0]/15 text-[#21ffc0] font-mono text-[9px] font-semibold">
                                <Check className="w-2.5 h-2.5" />
                                HEAD
                              </span>
                            ) : (
                              <span className="font-mono text-[9px] text-[#888888] uppercase">
                                {busyKey === `branch:${branch.name}` ? "Switching..." : "Checkout"}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#8e8e8e] truncate">
                            {branch.lastCommitSummary}
                          </span>
                          <span className="font-mono text-[10px] text-[#5e5e5e] shrink-0">
                            {branch.targetSha.slice(0, 7)}
                          </span>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mt-3">
                {/* Save Stash Input */}
                <form onSubmit={handleStashSave} className="flex items-center gap-1.5 mb-3">
                  <input
                    type="text"
                    value={stashMessage}
                    onChange={(e) => setStashMessage(e.target.value)}
                    placeholder="Optional stash note..."
                    className="flex-1 h-8 rounded-lg bg-[#0a0a0a] border border-white/[0.12] px-2.5 font-mono text-[11px] text-[#fafafa] placeholder:text-[#555555] focus:outline-none focus:border-[#f59e0b]/60"
                  />
                  <button
                    type="submit"
                    disabled={!hasWorkingChanges || busyKey === "stash-save"}
                    title={
                      hasWorkingChanges
                        ? "Stash current working changes"
                        : "Working tree is clean"
                    }
                    className="tactile-button h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium text-[#f59e0b] disabled:opacity-40 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Stash
                  </button>
                </form>

                {stashes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.12] bg-[#0d0d0d] p-5 text-center">
                    <Sparkles className="w-5 h-5 text-[#555555] mx-auto mb-1.5" />
                    <div className="text-xs font-medium text-[#999999]">No Stash Cards Saved</div>
                    <div className="text-[11px] text-[#666666] mt-0.5">
                      Edit a file and click Stash to tuck WIP work into this wallet.
                    </div>
                  </div>
                ) : (
                  <div
                    className="relative flex flex-col pt-1 max-h-[260px] overflow-y-auto pr-0.5"
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {stashes.map((stash, idx) => {
                      const isHovered = hoveredIdx === idx;
                      const pushDown = hoveredIdx !== null && idx > hoveredIdx ? 10 : 0;
                      return (
                        <motion.div
                          key={`${stash.index}-${stash.oid}`}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          animate={{
                            y: isHovered ? -4 : pushDown,
                            scale: isHovered ? 1.015 : 1,
                          }}
                          transition={{ type: "spring", stiffness: 420, damping: 28 }}
                          style={{
                            marginTop: idx === 0 ? 0 : -10,
                            zIndex: isHovered ? 30 : idx + 1,
                          }}
                          className="relative rounded-xl px-3 py-2.5 border bg-gradient-to-b from-[#1e1a14] to-[#151310] border-[#f59e0b]/35 shadow-[inset_0_1px_0_rgba(245,158,11,0.16),0_10px_20px_-10px_rgba(0,0,0,0.9)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] text-[#f59e0b] font-semibold">
                              stash@{"{"}
                              {stash.index}
                              {"}"}
                            </span>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleStashPop(stash.index)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#21ffc0]/15 hover:bg-[#21ffc0]/25 text-[#21ffc0] font-mono text-[10px] font-semibold transition-colors cursor-pointer"
                            >
                              <ArchiveRestore className="w-3 h-3" />
                              {busyKey === `stash:${stash.index}` ? "Popping..." : "Pop"}
                            </button>
                          </div>
                          <div className="mt-1 text-xs text-[#fafafa] truncate">
                            {stash.message}
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-[#777777]">
                            <span>on {stash.branch}</span>
                            <span>{stash.oid.slice(0, 7)}</span>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
