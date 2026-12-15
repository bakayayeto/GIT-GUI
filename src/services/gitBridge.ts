import LightningFS from "@isomorphic-git/lightning-fs";
import git from "isomorphic-git";
import { invoke } from "@tauri-apps/api/core";
import type {
  BranchesAndStashes,
  BranchInfo,
  CommitNode,
  FileChurn,
  FileDiff,
  RepoTimelineData,
  StashEntry,
  SyncResult,
  WorkingFile,
  WorkingStatus,
} from "../types/git";
import { computeUnifiedDiff } from "../utils/diffUtil";
import { DEMO_REPO_BLUEPRINTS, DEMO_REPO_LIST } from "./demoRepos";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function pickLocalFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Select a Local Git Repository",
  });
  return typeof selected === "string" ? selected : null;
}

// ============================================================================
// Browser Demo Engine (isomorphic-git + @isomorphic-git/lightning-fs)
// ============================================================================

interface StoredDemoStash {
  oid: string;
  branch: string;
  message: string;
  files: Record<string, string | null>;
}

interface DemoRepoRuntimeMeta {
  unpushedCount: number;
  pullCursor: number;
  remoteUrl: string;
  stashes: StoredDemoStash[];
}

class BrowserDemoGitEngine {
  private fs: LightningFS;
  private pfs: LightningFS["promises"];
  private seededRepos = new Set<string>();
  private metaByDir = new Map<string, DemoRepoRuntimeMeta>();
  private treeCache = new Map<string, Map<string, string>>();
  private decoder = new TextDecoder();

  constructor() {
    this.fs = new LightningFS("chronogit-v1");
    this.pfs = this.fs.promises;
  }

  private normalizeDir(repoIdOrPath: string): string {
    if (repoIdOrPath.startsWith("/")) return repoIdOrPath;
    return `/repos/${repoIdOrPath}`;
  }

  private async ensureParentDir(fullPath: string): Promise<void> {
    const parts = fullPath.split("/").filter(Boolean);
    parts.pop();
    let current = "";
    for (const part of parts) {
      current += `/${part}`;
      try {
        await this.pfs.mkdir(current);
      } catch {
        // Directory already exists
      }
    }
  }

  private async pathExists(fullPath: string): Promise<boolean> {
    try {
      await this.pfs.stat(fullPath);
      return true;
    } catch {
      return false;
    }
  }

  private async writeText(fullPath: string, content: string): Promise<void> {
    await this.ensureParentDir(fullPath);
    await this.pfs.writeFile(fullPath, content, "utf8");
  }

  private async readTextOrNull(fullPath: string): Promise<string | null> {
    try {
      const raw = await this.pfs.readFile(fullPath, "utf8");
      return typeof raw === "string" ? raw : this.decoder.decode(raw);
    } catch {
      return null;
    }
  }

  private async ensureSeeded(repoIdOrPath: string): Promise<string> {
    const cleanId = repoIdOrPath.replace(/^\/repos\//, "");
    const dir = this.normalizeDir(cleanId);
    if (this.seededRepos.has(dir)) return dir;

    const blueprint = DEMO_REPO_BLUEPRINTS[cleanId] ?? DEMO_REPO_BLUEPRINTS["ya-yey"];

    if (!this.metaByDir.has(dir)) {
      this.metaByDir.set(dir, {
        unpushedCount: blueprint.initialUnpushed,
        pullCursor: 0,
        remoteUrl: blueprint.descriptor.remoteUrl,
        stashes: blueprint.initialStashes.map((s, idx) => ({
          oid: `stash${idx}a9f2${cleanId.slice(0, 4)}`,
          branch: s.branch,
          message: s.message,
          files: { ...s.files },
        })),
      });
    }

    const alreadyHasGit = await this.pathExists(`${dir}/.git/HEAD`);
    if (alreadyHasGit) {
      this.seededRepos.add(dir);
      return dir;
    }

    await this.ensureParentDir(`${dir}/placeholder`);
    try {
      await this.pfs.mkdir(dir);
    } catch {
      // exists
    }

    await git.init({ fs: this.fs, dir, defaultBranch: "main" });
    const nowSec = Math.floor(Date.now() / 1000);
    const createdBranches = new Set<string>(["main"]);

    for (const spec of blueprint.commits) {
      if (spec.createBranchFrom && !createdBranches.has(spec.branch)) {
        await git.checkout({ fs: this.fs, dir, ref: spec.createBranchFrom, force: true });
        await git.branch({ fs: this.fs, dir, ref: spec.branch, checkout: true });
        createdBranches.add(spec.branch);
      } else {
        const currentBranch = await git.currentBranch({ fs: this.fs, dir });
        if (currentBranch !== spec.branch && createdBranches.has(spec.branch)) {
          await git.checkout({ fs: this.fs, dir, ref: spec.branch, force: true });
        }
      }

      const timestamp = nowSec - spec.hoursAgo * 3600;
      const author = {
        name: spec.authorName,
        email: spec.authorEmail,
        timestamp,
        timezoneOffset: 0,
      };

      let commitOid: string;
      if (spec.mergeBranch) {
        const mergeRes = await git.merge({
          fs: this.fs,
          dir,
          ours: spec.branch,
          theirs: spec.mergeBranch,
          fastForward: false,
          message: spec.message,
          author,
          committer: author,
        });
        commitOid = mergeRes.oid ?? (await git.resolveRef({ fs: this.fs, dir, ref: "HEAD" }));
        await git.checkout({ fs: this.fs, dir, ref: spec.branch, force: true });
      } else {
        for (const [relPath, content] of Object.entries(spec.files)) {
          const abs = `${dir}/${relPath}`;
          if (content === null) {
            try {
              await this.pfs.unlink(abs);
            } catch {
              // ignore
            }
            await git.remove({ fs: this.fs, dir, filepath: relPath });
          } else {
            await this.writeText(abs, content);
            await git.add({ fs: this.fs, dir, filepath: relPath });
          }
        }
        commitOid = await git.commit({
          fs: this.fs,
          dir,
          message: spec.message,
          author,
          committer: author,
        });
      }

      if (spec.tag) {
        try {
          await git.tag({ fs: this.fs, dir, ref: spec.tag, object: commitOid, force: true });
        } catch {
          // ignore duplicate tag
        }
      }
    }

    // Checkout initial head branch and apply realistic unstaged working-tree edits
    await git.checkout({ fs: this.fs, dir, ref: blueprint.initialHeadBranch, force: true });
    for (const [relPath, content] of Object.entries(blueprint.workingEdits)) {
      await this.writeText(`${dir}/${relPath}`, content);
    }

    this.seededRepos.add(dir);
    return dir;
  }

  private async readCommitFiles(dir: string, commitOid: string): Promise<Map<string, string>> {
    const cacheKey = `${dir}:${commitOid}`;
    const cached = this.treeCache.get(cacheKey);
    if (cached) return cached;

    const files = new Map<string, string>();
    const commitObj = await git.readCommit({ fs: this.fs, dir, oid: commitOid });

    const walkTree = async (treeOid: string, prefix: string) => {
      const { tree } = await git.readTree({ fs: this.fs, dir, oid: treeOid });
      for (const entry of tree) {
        const entryPath = prefix ? `${prefix}/${entry.path}` : entry.path;
        if (entry.type === "tree") {
          await walkTree(entry.oid, entryPath);
        } else if (entry.type === "blob") {
          try {
            const { blob } = await git.readBlob({ fs: this.fs, dir, oid: entry.oid });
            files.set(entryPath, this.decoder.decode(blob));
          } catch {
            // skip unreadable blob
          }
        }
      }
    };

    await walkTree(commitObj.commit.tree, "");
    this.treeCache.set(cacheKey, files);
    return files;
  }

  private async computeCommitChurn(
    dir: string,
    sha: string,
    parentSha?: string
  ): Promise<{ insertions: number; deletions: number; filesChanged: FileChurn[] }> {
    const currFiles = await this.readCommitFiles(dir, sha);
    const prevFiles = parentSha ? await this.readCommitFiles(dir, parentSha) : new Map<string, string>();

    const allPaths = new Set<string>([...prevFiles.keys(), ...currFiles.keys()]);
    const filesChanged: FileChurn[] = [];
    let insertions = 0;
    let deletions = 0;

    for (const path of allPaths) {
      const oldText = prevFiles.get(path) ?? null;
      const newText = currFiles.get(path) ?? null;
      if (oldText === newText) continue;

      const diff = computeUnifiedDiff(path, oldText, newText, false, 0);
      const status =
        oldText === null ? "Added" : newText === null ? "Deleted" : "Modified";
      insertions += diff.insertions;
      deletions += diff.deletions;
      filesChanged.push({
        path,
        insertions: diff.insertions,
        deletions: diff.deletions,
        status,
      });
    }

    filesChanged.sort(
      (a, b) => b.insertions + b.deletions - (a.insertions + a.deletions) || a.path.localeCompare(b.path)
    );
    return { insertions, deletions, filesChanged };
  }

  public async openRepository(repoIdOrPath: string): Promise<RepoTimelineData> {
    const dir = await this.ensureSeeded(repoIdOrPath);
    const cleanId = dir.replace(/^\/repos\//, "");
    const blueprint = DEMO_REPO_BLUEPRINTS[cleanId];
    const meta = this.metaByDir.get(dir) ?? {
      unpushedCount: 0,
      pullCursor: 0,
      remoteUrl: `https://github.com/chronogit/${cleanId}.git`,
      stashes: [],
    };
    this.metaByDir.set(dir, meta);

    const headBranch = (await git.currentBranch({ fs: this.fs, dir })) || "main";
    const headSha = await git.resolveRef({ fs: this.fs, dir, ref: "HEAD" });
    const branchNames = await git.listBranches({ fs: this.fs, dir });
    const tagNames = await git.listTags({ fs: this.fs, dir });

    const branchBySha = new Map<string, string[]>();
    const branchInfos: BranchInfo[] = [];

    for (const bName of branchNames) {
      const targetSha = await git.resolveRef({ fs: this.fs, dir, ref: bName });
      const existing = branchBySha.get(targetSha) ?? [];
      existing.push(bName);
      branchBySha.set(targetSha, existing);

      let lastSummary = "Commit";
      try {
        const c = await git.readCommit({ fs: this.fs, dir, oid: targetSha });
        lastSummary = c.commit.message.split("\n")[0];
      } catch {
        // ignore
      }

      branchInfos.push({
        name: bName,
        isHead: bName === headBranch,
        isRemote: false,
        targetSha,
        lastCommitSummary: lastSummary,
        ahead: bName === headBranch ? meta.unpushedCount : 0,
        behind: 0,
      });
    }

    branchInfos.sort((a, b) => Number(b.isHead) - Number(a.isHead) || a.name.localeCompare(b.name));

    const tagBySha = new Map<string, string[]>();
    for (const tName of tagNames) {
      try {
        const tSha = await git.resolveRef({ fs: this.fs, dir, ref: `refs/tags/${tName}` });
        const list = tagBySha.get(tSha) ?? [];
        list.push(tName);
        tagBySha.set(tSha, list);
      } catch {
        // ignore
      }
    }

    // Collect all reachable commits from all branches
    const rawCommits = new Map<
      string,
      {
        oid: string;
        parents: string[];
        authorName: string;
        authorEmail: string;
        timestamp: number;
        message: string;
      }
    >();

    for (const bName of branchNames) {
      const entries = await git.log({ fs: this.fs, dir, ref: bName, depth: 120 });
      for (const entry of entries) {
        if (!rawCommits.has(entry.oid)) {
          rawCommits.set(entry.oid, {
            oid: entry.oid,
            parents: entry.commit.parent,
            authorName: entry.commit.author.name,
            authorEmail: entry.commit.author.email,
            timestamp: entry.commit.author.timestamp,
            message: entry.commit.message.trim(),
          });
        }
      }
    }

    // Topological oldest-first sort (parents always appear before children, tie-broken by timestamp)
    const visited = new Set<string>();
    const orderedOids: string[] = [];
    const sortedKeys = [...rawCommits.values()]
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((c) => c.oid);

    const dfs = (oid: string) => {
      if (visited.has(oid)) return;
      visited.add(oid);
      const node = rawCommits.get(oid);
      if (!node) return;
      for (const p of node.parents) {
        if (rawCommits.has(p)) dfs(p);
      }
      orderedOids.push(oid);
    };
    for (const oid of sortedKeys) dfs(oid);

    const commits: CommitNode[] = [];
    for (const oid of orderedOids) {
      const raw = rawCommits.get(oid)!;
      const churn = await this.computeCommitChurn(dir, oid, raw.parents[0]);
      commits.push({
        sha: oid,
        shortSha: oid.slice(0, 7),
        parents: raw.parents,
        authorName: raw.authorName,
        authorEmail: raw.authorEmail,
        timestamp: raw.timestamp,
        isoDate: new Date(raw.timestamp * 1000).toISOString(),
        summary: raw.message.split("\n")[0] || "(no message)",
        message: raw.message,
        branches: branchBySha.get(oid) ?? [],
        tags: tagBySha.get(oid) ?? [],
        isHead: oid === headSha,
        isMerge: raw.parents.length > 1,
        insertions: churn.insertions,
        deletions: churn.deletions,
        filesChanged: churn.filesChanged,
      });
    }

    // Compute current HEAD LOC + storage estimate
    const headFiles = await this.readCommitFiles(dir, headSha);
    let totalLoc = 0;
    let totalBytes = 0;
    for (const content of headFiles.values()) {
      totalLoc += content.split("\n").length;
      totalBytes += content.length;
    }

    const stashes: StashEntry[] = meta.stashes.map((s, index) => ({
      index,
      message: s.message,
      oid: s.oid,
      branch: s.branch,
    }));

    return {
      repoName: blueprint?.descriptor.slug ?? cleanId,
      repoPath: dir,
      headBranch,
      headSha,
      remoteUrl: meta.remoteUrl,
      unpushedCount: meta.unpushedCount,
      totalLocEstimate: totalLoc,
      storageKb: Math.max(12, Math.round((totalBytes * 3.4) / 1024) + commits.length * 4),
      commits,
      branches: branchInfos,
      stashes,
    };
  }

  public async cloneRepository(url: string, targetDir: string): Promise<RepoTimelineData> {
    const rawName =
      targetDir.trim() ||
      url
        .split("/")
        .pop()
        ?.replace(/\.git$/, "") ||
      `cloned-${Date.now().toString(36).slice(-4)}`;
    const slug = rawName.replace(/[^a-zA-Z0-9._-]/g, "-");
    const dir = `/repos/${slug}`;

    if (!(await this.pathExists(`${dir}/.git/HEAD`))) {
      await this.ensureParentDir(`${dir}/placeholder`);
      try {
        await this.pfs.mkdir(dir);
      } catch {
        // exists
      }
      await git.init({ fs: this.fs, dir, defaultBranch: "main" });
      const nowSec = Math.floor(Date.now() / 1000);
      const author = { name: "ChronoGit Clone", email: "clone@chronogit.dev", timestamp: nowSec - 7200, timezoneOffset: 0 };

      await this.writeText(
        `${dir}/README.md`,
        `# ${slug}\n\nCloned in ChronoGit browser sandbox from \`${url}\`.\n`
      );
      await this.writeText(
        `${dir}/src/index.ts`,
        `export const REPO_SOURCE = ${JSON.stringify(url)};\nexport function boot() {\n  return { status: "ready", repo: ${JSON.stringify(slug)} };\n}\n`
      );
      await git.add({ fs: this.fs, dir, filepath: "README.md" });
      await git.add({ fs: this.fs, dir, filepath: "src/index.ts" });
      await git.commit({ fs: this.fs, dir, message: `chore: clone ${slug} from origin`, author, committer: author });

      await git.branch({ fs: this.fs, dir, ref: "feat/telemetry", checkout: true });
      await this.writeText(
        `${dir}/src/telemetry.ts`,
        `export function measureLatency(startMs: number): number {\n  return Math.max(1, Math.round(performance.now() - startMs));\n}\n`
      );
      await git.add({ fs: this.fs, dir, filepath: "src/telemetry.ts" });
      await git.commit({
        fs: this.fs,
        dir,
        message: "feat(telemetry): add request latency monitor",
        author: { ...author, timestamp: nowSec - 3600 },
        committer: { ...author, timestamp: nowSec - 3600 },
      });

      await git.checkout({ fs: this.fs, dir, ref: "main", force: true });
      await git.merge({
        fs: this.fs,
        dir,
        ours: "main",
        theirs: "feat/telemetry",
        fastForward: false,
        message: "Merge branch 'feat/telemetry' into main",
        author: { ...author, timestamp: nowSec - 900 },
        committer: { ...author, timestamp: nowSec - 900 },
      });
      await git.checkout({ fs: this.fs, dir, ref: "main", force: true });
    }

    this.metaByDir.set(dir, {
      unpushedCount: 0,
      pullCursor: 0,
      remoteUrl: url,
      stashes: [],
    });
    this.seededRepos.add(dir);
    return this.openRepository(dir);
  }

  public async getWorkingStatus(repoPath: string): Promise<WorkingStatus> {
    const dir = await this.ensureSeeded(repoPath);
    const matrix = await git.statusMatrix({ fs: this.fs, dir });
    const staged: WorkingFile[] = [];
    const unstaged: WorkingFile[] = [];

    for (const [filepath, head, workdir, stage] of matrix) {
      if (stage !== head) {
        const status =
          head === 0 && stage >= 2
            ? "Added"
            : head === 1 && stage === 0
              ? "Deleted"
              : "Modified";
        staged.push({ path: filepath, status, staged: true, insertions: 0, deletions: 0 });
      }
      if (workdir !== stage) {
        const status =
          head === 0 && stage === 0 && workdir === 2
            ? "Untracked"
            : workdir === 0
              ? "Deleted"
              : "Modified";
        unstaged.push({ path: filepath, status, staged: false, insertions: 0, deletions: 0 });
      }
    }

    return {
      staged,
      unstaged,
      clean: staged.length === 0 && unstaged.length === 0,
    };
  }

  private async readIndexBlobOrNull(dir: string, filepath: string): Promise<string | null> {
    try {
      let oid: string | null = null;
      await git.walk({
        fs: this.fs,
        dir,
        trees: [git.STAGE()],
        map: async (fp, [stageEntry]) => {
          if (fp === filepath && stageEntry) {
            oid = await stageEntry.oid();
          }
          return undefined;
        },
      });
      if (!oid) return null;
      const { blob } = await git.readBlob({ fs: this.fs, dir, oid });
      return this.decoder.decode(blob);
    } catch {
      return null;
    }
  }

  public async getFileDiff(repoPath: string, filePath: string, staged: boolean): Promise<FileDiff> {
    const dir = await this.ensureSeeded(repoPath);
    const headSha = await git.resolveRef({ fs: this.fs, dir, ref: "HEAD" });
    const headFiles = await this.readCommitFiles(dir, headSha);
    const headText = headFiles.get(filePath) ?? null;

    if (staged) {
      const stagedText = await this.readIndexBlobOrNull(dir, filePath);
      return computeUnifiedDiff(filePath, headText, stagedText, true);
    }

    const baseText = (await this.readIndexBlobOrNull(dir, filePath)) ?? headText;
    const workdirText = await this.readTextOrNull(`${dir}/${filePath}`);
    return computeUnifiedDiff(filePath, baseText, workdirText, false);
  }

  public async getCommitDiff(
    repoPath: string,
    commitSha: string,
    filePath?: string
  ): Promise<FileDiff> {
    const dir = await this.ensureSeeded(repoPath);
    const commitObj = await git.readCommit({ fs: this.fs, dir, oid: commitSha });
    const parentSha = commitObj.commit.parent[0];
    const currFiles = await this.readCommitFiles(dir, commitSha);
    const prevFiles = parentSha
      ? await this.readCommitFiles(dir, parentSha)
      : new Map<string, string>();

    if (filePath) {
      return computeUnifiedDiff(
        filePath,
        prevFiles.get(filePath) ?? null,
        currFiles.get(filePath) ?? null,
        false
      );
    }

    const allPaths = [...new Set([...prevFiles.keys(), ...currFiles.keys()])].sort();
    const mergedLines: FileDiff["lines"] = [];
    const rawPatches: string[] = [];
    let insertions = 0;
    let deletions = 0;

    for (const p of allPaths) {
      const oldT = prevFiles.get(p) ?? null;
      const newT = currFiles.get(p) ?? null;
      if (oldT === newT) continue;
      const d = computeUnifiedDiff(p, oldT, newT, false);
      insertions += d.insertions;
      deletions += d.deletions;
      mergedLines.push(...d.lines);
      rawPatches.push(d.rawPatch);
    }

    return {
      filePath: `commit ${commitSha.slice(0, 7)}`,
      staged: false,
      insertions,
      deletions,
      lines: mergedLines,
      rawPatch: rawPatches.join("\n"),
    };
  }

  public async stageFile(repoPath: string, filePath: string): Promise<WorkingStatus> {
    const dir = await this.ensureSeeded(repoPath);
    const exists = await this.pathExists(`${dir}/${filePath}`);
    if (exists) {
      await git.add({ fs: this.fs, dir, filepath: filePath });
    } else {
      await git.remove({ fs: this.fs, dir, filepath: filePath });
    }
    return this.getWorkingStatus(dir);
  }

  public async unstageFile(repoPath: string, filePath: string): Promise<WorkingStatus> {
    const dir = await this.ensureSeeded(repoPath);
    await git.resetIndex({ fs: this.fs, dir, filepath: filePath });
    return this.getWorkingStatus(dir);
  }

  public async stageAll(repoPath: string): Promise<WorkingStatus> {
    const dir = await this.ensureSeeded(repoPath);
    const status = await this.getWorkingStatus(dir);
    for (const f of status.unstaged) {
      if (f.status === "Deleted") {
        await git.remove({ fs: this.fs, dir, filepath: f.path });
      } else {
        await git.add({ fs: this.fs, dir, filepath: f.path });
      }
    }
    return this.getWorkingStatus(dir);
  }

  public async discardFileChanges(repoPath: string, filePath: string): Promise<WorkingStatus> {
    const dir = await this.ensureSeeded(repoPath);
    const headSha = await git.resolveRef({ fs: this.fs, dir, ref: "HEAD" });
    const headFiles = await this.readCommitFiles(dir, headSha);
    const original = headFiles.get(filePath);

    if (original === undefined) {
      try {
        await this.pfs.unlink(`${dir}/${filePath}`);
      } catch {
        // ignore
      }
      try {
        await git.remove({ fs: this.fs, dir, filepath: filePath });
      } catch {
        // ignore
      }
    } else {
      await this.writeText(`${dir}/${filePath}`, original);
      await git.resetIndex({ fs: this.fs, dir, filepath: filePath });
    }

    return this.getWorkingStatus(dir);
  }

  public async createCommit(
    repoPath: string,
    message: string,
    amend: boolean
  ): Promise<CommitNode> {
    const dir = await this.ensureSeeded(repoPath);
    const trimmed = message.trim();
    if (!trimmed) throw new Error("Commit message cannot be empty");

    const nowSec = Math.floor(Date.now() / 1000);
    const author = {
      name: "bakayayeto",
      email: "dev@bakayayeto.io",
      timestamp: nowSec,
      timezoneOffset: 0,
    };

    let sha: string;
    if (amend) {
      const headBranch = (await git.currentBranch({ fs: this.fs, dir })) || "main";
      const headSha = await git.resolveRef({ fs: this.fs, dir, ref: "HEAD" });
      const headCommit = await git.readCommit({ fs: this.fs, dir, oid: headSha });
      const parents = headCommit.commit.parent;
      // Write current index tree and create amended commit pointing to original parent(s)
      const tempOid = await git.commit({
        fs: this.fs,
        dir,
        message: trimmed,
        author,
        committer: author,
        parent: parents,
        ref: `refs/heads/${headBranch}`,
      });
      sha = tempOid;
    } else {
      sha = await git.commit({
        fs: this.fs,
        dir,
        message: trimmed,
        author,
        committer: author,
      });
      const meta = this.metaByDir.get(dir);
      if (meta) meta.unpushedCount += 1;
    }

    const commitObj = await git.readCommit({ fs: this.fs, dir, oid: sha });
    const parentSha = commitObj.commit.parent[0];
    const churn = await this.computeCommitChurn(dir, sha, parentSha);
    const headBranch = (await git.currentBranch({ fs: this.fs, dir })) || "main";

    return {
      sha,
      shortSha: sha.slice(0, 7),
      parents: commitObj.commit.parent,
      authorName: author.name,
      authorEmail: author.email,
      timestamp: nowSec,
      isoDate: new Date(nowSec * 1000).toISOString(),
      summary: trimmed.split("\n")[0],
      message: trimmed,
      branches: [headBranch],
      tags: [],
      isHead: true,
      isMerge: commitObj.commit.parent.length > 1,
      insertions: churn.insertions,
      deletions: churn.deletions,
      filesChanged: churn.filesChanged,
    };
  }

  public async listBranches(repoPath: string): Promise<BranchesAndStashes> {
    const timeline = await this.openRepository(repoPath);
    return { branches: timeline.branches, stashes: timeline.stashes };
  }

  public async checkoutBranch(repoPath: string, branchName: string): Promise<RepoTimelineData> {
    const dir = await this.ensureSeeded(repoPath);
    await git.checkout({ fs: this.fs, dir, ref: branchName, force: true });
    return this.openRepository(dir);
  }

  public async createBranch(
    repoPath: string,
    branchName: string,
    fromCommit?: string
  ): Promise<RepoTimelineData> {
    const dir = await this.ensureSeeded(repoPath);
    await git.branch({
      fs: this.fs,
      dir,
      ref: branchName,
      object: fromCommit || "HEAD",
      checkout: true,
    });
    return this.openRepository(dir);
  }

  public async stashSave(repoPath: string, message?: string): Promise<BranchesAndStashes> {
    const dir = await this.ensureSeeded(repoPath);
    const status = await this.getWorkingStatus(dir);
    if (status.clean) {
      throw new Error("No local working changes to stash");
    }

    const headBranch = (await git.currentBranch({ fs: this.fs, dir })) || "main";
    const changedPaths = new Set([
      ...status.staged.map((f) => f.path),
      ...status.unstaged.map((f) => f.path),
    ]);
    const snapshot: Record<string, string | null> = {};
    for (const p of changedPaths) {
      snapshot[p] = await this.readTextOrNull(`${dir}/${p}`);
      await this.discardFileChanges(dir, p);
    }

    const meta = this.metaByDir.get(dir)!;
    meta.stashes.unshift({
      oid: `st${Math.random().toString(16).slice(2, 9)}`,
      branch: headBranch,
      message: message?.trim() || `WIP on ${headBranch}: ${changedPaths.size} file(s)`,
      files: snapshot,
    });

    return this.listBranches(dir);
  }

  public async stashPop(repoPath: string, index: number): Promise<BranchesAndStashes> {
    const dir = await this.ensureSeeded(repoPath);
    const meta = this.metaByDir.get(dir);
    if (!meta || !meta.stashes[index]) {
      throw new Error(`stash@{${index}} not found`);
    }

    const [entry] = meta.stashes.splice(index, 1);
    for (const [relPath, content] of Object.entries(entry.files)) {
      if (content === null) {
        try {
          await this.pfs.unlink(`${dir}/${relPath}`);
        } catch {
          // ignore
        }
      } else {
        await this.writeText(`${dir}/${relPath}`, content);
      }
    }

    return this.listBranches(dir);
  }

  public async gitPull(repoPath: string): Promise<SyncResult> {
    const dir = await this.ensureSeeded(repoPath);
    const cleanId = dir.replace(/^\/repos\//, "");
    const blueprint = DEMO_REPO_BLUEPRINTS[cleanId];
    const meta = this.metaByDir.get(dir)!;
    const headBranch = (await git.currentBranch({ fs: this.fs, dir })) || "main";

    const templates = blueprint?.pullTemplates ?? [];
    if (meta.pullCursor >= templates.length) {
      return {
        success: true,
        summary: `Already up to date with origin/${headBranch}.`,
        updatedCommits: 0,
        command: `git pull --ff-only origin ${headBranch}`,
      };
    }

    // Preserve any unstaged user edits cleanly while applying upstream commit
    const statusBefore = await this.getWorkingStatus(dir);
    const savedEdits = new Map<string, string | null>();
    for (const f of [...statusBefore.unstaged, ...statusBefore.staged]) {
      savedEdits.set(f.path, await this.readTextOrNull(`${dir}/${f.path}`));
      await this.discardFileChanges(dir, f.path);
    }

    const tpl = templates[meta.pullCursor];
    meta.pullCursor += 1;

    const nowSec = Math.floor(Date.now() / 1000);
    const author = {
      name: tpl.authorName,
      email: tpl.authorEmail,
      timestamp: nowSec,
      timezoneOffset: 0,
    };

    for (const [relPath, content] of Object.entries(tpl.files)) {
      await this.writeText(`${dir}/${relPath}`, content);
      await git.add({ fs: this.fs, dir, filepath: relPath });
    }

    await git.commit({
      fs: this.fs,
      dir,
      message: tpl.message,
      author,
      committer: author,
    });

    // Restore user's WIP edits on untouched files
    for (const [relPath, content] of savedEdits.entries()) {
      if (!(relPath in tpl.files) && content !== null) {
        await this.writeText(`${dir}/${relPath}`, content);
      }
    }

    return {
      success: true,
      summary: `Fast-forwarded ${headBranch} (+1 upstream commit: "${tpl.message}").`,
      updatedCommits: 1,
      command: `git pull --ff-only origin ${headBranch}`,
    };
  }

  public async gitPush(repoPath: string): Promise<SyncResult> {
    const dir = await this.ensureSeeded(repoPath);
    const meta = this.metaByDir.get(dir)!;
    const headBranch = (await git.currentBranch({ fs: this.fs, dir })) || "main";
    const pushed = meta.unpushedCount;
    meta.unpushedCount = 0;

    return {
      success: true,
      summary:
        pushed > 0
          ? `Pushed ${pushed} commit${pushed === 1 ? "" : "s"} to origin/${headBranch}.`
          : `origin/${headBranch} is already up to date.`,
      updatedCommits: pushed,
      command: `git push origin ${headBranch}`,
    };
  }

  public async listRepoFiles(repoPath: string): Promise<string[]> {
    const dir = await this.ensureSeeded(repoPath);
    const results: string[] = [];

    const walk = async (sub: string) => {
      const entries = await this.pfs.readdir(sub ? `${dir}/${sub}` : dir);
      for (const name of entries) {
        if (name === ".git") continue;
        const rel = sub ? `${sub}/${name}` : name;
        const st = await this.pfs.stat(`${dir}/${rel}`);
        if (st.isDirectory()) {
          await walk(rel);
        } else {
          results.push(rel);
        }
      }
    };
    await walk("");
    results.sort();
    return results;
  }

  public async readRepoFile(repoPath: string, filePath: string): Promise<string> {
    const dir = await this.ensureSeeded(repoPath);
    return (await this.readTextOrNull(`${dir}/${filePath}`)) ?? "";
  }

  public async writeRepoFile(repoPath: string, filePath: string, content: string): Promise<void> {
    const dir = await this.ensureSeeded(repoPath);
    await this.writeText(`${dir}/${filePath}`, content);
  }
}

const browserEngine = new BrowserDemoGitEngine();

// ============================================================================
// Unified GitBridge Facade (Auto-switches Tauri Rust vs. Browser Demo Engine)
// ============================================================================

export const gitBridge = {
  isTauri: isTauriRuntime,
  demoRepos: DEMO_REPO_LIST,

  async openRepository(pathOrDemoId: string): Promise<RepoTimelineData> {
    if (isTauriRuntime()) {
      return invoke<RepoTimelineData>("open_repository", { path: pathOrDemoId });
    }
    return browserEngine.openRepository(pathOrDemoId);
  },

  async cloneRepository(
    url: string,
    targetDir: string,
    token?: string
  ): Promise<RepoTimelineData> {
    if (isTauriRuntime()) {
      return invoke<RepoTimelineData>("clone_repository", {
        url,
        targetDir,
        token: token || null,
      });
    }
    return browserEngine.cloneRepository(url, targetDir);
  },

  async getWorkingStatus(repoPath: string): Promise<WorkingStatus> {
    if (isTauriRuntime()) {
      return invoke<WorkingStatus>("get_working_status", { repoPath });
    }
    return browserEngine.getWorkingStatus(repoPath);
  },

  async getFileDiff(repoPath: string, filePath: string, staged: boolean): Promise<FileDiff> {
    if (isTauriRuntime()) {
      return invoke<FileDiff>("get_file_diff", { repoPath, filePath, staged });
    }
    return browserEngine.getFileDiff(repoPath, filePath, staged);
  },

  async getCommitDiff(
    repoPath: string,
    commitSha: string,
    filePath?: string
  ): Promise<FileDiff> {
    if (isTauriRuntime()) {
      return invoke<FileDiff>("get_commit_diff", {
        repoPath,
        commitSha,
        filePath: filePath || null,
      });
    }
    return browserEngine.getCommitDiff(repoPath, commitSha, filePath);
  },

  async stageFile(repoPath: string, filePath: string): Promise<WorkingStatus> {
    if (isTauriRuntime()) {
      return invoke<WorkingStatus>("stage_file", { repoPath, filePath });
    }
    return browserEngine.stageFile(repoPath, filePath);
  },

  async unstageFile(repoPath: string, filePath: string): Promise<WorkingStatus> {
    if (isTauriRuntime()) {
      return invoke<WorkingStatus>("unstage_file", { repoPath, filePath });
    }
    return browserEngine.unstageFile(repoPath, filePath);
  },

  async stageAll(repoPath: string): Promise<WorkingStatus> {
    if (isTauriRuntime()) {
      return invoke<WorkingStatus>("stage_all", { repoPath });
    }
    return browserEngine.stageAll(repoPath);
  },

  async discardFileChanges(repoPath: string, filePath: string): Promise<WorkingStatus> {
    if (isTauriRuntime()) {
      return invoke<WorkingStatus>("discard_file_changes", { repoPath, filePath });
    }
    return browserEngine.discardFileChanges(repoPath, filePath);
  },

  async createCommit(repoPath: string, message: string, amend: boolean): Promise<CommitNode> {
    if (isTauriRuntime()) {
      return invoke<CommitNode>("create_commit", { repoPath, message, amend });
    }
    return browserEngine.createCommit(repoPath, message, amend);
  },

  async listBranches(repoPath: string): Promise<BranchesAndStashes> {
    if (isTauriRuntime()) {
      return invoke<BranchesAndStashes>("list_branches", { repoPath });
    }
    return browserEngine.listBranches(repoPath);
  },

  async checkoutBranch(repoPath: string, branchName: string): Promise<RepoTimelineData> {
    if (isTauriRuntime()) {
      return invoke<RepoTimelineData>("checkout_branch", { repoPath, branchName });
    }
    return browserEngine.checkoutBranch(repoPath, branchName);
  },

  async createBranch(
    repoPath: string,
    branchName: string,
    fromCommit?: string
  ): Promise<RepoTimelineData> {
    if (isTauriRuntime()) {
      return invoke<RepoTimelineData>("create_branch", {
        repoPath,
        branchName,
        fromCommit: fromCommit || null,
      });
    }
    return browserEngine.createBranch(repoPath, branchName, fromCommit);
  },

  async stashSave(repoPath: string, message?: string): Promise<BranchesAndStashes> {
    if (isTauriRuntime()) {
      return invoke<BranchesAndStashes>("stash_save", {
        repoPath,
        message: message || null,
      });
    }
    return browserEngine.stashSave(repoPath, message);
  },

  async stashPop(repoPath: string, index: number): Promise<BranchesAndStashes> {
    if (isTauriRuntime()) {
      return invoke<BranchesAndStashes>("stash_pop", { repoPath, index });
    }
    return browserEngine.stashPop(repoPath, index);
  },

  async gitPull(repoPath: string, token?: string): Promise<SyncResult> {
    if (isTauriRuntime()) {
      return invoke<SyncResult>("git_pull", { repoPath, token: token || null });
    }
    return browserEngine.gitPull(repoPath);
  },

  async gitPush(repoPath: string, token?: string): Promise<SyncResult> {
    if (isTauriRuntime()) {
      return invoke<SyncResult>("git_push", { repoPath, token: token || null });
    }
    return browserEngine.gitPush(repoPath);
  },

  // Browser scratchpad helpers
  async listRepoFiles(repoPath: string): Promise<string[]> {
    if (isTauriRuntime()) return [];
    return browserEngine.listRepoFiles(repoPath);
  },

  async readRepoFile(repoPath: string, filePath: string): Promise<string> {
    if (isTauriRuntime()) return "";
    return browserEngine.readRepoFile(repoPath, filePath);
  },

  async writeRepoFile(repoPath: string, filePath: string, content: string): Promise<void> {
    if (isTauriRuntime()) return;
    return browserEngine.writeRepoFile(repoPath, filePath, content);
  },
};
