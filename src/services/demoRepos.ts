import type { DemoRepoDescriptor } from "../types/git";

export interface DemoCommitSpec {
  branch: string;
  createBranchFrom?: string;
  mergeBranch?: string;
  authorName: string;
  authorEmail: string;
  hoursAgo: number;
  message: string;
  tag?: string;
  files: Record<string, string | null>;
}

export interface DemoStashSpec {
  branch: string;
  message: string;
  files: Record<string, string>;
}

export interface DemoRepoBlueprint {
  descriptor: DemoRepoDescriptor;
  initialHeadBranch: string;
  initialUnpushed: number;
  commits: DemoCommitSpec[];
  workingEdits: Record<string, string>;
  initialStashes: DemoStashSpec[];
  pullTemplates: Array<{
    authorName: string;
    authorEmail: string;
    message: string;
    files: Record<string, string>;
  }>;
}

export const DEMO_REPO_BLUEPRINTS: Record<string, DemoRepoBlueprint> = {
  "ya-yey": {
    descriptor: {
      id: "ya-yey",
      slug: "bakayayeto/ya-yey",
      name: "ya-yey",
      description: "Kinetic UI micro-physics & WebGL shader playground with tactile spring odometers",
      language: "TypeScript",
      remoteUrl: "https://github.com/bakayayeto/ya-yey.git",
    },
    initialHeadBranch: "main",
    initialUnpushed: 2,
    commits: [
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 180,
        message: "chore: initialize ya-yey kinetic workspace & canvas loop",
        tag: "v0.1.0",
        files: {
          "README.md": `# ya-yey\n\nTactile kinetic micro-physics & WebGL bloom toolkit.\n\n## Architecture\n- \`src/engine/spring.ts\` — damped harmonic spring integrator\n- \`src/shaders/bloom.glsl\` — dual-pass Kawase neon glow\n- \`src/ui/odometer.tsx\` — slot-reel rolling counter\n`,
          "package.json": `{\n  "name": "ya-yey",\n  "version": "0.1.0",\n  "private": true,\n  "scripts": {\n    "dev": "vite",\n    "build": "vite build"\n  }\n}\n`,
          "src/engine/spring.ts": `export interface SpringConfig {\n  stiffness: number;\n  damping: number;\n  mass: number;\n}\n\nexport function stepSpring(pos: number, vel: number, target: number, cfg: SpringConfig, dt: number) {\n  const force = -cfg.stiffness * (pos - target);\n  const damper = -cfg.damping * vel;\n  const accel = (force + damper) / cfg.mass;\n  const nextVel = vel + accel * dt;\n  const nextPos = pos + nextVel * dt;\n  return { pos: nextPos, vel: nextVel };\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 162,
        message: "feat(engine): add sub-stepped RK4 spring solver for 120Hz displays",
        files: {
          "src/engine/spring.ts": `export interface SpringConfig {\n  stiffness: number;\n  damping: number;\n  mass: number;\n  precision?: number;\n}\n\nexport const TACTILE_PRESET: SpringConfig = {\n  stiffness: 380,\n  damping: 30,\n  mass: 0.8,\n  precision: 0.001,\n};\n\nexport function stepSpring(pos: number, vel: number, target: number, cfg: SpringConfig, dt: number) {\n  const subSteps = dt > 0.012 ? 2 : 1;\n  const h = dt / subSteps;\n  let p = pos;\n  let v = vel;\n  for (let i = 0; i < subSteps; i++) {\n    const force = -cfg.stiffness * (p - target);\n    const damper = -cfg.damping * v;\n    const accel = (force + damper) / cfg.mass;\n    v += accel * h;\n    p += v * h;\n  }\n  const settled = Math.abs(p - target) < (cfg.precision ?? 0.001) && Math.abs(v) < 0.01;\n  return { pos: settled ? target : p, vel: settled ? 0 : v, settled };\n}\n`,
          "src/engine/clock.ts": `export class FrameClock {\n  private last = 0;\n  public tick(now: number): number {\n    if (this.last === 0) {\n      this.last = now;\n      return 1 / 60;\n    }\n    const dt = Math.min((now - this.last) / 1000, 0.05);\n    this.last = now;\n    return dt;\n  }\n}\n`,
        },
      },
      {
        branch: "feat/webgl-bloom",
        createBranchFrom: "main",
        authorName: "Maya Lin",
        authorEmail: "maya@bakayayeto.io",
        hoursAgo: 146,
        message: "feat(shader): author dual-pass Kawase neon-mint bloom fragment shader",
        files: {
          "src/shaders/bloom.glsl": `precision highp float;\nuniform sampler2D uScene;\nuniform vec2 uTexelSize;\nuniform float uIntensity;\nvarying vec2 vUv;\n\nvoid main() {\n  vec3 acc = texture2D(uScene, vUv).rgb * 0.4;\n  acc += texture2D(uScene, vUv + vec2(uTexelSize.x, uTexelSize.y)).rgb * 0.15;\n  acc += texture2D(uScene, vUv + vec2(-uTexelSize.x, uTexelSize.y)).rgb * 0.15;\n  acc += texture2D(uScene, vUv + vec2(uTexelSize.x, -uTexelSize.y)).rgb * 0.15;\n  acc += texture2D(uScene, vUv + vec2(-uTexelSize.x, -uTexelSize.y)).rgb * 0.15;\n  gl_FragColor = vec4(acc * uIntensity, 1.0);\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 132,
        message: "feat(ui): scaffold mechanical RollingOdometer component",
        files: {
          "src/ui/odometer.tsx": `import React from "react";\n\nexport interface OdometerProps {\n  value: number;\n  digits?: number;\n}\n\nexport function formatOdometer(value: number, digits = 3): string[] {\n  return String(Math.max(0, Math.round(value))).padStart(digits, "0").split("");\n}\n\nexport const RollingOdometer: React.FC<OdometerProps> = ({ value, digits = 3 }) => {\n  const slots = formatOdometer(value, digits);\n  return <span data-odometer>{slots.join("")}</span>;\n};\n`,
        },
      },
      {
        branch: "feat/webgl-bloom",
        authorName: "Maya Lin",
        authorEmail: "maya@bakayayeto.io",
        hoursAgo: 118,
        message: "perf(shader): add luminance threshold mask to preserve obsidian blacks",
        files: {
          "src/shaders/bloom.glsl": `precision highp float;\nuniform sampler2D uScene;\nuniform vec2 uTexelSize;\nuniform float uIntensity;\nuniform float uThreshold;\nvarying vec2 vUv;\n\nvec3 extractBright(vec3 c) {\n  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));\n  return c * smoothstep(uThreshold, uThreshold + 0.25, luma);\n}\n\nvoid main() {\n  vec3 base = texture2D(uScene, vUv).rgb;\n  vec3 glow = extractBright(base) * 0.4;\n  glow += extractBright(texture2D(uScene, vUv + uTexelSize).rgb) * 0.15;\n  glow += extractBright(texture2D(uScene, vUv - uTexelSize).rgb) * 0.15;\n  glow += extractBright(texture2D(uScene, vUv + vec2(uTexelSize.x, -uTexelSize.y)).rgb) * 0.15;\n  glow += extractBright(texture2D(uScene, vUv + vec2(-uTexelSize.x, uTexelSize.y)).rgb) * 0.15;\n  gl_FragColor = vec4(base + glow * uIntensity, 1.0);\n}\n`,
          "src/shaders/pipeline.ts": `export interface BloomConfig {\n  intensity: number;\n  threshold: number;\n  passes: number;\n}\n\nexport const OBSIDIAN_BLOOM: BloomConfig = {\n  intensity: 0.72,\n  threshold: 0.65,\n  passes: 3,\n};\n`,
        },
      },
      {
        branch: "main",
        mergeBranch: "feat/webgl-bloom",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 98,
        message: "Merge branch 'feat/webgl-bloom' into main",
        tag: "v0.2.0",
        files: {},
      },
      {
        branch: "feat/haptic-audio",
        createBranchFrom: "main",
        authorName: "Devon Park",
        authorEmail: "devon@bakayayeto.io",
        hoursAgo: 84,
        message: "feat(audio): synthesize 12ms detent click using bandpass triangle pulse",
        files: {
          "src/audio/detent.ts": `export interface DetentOptions {\n  pitch?: number;\n  gain?: number;\n}\n\nexport function triggerDetent(ctx: AudioContext, opts: DetentOptions = {}) {\n  const now = ctx.currentTime;\n  const osc = ctx.createOscillator();\n  const gain = ctx.createGain();\n  osc.type = "triangle";\n  osc.frequency.setValueAtTime(1400 * (opts.pitch ?? 1), now);\n  osc.frequency.exponentialRampToValueAtTime(320, now + 0.012);\n  gain.gain.setValueAtTime(opts.gain ?? 0.05, now);\n  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);\n  osc.connect(gain);\n  gain.connect(ctx.destination);\n  osc.start(now);\n  osc.stop(now + 0.015);\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 72,
        message: "feat(ui): add spring-weighted wallet card fanout physics",
        files: {
          "src/ui/walletStack.ts": `export interface WalletCardLayout {\n  index: number;\n  offsetY: number;\n  scale: number;\n  zIndex: number;\n}\n\nexport function computeWalletFan(count: number, hovered: number | null): WalletCardLayout[] {\n  return Array.from({ length: count }, (_, index) => ({\n    index,\n    offsetY: hovered === index ? -6 : hovered !== null && index > hovered ? 12 : 0,\n    scale: hovered === index ? 1.02 : 1.0,\n    zIndex: hovered === index ? 20 : index + 1,\n  }));\n}\n`,
        },
      },
      {
        branch: "feat/haptic-audio",
        authorName: "Devon Park",
        authorEmail: "devon@bakayayeto.io",
        hoursAgo: 58,
        message: "fix(audio): debounce scrub detents at 24ms to prevent clipping on fast drags",
        files: {
          "src/audio/detent.ts": `export interface DetentOptions {\n  pitch?: number;\n  gain?: number;\n  minIntervalMs?: number;\n}\n\nlet lastDetentMs = 0;\n\nexport function triggerDetent(ctx: AudioContext, opts: DetentOptions = {}) {\n  const nowMs = performance.now();\n  if (nowMs - lastDetentMs < (opts.minIntervalMs ?? 24)) return;\n  lastDetentMs = nowMs;\n\n  const now = ctx.currentTime;\n  const osc = ctx.createOscillator();\n  const gain = ctx.createGain();\n  osc.type = "triangle";\n  osc.frequency.setValueAtTime(1450 * (opts.pitch ?? 1), now);\n  osc.frequency.exponentialRampToValueAtTime(340, now + 0.012);\n  gain.gain.setValueAtTime(opts.gain ?? 0.052, now);\n  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);\n  osc.connect(gain);\n  gain.connect(ctx.destination);\n  osc.start(now);\n  osc.stop(now + 0.015);\n}\n`,
        },
      },
      {
        branch: "main",
        mergeBranch: "feat/haptic-audio",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 44,
        message: "Merge branch 'feat/haptic-audio' into main",
        files: {},
      },
      {
        branch: "feat/time-scrubber",
        createBranchFrom: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 31,
        message: "feat(scrubber): add sparkline density binning for commit bursts",
        files: {
          "src/ui/sparkline.ts": `export function binActivity(values: number[], buckets = 24): number[] {\n  if (values.length === 0) return Array(buckets).fill(0);\n  const out = Array(buckets).fill(0);\n  values.forEach((v, idx) => {\n    const b = Math.min(buckets - 1, Math.floor((idx / values.length) * buckets));\n    out[b] += v;\n  });\n  const max = Math.max(1, ...out);\n  return out.map((v) => Number((v / max).toFixed(3)));\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 20,
        message: "refactor(engine): expose energy telemetry readout for status pills",
        files: {
          "src/engine/spring.ts": `export interface SpringConfig {\n  stiffness: number;\n  damping: number;\n  mass: number;\n  precision?: number;\n}\n\nexport const TACTILE_PRESET: SpringConfig = {\n  stiffness: 380,\n  damping: 30,\n  mass: 0.8,\n  precision: 0.001,\n};\n\nexport function springEnergy(pos: number, vel: number, target: number, cfg: SpringConfig): number {\n  const potential = 0.5 * cfg.stiffness * Math.pow(pos - target, 2);\n  const kinetic = 0.5 * cfg.mass * vel * vel;\n  return potential + kinetic;\n}\n\nexport function stepSpring(pos: number, vel: number, target: number, cfg: SpringConfig, dt: number) {\n  const subSteps = dt > 0.012 ? 2 : 1;\n  const h = dt / subSteps;\n  let p = pos;\n  let v = vel;\n  for (let i = 0; i < subSteps; i++) {\n    const force = -cfg.stiffness * (p - target);\n    const damper = -cfg.damping * v;\n    const accel = (force + damper) / cfg.mass;\n    v += accel * h;\n    p += v * h;\n  }\n  const settled = Math.abs(p - target) < (cfg.precision ?? 0.001) && Math.abs(v) < 0.01;\n  return { pos: settled ? target : p, vel: settled ? 0 : v, settled };\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 9,
        message: "perf(ui): memoize odometer digit columns and align tabular numerals",
        tag: "v0.4.0",
        files: {
          "src/ui/odometer.tsx": `import React, { useMemo } from "react";\n\nexport interface OdometerProps {\n  value: number;\n  digits?: number;\n  accent?: "mint" | "cyan" | "amber";\n}\n\nexport function formatOdometer(value: number, digits = 3): string[] {\n  return String(Math.max(0, Math.round(value))).padStart(digits, "0").split("");\n}\n\nexport const RollingOdometer: React.FC<OdometerProps> = ({ value, digits = 3, accent = "mint" }) => {\n  const slots = useMemo(() => formatOdometer(value, digits), [value, digits]);\n  return (\n    <span data-odometer data-accent={accent} className="tabular-nums font-mono">\n      {slots.join("")}\n    </span>\n  );\n};\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 3,
        message: "chore(release): bump package version to 0.4.0 with obsidian preset",
        files: {
          "package.json": `{\n  "name": "ya-yey",\n  "version": "0.4.0",\n  "private": true,\n  "scripts": {\n    "dev": "vite",\n    "build": "vite build",\n    "bench": "node scripts/bench-spring.mjs"\n  }\n}\n`,
        },
      },
    ],
    workingEdits: {
      "src/engine/spring.ts": `export interface SpringConfig {\n  stiffness: number;\n  damping: number;\n  mass: number;\n  precision?: number;\n}\n\nexport const TACTILE_PRESET: SpringConfig = {\n  stiffness: 410,\n  damping: 32,\n  mass: 0.78,\n  precision: 0.0005,\n};\n\nexport const SNAPPY_ODOMETER_PRESET: SpringConfig = {\n  stiffness: 460,\n  damping: 34,\n  mass: 0.7,\n  precision: 0.001,\n};\n\nexport function springEnergy(pos: number, vel: number, target: number, cfg: SpringConfig): number {\n  const potential = 0.5 * cfg.stiffness * Math.pow(pos - target, 2);\n  const kinetic = 0.5 * cfg.mass * vel * vel;\n  return potential + kinetic;\n}\n\nexport function stepSpring(pos: number, vel: number, target: number, cfg: SpringConfig, dt: number) {\n  const subSteps = dt > 0.012 ? 2 : 1;\n  const h = dt / subSteps;\n  let p = pos;\n  let v = vel;\n  for (let i = 0; i < subSteps; i++) {\n    const force = -cfg.stiffness * (p - target);\n    const damper = -cfg.damping * v;\n    const accel = (force + damper) / cfg.mass;\n    v += accel * h;\n    p += v * h;\n  }\n  const settled = Math.abs(p - target) < (cfg.precision ?? 0.001) && Math.abs(v) < 0.01;\n  return { pos: settled ? target : p, vel: settled ? 0 : v, settled };\n}\n`,
      "src/shaders/pipeline.ts": `export interface BloomConfig {\n  intensity: number;\n  threshold: number;\n  passes: number;\n  mintTint: [number, number, number];\n}\n\nexport const OBSIDIAN_BLOOM: BloomConfig = {\n  intensity: 0.84,\n  threshold: 0.62,\n  passes: 4,\n  mintTint: [0.129, 1.0, 0.753],\n};\n`,
    },
    initialStashes: [
      {
        branch: "main",
        message: "WIP on main: experimental chromatic aberration shader pass",
        files: {
          "src/shaders/chromatic.glsl": `precision highp float;\nuniform sampler2D uScene;\nuniform float uShift;\nvarying vec2 vUv;\nvoid main() {\n  float r = texture2D(uScene, vUv + vec2(uShift, 0.0)).r;\n  float g = texture2D(uScene, vUv).g;\n  float b = texture2D(uScene, vUv - vec2(uShift, 0.0)).b;\n  gl_FragColor = vec4(r, g, b, 1.0);\n}\n`,
        },
      },
    ],
    pullTemplates: [
      {
        authorName: "Maya Lin",
        authorEmail: "maya@bakayayeto.io",
        message: "perf(shader): clamp high-DPI DPR to 2.0 on mobile GPUs",
        files: {
          "src/engine/clock.ts": `export class FrameClock {\n  private last = 0;\n  public readonly dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;\n  public tick(now: number): number {\n    if (this.last === 0) {\n      this.last = now;\n      return 1 / 60;\n    }\n    const dt = Math.min((now - this.last) / 1000, 0.05);\n    this.last = now;\n    return dt;\n  }\n}\n`,
        },
      },
      {
        authorName: "Devon Park",
        authorEmail: "devon@bakayayeto.io",
        message: "feat(audio): add merge chord harmonic shimmer preset",
        files: {
          "src/audio/chimes.ts": `export const MERGE_CHORD_HZ = [392.0, 587.33, 783.99] as const;\nexport const COMMIT_CHORD_HZ = [523.25, 659.25, 783.99] as const;\n`,
        },
      },
    ],
  },

  snaplytics: {
    descriptor: {
      id: "snaplytics",
      slug: "bakayayeto/Snaplytics",
      name: "Snaplytics",
      description: "Sub-10ms edge telemetry & session replay analytics SDK with ring-buffered beacons",
      language: "TypeScript / Rust",
      remoteUrl: "https://github.com/bakayayeto/Snaplytics.git",
    },
    initialHeadBranch: "main",
    initialUnpushed: 1,
    commits: [
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 210,
        message: "chore: bootstrap Snaplytics telemetry SDK & edge ingest schema",
        tag: "v1.0.0",
        files: {
          "README.md": `# Snaplytics\n\nZero-dependency sub-10ms edge analytics & funnel diagnostics.\n`,
          "src/collector/events.ts": `export interface TelemetryEvent {\n  id: string;\n  name: string;\n  ts: number;\n  latencyMs?: number;\n  tags?: Record<string, string>;\n}\n\nexport function createEvent(name: string, tags?: Record<string, string>): TelemetryEvent {\n  return { id: Math.random().toString(36).slice(2, 10), name, ts: Date.now(), tags };\n}\n`,
          "src/transport/beacon.ts": `export async function sendBatch(endpoint: string, payload: unknown[]): Promise<boolean> {\n  const body = JSON.stringify({ events: payload });\n  if (typeof navigator !== "undefined" && navigator.sendBeacon) {\n    return navigator.sendBeacon(endpoint, body);\n  }\n  return true;\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 185,
        message: "feat(collector): add p95/p99 rolling latency histogram estimator",
        files: {
          "src/collector/histogram.ts": `export class LatencyHistogram {\n  private samples: number[] = [];\n  public record(ms: number) {\n    this.samples.push(ms);\n    if (this.samples.length > 512) this.samples.shift();\n  }\n  public percentile(p: number): number {\n    if (this.samples.length === 0) return 0;\n    const sorted = [...this.samples].sort((a, b) => a - b);\n    const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));\n    return sorted[idx];\n  }\n}\n`,
        },
      },
      {
        branch: "feat/ring-buffer",
        createBranchFrom: "main",
        authorName: "Elena Vance",
        authorEmail: "elena@snaplytics.dev",
        hoursAgo: 155,
        message: "feat(buffer): implement lock-free fixed-capacity ring buffer for bursts",
        files: {
          "src/buffer/ring.ts": `export class RingBuffer<T> {\n  private readonly buf: Array<T | undefined>;\n  private head = 0;\n  private size = 0;\n  constructor(private readonly capacity = 256) {\n    this.buf = new Array(capacity);\n  }\n  public push(item: T) {\n    const idx = (this.head + this.size) % this.capacity;\n    this.buf[idx] = item;\n    if (this.size < this.capacity) {\n      this.size++;\n    } else {\n      this.head = (this.head + 1) % this.capacity;\n    }\n  }\n  public drain(): T[] {\n    const out: T[] = [];\n    for (let i = 0; i < this.size; i++) {\n      const item = this.buf[(this.head + i) % this.capacity];\n      if (item !== undefined) out.push(item);\n    }\n    this.head = 0;\n    this.size = 0;\n    return out;\n  }\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 138,
        message: "feat(edge): add geo-region header tagging for Cloudflare & Vercel Edge",
        files: {
          "src/edge/ingest.ts": `export interface IngestContext {\n  region: string;\n  receivedAt: number;\n  batchSize: number;\n}\n\nexport function tagEdgeBatch(region: string, batchSize: number): IngestContext {\n  return { region: region || "iad1", receivedAt: Date.now(), batchSize };\n}\n`,
        },
      },
      {
        branch: "feat/ring-buffer",
        authorName: "Elena Vance",
        authorEmail: "elena@snaplytics.dev",
        hoursAgo: 120,
        message: "test(buffer): expose utilization ratio & overflow counter metrics",
        files: {
          "src/buffer/ring.ts": `export class RingBuffer<T> {\n  private readonly buf: Array<T | undefined>;\n  private head = 0;\n  private size = 0;\n  public dropped = 0;\n  constructor(private readonly capacity = 256) {\n    this.buf = new Array(capacity);\n  }\n  public get utilization(): number {\n    return Number((this.size / this.capacity).toFixed(3));\n  }\n  public push(item: T) {\n    const idx = (this.head + this.size) % this.capacity;\n    this.buf[idx] = item;\n    if (this.size < this.capacity) {\n      this.size++;\n    } else {\n      this.head = (this.head + 1) % this.capacity;\n      this.dropped++;\n    }\n  }\n  public drain(): T[] {\n    const out: T[] = [];\n    for (let i = 0; i < this.size; i++) {\n      const item = this.buf[(this.head + i) % this.capacity];\n      if (item !== undefined) out.push(item);\n    }\n    this.head = 0;\n    this.size = 0;\n    return out;\n  }\n}\n`,
        },
      },
      {
        branch: "main",
        mergeBranch: "feat/ring-buffer",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 96,
        message: "Merge branch 'feat/ring-buffer' into main",
        tag: "v1.1.0",
        files: {},
      },
      {
        branch: "fix/beacon-retry",
        createBranchFrom: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 64,
        message: "fix(transport): add exponential backoff fallback when sendBeacon returns false",
        files: {
          "src/transport/beacon.ts": `export interface RetryConfig {\n  maxAttempts: number;\n  baseDelayMs: number;\n}\n\nexport async function sendBatch(\n  endpoint: string,\n  payload: unknown[],\n  retry: RetryConfig = { maxAttempts: 3, baseDelayMs: 120 }\n): Promise<boolean> {\n  const body = JSON.stringify({ events: payload, sentAt: Date.now() });\n  if (typeof navigator !== "undefined" && navigator.sendBeacon?.(endpoint, body)) {\n    return true;\n  }\n  for (let attempt = 0; attempt < retry.maxAttempts; attempt++) {\n    try {\n      const res = await fetch(endpoint, { method: "POST", body, keepalive: true });\n      if (res.ok) return true;\n    } catch {\n      await new Promise((r) => setTimeout(r, retry.baseDelayMs * Math.pow(2, attempt)));\n    }\n  }\n  return false;\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "Elena Vance",
        authorEmail: "elena@snaplytics.dev",
        hoursAgo: 40,
        message: "feat(collector): redact PII query params before hashing session keys",
        files: {
          "src/collector/privacy.ts": `const SENSITIVE_KEYS = ["token", "email", "auth", "key", "password"];\n\nexport function scrubUrl(raw: string): string {\n  try {\n    const url = new URL(raw);\n    SENSITIVE_KEYS.forEach((k) => url.searchParams.delete(k));\n    return url.pathname + (url.search ? url.search : "");\n  } catch {\n    return raw;\n  }\n}\n`,
        },
      },
      {
        branch: "main",
        mergeBranch: "fix/beacon-retry",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 18,
        message: "Merge branch 'fix/beacon-retry' into main",
        tag: "v1.2.0",
        files: {},
      },
      {
        branch: "main",
        authorName: "bakayayeto",
        authorEmail: "dev@bakayayeto.io",
        hoursAgo: 5,
        message: "perf(edge): compress telemetry batch envelope headers",
        files: {
          "src/edge/ingest.ts": `export interface IngestContext {\n  region: string;\n  receivedAt: number;\n  batchSize: number;\n  compressed: boolean;\n}\n\nexport function tagEdgeBatch(region: string, batchSize: number): IngestContext {\n  return {\n    region: region || "iad1",\n    receivedAt: Date.now(),\n    batchSize,\n    compressed: batchSize >= 12,\n  };\n}\n`,
        },
      },
    ],
    workingEdits: {
      "src/collector/histogram.ts": `export class LatencyHistogram {\n  private samples: number[] = [];\n  public record(ms: number) {\n    if (!Number.isFinite(ms) || ms < 0) return;\n    this.samples.push(ms);\n    if (this.samples.length > 1024) this.samples.shift();\n  }\n  public mean(): number {\n    if (this.samples.length === 0) return 0;\n    return this.samples.reduce((a, b) => a + b, 0) / this.samples.length;\n  }\n  public percentile(p: number): number {\n    if (this.samples.length === 0) return 0;\n    const sorted = [...this.samples].sort((a, b) => a - b);\n    const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));\n    return sorted[idx];\n  }\n}\n`,
    },
    initialStashes: [
      {
        branch: "main",
        message: "WIP on main: prototype WebWorker batch compressor",
        files: {
          "src/transport/worker.ts": `export function encodeFrames(events: unknown[]): Uint8Array {\n  return new TextEncoder().encode(JSON.stringify(events));\n}\n`,
        },
      },
    ],
    pullTemplates: [
      {
        authorName: "Elena Vance",
        authorEmail: "elena@snaplytics.dev",
        message: "feat(privacy): strip bearer hashes from referrer strings",
        files: {
          "src/collector/privacy.ts": `const SENSITIVE_KEYS = ["token", "email", "auth", "key", "password", "session"];\n\nexport function scrubUrl(raw: string): string {\n  try {\n    const url = new URL(raw);\n    SENSITIVE_KEYS.forEach((k) => url.searchParams.delete(k));\n    url.hash = "";\n    return url.pathname + (url.search ? url.search : "");\n  } catch {\n    return raw;\n  }\n}\n`,
        },
      },
    ],
  },

  "oxide-cc": {
    descriptor: {
      id: "oxide-cc",
      slug: "chronogit/oxide-cc",
      name: "oxide-cc",
      description: "Systems SSA optimizing compiler & linear-scan register allocator written in Rust",
      language: "Rust",
      remoteUrl: "https://github.com/chronogit/oxide-cc.git",
    },
    initialHeadBranch: "main",
    initialUnpushed: 3,
    commits: [
      {
        branch: "main",
        authorName: "Kenji Sato",
        authorEmail: "kenji@oxide-cc.rs",
        hoursAgo: 240,
        message: "chore: initialize oxide-cc lexer & token stream crate",
        tag: "v0.1.0",
        files: {
          "Cargo.toml": `[package]\nname = "oxide-cc"\nversion = "0.1.0"\nedition = "2021"\n`,
          "src/lexer.rs": `#[derive(Debug, Clone, PartialEq)]\npub enum Token {\n    Ident(String),\n    Int(i64),\n    Plus,\n    Minus,\n    Assign,\n    Eof,\n}\n\npub fn tokenize(src: &str) -> Vec<Token> {\n    let mut out = Vec::new();\n    for part in src.split_whitespace() {\n        match part {\n            "+" => out.push(Token::Plus),\n            "-" => out.push(Token::Minus),\n            "=" => out.push(Token::Assign),\n            other => out.push(Token::Ident(other.to_string())),\n        }\n    }\n    out.push(Token::Eof);\n    out\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "Kenji Sato",
        authorEmail: "kenji@oxide-cc.rs",
        hoursAgo: 210,
        message: "feat(ir): define basic-block SSA instruction arena",
        files: {
          "src/ir.rs": `#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]\npub struct ValueId(pub u32);\n\n#[derive(Debug, Clone)]\npub enum Op {\n    Const(i64),\n    Add(ValueId, ValueId),\n    Sub(ValueId, ValueId),\n    Phi(Vec<ValueId>),\n    Ret(ValueId),\n}\n\npub struct BasicBlock {\n    pub id: u32,\n    pub ops: Vec<(ValueId, Op)>,\n}\n`,
        },
      },
      {
        branch: "feat/ssa-domtree",
        createBranchFrom: "main",
        authorName: "Nadia Okafor",
        authorEmail: "nadia@oxide-cc.rs",
        hoursAgo: 175,
        message: "feat(ssa): implement Cooper-Harvey-Kennedy dominator tree solver",
        files: {
          "src/domtree.rs": `pub struct DomTree {\n    pub idom: Vec<Option<usize>>,\n}\n\nimpl DomTree {\n    pub fn compute(num_blocks: usize, preds: &[Vec<usize>]) -> Self {\n        let mut idom = vec![None; num_blocks];\n        if num_blocks > 0 {\n            idom[0] = Some(0);\n        }\n        for b in 1..num_blocks {\n            if let Some(&first_pred) = preds.get(b).and_then(|p| p.first()) {\n                idom[b] = Some(first_pred);\n            }\n        }\n        Self { idom }\n    }\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "Kenji Sato",
        authorEmail: "kenji@oxide-cc.rs",
        hoursAgo: 150,
        message: "feat(opt): add constant folding pass over SSA value graph",
        files: {
          "src/passes/const_fold.rs": `use crate::ir::{Op, ValueId};\nuse std::collections::HashMap;\n\npub fn fold_constants(ops: &mut [(ValueId, Op)]) -> usize {\n    let mut known: HashMap<ValueId, i64> = HashMap::new();\n    let mut folded = 0;\n    for (id, op) in ops.iter_mut() {\n        match *op {\n            Op::Const(v) => { known.insert(*id, v); }\n            Op::Add(a, b) => if let (Some(&x), Some(&y)) = (known.get(&a), known.get(&b)) {\n                *op = Op::Const(x.wrapping_add(y));\n                known.insert(*id, x.wrapping_add(y));\n                folded += 1;\n            }\n            _ => {}\n        }\n    }\n    folded\n}\n`,
        },
      },
      {
        branch: "feat/ssa-domtree",
        authorName: "Nadia Okafor",
        authorEmail: "nadia@oxide-cc.rs",
        hoursAgo: 128,
        message: "feat(ssa): compute dominance frontiers for minimal phi placement",
        files: {
          "src/domtree.rs": `pub struct DomTree {\n    pub idom: Vec<Option<usize>>,\n}\n\nimpl DomTree {\n    pub fn compute(num_blocks: usize, preds: &[Vec<usize>]) -> Self {\n        let mut idom = vec![None; num_blocks];\n        if num_blocks > 0 {\n            idom[0] = Some(0);\n        }\n        for b in 1..num_blocks {\n            if let Some(&first_pred) = preds.get(b).and_then(|p| p.first()) {\n                idom[b] = Some(first_pred);\n            }\n        }\n        Self { idom }\n    }\n\n    pub fn frontier(&self, block: usize, preds: &[Vec<usize>]) -> Vec<usize> {\n        let mut out = Vec::new();\n        if let Some(ps) = preds.get(block) {\n            if ps.len() >= 2 {\n                for &p in ps {\n                    if Some(p) != self.idom[block] {\n                        out.push(p);\n                    }\n                }\n            }\n        }\n        out\n    }\n}\n`,
        },
      },
      {
        branch: "main",
        mergeBranch: "feat/ssa-domtree",
        authorName: "Kenji Sato",
        authorEmail: "kenji@oxide-cc.rs",
        hoursAgo: 96,
        message: "Merge branch 'feat/ssa-domtree' into main",
        tag: "v0.2.0",
        files: {},
      },
      {
        branch: "feat/linear-scan",
        createBranchFrom: "main",
        authorName: "Kenji Sato",
        authorEmail: "kenji@oxide-cc.rs",
        hoursAgo: 62,
        message: "feat(regalloc): prototype linear-scan live interval allocator for x86_64",
        files: {
          "src/regalloc.rs": `#[derive(Debug, Clone)]\npub struct LiveInterval {\n    pub vreg: u32,\n    pub start: u32,\n    pub end: u32,\n    pub phys_reg: Option<u8>,\n}\n\npub fn allocate_linear(intervals: &mut [LiveInterval], num_regs: u8) -> usize {\n    intervals.sort_by_key(|i| i.start);\n    let mut spills = 0usize;\n    let mut active: Vec<(u32, u8)> = Vec::new();\n    for iv in intervals.iter_mut() {\n        active.retain(|&(end, _)| end > iv.start);\n        let used: Vec<u8> = active.iter().map(|&(_, r)| r).collect();\n        if let Some(free) = (0..num_regs).find(|r| !used.contains(r)) {\n            iv.phys_reg = Some(free);\n            active.push((iv.end, free));\n        } else {\n            spills += 1;\n        }\n    }\n    spills\n}\n`,
        },
      },
      {
        branch: "main",
        authorName: "Nadia Okafor",
        authorEmail: "nadia@oxide-cc.rs",
        hoursAgo: 38,
        message: "perf(lexer): parse signed 64-bit integer literals without heap allocation",
        files: {
          "src/lexer.rs": `#[derive(Debug, Clone, PartialEq)]\npub enum Token {\n    Ident(String),\n    Int(i64),\n    Plus,\n    Minus,\n    Assign,\n    Eof,\n}\n\npub fn tokenize(src: &str) -> Vec<Token> {\n    let mut out = Vec::with_capacity(src.len() / 3);\n    for part in src.split_whitespace() {\n        if let Ok(num) = part.parse::<i64>() {\n            out.push(Token::Int(num));\n            continue;\n        }\n        match part {\n            "+" => out.push(Token::Plus),\n            "-" => out.push(Token::Minus),\n            "=" => out.push(Token::Assign),\n            other => out.push(Token::Ident(other.to_string())),\n        }\n    }\n    out.push(Token::Eof);\n    out\n}\n`,
        },
      },
      {
        branch: "main",
        mergeBranch: "feat/linear-scan",
        authorName: "Kenji Sato",
        authorEmail: "kenji@oxide-cc.rs",
        hoursAgo: 14,
        message: "Merge branch 'feat/linear-scan' into main",
        tag: "v0.5.0",
        files: {},
      },
      {
        branch: "main",
        authorName: "Kenji Sato",
        authorEmail: "kenji@oxide-cc.rs",
        hoursAgo: 4,
        message: "chore: bump oxide-cc version to 0.5.0",
        files: {
          "Cargo.toml": `[package]\nname = "oxide-cc"\nversion = "0.5.0"\nedition = "2021"\n\n[profile.release]\nlto = "thin"\n`,
        },
      },
    ],
    workingEdits: {
      "src/passes/const_fold.rs": `use crate::ir::{Op, ValueId};\nuse std::collections::HashMap;\n\npub fn fold_constants(ops: &mut [(ValueId, Op)]) -> usize {\n    let mut known: HashMap<ValueId, i64> = HashMap::new();\n    let mut folded = 0;\n    for (id, op) in ops.iter_mut() {\n        match *op {\n            Op::Const(v) => { known.insert(*id, v); }\n            Op::Add(a, b) => if let (Some(&x), Some(&y)) = (known.get(&a), known.get(&b)) {\n                let res = x.wrapping_add(y);\n                *op = Op::Const(res);\n                known.insert(*id, res);\n                folded += 1;\n            }\n            Op::Sub(a, b) => if let (Some(&x), Some(&y)) = (known.get(&a), known.get(&b)) {\n                let res = x.wrapping_sub(y);\n                *op = Op::Const(res);\n                known.insert(*id, res);\n                folded += 1;\n            }\n            _ => {}\n        }\n    }\n    folded\n}\n`,
    },
    initialStashes: [],
    pullTemplates: [
      {
        authorName: "Nadia Okafor",
        authorEmail: "nadia@oxide-cc.rs",
        message: "perf(regalloc): sort active set by earliest end point for O(1) expire",
        files: {
          "src/regalloc.rs": `#[derive(Debug, Clone)]\npub struct LiveInterval {\n    pub vreg: u32,\n    pub start: u32,\n    pub end: u32,\n    pub phys_reg: Option<u8>,\n}\n\npub fn allocate_linear(intervals: &mut [LiveInterval], num_regs: u8) -> usize {\n    intervals.sort_by_key(|i| (i.start, i.end));\n    let mut spills = 0usize;\n    let mut active: Vec<(u32, u8)> = Vec::new();\n    for iv in intervals.iter_mut() {\n        active.retain(|&(end, _)| end > iv.start);\n        let used: Vec<u8> = active.iter().map(|&(_, r)| r).collect();\n        if let Some(free) = (0..num_regs).find(|r| !used.contains(r)) {\n            iv.phys_reg = Some(free);\n            active.push((iv.end, free));\n            active.sort_by_key(|&(end, _)| end);\n        } else {\n            spills += 1;\n        }\n    }\n    spills\n}\n`,
        },
      },
    ],
  },
};

export const DEMO_REPO_LIST: DemoRepoDescriptor[] = Object.values(DEMO_REPO_BLUEPRINTS).map(
  (b) => b.descriptor
);
