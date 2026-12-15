export interface FileChurn {
  path: string;
  insertions: number;
  deletions: number;
  status: string;
}

export interface CommitNode {
  sha: string;
  shortSha: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  timestamp: number;
  isoDate: string;
  summary: string;
  message: string;
  branches: string[];
  tags: string[];
  isHead: boolean;
  isMerge: boolean;
  insertions: number;
  deletions: number;
  filesChanged: FileChurn[];
}

export interface BranchInfo {
  name: string;
  isHead: boolean;
  isRemote: boolean;
  targetSha: string;
  lastCommitSummary: string;
  ahead: number;
  behind: number;
}

export interface StashEntry {
  index: number;
  message: string;
  oid: string;
  branch: string;
}

export type WorkingFileStatus = "Modified" | "Added" | "Deleted" | "Untracked" | "Renamed";

export interface WorkingFile {
  path: string;
  status: WorkingFileStatus | string;
  staged: boolean;
  insertions: number;
  deletions: number;
}

export interface WorkingStatus {
  staged: WorkingFile[];
  unstaged: WorkingFile[];
  clean: boolean;
}

export interface DiffLine {
  kind: "context" | "add" | "del" | "hunk" | "header" | string;
  oldLineno: number | null;
  newLineno: number | null;
  content: string;
}

export interface FileDiff {
  filePath: string;
  staged: boolean;
  insertions: number;
  deletions: number;
  lines: DiffLine[];
  rawPatch: string;
}

export interface RepoTimelineData {
  repoName: string;
  repoPath: string;
  headBranch: string;
  headSha: string;
  remoteUrl: string | null;
  unpushedCount: number;
  totalLocEstimate: number;
  storageKb: number;
  commits: CommitNode[];
  branches: BranchInfo[];
  stashes: StashEntry[];
}

export interface BranchesAndStashes {
  branches: BranchInfo[];
  stashes: StashEntry[];
}

export interface SyncResult {
  success: boolean;
  summary: string;
  updatedCommits: number;
  command: string;
}

export interface CommandLogEntry {
  id: string;
  command: string;
  timestamp: string;
  status: "ok" | "error" | "info";
  durationMs: number;
  detail?: string;
}

export interface DemoRepoDescriptor {
  id: string;
  slug: string;
  name: string;
  description: string;
  language: string;
  remoteUrl: string;
}
