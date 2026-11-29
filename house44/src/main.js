// บ้านเลขที่ 44 — game loop, player, camera, post-processing, HUD
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { World, roomAt } from './world.js';
import { AudioEngine } from './audio.js';
import { AnomalyManager } from './anomalies.js';
import { Grandma, Boy, Mother, Father, scareModel } from './entities.js';
import { STORY, NOTES, DEATHS } from './story.js';
import * as TX from './textures.js';
import { TouchControls, detectTouch, adaptText } from './touch.js';

const HOUR_LEN = 120;     // วินาทีจริงต่อ 1 ชั่วโมงในเกม (5 ชม. = 10 นาที)
const END_HOUR = 5;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.06 }, uVig: { value: 0 }, uAberr: { value: 0.3 },
    uTint: { value: 0 }, uRed: { value: 0 }, uDistort: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uDawn: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime,uGrain,uVig,uAberr,uTint,uRed,uDistort,uDark,uFlash,uDawn;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv = vUv;
      uv.x += sin(uv.y*38.0 + uTime*2.7)*0.0025*uDistort + sin(uv.y*7.0 - uTime)*0.004*uDistort;
      uv.y += cos(uv.x*21.0 + uTime*1.9)*0.0015*uDistort;
      vec2 dir = uv - 0.5; float d = length(dir);
      float ab = (uAberr + uDistort*2.0) * 0.006 * d;
      vec3 col = vec3(texture2D(tDiffuse, uv + dir*ab).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - dir*ab).b);
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(vec3(l), col, 0.82 - uTint*0.4);
      col += vec3(-0.006, 0.002, 0.014) * (1.0 - smoothstep(0.0, 0.3, l));
      col = mix(col, vec3(l)*vec3(0.55,0.8,1.25), uTint*0.7);
      col = mix(col, col*vec3(1.5,0.45,0.42) + vec3(0.06,0.0,0.0), uRed);
      col = mix(col, col*vec3(1.15,1.0,0.85) + vec3(0.04,0.03,0.0), uDawn);
      float v = 1.0 - smoothstep(0.3, 0.95, d) * (0.7 + 0.3*uVig);
      v *= 1.0 - smoothstep(0.55, 0.75, d) * uVig * 0.8;
      col *= v;
      float n = hash(uv*vec2(1920.0,1080.0) + fract(uTime*7.13)*100.0);
      col += (n - 0.5) * uGrain;
      // faint scanline flicker
      col *= 0.985 + 0.015*sin(uv.y*900.0 + uTime*40.0);
      col *= (1.0 - uDark);
      col = mix(col, vec3(1.0), uFlash);
      gl_FragColor = vec4(col, 1.0);
    }`
};

class Game {
  constructor() {
    this.state = 'menu';
    this.time = 0; this.hour = 0; this.hourF = 0;
    this.sanity = 100; this.battery = 100;
    this.flashOn = true; this.eyesClosed = false; this.lid = 0;
    this.photoCD = 0; this.flashT = 0;
    this.hintsShown = new Set();
    this.post = { mother: 0, stare: 0, red: 0, flash: 0, dawn: 0 };
    this.keys = {};
    this.stats = { photos: 0, wrong: 0 };

    // renderer
    this.isTouch = detectTouch();
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    // adaptive resolution: start sensible for the device, then follow the real frame rate
    this.maxPR = Math.min(window.devicePixelRatio || 1, this.isTouch ? 1.35 : 1.5);
    this.minPR = 0.6;
    this.pr = DEBUG ? 1 : Math.min(this.maxPR, this.isTouch ? 1.0 : 1.25);
    this.perf = { t: 0, n: 0, cool: 3 };
    r.setPixelRatio(this.pr);
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.25;
    r.outputColorSpace = THREE.SRGBColorSpace;
    $('game').appendChild(r.domElement);

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020306);
    scene.fog = new THREE.FogExp2(0x05070b, 0.06);
    const cam = this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 220);
    cam.rotation.order = 'YXZ';
    scene.add(cam);

    this.world = new World(scene);
    if (this.isTouch) this.world.moon.shadow.mapSize.set(1024, 1024);
    this.audio = new AudioEngine();

    // flashlight
    const fl = this.flash = new THREE.SpotLight(0xfff0d8, 26, 20, 0.44, 0.55, 1.5);
    fl.castShadow = true; fl.shadow.mapSize.set(this.isTouch ? 512 : 1024, this.isTouch ? 512 : 1024); fl.shadow.bias = -0.0006; fl.shadow.normalBias = 0.02;
    fl.shadow.camera.near = 0.1; fl.shadow.camera.far = 20;
    scene.add(fl); scene.add(fl.target);
    this.flashDir = new THREE.Vector3(0, 0, -1);
    // flashlight cookie-ish fill (soft spill light near the player)
    this.spill = new THREE.PointLight(0xffe8d0, 0.6, 3.5, 2); scene.add(this.spill);
    this.photoLight = new THREE.PointLight(0xf0f4ff, 0, 14, 1.4); scene.add(this.photoLight);

    this.player = { pos: new THREE.Vector3(0.4, 1.6, 3.6), yaw: 0, pitch: 0, facing: Math.PI, bob: 0, vel: new THREE.Vector3() };
    this.player.yaw = 0.0;

    this.anomalies = new AnomalyManager(this);
    this.grandma = new Grandma(this);
    this.boy = new Boy(this);
    this.mother = new Mother(this);
    this.father = new Father(this);
    this.entities = [this.grandma, this.boy, this.mother, this.father];

    this.placeNotes();
    this.setupPost();
    this.touch = new TouchControls(this);
    if (this.isTouch) this.touch.enable();
    this.setupInput();
    this.setupUI();

    this.ray = new THREE.Raycaster();
    this.tmp = new THREE.Vector3();
    this.clock = new THREE.Clock();
    addEventListener('resize', () => this.resize());
    this.resize();
    this.loop();
    if (DEBUG) window.__g = this;
  }

  // ------------------------------------------------------------------ setup
  placeNotes() {
    const tex = TX.noteTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, emissive: 0x332a18, emissiveIntensity: 0.25 });
    const defs = [
      ['rules', 1.3, 0.48, 2.0, 0.3], ['ton', -2.1, 0.725, -9.6, 0.2], ['sri', -3.25, 1.222, -5.84, -0.2], ['pin', 4.95, 0.755, -2.3, 0.6]
    ];
    for (const [id, x, y, z, rot] of defs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.27), mat);
      m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, y, z); m.receiveShadow = true;
      this.scene.add(m);
      this.world.addInteract({ pos: new THREE.Vector3(x, y, z), radius: 0.25, range: 2.0, prompt: () => `อ่าน: ${NOTES[id].title}`, onUse: () => this.openNote(id) });
    }
  }

  setupPost() {
    const c = this.composer = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.6, 0.6, 0.9);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    c.addPass(this.final);
  }

  setPR(pr) {
    this.pr = pr;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.resize();
  }

  adaptPerf(dt) {
    const P = this.perf;
    if (this.state !== 'play' || DEBUG) { P.t = 0; P.n = 0; return; }
    P.t += dt; P.n++;
    P.cool -= dt;
    if (P.t < 2) return;
    const fps = P.n / P.t; P.t = 0; P.n = 0;
    if (P.cool > 0) return;
    if (fps < 42 && this.pr > this.minPR + 0.01) { this.setPR(Math.max(this.minPR, this.pr - 0.15)); P.cool = 2.5; if (this.pr <= 0.8) this.bloom.enabled = fps > 30; }
    else if (fps > 58 && this.pr < this.maxPR - 0.01) { this.setPR(Math.min(this.maxPR, this.pr + 0.1)); P.cool = 6; this.bloom.enabled = true; }
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
  }

  setupInput() {
    const el = this.renderer.domElement;
    this.dragMode = false;
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (this.state === 'reading' && (e.code === 'KeyE' || e.code === 'Escape')) { this.closeNote(); return; }
      if (this.state !== 'play') return;
      if (e.code === 'KeyF') this.toggleFlash();
      if (e.code === 'KeyQ') this.takePhoto();
      if (e.code === 'KeyE') this.interactPress();
      if (e.code === 'Space') e.preventDefault();
      if (DEBUG && e.code === 'KeyT') this.time = (Math.floor(this.time / HOUR_LEN) + 1) * HOUR_LEN - 2;
      if (DEBUG && e.code === 'KeyY') this.anomalies.trySpawn();
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; if (e.code === 'KeyE') this.holdT = 0; });
    el.addEventListener('mousedown', (e) => {
      if (this.state !== 'play') return;
      if (e.button === 2) { this.aiming = true; return; }
      if (e.button === 0) {
        if (this.dragMode) { this.dragging = true; this.dragStart = [e.clientX, e.clientY, performance.now()]; }
        else this.takePhoto();
      }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 2) this.aiming = false;
      if (e.button === 0 && this.dragging) {
        this.dragging = false;
        const [x, y, t] = this.dragStart;
        if (Math.hypot(e.clientX - x, e.clientY - y) < 5 && performance.now() - t < 300) this.takePhoto();
      }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (this.state !== 'play' && this.state !== 'dying') return;
      if (this.state === 'dying') return;
      const locked = document.pointerLockElement === el;
      if (!locked && !(this.dragMode && this.dragging)) return;
      const s = (this.aiming ? 0.0012 : 0.0021) * (locked ? 1 : 1.6);
      this.player.yaw -= e.movementX * s;
      this.player.pitch = clamp(this.player.pitch - e.movementY * s, -1.35, 1.35);
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === el;
      if (!locked && this.state === 'play' && !this.dragMode) this.pause();
    });
    // switch to touch controls the first time the screen is touched (e.g. touchscreen laptops)
    addEventListener('touchstart', () => { if (!this.touch.enabled) { this.touch.enable(); this.applyTouchText(); if (document.pointerLockElement) document.exitPointerLock(); } }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause(); });
    document.addEventListener('pointerlockerror', () => { this.dragMode = true; this.toast('โหมดลากเมาส์: ลากเพื่อหันมอง • คลิกสั้นๆ / Q = ถ่ายรูป'); });
  }

  lockPointer() {
    if (this.touch.enabled) return;
    const el = this.renderer.domElement;
    try {
      const p = el.requestPointerLock && el.requestPointerLock();
      if (p && p.catch) p.catch(() => { this.dragMode = true; });
    } catch (e) { this.dragMode = true; }
  }

  setupUI() {
    $('title').textContent = STORY.title;
    $('chapter').textContent = STORY.chapter;
    $('intro').innerHTML = STORY.intro.replace(/\n/g, '<br>');
    $('rules').innerHTML = STORY.rules.map(r => `<li>${r}</li>`).join('');
    $('start').onclick = () => this.start();
    $('resume').onclick = () => this.resume();
    $('restart').onclick = () => location.reload();
    $('noteClose').onclick = () => this.closeNote();
    $('rotateOk').onclick = () => document.body.classList.add('portrait-ok');
    if (this.touch.enabled) this.applyTouchText();
  }

  applyTouchText() {
    $('rules').innerHTML = STORY.rules.map(r => `<li>${adaptText(r)}</li>`).join('');
  }

  T(msg) { return this.touch && this.touch.enabled ? adaptText(msg) : msg; }

  enterMobileMode() {
    // best effort: fullscreen + landscape + keep the screen awake (each may be refused)
    try {
      const el = document.documentElement;
      const fs = el.requestFullscreen || el.webkitRequestFullscreen;
      const p = fs && fs.call(el, { navigationUI: 'hide' });
      const lock = () => { try { const o = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); o && o.catch && o.catch(() => {}); } catch (e) { /* unsupported */ } };
      if (p && p.then) p.then(lock).catch(() => {}); else lock();
    } catch (e) { /* unsupported */ }
    this.requestWake();
  }

  requestWake() {
    try { navigator.wakeLock && navigator.wakeLock.request('screen').then(w => { this.wake = w; }).catch(() => {}); } catch (e) { /* unsupported */ }
  }

  // ------------------------------------------------------------------ flow
  start() {
    this.audio.start();
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    this.state = 'play';
    document.body.classList.add('playing');
    if (this.touch.enabled) this.enterMobileMode(); else this.lockPointer();
    this.player.yaw = 0; this.player.pitch = -0.05;
    this.audio.bell(this.world.refs.clock.pos, 1);
    setTimeout(() => this.hint('start', this.touch.enabled
      ? 'เที่ยงคืนแล้ว... <b>จำหน้าตาของในบ้านไว้ให้ดี</b> ถ้ามีอะไรเปลี่ยนไป ให้<b>ถ่ายรูป</b> (ปุ่ม 📷)<br>นิ้วซ้าย = เดิน (ดันสุดหรือกด 🏃 = วิ่ง) • ลากจอขวา = หันมอง • ✋ ใช้งาน • 👁 ค้าง = หลับตา'
      : 'เที่ยงคืนแล้ว... <b>จำหน้าตาของในบ้านไว้ให้ดี</b> ถ้ามีอะไรเปลี่ยนไป ให้<b>ถ่ายรูป</b> (คลิกซ้าย / Q)<br>WASD เดิน • Shift วิ่ง • F ไฟฉาย • E ใช้งาน • คลิกขวาค้าง = เล็งกล้อง'), 1500);
    setTimeout(() => this.hint('radio', 'เสียงเพลงจาก<b>วิทยุ</b>มุมห้อง... ห้ามให้มันเงียบ (ค้าง E ที่วิทยุเพื่อหมุนคลื่น)<br>อ่าน<b>กฎการเฝ้าบ้าน</b>ได้ที่โต๊ะกลาง'), 12000);
  }

  pause() { if (this.state !== 'play') return; this.state = 'paused'; this.touch.reset(); this.keys = {}; $('pause').classList.remove('hidden'); if (this.audio.started) this.audio.ctx.suspend(); }
  resume() { $('pause').classList.add('hidden'); this.state = 'play'; if (this.audio.started) this.audio.ctx.resume(); this.lockPointer(); if (this.touch.enabled) this.requestWake(); }

  openNote(id) {
    this.state = 'reading';
    $('noteTitle').innerHTML = NOTES[id].title;
    $('noteBody').innerHTML = this.T(NOTES[id].body());
    $('note').classList.remove('hidden');
    this.audio.click(0.2);
  }
  closeNote() { $('note').classList.add('hidden'); this.state = 'play'; if (document.pointerLockElement !== this.renderer.domElement && !this.dragMode) this.lockPointer(); }

  // ------------------------------------------------------------------ helpers used by entities
  blocked(x, z, r) {
    for (const c of this.world.colliders) {
      if (!c.active) continue;
      const cx = clamp(x, c.minX, c.maxX), cz = clamp(z, c.minZ, c.maxZ);
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true;
    }
    return false;
  }

  hasLOS(from, to) {
    const dir = this.tmp.subVectors(to, from);
    const dist = dir.length();
    this.ray.set(from, dir.normalize());
    this.ray.far = dist;
    const hit = this.ray.intersectObjects(this.world.occluders, false);
    return !hit.length || hit[0].distance > dist - 0.15;
  }

  isVisible(pos, cosT, los = true) {
    const cp = this.camera.position;
    const d = new THREE.Vector3().subVectors(pos, cp);
    const dist = d.length();
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    if (d.normalize().dot(fwd) < cosT) return false;
    if (this.eyesClosed) return false;
    return !los || this.hasLOS(cp, pos) || dist < 0.6;
  }

  viewScore(pos, maxDist) {
    const cp = this.camera.position;
    if (cp.distanceTo(pos) > maxDist) return 0;
    const p = pos.clone().project(this.camera);
    if (p.z > 1 || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) return 0;
    if (!this.hasLOS(cp, pos)) return 0;
    return 1 - 0.55 * Math.hypot(p.x, p.y);
  }

  addSanity(n, cause) {
    this.sanity = clamp(this.sanity + n, 0, 100);
    if (n < 0) this.post.red = Math.min(1, this.post.red + (-n) / 30);
    if (this.sanity <= 0 && this.state === 'play') this.kill(cause || 'sanity');
  }

  // ------------------------------------------------------------------ UI messages
  toast(msg) {
    const t = $('toast'); t.innerHTML = this.T(msg); t.classList.add('show');
    clearTimeout(this._toastT); this._toastT = setTimeout(() => t.classList.remove('show'), 3200);
  }
  subtitle(msg, dur = 3) {
    const s = $('subtitle'); s.innerHTML = this.T(msg); s.classList.add('show');
    clearTimeout(this._subT); this._subT = setTimeout(() => s.classList.remove('show'), dur * 1000);
  }
  hint(id, msg) {
    if (this.hintsShown.has(id)) return;
    this.hintsShown.add(id);
    const h = $('hint'); h.innerHTML = this.T(msg); h.classList.add('show');
    clearTimeout(this._hintT); this._hintT = setTimeout(() => h.classList.remove('show'), 9000);
  }

  // ------------------------------------------------------------------ actions
  toggleFlash() {
    if (this.battery <= 0.5 && !this.flashOn) { this.toast('ถ่านไฟฉายหมด... รอให้ชาร์จสักพัก'); return; }
    this.flashOn = !this.flashOn; this.audio.click(0.3);
  }

  takePhoto() {
    if (this.state !== 'play' || this.eyesClosed) return;
    if (this.photoCD > 0) { this.toast('แฟลชกำลังชาร์จ...'); return; }
    this.photoCD = 2.4; this.flashT = 0.18; this.stats.photos++;
    this.audio.shutter();
    this.touch.haptic(25);
    $('shot').classList.remove('show'); void $('shot').offsetWidth; $('shot').classList.add('show');
    setTimeout(() => {
      if (this.grandma.onPhoto()) { this.audio.resolved(); return; }
      const a = this.anomalies.photograph();
      if (a) { this.audio.resolved(); this.toast(`📷 บันทึกความผิดปกติ: <b>${a.name}</b>`); this.addSanity(4); this.post.glitch = 0.6; }
      else { this.audio.wrong(); this.stats.wrong++; this.addSanity(-5); this.toast('ไม่พบความผิดปกติในภาพ... (สติ -5)'); }
    }, 120);
  }

  interactPress() {
    const it = this.focus;
    if (!it) return;
    if (it.hold) { this.holdT = 0.0001; return; }
    it.onUse(this);
  }

  // ------------------------------------------------------------------ death / scare
  scare(who, lethal = false) {
    if (this.scareObj) this.camera.remove(this.scareObj.group);
    const m = scareModel(who);
    const off = { grandma: [-1.39, -0.85], boy: [-1.12, -0.55], mother: [-1.97, -0.6], father: [1.28, -0.5] }[who];
    const g = new THREE.Group(); g.add(m);
    m.position.set(0, off[0], 0);
    if (who === 'grandma') m.position.z = -0.35;
    g.position.set(0, 0, -1.4);
    const L = new THREE.PointLight(who === 'mother' ? 0x8fb8ff : 0xffc8a0, 1.4, 2.5, 2); L.position.set(0.15, 0.55, 0.35); g.add(L);
    this.camera.add(g);
    m.traverse(o => { if (o.isMesh) { o.frustumCulled = false; } });
    this.scareObj = { group: g, t: 0, lethal, z: off[1] };
    this.audio.scream(lethal ? 0.9 : 0.6);
    this.touch.haptic(lethal ? [300, 80, 500] : [150, 60, 200]);
    this.post.red = 0.5;
  }

  kill(who) {
    if (this.state !== 'play' && this.state !== 'reading') return;
    if (this.god) { console.log('god: prevented death by ' + who); return; }
    $('note').classList.add('hidden');
    this.state = 'dying'; this.deathBy = who;
    this.eyesClosed = false; this.lid = 0;
    if (who === 'house' || who === 'sanity') { this.audio.stinger(0.5); this.audio.scream(0.5); this.dieT = 2.2; this.post.distortBoost = 3; }
    else { this.scare(who, true); this.dieT = 1.9; }
  }

  gameOver() {
    this.state = 'dead';
    document.body.classList.remove('playing'); this.touch.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    const d = DEATHS[this.deathBy] || DEATHS.sanity;
    $('endTitle').innerHTML = d.title;
    $('endLine').innerHTML = d.line;
    $('endBody').innerHTML = `<p>คุณรอดมาได้ถึง <b>${this.clockText()}</b></p><p class="tip">💡 ${this.T(d.tip)}</p>${this.statsHTML()}`;
    $('end').classList.remove('hidden'); $('end').classList.add('dead');
    $('hud').classList.add('hidden');
    if (this.audio.started) this.audio.master.gain.setTargetAtTime(0.25, this.audio.t, 1);
  }

  win() {
    this.state = 'win';
    document.body.classList.remove('playing'); this.touch.reset();
    this.time = END_HOUR * HOUR_LEN;
    if (document.pointerLockElement) document.exitPointerLock();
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
    const a = this.anomalies;
    return `<div class="stats"><div><span>${a.found}</span>ความผิดปกติที่จับได้</div><div><span>${this.boy.wins}/${this.boy.rounds}</span>ซ่อนหาชนะ</div><div><span>${this.grandma.hunts}</span>ครั้งที่ยายลุก</div><div><span>${Math.round(this.sanity)}</span>สติคงเหลือ</div></div>`;
  }

  clockText() {
    const mins = Math.floor((this.time / HOUR_LEN) * 60);
    const h = Math.floor(mins / 60), m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  // ------------------------------------------------------------------ update
  updatePlayer(dt) {
    const P = this.player, k = this.keys;
    const closing = k.Space && this.state === 'play';
    this.lid = clamp(this.lid + (closing ? dt * 7 : -dt * 5), 0, 1);
    this.eyesClosed = this.lid > 0.85;
    if (this.eyesClosed) this.addSanity(-0.8 * dt);

    let mx = 0, mz = 0;
    if (!closing) {
      if (k.KeyW || k.ArrowUp) mz -= 1;
      if (k.KeyS || k.ArrowDown) mz += 1;
      if (k.KeyA || k.ArrowLeft) mx -= 1;
      if (k.KeyD || k.ArrowRight) mx += 1;
    }
    let run = k.ShiftLeft || k.ShiftRight;
    let amount = 1;
    const tm = this.touch.move;
    if (!closing && tm.mag > 0.02 && !mx && !mz) {
      mx = tm.x; mz = tm.z; amount = Math.min(1, tm.mag);
      if (tm.mag > 1.2 || (this.touch.runLock && tm.mag > 0.5)) run = true;
    }
    const speed = this.aiming ? 1.2 : run ? 3.5 : 2.0;
    const len = Math.hypot(mx, mz);
    const target = new THREE.Vector3();
    if (len > 0) {
      const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
      const v = speed * amount / len;
      target.set((mx * cy + mz * sy) * v, 0, (-mx * sy + mz * cy) * v);
    }
    P.vel.lerp(target, Math.min(1, dt * 9));
    const pos = P.pos;
    pos.x += P.vel.x * dt; pos.z += P.vel.z * dt;
    // collision (two passes)
    for (let pass = 0; pass < 2; pass++) for (const c of this.world.colliders) {
      if (!c.active) continue;
      const r = 0.3;
      const cx = clamp(pos.x, c.minX, c.maxX), cz = clamp(pos.z, c.minZ, c.maxZ);
      const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-9) { const d = Math.sqrt(d2); pos.x += dx / d * (r - d); pos.z += dz / d * (r - d); }
        else {
          const pens = [pos.x - c.minX, c.maxX - pos.x, pos.z - c.minZ, c.maxZ - pos.z];
          const i = pens.indexOf(Math.min(...pens));
          if (i === 0) pos.x = c.minX - r; else if (i === 1) pos.x = c.maxX + r; else if (i === 2) pos.z = c.minZ - r; else pos.z = c.maxZ + r;
        }
      }
    }
    const sp = Math.hypot(P.vel.x, P.vel.z);
    const prevBob = P.bob;
    P.bob += sp * dt * (run ? 2.4 : 2.9);
    if (Math.floor(prevBob / Math.PI) !== Math.floor(P.bob / Math.PI) && sp > 0.5) this.audio.started && this.audio.footstep(run ? 0.3 : 0.18, run);
    const bobY = Math.sin(P.bob * 2) * 0.035 * Math.min(1, sp / 2);
    const bobX = Math.cos(P.bob) * 0.02 * Math.min(1, sp / 2);
    const cam = this.camera;
    cam.position.set(pos.x, 1.6 + bobY, pos.z);
    cam.rotation.set(P.pitch, P.yaw, bobX * 0.4);
    cam.translateX(bobX);
    const f = cam.getWorldDirection(this.tmp);
    P.facing = Math.atan2(f.x, f.z);
    // zoom when aiming
    const fov = this.aiming ? 52 : 72;
    if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 10); cam.updateProjectionMatrix(); }
  }

  updateInteract(dt) {
    const cam = this.camera.position;
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    let best = null, bestDot = -1;
    for (const it of this.world.interactables) {
      if (!it.enabled()) continue;
      const d = new THREE.Vector3().subVectors(it.pos, cam);
      const dist = d.length();
      if (dist > (it.range || 2.2)) continue;
      const dot = d.normalize().dot(fwd);
      const need = Math.cos(Math.atan2(it.radius || 0.4, dist) + 0.1);
      if (dot < need || dot < bestDot) continue;
      if (!this.hasLOS(cam, it.pos) && dist > 0.8) continue;
      best = it; bestDot = dot;
    }
    this.focus = best;
    const pr = $('prompt');
    if (best && this.state === 'play' && !this.eyesClosed) {
      let txt = this.touch.enabled ? `✋ ${adaptText(best.prompt())}` : `<kbd>E</kbd> ${best.prompt()}`;
      if (best.hold && this.holdT > 0) {
        this.holdT += dt;
        txt += ` <span class="bar"><i style="width:${Math.min(100, this.holdT / best.hold * 100)}%"></i></span>`;
        if (this.holdT >= best.hold) { this.holdT = 0; best.onUse(this); }
        if (!this.keys.KeyE) this.holdT = 0;
      }
      pr.innerHTML = txt; pr.classList.add('show');
    } else { pr.classList.remove('show'); this.holdT = 0; }
  }

  updateFlashlight(dt) {
    const cam = this.camera;
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    this.flashDir.lerp(fwd, Math.min(1, dt * 14)).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, cam.up).normalize();
    const p = cam.position.clone().addScaledVector(right, 0.18).add(new THREE.Vector3(0, -0.15, 0));
    this.flash.position.copy(p);
    this.flash.target.position.copy(p).addScaledVector(this.flashDir, 5);
    if (this.state === 'play') {
      if (this.flashOn) { this.battery -= dt * (100 / 330); if (this.battery <= 0) { this.battery = 0; this.flashOn = false; this.toast('ไฟฉายดับ! ถ่านหมด...'); } }
      else this.battery = Math.min(100, this.battery + dt * (100 / 160));
    }
    let I = this.flashOn ? 26 : 0;
    if (this.scareObj) I = 2 + Math.random() * 4;
    if (this.flashOn && this.battery < 15 && Math.random() < 0.15) I *= Math.random() * 0.5;
    if (this.flashOn && (this.mother.state === 'manifest' || this.father.state === 'down') && Math.random() < 0.25) I *= Math.random();
    this.flash.intensity = I;
    this.spill.position.copy(cam.position).addScaledVector(fwd, 0.6);
    this.spill.intensity = this.flashOn ? 0.5 : 0.08;
    const du = this.world.dust.material.uniforms;
    du.uLightPos.value.copy(p); du.uLightDir.value.copy(this.flashDir); du.uOn.value = this.flashOn ? 1 : 0;
    // photo flash
    if (this.flashT > 0) { this.flashT -= dt; this.photoLight.position.copy(cam.position); this.photoLight.intensity = 80 * Math.max(0, this.flashT / 0.18); }
    else this.photoLight.intensity = 0;
    this.photoCD = Math.max(0, this.photoCD - dt);
  }

  updateClock(dt) {
    const prevHour = this.hour;
    this.time += dt;
    this.hourF = this.time / HOUR_LEN;
    this.hour = Math.floor(this.hourF);
    if (this.hour !== prevHour) {
      if (this.hour >= END_HOUR) { this.win(); return; }
      this.audio.bell(this.world.refs.clock.pos, this.hour);
      this.toast(`🕰️ <b>ตี ${this.hour}</b>`);
      if (this.hour === 1) this.grandma.activate();
      if (this.hour === 2) this.boy.activate();
      if (this.hour === 3) { this.mother.activate(); this.subtitle('ตีสาม... เวลาที่ประตูระหว่างโลกเปิดกว้างที่สุด', 4); }
      if (this.hour === 4) this.subtitle('อีกชั่วโมงเดียว... ทุกอย่างในบ้านเริ่มกระสับกระส่าย', 4);
    }
    // grandfather clock hands
    const ck = this.world.refs.clock;
    if (ck.reverse) { ck.minHand.rotation.z += dt * 3; ck.hourHand.rotation.z += dt * 0.25; }
    else {
      const mins = this.hourF * 60;
      ck.minHand.rotation.z = -(mins % 60) / 60 * Math.PI * 2;
      ck.hourHand.rotation.z = -((this.hourF % 12) / 12) * Math.PI * 2;
    }
    ck.pendulum.rotation.z = Math.sin(this.time * Math.PI) * 0.18 * (ck.reverse ? -1 : 1);
    this._tick = (this._tick || 0) + dt;
    if (this._tick >= 1) { this._tick -= 1; this.audio.tick(ck.pos, Math.floor(this.time) % 2 === 0); }
  }

  updateSanity(dt) {
    const act = this.anomalies.active;
    let drain = 0;
    for (const a of act) if (a.age > 20) drain += 0.16;
    const threat = this.entities.reduce((s, e) => s + e.fear(), 0);
    if (drain > 0) this.addSanity(-drain * dt, 'sanity');
    else if (threat < 0.1) this.addSanity(0.22 * dt);
    if (act.length >= 4 && !this._warn4) { this._warn4 = true; this.subtitle('บ้านเริ่มบิดเบี้ยว... <b>ความผิดปกติสะสมมากเกินไป!</b>', 3.5); this.audio.stinger(0.25); }
    if (act.length < 4) this._warn4 = false;
    if (act.length >= 5) this.kill('house');
    this.threat = threat;
  }

  updateHUD() {
    $('clockTime').textContent = this.clockText();
    $('clockHour').textContent = this.hour === 0 ? 'เที่ยงคืน' : `ตี ${this.hour}`;
    $('sanityBar').style.width = this.sanity + '%';
    $('sanityBar').classList.toggle('low', this.sanity < 35);
    $('batteryBar').style.width = this.battery + '%';
    $('batteryBar').classList.toggle('low', this.battery < 20);
    $('camReady').classList.toggle('ready', this.photoCD <= 0);
    const lv = this.father.level;
    const near = this.player.pos.distanceTo(this.father.radioPos) < 3;
    $('radio').classList.toggle('show', lv < 0.5 || near);
    $('radio').classList.toggle('warn', lv < 0.3);
    $('radioBar').style.width = (lv * 100) + '%';
    const b = this.boy;
    $('seek').classList.toggle('show', b.state === 'round');
    if (b.state === 'round') $('seekTime').textContent = Math.ceil(b.roundTime);
    $('viewfinder').classList.toggle('show', !!this.aiming && this.state === 'play');
    $('lids').style.opacity = this.lid;
    const pr = this.playerRoom;
    $('room').textContent = pr ? pr.name : '';
    this.touch.update();
    if (DEBUG) $('debug').textContent = `pr ${this.pr.toFixed(2)} fps ${Math.round(1 / this._dt)} | anomalies ${this.anomalies.active.map(a => a.id).join(',')} | grandma ${this.grandma.state}:${this.grandma.step} boy ${this.boy.state} mother ${this.mother.state} father ${this.father.level.toFixed(2)} ${this.father.state} | ${this.player.pos.x.toFixed(1)},${this.player.pos.z.toFixed(1)}`;
  }

  updatePost(dt) {
    const u = this.final.uniforms;
    const P = this.post;
    u.uTime.value = this.time + performance.now() / 1000;
    P.red = Math.max(0, P.red - dt * 0.8);
    P.glitch = Math.max(0, (P.glitch || 0) - dt);
    P.distortBoost = Math.max(0, (P.distortBoost || 0) - dt * 0.5);
    const insanity = 1 - this.sanity / 100;
    const fear = clamp((this.threat || 0) * 0.7 + insanity * 0.5, 0, 1);
    this.audio.fear = this.state === 'play' ? fear : 0;
    u.uVig.value = fear;
    u.uDistort.value = Math.max(0, insanity - 0.4) * 1.6 + P.stare * 1.5 + P.glitch + P.distortBoost + (this.anomalies.active.length >= 4 ? 0.3 : 0);
    u.uAberr.value = 0.3 + fear * 0.8;
    u.uTint.value += ((P.mother ? 1 : 0) - u.uTint.value) * Math.min(1, dt * 3);
    u.uRed.value = Math.min(1, P.red * 0.7 + P.stare * 0.4);
    u.uGrain.value = 0.055 + fear * 0.05;
    u.uDark.value = this.state === 'dead' ? 0.4 : this.lid * 0.97;
    u.uFlash.value = Math.max(0, this.flashT / 0.18) * 0.85;
    u.uDawn.value = P.dawn;
    this.audio.started && this.audio.setCrickets(fear > 0.45 ? 0 : 1);
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this._dt = dt;
    const rt = performance.now() / 1000;
    this.adaptPerf(this.clock.elapsedTime ? dt : 0);
    if (this.state === 'play' || this.state === 'reading') {
      this.updateClock(dt);
      if (this.state === 'play') this.updatePlayer(dt);
      this.playerRoom = roomAt(this.player.pos.x, this.player.pos.z);
      if (this.state === 'play' || this.state === 'reading') {
        for (const e of this.entities) e.update(dt, this.time);
        this.anomalies.update(dt);
        this.updateSanity(dt);
      }
      this.updateInteract(dt);
    } else if (this.state === 'menu') {
      const cam = this.camera;
      cam.position.set(0.6 + Math.sin(rt * 0.1) * 0.3, 1.55, 4.2);
      cam.rotation.set(-0.06 + Math.sin(rt * 0.23) * 0.02, -0.35 + Math.sin(rt * 0.07) * 0.25, 0);
      this.grandma.update(dt, rt);
    } else if (this.state === 'dying') {
      this.dieT -= dt;
      if (this.dieT <= 0) this.gameOver();
    } else if (this.state === 'win') {
      this.winT += dt;
      this.post.dawn = Math.min(1, this.winT / 4);
      this.world.moon.color.lerp(new THREE.Color(0xffc890), dt * 0.3);
      this.world.moon.intensity = 1.3 + this.post.dawn * 2.5;
      this.world.hemi.intensity = 0.55 + this.post.dawn * 1.4;
      this.scene.fog.color.lerp(new THREE.Color(0x3a3a40), dt * 0.3);
    }
    // jumpscare animation
    if (this.scareObj) {
      const S = this.scareObj; S.t += dt;
      S.group.position.z = THREE.MathUtils.lerp(-1.4, S.z, Math.min(1, S.t * 9));
      S.group.position.x = (Math.random() - 0.5) * 0.04; S.group.position.y = (Math.random() - 0.5) * 0.04;
      S.group.rotation.z = (Math.random() - 0.5) * 0.08;
      this.camera.rotation.z += (Math.random() - 0.5) * 0.05;
      if (!S.lethal && S.t > 1.0) { this.camera.remove(S.group); this.scareObj = null; }
    }
    const globalDim = this.state === 'win' ? Math.max(0, 1 - (this.winT || 0) / 3) : 1;
    this.world.update(dt, rt);
    this.world.updateLights(dt, rt, globalDim);
    this.updateFlashlight(dt);
    if (this.audio.started) {
      this.audio.updateListener(this.camera);
      if (this.state === 'play' || this.state === 'reading') this.audio.ambientTick(dt, this.audio.fear || 0);
    }
    if (this.state !== 'menu') this.updateHUD();
    this.updatePost(dt);
    this.composer.render(dt);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try { new Game(); }
  catch (e) {
    console.error(e);
    document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:0;display:grid;place-items:center;color:#eee;background:#000;font:16px sans-serif;padding:24px;text-align:center">ไม่สามารถเริ่มเกมได้ (ต้องใช้เบราว์เซอร์ที่รองรับ WebGL)<br><small>${e.message}</small></div>`);
  }
});
