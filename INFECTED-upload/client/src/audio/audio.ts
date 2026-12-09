// Procedural horror audio — everything is synthesized with WebAudio, so no audio files are needed.
// Positional sounds use PannerNodes; the listener follows the camera.

type V3 = { x: number; y: number; z: number };

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  ambience: GainNode | null = null;
  tension: GainNode | null = null;
  heartbeatTimer = 0;
  heartRate = 0; // beats/sec, 0 = off
  private noiseBuf: AudioBuffer | null = null;

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  }
  setVolume(v: number) { if (this.ctx) this.master.gain.value = v; }

  setListener(pos: V3, fwd: V3) {
    const c = this.ctx; if (!c) return;
    const l = c.listener;
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  }

  private out(pos?: V3, refDist = 3): AudioNode {
    const c = this.ctx!;
    if (!pos) return this.master;
    const p = c.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = refDist; p.maxDistance = 60; p.rolloffFactor = 1.4;
    p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    p.connect(this.master);
    return p;
  }
  private noise(dest: AudioNode, t: number, dur: number, gain: number, filter: BiquadFilterType, freq: number, q = 1) {
    const c = this.ctx!;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = filter; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    return { f, g };
  }
  private tone(dest: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, gain: number) {
    const c = this.ctx!;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  play(name: 'footstep' | 'run' | 'growl' | 'breath' | 'infect' | 'transform' | 'objective' | 'complete' | 'alarm' | 'gate' | 'stun' | 'pickup' | 'howl' | 'click' | 'escape' | 'whoosh', pos?: V3, vol = 1) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const t = c.currentTime, o = this.out(pos);
    switch (name) {
      case 'footstep': this.noise(o, t, 0.09, 0.25 * vol, 'lowpass', 500); break;
      case 'run': this.noise(o, t, 0.07, 0.4 * vol, 'lowpass', 750); break;
      case 'growl': {
        const og = c.createOscillator(); og.type = 'sawtooth'; og.frequency.setValueAtTime(85, t); og.frequency.linearRampToValueAtTime(60, t + 0.9);
        const lfo = c.createOscillator(); lfo.frequency.value = 18; const lg = c.createGain(); lg.gain.value = 25; lfo.connect(lg).connect(og.frequency);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
        const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35 * vol, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1);
        og.connect(f).connect(g).connect(o); og.start(t); lfo.start(t); og.stop(t + 1.05); lfo.stop(t + 1.05);
        this.noise(o, t, 0.8, 0.12 * vol, 'bandpass', 400, 2);
        break;
      }
      case 'breath': { const n = this.noise(o, t, 1.2, 0.0001, 'bandpass', 700, 1.5); n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(0, t); n.g.gain.linearRampToValueAtTime(0.12 * vol, t + 0.5); n.g.gain.linearRampToValueAtTime(0, t + 1.2); break; }
      case 'infect': this.noise(o, t, 0.4, 0.6, 'bandpass', 900, 0.8); this.tone(o, t, 'sawtooth', 300, 40, 0.8, 0.3); break;
      case 'transform': this.tone(o, t, 'sawtooth', 50, 220, 1.4, 0.25); this.tone(o, t + 0.1, 'square', 70, 30, 1.3, 0.15); this.noise(o, t, 1.4, 0.2, 'lowpass', 1200); break;
      case 'objective': [523, 659, 784].forEach((f, i) => this.tone(o, t + i * 0.09, 'sine', f, f, 0.35, 0.18)); break;
      case 'complete': [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(o, t + i * 0.1, 'triangle', f, f, 0.5, 0.2)); break;
      case 'alarm': for (let i = 0; i < 6; i++) this.tone(o, t + i * 0.45, 'square', i % 2 ? 620 : 820, i % 2 ? 620 : 820, 0.42, 0.08); break;
      case 'gate': this.tone(o, t, 'square', 90, 60, 0.6, 0.2); this.noise(o, t, 0.5, 0.3, 'bandpass', 2500, 4); break;
      case 'stun': this.tone(o, t, 'square', 1800, 200, 0.4, 0.15); this.noise(o, t, 0.3, 0.3, 'highpass', 3000); break;
      case 'pickup': this.tone(o, t, 'sine', 880, 1320, 0.15, 0.15); break;
      case 'howl': this.tone(o, t, 'sawtooth', 220, 440, 0.8, 0.12 * vol); this.tone(o, t + 0.7, 'sawtooth', 440, 180, 1.2, 0.12 * vol); break;
      case 'click': this.tone(o, t, 'sine', 600, 600, 0.05, 0.08); break;
      case 'escape': [523, 784, 1047].forEach((f, i) => this.tone(o, t + i * 0.15, 'sine', f, f * 1.01, 0.6, 0.2)); break;
      case 'whoosh': this.noise(o, t, 0.35, 0.25, 'bandpass', 1200, 0.7); break;
    }
  }

  startAmbience() {
    const c = this.ctx; if (!c || this.ambience) return;
    const g = c.createGain(); g.gain.value = 0; g.connect(this.master); this.ambience = g;
    for (const f of [43, 45.5, 65]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const og = c.createGain(); og.gain.value = 0.05; o.connect(og).connect(g); o.start(); }
    // wind
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 400; bf.Q.value = 0.6;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 250; lfo.connect(lg).connect(bf.frequency); lfo.start();
    const wg = c.createGain(); wg.gain.value = 0.05; s.connect(bf).connect(wg).connect(g); s.start();
    // tension layer (final survivors)
    const tg = c.createGain(); tg.gain.value = 0; tg.connect(this.master); this.tension = tg;
    const to = c.createOscillator(); to.type = 'sawtooth'; to.frequency.value = 55;
    const tf = c.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 300;
    const tl = c.createOscillator(); tl.frequency.value = 2; const tlg = c.createGain(); tlg.gain.value = 0.5; tl.connect(tlg).connect(tg.gain); tl.start();
    to.connect(tf).connect(tg); to.start();
    g.gain.linearRampToValueAtTime(1, c.currentTime + 3);
  }
  stopAmbience() { if (this.ambience && this.ctx) { this.ambience.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 1); const a = this.ambience; const tg = this.tension; setTimeout(() => { a.disconnect(); tg?.disconnect(); }, 1200); this.ambience = null; this.tension = null; } }
  setTension(on: boolean) { if (this.tension && this.ctx) this.tension.gain.setTargetAtTime(on ? 0.06 : 0, this.ctx.currentTime, 0.8); }

  /** Called every frame. distance = nearest visible zombie (Infinity = none). */
  updateHeartbeat(dt: number, distance: number) {
    if (!this.ctx) return;
    this.heartRate = distance < 18 ? 1 + (18 - distance) / 9 : 0;
    if (!this.heartRate) return;
    this.heartbeatTimer -= dt;
    if (this.heartbeatTimer <= 0) {
      this.heartbeatTimer = 1 / this.heartRate;
      const t = this.ctx.currentTime, v = Math.min(0.6, 0.2 + (18 - distance) / 30);
      this.tone(this.master, t, 'sine', 60, 40, 0.15, v); this.tone(this.master, t + 0.18, 'sine', 55, 38, 0.15, v * 0.7);
    }
  }
}

export const audio = new AudioEngine();
