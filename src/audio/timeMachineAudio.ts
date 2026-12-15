/**
 * Procedural Web Audio synthesizer for ChronoGit.
 * Generates 12ms crisp mechanical scrub ticks (matching rolling odometer physics)
 * and subtle harmonic chimes for Commit, Push, Pull, and Merge events.
 */
class TimeMachineAudio {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private lastTickAt: number = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) {
      this.playTick(1.15);
    }
    return this.muted;
  }

  /**
   * 12ms crisp mechanical detent click for scrubber & odometer steps.
   */
  public playTick(pitchFactor = 1.0): void {
    const nowMs = performance.now();
    if (nowMs - this.lastTickAt < 24) return;
    this.lastTickAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.012; // 12ms mechanical tick

    // Short triangle pulse + highpass click transient
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(1450 * pitchFactor, now);
    osc.frequency.exponentialRampToValueAtTime(340 * pitchFactor, now + duration);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(2200 * pitchFactor, now);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.004);
  }

  /**
   * Subtle ascending dual-sine chime when a commit lands on the DAG.
   */
  public playCommit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playChord(ctx, [523.25, 659.25, 783.99], 0.055, 0.24, 0.042);
  }

  /**
   * Warm harmonic triad for Push / remote sync.
   */
  public playPush(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playChord(ctx, [440, 554.37, 659.25, 880], 0.045, 0.34, 0.048);
  }

  /**
   * Soft downward-then-upward shimmer for Pull / Fetch.
   */
  public playPull(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playChord(ctx, [587.33, 493.88, 659.25], 0.045, 0.26, 0.045);
  }

  /**
   * Resonant fifth shimmer when scrubbing past a Merge commit.
   */
  public playMerge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playChord(ctx, [392.0, 587.33, 783.99], 0.038, 0.28, 0.03);
  }

  /**
   * Soft muted thud for Discard / Revert actions.
   */
  public playDiscard(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  private playChord(
    ctx: AudioContext,
    freqs: number[],
    peakGain: number,
    decaySec: number,
    staggerSec: number
  ): void {
    const start = ctx.currentTime;
    freqs.forEach((freq, i) => {
      const t = start + i * staggerSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peakGain, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + decaySec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + decaySec + 0.02);
    });
  }
}

export const timeMachineAudio = new TimeMachineAudio();
