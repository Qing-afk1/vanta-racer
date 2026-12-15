/* ============================================================
 * 夜行手令 · 轻量合成音效
 * 不加载任何音频文件；全部由 Web Audio 在首次用户点击后合成。
 * ============================================================ */

const NOTE = {
  G4: 392.0, A4: 440.0, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, B5: 987.77, D6: 1174.66, E6: 1318.51
};

export class NightAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.52;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; this.master = null; return; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (this.enabled) this.unlock();
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.enabled ? 0.52 : 0, now, 0.025);
    }
  }

  _tone(freq, duration, options = {}) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const at = ctx.currentTime + (options.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), at);
    if (options.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.to), at + duration);
    const volume = Math.max(0.0001, options.gain == null ? 0.09 : options.gain);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.025, duration * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain); gain.connect(this.master);
    osc.start(at); osc.stop(at + duration + 0.03);
  }

  ui() {
    this._tone(NOTE.E5, 0.09, { type: 'sine', gain: 0.035 });
  }

  arm() {
    this._tone(NOTE.D5, 0.24, { type: 'sine', gain: 0.05, delay: 0.01 });
    this._tone(NOTE.A5, 0.3, { type: 'sine', gain: 0.04, delay: 0.12 });
  }

  start() {
    this._tone(220, 0.52, { type: 'triangle', gain: 0.075, to: 660, delay: 0.02 });
    this._tone(NOTE.D5, 0.46, { type: 'sine', gain: 0.055, delay: 0.24 });
    this._tone(NOTE.A5, 0.62, { type: 'sine', gain: 0.052, delay: 0.33 });
    this._tone(NOTE.D6, 0.74, { type: 'sine', gain: 0.035, delay: 0.42 });
  }

  success(gesture, combo) {
    const base = gesture === 'fist' ? NOTE.G4 : (gesture === 'victory' ? NOTE.C5 : NOTE.D5);
    const lift = combo >= 6 ? 1.5 : 1;
    this._tone(base * lift, 0.34, { type: 'triangle', gain: 0.105 });
    this._tone(base * lift * 1.5, 0.38, { type: 'sine', gain: 0.065, delay: 0.028 });
    this._tone(base * lift * 2, 0.54, { type: 'sine', gain: 0.052, delay: 0.075 });
    if (combo >= 3) this._tone(base * lift * 2.5, 0.62, { type: 'sine', gain: 0.03, delay: 0.14 });
    if (combo >= 6) this._tone(base * lift * 3, 0.68, { type: 'sine', gain: 0.026, delay: 0.2 });
  }

  fail() {
    this._tone(186, 0.31, { type: 'sawtooth', gain: 0.076, to: 78 });
    this._tone(122, 0.35, { type: 'triangle', gain: 0.055, to: 61, delay: 0.035 });
  }

  pause() {
    this._tone(NOTE.A4, 0.16, { type: 'sine', gain: 0.04, to: NOTE.G4 });
  }

  resume() {
    this._tone(NOTE.G4, 0.18, { type: 'sine', gain: 0.04, to: NOTE.D5 });
  }

  finish(success) {
    if (success) {
      const seq = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C5 * 2, NOTE.E5 * 2];
      seq.forEach((f, i) => this._tone(f, 0.72, { type: i % 2 ? 'sine' : 'triangle', gain: 0.075 - i * 0.007, delay: 0.04 + i * 0.115 }));
      this._tone(NOTE.G4 / 2, 1.3, { type: 'sine', gain: 0.055, delay: 0.02 });
    } else {
      const seq = [NOTE.A4, NOTE.G4, NOTE.E5 / 2, NOTE.D5 / 2];
      seq.forEach((f, i) => this._tone(f, 0.7, { type: 'sine', gain: 0.05, delay: 0.04 + i * 0.13, to: f * 0.94 }));
      this._tone(110, 1.15, { type: 'triangle', gain: 0.05, delay: 0.02 });
    }
  }
}
