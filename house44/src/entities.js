// Entities — ผี 4 ตน ที่เคลื่อนผ่านกล้องวงจรปิดเข้าหาห้องเฝ้า (แต่ละตนรับมือคนละวิธี)
import * as THREE from 'three';
import { makeGrandma, makeBoy, makeEyes, makeMother, makeFather, makeFatherPeek } from './models.js';
import { CAMS, ATTIC_Y } from './world.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const camPos = (id) => { const c = CAMS.find(c => c.id === id); return c ? V(c.pos) : new THREE.Vector3(); };

// ======================= ยายผิน =======================
// เดินผ่านห้องต่างๆ เข้าหาห้องเฝ้า — หยุดนิ่งเมื่อถูกมองผ่านกล้อง
// รับมือ: รายงาน "ผี" ที่กล้องที่เห็นท่าน / ถ้ามาเคาะประตู → วางจอ ส่องไฟใส่ประตู
const G_SPOT = { living: [-1.3, 0, 0.7], kitchen: [-7.6, 0, 0.2], hall: [0.1, 0, -7.0], child: [-3.9, 0, -8.5], bath: [-4.3, 0, -4.2], master: [2.9, 0, -6.4], door: [0.05, 0, 5.74] };
const G_NEXT = { master: 'hall', child: 'hall', bath: 'hall', hall: 'living', kitchen: 'living', living: 'door' };

export class Grandma {
  constructor(game) {
    this.g = game;
    this.chair = game.world.refs.rockingChair;
    this.seated = makeGrandma(true);
    this.seated.position.set(0, 0, 0.02);
    this.chair.userData.rocker.add(this.seated);
    this.stand = makeGrandma(false); this.stand.visible = false; game.scene.add(this.stand);
    this.doorGlow = new THREE.PointLight(0xc8d0ff, 0, 2.2, 2); this.doorGlow.position.set(0, 1.5, 0.5); this.stand.add(this.doorGlow);
    this.state = 'chair'; this.timer = 999; this.room = null;
    this.chairPos = new THREE.Vector3(-3.0, 0.4, 4.9);
    this.hunts = 0;
  }
  activate() { if (this.active) return; this.active = true; this.timer = rnd(10, 18); }
  place(room) {
    this.room = room;
    this.stand.position.copy(V(G_SPOT[room]));
    const look = room === 'door' ? new THREE.Vector3(0, 0, 9) : camPos(room);
    this.stand.lookAt(look.x, 0, look.z);
    this.stand.visible = true;
    this.stand.scale.setScalar(room === 'door' ? 1.12 : 1);
    this.doorGlow.intensity = room === 'door' ? 0.5 : 0;
  }
  update(dt, t) {
    const g = this.g;
    if (!this.creak && g.audio.started) this.creak = g.audio.rockingChair(this.chairPos);
    const rock = this.state === 'chair' || this.state === 'cooldown';
    const rk = this.chair.userData.rocker;
    rk.rotation.x = rock ? Math.sin(t * 2.2) * 0.1 : rk.rotation.x * 0.97;
    if (rock && this.creak) this.creak.update(dt);
    if (rock) {
      if (!this.active) return;
      this.timer -= dt;
      if (this.timer <= 0) { if (this.state === 'chair') this.rise(); else { this.state = 'chair'; this.timer = this.nextDelay(); } }
    } else if (this.state === 'roam') {
      if (g.viewing(this.room)) this.stepT = Math.max(this.stepT, 2.0);
      else { this.stepT -= dt; if (this.stepT <= 0) this.step(); }
    } else if (this.state === 'door') {
      this.doorT -= dt;
      if (Math.random() < dt * 0.9) { if (Math.random() < 0.5) g.audio.knock(null, 2, 0.5); else g.audio.rattle(null, 0.5); }
      if (!g.monitorUp && g.flashOn && g.lookingAtDoor()) {
        this.lit += dt;
        if (this.lit > 1.4) this.retreat(true);
      }
      if (this.state === 'door' && this.doorT <= 0) { this.state = 'done'; g.kill('grandma'); }
    }
  }
  nextDelay() { return Math.max(18, rnd(34, 48) - this.g.diff * 5); }
  interval() { return Math.max(4.5, 9 - this.g.diff * 1.0); }
  rise() {
    const g = this.g;
    this.state = 'roam'; this.hunts++;
    this.seated.visible = false;
    if (this.creak) this.creak.on = false;
    this.place(['master', 'child', 'bath', 'kitchen'][Math.floor(Math.random() * 4)]);
    this.stepT = this.interval() + 2;
    g.audio.creak(this.chairPos, 0.4);
    g.hint('grandma', 'เก้าอี้โยกในห้องนั่งเล่น<b>ว่างเปล่า</b>... ยายผินลุกเดินแล้ว<br>ตามหาท่านในกล้อง — <b>ท่านจะไม่ขยับถ้ายังมีคนมอง</b> แล้วกด <b>รายงาน → ผี</b><br><i>"ยายกลัวที่สุดคือการไม่มีใครมองเห็น"</i>');
  }
  step() {
    const g = this.g;
    const next = G_NEXT[this.room];
    if (next === 'door') {
      this.place('door');
      this.state = 'door'; this.doorT = Math.max(6, 9 - g.diff * 0.5); this.lit = 0;
      g.audio.knock(null, 3, 0.7);
      g.subtitle('ก๊อก... ก๊อก... <b>มีคนยืนอยู่หน้าประตูห้องเฝ้า</b> — วางจอแล้ว<b>ส่องไฟ</b>ใส่ประตู!', 4);
      g.hint('grandma_door', 'ยายมาถึงประตูแล้ว: <b>วางจอ</b> หันไปที่ประตู แล้ว<b>ค้างปุ่มไฟฉาย</b>ส่องท่านจนท่านถอยไป');
      return;
    }
    const from = this.stand.position.clone();
    this.place(next);
    this.stepT = this.interval();
    g.audio.shuffleSteps(from, this.stand.position.clone(), 7);
    g.audio.creak(this.stand.position.clone().setY(0.2), 0.35);
    g.audio.whisper(this.stand.position.clone().setY(1.3), 1.2, 0.25);
  }
  onReport(room) {
    if (this.state !== 'roam' || room !== this.room) return false;
    this.retreat(false);
    return true;
  }
  retreat(byLight) {
    const g = this.g;
    this.stand.visible = false; this.seated.visible = true;
    this.state = 'cooldown'; this.timer = this.nextDelay() * 0.6; this.room = null;
    if (this.creak) this.creak.on = true;
    g.audio.whisper(byLight ? null : this.chairPos, 1.0, 0.25);
    g.toast(byLight ? 'แสงไฟส่องผ่านกระจก... ร่างนั้นค่อยๆ ถอยหายไปในความมืด' : 'ยายผินกลับไปนั่งที่เก้าอี้โยกแล้ว...');
  }
  fear() { return this.state === 'door' ? 0.9 : this.state === 'roam' ? 0.3 + (this.room === 'living' ? 0.3 : this.room === 'hall' ? 0.15 : 0) : 0; }
}

// ======================= เด็กชายต้น =======================
// ซ่อนหา: ฟังเสียงหัวเราะจากไมค์ของแต่ละกล้อง + เปิดอินฟราเรดหาตาที่เรืองแสง → รายงาน "ผี"
export class Boy {
  constructor(game) {
    this.g = game;
    this.spots = game.world.hidingSpots;
    this.eyes = makeEyes(); this.eyes.visible = false; game.scene.add(this.eyes);
    this.model = makeBoy(); this.model.visible = false; game.scene.add(this.model);
    this.state = 'idle'; this.timer = 999; this.rounds = 0; this.wins = 0;
  }
  activate() { if (this.active) return; this.active = true; this.timer = rnd(5, 9); }
  update(dt, t) {
    const g = this.g;
    if (!this.active) return;
    if (this.state === 'idle') {
      this.timer -= dt;
      if (this.timer <= 0) this.start();
    } else if (this.state === 'round') {
      this.roundTime -= dt;
      this.giggleT -= dt;
      if (this.giggleT <= 0) { this.giggleT = rnd(3, 5); g.audio.giggle(this.spot.pos, 0.42); }
      this.eyes.visible = Math.sin(t * 1.1) > -0.7;
      this.eyes.scale.setScalar(g.ir ? 1.6 : 0.8);
      this.eyes.children.forEach(c => { if (c.isSprite) c.material.opacity = g.ir ? 0.9 : 0.1; });
      if (this.roundTime <= 0) this.fail();
    } else if (this.state === 'reveal') {
      this.timer -= dt;
      this.model.position.y = Math.min(0, this.model.position.y + dt * 2);
      const cp = camPos(this.spot.room); this.model.lookAt(cp.x, this.model.position.y, cp.z);
      if (this.timer <= 0) { this.model.visible = false; this.state = 'idle'; this.timer = this.nextDelay(); }
    }
  }
  nextDelay() { return Math.max(30, rnd(52, 68) - (this.g.diff - 2) * 8); }
  start() {
    const g = this.g;
    const spots = this.spots.filter(s => !s.night || s.night <= g.night.n);
    let pool = spots.filter(s => s !== this.last && !(g.monitorUp && g.cam === s.room));
    if (!pool.length) pool = spots;
    this.spot = pool[Math.floor(Math.random() * pool.length)]; this.last = this.spot;
    this.eyes.position.copy(this.spot.eyes); this.eyes.rotation.y = this.spot.eyesDir;
    this.state = 'round';
    this.roundTime = this.roundMax = Math.max(28, 45 - (g.diff - 2) * 5);
    this.giggleT = 1.5; this.rounds++;
    g.audio.musicBox(null);
    g.subtitle('🎵 กล่องดนตรีดังขึ้น... ต้น: <i>"พี่ครับ หาต้นให้เจอนะ"</i>', 3.5);
    g.hint('boy', 'ต้นเล่น<b>ซ่อนหา</b> — สลับกล้องแล้ว<b>ฟังเสียงหัวเราะ</b> (ไมค์ของกล้องห้องที่เขาซ่อนจะได้ยินชัดที่สุด)<br>เปิด<b>อินฟราเรด</b>หาดวงตาที่เรืองแสง แล้วกด <b>รายงาน → ผี</b>');
  }
  onReport(room) {
    if (this.state !== 'round' || room !== this.spot.room) return false;
    const g = this.g;
    this.state = 'reveal'; this.wins++;
    this.eyes.visible = false;
    this.model.visible = true; this.model.position.set(this.spot.pos.x, -0.6, this.spot.pos.z);
    this.timer = 1.6;
    g.audio.giggle(this.spot.pos, 0.5);
    g.subtitle('ต้น: <i>"เจอแล้ว! พี่เก่งจัง... รอบหน้าต้นจะซ่อนให้ยากกว่านี้"</i>', 3);
    g.addSanity(8);
    return true;
  }
  fail() {
    const g = this.g;
    this.state = 'idle'; this.timer = this.nextDelay(); this.eyes.visible = false;
    g.scare('boy');
    g.subtitle('ต้น: <i>"ต้นหาพี่เจอก่อนนะ... ฮิฮิฮิ"</i>', 3);
    g.addSanity(-35, 'boy');
  }
  fear() { return this.state === 'round' ? 0.2 + (1 - this.roundTime / this.roundMax) * 0.45 : 0; }
}

// ======================= แม่ศรี =======================
// น้ำไหลเอง → ค้างปุ่มวาล์วน้ำให้ทัน / ถ้าไม่ทัน เธอจะเข้ามาในระบบกล้อง: จอเป็นสีฟ้า → วางจอทันที ห้ามมอง
export class Mother {
  constructor(game) {
    this.g = game;
    this.tap = game.world.refs.tap;
    this.model = makeMother(); this.model.visible = false; game.scene.add(this.model);
    this.glow = new THREE.PointLight(0x9fc8ff, 0, 4, 2); this.glow.position.set(0, 1.7, 0.7); this.model.add(this.glow);
    this.state = 'idle'; this.timer = 999; this.stare = 0; this.manifests = 0;
  }
  activate() { if (this.active) return; this.active = true; this.timer = rnd(6, 12); }
  get running() { return this.state === 'tap'; }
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
      if (this.dripT <= 0) { this.dripT = rnd(0.3, 0.8); g.audio.drip(this.tap.pos.clone().setY(0.9), 0.2); }
      if (this.timer < 12 && Math.random() < dt * 1.5) g.world.lights.bath.flicker = 0.25;
      if (this.timer <= 0) this.haunt();
    } else if (this.state === 'haunt') {
      this.timer -= dt;
      this.nextT -= dt;
      if (this.appearing) {
        const cam = g.activeCam;
        const to = cam.position.clone().sub(this.model.position); to.y = 0;
        if (to.length() > 0.9) this.model.position.addScaledVector(to.normalize(), dt * 0.55);
        this.model.position.y = Math.sin(t * 2) * 0.03;
        this.model.lookAt(cam.position.x, 0, cam.position.z);
        this.model.userData.arms.forEach((a, i) => { a.rotation.x = -0.3 + Math.sin(t * 1.3 + i) * 0.2; });
        if (g.monitorUp && !g.signalLost) {
          this.grace -= dt;
          if (this.grace <= 0) this.stare += dt;
          g.post.stare = this.stare;
          if (this.stare > 1.35) { this.endAppear(); this.state = 'idle'; g.kill('mother'); return; }
        } else {
          this.endAppear();
          g.audio.wail(null, 2.5, 0.12);
          g.toast('เสียงร้องไห้แผ่วๆ ลอดออกมาจากลำโพงจอ...');
        }
      } else if (this.nextT <= 0) this.appear();
      if (this.timer <= 0 && !this.appearing) this.end();
    }
  }
  nextDelay() { return Math.max(30, rnd(46, 60) - (this.g.diff - 3) * 10); }
  openTap() {
    const g = this.g;
    this.state = 'tap';
    this.timer = Math.max(28, 38 - (g.diff - 3) * 6);
    this.tap.stream.visible = true;
    this.water && this.water.set(0.6, 0.5);
    g.hint('mother', '<b>น้ำในห้องน้ำไหลเอง</b> (ไฟเตือนวาล์วกะพริบแดง) — <b>ค้างปุ่มวาล์วน้ำ</b>เพื่อปิด ก่อนที่ "เธอ" จะขึ้นมา<br><i>"ฉันไม่อยากให้ใครเห็นหน้าฉันตอนนี้"</i>');
  }
  closeValve() {
    if (this.state !== 'tap') return false;
    this.state = 'idle'; this.timer = this.nextDelay();
    this.tap.stream.visible = false;
    this.water && this.water.set(0, 0.15);
    this.g.toast('ปิดวาล์วน้ำแล้ว... ได้ยินเสียงสะอื้นแผ่วๆ จากในโอ่ง');
    return true;
  }
  haunt() {
    const g = this.g;
    this.tap.stream.visible = false; this.water && this.water.set(0, 0.2);
    this.state = 'haunt'; this.manifests++;
    this.timer = 16; this.nextT = 0.6; this.left = 3; this.appearing = false;
    g.audio.stinger(0.3);
    for (const id in g.world.lights) g.world.lights[id].flicker = 0.6;
    g.subtitle('<span style="color:#9fd4ff">เธอเข้ามาในระบบกล้องแล้ว</span> — <b>ถ้าจอเป็นสีฟ้า ให้วางจอทันที ห้ามมอง!</b>', 4.5);
  }
  appear() {
    const g = this.g;
    if (this.left <= 0) { this.nextT = 99; return; }
    this.left--;
    this.nextT = rnd(3.5, 5.5);
    if (!g.monitorUp || g.signalLost) { g.audio.whisper(null, 1.5, 0.3); return; }
    const cam = g.activeCam;
    const fwd = cam.getWorldDirection(new THREE.Vector3()); fwd.y = 0; fwd.normalize();
    const p = cam.position.clone().addScaledVector(fwd, 2.6); p.y = 0;
    this.model.position.copy(p);
    this.model.visible = true; this.glow.intensity = 2.2;
    this.appearing = true; this.grace = 0.55; this.stare = 0;
    g.post.mother = 1;
    g.audio.wail(null, 3, 0.22);
    g.audio.camSwitch();
  }
  endAppear() {
    this.appearing = false; this.model.visible = false; this.glow.intensity = 0;
    this.stare = 0; this.g.post.stare = 0; this.g.post.mother = 0;
  }
  end() { this.endAppear(); this.state = 'idle'; this.timer = this.nextDelay(); this.g.toast('สัญญาณกล้องกลับมาเป็นปกติ...'); }
  fear() { return this.state === 'haunt' ? 0.85 : this.state === 'tap' ? 0.2 + (this.timer < 12 ? 0.3 : 0) : 0; }
}

// ======================= พ่อชาติ (คนบนฝ้า) =======================
// วิทยุต้องมีเพลงตลอด — ค้างปุ่มวิทยุ / ถ้าเงียบ: เสียงเดินบนฝ้า → ฝาฝ้าเปิด (กล้องทางเดิน) → ไฟดับ → เขาลงมา
export class Father {
  constructor(game) {
    this.g = game;
    this.level = 1;
    this.hatch = game.world.refs.hatch;
    this.peek = makeFatherPeek(); this.peek.visible = false;
    this.peek.position.set(0, this.hatch.pos.y - 0.15, -5.0);
    game.scene.add(this.peek);
    this.state = 'calm';
    this.stepT = 0; this.stepPos = new THREE.Vector3(-6, 3.4, 4);
    this.radioPos = game.world.refs.radio.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.15, 0));
    this.crawler = makeFather(); this.crawler.visible = false; this.crawler.scale.setScalar(0.92); game.scene.add(this.crawler);
    this.scrapeT = 0;
  }
  update(dt, t) {
    const g = this.g;
    if (!this.radio && g.audio.started) this.radio = g.audio.radio(this.radioPos);
    const rate = 0.0085 + g.diff * 0.0019;
    if (this.state !== 'down' && g.phase === 'night') this.level = Math.max(0, this.level - rate * dt);
    this.radio && this.radio.setLevel(this.level);
    g.world.refs.radioDial.material.emissiveIntensity = 0.3 + this.level * 1.2;
    // night 2: he hangs from the rafters on camera 8 and inches toward the hatch as the music fades
    const inAttic = g.night.attic && (this.state === 'calm' || this.state === 'open') && g.phase !== 'menu';
    this.crawler.visible = inAttic && this.level > 0.12;
    if (this.crawler.visible) {
      const k = 1 - this.level;
      const z = -9.2 + Math.pow(k, 1.4) * 4.0;
      this.crawler.position.set(Math.sin(t * 0.3) * 0.15, ATTIC_Y + 2.05, z);
      this.crawler.rotation.set(0, Math.PI, Math.sin(t * 0.8) * 0.06);
      this.crawler.userData.arms.forEach((a, i) => { a.rotation.x = 0.5 + Math.sin(t * 1.5 + i * 2) * 0.25 * k; });
      this.scrapeT -= dt;
      if (k > 0.35 && this.scrapeT <= 0) { this.scrapeT = 2.6 - k * 1.8; g.audio.scratch(this.crawler.position.clone().setY(ATTIC_Y + 1.6), 0.6, 0.18 + k * 0.2); g.audio.heavyStep(this.crawler.position.clone().setY(ATTIC_Y + 0.1), 0.2 + k * 0.3); }
    }
    if (this.level < 0.38 && this.state !== 'down') {
      if (!this._hinted) { this._hinted = true; g.hint('father', 'เพลงวิทยุเริ่มซ่า... และมี<b>เสียงเดินบนฝ้า</b> — <b>ค้างปุ่มวิทยุ</b>ให้เพลงกลับมา<br><i>"ถ้าวิทยุเงียบ เขาจะลงมา"</i>'); }
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.9 + this.level * 3;
        this.stepPos.lerp(this.hatch.pos.clone().setY(3.4), 0.18); this.stepPos.x += rnd(-0.4, 0.4);
        g.audio.heavyStep(this.stepPos, 0.4 + (0.38 - this.level) * 1.2);
        if (this.level < 0.2) g.audio.heavyStep(null, 0.08);
      }
    }
    if (this.level < 0.16 && this.state === 'calm') {
      this.state = 'open'; this.hatch.target = 1;
      g.audio.creak(this.hatch.pos, 0.6); g.audio.scratch(this.hatch.pos, 2, 0.35);
    }
    if (this.state === 'open') {
      this.peek.visible = true;
      this.peek.position.y = this.hatch.pos.y - 0.12 - (0.16 - this.level) * 3;
      this.peek.rotation.y = Math.sin(t * 0.7) * 0.4;
      if (Math.random() < dt * 0.6) g.audio.scratch(this.hatch.pos, 0.8, 0.25);
      if (this.level <= 0) {
        this.state = 'down'; this.descend = 6;
        for (const id in g.world.lights) g.world.lights[id].dead = 7;
        this.radio && this.radio.setLevel(0);
        g.audio.heavyStep(null, 0.9); g.audio.stinger(0.4);
        g.subtitle('...วิทยุเงียบสนิท <b>ไฟดับทั้งบ้าน</b> — เขาลงมาแล้ว! <b>ค้างปุ่มวิทยุ</b>เดี๋ยวนี้!', 4);
      }
    }
    if (this.state === 'down') {
      this.descend -= dt; this.peek.visible = false;
      this.stepT -= dt;
      if (this.stepT <= 0) { this.stepT = 0.75; g.audio.heavyStep(null, 0.25 + (6 - this.descend) * 0.08); }
      if (this.descend <= 0) { this.state = 'gone'; g.kill('father'); }
    }
  }
  get blackout() { return this.state === 'down'; }
  retune() {
    const g = this.g;
    if (g.powerOut) { g.toast('ไม่มีไฟฟ้า... วิทยุไม่ทำงาน', 'bad'); return; }
    this.level = 1;
    if (this.state !== 'calm') {
      this.state = 'calm'; this.hatch.target = 0; this.peek.visible = false;
      for (const id in g.world.lights) g.world.lights[id].dead = 0;
      g.audio.creak(this.hatch.pos, 0.5); g.audio.knock(this.hatch.pos, 1, 0.5);
      g.toast('เพลงกลับมาชัดอีกครั้ง... เสียงบนฝ้าเงียบลง');
    } else g.toast('เพลงวิทยุชัดแล้ว');
    this.stepPos.set(rnd(-8, 4), 3.4, rnd(-9, 5));
  }
  fear() { return this.state === 'down' ? 1 : this.level < 0.38 ? (0.38 - this.level) * 1.8 : 0; }
}

export function scareModel(who) {
  if (who === 'grandma') return makeGrandma(false);
  if (who === 'boy') return makeBoy();
  if (who === 'mother') {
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
