// บ้านเลขที่ 44 — CCTV anomaly + FNAF-style survival
// ผู้เล่นนั่งในห้องเฝ้า ดูกล้อง 7 ตัว รายงานความผิดปกติ และรับมือผี 4 ตน
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { World, CAMS } from './world.js';
import { AudioEngine } from './audio.js';
import { AnomalyManager } from './anomalies.js';
import { Grandma, Boy, Mother, Father, scareModel } from './entities.js';
import { STORY, DEATHS } from './story.js';
import { ICON, TYPES, buildMap } from './ui.js';

const HOUR_LEN = 120;     // 1 ชั่วโมงในเกม = 2 นาทีจริง (00:00 → 05:00 = 10 นาที)
const END_HOUR = 5;
const MEMO_TIME = 90;     // 23:00 → 00:00 บ้านยังปกติ (ผู้เล่นดูให้คุ้นตาเอง ไม่มีป้ายบอก)
const REPORT_TIME = 2.2;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEBUG = new URLSearchParams(location.search).has('debug');

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uAspect: { value: 1.78 }, uCCTV: { value: 1 }, uIR: { value: 0 }, uSwitch: { value: 0 }, uSignal: { value: 0 }, uBlue: { value: 0 },
    uVig: { value: 0 }, uRed: { value: 0 }, uDistort: { value: 0 }, uDawn: { value: 0 }, uGrain: { value: 0.05 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uAspect;
    uniform float uTime,uCCTV,uIR,uSwitch,uSignal,uBlue,uVig,uRed,uDistort,uDawn,uGrain;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      // CCTV wide-angle lens (barrel distortion)
      vec2 cc = c * vec2(uAspect, 1.0);
      float r2 = dot(cc, cc) / (1.0 + uAspect*uAspect) * 2.0;   // radial in screen space, not in stretched uv
      uv = mix(uv, 0.5 + c * (1.0 + 0.16*r2 + 0.09*r2*r2) * 0.93, uCCTV);
      // interference: horizontal tearing
      float tear = (uSwitch*0.06 + uDistort*0.004 + uBlue*0.004) * (hash(vec2(floor(uv.y*90.0), floor(uTime*24.0))) - 0.5);
      uv.x += tear;
      uv.x += sin(uv.y*36.0 + uTime*2.6) * 0.0022 * uDistort;
      vec2 dir = uv - 0.5;
      float ab = (0.0012 + uCCTV*0.0016 + uDistort*0.004 + uSwitch*0.01) * (0.3 + length(dir)*2.0);
      vec3 col = vec3(texture2D(tDiffuse, uv + dir*ab).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - dir*ab).b);
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) col = vec3(0.0);
      float l = dot(col, vec3(0.299,0.587,0.114));
      // grading
      vec3 office = mix(vec3(l), col, 0.86) + vec3(-0.004,0.0,0.01)*(1.0 - smoothstep(0.0,0.25,l));
      vec3 cctv = mix(vec3(l), col, 0.55) * vec3(0.93,1.03,0.99);
      cctv = (cctv - 0.5) * 1.08 + 0.5 + 0.012;
      col = mix(office, cctv, uCCTV);
      // infrared night vision
      float li = pow(clamp(l*2.6, 0.0, 1.0), 0.75);
      col = mix(col, vec3(li*0.62, li*1.08, li*0.66), uIR);
      // mother in the feed: drowned blue
      col = mix(col, vec3(l)*vec3(0.45,0.78,1.35) + vec3(0.0,0.02,0.06), uBlue*0.85);
      col = mix(col, col*vec3(1.45,0.45,0.42) + vec3(0.05,0.0,0.0), uRed);
      col = mix(col, col*vec3(1.15,1.0,0.86) + vec3(0.05,0.035,0.0), uDawn);
      // scanlines + rolling bar (CRT)
      col *= mix(1.0, 0.9 + 0.1*sin(vUv.y*uRes.y*1.1), uCCTV);
      col += uCCTV * 0.03 * exp(-pow((fract(vUv.y - uTime*0.06) - 0.5) * 12.0, 2.0));
      // vignette
      float d = length(vUv - 0.5);
      col *= 1.0 - smoothstep(0.32, 0.92, d) * (0.55 + 0.25*uCCTV + 0.3*uVig);
      // grain / static
      float n = hash(vUv*uRes + fract(uTime*7.13)*100.0);
      col += (n - 0.5) * (uGrain + uCCTV*0.035 + uIR*0.05 + uBlue*0.04);
      col = mix(col, vec3(n*0.85), clamp(uSwitch, 0.0, 1.0));
      col = mix(col, vec3(n*0.12 + 0.01), uSignal);
      gl_FragColor = vec4(col, 1.0);
    }`
};

class Game {
  constructor() {
    this.phase = 'menu';           // menu | memorize | night | dying | dead | win
    this.paused = false;
    this.time = 0; this.hour = 0; this.hourF = 0; this.memoT = MEMO_TIME;
    this.sanity = 100; this.irBattery = 100; this.ir = false;
    this.monitorUp = true; this.cam = 'living';
    this.lastSeen = {}; this.visited = new Set();
    this.hintsShown = new Set();
    this.post = { mother: 0, stare: 0, red: 0, dawn: 0, switch: 0, glitch: 0 };
    this.keys = {}; this.holding = {}; this.holdT = { radio: 0, valve: 0 }; this.holdLatch = {};
    this.office = { yaw: 0, pitch: -0.05, ty: 0, tp: -0.05 };
    this.stats = { reports: 0, wrong: 0 };
    this.isTouch = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } })();
    if (this.isTouch) document.body.classList.add('touch');
    this.quality = 'auto';

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.maxPR = Math.min(window.devicePixelRatio || 1, 2);
    this.minPR = 0.6;
    this.pr = DEBUG ? 1 : Math.min(this.maxPR, this.isTouch ? 1.5 : 1.5);
    this.perf = { t: 0, n: 0, cool: 4 };
    r.setPixelRatio(this.pr);
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
    r.outputColorSpace = THREE.SRGBColorSpace;
    $('game').appendChild(r.domElement);

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020306);
    scene.fog = new THREE.FogExp2(0x05070b, 0.035);
    // image-based reflections: soft room environment at low intensity
    const pm = new THREE.PMREMGenerator(r);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.16;

    this.world = new World(scene);
    this.audio = new AudioEngine();

    // CCTV cameras
    this.cams = {};
    for (const c of CAMS) {
      const cam = new THREE.PerspectiveCamera(c.fov, innerWidth / innerHeight, 0.05, 90);
      cam.position.set(...c.pos); cam.lookAt(...c.look);
      cam.userData = { def: c, base: cam.quaternion.clone(), sway: Math.random() * 10 };
      this.cams[c.id] = cam; scene.add(cam);
    }
    // the office (player's seat)
    const oc = this.officeCam = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.03, 90);
    oc.position.set(0.5, 1.22, 9.2); oc.rotation.order = 'YXZ'; scene.add(oc);
    const fl = this.flashlight = new THREE.SpotLight(0xfff0d8, 0, 14, 0.42, 0.5, 1.5);
    fl.castShadow = true; fl.shadow.mapSize.set(1024, 1024); fl.shadow.bias = -0.0006; fl.shadow.normalBias = 0.02;
    scene.add(fl); scene.add(fl.target);
    this.crtGlow = new THREE.PointLight(0x9ab8ff, 0.8, 3.2, 2); this.crtGlow.position.set(0.62, 1.05, 8.4); scene.add(this.crtGlow);
    this.irLight = new THREE.PointLight(0xffffff, 0, 10, 1.6); scene.add(this.irLight);

    this.anomalies = new AnomalyManager(this);
    this.grandma = new Grandma(this);
    this.boy = new Boy(this);
    this.mother = new Mother(this);
    this.father = new Father(this);
    this.entities = [this.grandma, this.boy, this.mother, this.father];

    this.setupPost();
    this.setupUI();
    this.setupInput();
    this.clock = new THREE.Clock();
    addEventListener('resize', () => this.resize());
    this.resize();
    this.loop();
    if (DEBUG) window.__g = this;
  }

  // ================================================================ setup
  setupPost() {
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
    const c = this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.cams.living);
    c.addPass(this.renderPass);
    this.ao = new GTAOPass(this.scene, this.cams.living, innerWidth, innerHeight);
    this.ao.output = GTAOPass.OUTPUT.Default;
    this.ao.blendIntensity = 0.85;
    this.ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
    c.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.55, 0.88);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    c.addPass(this.final);
  }

  setQuality(q) {
    this.quality = q;
    if (q === 'ultra') { this.pr = this.maxPR; this.ao.enabled = true; this.bloom.enabled = true; }
    if (q === 'smooth') { this.pr = Math.min(this.maxPR, 0.9); this.ao.enabled = false; }
    if (q === 'auto') { this.pr = Math.min(this.maxPR, 1.5); this.ao.enabled = true; }
    this.setPR(this.pr);
  }

  setPR(pr) {
    this.pr = pr;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.resize();
  }

  // automatic quality: keep ~50+ fps — drop AO first, then resolution; climb back when there is headroom
  adaptPerf(dt) {
    const P = this.perf;
    if (this.quality !== 'auto' || DEBUG || this.paused || (this.phase !== 'night' && this.phase !== 'memorize')) { P.t = 0; P.n = 0; return; }
    P.t += dt; P.n++; P.cool -= dt;
    if (P.t < 2) return;
    const fps = P.n / P.t; P.t = 0; P.n = 0;
    if (P.cool > 0) return;
    if (fps < 45) {
      if (this.ao.enabled) { this.ao.enabled = false; P.cool = 3; }
      else if (this.pr > this.minPR + 0.01) { this.setPR(Math.max(this.minPR, this.pr - 0.15)); P.cool = 2.5; }
    } else if (fps > 58) {
      if (this.pr < Math.min(this.maxPR, 1.5) - 0.01) { this.setPR(Math.min(this.maxPR, this.pr + 0.1)); P.cool = 5; }
      else if (!this.ao.enabled && fps > 70) { this.ao.enabled = true; P.cool = 8; }
    }
  }

  resize() {
    const a = innerWidth / innerHeight;
    // keep the horizontal field of view of a 16:9 screen: ultra-wide phones would otherwise get a stretched fisheye
    const fit = (baseV) => {
      const ref = 16 / 9;
      const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseV) / 2) * ref);
      return Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) / a)));
    };
    for (const id in this.cams) { const c = this.cams[id]; c.aspect = a; c.fov = fit(c.userData.def.fov); c.updateProjectionMatrix(); }
    this.officeCam.aspect = a; this.officeCam.fov = fit(66); this.officeCam.updateProjectionMatrix();
    this.final.uniforms.uAspect.value = a;
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
    this.ao.setSize(innerWidth * this.pr, innerHeight * this.pr);
    this.final.uniforms.uRes.value.set(innerWidth * this.pr, innerHeight * this.pr);
  }

  setupUI() {
    $('title').textContent = STORY.title;
    $('chapter').textContent = STORY.chapter;
    $('intro').innerHTML = STORY.intro.replace(/\n/g, '<br>');
    $('rules').innerHTML = STORY.rules.map(r => `<li>${r}</li>`).join('');
    const ic = (id, name) => { $(id).querySelector('.ic').innerHTML = ICON[name]; };
    ic('bRadio', 'radio'); ic('bValve', 'valve'); ic('bLight', 'light'); ic('bIR', 'ir'); ic('bReport', 'report'); ic('bMon', 'down'); ic('pauseBtn', 'pause'); ic('fsBtn', 'full');
    $('types').innerHTML = TYPES.map(t => `<button class="type" data-type="${t.id}">${t.icon}<span><span class="n">${t.name}</span><span class="d">${t.sub}</span></span></button>`).join('');
    $('types').querySelectorAll('.type').forEach(b => b.addEventListener('click', () => this.submitReport(b.dataset.type)));
    $('reportCancel').onclick = () => this.closeReport();
    buildMap($('map'), (id) => this.setCam(id));
    $('start').onclick = () => this.start();
    $('resume').onclick = () => this.resume();
    $('restart').onclick = () => location.reload();
    $('rotateOk').onclick = () => document.body.classList.add('portrait-ok');
    $('pauseBtn').onclick = () => this.pause();
    $('fsBtn').onclick = () => this.toggleFullscreen();
    const fsSync = () => { const on = !!(document.fullscreenElement || document.webkitFullscreenElement); $('fsBtn').querySelector('.ic').innerHTML = on ? ICON.exitfull : ICON.full; setTimeout(() => this.resize(), 80); };
    document.addEventListener('fullscreenchange', fsSync); document.addEventListener('webkitfullscreenchange', fsSync);
    $('hint').addEventListener('click', () => $('hint').classList.remove('show'));
    $('bIR').onclick = () => this.toggleIR();
    $('bReport').onclick = () => this.openReport();
    $('bMon').onclick = () => this.toggleMonitor();
    document.querySelectorAll('.qsel button').forEach(b => b.onclick = () => {
      document.querySelectorAll('.qsel button').forEach(x => x.classList.toggle('on', x === b));
      this.setQuality(b.dataset.q);
    });
    // hold buttons (mouse + touch via pointer events)
    document.querySelectorAll('[data-hold]').forEach(b => {
      const k = b.dataset.hold;
      const on = (e) => { e.preventDefault(); b.setPointerCapture && b.setPointerCapture(e.pointerId); this.holding[k] = true; b.classList.add('down'); this.haptic(10); };
      const off = () => { this.holding[k] = false; this.holdLatch[k] = false; b.classList.remove('down'); };
      b.addEventListener('pointerdown', on);
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  setupInput() {
    const keyHold = { KeyR: 'radio', KeyV: 'valve', KeyF: 'light' };
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === 'Escape') { if (!$('report').classList.contains('hidden')) this.closeReport(); else if (this.paused) this.resume(); else this.pause(); return; }
      if (this.paused || (this.phase !== 'night' && this.phase !== 'memorize')) return;
      if (keyHold[e.code]) this.holding[keyHold[e.code]] = true;
      if (/^Digit[1-7]$/.test(e.code)) this.setCam(CAMS[+e.code.slice(5) - 1].id);
      if (e.code === 'Space') { e.preventDefault(); this.toggleMonitor(); }
      if (e.code === 'KeyQ') this.openReport();
      if (e.code === 'KeyI' || e.code === 'KeyN') this.toggleIR();
      if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        if (this.monitorUp) { const i = CAMS.findIndex(c => c.id === this.cam); this.setCam(CAMS[(i + (e.code === 'ArrowRight' ? 1 : CAMS.length - 1)) % CAMS.length].id); }
      }
      if (!$('report').classList.contains('hidden')) {
        const n = +e.key; if (n >= 1 && n <= TYPES.length) this.submitReport(TYPES[n - 1].id);
      }
      if (DEBUG && e.code === 'KeyT') { if (this.phase === 'memorize') this.memoT = 0.5; else this.time = (Math.floor(this.time / HOUR_LEN) + 1) * HOUR_LEN - 2; }
      if (DEBUG && e.code === 'KeyY') this.anomalies.trySpawn();
    });
    addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      if (keyHold[e.code]) { this.holding[keyHold[e.code]] = false; this.holdLatch[keyHold[e.code]] = false; }
    });
    // office view: mouse position pans the head (FNAF-style), touch drag pans
    const el = this.renderer.domElement;
    addEventListener('mousemove', (e) => {
      if (this.isTouch) return;
      this.office.ty = -(e.clientX / innerWidth - 0.5) * 2.3;
      this.office.tp = -(e.clientY / innerHeight - 0.5) * 0.6 - 0.05;
    });
    let drag = null;
    el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const s = 3.2 / Math.max(500, innerWidth);
      this.office.ty = clamp(this.office.ty - (e.clientX - drag.x) * s, -1.25, 1.25);
      this.office.tp = clamp(this.office.tp - (e.clientY - drag.y) * s * 0.6, -0.45, 0.35);
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const end = () => { drag = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    addEventListener('touchstart', () => { if (!this.isTouch) { this.isTouch = true; document.body.classList.add('touch'); } }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
  }

  haptic(p) { try { this.isTouch && navigator.vibrate && navigator.vibrate(p); } catch (e) { /* unsupported */ } }

  // ================================================================ flow
  start() {
    this.audio.start();
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    document.body.classList.add('playing');
    this.enterMobileMode();   // full screen on every device (best effort; landscape lock on phones)
    this.phase = 'memorize'; this.memoT = MEMO_TIME;
    this.setMonitor(true, true);
    this.setCam('living', true);

  }

  enterMobileMode() {
    try {
      const el = document.documentElement;
      const fs = el.requestFullscreen || el.webkitRequestFullscreen;
      const p = fs && fs.call(el, { navigationUI: 'hide' });
      const lock = () => { try { const o = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); o && o.catch && o.catch(() => {}); } catch (e) { /* unsupported */ } };
      if (!this.isTouch) { p && p.catch && p.catch(() => {}); }
      else if (p && p.then) p.then(lock).catch(() => {}); else lock();
    } catch (e) { /* unsupported */ }
    this.requestWake();
  }
  toggleFullscreen() {
    const on = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      if (on) { const ex = document.exitFullscreen || document.webkitExitFullscreen; const p = ex && ex.call(document); p && p.catch && p.catch(() => {}); }
      else this.enterMobileMode();
    } catch (e) { /* unsupported */ }
  }
  requestWake() { try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) { /* unsupported */ } }

  showBanner() {
    const b = $('banner');
    b.classList.remove('hidden'); document.body.classList.add('banner-on');
    b.innerHTML = `<div class="t">ช่วงจำบ้าน — ดูกล้องให้ครบ <b id="memoSeen">0</b>/7</div><div class="n" id="memoT">60</div><button id="memoGo">จำได้แล้ว เริ่มเลย</button>`;
    $('memoGo').onclick = () => { this.memoT = 0; };
  }

  startNight() {
    this.phase = 'night'; this.time = 0;
    $('banner').classList.add('hidden'); document.body.classList.remove('banner-on');
    this.audio.bell(this.world.refs.clock.pos, 1);
    this.toast('🕛 <b>เที่ยงคืน</b>');
  }

  pause() {
    if (this.paused || (this.phase !== 'night' && this.phase !== 'memorize')) return;
    this.paused = true; this.holding = {};
    $('pause').classList.remove('hidden');
    if (this.audio.started) this.audio.ctx.suspend();
  }
  resume() {
    $('pause').classList.add('hidden'); this.paused = false;
    if (this.audio.started) this.audio.ctx.resume();
    if (this.isTouch) this.requestWake();
  }

  // ================================================================ camera / monitor
  get activeCam() { return this.monitorUp ? this.cams[this.cam] : this.officeCam; }
  get signalLost() { return this.father.blackout; }
  viewing(room) { return this.phase === 'night' && this.monitorUp && !this.signalLost && this.cam === room && !this.paused; }
  lookingAtDoor() { return Math.abs(this.office.yaw - 0.15) < 0.4 && this.office.pitch > -0.35; }

  setCam(id, silent) {
    if (!this.monitorUp && !silent) this.setMonitor(true);
    if (this.cam === id && !silent) return;
    if (!$('report').classList.contains('hidden')) this.closeReport();
    this.cam = id;
    this.post.switch = silent ? 0.3 : 1;
    if (!silent) { this.audio.started && this.audio.camSwitch(); this.haptic(6); }
    if (this.phase === 'memorize') this.visited.add(id);
    document.querySelectorAll('.mroom').forEach(m => { m.classList.toggle('cur', m.dataset.room === id); });
    const def = CAMS.find(c => c.id === id);
    $('camName').textContent = `CAM ${CAMS.indexOf(def) + 1} — ${def.name}`;
    $('mapCam').textContent = CAMS.indexOf(def) + 1;
  }

  setMonitor(up, silent) {
    this.monitorUp = up;
    document.body.classList.toggle('office', !up);
    $('bMon').querySelector('.ic').innerHTML = up ? ICON.down : ICON.monitor;
    if (!up) this.closeReport();
    this.post.switch = up ? 0.8 : 0;
    if (!silent && this.audio.started) { this.audio.click(0.3); if (up) this.audio.camSwitch(); }
    this.audio.setMic(up);
  }
  toggleMonitor() { if (this.phase === 'night' || this.phase === 'memorize') this.setMonitor(!this.monitorUp); }

  toggleIR() {
    if (!this.monitorUp) return;
    if (!this.ir && this.irBattery < 8) { this.toast('อินฟราเรดหมดแบต... รอสักครู่', 'bad'); return; }
    this.ir = !this.ir; this.audio.click(0.25);
    $('bIR').classList.toggle('on', this.ir);
  }

  // ================================================================ reports
  openReport() {
    if (this.phase !== 'night' || !this.monitorUp || this.reporting || this.paused) return;
    if (this.signalLost) { this.toast('ไม่มีสัญญาณภาพ', 'bad'); return; }
    $('reportCam').textContent = $('camName').textContent;
    $('report').classList.remove('hidden');
  }
  closeReport() { $('report').classList.add('hidden'); }
  submitReport(type) {
    this.closeReport();
    if (this.reporting) return;
    this.reporting = { room: this.cam, type, t: 0, name: $('camName').textContent };
    $('reporting').classList.remove('hidden');
    $('reportingText').innerHTML = `กำลังส่งรายงาน <b>${TYPES.find(t => t.id === type).name}</b> · ${this.reporting.name}`;
    $('bReport').classList.add('busy');
    this.audio.click(0.3);
  }
  finishReport() {
    const R = this.reporting; this.reporting = null;
    $('reporting').classList.add('hidden'); $('bReport').classList.remove('busy');
    this.stats.reports++;
    let ok = false, label = '';
    if (R.type === 'entity') {
      if (this.grandma.onReport(R.room)) { ok = true; label = 'ยายผิน'; }
      else if (this.boy.onReport(R.room)) { ok = true; label = 'ต้น'; }
    }
    if (!ok) { const a = this.anomalies.report(R.room, R.type); if (a) { ok = true; label = a.name; } }
    if (ok) {
      this.audio.resolved(); this.addSanity(3); this.post.switch = 0.7;
      this.toast(`✓ รายงานสำเร็จ — ${label}`, 'good');
    } else {
      this.stats.wrong++; this.audio.wrong(); this.addSanity(-6);
      this.toast('✕ ไม่พบความผิดปกติประเภทนี้ในกล้องนี้ (สติ −6)', 'bad');
    }
  }

  // ================================================================ messages
  toast(msg, kind = '') {
    const t = $('toast'); t.innerHTML = msg; t.className = 'show ' + kind;
    clearTimeout(this._toastT); this._toastT = setTimeout(() => t.classList.remove('show'), 3200);
  }
  subtitle(msg, dur = 3) {
    const s = $('subtitle'); s.innerHTML = msg; s.classList.add('show');
    clearTimeout(this._subT); this._subT = setTimeout(() => s.classList.remove('show'), dur * 1000);
  }
  hint(id, msg, dur = 9) {
    if (this.hintsShown.has(id)) return;
    this.hintsShown.add(id);
    const h = $('hint'); h.innerHTML = msg; h.classList.add('show');
    clearTimeout(this._hintT); this._hintT = setTimeout(() => h.classList.remove('show'), dur * 1000);
  }
  addSanity(n, cause) {
    this.sanity = clamp(this.sanity + n, 0, 100);
    if (n < -3) this.post.red = Math.min(1, this.post.red + (-n) / 30);
    if (this.sanity <= 0 && this.phase === 'night') this.kill(cause || 'sanity');
  }

  // ================================================================ death / scares
  scare(who, lethal = false) {
    if (this.scareObj) this.scareObj.cam.remove(this.scareObj.group);
    const cam = this.activeCam;
    const m = scareModel(who);
    const off = { grandma: [-1.39, -0.85], boy: [-1.12, -0.6], mother: [-1.97, -0.62], father: [1.28, -0.55] }[who];
    const g = new THREE.Group(); g.add(m);
    m.position.set(0, off[0], 0);
    if (who === 'grandma') m.position.z = -0.35;
    g.position.set(0, 0, -1.4);
    const L = new THREE.PointLight(who === 'mother' ? 0x8fb8ff : 0xffc8a0, 1.6, 2.5, 2); L.position.set(0.15, 0.55, 0.35); g.add(L);
    cam.add(g);
    m.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    this.scareObj = { group: g, t: 0, lethal, z: off[1], cam };
    this.audio.scream(lethal ? 0.9 : 0.6);
    this.haptic(lethal ? [300, 80, 500] : [150, 60, 200]);
    this.post.red = 0.5;
  }

  kill(who) {
    if (this.phase !== 'night') return;
    if (this.god) { console.log('god: prevented death by ' + who); return; }
    this.closeReport(); this.reporting = null; $('reporting').classList.add('hidden');
    this.phase = 'dying'; this.deathBy = who;
    if (who === 'grandma' || who === 'father') { this.setMonitor(false, true); this.office.ty = this.office.yaw = 0; }
    if (who === 'grandma') { this.world.refs.officeDoor.rotation.y = -0.9; this.audio.creak(null, 0.8); }
    if (who === 'house' || who === 'sanity') { this.audio.stinger(0.5); this.audio.scream(0.5); this.dieT = 2.2; this.post.glitch = 3; }
    else { this.scare(who, true); this.dieT = 1.9; }
  }

  gameOver() {
    this.phase = 'dead';
    document.body.classList.remove('playing');
    const d = DEATHS[this.deathBy] || DEATHS.sanity;
    $('endTitle').innerHTML = d.title;
    $('endLine').innerHTML = d.line;
    $('endBody').innerHTML = `<p>คุณรอดมาได้ถึง <b>${this.clockText()}</b></p><p class="tip">💡 ${d.tip}</p>${this.statsHTML()}`;
    $('end').classList.remove('hidden'); $('end').classList.add('dead');
    $('hud').classList.add('hidden');
    if (this.audio.started) this.audio.master.gain.setTargetAtTime(0.25, this.audio.t, 1);
  }

  win() {
    this.phase = 'win'; this.time = END_HOUR * HOUR_LEN;
    document.body.classList.remove('playing');
    this.closeReport(); this.setMonitor(false, true); this.office.ty = 0.9;
    this.father.radio && this.father.radio.kill();
    this.audio.setCrickets(0);
    this.audio.birds(); setTimeout(() => this.audio.birds(), 5000);
    this.audio.bell(this.world.refs.clock.pos, 5);
    for (const e of [this.grandma.stand, this.mother.model, this.boy.eyes, this.boy.model, this.father.peek]) e.visible = false;
    this.winT = 0;
    setTimeout(() => {
      $('endTitle').innerHTML = 'คุณรอดถึงเช้า';
      $('endLine').innerHTML = '';
      $('endBody').innerHTML = STORY.ending + this.statsHTML();
      $('end').classList.remove('hidden'); $('end').classList.add('win');
      $('hud').classList.add('hidden');
    }, 4500);
  }

  statsHTML() {
    return `<div class="stats"><div><span>${this.anomalies.found}</span>รายงานถูก</div><div><span>${this.stats.wrong}</span>รายงานผิด</div><div><span>${this.boy.wins}/${this.boy.rounds}</span>ซ่อนหาชนะ</div><div><span>${Math.round(this.sanity)}</span>สติคงเหลือ</div></div>`;
  }

  clockText() {
    if (this.phase === 'memorize' || this.phase === 'menu') { const m = Math.min(59, Math.floor((MEMO_TIME - this.memoT) / MEMO_TIME * 60)); return `23:${String(m).padStart(2, '0')}`; }
    const mins = Math.floor((this.time / HOUR_LEN) * 60);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }

  // ================================================================ per-frame
  updateClock(dt) {
    if (this.phase === 'memorize') {
      this.memoT -= dt;
      if (this.memoT <= 0) this.startNight();
      return;
    }
    const prev = this.hour;
    this.time += dt;
    this.hourF = this.time / HOUR_LEN;
    this.hour = Math.floor(this.hourF);
    if (this.hour !== prev) {
      if (this.hour >= END_HOUR) { this.win(); return; }
      this.audio.bell(this.world.refs.clock.pos, this.hour);
      this.toast(`🕰️ <b>ตี ${this.hour}</b>`);
      if (this.hour === 1) this.grandma.activate();
      if (this.hour === 2) this.boy.activate();
      if (this.hour === 3) { this.mother.activate(); this.subtitle('ตีสาม... เวลาที่ประตูระหว่างโลกเปิดกว้างที่สุด', 4); }
      if (this.hour === 4) this.subtitle('อีกชั่วโมงเดียว... ทุกอย่างในบ้านเริ่มกระสับกระส่าย', 4);
    }
    const ck = this.world.refs.clock;
    if (ck.reverse) { ck.minHand.rotation.z += dt * 3; ck.hourHand.rotation.z += dt * 0.25; }
    else { const mins = this.hourF * 60; ck.minHand.rotation.z = -(mins % 60) / 60 * Math.PI * 2; ck.hourHand.rotation.z = -((this.hourF % 12) / 12) * Math.PI * 2; }
    ck.pendulum.rotation.z = Math.sin(this.time * Math.PI) * 0.18 * (ck.reverse ? -1 : 1);
    this._tick = (this._tick || 0) + dt;
    if (this._tick >= 1) { this._tick -= 1; this.audio.tick(ck.pos, Math.floor(this.time) % 2 === 0); }
  }

  updateHolds(dt) {
    const H = { radio: 1.2, valve: 1.6 };
    for (const k of ['radio', 'valve']) {
      if (this.holding[k] && !this.holdLatch[k]) {
        this.holdT[k] += dt;
        if (this.holdT[k] >= H[k]) {
          this.holdT[k] = 0; this.holdLatch[k] = true;
          if (k === 'radio') { this.father.retune(); this.audio.click(0.4); }
          else if (!this.mother.closeValve()) this.toast('วาล์วน้ำปิดสนิทอยู่แล้ว');
          else this.audio.click(0.4);
          this.haptic(30);
        }
      } else this.holdT[k] = Math.max(0, this.holdT[k] - dt * 3);
    }
    this.world.refs.panel.wheel.rotation.z += (this.holding.valve ? dt * 4 : 0);
    this.flashOn = !!this.holding.light && !this.monitorUp;
  }

  updateOfficeView(dt) {
    const O = this.office;
    if (this.keys.KeyA) O.ty = clamp(O.ty + dt * 1.6, -1.25, 1.25);
    if (this.keys.KeyD) O.ty = clamp(O.ty - dt * 1.6, -1.25, 1.25);
    O.ty = clamp(O.ty, -1.25, 1.25);
    O.yaw += (O.ty - O.yaw) * Math.min(1, dt * 5);
    O.pitch += (O.tp - O.pitch) * Math.min(1, dt * 5);
    const oc = this.officeCam;
    const breathe = Math.sin(performance.now() / 1700) * 0.006;
    oc.rotation.set(O.pitch + breathe, O.yaw, 0);
    if (this.scareObj && this.scareObj.cam === oc) oc.rotation.z += (Math.random() - 0.5) * 0.05;
    const fl = this.flashlight;
    fl.position.copy(oc.position).add(new THREE.Vector3(0.18, -0.2, 0).applyEuler(oc.rotation));
    fl.target.position.copy(oc.position).add(oc.getWorldDirection(new THREE.Vector3()).multiplyScalar(5));
    fl.intensity = this.flashOn ? (this.father.blackout && Math.random() < 0.3 ? 4 : 22) : 0;
    const du = this.world.dust.material.uniforms;
    du.uLightPos.value.copy(fl.position); du.uLightDir.value.copy(oc.getWorldDirection(new THREE.Vector3())); du.uOn.value = this.flashOn && !this.monitorUp ? 1 : 0;
  }

  updateCams(dt, t) {
    // tiny sensor wobble so the feeds feel alive
    for (const id in this.cams) {
      const c = this.cams[id], u = c.userData;
      c.quaternion.copy(u.base);
      c.rotateY(Math.sin(t * 0.21 + u.sway) * 0.004);
      c.rotateX(Math.sin(t * 0.17 + u.sway * 2) * 0.003);
    }
    if (this.monitorUp && this.phase !== 'menu') this.lastSeen[this.cam] = this.time;
    // IR battery
    if (this.ir && this.monitorUp) { this.irBattery -= dt * (100 / 80); if (this.irBattery <= 0) { this.irBattery = 0; this.ir = false; $('bIR').classList.remove('on'); this.toast('อินฟราเรดแบตหมด', 'bad'); } }
    else this.irBattery = Math.min(100, this.irBattery + dt * (100 / 110));
    // IR illuminator lives at the active camera lens
    const cam = this.activeCam;
    this.irLight.position.copy(cam.position);
    this.irLight.intensity = this.ir && this.monitorUp ? 7 : 0;
    // exactly one point light casts shadows: the room on screen (keeps shader count stable)
    const room = this.monitorUp ? (this.cam === 'yard' ? 'living' : this.cam) : 'office';
    for (const id in this.world.lights) this.world.lights[id].light.castShadow = id === room;
    // CRT on the desk (seen from the office)
    this._crtT = (this._crtT || 0) - dt;
    if (!this.monitorUp && this._crtT <= 0) {
      this._crtT = 0.08;
      const { ctx, canvas, tex } = this.world.refs.crt;
      const W = canvas.width, Hh = canvas.height;
      ctx.fillStyle = this.signalLost ? '#000' : this.post.mother ? '#0a2a4a' : '#0b120f'; ctx.fillRect(0, 0, W, Hh);
      if (!this.signalLost) {
        for (let i = 0; i < 900; i++) { const v = Math.random() * 90; ctx.fillStyle = `rgb(${v},${v + 10},${v})`; ctx.fillRect(Math.random() * W, Math.random() * Hh, 2, 1); }
        ctx.fillStyle = '#d0e8d8'; ctx.font = '16px monospace'; ctx.fillText($('camName').textContent.replace(/[^\x20-\x7E]/g, '').trim(), 10, 22);
        ctx.fillStyle = '#ff3b30'; if (Math.floor(t * 1.6) % 2) { ctx.beginPath(); ctx.arc(W - 18, 16, 5, 0, 7); ctx.fill(); }
      }
      tex.needsUpdate = true;
    }
    this.crtGlow.intensity = this.monitorUp ? 0 : this.signalLost ? 0 : this.post.mother ? 1.4 : 0.7 + Math.random() * 0.1;
    this.crtGlow.color.set(this.post.mother ? 0x5aa0ff : 0x9ab8ff);
    // panel LEDs
    const P = this.world.refs.panel;
    P.ledWarn.material.emissiveIntensity = this.mother.running ? (Math.floor(t * 3) % 2 ? 2.5 : 0) : 0;
  }

  updateSanity(dt) {
    const act = this.anomalies.active;
    let drain = 0;
    for (const a of act) if (a.age > 25) drain += 0.15;
    const threat = this.entities.reduce((s, e) => s + e.fear(), 0);
    if (drain > 0) this.addSanity(-drain * dt, 'sanity');
    else if (threat < 0.1) this.addSanity(0.2 * dt);
    if (act.length >= 4 && !this._warn4) { this._warn4 = true; this.subtitle('ภาพจากกล้องเริ่มบิดเบี้ยว... <b>ความผิดปกติสะสมมากเกินไป!</b>', 3.5); this.audio.stinger(0.25); }
    if (act.length < 4) this._warn4 = false;
    if (act.length >= 5) this.kill('house');
    this.threat = threat;
  }

  updateHUD() {
    $('clockTime').textContent = this.clockText();
    $('clockHour').textContent = this.phase === 'memorize' ? 'ห้าทุ่ม' : this.hour === 0 ? 'เที่ยงคืน' : `ตี ${this.hour}`;
    $('sanityBar').style.width = this.sanity + '%';
    $('sanityBar').classList.toggle('low', this.sanity < 35);
    $('irBar').style.width = this.irBattery + '%';
    const lv = this.father.level;
    const br = $('bRadio');
    br.style.setProperty('--l', lv.toFixed(3));
    br.style.setProperty('--p', (this.holdT.radio / 1.2).toFixed(3));
    br.classList.toggle('warn', lv < 0.35 || this.father.blackout);
    const bv = $('bValve');
    bv.style.setProperty('--p', (this.holdT.valve / 1.6).toFixed(3));
    bv.classList.toggle('alert', this.mother.running);
    $('bLight').classList.toggle('on', !!this.flashOn);
    $('bLight').classList.toggle('warn', this.grandma.state === 'door');
    if (this.reporting) $('reportingBar').style.width = Math.min(100, this.reporting.t / REPORT_TIME * 100) + '%';
    const s = Math.floor(this.time % 60), m = Math.floor(this.time / 60) % 60;
    $('stamp').textContent = this.phase === 'memorize' ? `14/07/2540 ${this.clockText()}:${String(Math.floor(((MEMO_TIME - this.memoT) * 40) % 60)).padStart(2, '0')}` : `15/07/2540 ${this.clockText()}:${String(Math.floor((this.time * 30) % 60)).padStart(2, '0')}`;
    void s; void m;
    if (DEBUG) $('debug').textContent = `pr ${this.pr.toFixed(2)} ao ${this.ao.enabled} | fps ${Math.round(1 / this._dt)} | ${this.anomalies.active.map(a => a.id + '@' + a.room).join(',')} | g ${this.grandma.state}:${this.grandma.room} b ${this.boy.state}${this.boy.spot ? ':' + this.boy.spot.room : ''} m ${this.mother.state} f ${this.father.level.toFixed(2)}`;
  }

  updatePost(dt) {
    const u = this.final.uniforms, P = this.post;
    u.uTime.value = performance.now() / 1000;
    P.red = Math.max(0, P.red - dt * 0.8);
    P.switch = Math.max(0, P.switch - dt * 4);
    P.glitch = Math.max(0, P.glitch - dt * 0.6);
    const insanity = 1 - this.sanity / 100;
    const fear = clamp((this.threat || 0) * 0.7 + insanity * 0.5, 0, 1);
    this.audio.fear = this.phase === 'night' && !this.paused ? fear : 0;
    const cctv = this.monitorUp && this.phase !== 'menu' ? 1 : 0;
    u.uCCTV.value += (cctv - u.uCCTV.value) * Math.min(1, dt * 12);
    u.uIR.value += ((this.ir && cctv ? 1 : 0) - u.uIR.value) * Math.min(1, dt * 10);
    u.uSwitch.value = P.switch;
    u.uSignal.value += ((cctv && this.signalLost ? 1 : 0) - u.uSignal.value) * Math.min(1, dt * 8);
    u.uBlue.value += ((P.mother && cctv ? 1 : 0) - u.uBlue.value) * Math.min(1, dt * 10);
    u.uVig.value = fear;
    u.uDistort.value = Math.max(0, insanity - 0.45) * 1.5 + P.stare * 1.4 + P.glitch + (this.anomalies.active.length >= 4 ? 0.3 : 0);
    u.uRed.value = Math.min(1, P.red * 0.7 + P.stare * 0.35);
    u.uGrain.value = 0.04 + fear * 0.04;
    u.uDawn.value = P.dawn;
    this.audio.started && this.audio.setCrickets(fear > 0.45 ? 0 : 1);
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this._dt = dt;
    const rt = performance.now() / 1000;
    this.adaptPerf(dt);
    const live = (this.phase === 'night' || this.phase === 'memorize') && !this.paused;
    if (live) {
      this.updateClock(dt);
      this.updateHolds(dt);
      if (this.phase === 'night') {
        for (const e of this.entities) e.update(dt, this.time);
        this.anomalies.update(dt);
        this.updateSanity(dt);
        if (this.reporting) { this.reporting.t += dt; if (this.reporting.t >= REPORT_TIME) this.finishReport(); }
      } else {
        this.grandma.update(dt, rt); this.father.update(dt, rt); this.anomalies.update(0);
      }
    } else if (this.phase === 'menu') {
      // title screen: slow drift through the living-room feed
      this.grandma.update(dt, rt);
    } else if (this.phase === 'dying') {
      this.dieT -= dt;
      if (this.dieT <= 0) this.gameOver();
    } else if (this.phase === 'win') {
      this.winT += dt;
      this.post.dawn = Math.min(1, this.winT / 4);
      this.world.moon.color.lerp(new THREE.Color(0xffc890), dt * 0.3);
      this.world.moon.intensity = 1.3 + this.post.dawn * 2.5;
      this.world.hemi.intensity = 0.8 + this.post.dawn * 1.4;
    }
    if (this.scareObj) {
      const S = this.scareObj; S.t += dt;
      S.group.position.z = THREE.MathUtils.lerp(-1.4, S.z, Math.min(1, S.t * 9));
      S.group.position.x = (Math.random() - 0.5) * 0.04; S.group.position.y = (Math.random() - 0.5) * 0.04;
      S.group.rotation.z = (Math.random() - 0.5) * 0.08;
      if (!S.lethal && S.t > 1.1) { S.cam.remove(S.group); this.scareObj = null; }
    }
    this.updateOfficeView(dt);
    this.updateCams(dt, rt);
    const globalDim = this.phase === 'win' ? Math.max(0, 1 - (this.winT || 0) / 3) : 1;
    this.world.update(dt, rt);
    this.world.updateLights(dt, rt, globalDim);
    const cam = this.phase === 'menu' ? this.cams.living : this.activeCam;
    this.renderPass.camera = cam; this.ao.camera = cam;
    if (this.audio.started) {
      this.audio.updateListener(cam);
      if (live) this.audio.ambientTick(dt, this.audio.fear || 0);
    }
    if (this.phase !== 'menu') this.updateHUD();
    if (this.phase === 'menu') this.final.uniforms.uCCTV.value = 1;
    this.updatePost(dt);
    this.composer.render(dt);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try { new Game(); }
  catch (e) {
    console.error(e);
    document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:0;display:grid;place-items:center;color:#eee;background:#000;font:16px sans-serif;padding:24px;text-align:center;z-index:99">ไม่สามารถเริ่มเกมได้ (ต้องใช้เบราว์เซอร์ที่รองรับ WebGL2)<br><small>${e.message}</small></div>`);
  }
});
