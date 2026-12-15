# ChronoGit — Interactive Git Branch Time-Machine & QoL Git GUI

A tactile, high-contrast **Tauri v2 + Rust (`git2`)** desktop Git GUI and **Browser Live Sandbox (`isomorphic-git` + `LightningFS`)** built with Vite, React, TypeScript, Tailwind CSS, and Framer Motion.

## Features

- **Dual-Mode `GitBridge` Runtime:**
  - **Native Desktop (Tauri v2 + Rust `libgit2`):** Fast async `spawn_blocking` DAG traversal, working-tree diffs, staging/unstaging, discard-to-HEAD, commits & amend, branching, stashes, and remote pull/push with native folder dialogs.
  - **Browser Demo Fallback (Vercel-ready):** Ships 3 pre-built interactive demo repositories (`bakayayeto/ya-yey`, `bakayayeto/Snaplytics`, and `chronogit/oxide-cc`) backed by `@isomorphic-git/lightning-fs` with an integrated working-tree scratchpad editor.
- **High-DPI Interactive Commit DAG Canvas:** Pannable, zoomable topological branch lanes, smooth cubic Bezier curves, neon-mint active playhead history, dimmed future commits, amber double-ring merge halos, and branch/tag pills.
- **Time-Machine Scrubber & Live Hotspot Heatmap:** Play/Pause (`Space`), step (`←`/`→`), speed toggle (`1x`, `2x`, `5x`), commit activity sparkline, cumulative file-churn heatmap up to commit `t`, unified syntax-tinted diff viewer, and full commit metadata inspector.
- **Tactile Micro-Engineered UI Primitives:** Mechanical vertical slot-reel `RollingNumber` odometers, indexed `TelemetryPill` status cards, spring-animated `SegmentedControl` pills, fanning physical `BranchStashWallet` cards, live equivalent `$ git ...` CLI audit bar, and procedural Web Audio `12ms` mechanical detent ticks + harmonic chimes.

## Development & Build

```bash
# Install dependencies
npm install

# Run web preview (Browser Sandbox Mode)
npm run dev

# Build production web bundle (Vercel-ready)
npm run build

# Verify Rust Tauri v2 backend
cd src-tauri && cargo check

# Run native Tauri v2 desktop app
npm run tauri dev

# Build Windows .exe / .msi installer
npm run tauri build
```

## Releases

Pushing a version tag (e.g. `git tag v0.1.0 && git push origin v0.1.0`) triggers `.github/workflows/release.yml` to compile and publish Windows `.exe` / `.msi` installers to GitHub Releases.
