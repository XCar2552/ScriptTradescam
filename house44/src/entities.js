// Entities — ผี 4 ตน แต่ละตนมีกลไก วิธีรับมือ และจังหวะการโผล่ต่างกัน
import * as THREE from 'three';
import { makeGrandma, makeBoy, makeEyes, makeMother, makeFather, makeFatherPeek } from './models.js';
import { roomAt } from './world.js';

const V = () => new THREE.Vector3();
const rnd = (a, b) => a + Math.random() * (b - a);

// หาตำแหน่งที่ยืนได้ในบ้าน (ไม่ชนเฟอร์นิเจอร์) ใกล้มุม/ระยะที่ต้องการ
export function findSpot(game, baseAngle, spread, dist, needLOS = true, avoidView = false) {
  const p = game.player.pos;
  for (let i = 0; i < 40; i++) {
    const a = baseAngle + rnd(-spread, spread);
    const d = dist * rnd(0.85, 1.15);
    const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
    if (!roomAt(x, z)) continue;
    if (game.blocked(x, z, 0.35)) continue;
    const head = new THREE.Vector3(x, 1.4, z);
    if (needLOS && !game.hasLOS(game.camera.position, head)) continue;
    if (avoidView && game.isVisible(head, 0.6, false)) continue;
    return new THREE.Vector3(x, 0, z);
  }
  return null;
}

// ======================= ยายผิน =======================
// ห้ามละสายตา — เดินเข้าหาเฉพาะตอนที่ไม่มีใครมอง / ถ่ายรูปเพื่อส่งกลับเก้าอี้
export class Grandma {
  constructor(game) {
    this.g = game;
    const w = game.world;
    this.chair = w.refs.rockingChair;
    this.seated = makeGrandma(true);
    this.seated.position.set(0, 0, 0.02);
    this.chair.userData.rocker.add(this.seated);
    this.stand = makeGrandma(false);
    this.stand.visible = false;
    game.scene.add(this.stand);
    this.state = 'chair';
    this.timer = 999;
    this.step = 0;
    this.stepTimer = 0;
    this.dists = [7.5, 5.5, 3.8, 2.4, 1.3];
    this.creak = null;
    this.chairPos = new THREE.Vector3(-3.0, 0.4, 4.9);
    this.hunts = 0;
    this.seen = 0;
  }
  activate() {
    if (this.active) return;
    this.active = true;
    this.timer = rnd(14, 22);
  }
  get headPos() { return this.stand.position.clone().setY(1.3); }
  update(dt, t) {
    const g = this.g;
    if (!this.creak && g.audio.started) this.creak = g.audio.rockingChair(this.chairPos);
    if (this.state === 'chair') {
      this.chair.userData.rocker.rotation.x = Math.sin(t * 2.2) * 0.1;
      this.creak && (this.creak.on = true, this.creak.update(dt));
      if (this.active) {
        this.timer -= dt;
        if (this.timer <= 0) this.startHunt();
      }
    } else if (this.state === 'hunt') {
      this.chair.userData.rocker.rotation.x *= 0.98;
      const visible = this.stand.visible && g.isVisible(this.headPos, Math.cos(0.5));
      // head always tracks the player
      const cp = g.camera.position;
      this.stand.lookAt(cp.x, 0, cp.z);
      if (visible) {
        this.seen += dt;
        if (this.seen > 0.3 && !this._seenHint) { this._seenHint = true; g.hint('grandma_seen', 'ยายหยุดนิ่งเมื่อคุณมอง... <b>ถ่ายรูปท่าน (คลิกซ้าย / Q)</b> เพื่อส่งท่านกลับเก้าอี้'); }
        this.stepTimer = Math.max(this.stepTimer, 1.2);
      } else {
        this.stepTimer -= dt;
        if (this.stepTimer <= 0) this.advance();
      }
    } else if (this.state === 'cooldown') {
      this.timer -= dt;
      this.chair.userData.rocker.rotation.x = Math.sin(t * 2.2) * 0.1;
      this.creak && this.creak.update(dt);
      if (this.timer <= 0) { this.state = 'chair'; this.timer = this.nextDelay(); }
    }
  }
  nextDelay() { const h = this.g.hourF; return Math.max(16, rnd(34, 50) - h * 5); }
  interval() { const h = this.g.hourF; return Math.max(3.2, 6.8 - h * 0.75); }
  startHunt() {
    const g = this.g;
    this.state = 'hunt'; this.step = 0; this.hunts++;
    this.seated.visible = false;
    if (this.creak) this.creak.on = false;
    this.stand.visible = false;
    this.stepTimer = 2.5;
    g.audio.creak(this.chairPos, 0.5);
    g.hint('grandma', 'เสียงเก้าอี้โยก... <b>หยุดลง</b> ยายผินลุกจากเก้าอี้แล้ว — ท่านจะเข้าใกล้เมื่อคุณ<b>ไม่ได้มอง</b>');
  }
  advance() {
    const g = this.g;
    if (this.step >= this.dists.length) { g.kill('grandma'); this.state = 'done'; return; }
    const d = this.dists[this.step];
    const back = g.player.facing + Math.PI;
    // behind the player, outside of view
    // she must always be reachable by sight (LOS), otherwise the player could not counter her
    const spot = findSpot(g, back, 1.0, d, true, true) || findSpot(g, back, Math.PI, d, true, true)
      || findSpot(g, back, Math.PI, d * 0.7, true, true) || findSpot(g, back, Math.PI, Math.max(1.6, d * 0.5), true, true);
    if (!spot) { this.stepTimer = 1.5; return; }
    this.stand.position.copy(spot);
    this.stand.visible = true;
    this.step++;
    this.stepTimer = this.interval();
    const whisperPos = this.headPos;
    g.audio.whisper(whisperPos, 1.3, 0.25 + this.step * 0.08);
    g.audio.creak(this.stand.position.clone().setY(0.1), 0.25);
    if (this.step >= 3) g.subtitle('ยาย: "หลาน... หันมาให้ยายเห็นหน้าหน่อย..."', 2.5);
  }
  onPhoto() {
    if (this.state !== 'hunt' || !this.stand.visible) return false;
    const sc = this.g.viewScore(this.headPos, 12);
    if (sc < 0.45) return false;
    this.banish();
    return true;
  }
  banish() {
    const g = this.g;
    this.stand.visible = false;
    this.seated.visible = true;
    this.state = 'cooldown';
    this.timer = this.nextDelay() * 0.6;
    g.audio.whisper(this.chairPos, 1.0, 0.2);
    g.toast('ยายผินกลับไปนั่งที่เก้าอี้โยกแล้ว...');
  }
  fear() { return this.state === 'hunt' ? 0.25 + this.step * 0.12 : 0; }
  reset() { this.stand.visible = false; this.seated.visible = true; this.state = 'chair'; }
}

// ======================= เด็กชายต้น =======================
// ซ่อนหา — ฟังเสียงหัวเราะแล้วไปหาให้เจอก่อนหมดเวลา
export class Boy {
  constructor(game) {
    this.g = game;
    this.spots = game.world.hidingSpots;
    this.eyes = makeEyes(); this.eyes.visible = false; game.scene.add(this.eyes);
    this.model = makeBoy(); this.model.visible = false; game.scene.add(this.model);
    this.state = 'idle';
    this.timer = 999;
    this.spot = null;
    this.last = null;
    this.rounds = 0; this.wins = 0;
    for (const s of this.spots) {
      game.world.addInteract({
        pos: s.pos, radius: 0.6, range: 2.4,
        enabled: () => this.state === 'round',
        prompt: () => `ค้นหา${s.name}`,
        onUse: () => this.search(s)
      });
    }
  }
  activate() { if (this.active) return; this.active = true; this.timer = rnd(6, 10); }
  update(dt, t) {
    const g = this.g;
    if (!this.active) return;
    if (this.state === 'idle') {
      this.timer -= dt;
      if (this.timer <= 0) this.startRound();
    } else if (this.state === 'round') {
      this.roundTime -= dt;
      this.giggleT -= dt;
      if (this.giggleT <= 0) { this.giggleT = rnd(3.5, 5.5); g.audio.giggle(this.spot.pos, 0.3); }
      this.eyes.visible = Math.sin(t * 0.9) > -0.6; // blink
      if (this.roundTime <= 0) this.fail();
    } else if (this.state === 'reveal') {
      this.timer -= dt;
      this.model.position.y = Math.min(0, this.model.position.y + dt * 2);
      const cp = g.camera.position; this.model.lookAt(cp.x, this.model.position.y, cp.z);
      if (this.timer <= 0) { this.model.visible = false; this.state = 'idle'; this.timer = this.nextDelay(); }
    }
  }
  nextDelay() { const h = this.g.hourF; return Math.max(32, rnd(55, 72) - (h - 2) * 8); }
  startRound() {
    const g = this.g;
    const pr = g.playerRoom ? g.playerRoom.id : '';
    let pool = this.spots.filter(s => s !== this.last && s.room !== pr);
    if (!pool.length) pool = this.spots.filter(s => s !== this.last);
    this.spot = pool[Math.floor(Math.random() * pool.length)];
    this.last = this.spot;
    this.eyes.position.copy(this.spot.eyes);
    this.eyes.rotation.y = this.spot.eyesDir;
    this.eyes.visible = true;
    this.state = 'round';
    this.roundTime = Math.max(26, 42 - (g.hourF - 2) * 4);
    this.roundMax = this.roundTime;
    this.giggleT = 2.5;
    this.rounds++;
    g.audio.musicBox(this.spot.pos);
    g.subtitle('ต้น: "พี่ครับ... มาเล่นซ่อนหากัน... หาต้นให้เจอนะ ฮิฮิ"', 3.5);
    g.hint('boy', 'เด็กชายต้นซ่อนตัวแล้ว — <b>ฟังเสียงหัวเราะ</b> แล้วไปหาจุดซ่อน กด <b>E</b> ที่จุดนั้นก่อนหมดเวลา');
  }
  search(s) {
    const g = this.g;
    if (s === this.spot) {
      this.state = 'reveal'; this.wins++;
      this.eyes.visible = false;
      this.model.visible = true;
      this.model.position.set(s.pos.x, -0.6, s.pos.z);
      this.timer = 1.1;
      g.audio.giggle(s.pos, 0.45);
      g.subtitle('ต้น: "เจอแล้ว! พี่เก่งจัง... รอบหน้าต้นจะซ่อนให้ยากกว่านี้"', 3);
      g.addSanity(8);
    } else {
      this.roundTime -= 6;
      g.audio.giggle(this.spot.pos, 0.4);
      g.toast(`ไม่มีใครอยู่${s.name}... (เวลาลดลง)`);
    }
  }
  fail() {
    const g = this.g;
    this.state = 'idle'; this.timer = this.nextDelay();
    this.eyes.visible = false;
    g.scare('boy');
    g.subtitle('ต้น: "ต้นหาพี่เจอก่อนนะ... ฮิฮิฮิ"', 3);
    g.addSanity(-35, 'boy');
  }
  fear() { return this.state === 'round' ? 0.2 + (1 - this.roundTime / this.roundMax) * 0.4 : 0; }
}

// ======================= แม่ศรี =======================
// น้ำไหลเอง → ไปปิดก๊อก / ถ้าไม่ทัน เธอจะปรากฏ → ห้ามมอง (หลับตา หรือหันหนี)
export class Mother {
  constructor(game) {
    this.g = game;
    this.tap = game.world.refs.tap;
    this.model = makeMother(); this.model.visible = false; game.scene.add(this.model);
    this.state = 'idle';
    this.timer = 999;
    this.stare = 0;
    this.water = null;
    this.manifests = 0;
    game.world.addInteract({
      pos: this.tap.pos, radius: 0.4, range: 2.0,
      enabled: () => this.state === 'tap',
      prompt: () => 'ปิดก๊อกน้ำ',
      onUse: () => this.closeTap()
    });
  }
  activate() { if (this.active) return; this.active = true; this.timer = rnd(8, 14); }
  update(dt, t) {
    const g = this.g;
    if (!this.water && g.audio.started) this.water = g.audio.tapWater(this.tap.pos);
    if (!this.active) return;
    if (this.state === 'idle') {
      this.timer -= dt;
      if (this.timer <= 0) this.openTap();
    } else if (this.state === 'tap') {
      this.timer -= dt;
      this.tap.stream.scale.x = 0.9 + Math.random() * 0.2;
      this.dripT = (this.dripT || 0) - dt;
      if (this.dripT <= 0) { this.dripT = rnd(0.3, 0.9); g.audio.drip(this.tap.pos.clone().setY(0.9), 0.15); }
      if (this.timer < 12 && Math.random() < dt * 1.5) g.world.lights[Math.random() < 0.5 ? 'bath' : 'hall'].flicker = 0.25;
      if (this.timer < 8 && !this._warn) { this._warn = true; g.audio.whisper(g.camera.position.clone().add(new THREE.Vector3(0, 0, 0.6)), 1.5, 0.2); }
      if (this.timer <= 0) this.manifest();
    } else if (this.state === 'manifest') {
      this.timer -= dt;
      const cp = g.camera.position;
      const pos = this.model.position;
      const to = new THREE.Vector3(cp.x - pos.x, 0, cp.z - pos.z);
      const dist = to.length();
      if (dist > 0.5) pos.addScaledVector(to.normalize(), Math.min(dist, dt * this.speed));
      pos.y = 0.05 + Math.sin(t * 2) * 0.03;
      this.model.lookAt(cp.x, pos.y, cp.z);
      // arms sway
      this.model.userData.arms.forEach((a, i) => { a.rotation.x = -0.2 + Math.sin(t * 1.3 + i) * 0.15; });
      this.wailT -= dt; if (this.wailT <= 0) { this.wailT = 3.5; g.audio.wail(pos.clone().setY(1.7), 3.5, 0.15); }
      // stare check
      const head = pos.clone().setY(1.6);
      const looking = !g.eyesClosed && g.isVisible(head, Math.cos(0.42));
      this.grace -= dt;
      if (looking && this.grace <= 0) this.stare += dt; else this.stare = Math.max(0, this.stare - dt * 0.4);
      g.post.stare = this.stare;
      if (this.stare > 1.15) { this.end(); g.kill('mother'); return; }
      if (dist < 0.8 || this.timer <= 0) {
        // she passes through you
        g.audio.whisper(cp.clone(), 2, 0.4);
        g.toast(g.eyesClosed ? 'ความเย็นเฉียบพุ่งผ่านตัวคุณไป... เธอหายไปแล้ว' : 'เธอหายไปแล้ว...');
        this.end();
      }
    }
  }
  nextDelay() { const h = this.g.hourF; return Math.max(30, rnd(48, 62) - (h - 3) * 10); }
  openTap() {
    const g = this.g;
    this.state = 'tap';
    this.timer = Math.max(26, 36 - (g.hourF - 3) * 6);
    this._warn = false;
    this.tap.stream.visible = true;
    this.water && this.water.set(0.55, 0.5);
    g.hint('mother', 'ได้ยิน<b>เสียงน้ำไหล</b>จากห้องน้ำ... รีบไป<b>ปิดก๊อก (E)</b> ก่อนที่ "เธอ" จะขึ้นมา');
  }
  closeTap() {
    const g = this.g;
    this.state = 'idle'; this.timer = this.nextDelay();
    this.tap.stream.visible = false;
    this.water && this.water.set(0, 0.15);
    g.audio.click(0.4);
    g.toast('ปิดก๊อกน้ำแล้ว... ได้ยินเสียงสะอื้นแผ่วๆ จากในโอ่ง');
  }
  manifest() {
    const g = this.g;
    this.tap.stream.visible = false; this.water && this.water.set(0, 0.2);
    const fwd = g.player.facing;
    const spot = findSpot(g, fwd, 0.5, 6.5, true) || findSpot(g, fwd, 1.4, 5, true) || findSpot(g, fwd + Math.PI, 1.2, 5, false) || findSpot(g, fwd, Math.PI, 3.5, false);
    if (!spot) { this.state = 'idle'; this.timer = 10; return; }
    this.model.position.copy(spot);
    this.model.visible = true;
    this.state = 'manifest';
    this.manifests++;
    this.timer = 9;
    this.speed = 0.75 + g.hourF * 0.05;
    this.stare = 0; this.grace = 0.7; this.wailT = 0;
    for (const id in g.world.lights) g.world.lights[id].flicker = 0.6;
    g.audio.stinger(0.3);
    g.post.mother = 1;
    g.subtitle('<span style="color:#9fd4ff">อย่ามองเธอ!!</span> — ค้าง <b>SPACE</b> หลับตา หรือหันหนีทันที', 4);
  }
  end() {
    this.model.visible = false;
    this.state = 'idle'; this.timer = this.nextDelay();
    this.stare = 0; this.g.post.stare = 0; this.g.post.mother = 0;
  }
  fear() { return this.state === 'manifest' ? 0.9 : this.state === 'tap' ? 0.2 + (this.timer < 10 ? 0.3 : 0) : 0; }
}

// ======================= พ่อชาติ (คนบนฝ้า) =======================
// วิทยุต้องเล่นตลอด — ถ้าคลื่นหลุด เสียงเดินบนฝ้าจะดังขึ้น ฝ้าเปิด แล้วเขาจะลงมา
export class Father {
  constructor(game) {
    this.g = game;
    this.level = 1;
    this.hatch = game.world.refs.hatch;
    this.peek = makeFatherPeek(); this.peek.visible = false;
    this.peek.position.set(0, game.world.refs.hatch.pos.y - 0.15, -5.0);
    game.scene.add(this.peek);
    this.state = 'calm';
    this.stepT = 0; this.stepPos = new THREE.Vector3(-6, 3.4, 4);
    this.descend = 0;
    this.radio = null;
    const radioPos = game.world.refs.radio.getWorldPosition(V()).add(new THREE.Vector3(0, 0.15, 0));
    this.radioPos = radioPos;
    game.world.addInteract({
      pos: radioPos, radius: 0.35, range: 2.2, hold: 1.1,
      prompt: () => this.level > 0.85 ? 'วิทยุ (คลื่นชัดดี)' : 'ค้าง E — หมุนคลื่นวิทยุ',
      onUse: () => this.retune()
    });
  }
  update(dt, t) {
    const g = this.g;
    if (!this.radio && g.audio.started) this.radio = g.audio.radio(this.radioPos);
    const h = g.hourF;
    const rate = 0.0082 + h * 0.0019;
    if (this.state !== 'down') this.level = Math.max(0, this.level - rate * dt);
    this.radio && this.radio.setLevel(this.level);
    g.world.refs.radioDial.material.emissiveIntensity = 0.3 + this.level * 1.2 + (Math.random() < 0.1 * (1 - this.level) ? -0.3 : 0);
    // ceiling footsteps
    if (this.level < 0.38 && this.state !== 'down') {
      if (!this._hinted) { this._hinted = true; g.hint('father', 'มี<b>เสียงเดินบนฝ้า</b>... เพลงวิทยุเริ่มซ่า — กลับไป<b>ค้าง E ที่วิทยุ</b>ในห้องนั่งเล่น'); }
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.9 + this.level * 3;
        // move from somewhere toward the hatch over the player
        const target = this.hatch.pos.clone().setY(3.4);
        this.stepPos.lerp(target, 0.18);
        this.stepPos.x += rnd(-0.4, 0.4);
        g.audio.heavyStep(this.stepPos, 0.35 + (0.38 - this.level) * 1.2);
      }
    }
    if (this.level < 0.16 && this.state === 'calm') {
      this.state = 'open';
      this.hatch.target = 1;
      g.audio.creak(this.hatch.pos, 0.6);
      g.audio.scratch(this.hatch.pos, 2, 0.35);
    }
    if (this.state === 'open') {
      this.peek.visible = true;
      this.peek.position.y = this.hatch.pos.y - 0.12 - (0.16 - this.level) * 3;
      this.peek.rotation.y = Math.sin(t * 0.7) * 0.4;
      if (Math.random() < dt * 0.6) g.audio.scratch(this.hatch.pos, 0.8, 0.25);
      if (this.level <= 0) {
        this.state = 'down';
        this.descend = 5.5;
        for (const id in g.world.lights) g.world.lights[id].dead = 6;
        this.radio && this.radio.setLevel(0);
        g.audio.heavyStep(this.hatch.pos.clone().setY(2.2), 1.0);
        g.audio.stinger(0.4);
        g.subtitle('...วิทยุเงียบสนิท ไฟดับทั้งบ้าน — <b>เขาลงมาแล้ว</b> รีบไปเปิดวิทยุ!', 4);
      }
    }
    if (this.state === 'down') {
      this.descend -= dt;
      this.peek.visible = false;
      this.stepT -= dt;
      if (this.stepT <= 0) { this.stepT = 0.7; const cp = g.camera.position; g.audio.heavyStep(new THREE.Vector3(cp.x + rnd(-3, 3), 0.1, cp.z + rnd(-3, 3)), 0.6); }
      if (this.descend <= 0) { g.kill('father'); this.state = 'gone'; }
    }
  }
  retune() {
    const g = this.g;
    this.level = 1;
    g.audio.click(0.4);
    if (this.state !== 'calm') {
      this.state = 'calm';
      this.hatch.target = 0; this.peek.visible = false;
      for (const id in g.world.lights) g.world.lights[id].dead = 0;
      g.audio.creak(this.hatch.pos, 0.5);
      g.audio.knock(this.hatch.pos, 1, 0.5);
      g.toast('เพลงกลับมาชัดอีกครั้ง... เสียงบนฝ้าเงียบลง');
    } else g.toast('หมุนคลื่นวิทยุแล้ว');
    this.stepPos.set(rnd(-8, 4), 3.4, rnd(-9, 5));
  }
  fear() { return this.state === 'down' ? 1 : this.level < 0.38 ? (0.38 - this.level) * 1.8 : 0; }
}

// jumpscare model factory
export function scareModel(who) {
  if (who === 'grandma') return makeGrandma(false);
  if (who === 'boy') return makeBoy();
  if (who === 'mother') {
    // the hair parts for the jumpscare — her face is finally seen
    const m = makeMother();
    const head = m.userData.head;
    head.rotation.set(0.05, 0, 0.18);
    const [, hair, cap] = head.children;
    cap.visible = false;
    for (const st of hair.children) if (Math.abs(Math.atan2(st.position.x, st.position.z)) < 1.0) st.visible = false;
    return m;
  }
  return makeFather();
}
