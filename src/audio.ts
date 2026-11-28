// Звук — окремий тонкий шар поверх рушія. Усе синтезовано Web Audio: жодних аудіофайлів.
// Гул ламп денного світла + кроки по плитці + скрип дверей + дзвінок ліфта.

export class SoundFX {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private stepTimer = 0;
  private stepLeft = false;
  enabled = true;

  /** AudioContext можна створити лише після жесту користувача (клік/клавіша). */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? 0.6 : 0;
      this.master.connect(ctx.destination);
      const len = ctx.sampleRate * 0.5;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startHum();
    } catch { this.ctx = null; }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.6 : 0, this.ctx.currentTime, 0.05);
  }

  private startHum(): void {
    const ctx = this.ctx!, out = this.master!;
    // 100 Гц (подвоєна частота мережі 50 Гц) + гармоніка — так дзижчить старий дросель.
    const g = ctx.createGain(); g.gain.value = 0.025;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 420;
    for (const [f, type] of [[100, "sawtooth"], [200, "sine"]] as const) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(lp); o.start();
    }
    // Повільне «пульсування» гучності.
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.3;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.008;
    lfo.connect(lfoGain).connect(g.gain); lfo.start();
    lp.connect(g).connect(out);
  }

  private burst(freq: number, q: number, dur: number, vol: number, sweepTo?: number): void {
    if (!this.ctx || !this.noiseBuf || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.setValueAtTime(freq, t); bp.Q.value = q;
    if (sweepTo) bp.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.3, dur + 0.05);
  }

  private tone(freq: number, dur: number, vol: number, delay = 0): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!); o.start(t); o.stop(t + dur + 0.05);
  }

  /** Викликаємо щокадру: крок звучить через рівні проміжки пройденої відстані, а не кадрів. */
  footsteps(moved: number): void {
    if (moved <= 0) { this.stepTimer = Math.min(this.stepTimer, 0.35); return; }
    this.stepTimer += moved;
    if (this.stepTimer >= 0.7) {
      this.stepTimer = 0;
      this.stepLeft = !this.stepLeft;
      this.burst(this.stepLeft ? 900 : 1100, 1.2, 0.09, 0.35);
    }
  }

  door(): void { this.burst(500, 6, 0.6, 0.25, 220); }
  key(): void { this.tone(880, 0.15, 0.2); this.tone(1320, 0.3, 0.18, 0.09); }
  denied(): void { this.tone(160, 0.25, 0.2); }
  elevator(): void { this.tone(660, 0.6, 0.25); this.tone(520, 0.9, 0.2, 0.35); }
}
