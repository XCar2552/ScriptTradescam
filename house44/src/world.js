// บ้านเลขที่ 44 — สร้างบ้าน เฟอร์นิเจอร์ แสง และ collision ทั้งหมดด้วยโค้ด
import * as THREE from 'three';
import * as TX from './textures.js';

export const H = 3.0;      // wall height
const T = 0.15;            // wall thickness

export const ROOMS = [
  { id: 'living', name: 'ห้องนั่งเล่น', x0: -4, x1: 4, z0: -2, z1: 6 },
  { id: 'kitchen', name: 'ห้องครัว', x0: -10, x1: -4, z0: -2, z1: 6 },
  { id: 'hall', name: 'ทางเดิน', x0: -1.2, x1: 1.2, z0: -10, z1: -2 },
  { id: 'child', name: 'ห้องของต้น', x0: -6, x1: -1.2, z0: -10, z1: -6 },
  { id: 'bath', name: 'ห้องน้ำ', x0: -6, x1: -1.2, z0: -6, z1: -2 },
  { id: 'master', name: 'ห้องนอนใหญ่', x0: 1.2, x1: 6, z0: -10, z1: -2 },
];

export function roomAt(x, z) {
  for (const r of ROOMS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r;
  return null;
}

function scaleBoxUV(geo, w, h, d, s, ox = 0, oy = 0, oz = 0) {
  const uv = geo.attributes.uv;
  const dims = [[d, h, oz, oy], [d, h, oz, oy], [w, d, ox, oz], [w, d, ox, oz], [w, h, ox, oy], [w, h, ox, oy]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    uv.setXY(k, (dims[f][2] + uv.getX(k) * dims[f][0]) / s, (dims[f][3] + uv.getY(k) * dims[f][1]) / s);
  }
  uv.needsUpdate = true;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];      // {minX,maxX,minZ,maxZ,active}
    this.occluders = [];      // meshes that block sight (walls, doors)
    this.interactables = [];
    this.lights = {};
    this.refs = {};
    this.hidingSpots = [];
    this.anim = [];           // per-frame callbacks
    this.build();
  }

  // ---------- helpers ----------
  mat(opts) { return new THREE.MeshStandardMaterial(opts); }

  box(w, h, d, mat, x, y, z, { uvScale = 0, parent = this.scene, shadow = true, collide = false, occlude = false, ry = 0 } = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (uvScale) scaleBoxUV(g, w, h, d, uvScale, x - w / 2, y - h / 2, z - d / 2);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    if (collide) this.addCollider(x, z, w, d, ry);
    if (occlude) this.occluders.push(m);
    return m;
  }

  cyl(rt, rb, h, mat, x, y, z, seg = 16, parent = this.scene) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }

  addCollider(x, z, w, d, ry = 0, pad = 0) {
    // rotated by 90deg swaps
    const swap = Math.abs(Math.sin(ry)) > 0.7;
    const hw = (swap ? d : w) / 2 + pad, hd = (swap ? w : d) / 2 + pad;
    const c = { minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, active: true };
    this.colliders.push(c);
    return c;
  }

  addInteract(o) { o.enabled = o.enabled || (() => true); this.interactables.push(o); return o; }

  // ---------- build ----------
  build() {
    this.makeMaterials();
    this.buildShell();
    this.buildWalls();
    this.buildLiving();
    this.buildKitchen();
    this.buildHall();
    this.buildChild();
    this.buildBath();
    this.buildMaster();
    this.buildExterior();
    this.buildLights();
    this.buildDust();
  }

  makeMaterials() {
    const floorTex = TX.woodFloor(); floorTex.repeat.set(1, 1);
    this.M = {
      floor: this.mat({ map: floorTex, roughness: 0.78, bumpMap: floorTex, bumpScale: 1.2, color: 0xb09a88 }),
      wall: this.mat({ map: TX.stainedWallpaper([86, 96, 80]), roughness: 0.92, color: 0xc8c0b0 }),
      wallBed: this.mat({ map: TX.stainedWallpaper([96, 80, 78]), roughness: 0.92, color: 0xc0b8b0 }),
      wallChild: this.mat({ map: TX.stainedWallpaper([70, 88, 104]), roughness: 0.92, color: 0xc0c0c0 }),
      panel: this.mat({ map: TX.woodPanel(), roughness: 0.6, color: 0xa08070 }),
      ceiling: this.mat({ map: TX.ceiling(), roughness: 0.95, color: 0x908a80 }),
      tile: this.mat({ map: TX.tiles([140, 150, 140], 64), roughness: 0.35, color: 0xa0a8a0 }),
      tileWall: this.mat({ map: TX.tiles([150, 170, 170], 48), roughness: 0.3, color: 0x9aa8a8 }),
      wood: this.mat({ map: TX.woodPanel(), roughness: 0.55, color: 0x8a6048 }),
      woodDark: this.mat({ map: TX.woodPanel(), roughness: 0.5, color: 0x4a3025 }),
      trim: this.mat({ color: 0x2a1a10, roughness: 0.5 }),
      sofa: this.mat({ map: TX.fabric([88, 26, 22]), roughness: 0.95 }),
      blanketBlue: this.mat({ map: TX.fabric([40, 62, 96]), roughness: 0.95 }),
      blanket: this.mat({ map: TX.fabric([120, 100, 70]), roughness: 0.95 }),
      white: this.mat({ color: 0xc8c4b8, roughness: 0.6 }),
      ceramic: this.mat({ color: 0xd8dcd6, roughness: 0.15, metalness: 0.05 }),
      metal: this.mat({ color: 0x777777, roughness: 0.35, metalness: 0.85 }),
      black: this.mat({ color: 0x050505, roughness: 0.6 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0x8899aa, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false }),
      jar: this.mat({ color: 0x4a2a14, roughness: 0.25, metalness: 0.15 }),
      water: this.mat({ color: 0x0a1a1e, roughness: 0.02, metalness: 0.6 }),
      mirror: this.mat({ color: 0x9aa4ae, roughness: 0.06, metalness: 1.0 }),
      grass: this.mat({ color: 0x0c140c, roughness: 1 }),
    };
    // mirror gets a fake environment so it reads as a mirror
    const env = new THREE.CubeTextureLoader();
    void env;
  }

  buildShell() {
    const { M } = this;
    // floor (whole footprint) — UVs scaled to world meters
    const fg = new THREE.PlaneGeometry(16, 16);
    fg.rotateX(-Math.PI / 2);
    const uv = fg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 16 / 2.4, uv.getY(i) * 16 / 2.4);
    const floor = new THREE.Mesh(fg, M.floor);
    floor.position.set(-2, 0, -2); floor.receiveShadow = true; this.scene.add(floor);
    this.floor = floor;
    // tile overlays
    for (const [x0, x1, z0, z1] of [[-10, -4, -2, 6], [-6, -1.2, -6, -2]]) {
      const w = x1 - x0, d = z1 - z0;
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
      const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 1.6, u.getY(i) * d / 1.6);
      const m = new THREE.Mesh(g, M.tile); m.position.set((x0 + x1) / 2, 0.005, (z0 + z1) / 2); m.receiveShadow = true; this.scene.add(m);
    }
    // ceiling
    const cg = new THREE.PlaneGeometry(16, 16); cg.rotateX(Math.PI / 2);
    const cu = cg.attributes.uv; for (let i = 0; i < cu.count; i++) cu.setXY(i, cu.getX(i) * 16 / 3, cu.getY(i) * 16 / 3);
    const ceil = new THREE.Mesh(cg, M.ceiling); ceil.position.set(-2, H, -2); ceil.receiveShadow = true; ceil.castShadow = true;
    this.scene.add(ceil); this.occluders.push(ceil);
    // roof slab to keep moonlight from leaking through ceiling
    const roof = this.box(17, 0.2, 17, M.black, -2, H + 0.12, -2, { shadow: true });
    roof.visible = true;
  }

  // wall builder: axis 'x' runs along X at fixed z; axis 'z' runs along Z at fixed x
  wall(axis, fixed, a, b, openings = [], mat = this.M.wall) {
    openings.sort((p, q) => p.a - q.a);
    let cur = a;
    const piece = (s, e, y0, y1, collide) => {
      const len = e - s, mid = (s + e) / 2, h = y1 - y0, y = (y0 + y1) / 2;
      let m;
      if (axis === 'x') m = this.box(len, h, T, mat, mid, y, fixed, { uvScale: 1.6, occlude: true });
      else m = this.box(T, h, len, mat, fixed, y, mid, { uvScale: 1.6, occlude: true });
      if (collide) {
        if (axis === 'x') this.addCollider(mid, fixed, len, T + 0.1);
        else this.addCollider(fixed, mid, T + 0.1, len);
      }
      // wainscot panel, chair rail & baseboard
      if (y0 < 0.01) {
        const wh = Math.min(y1, 1.0);
        if (axis === 'x') {
          this.box(len, wh, T + 0.03, this.M.panel, mid, wh / 2, fixed, { uvScale: 1.2, shadow: false });
          if (y1 > 1.0) this.box(len, 0.06, T + 0.07, this.M.trim, mid, 1.0, fixed, { shadow: false });
          this.box(len, 0.12, T + 0.06, this.M.trim, mid, 0.06, fixed, { shadow: false });
        } else {
          this.box(T + 0.03, wh, len, this.M.panel, fixed, wh / 2, mid, { uvScale: 1.2, shadow: false });
          if (y1 > 1.0) this.box(T + 0.07, 0.06, len, this.M.trim, fixed, 1.0, mid, { shadow: false });
          this.box(T + 0.06, 0.12, len, this.M.trim, fixed, 0.06, mid, { shadow: false });
        }
      }
      return m;
    };
    for (const op of openings) {
      if (op.a > cur) piece(cur, op.a, 0, H, true);
      if (op.bottom > 0) piece(op.a, op.b, 0, op.bottom, true);
      if (op.top < H) piece(op.a, op.b, op.top, H, false);
      if (op.kind === 'window') { this.window(axis, fixed, op); if (op.bottom > 0) { /* sill collides already */ } else { if (axis === 'x') this.addCollider((op.a + op.b) / 2, fixed, op.b - op.a, T); else this.addCollider(fixed, (op.a + op.b) / 2, T, op.b - op.a); } }
      if (op.kind === 'door') this.doorFrame(axis, fixed, op);
      cur = op.b;
    }
    if (cur < b) piece(cur, b, 0, H, true);
  }

  window(axis, fixed, op) {
    const w = op.b - op.a, h = op.top - op.bottom, mid = (op.a + op.b) / 2, y = (op.top + op.bottom) / 2;
    const { M } = this;
    const g = new THREE.Group(); this.scene.add(g);
    if (axis === 'x') g.position.set(mid, y, fixed); else { g.position.set(fixed, y, mid); g.rotation.y = Math.PI / 2; }
    const fr = 0.07;
    this.box(w, fr, T + 0.06, M.woodDark, 0, h / 2 - fr / 2, 0, { parent: g });
    this.box(w + 0.1, fr, T + 0.16, M.woodDark, 0, -h / 2 + fr / 2, 0, { parent: g });
    this.box(fr, h, T + 0.06, M.woodDark, -w / 2 + fr / 2, 0, 0, { parent: g });
    this.box(fr, h, T + 0.06, M.woodDark, w / 2 - fr / 2, 0, 0, { parent: g });
    this.box(0.04, h, 0.05, M.woodDark, 0, 0, 0, { parent: g });   // mullion
    this.box(w, 0.04, 0.05, M.woodDark, 0, h * 0.15, 0, { parent: g });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.glass);
    glass.castShadow = false; g.add(glass);
    // iron bars (เหล็กดัด)
    for (let i = 1; i < 6; i++) this.box(0.015, h, 0.015, M.metal, -w / 2 + i * w / 6, 0, -0.1, { parent: g, shadow: true });
    // thin curtain on one side
    const cm = this.mat({ color: 0x4a3a2e, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
    const cg = new THREE.PlaneGeometry(w * 0.35, h + 0.3, 24, 4);
    const p = cg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 45) * 0.035 + Math.sin(p.getX(i) * 13 + p.getY(i)) * 0.02);
    cg.computeVertexNormals();
    const cur = new THREE.Mesh(cg, cm); cur.position.set(-w / 2 + w * 0.17, 0.05, 0.12); cur.castShadow = true; g.add(cur);
    (this.windows || (this.windows = [])).push({ group: g, axis, fixed, mid, y, w, h, curtain: cur });
    return g;
  }

  doorFrame(axis, fixed, op) {
    const w = op.b - op.a, mid = (op.a + op.b) / 2, M = this.M;
    const g = new THREE.Group(); this.scene.add(g);
    if (axis === 'x') g.position.set(mid, 0, fixed); else { g.position.set(fixed, 0, mid); g.rotation.y = Math.PI / 2; }
    this.box(0.08, op.top, T + 0.08, M.trim, -w / 2 - 0.02, op.top / 2, 0, { parent: g });
    this.box(0.08, op.top, T + 0.08, M.trim, w / 2 + 0.02, op.top / 2, 0, { parent: g });
    this.box(w + 0.2, 0.1, T + 0.08, M.trim, 0, op.top + 0.03, 0, { parent: g });
    if (op.leaf) this.doorLeaf(g, w, op, axis, fixed, mid);
  }

  doorLeaf(frame, w, op, axis, fixed, mid) {
    const pivot = new THREE.Group();
    pivot.position.set(-w / 2, 0, op.side * 0.04);
    frame.add(pivot);
    const leaf = this.box(w - 0.02, op.top - 0.03, 0.05, this.M.wood, w / 2, (op.top - 0.03) / 2, 0, { parent: pivot });
    this.box(0.06, 0.06, 0.12, this.M.metal, w - 0.12, 1.0, 0, { parent: pivot }); // knob
    // panels
    this.box(w * 0.6, 0.6, 0.07, this.M.woodDark, w / 2, 1.55, 0, { parent: pivot, shadow: false });
    this.box(w * 0.6, 0.6, 0.07, this.M.woodDark, w / 2, 0.6, 0, { parent: pivot, shadow: false });
    this.occluders.push(leaf);
    let col;
    if (axis === 'x') col = this.addCollider(mid, fixed, w, 0.2); else col = this.addCollider(fixed, mid, 0.2, w);
    const door = { pivot, open: op.open ?? true, angle: 0, target: 0, col, openAngle: (op.side || 1) * 1.75, name: op.name };
    door.angle = door.target = door.open ? door.openAngle : 0;
    pivot.rotation.y = door.angle; col.active = !door.open;
    const center = new THREE.Vector3(); frame.getWorldPosition(center); center.y = 1.1;
    this.addInteract({
      pos: center, radius: 0.6,
      prompt: () => door.open ? `ปิดประตู${door.name}` : `เปิดประตู${door.name}`,
      onUse: (g) => { door.open = !door.open; door.target = door.open ? door.openAngle : 0; door.col.active = !door.open; g.audio.doorCreak(center); }
    });
    this.anim.push((dt) => { door.angle += (door.target - door.angle) * Math.min(1, dt * 4); pivot.rotation.y = door.angle; });
    (this.doors || (this.doors = [])).push(door);
  }

  buildWalls() {
    const D = (a, b, extra = {}) => ({ a, b, bottom: 0, top: 2.2, kind: 'door', ...extra });
    const W = (a, b, bottom = 0.9, top = 2.2) => ({ a, b, bottom, top, kind: 'window' });
    const A = (a, b, top = 2.5) => ({ a, b, bottom: 0, top, kind: 'arch' });
    const M = this.M;
    // south exterior z=6
    this.wall('x', 6, -10, 4, [D(-0.6, 0.6), W(2, 3.4), W(-8, -6.5)]);
    // z=-2 : kitchen north (ext) / living north / bath south / hall opening / master south
    this.wall('x', -2, -10, -6, [W(-9.2, -7.8, 1.2, 2.2)]);
    this.wall('x', -2, -6, -1.2, []);
    this.wall('x', -2, -1.2, 1.2, [A(-1.2, 1.2, 2.6)]);
    this.wall('x', -2, 1.2, 6, [], M.wallBed);
    // between child & bath
    this.wall('x', -6, -6, -1.2, [], M.wallChild);
    // bathroom tile wainscot (inner faces)
    const tw = (x, z, w, ry) => { const g = new THREE.PlaneGeometry(w, 1.7); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 1.2, u.getY(i) * 1.7 / 1.2); const m = new THREE.Mesh(g, M.tileWall); m.position.set(x, 0.85, z); m.rotation.y = ry; m.receiveShadow = true; this.scene.add(m); };
    tw(-3.6, -5.9, 4.8, 0); tw(-3.6, -2.1, 4.8, Math.PI); tw(-5.9, -4, 3.8, Math.PI / 2);
    tw(-1.3, -2.8, 1.6, -Math.PI / 2); tw(-1.3, -5.3, 1.4, -Math.PI / 2);
    // north exterior
    this.wall('x', -10, -6, -1.2, [W(-4.5, -3)], M.wallChild);
    this.wall('x', -10, -1.2, 1.2, [W(-0.55, 0.55, 0.8, 2.3)]);
    this.wall('x', -10, 1.2, 6, [W(3, 4.5)], M.wallBed);
    // along Z
    this.wall('z', -10, -2, 6, [W(1, 2.5)]);
    this.wall('z', -4, -2, 6, [A(1, 2.6, 2.4)]);
    this.wall('z', 4, -2, 6, [W(-0.2, 1.2), W(3.2, 4.6)]);
    this.wall('z', -6, -10, -6, [W(-8.6, -7.4)], M.wallChild);
    this.wall('z', -6, -6, -2, [W(-4.5, -3.5, 1.6, 2.3)]);
    this.wall('z', -1.2, -10, -6, [D(-9, -8.1, { leaf: true, side: 1, name: 'ห้องต้น' })]);
    this.wall('z', -1.2, -6, -2, [D(-4.6, -3.7, { leaf: true, side: 1, name: 'ห้องน้ำ' })]);
    this.wall('z', 1.2, -10, -2, [D(-5, -4.1, { leaf: true, side: -1, name: 'ห้องนอน' })]);
    this.wall('z', 6, -10, -2, [W(-6.8, -5.4)], M.wallBed);
    // east piece of living north wall beyond x=4 is covered by master south wall
    // front door (locked)
    const fd = new THREE.Group(); fd.position.set(-0.6, 0, 6); this.scene.add(fd);
    this.box(1.18, 2.17, 0.07, M.woodDark, 0.6, 1.085, 0, { parent: fd, occlude: true });
    this.box(0.07, 0.07, 0.14, M.metal, 1.05, 1.0, 0, { parent: fd });
    this.addCollider(0, 6, 1.2, 0.3);
    this.addInteract({ pos: new THREE.Vector3(0, 1.1, 5.9), radius: 0.6, prompt: () => 'ประตูหน้าบ้าน', onUse: (g) => { g.audio.knock(new THREE.Vector3(0, 1.2, 6.3), 1, 0.4); g.toast('ประตูล็อกจากด้านนอก... ต้องอยู่จนถึงตีห้า'); } });
  }

  // -------- LIVING ROOM --------
  buildLiving() {
    const M = this.M, s = this.scene;
    // rug
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.6), this.mat({ map: TX.rug(), roughness: 1 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0.7, 0.012, 2.2); rug.receiveShadow = true; s.add(rug);
    // sofa (back on -x, faces +x)
    const sofa = new THREE.Group(); sofa.position.set(-0.6, 0, 2.2); s.add(sofa);
    this.box(0.85, 0.42, 2.0, M.sofa, 0, 0.21, 0, { parent: sofa });
    this.box(0.25, 0.95, 2.0, M.sofa, -0.32, 0.47, 0, { parent: sofa });
    this.box(0.85, 0.6, 0.22, M.sofa, 0, 0.3, -1.0, { parent: sofa });
    this.box(0.85, 0.6, 0.22, M.sofa, 0, 0.3, 1.0, { parent: sofa });
    this.box(0.55, 0.12, 0.9, M.sofa, 0.08, 0.48, -0.48, { parent: sofa });
    this.box(0.55, 0.12, 0.9, M.sofa, 0.08, 0.48, 0.48, { parent: sofa });
    this.addCollider(-0.6, 2.2, 0.9, 2.2);
    this.refs.sofa = sofa;
    // coffee table
    this.box(0.6, 0.05, 1.1, M.wood, 1.3, 0.45, 2.2, { collide: true });
    for (const [dx, dz] of [[-0.25, -0.5], [0.25, -0.5], [-0.25, 0.5], [0.25, 0.5]]) this.box(0.05, 0.43, 0.05, M.woodDark, 1.3 + dx, 0.215, 2.2 + dz);
    // TV cabinet + CRT
    this.box(0.5, 0.6, 1.3, M.woodDark, 3.65, 0.3, 2.2, { collide: true });
    const tv = new THREE.Group(); tv.position.set(3.62, 0.6, 2.2); s.add(tv);
    this.box(0.55, 0.48, 0.62, this.mat({ color: 0x2a2620, roughness: 0.5 }), 0, 0.24, 0, { parent: tv });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.34), this.mat({ color: 0x0b0d0c, roughness: 0.1, metalness: 0.3, emissive: 0x000000 }));
    scr.position.set(-0.28, 0.25, 0); scr.rotation.y = -Math.PI / 2; tv.add(scr);
    this.box(0.02, 0.25, 0.02, M.metal, 0, 0.6, -0.1, { parent: tv }).rotation.x = 0.4;
    this.box(0.02, 0.25, 0.02, M.metal, 0, 0.6, 0.1, { parent: tv }).rotation.x = -0.4;
    this.refs.tvScreen = scr; this.refs.tv = tv;
    // rocking chair (ยายผิน)
    const rc = this.rockingChair(); rc.position.set(-3.0, 0, 4.9); rc.rotation.y = Math.PI * 0.75; s.add(rc);
    this.refs.rockingChair = rc;
    this.addCollider(-3.0, 4.9, 0.8, 0.8);
    // radio cabinet + radio
    this.box(1.0, 0.8, 0.45, M.woodDark, -2.8, 0.4, -1.68, { collide: true });
    const radio = new THREE.Group(); radio.position.set(-2.8, 0.8, -1.7); s.add(radio);
    this.box(0.55, 0.32, 0.24, this.mat({ map: TX.woodPanel(), color: 0x6a3a20, roughness: 0.4 }), 0, 0.16, 0, { parent: radio });
    const grill = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.2), this.mat({ color: 0x3a3020, roughness: 0.9 }));
    grill.position.set(-0.13, 0.16, 0.121); radio.add(grill);
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.07), this.mat({ color: 0x302010, emissive: 0xffa040, emissiveIntensity: 1.2 }));
    dial.position.set(0.12, 0.2, 0.121); radio.add(dial);
    for (const dx of [0.06, 0.18]) { const k = this.cyl(0.025, 0.025, 0.03, M.metal, dx, 0.08, 0.13, 12, radio); k.rotation.x = Math.PI / 2; }
    this.refs.radio = radio; this.refs.radioDial = dial;
    // radio chair
    const chair = this.chair(M.wood); chair.position.set(-2.1, 0, -0.9); chair.rotation.y = Math.PI * 1.15; s.add(chair);
    this.refs.radioChair = chair;
    this.addCollider(-2.1, -0.9, 0.5, 0.5);
    // grandfather clock
    const clock = new THREE.Group(); clock.position.set(2.6, 0, -1.72); s.add(clock);
    this.box(0.58, 2.1, 0.4, M.woodDark, 0, 1.05, 0, { parent: clock });
    this.box(0.66, 0.12, 0.46, M.trim, 0, 2.12, 0, { parent: clock });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.22, 32), this.mat({ map: TX.clockFace(), roughness: 0.6 }));
    face.position.set(0, 1.75, 0.205); clock.add(face);
    const handMat = this.mat({ color: 0x111111 });
    const hh = new THREE.Group(); hh.position.set(0, 1.75, 0.215); clock.add(hh);
    const hm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.12, 0.005), handMat); hm.position.y = 0.06; hh.add(hm);
    const mh = new THREE.Group(); mh.position.set(0, 1.75, 0.22); clock.add(mh);
    const mm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.18, 0.005), handMat); mm.position.y = 0.09; mh.add(mm);
    const pend = new THREE.Group(); pend.position.set(0, 1.45, 0.21); clock.add(pend);
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.95), M.glass); glassPane.position.set(0, 0.95, 0.205); clock.add(glassPane);
    this.box(0.01, 0.75, 0.01, this.mat({ color: 0xa08040, metalness: 1, roughness: 0.3 }), 0, -0.37, 0, { parent: pend });
    const bob = this.cyl(0.07, 0.07, 0.015, this.mat({ color: 0xb09040, metalness: 1, roughness: 0.25 }), 0, -0.75, 0, 20, pend); bob.rotation.x = Math.PI / 2;
    this.refs.clock = { group: clock, hourHand: hh, minHand: mh, pendulum: pend, reverse: false, pos: new THREE.Vector3(2.6, 1.6, -1.5) };
    this.addCollider(2.6, -1.72, 0.6, 0.45);
    // display cabinet (west wall)
    this.box(0.4, 1.8, 1.2, M.woodDark, -3.75, 0.9, -0.6, { collide: true });
    for (let i = 0; i < 4; i++) { const b = this.cyl(0.05, 0.06, 0.2, this.mat({ color: [0x667766, 0x775544, 0x9a9a8a, 0x445566][i], roughness: 0.3 }), -3.7, 1.0 + (i % 2) * 0.5, -0.9 + i * 0.2); b.castShadow = true; }
    // family photo (west wall, facing +x)
    const photoTex = { normal: TX.familyPhoto('normal'), faceless: TX.familyPhoto('faceless'), extra: TX.familyPhoto('extra') };
    const photo = this.framed(0.8, 0.6, photoTex.normal, M.trim); photo.position.set(-3.9, 1.75, 4.2); photo.rotation.y = Math.PI / 2; s.add(photo);
    this.refs.photo = { mesh: photo.userData.pic, tex: photoTex, pos: new THREE.Vector3(-3.9, 1.75, 4.2) };
    // painting (south wall, facing -z)
    const paintTex = { normal: TX.painting('normal'), figure: TX.painting('figure') };
    const paint = this.framed(1.1, 0.78, paintTex.normal, this.mat({ color: 0x6a5020, metalness: 0.6, roughness: 0.4 })); paint.position.set(-2.3, 1.7, 5.9); paint.rotation.y = Math.PI; s.add(paint);
    this.refs.painting = { mesh: paint.userData.pic, tex: paintTex, pos: new THREE.Vector3(-2.3, 1.7, 5.9) };
    // shoe rack
    this.box(0.8, 0.4, 0.3, M.wood, 1.6, 0.2, 5.75, { collide: true });
    // side table + lamp near sofa
    this.box(0.4, 0.55, 0.4, M.woodDark, -0.6, 0.275, 0.7, { collide: true });
    // plant pot
    this.cyl(0.2, 0.15, 0.35, M.jar, 3.6, 0.175, 5.5);
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), this.mat({ color: 0x1a2a14, roughness: 0.9 })); leaves.position.set(3.6, 0.7, 5.5); leaves.scale.y = 1.4; leaves.castShadow = true; s.add(leaves);
    // hiding spot: behind sofa
    this.hidingSpots.push({ id: 'sofa', name: 'หลังโซฟา', room: 'living', pos: new THREE.Vector3(-1.2, 0.35, 2.2), eyes: new THREE.Vector3(-1.08, 0.75, 2.4), eyesDir: Math.PI / 2 });
  }

  rockingChair() {
    const g = new THREE.Group(), M = this.M;
    const wm = this.mat({ map: TX.woodPanel(), color: 0x6a4028, roughness: 0.5 });
    const rocker = new THREE.Group(); g.add(rocker);
    for (const dx of [-0.27, 0.27]) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.025, 6, 20, 0.9), wm);
      arc.rotation.y = Math.PI / 2; arc.rotation.x = 0; arc.position.set(dx, 1.03, 0);
      arc.rotateZ(-Math.PI / 2 - 0.45);
      arc.castShadow = true; rocker.add(arc);
      this.box(0.04, 0.45, 0.04, wm, dx, 0.25, -0.2, { parent: rocker });
      this.box(0.04, 0.45, 0.04, wm, dx, 0.25, 0.2, { parent: rocker });
      this.box(0.04, 0.95, 0.04, wm, dx, 0.85, -0.25, { parent: rocker }).rotation.x = -0.15;
      this.box(0.05, 0.04, 0.5, wm, dx, 0.68, 0.0, { parent: rocker });
    }
    // woven rattan seat & back
    const rattan = this.mat({ color: 0x8a6a3a, roughness: 0.95 });
    this.box(0.54, 0.04, 0.48, rattan, 0, 0.47, 0, { parent: rocker });
    const back = this.box(0.5, 0.7, 0.03, rattan, 0, 0.92, -0.29, { parent: rocker }); back.rotation.x = -0.15;
    g.userData.rocker = rocker;
    return g;
  }

  chair(mat) {
    const g = new THREE.Group();
    this.box(0.45, 0.04, 0.45, mat, 0, 0.45, 0, { parent: g });
    for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) this.box(0.04, 0.45, 0.04, mat, dx, 0.225, dz, { parent: g });
    this.box(0.04, 0.5, 0.04, mat, -0.2, 0.72, -0.2, { parent: g });
    this.box(0.04, 0.5, 0.04, mat, 0.2, 0.72, -0.2, { parent: g });
    this.box(0.44, 0.12, 0.03, mat, 0, 0.88, -0.2, { parent: g });
    this.box(0.44, 0.06, 0.03, mat, 0, 0.66, -0.2, { parent: g });
    return g;
  }

  framed(w, h, tex, frameMat) {
    const g = new THREE.Group();
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mat({ map: tex, roughness: 0.5 }));
    pic.position.z = 0.03; g.add(pic);
    const f = 0.06;
    this.box(w + f * 2, f, 0.05, frameMat, 0, h / 2 + f / 2, 0.01, { parent: g });
    this.box(w + f * 2, f, 0.05, frameMat, 0, -h / 2 - f / 2, 0.01, { parent: g });
    this.box(f, h, 0.05, frameMat, -w / 2 - f / 2, 0, 0.01, { parent: g });
    this.box(f, h, 0.05, frameMat, w / 2 + f / 2, 0, 0.01, { parent: g });
    g.userData.pic = pic;
    return g;
  }

  // -------- KITCHEN --------
  buildKitchen() {
    const M = this.M, s = this.scene;
    // counter along north wall
    this.box(3.6, 0.86, 0.6, M.wood, -8.0, 0.43, -1.62, { collide: true });
    this.box(3.7, 0.05, 0.66, this.mat({ color: 0x6a6a62, roughness: 0.35 }), -8.0, 0.885, -1.62);
    for (let i = 0; i < 4; i++) this.box(0.82, 0.7, 0.02, M.woodDark, -9.35 + i * 0.9, 0.42, -1.31);
    // sink
    this.box(0.6, 0.1, 0.45, M.metal, -8.4, 0.88, -1.62);
    const kTap = this.cyl(0.015, 0.015, 0.3, M.metal, -8.4, 1.05, -1.82);
    void kTap;
    // upper cabinets
    this.box(3.6, 0.7, 0.35, M.wood, -8.0, 2.05, -1.8);
    for (let i = 0; i < 4; i++) this.box(0.82, 0.62, 0.02, M.woodDark, -9.35 + i * 0.9, 2.05, -1.62);
    // pots, bottles
    this.cyl(0.14, 0.12, 0.18, M.metal, -7.3, 1.0, -1.65);
    this.cyl(0.04, 0.04, 0.28, this.mat({ color: 0x2a4a2a, roughness: 0.2, transparent: true, opacity: 0.8 }), -9.4, 1.05, -1.7);
    // knife block
    this.box(0.12, 0.2, 0.15, M.woodDark, -6.6, 1.0, -1.7);
    // fridge
    const fr = new THREE.Group(); fr.position.set(-9.55, 0, 4.8); s.add(fr);
    this.box(0.7, 1.7, 0.7, M.white, 0, 0.85, 0, { parent: fr });
    const fdPivot = new THREE.Group(); fdPivot.position.set(0.36, 0, 0.35); fr.add(fdPivot);
    this.box(0.03, 1.66, 0.68, M.white, 0, 0.85, -0.35, { parent: fdPivot });
    this.box(0.04, 0.3, 0.03, M.metal, 0.02, 1.1, -0.65, { parent: fdPivot });
    const fridgeLight = new THREE.PointLight(0xff2010, 0, 3, 2); fridgeLight.position.set(0.1, 1.2, 0); fr.add(fridgeLight);
    const insideMat = this.mat({ color: 0x220303, emissive: 0x550000, emissiveIntensity: 0 });
    const inside = this.box(0.6, 1.5, 0.02, insideMat, 0.0, 0.85, 0.28, { parent: fr }); inside.rotation.y = Math.PI / 2; inside.position.set(0.3, 0.85, 0);
    this.refs.fridge = { door: fdPivot, light: fridgeLight, inside: insideMat, pos: new THREE.Vector3(-9.2, 1.2, 4.8) };
    this.addCollider(-9.55, 4.8, 0.75, 0.75);
    // table + chairs
    this.box(1.4, 0.05, 0.8, M.wood, -7, 0.76, 2.5, { collide: true });
    for (const [dx, dz] of [[-0.6, -0.33], [0.6, -0.33], [-0.6, 0.33], [0.6, 0.33]]) this.box(0.05, 0.74, 0.05, M.woodDark, -7 + dx, 0.37, 2.5 + dz);
    const c1 = this.chair(M.wood); c1.position.set(-7, 0, 1.75); s.add(c1);
    const c2 = this.chair(M.wood); c2.position.set(-7, 0, 3.25); c2.rotation.y = Math.PI; s.add(c2);
    this.addCollider(-7, 1.75, 0.45, 0.45); const c2col = this.addCollider(-7, 3.25, 0.45, 0.45);
    this.refs.kitchenChair = { obj: c2, col: c2col };
    // plate + bowl on table
    this.cyl(0.12, 0.1, 0.02, M.ceramic, -7.3, 0.79, 2.4);
    this.cyl(0.08, 0.05, 0.06, M.ceramic, -6.7, 0.81, 2.6);
    // hiding spot
    this.hidingSpots.push({ id: 'sink', name: 'ตู้ใต้ซิงค์', room: 'kitchen', pos: new THREE.Vector3(-8.0, 0.4, -1.25), eyes: new THREE.Vector3(-7.95, 0.55, -1.29), eyesDir: 0 });
  }

  // -------- HALLWAY --------
  buildHall() {
    const M = this.M, s = this.scene;
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 7.2), this.mat({ map: TX.fabric([70, 30, 24]), roughness: 1 }));
    runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.011, -6.1); runner.receiveShadow = true; s.add(runner);
    // phone table
    this.box(0.4, 0.75, 0.4, M.woodDark, 0.85, 0.375, -2.7, { collide: true });
    const phone = this.box(0.2, 0.08, 0.15, this.mat({ color: 0x101010, roughness: 0.3 }), 0.85, 0.79, -2.7);
    void phone;
    // portraits
    const pt = TX.familyPhoto('normal');
    const hp = [];
    for (const [x, z, ry] of [[1.12, -3.1, -Math.PI / 2], [1.12, -7.0, -Math.PI / 2], [-1.12, -6.0, Math.PI / 2]]) {
      const f = this.framed(0.4, 0.3, pt, M.trim); f.position.set(x, 1.7, z); f.rotation.y = ry; s.add(f); hp.push(f);
    }
    this.refs.hallPhotos = hp;
    // attic hatch
    const hatch = new THREE.Group(); hatch.position.set(-0.45, H - 0.01, -5.0); s.add(hatch);
    const hatchLeaf = this.box(0.9, 0.04, 0.9, M.wood, 0.45, -0.02, 0, { parent: hatch });
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), M.black); hole.rotation.x = Math.PI / 2; hole.position.set(0, H - 0.005, -5.0); s.add(hole);
    this.box(1.0, 0.05, 0.05, M.trim, 0, H - 0.03, -5.47); this.box(1.0, 0.05, 0.05, M.trim, 0, H - 0.03, -4.53);
    this.refs.hatch = { pivot: hatch, leaf: hatchLeaf, open: 0, target: 0, pos: new THREE.Vector3(0, H, -5.0) };
    this.anim.push((dt) => { const h = this.refs.hatch; h.open += (h.target - h.open) * Math.min(1, dt * 2); hatch.rotation.z = -h.open * 1.2; });
    // pull cord
    this.box(0.01, 0.4, 0.01, this.mat({ color: 0x8a7a5a }), 0.35, H - 0.22, -5.0);
  }

  // -------- CHILD ROOM --------
  buildChild() {
    const M = this.M, s = this.scene;
    // bed
    this.box(1.0, 0.3, 1.9, M.wood, -5.45, 0.15, -8.95, { collide: true });
    this.box(0.95, 0.15, 1.85, M.blanketBlue, -5.45, 0.37, -8.95);
    this.box(0.6, 0.1, 0.35, M.white, -5.45, 0.49, -9.6);
    this.box(1.0, 0.7, 0.05, M.wood, -5.45, 0.35, -9.92);
    // teddy bear
    const bearM = this.mat({ color: 0x6a4a2a, roughness: 1 });
    const bear = new THREE.Group(); bear.position.set(-5.6, 0.5, -9.4); s.add(bear);
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), bearM); b1.position.y = 0.08; bear.add(b1);
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), bearM); b2.position.y = 0.21; bear.add(b2);
    for (const dx of [-0.05, 0.05]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), bearM); e.position.set(dx, 0.27, 0); bear.add(e); }
    bear.traverse(o => o.castShadow = true);
    // wardrobe
    const wr = new THREE.Group(); wr.position.set(-3.2, 0, -6.4); s.add(wr);
    this.box(1.0, 1.9, 0.55, M.woodDark, 0, 0.95, 0, { parent: wr });
    const wdL = this.box(0.49, 1.8, 0.03, M.wood, -0.25, 0.95, -0.29, { parent: wr });
    const wdR = this.box(0.49, 1.8, 0.03, M.wood, 0.25, 0.95, -0.29, { parent: wr });
    wdR.rotation.y = 0.12; wdR.position.x = 0.27;
    void wdL;
    this.addCollider(-3.2, -6.4, 1.05, 0.6);
    // school desk & chair
    this.box(0.9, 0.04, 0.5, M.wood, -2.1, 0.7, -9.65, { collide: true });
    for (const [dx, dz] of [[-0.4, -0.2], [0.4, -0.2], [-0.4, 0.2], [0.4, 0.2]]) this.box(0.04, 0.7, 0.04, M.metal, -2.1 + dx, 0.35, -9.65 + dz);
    const ch = this.chair(M.wood); ch.position.set(-2.1, 0, -9.1); ch.rotation.y = Math.PI; ch.scale.setScalar(0.85); s.add(ch);
    // school bag & books
    this.box(0.3, 0.35, 0.15, this.mat({ color: 0x1a2a4a, roughness: 0.9 }), -1.6, 0.18, -9.8);
    this.box(0.22, 0.04, 0.3, this.mat({ color: 0xaa3322 }), -2.3, 0.74, -9.65);
    // toy box with toys
    this.box(0.6, 0.35, 0.4, this.mat({ color: 0x8a3a2a, roughness: 0.7 }), -4.7, 0.175, -6.35, { collide: true });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), this.mat({ color: 0xc8a020, roughness: 0.5 })); ball.position.set(-3.3, 0.1, -8.2); ball.castShadow = true; s.add(ball);
    this.refs.ball = ball;
    // hiding spot: wardrobe
    this.hidingSpots.push({ id: 'wardrobe', name: 'ตู้เสื้อผ้าห้องต้น', room: 'child', pos: new THREE.Vector3(-3.2, 1.0, -6.75), eyes: new THREE.Vector3(-3.02, 1.25, -6.73), eyesDir: Math.PI });
  }

  // -------- BATHROOM --------
  buildBath() {
    const M = this.M, s = this.scene;
    // โอ่งน้ำ (water jar) — lathe
    const pts = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(new THREE.Vector2(0.18 + Math.sin(t * Math.PI) * 0.22 + (t > 0.9 ? -0.04 : 0), t * 0.78)); }
    pts.push(new THREE.Vector2(0.2, 0.8)); pts.push(new THREE.Vector2(0.17, 0.8));
    const jar = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), M.jar);
    jar.position.set(-5.4, 0, -2.6); jar.castShadow = true; jar.receiveShadow = true; s.add(jar);
    // dragon-ish glaze stripe
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.395, 0.012, 6, 40), this.mat({ color: 0xb08a3a, metalness: 0.5, roughness: 0.3 }));
    stripe.rotation.x = Math.PI / 2; stripe.position.set(-5.4, 0.42, -2.6); s.add(stripe);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.19, 24), M.water); water.rotation.x = -Math.PI / 2; water.position.set(-5.4, 0.74, -2.6); s.add(water);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), this.mat({ color: 0xc0a040, metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide }));
    bowl.rotation.x = Math.PI; bowl.position.set(-5.35, 0.76, -2.55); s.add(bowl);
    this.addCollider(-5.4, -2.6, 0.8, 0.8);
    this.refs.jar = { pos: new THREE.Vector3(-5.4, 0.8, -2.6) };
    // squat toilet (ส้วมซึม) on a step
    this.box(0.9, 0.12, 1.0, M.tile, -2.0, 0.06, -2.7);
    const toilet = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 20), M.ceramic); toilet.rotation.x = Math.PI / 2; toilet.scale.set(1, 1.5, 1); toilet.position.set(-2.0, 0.13, -2.7); s.add(toilet);
    // sink + mirror on north wall
    this.cyl(0.08, 0.12, 0.78, M.ceramic, -3.5, 0.39, -5.75);
    const basin = this.box(0.55, 0.15, 0.4, M.ceramic, -3.5, 0.85, -5.72);
    void basin;
    const tap = this.cyl(0.018, 0.018, 0.18, M.metal, -3.5, 1.0, -5.85);
    const spout = this.box(0.03, 0.03, 0.14, M.metal, -3.5, 1.08, -5.79); void tap; void spout;
    const knob = this.box(0.07, 0.03, 0.03, this.mat({ color: 0xaa2222, roughness: 0.4 }), -3.42, 1.06, -5.85);
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.2, 8), this.mat({ color: 0xaaccdd, transparent: true, opacity: 0.6, roughness: 0, emissive: 0x223344 }));
    stream.position.set(-3.5, 0.96, -5.72); stream.visible = false; s.add(stream);
    this.refs.tap = { knob, stream, pos: new THREE.Vector3(-3.5, 1.0, -5.75) };
    // mirror
    const mirrorG = new THREE.Group(); mirrorG.position.set(-3.5, 1.65, -5.86); s.add(mirrorG);
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.75), M.mirror); mirrorG.add(mirror);
    this.box(0.63, 0.83, 0.03, M.trim, 0, 0, -0.02, { parent: mirrorG });
    this.refs.mirror = { group: mirrorG, pos: new THREE.Vector3(-3.5, 1.65, -5.84) };
    // shelf
    this.box(0.6, 0.03, 0.15, M.ceramic, -3.5, 1.2, -5.85);
    // towel
    const towel = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.7), this.mat({ color: 0x7a8a7a, roughness: 1, side: THREE.DoubleSide })); towel.position.set(-1.3, 1.3, -5.0); towel.rotation.y = -Math.PI / 2; s.add(towel);
    this.hidingSpots.push({ id: 'jar', name: 'หลังโอ่งน้ำ', room: 'bath', pos: new THREE.Vector3(-5.75, 0.5, -2.25), eyes: new THREE.Vector3(-5.05, 0.7, -2.3), eyesDir: Math.PI / 2 });
  }

  // -------- MASTER BEDROOM --------
  buildMaster() {
    const M = this.M, s = this.scene;
    // double bed (headboard on east wall)
    const bed = new THREE.Group(); bed.position.set(4.95, 0, -8.0); s.add(bed);
    this.box(2.0, 0.35, 1.8, M.woodDark, 0, 0.3, 0, { parent: bed });
    this.box(1.95, 0.18, 1.75, M.blanket, -0.02, 0.56, 0, { parent: bed });
    this.box(0.06, 1.2, 1.9, M.woodDark, 0.98, 0.6, 0, { parent: bed });
    this.box(0.35, 0.12, 0.6, M.white, 0.7, 0.71, -0.4, { parent: bed });
    this.box(0.35, 0.12, 0.6, M.white, 0.7, 0.71, 0.4, { parent: bed });
    // bed skirt (gap at floor for boy's eyes)
    this.box(0.02, 0.22, 1.8, M.blanket, -1.0, 0.33, 0, { parent: bed });
    // mosquito net frame (มุ้ง)
    const netM = this.mat({ color: 0x9a9a92, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, roughness: 1 });
    const net = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.36, 1.4, 4, 1, true), netM); net.rotation.y = Math.PI / 4; net.scale.set(1.0, 1, 0.93); net.position.set(0, 1.4, 0); bed.add(net);
    this.addCollider(4.95, -8.0, 2.0, 1.85);
    this.refs.masterBed = { group: bed, pos: new THREE.Vector3(4.9, 0.7, -8.0) };
    // wardrobe
    this.box(1.2, 2.0, 0.6, M.woodDark, 2.2, 1.0, -9.65, { collide: true });
    this.box(0.02, 1.9, 0.02, M.trim, 2.2, 1.0, -9.34);
    // vanity + oval mirror on south wall
    this.box(1.0, 0.75, 0.45, M.wood, 4.8, 0.375, -2.32, { collide: true });
    const vm = new THREE.Mesh(new THREE.CircleGeometry(0.35, 32), M.mirror); vm.scale.y = 1.3; vm.position.set(4.8, 1.45, -2.1); vm.rotation.y = Math.PI; s.add(vm);
    const vmf = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.03, 8, 32), M.woodDark); vmf.scale.y = 1.3; vmf.position.set(4.8, 1.45, -2.09); s.add(vmf);
    // betel nut set (เชี่ยนหมาก) on vanity
    this.cyl(0.12, 0.1, 0.1, this.mat({ color: 0x8a6a2a, metalness: 0.7, roughness: 0.3 }), 4.6, 0.8, -2.35);
    // hiding spot: under bed
    this.hidingSpots.push({ id: 'bed', name: 'ใต้เตียงห้องนอนใหญ่', room: 'master', pos: new THREE.Vector3(3.85, 0.15, -8.0), eyes: new THREE.Vector3(3.9, 0.14, -7.7), eyesDir: -Math.PI / 2 });
  }

  buildExterior() {
    const M = this.M, s = this.scene;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), M.grass); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; s.add(ground);
    // porch
    this.box(5, 0.1, 2, M.wood, 0, -0.03, 7.1);
    // sky dome
    const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.MeshBasicMaterial({ map: TX.skyTexture(), side: THREE.BackSide, fog: false }));
    sky.position.set(0, -20, 0); s.add(sky);
    // trees
    const trunkM = this.mat({ color: 0x0a0806, roughness: 1 }), leafM = this.mat({ color: 0x050a06, roughness: 1 });
    for (const [x, z, h] of [[9, 9, 7], [-13, 9, 8], [12, -4, 6], [-14, -6, 9], [3, 14, 7], [-6, 13, 6], [10, -13, 8], [-4, -15, 7], [16, 4, 9]]) {
      this.cyl(0.18, 0.28, h, trunkM, x, h / 2, z, 8);
      const c = new THREE.Mesh(new THREE.SphereGeometry(h * 0.35, 10, 8), leafM); c.position.set(x, h, z); c.scale.y = 0.7; c.castShadow = true; s.add(c);
    }
    // spirit house (ศาลพระภูมิ) with tiny candle glow
    const sh = new THREE.Group(); sh.position.set(5.5, 0, 11); s.add(sh);
    this.cyl(0.08, 0.1, 1.3, this.mat({ color: 0x8a8070 }), 0, 0.65, 0, 8, sh);
    this.box(0.7, 0.08, 0.7, this.mat({ color: 0x9a8a70 }), 0, 1.33, 0, { parent: sh });
    this.box(0.5, 0.45, 0.5, this.mat({ color: 0xb0a080 }), 0, 1.6, 0, { parent: sh });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.5, 4), this.mat({ color: 0x7a2a1a, roughness: 0.6 })); roof.position.set(0, 2.08, 0); roof.rotation.y = Math.PI / 4; sh.add(roof);
    const candle = new THREE.PointLight(0xff9040, 1.2, 4, 2); candle.position.set(0, 1.5, 0.4); sh.add(candle);
    this.anim.push(() => { candle.intensity = 1.0 + Math.random() * 0.5; });
    // canal water east
    const canal = new THREE.Mesh(new THREE.PlaneGeometry(14, 200), this.mat({ color: 0x050a0e, roughness: 0.08, metalness: 0.9 }));
    canal.rotation.x = -Math.PI / 2; canal.position.set(22, 0.0, 0); s.add(canal);
  }

  buildLights() {
    const s = this.scene;
    const hemi = new THREE.HemisphereLight(0x3a5070, 0x14100c, 0.8); s.add(hemi);
    this.hemi = hemi;
    const moon = new THREE.DirectionalLight(0x8ea8ff, 1.3);
    moon.position.set(16, 12, 12); moon.target.position.set(-2, 0, -2);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    const sc = moon.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 50;
    moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.03;
    s.add(moon); s.add(moon.target);
    this.moon = moon;
    const defs = [
      ['living', 0, 2.2, 20, 0xffb070, 'pendant'],
      ['kitchen', -7, 2.0, 11, 0xffc890, 'bulb'],
      ['hall', 0, -6.5, 8, 0xffa860, 'bulb'],
      ['child', -3.6, -8, 10, 0xffc080, 'pendant'],
      ['bath', -3.6, -4, 9, 0xcfe8ff, 'tube'],
      ['master', 3.6, -6, 11, 0xffa070, 'pendant'],
    ];
    for (const [id, x, z, I, col, kind] of defs) {
      const y = kind === 'tube' ? H - 0.12 : H - 0.55;
      const L = new THREE.PointLight(col, I, 13, 1.7);
      L.position.set(x, y - 0.1, z);
      s.add(L);
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: col, emissiveIntensity: 3 });
      let bulb;
      if (kind === 'tube') {
        bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8), bulbMat); bulb.rotation.z = Math.PI / 2; bulb.position.set(x, y, z);
        this.box(1.1, 0.05, 0.1, this.M.white, x, H - 0.05, z, { shadow: false });
      } else {
        bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), bulbMat); bulb.position.set(x, y, z);
        this.box(0.01, 0.5, 0.01, this.M.black, x, H - 0.25, z, { shadow: false });
        if (kind === 'pendant') {
          const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 20, 1, true), this.mat({ color: 0x5a4a30, side: THREE.DoubleSide, roughness: 0.8 }));
          shade.position.set(x, y + 0.08, z); s.add(shade);
        }
      }
      s.add(bulb);
      this.lights[id] = { light: L, bulb, bulbMat, base: I, col: new THREE.Color(col), factor: 1, flicker: 0, override: null, dead: 0 };
    }
  }

  setLightColor(id, hex) { const l = this.lights[id]; l.override = hex == null ? null : new THREE.Color(hex); }

  updateLights(dt, t, globalDim) {
    for (const id in this.lights) {
      const l = this.lights[id];
      let f = 1;
      if (l.flicker > 0) { l.flicker -= dt; f = Math.random() < 0.45 ? 0.05 : 0.7 + Math.random() * 0.5; }
      else if (Math.random() < 0.002) { l.flicker = 0.15 + Math.random() * 0.3; }
      if (l.dead > 0) { l.dead -= dt; f = 0; }
      // slight hum flicker
      f *= 0.94 + Math.sin(t * 31 + id.length) * 0.03 + Math.random() * 0.03;
      f *= globalDim;
      l.light.intensity = l.base * f;
      const c = l.override || l.col;
      l.light.color.copy(c);
      l.bulbMat.emissive.copy(c);
      l.bulbMat.emissiveIntensity = 3 * f;
    }
  }

  buildDust() {
    const N = 900;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -10 + Math.random() * 16; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = -10 + Math.random() * 16;
      seed[i] = Math.random() * 100;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uLightPos: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3(0, 0, -1) }, uOn: { value: 1 }, uTex: { value: TX.soft() } },
      vertexShader: `
        attribute float seed; uniform float uTime; uniform vec3 uLightPos; uniform vec3 uLightDir; uniform float uOn;
        varying float vB;
        void main(){
          vec3 p = position;
          p.x += sin(uTime*0.13 + seed)*0.35; p.y += sin(uTime*0.09 + seed*1.7)*0.25; p.z += cos(uTime*0.11 + seed*0.6)*0.35;
          vec3 d = p - uLightPos; float dist = length(d);
          float cone = smoothstep(0.86, 0.97, dot(normalize(d), uLightDir));
          vB = cone * uOn * clamp(1.0 - dist/9.0, 0.0, 1.0);
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          gl_PointSize = (5.0 + mod(seed,7.0)*1.2) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D uTex; varying float vB; void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vec3(1.0,0.95,0.85)*t.a*vB*0.4, 1.0); }`
    });
    this.dust = new THREE.Points(g, mat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  update(dt, t) {
    for (const f of this.anim) f(dt, t);
    this.dust.material.uniforms.uTime.value = t;
  }
}
