// Procedural audio — ทุกเสียงสังเคราะห์สดด้วย Web Audio API
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
  }

  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new AC();
    this.started = true;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    // reverb (house room tone)
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.8, 2.6);
    this.reverbIn = ctx.createGain(); this.reverbIn.gain.value = 0.6;
    this.reverbIn.connect(this.reverb).connect(this.master);

    // house sounds (positional) are heard through the CCTV microphones: band-limited + slight grit
    this.sfx = ctx.createGain(); this.sfx.gain.value = 1;
    this.micHP = ctx.createBiquadFilter(); this.micHP.type = 'highpass'; this.micHP.frequency.value = 20;
    this.micLP = ctx.createBiquadFilter(); this.micLP.type = 'lowpass'; this.micLP.frequency.value = 18000;
    this.sfx.connect(this.micHP).connect(this.micLP).connect(this.master);
    this.micLP.connect(this.reverbIn);
    // sounds in the player's own room bypass the mics
    this.direct = ctx.createGain(); this.direct.gain.value = 1; this.direct.connect(this.master); this.direct.connect(this.reverbIn);
    this.amb = ctx.createGain(); this.amb.gain.value = 1; this.amb.connect(this.master);

    this.white = this.noiseBuffer('white', 3);
    this.brown = this.noiseBuffer('brown', 4);

    this.startAmbience();
    this.startHeart();
    this.officeHum();
  }

  get t() { return this.ctx.currentTime; }

  impulse(dur, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  noiseBuffer(type, dur) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  }

  noise(type = 'white', loop = true) {
    const s = this.ctx.createBufferSource();
    s.buffer = type === 'brown' ? this.brown : this.white;
    s.loop = loop;
    s.loopStart = 0; s.playbackRate.value = 0.9 + Math.random() * 0.2;
    return s;
  }

  // 3D positional node
  panner(x, y, z, ref = 1.2, roll = 1.3) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
    p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 60;
    this.setPos(p, x, y, z);
    p.connect(this.sfx);
    return p;
  }
  setPos(p, x, y, z) {
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
    else p.setPosition(x, y, z);
  }
  // output for a one-shot: 3D if pos given, else straight to sfx
  out(pos, ref, roll) {
    if (pos) {
      const p = this.panner(pos.x, pos.y, pos.z, ref, roll);
      setTimeout(() => p.disconnect(), 8000);
      return p;
    }
    return this.direct;
  }

  setMic(cctv) {
    if (!this.started) return;
    const t = this.t;
    this.micHP.frequency.setTargetAtTime(cctv ? 220 : 20, t, 0.05);
    this.micLP.frequency.setTargetAtTime(cctv ? 5200 : 18000, t, 0.05);
    this.sfx.gain.setTargetAtTime(cctv ? 1.25 : 0.35, t, 0.1);   // from the office the house is muffled & distant
    this.hum && this.hum.set(cctv);
    this.rainMode(cctv);
  }

  camSwitch() {
    const ctx = this.ctx, t = this.t;
    const n = this.noise('white', false); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    n.connect(bp).connect(g).connect(this.direct); n.start(t); n.stop(t + 0.25);
    this.click(0.18);
  }

  // office room tone: desk fan + CRT whine (CRT louder while the monitor is up)
  officeHum() {
    const ctx = this.ctx;
    const fan = this.noise('brown'); const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 600;
    const fg = ctx.createGain(); fg.gain.value = 0.05;
    const am = ctx.createOscillator(); am.frequency.value = 9; const amg = ctx.createGain(); amg.gain.value = 0.015; am.connect(amg).connect(fg.gain); am.start();
    fan.connect(fl).connect(fg).connect(this.master); fan.start();
    const crt = ctx.createOscillator(); crt.type = 'sine'; crt.frequency.value = 7800;
    const cg = ctx.createGain(); cg.gain.value = 0.0;
    crt.connect(cg).connect(this.master); crt.start();
    const buzz = ctx.createOscillator(); buzz.type = 'sawtooth'; buzz.frequency.value = 50;
    const bl = ctx.createBiquadFilter(); bl.type = 'lowpass'; bl.frequency.value = 180;
    const bg = ctx.createGain(); bg.gain.value = 0.0;
    buzz.connect(bl).connect(bg).connect(this.master); buzz.start();
    this.hum = { set: (cctv) => { cg.gain.setTargetAtTime(cctv ? 0.004 : 0.001, this.t, 0.2); bg.gain.setTargetAtTime(cctv ? 0.03 : 0.012, this.t, 0.2); fg.gain.setTargetAtTime(cctv ? 0.025 : 0.05, this.t, 0.2); }, off: () => { fg.gain.setTargetAtTime(0, this.t, 0.1); cg.gain.setTargetAtTime(0, this.t, 0.1); bg.gain.setTargetAtTime(0, this.t, 0.1); } };
  }

  updateListener(cam) {
    if (!this.started) return;
    const L = this.ctx.listener;
    const p = cam.position;
    const f = cam.getWorldDirection(this._v || (this._v = cam.position.clone()));
    const up = cam.up;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z;
      L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, up.x, up.y, up.z); }
  }

  env(g, t0, a, peak, d, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(end, t0 + a + d);
  }

  // ---------------- AMBIENCE ----------------
  startAmbience() {
    const ctx = this.ctx, t = this.t;
    // low drone
    const droneG = ctx.createGain(); droneG.gain.value = 0.0;
    droneG.gain.linearRampToValueAtTime(0.06, t + 6);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 3;
    droneG.connect(lp).connect(this.amb);
    lp.connect(this.reverbIn);
    for (const [f, type] of [[49, 'sawtooth'], [49.35, 'sawtooth'], [73.4, 'triangle'], [98.7, 'sine']]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = type === 'sawtooth' ? 0.35 : 0.5;
      o.connect(g).connect(droneG); o.start();
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lfoG = ctx.createGain(); lfoG.gain.value = 120;
    lfo.connect(lfoG).connect(lp.frequency); lfo.start();
    this.droneG = droneG; this.droneLP = lp;

    // wind
    const wn = this.noise('brown');
    const wbp = ctx.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 400; wbp.Q.value = 0.8;
    const wg = ctx.createGain(); wg.gain.value = 0.12;
    wn.connect(wbp).connect(wg).connect(this.amb); wn.start();
    this.windBP = wbp; this.windG = wg;

    // crickets outside (จิ้งหรีด)
    const cr = ctx.createOscillator(); cr.type = 'sine'; cr.frequency.value = 4600;
    const crAM = ctx.createGain(); crAM.gain.value = 0;
    const am = ctx.createOscillator(); am.type = 'square'; am.frequency.value = 28;
    const amG = ctx.createGain(); amG.gain.value = 0.5;
    am.connect(amG).connect(crAM.gain);
    const crG = ctx.createGain(); crG.gain.value = 0.006;
    cr.connect(crAM).connect(crG).connect(this.amb);
    cr.start(); am.start();
    // chirp gating
    const gate = ctx.createOscillator(); gate.type = 'square'; gate.frequency.value = 1.3;
    const gateG = ctx.createGain(); gateG.gain.value = 0.006;
    gate.connect(gateG).connect(crG.gain); gate.start();
    this.cricketG = crG;
    this.cricketsOn = 1;

    this._ambTimer = 0;
  }

  setCrickets(v) { if (!this.started) return; this.cricketG.gain.setTargetAtTime(0.006 * v, this.t, 0.8); }

  ambientTick(dt, fear) {
    if (!this.started) return;
    this._ambTimer -= dt;
    // wind gusts
    const w = 300 + Math.sin(this.t * 0.13) * 150 + Math.sin(this.t * 0.37) * 80;
    this.windBP.frequency.setTargetAtTime(w, this.t, 0.5);
    this.windG.gain.setTargetAtTime(0.08 + 0.06 * (0.5 + 0.5 * Math.sin(this.t * 0.21)), this.t, 0.6);
    this.droneG.gain.setTargetAtTime(0.05 + fear * 0.09, this.t, 1.5);
    if (this._ambTimer <= 0) {
      this._ambTimer = 4 + Math.random() * 9;
      const r = Math.random();
      const pos = { x: (Math.random() - 0.5) * 16, y: Math.random() * 3, z: (Math.random() - 0.5) * 16 - 2 };
      if (r < 0.45) this.creak(pos, 0.25 + Math.random() * 0.3);
      else if (r < 0.6) this.gecko();
      else if (r < 0.75) this.knock(pos, 1 + Math.floor(Math.random() * 2), 0.25);
      else if (r < 0.85) this.dogHowl();
      else this.drip(pos);
    }
  }

  // ---------------- ONE-SHOTS ----------------
  creak(pos, vol = 0.4) {
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 90 + Math.random() * 120;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.6), t + 0.6);
    // stick-slip roughness
    const fm = ctx.createOscillator(); fm.frequency.value = 18 + Math.random() * 30;
    const fmG = ctx.createGain(); fmG.gain.value = f0 * 0.5;
    fm.connect(fmG).connect(o.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700 + Math.random() * 900; bp.Q.value = 6;
    const g = ctx.createGain();
    const dur = 0.4 + Math.random() * 0.8;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.08);
    g.gain.setValueAtTime(vol, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp).connect(g).connect(this.out(pos, 1.5, 1));
    o.start(t); fm.start(t); o.stop(t + dur + 0.1); fm.stop(t + dur + 0.1);
  }

  knock(pos, n = 3, vol = 0.6) {
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const t = this.t + i * (0.28 + Math.random() * 0.06);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.12);
      const g = ctx.createGain(); this.env(g, t, 0.003, vol, 0.18);
      const n2 = this.noise('white', false);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const ng = ctx.createGain(); this.env(ng, t, 0.002, vol * 0.5, 0.06);
      const o2 = this.out(pos, 1.5, 1);
      o.connect(g).connect(o2); n2.connect(lp).connect(ng).connect(o2);
      o.start(t); o.stop(t + 0.3); n2.start(t); n2.stop(t + 0.1);
    }
  }

  // ตุ๊กแก
  gecko() {
    const ctx = this.ctx;
    const pos = { x: (Math.random() - 0.5) * 30, y: 2.5, z: (Math.random() - 0.5) * 30 };
    const out = this.out(pos, 3, 0.8);
    const n = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      for (let s = 0; s < 2; s++) {
        const t = this.t + 0.5 + i * 0.75 + s * 0.22;
        const o = ctx.createOscillator(); o.type = 'square';
        const f = s === 0 ? 520 : 380;
        o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.75, t + 0.14);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = s === 0 ? 1100 : 800; bp.Q.value = 3;
        const g = ctx.createGain(); this.env(g, t, 0.01, 0.07, 0.15);
        o.connect(bp).connect(g).connect(out); o.start(t); o.stop(t + 0.2);
      }
    }
  }

  dogHowl() {
    const ctx = this.ctx, t = this.t;
    const pos = { x: 40 * (Math.random() - 0.5), y: 0, z: 40 };
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(420, t); o.frequency.linearRampToValueAtTime(640, t + 0.8); o.frequency.linearRampToValueAtTime(560, t + 2.2); o.frequency.linearRampToValueAtTime(380, t + 3);
    const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = 8; vib.connect(vg).connect(o.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.5); g.gain.linearRampToValueAtTime(0.0001, t + 3.1);
    o.connect(bp).connect(g).connect(this.out(pos, 4, 0.5));
    o.start(t); vib.start(t); o.stop(t + 3.2); vib.stop(t + 3.2);
  }

  drip(pos, vol = 0.25) {
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = 900 + Math.random() * 900;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.05);
    const g = ctx.createGain(); this.env(g, t, 0.002, vol, 0.12);
    o.connect(g).connect(this.out(pos, 1, 1.5)); o.start(t); o.stop(t + 0.2);
  }

  footstep(vol = 0.35, run = false) {
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    const g = ctx.createGain(); this.env(g, t, 0.004, vol, 0.16);
    const n = this.noise('brown', false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = run ? 1200 : 700;
    const ng = ctx.createGain(); this.env(ng, t, 0.003, vol * 0.8, 0.09);
    o.connect(g).connect(this.sfx); n.connect(lp).connect(ng).connect(this.sfx);
    o.start(t); o.stop(t + 0.25); n.start(t); n.stop(t + 0.15);
    if (Math.random() < 0.18) this.creak(null, 0.08 + Math.random() * 0.08);
  }

  heavyStep(pos, vol = 0.7) {
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.25);
    const g = ctx.createGain(); this.env(g, t, 0.006, vol, 0.35);
    const n = this.noise('brown', false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const ng = ctx.createGain(); this.env(ng, t, 0.004, vol, 0.2);
    const out = this.out(pos, 2, 0.9);
    o.connect(g).connect(out); n.connect(lp).connect(ng).connect(out);
    o.start(t); o.stop(t + 0.5); n.start(t); n.stop(t + 0.3);
    // dust/creak from beams
    if (Math.random() < 0.5) this.creak(pos, 0.2);
  }

  scratch(pos, dur = 1.5, vol = 0.3) {
    const ctx = this.ctx, t = this.t;
    const n = this.noise('white');
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2500; bp.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0;
    for (let i = 0; i < dur * 9; i++) {
      const tt = t + i / 9 + Math.random() * 0.04;
      g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(vol * (0.5 + Math.random() * 0.5), tt + 0.03); g.gain.linearRampToValueAtTime(0.0001, tt + 0.09);
    }
    n.connect(bp).connect(g).connect(this.out(pos, 1.5, 1)); n.start(t); n.stop(t + dur + 0.2);
  }

  // dong ของนาฬิกาตั้งพื้น
  bell(pos, count = 1) {
    const ctx = this.ctx;
    for (let k = 0; k < Math.max(1, count); k++) {
      const t = this.t + k * 2.1;
      const out = this.out(pos, 3, 0.6);
      const base = 196;
      for (const [m, a, d] of [[0.5, 0.25, 5], [1, 0.4, 4], [2.0, 0.2, 2.5], [2.76, 0.18, 2], [5.4, 0.08, 1.2], [8.9, 0.04, 0.6]]) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * m * (1 + (Math.random() - 0.5) * 0.004);
        const g = ctx.createGain(); this.env(g, t, 0.004, a * 0.8, d);
        o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.1);
      }
    }
  }

  tick(pos, hi) {
    const ctx = this.ctx, t = this.t;
    const n = this.noise('white', false);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hi ? 3200 : 2500; bp.Q.value = 8;
    const g = ctx.createGain(); this.env(g, t, 0.001, 0.25, 0.03);
    n.connect(bp).connect(g).connect(this.out(pos, 0.6, 1.6)); n.start(t); n.stop(t + 0.05);
  }

  // ฮิฮิ ของเด็ก
  giggle(pos, vol = 0.35) {
    const ctx = this.ctx;
    const out = this.out(pos, 1.2, 1.2);
    const n = 4 + Math.floor(Math.random() * 3);
    let f0 = 520 + Math.random() * 80;
    for (let i = 0; i < n; i++) {
      const t = this.t + i * 0.13;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 0.92, t + 0.09);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 700; f1.Q.value = 5;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 2900; f2.Q.value = 6;
      const g = ctx.createGain(); this.env(g, t, 0.012, vol, 0.09);
      o.connect(f1).connect(g); o.connect(f2).connect(g); g.connect(out);
      const br = this.noise('white', false); const bg = ctx.createGain(); this.env(bg, t, 0.005, vol * 0.25, 0.06);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
      br.connect(hp).connect(bg).connect(out);
      o.start(t); o.stop(t + 0.12); br.start(t); br.stop(t + 0.08);
      f0 *= 0.97;
    }
  }

  // กระซิบ
  whisper(pos, dur = 1.6, vol = 0.35) {
    const ctx = this.ctx, t = this.t;
    const n = this.noise('white');
    const out = this.out(pos, 1, 1.3);
    const g = ctx.createGain(); g.gain.value = 0;
    const syl = Math.floor(dur * 5);
    for (let i = 0; i < syl; i++) {
      const tt = t + i * (dur / syl);
      g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(vol * (0.4 + Math.random() * 0.6), tt + 0.05); g.gain.linearRampToValueAtTime(0.0001, tt + dur / syl * 0.9);
    }
    const formants = [[700, 1100], [1200, 2400], [2600, 3400]];
    const merge = ctx.createGain();
    for (const [a, b] of formants) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 7;
      bp.frequency.setValueAtTime(a, t);
      for (let i = 0; i < syl; i++) bp.frequency.linearRampToValueAtTime(a + Math.random() * (b - a), t + i * (dur / syl));
      n.connect(bp).connect(merge);
    }
    merge.connect(g).connect(out);
    n.start(t); n.stop(t + dur + 0.2);
  }

  // เสียงร้องของแม่ศรี
  wail(pos, dur = 4, vol = 0.18) {
    const ctx = this.ctx, t = this.t;
    const out = this.out(pos, 2, 0.8);
    for (const det of [0, 7, -5]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(330 + det, t);
      o.frequency.linearRampToValueAtTime(420 + det, t + dur * 0.4);
      o.frequency.linearRampToValueAtTime(260 + det, t + dur);
      const vib = ctx.createOscillator(); vib.frequency.value = 4 + Math.random(); const vg = ctx.createGain(); vg.gain.value = 9;
      vib.connect(vg).connect(o.frequency);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 800; f1.Q.value = 4;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1200; f2.Q.value = 5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(f1).connect(g); o.connect(f2).connect(g); g.connect(out);
      o.start(t); vib.start(t); o.stop(t + dur + 0.1); vib.stop(t + dur + 0.1);
    }
  }

  stinger(vol = 0.35) {
    const ctx = this.ctx, t = this.t;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    g.connect(this.direct);
    for (const f of [110, 116.5, 155.6, 164.8, 233]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      o.frequency.linearRampToValueAtTime(f * 1.06, t + 2);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(3000, t + 1);
      o.connect(lp).connect(g); o.start(t); o.stop(t + 2.5);
    }
    this.boom(0.5);
  }

  boom(vol = 0.6) {
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.5);
    const g = ctx.createGain(); this.env(g, t, 0.01, vol, 1.8);
    o.connect(g).connect(this.direct); o.start(t); o.stop(t + 2);
  }

  // jumpscare scream
  scream(vol = 0.9) {
    const ctx = this.ctx, t = this.t;
    const ws = ctx.createWaveShaper();
    const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 6); }
    ws.curve = curve;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    ws.connect(g).connect(this.master);
    for (let i = 0; i < 6; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const f = 500 + i * 173 + Math.random() * 60;
      o.frequency.setValueAtTime(f * 1.4, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 2);
      const fm = ctx.createOscillator(); fm.frequency.value = 30 + Math.random() * 40; const fg = ctx.createGain(); fg.gain.value = f * 0.25;
      fm.connect(fg).connect(o.frequency);
      const og = ctx.createGain(); og.gain.value = 0.15;
      o.connect(og).connect(ws); o.start(t); fm.start(t); o.stop(t + 2.3); fm.stop(t + 2.3);
    }
    const n = this.noise('white', false); const ng = ctx.createGain(); ng.gain.value = 0.4; n.connect(ng).connect(ws); n.start(t); n.stop(t + 2.3);
    this.boom(1);
  }

  shutter() {
    const ctx = this.ctx, t = this.t;
    for (const [dt, f] of [[0, 4000], [0.07, 2600]]) {
      const n = this.noise('white', false); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 3;
      const g = ctx.createGain(); this.env(g, t + dt, 0.001, 0.5, 0.05);
      n.connect(bp).connect(g).connect(this.direct); n.start(t + dt); n.stop(t + dt + 0.08);
    }
    // flash recharge whine
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1500, t + 0.2); o.frequency.exponentialRampToValueAtTime(7000, t + 2.2);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + 0.2); g.gain.linearRampToValueAtTime(0.025, t + 0.5); g.gain.linearRampToValueAtTime(0.0001, t + 2.3);
    o.connect(g).connect(this.sfx); o.start(t + 0.2); o.stop(t + 2.4);
  }

  resolved() {
    const ctx = this.ctx, t = this.t;
    const n = this.noise('white', false);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 4;
    bp.frequency.setValueAtTime(5000, t); bp.frequency.exponentialRampToValueAtTime(200, t + 0.9);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 1);
    n.connect(bp).connect(g).connect(this.direct); n.start(t); n.stop(t + 1.1);
    for (const f of [392, 587]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const og = ctx.createGain(); this.env(og, t + 0.6, 0.01, 0.12, 1.5);
      o.connect(og).connect(this.direct); o.start(t + 0.6); o.stop(t + 2.2);
    }
  }

  wrong() {
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(110, t); o.frequency.linearRampToValueAtTime(80, t + 0.3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const g = ctx.createGain(); this.env(g, t, 0.01, 0.2, 0.35);
    o.connect(lp).connect(g).connect(this.direct); o.start(t); o.stop(t + 0.4);
  }

  click(vol = 0.25) {
    const ctx = this.ctx, t = this.t;
    const n = this.noise('white', false); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2000; bp.Q.value = 5;
    const g = ctx.createGain(); this.env(g, t, 0.001, vol, 0.025);
    n.connect(bp).connect(g).connect(this.direct); n.start(t); n.stop(t + 0.04);
  }

  doorCreak(pos) { this.creak(pos, 0.5); setTimeout(() => this.started && this.knock(pos, 1, 0.3), 700); }

  buzz(pos, dur = 0.6) {
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 100;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 1;
    const g = ctx.createGain(); g.gain.value = 0;
    for (let i = 0; i < dur * 12; i++) { const tt = t + i / 12; g.gain.setValueAtTime(Math.random() < 0.5 ? 0.06 : 0.0, tt); }
    g.gain.setValueAtTime(0, t + dur);
    o.connect(bp).connect(g).connect(this.out(pos, 1, 1.5)); o.start(t); o.stop(t + dur + 0.05);
  }

  // music box (กล่องดนตรีของต้น)
  musicBox(pos) {
    const ctx = this.ctx;
    const out = this.out(pos, 1.5, 1);
    const notes = [76, 79, 83, 81, 79, 76, 74, 76, 79, 78, 74, 71];
    notes.forEach((m, i) => {
      const t = this.t + i * 0.36 + (Math.random() * 0.03);
      const f = 440 * Math.pow(2, (m - 69) / 12) * (1 - i * 0.002);
      for (const [mul, a] of [[1, 0.12], [4.2, 0.03], [2, 0.04]]) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
        const g = ctx.createGain(); this.env(g, t, 0.002, a, 1.4);
        o.connect(g).connect(out); o.start(t); o.stop(t + 1.5);
      }
    });
  }

  birds() {
    const ctx = this.ctx;
    for (let i = 0; i < 14; i++) {
      const t = this.t + Math.random() * 6;
      const o = ctx.createOscillator(); o.type = 'sine';
      const f = 2600 + Math.random() * 2000;
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.5 : 0.7), t + 0.12);
      const g = ctx.createGain(); this.env(g, t, 0.01, 0.04, 0.14);
      o.connect(g).connect(this.amb); o.start(t); o.stop(t + 0.2);
    }
  }

  // slippers dragging across wooden boards between two points (heard through the camera mics)
  shuffleSteps(from, to, n = 6) {
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const k = i / Math.max(1, n - 1);
      const pos = { x: from.x + (to.x - from.x) * k, y: 0.05, z: from.z + (to.z - from.z) * k };
      const t = this.t + i * (0.42 + Math.random() * 0.12);
      const out = this.out(pos, 1.6, 1.1);
      // scuff: band-limited noise sweep
      const nz = this.noise('white', false);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(900 + Math.random() * 400, t); bp.frequency.linearRampToValueAtTime(500, t + 0.22);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      nz.connect(bp).connect(g).connect(out); nz.start(t); nz.stop(t + 0.3);
      // board: short resonant knock
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(150 + Math.random() * 40, t + 0.02); o.frequency.exponentialRampToValueAtTime(80, t + 0.15);
      const og = ctx.createGain(); this.env(og, t + 0.02, 0.004, 0.25, 0.16);
      o.connect(og).connect(out); o.start(t + 0.02); o.stop(t + 0.22);
      if (Math.random() < 0.35) setTimeout(() => this.started && this.creak(pos, 0.12 + Math.random() * 0.1), (t - this.t) * 1000);
    }
  }

  // door handle being tried from the other side
  rattle(pos, vol = 0.5) {
    const ctx = this.ctx;
    const out = this.out(pos, 1, 1);
    const n = 5 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) {
      const t = this.t + i * (0.055 + Math.random() * 0.05);
      for (const f of [2300 + Math.random() * 500, 3900 + Math.random() * 800, 6100]) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        const g = ctx.createGain(); this.env(g, t, 0.001, vol * 0.06, 0.05);
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.07);
      }
      const nz = this.noise('white', false); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
      const ng = ctx.createGain(); this.env(ng, t, 0.001, vol * 0.25, 0.03);
      nz.connect(hp).connect(ng).connect(out); nz.start(t); nz.stop(t + 0.05);
    }
    this.knock(pos, 1, vol * 0.4);
  }

  // something breathing close behind the player
  breath(vol = 0.25) {
    const ctx = this.ctx, t = this.t;
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) p.pan.value = Math.random() < 0.5 ? -0.7 : 0.7;
    const dest = p ? (p.connect(this.direct), p) : this.direct;
    for (let k = 0; k < 2; k++) {
      const t0 = t + k * 1.5, inhale = k === 0;
      const n = this.noise('white', false);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(inhale ? 900 : 650, t0); bp.frequency.linearRampToValueAtTime(inhale ? 1500 : 450, t0 + 1.1);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol * (inhale ? 0.6 : 1), t0 + 0.45); g.gain.linearRampToValueAtTime(0.0001, t0 + 1.25);
      n.connect(bp).connect(g).connect(dest); n.start(t0); n.stop(t0 + 1.3);
    }
  }

  // tropical storm: rain on the tin roof + gutters; louder in the office than through the mics
  startRain() {
    if (this.rain) return;
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    g.connect(lp).connect(this.master);
    const n1 = this.noise('white'); const b1 = ctx.createBiquadFilter(); b1.type = 'bandpass'; b1.frequency.value = 3200; b1.Q.value = 0.4;
    const g1 = ctx.createGain(); g1.gain.value = 0.16; n1.connect(b1).connect(g1).connect(g); n1.start();
    const n2 = this.noise('brown'); const b2 = ctx.createBiquadFilter(); b2.type = 'lowpass'; b2.frequency.value = 500;
    const g2 = ctx.createGain(); g2.gain.value = 0.22; n2.connect(b2).connect(g2).connect(g); n2.start();
    const drops = () => {
      if (!this.rain) return;
      const t = this.t;
      for (let i = 0; i < 3; i++) {
        const tt = t + Math.random() * 0.12;
        const o = ctx.createOscillator(); o.type = 'sine'; const f = 1800 + Math.random() * 2600;
        o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 0.6, tt + 0.03);
        const og = ctx.createGain(); this.env(og, tt, 0.001, 0.03 + Math.random() * 0.04, 0.04);
        o.connect(og).connect(g); o.start(tt); o.stop(tt + 0.06);
      }
      setTimeout(drops, 40 + Math.random() * 80);
    };
    this.rain = { gain: g, lp };
    drops();
    g.gain.setTargetAtTime(1, this.t, 3);
  }
  rainMode(cctv) { if (!this.rain) return; this.rain.gain.gain.setTargetAtTime(cctv ? 0.45 : 1, this.t, 0.15); this.rain.lp.frequency.setTargetAtTime(cctv ? 2200 : 7000, this.t, 0.15); }

  thunder(dist = 1) {
    const ctx = this.ctx, t = this.t + 0.3 + dist * 2.2;
    const n = this.noise('brown', false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(dist < 0.4 ? 900 : 300, t); lp.frequency.exponentialRampToValueAtTime(80, t + 4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.1 - dist * 0.5, t + 0.08 + dist * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
    n.connect(lp).connect(g).connect(this.master); n.start(t); n.stop(t + 4.6);
    if (dist < 0.4) { const c = this.noise('white', false); const cg = ctx.createGain(); this.env(cg, t, 0.002, 0.5, 0.35); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500; c.connect(hp).connect(cg).connect(this.master); c.start(t); c.stop(t + 0.4); }
    this.boom(0.5 - dist * 0.3);
  }

  // ---------------- LOOPS ----------------
  // Heartbeat whose rate & volume follow fear
  startHeart() {
    this.fear = 0;
    const beat = () => {
      if (!this.started) return;
      const f = this.fear;
      if (f > 0.25) {
        const ctx = this.ctx;
        for (const [dt, v] of [[0, 1], [0.22, 0.7]]) {
          const t = this.t + dt;
          const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.15);
          const g = ctx.createGain(); this.env(g, t, 0.01, 0.5 * f * v, 0.2);
          o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.3);
        }
      }
      setTimeout(beat, 1000 * (1.2 - Math.min(0.75, f * 0.8)));
    };
    beat();
  }

  // continuous looping positional source with controllable gain
  loopSource(pos, build, ref = 1, roll = 1.3) {
    const p = this.panner(pos.x, pos.y, pos.z, ref, roll);
    const g = this.ctx.createGain(); g.gain.value = 0;
    g.connect(p);
    build(g);
    return { gain: g, panner: p, set: (v, tc = 0.3) => g.gain.setTargetAtTime(v, this.t, tc) };
  }

  tapWater(pos) {
    return this.loopSource(pos, (g) => {
      const n = this.noise('white');
      const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5000;
      const am = this.ctx.createOscillator(); am.frequency.value = 7; const amg = this.ctx.createGain(); amg.gain.value = 0.25;
      const mod = this.ctx.createGain(); mod.gain.value = 0.75; am.connect(amg).connect(mod.gain);
      n.connect(bp).connect(lp).connect(mod).connect(g); n.start(); am.start();
    }, 1, 1.4);
  }

  rockingChair(pos) {
    // periodic creak — returns controller
    const ctrl = { on: true, pos, timer: 0 };
    ctrl.update = (dt) => {
      if (!ctrl.on) return;
      ctrl.timer -= dt;
      if (ctrl.timer <= 0) { ctrl.timer = 1.7; this.creak(ctrl.pos, 0.12); }
    };
    return ctrl;
  }

  // Radio: lookahead-scheduled melancholic waltz through an AM-radio filter + static
  radio(pos) {
    const ctx = this.ctx;
    const p = this.panner(pos.x, pos.y, pos.z, 1.2, 1.2);
    const musicG = ctx.createGain(); musicG.gain.value = 0.0;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.6;
    const ws = ctx.createWaveShaper(); const curve = new Float32Array(512);
    for (let i = 0; i < 512; i++) { const x = i / 256 - 1; curve[i] = Math.tanh(x * 2.2); } ws.curve = curve;
    const pre = ctx.createGain(); pre.gain.value = 0.9;
    pre.connect(ws).connect(bp).connect(musicG).connect(p);
    // wobble (old tape/radio)
    const staticG = ctx.createGain(); staticG.gain.value = 0;
    const sn = this.noise('white');
    const sbp = ctx.createBiquadFilter(); sbp.type = 'bandpass'; sbp.frequency.value = 2200; sbp.Q.value = 0.5;
    sn.connect(sbp).connect(staticG).connect(p); sn.start();

    // A minor waltz (3/4), 84 bpm. [midi, beats]
    const mel = [
      [69, 1], [72, 1], [76, 1], [77, 2], [76, 1], [74, 2], [72, 1], [71, 3],
      [68, 1], [71, 1], [74, 1], [76, 2], [74, 1], [72, 2], [71, 1], [69, 3],
      [69, 1], [72, 1], [76, 1], [81, 2], [79, 1], [77, 2], [76, 1], [74, 3],
      [72, 1], [71, 1], [69, 1], [68, 2], [71, 1], [69, 6]
    ];
    const chords = [[45, 52, 57], [45, 52, 57], [50, 57, 62], [40, 47, 56], [40, 47, 56], [45, 52, 57], [45, 52, 57], [50, 57, 65], [48, 55, 64], [40, 47, 56], [45, 52, 57], [45, 52, 57]];
    const beat = 60 / 84;
    let melIdx = 0, nextMel = ctx.currentTime + 0.2, bar = 0, nextBar = ctx.currentTime + 0.2;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const playNote = (f, t, d, type, vol) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vg = ctx.createGain(); vg.gain.value = f * 0.006;
      vib.connect(vg).connect(o.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.04); g.gain.exponentialRampToValueAtTime(vol * 0.5, t + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(pre); o.start(t); vib.start(t); o.stop(t + d + 0.05); vib.stop(t + d + 0.05);
    };
    const r = { musicG, staticG, wobble: 0, on: true };
    const sched = () => {
      if (!r.on) return;
      const now = ctx.currentTime;
      while (nextMel < now + 0.6) {
        const [m, b] = mel[melIdx];
        playNote(mtof(m) * (1 + r.wobble * (Math.random() - 0.5) * 0.06), nextMel, b * beat * 0.95, 'triangle', 0.16);
        playNote(mtof(m) * 2.003, nextMel, b * beat * 0.6, 'sine', 0.03);
        nextMel += b * beat; melIdx = (melIdx + 1) % mel.length;
      }
      while (nextBar < now + 0.6) {
        const ch = chords[bar % chords.length];
        playNote(mtof(ch[0] - 12 + 12), nextBar, beat * 0.9, 'sine', 0.12);
        for (let k = 1; k < 3; k++) for (const n of ch.slice(1)) playNote(mtof(n), nextBar + k * beat, beat * 0.5, 'square', 0.018);
        nextBar += 3 * beat; bar++;
      }
      setTimeout(sched, 150);
    };
    sched();
    // crackle
    const crackle = () => {
      if (!r.on) return;
      const t = ctx.currentTime;
      const n = this.noise('white', false); const g = ctx.createGain(); this.env(g, t, 0.001, 0.08 + r.wobble * 0.2, 0.01);
      n.connect(g).connect(p); n.start(t); n.stop(t + 0.03);
      setTimeout(crackle, 60 + Math.random() * 400);
    };
    crackle();
    // level 0..1 = tuned
    r.setLevel = (v) => {
      const t = ctx.currentTime;
      musicG.gain.setTargetAtTime(0.9 * Math.max(0, (v - 0.05)) ** 0.8, t, 0.3);
      staticG.gain.setTargetAtTime(0.05 + 0.3 * (1 - v) ** 1.5, t, 0.3);
      r.wobble = 1 - v;
      bp.frequency.setTargetAtTime(700 + v * 600, t, 0.5);
    };
    r.kill = () => { r.on = false; musicG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); staticG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); };
    return r;
  }
}
