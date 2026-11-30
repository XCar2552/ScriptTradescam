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
    this.add({ id: 'photo_faces', type: 'picture', name: 'รูปครอบครัวไม่มีหน้า', room: 'living', pos: R.photo.pos,
      apply: () => { R.photo.mesh.material.map = R.photo.tex.faceless; R.photo.mesh.material.needsUpdate = true; },
      revert: () => { R.photo.mesh.material.map = R.photo.tex.normal; R.photo.mesh.material.needsUpdate = true; } });
    // 2. รูปครอบครัว — มีคนเพิ่มมา
    this.add({ id: 'photo_extra', type: 'picture', name: 'มีคนเพิ่มในรูปครอบครัว', room: 'living', pos: R.photo.pos, conflicts: ['photo_faces'],
      apply: () => { R.photo.mesh.material.map = R.photo.tex.extra; R.photo.mesh.material.needsUpdate = true; },
      revert: () => { R.photo.mesh.material.map = R.photo.tex.normal; R.photo.mesh.material.needsUpdate = true; } });
    // 3. ภาพวาด — ผู้หญิงยืนในน้ำ
    this.add({ id: 'painting', type: 'picture', name: 'ผู้หญิงในภาพวาด', room: 'living', pos: R.painting.pos,
      apply: () => { R.painting.mesh.material.map = R.painting.tex.figure; R.painting.mesh.material.needsUpdate = true; },
      revert: () => { R.painting.mesh.material.map = R.painting.tex.normal; R.painting.mesh.material.needsUpdate = true; } });
    // 4. นาฬิกาเดินถอยหลัง
    this.add({ id: 'clock', type: 'moved', name: 'นาฬิกาตั้งพื้นเอียง', room: 'living', pos: R.clock.pos,
      apply: () => { R.clock.group.rotation.z = 0.2; R.clock.group.position.x = 2.45; }, revert: () => { R.clock.group.rotation.z = 0; R.clock.group.position.x = 2.6; } });
    // 5. เก้าอี้หันหน้าเข้ากำแพง
    const ch = R.radioChair, chRot = ch.rotation.y, chPos = ch.position.clone();
    this.add({ id: 'chair', type: 'moved', name: 'เก้าอี้หันเข้าหากำแพง', room: 'living', pos: V(chPos.x, 0.6, chPos.z),
      apply: () => { ch.rotation.y = Math.PI; ch.position.set(-1.5, 0, -1.4); }, revert: () => { ch.rotation.y = chRot; ch.position.copy(chPos); } });
    // 6. ทีวีเปิดเอง
    const st = TX.staticCanvas();
    const tvLight = new THREE.PointLight(0x9ab0ff, 0, 4, 2); tvLight.position.set(3.1, 0.9, 2.2); s.add(tvLight);
    this.tv = { st, light: tvLight, on: false };
    this.add({ id: 'tv', type: 'device', name: 'ทีวีเปิดเอง', room: 'living', pos: V(3.4, 0.85, 2.2),
      apply: () => { this.tv.on = true; R.tvScreen.visible = true; R.tvScreen.material.map = st.tex; R.tvScreen.material.emissiveMap = st.tex; R.tvScreen.material.emissive.set(0xffffff); R.tvScreen.material.emissiveIntensity = 1.4; R.tvScreen.material.needsUpdate = true; this.tvSound = this.g.audio.started && this.g.audio.loopSource(V(3.4, 0.85, 2.2), (gn) => { const n = this.g.audio.noise('white'); const bp = this.g.audio.ctx.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 1500; n.connect(bp).connect(gn); n.start(); }); this.tvSound && this.tvSound.set(0.05); },
      revert: () => { this.tv.on = false; R.tvScreen.visible = false; R.tvScreen.material.map = null; R.tvScreen.material.emissiveMap = null; R.tvScreen.material.emissive.set(0x000000); R.tvScreen.material.needsUpdate = true; tvLight.intensity = 0; if (this.tvSound) { this.tvSound.set(0, 0.05); this.tvSound = null; } } });
    // 7. ตุ๊กตานั่งบนโซฟา
    const doll = makeDoll(); doll.position.set(-0.7, 0.47, 2.65); doll.rotation.y = Math.PI / 2; doll.visible = false; s.add(doll);
    this.add({ id: 'doll', type: 'extra', name: 'ตุ๊กตานั่งบนโซฟา', room: 'living', pos: V(-0.7, 0.7, 2.65),
      apply: () => { doll.visible = true; }, revert: () => { doll.visible = false; } });
    // 8. รอยมือที่หน้าต่าง
    const hpTex = TX.handprints();
    const hp = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.2), new THREE.MeshStandardMaterial({ map: hpTex, transparent: true, depthWrite: false, roughness: 0.4 }));
    hp.position.set(3.9, 1.55, 0.5); hp.rotation.y = -Math.PI / 2; hp.visible = false; s.add(hp);
    this.add({ id: 'hands', type: 'picture', name: 'รอยมือบนกระจก', room: 'living', pos: V(3.9, 1.55, 0.5),
      irOnly: true, apply: () => { hp.userData.on = true; }, revert: () => { hp.userData.on = false; hp.visible = false; } });
    this.irMeshes = [hp];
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
    this.add({ id: 'knives', type: 'moved', name: 'มีดลอยกลางอากาศ', room: 'kitchen', pos: V(-7, 1.5, 2.5),
      apply: () => { knives.visible = true; }, revert: () => { knives.visible = false; } });
    // 10. ตู้เย็นเปิดค้าง แสงแดง
    this.add({ id: 'fridge', type: 'door', name: 'ตู้เย็นเปิดเอง', room: 'kitchen', pos: R.fridge.pos,
      apply: () => { R.fridge.door.rotation.y = -1.6; R.fridge.light.intensity = 2.5; R.fridge.inside.emissiveIntensity = 1; },
      revert: () => { R.fridge.door.rotation.y = 0; R.fridge.light.intensity = 0; R.fridge.inside.emissiveIntensity = 0; } });
    // 11. เก้าอี้ครัวไปติดเพดาน
    const kc = R.kitchenChair.obj;
    this.add({ id: 'ceiling_chair', type: 'moved', name: 'เก้าอี้ติดเพดาน', room: 'kitchen', pos: V(-7, 2.6, 3.25),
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
    this.add({ id: 'extra_door', type: 'door', name: 'ประตูที่ไม่ควรมีอยู่', room: 'hall', pos: V(1.1, 1.2, -8.6),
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
    this.add({ id: 'shoes', type: 'extra', name: 'รองเท้าเด็กเรียงเข้าห้อง', room: 'hall', pos: V(-0.65, 0.1, -8.2),
      apply: () => { shoes.visible = true; }, revert: () => { shoes.visible = false; } });
    // 14. รูปในทางเดินกลับหัว
    this.add({ id: 'hall_photos', type: 'picture', name: 'รูปในทางเดินกลับหัว', room: 'hall', pos: V(1.1, 1.7, -5.0),
      apply: () => { for (const f of R.hallPhotos) f.rotation.z = Math.PI; }, revert: () => { for (const f of R.hallPhotos) f.rotation.z = 0; } });
    // 15. เขียนด้วยเลือด "ต้นอยู่ไหน"
    const bt = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.64), new THREE.MeshStandardMaterial({ map: TX.bloodText('ต้นอยู่ไหน'), transparent: true, depthWrite: false, roughness: 0.3 }));
    bt.position.set(-4.95, 1.85, -6.1); bt.rotation.y = Math.PI; bt.visible = false; s.add(bt);
    this.add({ id: 'blood', type: 'picture', name: 'ข้อความเลือดบนผนัง', room: 'child', pos: V(-4.95, 1.85, -6.1),
      apply: () => { bt.visible = true; }, revert: () => { bt.visible = false; } });
    // 16. ลูกบอลกลิ้งไปติดเพดาน
    const ball = R.ball, ballPos = ball.position.clone();
    this.add({ id: 'ball', type: 'moved', name: 'ลูกบอลลอยค้าง', room: 'child', pos: V(-3.3, 1.6, -8.2),
      apply: () => { ball.position.set(-3.3, 1.6, -8.2); }, revert: () => { ball.position.copy(ballPos); } });
    // 17. หน้าในกระจกห้องน้ำ
    const mf = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.5), new THREE.MeshBasicMaterial({ map: mirrorFace(), transparent: true, opacity: 0.85, depthWrite: false }));
    mf.position.set(0, 0.02, 0.006); mf.visible = false; R.mirror.group.add(mf);
    this.add({ id: 'mirror', type: 'entity', name: 'ใบหน้าในกระจก', room: 'bath', pos: R.mirror.pos,
      apply: () => { mf.visible = true; }, revert: () => { mf.visible = false; } });
    // 18. ผมล้นออกจากโอ่ง
    const hairM = new THREE.MeshStandardMaterial({ map: TX.hairTexture('#000'), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, color: 0x444444, roughness: 0.3 });
    const jh = new THREE.Group(); jh.position.copy(R.jar.pos); jh.visible = false; s.add(jh);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.75), hairM);
      pl.position.set(Math.sin(a) * 0.3, -0.3, Math.cos(a) * 0.3); pl.rotation.y = a; pl.rotation.x = 0.25; jh.add(pl);
    }
    this.add({ id: 'jar_hair', type: 'extra', name: 'ผมล้นออกจากโอ่ง', room: 'bath', pos: R.jar.pos,
      apply: () => { jh.visible = true; }, revert: () => { jh.visible = false; } });
    // 19. ก้อนรูปคนใต้ผ้าห่ม
    const lump = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.1, 6, 12), w.M.blanket); lump.rotation.z = Math.PI / 2; lump.position.set(4.75, 0.72, -7.75); lump.scale.set(1, 1, 0.7); lump.visible = false; lump.castShadow = true; s.add(lump);
    this.add({ id: 'bed_lump', type: 'entity', name: 'มีคนนอนอยู่ใต้ผ้าห่ม', room: 'master', pos: V(4.75, 0.8, -7.75),
      apply: () => { lump.visible = true; }, revert: () => { lump.visible = false; } });
    // 20. ไฟห้องนอนเป็นสีแดง
    this.add({ id: 'red_light', type: 'device', name: 'ไฟห้องนอนกลายเป็นสีแดง', room: 'master', pos: V(3.6, 2.4, -6),
      apply: () => { w.setLightColor('master', 0xff1a0a); }, revert: () => { w.setLightColor('master', null); } });
    // 21. รอยเท้าเปียกในทางเดิน
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 2.4), new THREE.MeshStandardMaterial({ map: TX.footprints(), transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.3 }));
    fp.rotation.x = -Math.PI / 2; fp.position.set(0.1, 0.02, -4.2); fp.visible = false; s.add(fp);
    this.add({ id: 'footprints', type: 'picture', name: 'รอยเท้าเปียก', room: 'hall', pos: V(0.1, 0.1, -4.2),
      irOnly: true, apply: () => { fp.userData.on = true; }, revert: () => { fp.userData.on = false; fp.visible = false; } });
    this.irMeshes.push(fp);
    this.defineMore(V, w, s, R);
    this.defineAttic(V, w, s, R);
  }

  defineMore(V, w, s, R) {
    // ---- วัตถุหายไป ----
    const hide = (objs) => ({ apply: () => objs.forEach(o => o.visible = false), revert: () => objs.forEach(o => o.visible = true) });
    this.add({ id: 'bear_gone', type: 'missing', name: 'ตุ๊กตาหมีหายไป', room: 'child', pos: V(-5.6, 0.6, -9.4), ...hide([R.bear]) });
    this.add({ id: 'plant_gone', type: 'missing', name: 'กระถางต้นไม้หายไป', room: 'living', pos: V(3.6, 0.6, 5.5), ...hide(R.plant) });
    this.add({ id: 'phone_gone', type: 'missing', name: 'โทรศัพท์บ้านหายไป', room: 'hall', pos: V(0.85, 0.8, -2.7), ...hide([R.phone]) });
    this.add({ id: 'kchair_gone', type: 'missing', name: 'เก้าอี้ครัวหายไป', room: 'kitchen', pos: V(-7, 0.5, 1.75), ...hide([R.kitchenChair1]) });
    // ---- พัดลมเพดานหมุนกลับด้าน/เร็วผิดปกติ ----
    this.add({ id: 'fan', type: 'device', name: 'พัดลมเพดานหมุนเร็วผิดปกติ', room: 'living', pos: V(-1.2, 2.6, 0.9),
      apply: () => { R.fan.speed = -14; }, revert: () => { R.fan.speed = 2.2; } });
    // ---- ประตูห้องต้นปิดเอง ----
    const cd = (w.doors || []).find(d => d.name === 'ห้องต้น');
    if (cd) this.add({ id: 'child_door', type: 'door', name: 'ประตูห้องต้นปิดเอง', room: 'hall', pos: V(-1.2, 1.1, -8.55),
      apply: () => { cd.target = 0; }, revert: () => { cd.target = cd.openAngle; } });
    // ---- หน้าบ้าน: เงาคนยืนในสวน / เทียนศาลกลายเป็นสีแดง / ใบหน้าที่หน้าต่างครัว ----
    const fig = new THREE.Group(); fig.position.set(5.0, 0, 8.6); fig.visible = false; s.add(fig);
    const shM = new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 1 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.5, 6, 12), shM); body.position.y = 1.0; fig.add(body);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), shM); hd.position.y = 2.05; hd.scale.y = 1.2; fig.add(hd);
    for (const sx of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 1.1, 8), shM); a.position.set(sx * 0.25, 1.15, 0); a.rotation.z = sx * 0.08; fig.add(a); }
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), eyeM); e.position.set(sx * 0.05, 2.08, 0.14); fig.add(e); }
    fig.lookAt(8.2, 0, 13.5);
    fig.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.add({ id: 'yard_figure', type: 'entity', name: 'เงาคนยืนในสวน', room: 'yard', pos: V(5.0, 1.4, 8.6), apply: () => { fig.visible = true; }, revert: () => { fig.visible = false; } });
    this.add({ id: 'candle_red', type: 'device', name: 'เทียนศาลพระภูมิเป็นสีแดง', room: 'yard', pos: V(5.5, 1.5, 11),
      apply: () => { R.candle.override = new THREE.Color(0xff0a0a); }, revert: () => { R.candle.override = null; } });
    const faceTex = mirrorFace();
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.62), new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, opacity: 0.9, depthWrite: false }));
    wf.position.set(-10.12, 1.55, 1.8); wf.rotation.y = Math.PI / 2; wf.visible = false; s.add(wf);
    this.add({ id: 'window_face', type: 'entity', name: 'ใบหน้าที่หน้าต่างครัว', room: 'kitchen', pos: V(-10.0, 1.55, 1.8), apply: () => { wf.visible = true; }, revert: () => { wf.visible = false; } });
  }

  defineAttic(V, w, s, R) {
    const Y = R.atticShoes.y - 0.05;
    const doll = makeDoll(); doll.position.set(-3.4, Y + 0.12, -7.3); doll.rotation.y = 0.4; doll.scale.setScalar(1.3); doll.visible = false; s.add(doll);
    this.add({ id: 'attic_doll', night: 2, type: 'extra', name: 'ตุ๊กตาบนที่นอนในฝ้า', room: 'attic', pos: V(-3.4, Y + 0.4, -7.3), apply: () => { doll.visible = true; }, revert: () => { doll.visible = false; } });
    const lump = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.95, 6, 12), w.M.blanket); lump.rotation.x = Math.PI / 2; lump.position.set(-3.6, Y + 0.22, -7.5); lump.scale.set(1, 1, 0.7); lump.visible = false; s.add(lump);
    this.add({ id: 'attic_lump', night: 2, type: 'entity', name: 'มีคนนอนอยู่บนที่นอนในฝ้า', room: 'attic', pos: V(-3.6, Y + 0.3, -7.5), apply: () => { lump.visible = true; }, revert: () => { lump.visible = false; } });
    this.add({ id: 'attic_red', night: 2, type: 'device', name: 'หลอดไฟบนฝ้าเป็นสีแดง', room: 'attic', pos: V(-0.4, Y + 1.6, -3.6), apply: () => { w.setLightColor('attic', 0xff1a0a); }, revert: () => { w.setLightColor('attic', null); } });
    const sp = R.atticShoes;
    this.add({ id: 'attic_shoes', night: 2, type: 'missing', name: 'รองเท้าเด็กบนฝ้าหายไป', room: 'attic', pos: sp.clone(), apply: () => { this.atticShoes.forEach(m => m.visible = false); }, revert: () => { this.atticShoes.forEach(m => m.visible = true); } });
    this.atticShoes = [];
    s.traverse(o => { if (o.isMesh && o.geometry && o.geometry.parameters && Math.abs(o.position.z - sp.z) < 0.05 && Math.abs(o.position.y - sp.y + 0.02) < 0.05) this.atticShoes.push(o); });
  }

  spawnInterval() {
    const h = this.g.diff;
    return Math.max(15, 34 - h * 4.2) * (0.75 + Math.random() * 0.5);
  }

  trySpawn(forceRoom) {
    const n = this.g.night.n;
    const cands = this.list.filter(a => !a.active && (!a.night || a.night <= n) && (!forceRoom || a.room === forceRoom)
      && !(a.conflicts && a.conflicts.some(id => this.list.find(b => b.id === id).active))
      && !this.list.some(b => b.active && b.conflicts && b.conflicts.includes(a.id))
      && (forceRoom || !(this.g.monitorUp && this.g.cam === a.room)));
    // prefer cameras the player hasn't looked at recently
    let pool = forceRoom ? cands : cands.filter(a => (this.g.lastSeen[a.room] || 0) < this.g.time - 6);
    if (!pool.length) pool = cands;
    if (!pool.length) return false;
    const a = pool[Math.floor(Math.random() * pool.length)];
    a.apply(); a.active = true; a.age = 0;
    this.active.push(a);
    return true;
  }

  update(dt) {
    for (const m of this.irMeshes) m.visible = !!m.userData.on && this.g.ir && this.g.monitorUp;
    if (this.g.hourF < 0.06) return; // quiet first minutes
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

  // CCTV report: room of the current camera + chosen type
  report(room, type) {
    const a = this.active.find(x => x.room === room && x.type === type && (!x.irOnly || this.g.ir));
    if (!a) return null;
    a.revert(); a.active = false;
    this.active.splice(this.active.indexOf(a), 1);
    this.found++;
    return a;
  }

  reset() { for (const a of this.active) { a.revert(); a.active = false; } this.active.length = 0; }
  hasIn(room) { return this.active.some(a => a.room === room); }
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
