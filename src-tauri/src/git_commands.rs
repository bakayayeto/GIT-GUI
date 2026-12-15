use chrono::{DateTime, Utc};
use git2::{
    build::{CheckoutBuilder, RepoBuilder},
    BranchType, Commit, Cred, CredentialType, Delta, Diff, DiffOptions, Direction, FetchOptions,
    IndexAddOption, ObjectType, Oid, PushOptions, RemoteCallbacks, Repository, Signature, Sort,
    StashFlags, Status, StatusOptions,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChurn {
    pub path: String,
    pub insertions: usize,
    pub deletions: usize,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitNode {
    pub sha: String,
    pub short_sha: String,
    pub parents: Vec<String>,
    pub author_name: String,
    pub author_email: String,
    pub timestamp: i64,
    pub iso_date: String,
    pub summary: String,
    pub message: String,
    pub branches: Vec<String>,
    pub tags: Vec<String>,
    pub is_head: bool,
    pub is_merge: bool,
    pub insertions: usize,
    pub deletions: usize,
    pub files_changed: Vec<FileChurn>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub name: String,
    pub is_head: bool,
    pub is_remote: bool,
    pub target_sha: String,
    pub last_commit_summary: String,
    pub ahead: usize,
    pub behind: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StashEntry {
    pub index: usize,
    pub message: String,
    pub oid: String,
    pub branch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkingFile {
    pub path: String,
    pub status: String,
    pub staged: bool,
    pub insertions: usize,
    pub deletions: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkingStatus {
    pub staged: Vec<WorkingFile>,
    pub unstaged: Vec<WorkingFile>,
    pub clean: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: String,
    pub old_lineno: Option<u32>,
    pub new_lineno: Option<u32>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub file_path: String,
    pub staged: bool,
    pub insertions: usize,
    pub deletions: usize,
    pub lines: Vec<DiffLine>,
    pub raw_patch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoTimelineData {
    pub repo_name: String,
    pub repo_path: String,
    pub head_branch: String,
    pub head_sha: String,
    pub remote_url: Option<String>,
    pub unpushed_count: usize,
    pub total_loc_estimate: usize,
    pub storage_kb: usize,
    pub commits: Vec<CommitNode>,
    pub branches: Vec<BranchInfo>,
    pub stashes: Vec<StashEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchesAndStashes {
    pub branches: Vec<BranchInfo>,
    pub stashes: Vec<StashEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub success: bool,
    pub summary: String,
    pub updated_commits: usize,
    pub command: String,
}

fn delta_to_status(delta: Delta) -> &'static str {
    match delta {
        Delta::Added | Delta::Untracked => "Added",
        Delta::Deleted => "Deleted",
        Delta::Modified | Delta::Typechange => "Modified",
        Delta::Renamed => "Renamed",
        Delta::Copied => "Added",
        _ => "Modified",
    }
}

fn format_timestamp(ts: i64) -> String {
    DateTime::<Utc>::from_timestamp(ts, 0)
        .map(|dt| dt.to_rfc3339())
        .unwrap_or_else(|| "1970-01-01T00:00:00Z".to_string())
}

fn compute_dir_size_kb(root: &Path) -> usize {
    let mut total_bytes: u64 = 0;
    let mut stack = vec![root.to_path_buf()];
    let mut visited = 0usize;

    while let Some(dir) = stack.pop() {
        if visited > 4000 {
            break;
        }
        visited += 1;
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                    if name == "node_modules" || name == "target" || name == "dist" {
                        continue;
                    }
                }
                if let Ok(meta) = entry.metadata() {
                    if meta.is_dir() {
                        stack.push(path);
                    } else {
                        total_bytes = total_bytes.saturating_add(meta.len());
                    }
                }
            }
        }
    }

    ((total_bytes / 1024).max(1)) as usize
}

fn collect_commit_churn(repo: &Repository, commit: &Commit<'_>) -> (usize, usize, Vec<FileChurn>) {
    let commit_tree = match commit.tree() {
        Ok(t) => t,
        Err(_) => return (0, 0, Vec::new()),
    };

    let parent_tree = if commit.parent_count() > 0 {
        commit.parent(0).ok().and_then(|p| p.tree().ok())
    } else {
        None
    };

    let mut diff_opts = DiffOptions::new();
    diff_opts.patience(true).minimal(true);

    let diff = match repo.diff_tree_to_tree(parent_tree.as_ref(), Some(&commit_tree), Some(&mut diff_opts)) {
        Ok(d) => d,
        Err(_) => return (0, 0, Vec::new()),
    };

    let mut per_file: HashMap<String, FileChurn> = HashMap::new();
    let mut total_ins = 0usize;
    let mut total_del = 0usize;

    for delta in diff.deltas() {
        let path = delta
            .new_file()
            .path()
            .or_else(|| delta.old_file().path())
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|| "unknown".to_string());
        let status = delta_to_status(delta.status()).to_string();
        per_file.entry(path.clone()).or_insert(FileChurn {
            path,
            insertions: 0,
            deletions: 0,
            status,
        });
    }

    let _ = diff.print(git2::DiffFormat::Patch, |delta, _hunk, line| {
        let path = delta
            .new_file()
            .path()
            .or_else(|| delta.old_file().path())
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|| "unknown".to_string());
        let entry = per_file.entry(path.clone()).or_insert(FileChurn {
            path,
            insertions: 0,
            deletions: 0,
            status: delta_to_status(delta.status()).to_string(),
        });
        match line.origin() {
            '+' => {
                entry.insertions += 1;
                total_ins += 1;
            }
            '-' => {
                entry.deletions += 1;
                total_del += 1;
            }
            _ => {}
        }
        true
    });

    let mut files: Vec<FileChurn> = per_file.into_values().collect();
    files.sort_by(|a, b| {
        (b.insertions + b.deletions)
            .cmp(&(a.insertions + a.deletions))
            .then_with(|| a.path.cmp(&b.path))
    });

    (total_ins, total_del, files)
}

fn collect_branches_and_stashes(repo: &mut Repository) -> Result<BranchesAndStashes, String> {
    let mut branches = Vec::new();
    let head_name = repo
        .head()
        .ok()
        .and_then(|h| h.shorthand().map(|s| s.to_string()))
        .unwrap_or_else(|| "HEAD".to_string());

    let branch_iter = repo
        .branches(Some(BranchType::Local))
        .map_err(|e| format!("Failed to list branches: {e}"))?;

    for branch_res in branch_iter {
        if let Ok((branch, _)) = branch_res {
            let name = branch
                .name()
                .ok()
                .flatten()
                .unwrap_or("unknown")
                .to_string();
            let is_head = branch.is_head() || name == head_name;
            let target_oid = branch.get().target();
            let target_sha = target_oid.map(|o| o.to_string()).unwrap_or_default();

            let last_commit_summary = target_oid
                .and_then(|oid| repo.find_commit(oid).ok())
                .and_then(|c| c.summary().map(|s| s.to_string()))
                .unwrap_or_else(|| "No commits yet".to_string());

            let (ahead, behind) = match (target_oid, branch.upstream().ok().and_then(|u| u.get().target())) {
                (Some(local_oid), Some(upstream_oid)) => {
                    repo.graph_ahead_behind(local_oid, upstream_oid).unwrap_or((0, 0))
                }
                _ => (0, 0),
            };

            branches.push(BranchInfo {
                name,
                is_head,
                is_remote: false,
                target_sha,
                last_commit_summary,
                ahead,
                behind,
            });
        }
    }

    branches.sort_by(|a, b| b.is_head.cmp(&a.is_head).then_with(|| a.name.cmp(&b.name)));

    let mut stashes = Vec::new();
    let _ = repo.stash_foreach(|index, message, oid| {
        let msg_str = message.to_string();
        let branch = msg_str
            .split(':')
            .next()
            .and_then(|prefix| prefix.strip_prefix("WIP on ").or_else(|| prefix.strip_prefix("On ")))
            .unwrap_or(&head_name)
            .to_string();
        stashes.push(StashEntry {
            index,
            message: msg_str,
            oid: oid.to_string(),
            branch,
        });
        true
    });

    Ok(BranchesAndStashes { branches, stashes })
}

fn build_timeline_sync(repo_path: String) -> Result<RepoTimelineData, String> {
    let mut repo = Repository::discover(&repo_path)
        .map_err(|e| format!("Not a valid Git repository at '{repo_path}': {e}"))?;

    let workdir = repo
        .workdir()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| Path::new(&repo_path).to_path_buf());
    let canonical_path = workdir.to_string_lossy().to_string();
    let repo_name = workdir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("repository")
        .to_string();

    let (head_branch, head_sha) = {
        let head_ref = repo.head().ok();
        let branch = head_ref
            .as_ref()
            .and_then(|h| h.shorthand().map(|s| s.to_string()))
            .unwrap_or_else(|| "main".to_string());
        let sha = head_ref
            .as_ref()
            .and_then(|h| h.target())
            .map(|o| o.to_string())
            .unwrap_or_default();
        (branch, sha)
    };

    let remote_url = repo
        .find_remote("origin")
        .ok()
        .and_then(|r| r.url().map(|u| u.to_string()));

    let mut branch_map: HashMap<String, Vec<String>> = HashMap::new();
    if let Ok(iter) = repo.branches(Some(BranchType::Local)) {
        for item in iter.flatten() {
            if let (Ok(Some(name)), Some(oid)) = (item.0.name(), item.0.get().target()) {
                branch_map
                    .entry(oid.to_string())
                    .or_default()
                    .push(name.to_string());
            }
        }
    }

    let mut tag_map: HashMap<String, Vec<String>> = HashMap::new();
    if let Ok(tags) = repo.tag_names(None) {
        for tag_name in tags.iter().flatten() {
            if let Ok(obj) = repo.revparse_single(&format!("refs/tags/{tag_name}")) {
                if let Ok(commit) = obj.peel_to_commit() {
                    tag_map
                        .entry(commit.id().to_string())
                        .or_default()
                        .push(tag_name.to_string());
                }
            }
        }
    }

    let mut commits = Vec::new();
    let mut cumulative_loc: isize = 0;

    if let Ok(mut revwalk) = repo.revwalk() {
        let _ = revwalk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME | Sort::REVERSE);
        let _ = revwalk.push_glob("refs/heads/*");
        let _ = revwalk.push_head();

        let oids: Vec<Oid> = revwalk.filter_map(|r| r.ok()).take(250).collect();
        for oid in oids {
            if let Ok(commit) = repo.find_commit(oid) {
                let sha = oid.to_string();
                let short_sha = sha.chars().take(7).collect();
                let parents: Vec<String> = commit.parent_ids().map(|p| p.to_string()).collect();
                let is_merge = parents.len() > 1;
                let author = commit.author();
                let author_name = author.name().unwrap_or("Unknown").to_string();
                let author_email = author.email().unwrap_or("").to_string();
                let timestamp = commit.time().seconds();
                let iso_date = format_timestamp(timestamp);
                let summary = commit.summary().unwrap_or("(no message)").to_string();
                let message = commit.message().unwrap_or("").trim().to_string();
                let (insertions, deletions, files_changed) = collect_commit_churn(&repo, &commit);

                cumulative_loc += insertions as isize - deletions as isize;

                commits.push(CommitNode {
                    is_head: sha == head_sha,
                    branches: branch_map.remove(&sha).unwrap_or_default(),
                    tags: tag_map.remove(&sha).unwrap_or_default(),
                    sha,
                    short_sha,
                    parents,
                    author_name,
                    author_email,
                    timestamp,
                    iso_date,
                    summary,
                    message,
                    is_merge,
                    insertions,
                    deletions,
                    files_changed,
                });
            }
        }
    }

    let bas = collect_branches_and_stashes(&mut repo)?;
    let unpushed_count = bas
        .branches
        .iter()
        .find(|b| b.is_head)
        .map(|b| b.ahead)
        .unwrap_or(0);

    let storage_kb = compute_dir_size_kb(&workdir);

    Ok(RepoTimelineData {
        repo_name,
        repo_path: canonical_path,
        head_branch,
        head_sha,
        remote_url,
        unpushed_count,
        total_loc_estimate: cumulative_loc.max(0) as usize,
        storage_kb,
        commits,
        branches: bas.branches,
        stashes: bas.stashes,
    })
}

fn parse_diff_to_file_diff(diff: &Diff<'_>, file_path: String, staged: bool) -> FileDiff {
    let mut lines = Vec::new();
    let mut raw_patch = String::new();
    let mut insertions = 0usize;
    let mut deletions = 0usize;

    let _ = diff.print(git2::DiffFormat::Patch, |_delta, _hunk, line| {
        let origin = line.origin();
        let text = String::from_utf8_lossy(line.content()).to_string();
        let clean_text = text.trim_end_matches(&['\r', '\n'][..]).to_string();

        match origin {
            '+' => {
                insertions += 1;
                raw_patch.push('+');
                raw_patch.push_str(&text);
                lines.push(DiffLine {
                    kind: "add".to_string(),
                    old_lineno: None,
                    new_lineno: line.new_lineno(),
                    content: clean_text,
                });
            }
            '-' => {
                deletions += 1;
                raw_patch.push('-');
                raw_patch.push_str(&text);
                lines.push(DiffLine {
                    kind: "del".to_string(),
                    old_lineno: line.old_lineno(),
                    new_lineno: None,
                    content: clean_text,
                });
            }
            ' ' => {
                raw_patch.push(' ');
                raw_patch.push_str(&text);
                lines.push(DiffLine {
                    kind: "context".to_string(),
                    old_lineno: line.old_lineno(),
                    new_lineno: line.new_lineno(),
                    content: clean_text,
                });
            }
            'H' => {
                raw_patch.push_str(&text);
                lines.push(DiffLine {
                    kind: "hunk".to_string(),
                    old_lineno: None,
                    new_lineno: None,
                    content: clean_text,
                });
            }
            'F' => {
                raw_patch.push_str(&text);
                lines.push(DiffLine {
                    kind: "header".to_string(),
                    old_lineno: None,
                    new_lineno: None,
                    content: clean_text,
                });
            }
            _ => {}
        }
        true
    });

    FileDiff {
        file_path,
        staged,
        insertions,
        deletions,
        lines,
        raw_patch,
    }
}

fn make_remote_callbacks<'a>(token: Option<String>, repo_config: Option<git2::Config>) -> RemoteCallbacks<'a> {
    let mut callbacks = RemoteCallbacks::new();
    let mut attempts = 0u8;

    callbacks.credentials(move |url, username_from_url, allowed_types| {
        attempts += 1;
        if attempts > 3 {
            return Err(git2::Error::from_str("Authentication failed after retries"));
        }

        if let Some(ref pat) = token {
            if !pat.is_empty() && allowed_types.contains(CredentialType::USER_PASS_PLAINTEXT) {
                let user = username_from_url.unwrap_or("x-access-token");
                return Cred::userpass_plaintext(user, pat);
            }
        }

        if allowed_types.contains(CredentialType::SSH_KEY) {
            if let Some(user) = username_from_url {
                if let Ok(cred) = Cred::ssh_key_from_agent(user) {
                    return Ok(cred);
                }
            }
        }

        if let Some(ref cfg) = repo_config {
            if allowed_types.contains(CredentialType::USER_PASS_PLAINTEXT) {
                if let Ok(cred) = Cred::credential_helper(cfg, url, username_from_url) {
                    return Ok(cred);
                }
            }
        }

        Cred::default()
    });

    callbacks
}

fn resolve_signature(repo: &Repository) -> Result<Signature<'static>, String> {
    if let Ok(sig) = repo.signature() {
        let name = sig.name().unwrap_or("ChronoGit User").to_string();
        let email = sig.email().unwrap_or("user@chronogit.dev").to_string();
        return Signature::now(&name, &email).map_err(|e| format!("Signature error: {e}"));
    }
    Signature::now("ChronoGit User", "user@chronogit.dev")
        .map_err(|e| format!("Fallback signature error: {e}"))
}

#[tauri::command]
pub async fn open_repository(path: String) -> Result<RepoTimelineData, String> {
    tauri::async_runtime::spawn_blocking(move || build_timeline_sync(path))
        .await
        .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn clone_repository(
    url: String,
    target_dir: String,
    token: Option<String>,
) -> Result<RepoTimelineData, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut fetch_opts = FetchOptions::new();
        fetch_opts.remote_callbacks(make_remote_callbacks(token, git2::Config::open_default().ok()));

        let mut builder = RepoBuilder::new();
        builder.fetch_options(fetch_opts);

        builder
            .clone(&url, Path::new(&target_dir))
            .map_err(|e| format!("Failed to clone '{url}': {e}"))?;

        build_timeline_sync(target_dir)
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn get_working_status(repo_path: String) -> Result<WorkingStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;

        let mut opts = StatusOptions::new();
        opts.include_untracked(true)
            .recurse_untracked_dirs(true)
            .renames_head_to_index(true);

        let statuses = repo
            .statuses(Some(&mut opts))
            .map_err(|e| format!("Failed to read working status: {e}"))?;

        let mut staged = Vec::new();
        let mut unstaged = Vec::new();

        for entry in statuses.iter() {
            let path = match entry.path() {
                Some(p) => p.replace('\\', "/"),
                None => continue,
            };
            let st = entry.status();

            if st.intersects(
                Status::INDEX_NEW
                    | Status::INDEX_MODIFIED
                    | Status::INDEX_DELETED
                    | Status::INDEX_RENAMED
                    | Status::INDEX_TYPECHANGE,
            ) {
                let kind = if st.contains(Status::INDEX_NEW) {
                    "Added"
                } else if st.contains(Status::INDEX_DELETED) {
                    "Deleted"
                } else if st.contains(Status::INDEX_RENAMED) {
                    "Renamed"
                } else {
                    "Modified"
                };
                staged.push(WorkingFile {
                    path: path.clone(),
                    status: kind.to_string(),
                    staged: true,
                    insertions: 0,
                    deletions: 0,
                });
            }

            if st.intersects(
                Status::WT_NEW
                    | Status::WT_MODIFIED
                    | Status::WT_DELETED
                    | Status::WT_RENAMED
                    | Status::WT_TYPECHANGE,
            ) {
                let kind = if st.contains(Status::WT_NEW) {
                    "Untracked"
                } else if st.contains(Status::WT_DELETED) {
                    "Deleted"
                } else if st.contains(Status::WT_RENAMED) {
                    "Renamed"
                } else {
                    "Modified"
                };
                unstaged.push(WorkingFile {
                    path,
                    status: kind.to_string(),
                    staged: false,
                    insertions: 0,
                    deletions: 0,
                });
            }
        }

        let clean = staged.is_empty() && unstaged.is_empty();
        Ok(WorkingStatus {
            staged,
            unstaged,
            clean,
        })
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn get_file_diff(
    repo_path: String,
    file_path: String,
    staged: bool,
) -> Result<FileDiff, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;

        let mut opts = DiffOptions::new();
        opts.pathspec(&file_path)
            .include_untracked(true)
            .show_untracked_content(true)
            .context_lines(3);

        let diff = if staged {
            let head_tree = repo
                .head()
                .ok()
                .and_then(|h| h.peel_to_tree().ok());
            repo.diff_tree_to_index(head_tree.as_ref(), None, Some(&mut opts))
                .map_err(|e| format!("Failed to compute staged diff: {e}"))?
        } else {
            repo.diff_index_to_workdir(None, Some(&mut opts))
                .map_err(|e| format!("Failed to compute working-tree diff: {e}"))?
        };

        Ok(parse_diff_to_file_diff(&diff, file_path, staged))
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn get_commit_diff(
    repo_path: String,
    commit_sha: String,
    file_path: Option<String>,
) -> Result<FileDiff, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;
        let oid = Oid::from_str(&commit_sha)
            .map_err(|e| format!("Invalid commit SHA '{commit_sha}': {e}"))?;
        let commit = repo
            .find_commit(oid)
            .map_err(|e| format!("Commit not found: {e}"))?;
        let tree = commit
            .tree()
            .map_err(|e| format!("Commit tree missing: {e}"))?;
        let parent_tree = if commit.parent_count() > 0 {
            commit.parent(0).ok().and_then(|p| p.tree().ok())
        } else {
            None
        };

        let mut opts = DiffOptions::new();
        opts.context_lines(3);
        if let Some(ref fp) = file_path {
            opts.pathspec(fp);
        }

        let diff = repo
            .diff_tree_to_tree(parent_tree.as_ref(), Some(&tree), Some(&mut opts))
            .map_err(|e| format!("Failed to compute commit diff: {e}"))?;

        let label = file_path.unwrap_or_else(|| format!("commit {}", &commit_sha[..7.min(commit_sha.len())]));
        Ok(parse_diff_to_file_diff(&diff, label, false))
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn stage_file(repo_path: String, file_path: String) -> Result<WorkingStatus, String> {
    let rp = repo_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&rp).map_err(|e| format!("Failed to open repo: {e}"))?;
        let mut index = repo.index().map_err(|e| format!("Index error: {e}"))?;
        let workdir = repo.workdir().ok_or("Bare repository not supported")?;
        let full_path = workdir.join(&file_path);

        if full_path.exists() {
            index
                .add_path(Path::new(&file_path))
                .map_err(|e| format!("Failed to stage '{file_path}': {e}"))?;
        } else {
            index
                .remove_path(Path::new(&file_path))
                .map_err(|e| format!("Failed to stage deletion of '{file_path}': {e}"))?;
        }
        index
            .write()
            .map_err(|e| format!("Failed to write index: {e}"))?;
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))??;

    get_working_status(repo_path).await
}

#[tauri::command]
pub async fn unstage_file(repo_path: String, file_path: String) -> Result<WorkingStatus, String> {
    let rp = repo_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&rp).map_err(|e| format!("Failed to open repo: {e}"))?;
        if let Ok(head) = repo.head() {
            if let Ok(obj) = head.peel(ObjectType::Commit) {
                repo.reset_default(Some(&obj), [Path::new(&file_path)])
                    .map_err(|e| format!("Failed to unstage '{file_path}': {e}"))?;
                return Ok::<(), String>(());
            }
        }

        let mut index = repo.index().map_err(|e| format!("Index error: {e}"))?;
        index
            .remove_path(Path::new(&file_path))
            .map_err(|e| format!("Failed to unstage '{file_path}': {e}"))?;
        index
            .write()
            .map_err(|e| format!("Failed to write index: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))??;

    get_working_status(repo_path).await
}

#[tauri::command]
pub async fn stage_all(repo_path: String) -> Result<WorkingStatus, String> {
    let rp = repo_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&rp).map_err(|e| format!("Failed to open repo: {e}"))?;
        let mut index = repo.index().map_err(|e| format!("Index error: {e}"))?;
        index
            .add_all(["*"].iter(), IndexAddOption::DEFAULT, None)
            .map_err(|e| format!("Failed to stage all: {e}"))?;
        index
            .update_all(["*"].iter(), None)
            .map_err(|e| format!("Failed to update index: {e}"))?;
        index
            .write()
            .map_err(|e| format!("Failed to write index: {e}"))?;
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))??;

    get_working_status(repo_path).await
}

#[tauri::command]
pub async fn discard_file_changes(
    repo_path: String,
    file_path: String,
) -> Result<WorkingStatus, String> {
    let rp = repo_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&rp).map_err(|e| format!("Failed to open repo: {e}"))?;
        let status = repo
            .status_file(Path::new(&file_path))
            .unwrap_or(Status::CURRENT);

        if status.contains(Status::WT_NEW) {
            if let Some(workdir) = repo.workdir() {
                let target = workdir.join(&file_path);
                if target.is_file() {
                    fs::remove_file(&target)
                        .map_err(|e| format!("Failed to delete untracked file '{file_path}': {e}"))?;
                }
            }
        } else {
            let mut checkout_builder = CheckoutBuilder::new();
            checkout_builder.force().path(&file_path);
            repo.checkout_head(Some(&mut checkout_builder))
                .map_err(|e| format!("Failed to discard changes for '{file_path}': {e}"))?;
        }
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))??;

    get_working_status(repo_path).await
}

#[tauri::command]
pub async fn create_commit(
    repo_path: String,
    message: String,
    amend: bool,
) -> Result<CommitNode, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = message.trim();
        if trimmed.is_empty() {
            return Err("Commit message cannot be empty".to_string());
        }

        let repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;
        let sig = resolve_signature(&repo)?;
        let mut index = repo.index().map_err(|e| format!("Index error: {e}"))?;
        let tree_oid = index
            .write_tree()
            .map_err(|e| format!("Failed to write tree: {e}"))?;
        let tree = repo
            .find_tree(tree_oid)
            .map_err(|e| format!("Tree lookup error: {e}"))?;

        let new_oid = if amend {
            let head_commit = repo
                .head()
                .and_then(|h| h.peel_to_commit())
                .map_err(|e| format!("Cannot amend without an existing HEAD commit: {e}"))?;
            head_commit
                .amend(Some("HEAD"), None, Some(&sig), None, Some(trimmed), Some(&tree))
                .map_err(|e| format!("Failed to amend commit: {e}"))?
        } else {
            let parent_commit = repo.head().ok().and_then(|h| h.peel_to_commit().ok());
            match parent_commit {
                Some(ref parent) => repo
                    .commit(Some("HEAD"), &sig, &sig, trimmed, &tree, &[parent])
                    .map_err(|e| format!("Failed to create commit: {e}"))?,
                None => repo
                    .commit(Some("HEAD"), &sig, &sig, trimmed, &tree, &[])
                    .map_err(|e| format!("Failed to create initial commit: {e}"))?,
            }
        };

        let commit = repo
            .find_commit(new_oid)
            .map_err(|e| format!("Failed to load created commit: {e}"))?;
        let sha = new_oid.to_string();
        let short_sha = sha.chars().take(7).collect();
        let parents: Vec<String> = commit.parent_ids().map(|p| p.to_string()).collect();
        let (insertions, deletions, files_changed) = collect_commit_churn(&repo, &commit);
        let head_branch = repo
            .head()
            .ok()
            .and_then(|h| h.shorthand().map(|s| s.to_string()))
            .unwrap_or_else(|| "main".to_string());
        let timestamp = commit.time().seconds();

        Ok(CommitNode {
            sha,
            short_sha,
            is_merge: parents.len() > 1,
            parents,
            author_name: sig.name().unwrap_or("ChronoGit User").to_string(),
            author_email: sig.email().unwrap_or("user@chronogit.dev").to_string(),
            timestamp,
            iso_date: format_timestamp(timestamp),
            summary: commit.summary().unwrap_or(trimmed).to_string(),
            message: trimmed.to_string(),
            branches: vec![head_branch],
            tags: Vec::new(),
            is_head: true,
            insertions,
            deletions,
            files_changed,
        })
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn list_branches(repo_path: String) -> Result<BranchesAndStashes, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;
        collect_branches_and_stashes(&mut repo)
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn checkout_branch(
    repo_path: String,
    branch_name: String,
) -> Result<RepoTimelineData, String> {
    let rp = repo_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&rp).map_err(|e| format!("Failed to open repo: {e}"))?;
        let refname = format!("refs/heads/{branch_name}");
        let obj = repo
            .revparse_single(&refname)
            .map_err(|e| format!("Branch '{branch_name}' not found: {e}"))?;

        repo.checkout_tree(&obj, None)
            .map_err(|e| format!("Checkout conflict for '{branch_name}': {e}"))?;
        repo.set_head(&refname)
            .map_err(|e| format!("Failed to move HEAD to '{branch_name}': {e}"))?;
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))??;

    open_repository(repo_path).await
}

#[tauri::command]
pub async fn create_branch(
    repo_path: String,
    branch_name: String,
    from_commit: Option<String>,
) -> Result<RepoTimelineData, String> {
    let rp = repo_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&rp).map_err(|e| format!("Failed to open repo: {e}"))?;
        let target_commit = match from_commit {
            Some(sha) if !sha.is_empty() => {
                let oid = Oid::from_str(&sha).map_err(|e| format!("Invalid SHA '{sha}': {e}"))?;
                repo.find_commit(oid)
                    .map_err(|e| format!("Commit '{sha}' not found: {e}"))?
            }
            _ => repo
                .head()
                .and_then(|h| h.peel_to_commit())
                .map_err(|e| format!("Cannot create branch without HEAD commit: {e}"))?,
        };

        repo.branch(&branch_name, &target_commit, false)
            .map_err(|e| format!("Failed to create branch '{branch_name}': {e}"))?;

        let refname = format!("refs/heads/{branch_name}");
        let obj = target_commit.into_object();
        repo.checkout_tree(&obj, None)
            .map_err(|e| format!("Failed to checkout new branch '{branch_name}': {e}"))?;
        repo.set_head(&refname)
            .map_err(|e| format!("Failed to set HEAD to '{branch_name}': {e}"))?;

        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))??;

    open_repository(repo_path).await
}

#[tauri::command]
pub async fn stash_save(
    repo_path: String,
    message: Option<String>,
) -> Result<BranchesAndStashes, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;
        let sig = resolve_signature(&repo)?;
        let msg = message
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("ChronoGit WIP stash");
        repo.stash_save(&sig, msg, Some(StashFlags::INCLUDE_UNTRACKED))
            .map_err(|e| format!("Failed to stash changes: {e}"))?;
        collect_branches_and_stashes(&mut repo)
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn stash_pop(repo_path: String, index: usize) -> Result<BranchesAndStashes, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;
        repo.stash_pop(index, None)
            .map_err(|e| format!("Failed to pop stash@{{{index}}}: {e}"))?;
        collect_branches_and_stashes(&mut repo)
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn git_pull(repo_path: String, token: Option<String>) -> Result<SyncResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;
        let head = repo
            .head()
            .map_err(|e| format!("Cannot pull without HEAD: {e}"))?;
        let branch = head
            .shorthand()
            .ok_or("Detached HEAD cannot pull")?
            .to_string();

        let cfg = repo.config().ok();
        let mut remote = repo
            .find_remote("origin")
            .map_err(|e| format!("Remote 'origin' not found: {e}"))?;

        let mut fetch_opts = FetchOptions::new();
        fetch_opts.remote_callbacks(make_remote_callbacks(token, cfg));
        remote
            .fetch(&[&branch], Some(&mut fetch_opts), None)
            .map_err(|e| format!("Fetch from origin failed: {e}"))?;

        let fetch_head = repo
            .find_reference("FETCH_HEAD")
            .map_err(|e| format!("Missing FETCH_HEAD after fetch: {e}"))?;
        let fetch_commit = repo
            .reference_to_annotated_commit(&fetch_head)
            .map_err(|e| format!("Could not resolve FETCH_HEAD: {e}"))?;

        let (analysis, _) = repo
            .merge_analysis(&[&fetch_commit])
            .map_err(|e| format!("Merge analysis failed: {e}"))?;

        let command = format!("git pull --ff-only origin {branch}");

        if analysis.is_up_to_date() {
            return Ok(SyncResult {
                success: true,
                summary: format!("Branch '{branch}' is already up to date with origin."),
                updated_commits: 0,
                command,
            });
        }

        if analysis.is_fast_forward() {
            let refname = format!("refs/heads/{branch}");
            let old_oid = head.target();
            let target_oid = fetch_commit.id();
            let mut reference = repo
                .find_reference(&refname)
                .map_err(|e| format!("Missing local branch ref: {e}"))?;
            reference
                .set_target(target_oid, "ChronoGit fast-forward pull")
                .map_err(|e| format!("Failed to fast-forward '{branch}': {e}"))?;
            repo.set_head(&refname)
                .map_err(|e| format!("Failed to update HEAD: {e}"))?;
            repo.checkout_head(Some(CheckoutBuilder::new().force()))
                .map_err(|e| format!("Failed to update working tree: {e}"))?;

            let count = old_oid
                .and_then(|o| repo.graph_ahead_behind(target_oid, o).ok())
                .map(|(a, _)| a)
                .unwrap_or(1);

            return Ok(SyncResult {
                success: true,
                summary: format!("Fast-forwarded '{branch}' (+{count} commits)."),
                updated_commits: count,
                command,
            });
        }

        Err("Remote branch diverged; fast-forward pull not possible. Rebase or merge manually.".to_string())
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}

#[tauri::command]
pub async fn git_push(repo_path: String, token: Option<String>) -> Result<SyncResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::discover(&repo_path)
            .map_err(|e| format!("Failed to open repo: {e}"))?;
        let head = repo
            .head()
            .map_err(|e| format!("Cannot push without HEAD: {e}"))?;
        let branch = head
            .shorthand()
            .ok_or("Detached HEAD cannot push")?
            .to_string();

        let cfg = repo.config().ok();
        let mut remote = repo
            .find_remote("origin")
            .map_err(|e| format!("Remote 'origin' not found: {e}"))?;

        let refspec = format!("refs/heads/{branch}:refs/heads/{branch}");
        let mut push_opts = PushOptions::new();
        push_opts.remote_callbacks(make_remote_callbacks(token.clone(), cfg));

        let _ = remote.connect_auth(Direction::Push, Some(make_remote_callbacks(token, repo.config().ok())), None);
        remote
            .push(&[&refspec], Some(&mut push_opts))
            .map_err(|e| format!("Push to origin/{branch} failed: {e}"))?;

        Ok(SyncResult {
            success: true,
            summary: format!("Pushed '{branch}' to origin/{branch}."),
            updated_commits: 1,
            command: format!("git push origin {branch}"),
        })
    })
    .await
    .map_err(|e| format!("Background task error: {e}"))?
}
