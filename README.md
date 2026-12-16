# Git UI — Interactive Git Branch Time-Machine & QoL Git GUI

A tactile, high-contrast **Tauri v2 + Rust (`git2`)** desktop Git GUI with **Ed25519 signed auto-updates** and a **Browser Live Sandbox (`isomorphic-git` + `LightningFS`)** built with Vite, React, TypeScript, Tailwind CSS, and Framer Motion.

> See [USER_MANUAL.md](./USER_MANUAL.md) for the complete user guide, shortcuts, and auto-updater documentation.

## Features

- **Dual-Mode `GitBridge` Runtime:**
  - **Native Desktop (Tauri v2 + Rust `libgit2`):** Fast async `spawn_blocking` DAG traversal, working-tree diffs, staging/unstaging, discard-to-HEAD, commits & amend, branching, stashes, remote pull/push with native folder dialogs, and **Ed25519 signed auto-updating Windows installers (`.exe` & `.msi`)**.
  - **Browser Demo Fallback (Vercel / Portfolio-ready):** Ships 3 pre-built interactive demo repositories (`bakayayeto/ya-yey`, `bakayayeto/Snaplytics`, and `chronogit/oxide-cc`) backed by `@isomorphic-git/lightning-fs` with an integrated working-tree scratchpad editor.
- **High-DPI Interactive Commit DAG Canvas:** Pannable, zoomable topological branch lanes, smooth cubic Bezier curves, neon-mint active playhead history, dimmed future commits, amber double-ring merge halos, and branch/tag pills.
- **Time-Machine Scrubber & Live Hotspot Heatmap:** Play/Pause (`Space`), step (`←`/`→`), speed toggle (`1x`, `2x`, `5x`), commit activity sparkline, cumulative file-churn heatmap up to commit `t`, unified syntax-tinted diff viewer, and full commit metadata inspector.
- **Tactile Micro-Engineered UI Primitives:** Mechanical vertical slot-reel `RollingNumber` odometers, indexed `TelemetryPill` status cards, spring-animated `SegmentedControl` pills, fanning physical `BranchStashWallet` cards, live equivalent `$ git ...` CLI audit bar, and procedural Web Audio `12ms` mechanical detent ticks + harmonic chimes.

## Development & Build

```bash
# Install dependencies
npm install

# Run web preview (Browser Sandbox Mode)
npm run dev

# Build production web bundle
npm run build

# Verify Rust Tauri v2 backend
cd src-tauri && cargo check

# Run native Tauri v2 desktop app
npm run tauri dev

# Build signed Windows .exe (NSIS) & .msi auto-updating installers
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$HOME\.tauri\chronogit.key" -Raw
npm run tauri build
```

## Automated Signed Releases

Add `TAURI_SIGNING_PRIVATE_KEY` to your GitHub repository secrets, then push a version tag (e.g. `git tag v0.1.0 && git push origin v0.1.0`). `.github/workflows/release.yml` automatically builds and publishes signed `.exe` / `.msi` installers alongside `latest.json` so existing installations auto-update seamlessly.
