/**
 * Procedural WebAudio synthesizer for subtle synthwave room ambience & arcade UI SFX.
 * Zero external audio assets; lazily unlocks on first user interaction.
 */
export class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private arpTimer: number | null = null;
  private stepIndex = 0;

  private muted = false;
  private ambiencePaused = false;
  private unlocked = false;

  // Classic retro minor-9th synthwave progression (Hz)
  private readonly chords: readonly (readonly number[])[] = [
    [110.0, 130.81, 164.81, 220.0], // Am
    [87.31, 130.81, 174.61, 220.0], // F
    [130.81, 164.81, 196.0, 261.63], // C
    [98.0, 146.83, 196.0, 246.94], // G
  ];

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;

      const ctx = new AudioCtor();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;
      master.connect(ctx.destination);
      this.masterGain = master;

      const ambience = ctx.createGain();
      ambience.gain.value = this.ambiencePaused ? 0 : 0.24;
      ambience.connect(master);
      this.ambienceGain = ambience;

      const sfx = ctx.createGain();
      sfx.gain.value = 0.65;
      sfx.connect(master);
      this.sfxGain = sfx;

      // Subtle lowpass-filtered warm synth pad drone
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 460;
      padFilter.Q.value = 2.2;
      padFilter.connect(ambience);

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 110;
      const gA = ctx.createGain();
      gA.gain.value = 0.085;
      oscA.connect(gA);
      gA.connect(padFilter);
      oscA.start();

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 164.81;
      const gB = ctx.createGain();
      gB.gain.value = 0.095;
      oscB.connect(gB);
      gB.connect(padFilter);
      oscB.start();

      this.padOscA = oscA;
      this.padOscB = oscB;

      this.unlocked = true;
      this.syncAmbienceScheduler();
    } catch {
      // Gracefully operate silently when WebAudio is blocked or unsupported.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.04);
    }
    this.syncAmbienceScheduler();
  }

  setRoomAmbiencePaused(paused: boolean): void {
    this.ambiencePaused = paused;
    if (this.ctx && this.ambienceGain) {
      const now = this.ctx.currentTime;
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.setTargetAtTime(paused ? 0 : 0.24, now, 0.05);
    }
    this.syncAmbienceScheduler();
  }

  private syncAmbienceScheduler(): void {
    const shouldRun = this.unlocked && !this.muted && !this.ambiencePaused;
    if (shouldRun && this.arpTimer === null) {
      this.arpTimer = window.setInterval(() => this.playArpStep(), 310);
    } else if (!shouldRun && this.arpTimer !== null) {
      window.clearInterval(this.arpTimer);
      this.arpTimer = null;
    }
  }

  private playArpStep(): void {
    if (!this.ctx || !this.ambienceGain || this.muted || this.ambiencePaused) return;
    if (this.ctx.state !== 'running') return;

    const chordIndex = Math.floor(this.stepIndex / 8) % this.chords.length;
    const chord = this.chords[chordIndex]!;
    const note = chord[this.stepIndex % chord.length]!;
    const now = this.ctx.currentTime;

    if (this.stepIndex % 8 === 0 && this.padOscA && this.padOscB) {
      this.padOscA.frequency.setTargetAtTime(chord[0]!, now, 0.12);
      this.padOscB.frequency.setTargetAtTime(chord[2]!, now, 0.12);
    }

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = note * (this.stepIndex % 2 === 0 ? 2 : 1);

    filter.type = 'lowpass';
    filter.frequency.value = 900;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.065, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.ambienceGain);
    osc.start(now);
    osc.stop(now + 0.27);

    this.stepIndex++;
  }

  playHoverTick(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.04);
    env.gain.setValueAtTime(0.055, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playApproachChime(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs = [440, 554.37, 659.25];
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const env = this.ctx!.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.045;
      osc.frequency.value = f;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(0.08, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      osc.connect(env);
      env.connect(this.sfxGain!);
      osc.start(t0);
      osc.stop(t0 + 0.18);
    });
  }

  /**
   * Classic metallic arcade coin-insert clink (B5 -> E6) + subtle CRT power-on sweep.
   */
  playCoinInsert(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Two-tone coin ping
    const ping = (freq: number, delay: number, dur: number, peak: number) => {
      const osc = this.ctx!.createOscillator();
      const env = this.ctx!.createGain();
      osc.type = 'square';
      const t0 = now + delay;
      osc.frequency.setValueAtTime(freq, t0);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(env);
      env.connect(this.sfxGain!);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    };

    ping(987.77, 0, 0.14, 0.11); // B5
    ping(1318.51, 0.095, 0.32, 0.13); // E6

    // Warm CRT degauss rise
    const sweep = this.ctx.createOscillator();
    const sEnv = this.ctx.createGain();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(140, now + 0.05);
    sweep.frequency.exponentialRampToValueAtTime(520, now + 0.45);
    sEnv.gain.setValueAtTime(0.0001, now + 0.05);
    sEnv.gain.exponentialRampToValueAtTime(0.06, now + 0.2);
    sEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    sweep.connect(sEnv);
    sEnv.connect(this.sfxGain);
    sweep.start(now + 0.05);
    sweep.stop(now + 0.55);
  }

  playZoomOut(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.26);
    env.gain.setValueAtTime(0.09, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  dispose(): void {
    if (this.arpTimer !== null) {
      window.clearInterval(this.arpTimer);
      this.arpTimer = null;
    }
    try {
      this.padOscA?.stop();
      this.padOscB?.stop();
      if (this.ctx) {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // ignore cleanup errors
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
