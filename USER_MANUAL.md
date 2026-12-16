# Git UI — User Manual

Welcome to **Git UI**, an interactive Git Branch Time-Machine and Quality-of-Life (QoL) Git Desktop GUI powered by **Tauri v2 + Rust (`libgit2`)**, complete with a live browser sandbox powered by `isomorphic-git` and `@isomorphic-git/lightning-fs`.

---

## 1. Installation & Automatic Updates

### Windows Native Desktop Installers
Download the latest signed Windows installer from the [GitHub Releases](https://github.com/bakayayeto/GIT-GUI/releases/latest) page:
- **`Git UI_<version>_x64-setup.exe` (Recommended):** Lightweight NSIS installer that installs per-user without requiring administrator privileges and supports silent background auto-updates.
- **`Git UI_<version>_x64_en-US.msi`:** Standard Windows Installer package for enterprise or managed machines.

### Signed Ed25519 Auto-Updates
Git UI includes a built-in Tauri v2 cryptographic auto-updater:
1. **Automatic Launch Check:** 4 seconds after launch, Git UI checks `https://github.com/bakayayeto/GIT-GUI/releases/latest/download/latest.json` silently in the background.
2. **Manual Check:** Click the **Updates** button in the top-right toolbar at any time.
3. **One-Click Install & Restart:** When a newer release is available, a neon-mint banner appears at the top of the window. Clicking **Update & Restart** downloads the release, verifies its Ed25519 signature against the embedded public key, applies the update silently, and relaunches Git UI automatically.

---

## 2. Runtime Modes

Git UI automatically detects where it is running:
- **RUST NATIVE (Desktop App):** Uses Rust `git2` (`libgit2`) on background threads (`spawn_blocking`) for instant 60fps DAG traversal, real filesystem folder picking, native staging/index writes, credential helpers, and remote push/pull.
- **LIVE SANDBOX (Web Browser):** When opened in a web browser (such as on a portfolio showcase), Git UI boots an in-browser Git engine backed by `isomorphic-git` + `LightningFS` with 3 pre-built interactive repositories (`bakayayeto/ya-yey`, `bakayayeto/Snaplytics`, and `chronogit/oxide-cc`) plus a built-in file Scratchpad editor.

---

## 3. Opening & Cloning Repositories

- **Open Folder (Desktop):** Click **Open Folder** in the top toolbar to open any local Git repository on disk via the native OS folder dialog.
- **Demo Repository Switcher (Web Sandbox):** Use the dropdown in the top toolbar to switch instantly between the 3 pre-seeded interactive repositories.
- **Clone Repository:** Click **Clone**, enter an HTTPS repository URL (and optional target folder path + Personal Access Token for private repositories on desktop), and click **Clone Repository**.

---

## 4. Working Tree, Staging & Commit Composer (Left Pane)

### Viewing & Diffing Working Changes
- Modified (`M`), Added (`A`), Deleted (`D`), Renamed (`R`), and Untracked (`U`) files appear under **STAGED** and **UNSTAGED**.
- Click any file row to open its live line-by-line unified diff in the right-hand **02 Diff** inspector.

### Staging, Unstaging & Discarding
- **Stage (`+`):** Stages an individual file into the Git index (`git add -- <file>`).
- **Stage All:** Stages all modified, new, and deleted working-tree files in one click (`git add -A`).
- **Unstage (`-`):** Removes a file from the staged index without losing your edits (`git restore --staged -- <file>`).
- **Discard Changes (`↺`):** Reverts a working-tree file back to `HEAD` (`git checkout -- <file>`). Clicking `↺` reveals an inline **Revert to HEAD? / Discard / Cancel** prompt to prevent accidental data loss.

### Demo Mode Scratchpad Editor
- In browser sandbox mode, click **Scratchpad** (or the edit icon on any file row) to modify existing files or create new files directly inside the virtual workspace and immediately see them appear under **UNSTAGED** with live unified diffs.

### Creating & Amending Commits
1. Stage one or more files (or enable **Amend HEAD** to update the latest commit).
2. Enter a concise summary line (and an optional multi-line body).
3. Click **Commit** or press **`Ctrl + Enter`** (`Cmd + Enter` on macOS).
4. The new commit animates directly onto the DAG canvas with a neon-mint ripple and a soft harmonic chime.

---

## 5. Interactive Commit DAG Canvas (Center Pane)

- **Deterministic Branch Lanes:** `main` / `master` commits stay aligned on the primary neon-mint spine (`#21ffc0`), while feature branches curve smoothly onto dedicated color-coded lanes (`#38bdf8` cyan, `#f59e0b` amber, violet, coral) with cubic Bezier edges.
- **Active vs. Future History:** Commits up to the current Time-Machine playhead glow vividly; commits ahead of the playhead render as dimmed outlines so you can visually watch branches evolve.
- **Merge Commits:** Merge commits display a distinctive amber double-ring halo and dashed merge-parent curves.
- **Navigation Controls:**
  - **Drag** anywhere on the canvas to pan.
  - **Scroll wheel** to zoom toward your cursor.
  - **Click any commit node** to jump the playhead directly to that commit.
  - **Hover any commit node** for an instant floating summary card (`SHA`, author, message, `+ins / -del`).
  - Use the bottom-right camera toolbar (**`-`**, **`+`**, **Center on Playhead**, **Fit Full DAG**) to reframe the graph at any time.

---

## 6. Time-Machine Scrubber (Bottom Dock)

Scrub through your repository's history chronologically from root commit to `HEAD`:
- **Play / Pause (`Space`):** Automatically replays commit history commit-by-commit.
- **Step Back / Step Forward (`←` / `→`):** Moves one commit at a time with subtle `12ms` mechanical detent clicks.
- **Jump Start / Jump Latest:** Immediately jumps to the initial commit or `HEAD`.
- **Playback Speed (`1x` / `2x` / `5x`):** Adjusts replay tempo via the spring-animated segmented control.
- **Activity Sparkline & Playhead:** Drag directly along the churn sparkline bar to scrub to any point in time; watch the mechanical **COMMIT** (`014 / 015`) and **DELTA** (`+10 / -3`) rolling odometers update smoothly.

---

## 7. Hotspots, Diff & Metadata Inspector (Right Pane)

Switch views using the top segmented control:
- **`01 Hotspots`:** Displays a cumulative proportional file-churn heatmap computed strictly up to the current playhead timestamp `T`. Tiles glow from obsidian (`#171717`) through neon mint (`#21ffc0`) to high-churn amber (`#f59e0b`). Click any file tile or ranked bar to jump straight to its diff.
- **`02 Diff`:** Syntax-tinted unified diff viewer showing old/new line numbers, hunk headers (`@@`), added lines (`#21ffc0`), and deleted lines (`#fb7185`) for either a working-tree file or the active commit.
- **`03 Metadata`:** Shows the full commit SHA (with one-click copy), author name/email, commit timestamp, branch & tag badges, clickable parent commit SHAs (jump directly to any parent), full commit message, and clickable changed-files list.

---

## 8. Branch & Stash Wallet (Top Toolbar)

Click the branch pill (e.g. `main`) in the top toolbar to open the tactile **Branch & Stash Wallet**:
- **Branches Tab:** Hover over the stacked cards to fan them out smoothly; click any branch card to checkout immediately (`git checkout <branch>`), or enter a name and click **+ Branch** to branch off the active commit (`git checkout -b <name>`).
- **Stashes Tab:** Enter an optional note and click **Stash** to tuck away dirty working-tree files (`git stash push -u`), or click **Pop** on any stacked stash card to restore it (`git stash pop stash@{n}`).

---

## 9. Remote Sync, Telemetry & CLI Audit Trail

- **Pull (`↓`):** Fetches from `origin` and fast-forwards the active branch (`git pull --ff-only origin <branch>`).
- **Push (`↑`):** Pushes local commits to `origin` (`git push origin <branch>`). The rolling odometer badge (`↑ 02`) tracks unpushed commits in real time.
- **Telemetry Pills (`01` / `02` / `03`):** Live status readouts for **Repository Status** (`Optimal • Clean` or pending count), **Sync Latency** (`ms` + repo KB), and **Hotspot Score** (`%` churn concentration + estimated LOC).
- **Audio Toggle:** Click the speaker icon in the top-right corner to mute or unmute mechanical scrub ticks and harmonic commit/push/merge chimes.
- **Live Equivalent Git CLI Bar (Footer):** Displays the exact equivalent `$ git ...` command and execution time for every GUI action. Click the copy icon to copy the command or click **Log (N)** to expand the full session audit trail.

---

## 10. Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause Time-Machine replay |
| `←` / `→` | Step backward / forward one commit |
| `Ctrl + Enter` | Commit staged changes from the Commit Composer |
| `Mouse Wheel` | Zoom Commit DAG canvas toward cursor |
| `Click + Drag` | Pan Commit DAG canvas |

---

## 11. Troubleshooting

- **Push / Pull Authentication (Desktop):** Ensure Git Credential Manager is configured on your system, or provide a GitHub Personal Access Token (`PAT`) when cloning/syncing private HTTPS repositories.
- **Fast-Forward Pull Rejected:** If your local branch diverged from `origin`, Git UI protects your work by refusing a destructive overwrite. Rebase or merge via CLI, then refresh the repository.
- **Auto-Update Check Fails Offline:** Update checks require internet access to reach GitHub Releases; Git UI continues operating completely offline without interruption.
