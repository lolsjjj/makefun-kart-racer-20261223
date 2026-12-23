// audio.js — all sound is synthesized with WebAudio: engine hum that tracks
// speed, drift squeal, boost whoosh, item chimes, spin whistle, countdown
// beeps and a little four-bar synthwave loop for menus and races. No files,
// no network; starts on the first user gesture as browsers require.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.bar = 0;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch set per frame.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  engine(speedRatio, drifting, boosting) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 55 + speedRatio * 165 + (boosting ? 40 : 0);
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(base * 1.5 + 3, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1600, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.045 + speedRatio * 0.05, t, 0.09);
    if (drifting && Math.random() < 0.3) this.tone(880 + Math.random() * 300, 0.05, 'sine', 0.015);
  }

  engineOff() {
    if (this.ctx) this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur, vol = 0.1, filterFreq = 1200, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t);
  }

  countdown(final) { this.tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.1); }
  pickup() { this.tone(660, 0.09, 'sine', 0.1); this.tone(990, 0.12, 'sine', 0.1, null, 0.07); }
  boost() { this.noise(0.45, 0.12, 900); this.tone(220, 0.4, 'sawtooth', 0.05, 660); }
  driftTier(tier) { this.tone([0, 740, 990, 1320][tier] ?? 740, 0.1, 'triangle', 0.08); }
  spin() { this.tone(900, 0.7, 'sine', 0.1, 180); }
  shieldPop() { this.noise(0.2, 0.12, 2400); this.tone(1200, 0.15, 'sine', 0.08, 500); }
  bump() { this.noise(0.12, 0.1, 400); }
  lap() { this.tone(784, 0.12, 'triangle', 0.1); this.tone(1046, 0.2, 'triangle', 0.1, null, 0.1); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.32, 'triangle', 0.12, null, i * 0.14));
  }
  click() { this.tone(700, 0.05, 'triangle', 0.06); }

  // Four-bar loop: bass pulse + sparse lead, scheduled a bar at a time.
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const bassLine = [110, 110, 130.8, 98];
    const leadLine = [440, 523, 659, 587, 523, 440, 392, 440];
    const playBar = () => {
      if (!this.ctx) return;
      const bar = this.bar % 4;
      for (let beat = 0; beat < 4; beat++) {
        this.tone(bassLine[bar], 0.22, 'triangle', 0.07, null, beat * 0.42);
        this.noise(0.04, 0.02, 6000, beat * 0.42 + 0.21);
      }
      this.tone(leadLine[(this.bar * 2) % 8], 0.3, 'sine', 0.045, null, 0.1);
      this.tone(leadLine[(this.bar * 2 + 1) % 8], 0.3, 'sine', 0.04, null, 0.95);
      this.bar += 1;
    };
    playBar();
    this.musicTimer = setInterval(playBar, 1680);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
