// Anomaly system — สิ่งผิดปกติที่สุ่มเกิดในบ้าน ผู้เล่นต้อง "ถ่ายรูป" เพื่อรายงาน
import * as THREE from 'three';
import * as TX from './textures.js';
import { makeDoll } from './models.js';

export class AnomalyManager {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.active = [];
    this.timer = 22;
    this.found = 0;
    this.missed = 0;
    this.define();
  }

  add(def) { def.active = false; def.age = 0; this.list.push(def); }

  define() {
    const w = this.g.world, s = this.g.scene, R = w.refs;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    // 1. รูปครอบครัว — หน้าหายไป
    this.add({ id: 'photo_faces', name: 'รูปครอบครัวไม่มีหน้า', room: 'living', pos: R.photo.pos,
      apply: () => { R.photo.mesh.material.map = R.photo.tex.faceless; R.photo.mesh.material.needsUpdate = true; },
      revert: () => { R.photo.mesh.material.map = R.photo.tex.normal; R.photo.mesh.material.needsUpdate = true; } });
    // 2. รูปครอบครัว — มีคนเพิ่มมา
    this.add({ id: 'photo_extra', name: 'มีคนเพิ่มในรูปครอบครัว', room: 'living', pos: R.photo.pos, conflicts: ['photo_faces'],
      apply: () => { R.photo.mesh.material.map = R.photo.tex.extra; R.photo.mesh.material.needsUpdate = true; },
      revert: () => { R.photo.mesh.material.map = R.photo.tex.normal; R.photo.mesh.material.needsUpdate = true; } });
    // 3. ภาพวาด — ผู้หญิงยืนในน้ำ
    this.add({ id: 'painting', name: 'ผู้หญิงในภาพวาด', room: 'living', pos: R.painting.pos,
      apply: () => { R.painting.mesh.material.map = R.painting.tex.figure; R.painting.mesh.material.needsUpdate = true; },
      revert: () => { R.painting.mesh.material.map = R.painting.tex.normal; R.painting.mesh.material.needsUpdate = true; } });
    // 4. นาฬิกาเดินถอยหลัง
    this.add({ id: 'clock', name: 'นาฬิกาเดินถอยหลัง', room: 'living', pos: R.clock.pos,
      apply: () => { R.clock.reverse = true; }, revert: () => { R.clock.reverse = false; } });
    // 5. เก้าอี้หันหน้าเข้ากำแพง
    const ch = R.radioChair, chRot = ch.rotation.y, chPos = ch.position.clone();
    this.add({ id: 'chair', name: 'เก้าอี้หันเข้าหากำแพง', room: 'living', pos: V(chPos.x, 0.6, chPos.z),
      apply: () => { ch.rotation.y = 0; ch.position.set(-3.3, 0, -0.9); }, revert: () => { ch.rotation.y = chRot; ch.position.copy(chPos); } });
    // 6. ทีวีเปิดเอง
    const st = TX.staticCanvas();
    const tvLight = new THREE.PointLight(0x9ab0ff, 0, 4, 2); tvLight.position.set(3.0, 0.9, 2.2); s.add(tvLight);
    this.tv = { st, light: tvLight, on: false };
    this.add({ id: 'tv', name: 'ทีวีเปิดเอง', room: 'living', pos: V(3.4, 0.85, 2.2),
      apply: () => { this.tv.on = true; R.tvScreen.material.map = st.tex; R.tvScreen.material.emissiveMap = st.tex; R.tvScreen.material.emissive.set(0xffffff); R.tvScreen.material.emissiveIntensity = 1.4; R.tvScreen.material.needsUpdate = true; this.tvSound = this.g.audio.started && this.g.audio.loopSource(V(3.4, 0.85, 2.2), (gn) => { const n = this.g.audio.noise('white'); const bp = this.g.audio.ctx.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 1500; n.connect(bp).connect(gn); n.start(); }); this.tvSound && this.tvSound.set(0.05); },
      revert: () => { this.tv.on = false; R.tvScreen.material.map = null; R.tvScreen.material.emissiveMap = null; R.tvScreen.material.emissive.set(0x000000); R.tvScreen.material.needsUpdate = true; tvLight.intensity = 0; if (this.tvSound) { this.tvSound.set(0, 0.05); this.tvSound = null; } } });
    // 7. ตุ๊กตานั่งบนโซฟา
    const doll = makeDoll(); doll.position.set(-0.45, 0.54, 2.6); doll.rotation.y = Math.PI / 2; doll.visible = false; s.add(doll);
    this.add({ id: 'doll', name: 'ตุ๊กตานั่งบนโซฟา', room: 'living', pos: V(-0.45, 0.7, 2.6),
      apply: () => { doll.visible = true; }, revert: () => { doll.visible = false; } });
    // 8. รอยมือที่หน้าต่าง
    const hpTex = TX.handprints();
    const hp = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.2), new THREE.MeshStandardMaterial({ map: hpTex, transparent: true, depthWrite: false, roughness: 0.4 }));
    hp.position.set(3.9, 1.55, 0.5); hp.rotation.y = -Math.PI / 2; hp.visible = false; s.add(hp);
    this.add({ id: 'hands', name: 'รอยมือบนกระจก', room: 'living', pos: V(3.9, 1.55, 0.5),
      apply: () => { hp.visible = true; }, revert: () => { hp.visible = false; } });
    // 9. มีดลอยเหนือโต๊ะครัว
    const knives = new THREE.Group(); knives.position.set(-7, 1.5, 2.5); knives.visible = false; s.add(knives);
    const blade = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 1, roughness: 0.2 }), handle = new THREE.MeshStandardMaterial({ color: 0x1a0f08 });
    for (let i = 0; i < 5; i++) {
      const k = new THREE.Group(); k.position.set((i - 2) * 0.22, Math.sin(i) * 0.1, 0); k.rotation.z = Math.PI;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.004), blade); b.position.y = 0.11; k.add(b);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.02), handle); h.position.y = -0.05; k.add(h);
      k.traverse(o => o.castShadow = true);
      knives.add(k);
    }
    this.knives = knives;
    this.add({ id: 'knives', name: 'มีดลอยกลางอากาศ', room: 'kitchen', pos: V(-7, 1.5, 2.5),
      apply: () => { knives.visible = true; }, revert: () => { knives.visible = false; } });
    // 10. ตู้เย็นเปิดค้าง แสงแดง
    this.add({ id: 'fridge', name: 'ตู้เย็นเปิดเอง', room: 'kitchen', pos: R.fridge.pos,
      apply: () => { R.fridge.door.rotation.y = -1.6; R.fridge.light.intensity = 2.5; R.fridge.inside.emissiveIntensity = 1; },
      revert: () => { R.fridge.door.rotation.y = 0; R.fridge.light.intensity = 0; R.fridge.inside.emissiveIntensity = 0; } });
    // 11. เก้าอี้ครัวไปติดเพดาน
    const kc = R.kitchenChair.obj;
    this.add({ id: 'ceiling_chair', name: 'เก้าอี้ติดเพดาน', room: 'kitchen', pos: V(-7, 2.6, 3.25),
      apply: () => { kc.position.y = 3.0; kc.rotation.x = Math.PI; R.kitchenChair.col.active = false; },
      revert: () => { kc.position.y = 0; kc.rotation.x = 0; R.kitchenChair.col.active = true; } });
    // 12. ประตูเกินมาในทางเดิน
    const xd = new THREE.Group(); xd.position.set(1.11, 0, -8.6); xd.visible = false; s.add(xd);
    const dmat = new THREE.MeshStandardMaterial({ map: TX.woodPanel(), color: 0x3a2018, roughness: 0.6 });
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.1, 0.85), dmat); leaf.position.y = 1.05; xd.add(leaf);
    const frm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.25, 1.0), new THREE.MeshStandardMaterial({ color: 0x1a0d08 })); frm.position.set(0.01, 1.12, 0); xd.add(frm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0x886622, metalness: 1, roughness: 0.3 })); knob.position.set(-0.04, 1.0, 0.33); xd.add(knob);
    const gap = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.02), new THREE.MeshBasicMaterial({ color: 0xff2200 })); gap.position.set(-0.025, 0.01, 0); gap.rotation.y = -Math.PI / 2; xd.add(gap);
    xd.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.add({ id: 'extra_door', name: 'ประตูที่ไม่ควรมีอยู่', room: 'hall', pos: V(1.1, 1.2, -8.6),
      apply: () => { xd.visible = true; }, revert: () => { xd.visible = false; } });
    // 13. รองเท้านักเรียนเรียงหน้าห้องต้น
    const shoes = new THREE.Group(); shoes.visible = false; s.add(shoes);
    const shoeM = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.35 });
    for (let i = 0; i < 4; i++) for (const sx of [-0.06, 0.06]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.2), shoeM);
      sh.position.set(-0.9 + i * 0.45 + sx, 0.035, -7.6); sh.rotation.y = Math.PI / 2; sh.castShadow = true; shoes.add(sh);
    }
    shoes.children.forEach((c, i) => { c.position.set(-0.7 + sx2(i), 0.035, -7.6 - Math.floor(i / 2) * 0.38); c.rotation.y = Math.PI / 2; });
    function sx2(i) { return (i % 2) * 0.12; }
    this.add({ id: 'shoes', name: 'รองเท้าเด็กเรียงเข้าห้อง', room: 'hall', pos: V(-0.65, 0.1, -8.2),
      apply: () => { shoes.visible = true; }, revert: () => { shoes.visible = false; } });
    // 14. รูปในทางเดินกลับหัว
    this.add({ id: 'hall_photos', name: 'รูปในทางเดินกลับหัว', room: 'hall', pos: V(1.1, 1.7, -5.0),
      apply: () => { for (const f of R.hallPhotos) f.rotation.z = Math.PI; }, revert: () => { for (const f of R.hallPhotos) f.rotation.z = 0; } });
    // 15. เขียนด้วยเลือด "ต้นอยู่ไหน"
    const bt = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.64), new THREE.MeshStandardMaterial({ map: TX.bloodText('ต้นอยู่ไหน'), transparent: true, depthWrite: false, roughness: 0.3 }));
    bt.position.set(-4.95, 1.85, -6.1); bt.rotation.y = Math.PI; bt.visible = false; s.add(bt);
    this.add({ id: 'blood', name: 'ข้อความเลือดบนผนัง', room: 'child', pos: V(-4.95, 1.85, -6.1),
      apply: () => { bt.visible = true; }, revert: () => { bt.visible = false; } });
    // 16. ลูกบอลกลิ้งไปติดเพดาน
    const ball = R.ball, ballPos = ball.position.clone();
    this.add({ id: 'ball', name: 'ลูกบอลลอยค้าง', room: 'child', pos: V(-3.3, 1.6, -8.2),
      apply: () => { ball.position.set(-3.3, 1.6, -8.2); }, revert: () => { ball.position.copy(ballPos); } });
    // 17. หน้าในกระจกห้องน้ำ
    const mf = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.5), new THREE.MeshBasicMaterial({ map: mirrorFace(), transparent: true, opacity: 0.85, depthWrite: false }));
    mf.position.set(0, 0.02, 0.006); mf.visible = false; R.mirror.group.add(mf);
    this.add({ id: 'mirror', name: 'ใบหน้าในกระจก', room: 'bath', pos: R.mirror.pos,
      apply: () => { mf.visible = true; }, revert: () => { mf.visible = false; } });
    // 18. ผมล้นออกจากโอ่ง
    const hairM = new THREE.MeshStandardMaterial({ map: TX.hairTexture('#000'), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, color: 0x444444, roughness: 0.3 });
    const jh = new THREE.Group(); jh.position.copy(R.jar.pos); jh.visible = false; s.add(jh);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.75), hairM);
      pl.position.set(Math.sin(a) * 0.3, -0.3, Math.cos(a) * 0.3); pl.rotation.y = a; pl.rotation.x = 0.25; jh.add(pl);
    }
    this.add({ id: 'jar_hair', name: 'ผมล้นออกจากโอ่ง', room: 'bath', pos: R.jar.pos,
      apply: () => { jh.visible = true; }, revert: () => { jh.visible = false; } });
    // 19. ก้อนรูปคนใต้ผ้าห่ม
    const lump = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.1, 6, 12), w.M.blanket); lump.rotation.z = Math.PI / 2; lump.position.set(4.75, 0.72, -7.75); lump.scale.set(1, 1, 0.7); lump.visible = false; lump.castShadow = true; s.add(lump);
    this.add({ id: 'bed_lump', name: 'มีคนนอนอยู่ใต้ผ้าห่ม', room: 'master', pos: V(4.75, 0.8, -7.75),
      apply: () => { lump.visible = true; }, revert: () => { lump.visible = false; } });
    // 20. ไฟห้องนอนเป็นสีแดง
    this.add({ id: 'red_light', name: 'ไฟห้องนอนกลายเป็นสีแดง', room: 'master', pos: V(3.6, 2.4, -6),
      apply: () => { w.setLightColor('master', 0xff1a0a); }, revert: () => { w.setLightColor('master', null); } });
    // 21. รอยเท้าเปียกในทางเดิน
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 2.4), new THREE.MeshStandardMaterial({ map: TX.footprints(), transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.3 }));
    fp.rotation.x = -Math.PI / 2; fp.position.set(0.1, 0.02, -4.2); fp.visible = false; s.add(fp);
    this.add({ id: 'footprints', name: 'รอยเท้าเปียก', room: 'hall', pos: V(0.1, 0.1, -4.2),
      apply: () => { fp.visible = true; }, revert: () => { fp.visible = false; } });
  }

  spawnInterval() {
    const h = this.g.hourF;
    return Math.max(15, 34 - h * 4.2) * (0.75 + Math.random() * 0.5);
  }

  trySpawn() {
    const cam = this.g.camera;
    const playerRoom = this.g.playerRoom;
    const cands = this.list.filter(a => !a.active
      && !(a.conflicts && a.conflicts.some(id => this.list.find(b => b.id === id).active))
      && !this.list.some(b => b.active && b.conflicts && b.conflicts.includes(a.id))
      && !this.g.isVisible(a.pos, 0.95));
    // prefer rooms the player isn't in
    let pool = cands.filter(a => !playerRoom || a.room !== playerRoom.id);
    if (!pool.length) pool = cands;
    if (!pool.length) return false;
    const a = pool[Math.floor(Math.random() * pool.length)];
    a.apply(); a.active = true; a.age = 0;
    this.active.push(a);
    void cam;
    return true;
  }

  update(dt) {
    if (this.g.hourF < 0.08) return; // quiet first minutes
    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.trySpawn()) this.timer = this.spawnInterval(); else this.timer = 3;
    }
    for (const a of this.active) a.age += dt;
    // TV static animation
    if (this.tv.on) {
      const { ctx, c, tex } = this.tv.st;
      const img = ctx.createImageData(c.width, c.height);
      for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
      ctx.putImageData(img, 0, 0);
      if (Math.random() < 0.08) { // face flash
        ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.beginPath(); ctx.ellipse(80, 60, 28, 36, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(68, 52, 6, 4); ctx.fillRect(86, 52, 6, 4);
      }
      tex.needsUpdate = true;
      this.tv.light.intensity = 0.6 + Math.random() * 0.8;
    }
    if (this.knives.visible) this.knives.children.forEach((k, i) => { k.position.y = Math.sin(this.g.time * 1.5 + i) * 0.06; k.rotation.y += dt * 0.3; });
  }

  // returns anomaly captured by photo (or null)
  photograph() {
    let best = null, bestScore = 0;
    for (const a of this.active) {
      const sc = this.g.viewScore(a.pos, 11);
      if (sc > bestScore) { bestScore = sc; best = a; }
    }
    if (best && bestScore > 0.55) {
      best.revert(); best.active = false;
      this.active.splice(this.active.indexOf(best), 1);
      this.found++;
      return best;
    }
    return null;
  }

  reset() { for (const a of this.active) { a.revert(); a.active = false; } this.active.length = 0; }
}

function mirrorFace() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320; const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 150, 10, 128, 150, 130);
  g.addColorStop(0, 'rgba(160,175,175,0.95)'); g.addColorStop(0.6, 'rgba(90,100,100,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(128, 150, 90, 120, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#000';
  ctx.beginPath(); ctx.ellipse(95, 130, 18, 24, 0, 0, 7); ctx.ellipse(161, 130, 18, 24, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(128, 215, 22, 38, 0, 0, 7); ctx.fill();
  // hair
  ctx.strokeStyle = 'rgba(0,0,0,0.9)';
  for (let i = 0; i < 160; i++) { ctx.lineWidth = Math.random() * 2; const x = 30 + Math.random() * 196; ctx.beginPath(); ctx.moveTo(128 + (x - 128) * 0.5, 20); ctx.quadraticCurveTo(x, 120, x + (Math.random() - 0.5) * 40, 320); ctx.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
