// บ้านเลขที่ 44 — สร้างบ้าน เฟอร์นิเจอร์ แสง และ collision ทั้งหมดด้วยโค้ด
import * as THREE from 'three';
import * as TX from './textures.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { pbr, model, hasModel } from './assets.js';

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

// กล้องวงจรปิด 7 ตัว (ติดมุมเพดาน)
export const CAMS = [
  { id: 'living', name: 'ห้องนั่งเล่น', pos: [3.75, 2.8, 5.75], look: [-1.7, 0.7, 0.4], fov: 80 },
  { id: 'kitchen', name: 'ห้องครัว', pos: [-4.3, 2.8, 5.75], look: [-8.7, 0.6, -0.8], fov: 78 },
  { id: 'hall', name: 'ทางเดิน', pos: [0.95, 2.8, -2.3], look: [-0.25, 0.7, -9.6], fov: 72 },
  { id: 'child', name: 'ห้องของต้น', pos: [-1.45, 2.8, -9.75], look: [-4.9, 0.5, -6.3], fov: 80 },
  { id: 'bath', name: 'ห้องน้ำ', pos: [-1.45, 2.8, -2.25], look: [-5.0, 0.5, -5.6], fov: 80 },
  { id: 'master', name: 'ห้องนอนใหญ่', pos: [1.45, 2.8, -2.25], look: [5.2, 0.4, -9.2], fov: 80 },
  { id: 'yard', name: 'หน้าบ้าน', pos: [8.2, 3.4, 13.5], look: [2.0, 0.9, 5.0], fov: 66 },
  { id: 'attic', name: 'ฝ้าเพดาน', pos: [0.4, 4.75, 1.5], look: [-0.3, 3.4, -8.5], fov: 82, night: 2 },
];
export const ATTIC_Y = H + 0.23;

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

  box(w, h, d, mat, x, y, z, { uvScale = 0, parent = this.scene, shadow = true, collide = false, occlude = false, ry = 0, round = true } = {}) {
    const mn = Math.min(w, h, d);
    // furniture gets softly bevelled edges (reads much more real on camera); walls stay sharp
    const g = (!uvScale && round && mn > 0.025) ? new RoundedBoxGeometry(w, h, d, 2, Math.min(0.022, mn * 0.25)) : new THREE.BoxGeometry(w, h, d);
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
    this.buildOffice();
    this.buildAttic();
    this.buildExterior();
    this.buildDetails();
    this.buildLights();
    this.buildDust();
  }

  makeMaterials() {
    // photo-scanned PBR sets (Poly Haven, CC0). UVs are pre-scaled per surface, so repeat stays 1.
    this.M = {
      floor: pbr('floor', { color: 0xb8aa98, normal: 0.8 }),
      wall: pbr('wallpaper', { color: 0xb8b2a2, normal: 0.7 }),
      wallBed: pbr('plaster', { color: 0xb8ad9c, normal: 0.7 }),
      wallChild: pbr('peel', { color: 0xa9b4b8, normal: 0.6 }),
      office: pbr('peel', { color: 0xb5ab98, normal: 0.6 }),
      ext: pbr('ext_wall', { color: 0x9a948a, normal: 0.8 }),
      panel: pbr('panel', { color: 0x9a7a62, normal: 0.7 }),
      ceiling: pbr('ceiling', { color: 0x5e584e, normal: 0.6 }),
      tile: pbr('tile_floor', { color: 0xb8bcb4, normal: 0.8 }),
      lino: pbr('lino', { color: 0xa89a88, normal: 0.6 }),
      tileWall: pbr('tile_wall', { color: 0xc0c8c6, normal: 0.8 }),
      wood: pbr('panel', { color: 0x8a6a52, normal: 0.6 }),
      woodDark: pbr('panel', { color: 0x4e3a2c, normal: 0.6 }),
      beam: pbr('beam', { color: 0x8a7a68, normal: 0.8 }),
      roof: pbr('roof', { color: 0x7a6c5c, normal: 0.8 }),
      trim: this.mat({ color: 0x2a1a10, roughness: 0.6 }),
      sofa: pbr('velvet', { color: 0x7a2a22 }),
      blanketBlue: pbr('linen', { color: 0x5a7090 }),
      blanket: pbr('linen', { color: 0xa89a80 }),
      carpet: pbr('carpet', { color: 0x9a6a5a }),
      white: this.mat({ color: 0xc8c4b8, roughness: 0.6 }),
      ceramic: this.mat({ color: 0xd8dcd6, roughness: 0.2, metalness: 0.05 }),
      metal: this.mat({ color: 0x777777, roughness: 0.35, metalness: 0.85 }),
      black: this.mat({ color: 0x050505, roughness: 0.6 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0x8899aa, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false }),
      jar: this.mat({ color: 0x3e2414, roughness: 0.28, metalness: 0.1 }),
      water: this.mat({ color: 0x0a1a1e, roughness: 0.04, metalness: 0.5 }),
      mirror: this.mat({ color: 0x9aa4ae, roughness: 0.08, metalness: 1.0 }),
      grass: pbr('ground', { color: 0x6a7a5a, normal: 0.8 }),
    };
  }

  // place a scanned model (front = +z). Returns the wrapper group.
  place(name, x, y, z, ry = 0, { scale = 1, collide = null, parent = this.scene, tint = null } = {}) {
    const g = model(name, { scale, tint });
    if (!g) return null;
    g.position.set(x, y, z); g.rotation.y = ry;
    parent.add(g);
    if (collide) this.addCollider(x, z, collide[0], collide[1], ry);
    return g;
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
    for (const [x0, x1, z0, z1, mat] of [[-10, -4, -2, 6, M.lino], [-6, -1.2, -6, -2, M.tile]]) {
      const w = x1 - x0, d = z1 - z0;
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
      const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 1.6, u.getY(i) * d / 1.6);
      const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, 0.005, (z0 + z1) / 2); m.receiveShadow = true; this.scene.add(m);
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
  wall(axis, fixed, a, b, openings = [], mat = this.M.wall, ext = null) {
    const EXT = { px: 0, nx: 1, pz: 4, nz: 5 };
    openings.sort((p, q) => p.a - q.a);
    let cur = a;
    const piece = (s, e, y0, y1, collide) => {
      const len = e - s, mid = (s + e) / 2, h = y1 - y0, y = (y0 + y1) / 2;
      let m;
      if (axis === 'x') m = this.box(len, h, T, mat, mid, y, fixed, { uvScale: 1.6, occlude: true });
      else m = this.box(T, h, len, mat, fixed, y, mid, { uvScale: 1.6, occlude: true });
      if (ext) { const arr = [mat, mat, mat, mat, mat, mat]; arr[EXT[ext]] = this.M.ext; m.material = arr; }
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
    this.wall('x', 6, -10, 4, [D(-0.6, 0.6), W(2, 3.4), W(-8, -6.5)], M.wall, 'pz');
    // z=-2 : kitchen north (ext) / living north / bath south / hall opening / master south
    this.wall('x', -2, -10, -6, [W(-9.2, -7.8, 1.2, 2.2)], M.wall, 'nz');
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
    this.wall('x', -10, -6, -1.2, [W(-4.5, -3)], M.wallChild, 'nz');
    this.wall('x', -10, -1.2, 1.2, [W(-0.55, 0.55, 0.8, 2.3)], M.wallBed, 'nz');
    this.wall('x', -10, 1.2, 6, [W(3, 4.5)], M.wallBed, 'nz');
    // along Z
    this.wall('z', -10, -2, 6, [W(1, 2.5)], M.wall, 'nx');
    this.wall('z', -4, -2, 6, [A(1, 2.6, 2.4)]);
    this.wall('z', 4, -2, 6, [W(-0.2, 1.2), W(3.2, 4.6)], M.wall, 'px');
    this.wall('z', -6, -10, -6, [W(-8.6, -7.4)], M.wallChild, 'nx');
    this.wall('z', -6, -6, -2, [W(-4.5, -3.5, 1.6, 2.3)], M.wallBed, 'nx');
    this.wall('z', -1.2, -10, -6, [D(-9, -8.1, { leaf: true, side: 1, name: 'ห้องต้น' })]);
    this.wall('z', -1.2, -6, -2, [D(-4.6, -3.7, { leaf: true, side: 1, name: 'ห้องน้ำ' })]);
    this.wall('z', 1.2, -10, -2, [D(-5, -4.1, { leaf: true, side: -1, name: 'ห้องนอน' })], M.wallBed);
    this.wall('z', 6, -10, -2, [W(-6.8, -5.4)], M.wallBed, 'px');
    // east piece of living north wall beyond x=4 is covered by master south wall
    // office door (ประตูห้องเฝ้า) — solid lower half, dirty glass upper half
    const pivot = new THREE.Group(); pivot.position.set(-0.6, 0, 6.02); this.scene.add(pivot);
    const D2 = M.woodDark;
    this.box(1.18, 1.12, 0.06, D2, 0.6, 0.56, 0, { parent: pivot });
    this.box(0.13, 1.06, 0.06, D2, 0.065, 1.65, 0, { parent: pivot });
    this.box(0.13, 1.06, 0.06, D2, 1.115, 1.65, 0, { parent: pivot });
    this.box(1.18, 0.12, 0.06, D2, 0.6, 2.12, 0, { parent: pivot });
    this.box(0.04, 0.96, 0.05, D2, 0.6, 1.6, 0, { parent: pivot });
    const dg = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.96), new THREE.MeshPhysicalMaterial({ color: 0x9aa4a0, roughness: 0.25, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    dg.position.set(0.6, 1.6, 0); pivot.add(dg);
    this.box(0.06, 0.06, 0.16, M.metal, 1.05, 1.0, 0, { parent: pivot });
    this.refs.officeDoor = pivot;
  }

  // -------- ATTIC (ฝ้าเพดาน) — night 2 camera 8 --------
  buildAttic() {
    const M = this.M, s = this.scene, Y = ATTIC_Y;
    const X0 = -6, X1 = 6, Z0 = -10, Z1 = 2, RIDGE = 2.3;
    const floorPiece = (x0, x1, z0, z1) => {
      const w = x1 - x0, d = z1 - z0;
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
      const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 2, u.getY(i) * d / 2);
      const m = new THREE.Mesh(g, M.roof); m.position.set((x0 + x1) / 2, Y, (z0 + z1) / 2); m.receiveShadow = true; s.add(m);
    };
    // floor with the hatch hole at (0, -5)
    floorPiece(X0, -0.45, Z0, Z1); floorPiece(0.45, X1, Z0, Z1); floorPiece(-0.45, 0.45, Z0, -5.45); floorPiece(-0.45, 0.45, -4.55, Z1);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ color: 0xffb46a, transparent: true, opacity: 0 }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(0, Y - 0.05, -5); s.add(glow);
    this.refs.hatchGlow = glow;
    // gable roof
    const halfW = (X1 - X0) / 2 + 0.3, slope = Math.hypot(halfW, RIDGE), ang = Math.atan2(RIDGE, halfW);
    for (const sx of [-1, 1]) {
      const g = new THREE.PlaneGeometry(slope, Z1 - Z0); g.rotateX(-Math.PI / 2); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * slope / 2, u.getY(i) * (Z1 - Z0) / 2);
      const m = new THREE.Mesh(g, this.mat({ map: M.roof.map, normalMap: M.roof.normalMap, color: 0x5a4c3e, roughness: 1, side: THREE.DoubleSide }));
      m.rotation.z = -sx * ang;
      m.position.set(sx * halfW / 2, Y + RIDGE / 2, (Z0 + Z1) / 2); m.receiveShadow = true; m.castShadow = true; s.add(m);
      // rafters
      for (let z = Z0 + 0.5; z < Z1; z += 1.0) {
        const r = this.box(slope, 0.14, 0.07, M.beam, sx * halfW / 2, Y + RIDGE / 2 - 0.08, z, { round: false });
        r.rotation.z = -sx * ang;
      }
    }
    this.box(0.12, 0.18, Z1 - Z0, M.beam, 0, Y + RIDGE - 0.12, (Z0 + Z1) / 2, { round: false });           // ridge beam
    for (let z = Z0 + 1; z < Z1; z += 3) this.box(halfW * 1.3, 0.1, 0.07, M.beam, 0, Y + 1.25, z, { round: false }); // collar ties
    // gable ends with moonlit vent slits
    for (const z of [Z0, Z1]) {
      const sh = new THREE.Shape(); sh.moveTo(-halfW, 0); sh.lineTo(halfW, 0); sh.lineTo(0, RIDGE); sh.closePath();
      const g = new THREE.ShapeGeometry(sh); const u = g.attributes.uv; const p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) / 2, p.getY(i) / 2);
      const m = new THREE.Mesh(g, this.mat({ map: M.roof.map, color: 0x4a3e32, roughness: 1, side: THREE.DoubleSide })); m.position.set(0, Y, z); s.add(m);
      for (let i = 0; i < 5; i++) { const slit = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.025), new THREE.MeshBasicMaterial({ color: 0x5a7ab0 })); slit.position.set(0, Y + 0.9 + i * 0.12, z + (z === Z0 ? 0.01 : -0.01)); s.add(slit); }
    }
    // the father's hideout: stained mattress, boxes, a radio, and a pair of small school shoes by the hatch
    this.box(0.9, 0.12, 1.9, M.blanket, -3.6, Y + 0.06, -7.6);
    this.box(0.5, 0.1, 0.32, M.white, -3.6, Y + 0.16, -8.4);
    this.place('cardboard_box_01', -4.4, Y, -2.5, 0.3);
    this.place('cardboard_box_01', -4.2, Y + 0.34, -2.4, -0.2, { scale: 0.85 });
    this.place('wooden_crate_01', 3.6, Y, -6.5, 0.6);
    this.place('vintage_suitcase', 3.4, Y, -2.2, -0.4, { scale: 0.8 });
    this.place('wicker_basket_01', -2.0, Y, -8.8, 0.3);
    this.place('trashbag', 4.2, Y, -8.6, 0.8);
    this.place('cassette_player', -3.0, Y + 0.11, -6.9, 0.6);
    const shoeM = this.mat({ color: 0x0a0a0a, roughness: 0.35 });
    for (const dx of [-0.07, 0.07]) { const sh = this.box(0.08, 0.06, 0.19, shoeM, 0.85 + dx, Y + 0.03, -4.7); sh.rotation.y = 0.3; }
    this.refs.atticShoes = new THREE.Vector3(0.85, Y + 0.05, -4.7);
    // tally marks scratched on a rafter... days counted up here
    const tally = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3), new THREE.MeshBasicMaterial({ map: TX.bloodText('IIII IIII IIII II', 512, 160, 'bold 80px monospace'), transparent: true, opacity: 0.85, depthWrite: false }));
    tally.position.set(-0.3, Y + 1.15, Z0 + 0.02); s.add(tally);
    this.hidingSpots.push({ id: 'attic', name: 'หลังกล่องบนฝ้า', room: 'attic', night: 2, pos: new THREE.Vector3(-4.3, Y + 0.3, -2.9), eyes: new THREE.Vector3(-4.05, Y + 0.45, -2.15), eyesDir: 0.3 });
  }

  // -------- OFFICE (ห้องเฝ้า) — where the player sits --------
  buildOffice() {
    const M = this.M, s = this.scene;
    const W = (a, b, bottom = 0.9, top = 2.2) => ({ a, b, bottom, top, kind: 'window' });
    this.wall('z', -2, 6, 9.5, [W(7.1, 8.5)], M.office, 'nx');
    this.wall('z', 2, 6, 9.5, [], M.office, 'px');
    this.wall('x', 9.5, -2, 2, [], M.office, 'pz');
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(4, 3.5), M.floor); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.002, 7.75); fl.receiveShadow = true; s.add(fl);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(4, 3.5), M.ceiling); ce.rotation.x = Math.PI / 2; ce.position.set(0, H, 7.75); s.add(ce);
    this.box(4.6, 0.2, 4.2, M.black, 0, H + 0.12, 7.8, { round: false });
    // desk
    const desk = new THREE.Group(); desk.position.set(0.62, 0, 8.05); s.add(desk);
    this.box(1.7, 0.05, 0.75, M.wood, 0, 0.76, 0, { parent: desk });
    this.box(0.45, 0.72, 0.7, M.woodDark, 0.6, 0.37, 0, { parent: desk });
    for (const dy of [0.2, 0.45]) this.box(0.4, 0.2, 0.02, M.wood, 0.6, dy, 0.36, { parent: desk });
    this.box(0.04, 0.72, 0.7, M.woodDark, -0.82, 0.37, 0, { parent: desk });
    // CRT monitor
    const mon = new THREE.Group(); mon.position.set(0, 0.785, -0.1); desk.add(mon);
    const crtM = this.mat({ color: 0x2c2a26, roughness: 0.45 });
    const tvm = model('television_02', { scale: 1.3 });
    if (tvm) { tvm.position.z = 0.07; mon.add(tvm); }
    else { this.box(0.56, 0.46, 0.46, crtM, 0, 0.25, 0, { parent: mon }); }
    const scrC = document.createElement('canvas'); scrC.width = 256; scrC.height = 192;
    const scrTex = new THREE.CanvasTexture(scrC); scrTex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.33), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: scrTex, emissiveIntensity: 1.1, roughness: 0.7, metalness: 0.0 }));
    if (tvm) { scr.scale.set(0.86, 0.9, 1); scr.position.set(-0.005, 0.325, 0.232); } else scr.position.set(0, 0.27, 0.232);
    mon.add(scr);
    this.refs.crt = { canvas: scrC, ctx: scrC.getContext('2d'), tex: scrTex, mesh: scr };
    // keyboard, mug, papers, walkie-talkie
    this.box(0.42, 0.025, 0.15, this.mat({ color: 0x3a3832, roughness: 0.6 }), 0, 0.8, 0.22, { parent: desk });
    const mug = this.cyl(0.04, 0.035, 0.1, this.mat({ color: 0xa8a090, roughness: 0.4 }), 0.42, 0.835, 0.15, 16, desk); void mug;
    const paperM = this.mat({ map: TX.noteTexture(), roughness: 0.9 });
    for (const [x, z, r] of [[-0.45, 0.18, 0.2], [-0.38, 0.05, -0.3]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.29), paperM); p.rotation.x = -Math.PI / 2; p.rotation.z = r; p.position.set(x, 0.79, z); p.receiveShadow = true; desk.add(p); }
    this.box(0.06, 0.18, 0.04, this.mat({ color: 0x151515, roughness: 0.5 }), 0.65, 0.88, -0.1, { parent: desk });
    // desk lamp
    if (!this.place('desk_lamp_arm_01', -0.62, 0.785, -0.2, 0.5, { parent: desk })) {
      const lamp = new THREE.Group(); lamp.position.set(-0.6, 0.785, -0.18); desk.add(lamp);
      this.cyl(0.08, 0.09, 0.03, M.metal, 0, 0.015, 0, 20, lamp);
    }
    this.place('cardboard_box_01', -0.4, 0, 0.1, 0.3, { parent: desk });
    this.place('wall_clock', -1.93, 2.2, 8.2, Math.PI / 2);
    // desk fan (พัดลมตั้งโต๊ะ)
    const fan = new THREE.Group(); fan.position.set(0.7, 0.785, -0.15); fan.rotation.y = -0.5; desk.add(fan);
    const fanM = this.mat({ color: 0x4a6a8a, roughness: 0.4 });
    this.cyl(0.09, 0.1, 0.03, fanM, 0, 0.015, 0, 20, fan);
    this.cyl(0.012, 0.012, 0.22, fanM, 0, 0.13, 0, 8, fan);
    const blades = new THREE.Group(); blades.position.set(0, 0.27, 0.05); fan.add(blades);
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), this.mat({ color: 0x9ab0c0, transparent: true, opacity: 0.7, side: THREE.DoubleSide })); b.position.set(Math.cos(i * 2.094) * 0.05, Math.sin(i * 2.094) * 0.05, 0); b.scale.set(1, 0.55, 1); b.rotation.z = i * 2.094; blades.add(b); }
    const cage = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), this.mat({ color: 0x8a9aa8, wireframe: true, metalness: 0.8, roughness: 0.3 })); cage.scale.z = 0.35; cage.position.copy(blades.position); fan.add(cage);
    this.anim.push((dt) => { blades.rotation.z += dt * 18; fan.rotation.y = -0.5 + Math.sin(performance.now() / 2600) * 0.5; });
    // control panel on east wall (radio remote + water valve)
    const panel = new THREE.Group(); panel.position.set(1.9, 1.3, 8.4); panel.rotation.y = -Math.PI / 2; s.add(panel);
    const pm = this.mat({ color: 0x5a5e58, roughness: 0.5, metalness: 0.6 });
    this.box(0.7, 0.55, 0.1, pm, 0, 0, 0, { parent: panel });
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 8, 24), this.mat({ color: 0x9a1a14, roughness: 0.4 })); wheel.position.set(-0.17, 0, 0.08); panel.add(wheel);
    for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.012), wheel.material); sp.rotation.z = i * 1.047; wheel.add(sp); }
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x30ff40, emissiveIntensity: 2 })); led.position.set(0.2, 0.15, 0.06); panel.add(led);
    const led2 = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff3020, emissiveIntensity: 0 })); led2.position.set(0.2, 0.08, 0.06); panel.add(led2);
    this.box(0.18, 0.12, 0.04, this.mat({ color: 0x1a1a1a }), 0.15, -0.12, 0.06, { parent: panel });
    this.refs.panel = { wheel, ledOk: led, ledWarn: led2 };
    // calendar + rules sheet on the east wall
    const cal = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), this.mat({ map: TX.calendar(), roughness: 0.9 })); cal.position.set(1.915, 1.75, 7.3); cal.rotation.y = -Math.PI / 2; s.add(cal);
    const rule = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.29), paperM); rule.position.set(1.915, 1.45, 6.85); rule.rotation.set(0, -Math.PI / 2, 0.05); s.add(rule);
    // shelf with boxes
    this.box(0.3, 0.03, 1.0, M.wood, -1.82, 1.9, 8.6);
    for (let i = 0; i < 3; i++) this.box(0.25, 0.2 + i * 0.04, 0.25, this.mat({ map: TX.fabric([120 + i * 8, 100, 70]), roughness: 1 }), -1.82, 2.02 + i * 0.02, 8.25 + i * 0.32);
  }

  // -------- LIVING ROOM --------
  buildLiving() {
    const M = this.M, s = this.scene;
    const P = (n, x, y, z, ry, o) => this.place(n, x, y, z, ry, o);
    // rug
    const rg = new THREE.PlaneGeometry(2.4, 3.4); { const u = rg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 1.6, u.getY(i) * 2.2); }
    const rug = new THREE.Mesh(rg, M.carpet);
    rug.rotation.x = -Math.PI / 2; rug.position.set(0.5, 0.012, 2.2); rug.receiveShadow = true; s.add(rug);
    // wooden sofa (faces +x)
    const sofa = P('painted_wooden_sofa', -0.85, 0, 2.2, Math.PI / 2, { collide: [2.45, 0.8], tint: 0xcfc4b0 }) || new THREE.Group();
    this.refs.sofa = sofa;
    // tea table
    P('chinese_tea_table', 1.2, 0, 2.2, 0, { collide: [0.84, 0.84] });
    // TV on a nightstand by the east wall
    P('painted_wooden_nightstand', 3.62, 0, 2.2, -Math.PI / 2, { collide: [0.5, 0.5] });
    const tv = new THREE.Group(); tv.position.set(3.6, 0.62, 2.2); tv.rotation.y = -Math.PI / 2; s.add(tv);
    const tvm = model('Television_01'); if (tvm) tv.add(tvm); else this.box(0.6, 0.46, 0.47, this.mat({ color: 0x2a2620 }), 0, 0.23, 0, { parent: tv });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26), this.mat({ color: 0x0b0d0c, roughness: 0.15, metalness: 0.2, emissive: 0x000000 }));
    scr.position.set(-0.07, 0.225, 0.218); tv.add(scr);
    scr.visible = false;
    this.refs.tvScreen = scr; this.refs.tv = tv;
    // rocking chair (ยายผิน)
    const rc = new THREE.Group(); rc.position.set(-3.0, 0, 4.9); rc.rotation.y = Math.PI * 0.75; s.add(rc);
    const rocker = new THREE.Group(); rc.add(rocker);
    const rcm = model('Rockingchair_01');
    if (rcm) { rcm.position.y = -0.1; rocker.add(rcm); } else rocker.add(this.rockingChair());
    rc.userData.rocker = rocker;
    this.refs.rockingChair = rc;
    this.addCollider(-3.0, 4.9, 0.8, 0.8);
    // radio cabinet + old radio-cassette
    P('painted_wooden_cabinet', -2.5, 0, -1.6, 0, { collide: [1.2, 0.62] });
    const radio = new THREE.Group(); radio.position.set(-2.45, 1.18, -1.62); s.add(radio);
    const rm = model('cassette_player', { scale: 1.6 }); if (rm) { rm.position.y = 0.18; radio.add(rm); } else this.box(0.3, 0.32, 0.12, M.woodDark, 0, 0.16, 0, { parent: radio });
    const dial = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), this.mat({ color: 0x100000, emissive: 0xff5020, emissiveIntensity: 1.2 }));
    dial.position.set(0.07, 0.36, 0.07); radio.add(dial);
    this.refs.radio = radio; this.refs.radioDial = dial;
    // plastic chair by the radio
    const chair = P('plastic_monobloc_chair_01', -1.8, 0, -0.85, Math.PI * 1.15) || this.chair(M.wood);
    if (!chair.parent) { chair.position.set(-1.8, 0, -0.85); s.add(chair); }
    this.refs.radioChair = chair;
    this.addCollider(-1.8, -0.85, 0.6, 0.6);
    // grandfather clock (hands kept as invisible pivots for the clock logic)
    const clock = new THREE.Group(); clock.position.set(2.6, 0, -1.7); s.add(clock);
    const cm = model('vintage_grandfather_clock_01'); if (cm) clock.add(cm); else this.box(0.58, 2.1, 0.4, M.woodDark, 0, 1.05, 0, { parent: clock });
    const hh = new THREE.Group(), mh = new THREE.Group(), pend = new THREE.Group(); clock.add(hh, mh, pend);
    this.refs.clock = { group: clock, hourHand: hh, minHand: mh, pendulum: pend, reverse: false, pos: new THREE.Vector3(2.6, 1.6, -1.5) };
    this.addCollider(2.6, -1.7, 0.65, 0.45);
    // display cabinet along the west wall
    P('vintage_cabinet_01', -3.6, 0, -0.75, Math.PI / 2, { collide: [2.0, 0.67] });
    // family photo (west wall, facing +x)
    const photoTex = { normal: TX.familyPhoto('normal'), faceless: TX.familyPhoto('faceless'), extra: TX.familyPhoto('extra') };
    const photo = this.framed(0.8, 0.6, photoTex.normal, M.trim); photo.position.set(-3.9, 1.75, 4.2); photo.rotation.y = Math.PI / 2; s.add(photo);
    this.refs.photo = { mesh: photo.userData.pic, tex: photoTex, pos: new THREE.Vector3(-3.9, 1.75, 4.2) };
    // painting (south wall, facing -z)
    const paintTex = { normal: TX.painting('normal'), figure: TX.painting('figure') };
    const paint = this.framed(1.1, 0.78, paintTex.normal, this.mat({ color: 0x6a5020, metalness: 0.6, roughness: 0.4 })); paint.position.set(-2.3, 1.7, 5.9); paint.rotation.y = Math.PI; s.add(paint);
    this.refs.painting = { mesh: paint.userData.pic, tex: paintTex, pos: new THREE.Vector3(-2.3, 1.7, 5.9) };
    // clutter
    P('wooden_crate_01', 1.6, 0, 5.62, Math.PI, { collide: [0.83, 0.41] });
    P('side_table_01', -0.7, 0, 0.55, 0, { collide: [0.55, 0.45] });
    P('trashbag', 3.55, 0, -1.4, 0.6);
    P('wicker_basket_01', 1.0, 0.5, 2.0, 0.3);
    const plant = P('potted_plant_01', 3.55, 0, 5.45, 0.4, { collide: [0.6, 0.6] });
    this.refs.plant = plant ? [plant] : [];
    // hiding spot: behind sofa
    this.hidingSpots.push({ id: 'sofa', name: 'หลังโซฟา', room: 'living', pos: new THREE.Vector3(-1.4, 0.35, 2.2), eyes: new THREE.Vector3(-1.32, 0.8, 2.5), eyesDir: Math.PI / 2 });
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
    const mk = (x, z, ry) => { const c = this.place('plastic_monobloc_chair_01', x, 0, z, ry); if (c) return c; const f = this.chair(M.wood); f.position.set(x, 0, z); f.rotation.y = ry; s.add(f); return f; };
    const c1 = mk(-7, 1.7, 0);
    this.refs.kitchenChair1 = c1;
    const c2 = mk(-7, 3.3, Math.PI);
    this.addCollider(-7, 1.75, 0.45, 0.45); const c2col = this.addCollider(-7, 3.25, 0.45, 0.45);
    this.refs.kitchenChair = { obj: c2, col: c2col };
    // plate + bowl on table
    this.cyl(0.12, 0.1, 0.02, M.ceramic, -7.3, 0.79, 2.4);
    this.place('jug_01', -6.75, 0.785, 2.55, 0.4);
    // appliances & clutter from the 90s
    this.place('vintage_microwave', -6.85, 0.91, -1.68, 0, { scale: 0.62 });
    this.place('pot_enamel_01', -7.5, 0.91, -1.62, 0.3, { scale: 1.2 });
    this.place('painted_wooden_cabinet_02', -9.62, 0, 1.2, Math.PI / 2, { scale: 0.85, collide: [0.85, 0.62] });
    this.place('plastic_crate_01', -9.55, 0, 3.4, 0.2, { collide: [0.4, 0.4] });
    this.place('plastic_crate_01', -9.55, 0.26, 3.4, -0.1);
    this.place('wooden_bucket_01', -5.0, 0, -1.4, 0.5);
    const wc = this.place('wall_clock', -9.91, 2.15, 2.8, Math.PI / 2);
    void wc;
    // hiding spot
    this.hidingSpots.push({ id: 'sink', name: 'ตู้ใต้ซิงค์', room: 'kitchen', pos: new THREE.Vector3(-8.0, 0.4, -1.25), eyes: new THREE.Vector3(-7.95, 0.55, -1.29), eyesDir: 0 });
  }

  // -------- HALLWAY --------
  buildHall() {
    const M = this.M, s = this.scene;
    const rgeo = new THREE.PlaneGeometry(0.95, 7.2); { const u = rgeo.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 0.7, u.getY(i) * 5); }
    const runner = new THREE.Mesh(rgeo, pbr('carpet', { color: 0x7a4a3a }));
    runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.011, -6.1); runner.receiveShadow = true; s.add(runner);
    // phone table
    if (!this.place('side_table_01', 0.78, 0, -2.7, -Math.PI / 2, { scale: 0.85, collide: [0.47, 0.4] })) this.box(0.4, 0.55, 0.4, M.woodDark, 0.85, 0.275, -2.7, { collide: true });
    const phone = this.box(0.2, 0.08, 0.15, this.mat({ color: 0x151210, roughness: 0.3 }), 0.8, 0.51, -2.7);
    this.place('wooden_broom', -1.0, 0, -9.75, 0.2);
    this.place('cardboard_box_01', 0.75, 0, -9.55, 0.4);
    this.refs.phone = phone;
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
    // old iron bed + mattress
    if (this.place('old_bed_frame', -5.45, 0, -8.95, Math.PI, { collide: [0.9, 2.0] })) {
      this.box(0.82, 0.14, 1.86, M.blanketBlue, -5.45, 0.47, -8.95);
      this.box(0.55, 0.1, 0.32, M.white, -5.45, 0.58, -9.6);
    } else {
      this.box(1.0, 0.3, 1.9, M.wood, -5.45, 0.15, -8.95, { collide: true });
      this.box(0.95, 0.15, 1.85, M.blanketBlue, -5.45, 0.37, -8.95);
    }
    // teddy bear
    const bearM = this.mat({ color: 0x6a4a2a, roughness: 1 });
    const bear = new THREE.Group(); bear.position.set(-5.6, 0.6, -9.35); s.add(bear);
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), bearM); b1.position.y = 0.08; bear.add(b1);
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), bearM); b2.position.y = 0.21; bear.add(b2);
    for (const dx of [-0.05, 0.05]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), bearM); e.position.set(dx, 0.27, 0); bear.add(e); }
    bear.traverse(o => o.castShadow = true);
    this.refs.bear = bear;
    // wardrobe
    if (!this.place('painted_wooden_cabinet_02', -3.2, 0, -6.38, Math.PI, { scale: 0.8 })) {
      const wr = new THREE.Group(); wr.position.set(-3.2, 0, -6.4); s.add(wr);
      this.box(1.0, 1.9, 0.55, M.woodDark, 0, 0.95, 0, { parent: wr });
    }
    this.addCollider(-3.2, -6.4, 1.05, 0.6);
    // school desk & chair
    if (!this.place('SchoolDesk_01', -2.1, 0, -9.6, Math.PI, { collide: [0.71, 0.55] })) this.box(0.9, 0.04, 0.5, M.wood, -2.1, 0.7, -9.65, { collide: true });
    this.place('SchoolChair_01', -2.1, 0, -9.0, Math.PI * 0.95, { scale: 0.9 });
    // school bag & books
    this.box(0.3, 0.35, 0.15, this.mat({ color: 0x1a2a4a, roughness: 0.9 }), -1.6, 0.18, -9.8);
    this.box(0.22, 0.03, 0.3, this.mat({ color: 0xaa3322 }), -2.25, 0.895, -9.6);
    this.place('vintage_suitcase', -4.6, 0, -9.75, 0, { scale: 0.7 });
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
    this.place('wooden_bucket_01', -4.75, 0, -2.45, 0.4);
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
    // wardrobe / shelves / vanity
    if (!this.place('wooden_bookshelf_worn', 2.25, 0, -9.62, 0, { collide: [1.37, 0.58] })) this.box(1.2, 2.0, 0.6, M.woodDark, 2.2, 1.0, -9.65, { collide: true });
    for (let i = 0; i < 5; i++) this.box(0.22, 0.18, 0.28, this.mat({ color: [0x6a5a48, 0x4a4038, 0x8a7a62][i % 3], roughness: 0.9 }), 1.8 + i * 0.22, 0.48 + Math.floor(i / 3) * 0.4, -9.6);
    if (!this.place('painted_wooden_cabinet', 4.8, 0, -2.35, Math.PI, { scale: 0.75, collide: [0.9, 0.47] })) this.box(1.0, 0.75, 0.45, M.wood, 4.8, 0.375, -2.32, { collide: true });
    this.place('painted_wooden_nightstand', 5.6, 0, -6.6, -Math.PI / 2, { collide: [0.5, 0.5] });
    this.place('vintage_suitcase', 2.3, 0, -4.2, Math.PI / 2, { scale: 0.75 });
    const vm = new THREE.Mesh(new THREE.CircleGeometry(0.35, 32), M.mirror); vm.scale.y = 1.3; vm.position.set(4.8, 1.6, -2.1); vm.rotation.y = Math.PI; s.add(vm);
    const vmf = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.03, 8, 32), M.woodDark); vmf.scale.y = 1.3; vmf.position.set(4.8, 1.6, -2.09); s.add(vmf);
    // betel nut set (เชี่ยนหมาก) on vanity
    this.cyl(0.12, 0.1, 0.1, this.mat({ color: 0x8a6a2a, metalness: 0.7, roughness: 0.3 }), 4.6, 0.94, -2.35);
    // hiding spot: under bed
    this.hidingSpots.push({ id: 'bed', name: 'ใต้เตียงห้องนอนใหญ่', room: 'master', pos: new THREE.Vector3(3.85, 0.15, -8.0), eyes: new THREE.Vector3(3.9, 0.14, -7.7), eyesDir: -Math.PI / 2 });
  }

  buildExterior() {
    const M = this.M, s = this.scene;
    const gg = new THREE.PlaneGeometry(200, 200); { const u = gg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 200 / 3, u.getY(i) * 200 / 3); }
    const ground = new THREE.Mesh(gg, M.grass); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; s.add(ground);
    this.place('old_tyre', 3.2, 0.3, 8.9, 0.4);
    this.place('wooden_crate_01', 4.4, 0, 6.6, 0.1);
    this.place('plastic_crate_01', 3.4, 0, 6.5, -0.3);
    this.place('plastic_monobloc_chair_01', 4.2, 0, 8.0, 2.4);
    // stone path to the office
    for (let i = 0; i < 6; i++) this.box(0.6, 0.06, 0.45, this.mat({ color: 0x5a5852, roughness: 0.95 }), 2.6 + i * 0.75, 0.01, 10 + Math.sin(i) * 0.3, { shadow: false });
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
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.soft('255,170,80'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); flame.scale.setScalar(0.35); flame.position.set(0, 1.45, 0.3); sh.add(flame);
    this.refs.candle = { light: candle, flame, color: new THREE.Color(0xff9040), override: null };
    this.anim.push(() => { const c = this.refs.candle; candle.intensity = 1.0 + Math.random() * 0.5; candle.color.copy(c.override || c.color); flame.material.color.copy(c.override || c.color); });
    // offerings: tiny figurines & red drinks (น้ำแดง) at the spirit house
    for (let i = 0; i < 3; i++) this.cyl(0.025, 0.025, 0.12, this.mat({ color: 0xb01818, roughness: 0.2, transparent: true, opacity: 0.85 }), -0.2 + i * 0.12, 1.43, 0.25, 8, sh);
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
      ['office', 0.02, 7.87, 3.2, 0xffd8a0, 'lamp'],
      ['attic', -0.4, -3.6, 5, 0xffa860, 'attic'],
    ];
    const glowTex = TX.soft('255,220,170');
    for (const [id, x, z, I, col, kind] of defs) {
      const y = kind === 'tube' ? H - 0.12 : kind === 'lamp' ? 1.42 : kind === 'attic' ? ATTIC_Y + 1.6 : H - 0.55;
      const L = new THREE.PointLight(col, I, kind === 'lamp' ? 7 : 13, 1.7);
      L.position.set(x, y - 0.1, z);
      // one point light at a time casts shadows (the room on screen) — set up all of them
      L.shadow.mapSize.set(1024, 1024); L.shadow.bias = -0.004; L.shadow.normalBias = 0.03; L.shadow.camera.near = 0.15; L.shadow.camera.far = 14;
      s.add(L);
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: col, emissiveIntensity: 3 });
      let bulb;
      if (kind === 'tube') {
        bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8), bulbMat); bulb.rotation.z = Math.PI / 2; bulb.position.set(x, y, z);
        this.box(1.1, 0.05, 0.1, this.M.white, x, H - 0.05, z, { shadow: false });
      } else if (kind === 'lamp') {
        bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), bulbMat); bulb.position.set(x, y, z);
      } else {
        bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), bulbMat); bulb.position.set(x, y, z);
        this.box(0.01, 0.5, 0.01, this.M.black, x, kind === 'attic' ? y + 0.3 : H - 0.25, z, { shadow: false });
        if (kind === 'pendant') {
          const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 20, 1, true), this.mat({ color: 0x5a4a30, side: THREE.DoubleSide, roughness: 0.8 }));
          shade.position.set(x, y + 0.08, z); s.add(shade);
        }
      }
      s.add(bulb);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.position.copy(bulb.position); glow.scale.setScalar(kind === 'tube' ? 1.4 : kind === 'lamp' ? 0.35 : 0.9); s.add(glow);
      this.lights[id] = { light: L, bulb, bulbMat, glow, base: I, col: new THREE.Color(col), factor: 1, flicker: 0, override: null, dead: 0 };
    }
  }

  // small details that sell realism on camera: ceiling fan, cobwebs, camera domes, clutter
  buildDetails() {
    const s = this.scene, M = this.M;
    // ceiling fan (living room)
    const fan = new THREE.Group(); fan.position.set(-1.2, H - 0.05, 0.9); s.add(fan);
    const fm = this.mat({ color: 0x3a3028, roughness: 0.5, metalness: 0.3 });
    this.cyl(0.02, 0.02, 0.3, fm, 0, -0.15, 0, 8, fan);
    this.cyl(0.12, 0.09, 0.1, fm, 0, -0.33, 0, 20, fan);
    const blades = new THREE.Group(); fan.add(blades);
    const fmodel = model('ceiling_fan');
    if (fmodel) { fan.children.forEach(c => c.visible = false); blades.add(fmodel); }
    else { blades.position.y = -0.36; for (let i = 0; i < 4; i++) { const b = this.box(0.62, 0.012, 0.13, M.wood, 0.38, 0, 0, { parent: blades }); const pv = new THREE.Group(); pv.rotation.y = i * Math.PI / 2; pv.add(b); b.rotation.x = 0.12; blades.add(pv); } }
    blades.visible = true;
    this.refs.fan = { blades, speed: 2.2 };
    this.anim.push((dt) => { blades.rotation.y += dt * this.refs.fan.speed; });
    // cobwebs in ceiling corners
    const webM = new THREE.MeshBasicMaterial({ map: TX.cobweb(), transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    const corners = [[-3.9, -1.9, 0], [-9.9, 5.9, 1], [-9.9, -1.9, 0], [-5.9, -9.9, 0], [5.9, -9.9, 3], [-5.9, -2.1, 1], [5.9, -2.1, 2], [-3.9, 5.9, 1]];
    for (const [x, z, k] of corners) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), webM);
      w.position.set(x + (k === 0 || k === 1 ? 0.25 : -0.25) * (k === 1 ? 1 : 1), H - 0.25, z + (k === 1 || k === 2 ? -0.25 : 0.25));
      w.rotation.set(-0.6, Math.PI / 4 + k * Math.PI / 2, 0);
      s.add(w);
    }
    // physical CCTV domes with red LEDs
    const domeM = this.mat({ color: 0xd8d8d0, roughness: 0.3 });
    const lensM = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05, metalness: 0.8 });
    const ledM = new THREE.MeshBasicMaterial({ color: 0xff2010 });
    for (const c of CAMS) {
      if (c.id === 'yard' || c.id === 'attic') continue;
      const g = new THREE.Group(); g.position.set(c.pos[0], c.pos[1] - 0.02, c.pos[2]); s.add(g);
      (this.camModels || (this.camModels = {}))[c.id] = g;
      const cm = model('security_camera_01', { scale: 0.75 });
      if (cm) { g.add(cm); g.lookAt(c.look[0], c.look[1], c.look[2]); g.rotation.z = 0; const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), ledM); led.position.set(0.04, 0.03, 0.12); g.add(led); }
      else {
        this.box(0.14, 0.06, 0.14, domeM, 0, 0.12, 0, { parent: g, shadow: false });
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), lensM); lens.position.y = 0.08; g.add(lens);
      }
    }
    // hanging calendar in kitchen, extra clutter
    const cal = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), this.mat({ map: TX.calendar(), roughness: 0.9 })); cal.position.set(-9.91, 1.7, 4.2); cal.rotation.y = Math.PI / 2; s.add(cal);
    for (let i = 0; i < 6; i++) this.box(0.05 + Math.random() * 0.03, 0.22 + Math.random() * 0.08, 0.16, this.mat({ color: [0x6a2a1a, 0x2a3a5a, 0x5a5a2a, 0x3a2a3a][i % 4], roughness: 0.8 }), -2.4 + i * 0.075, 0.95, -9.75);
    void M;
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
      l.glow.material.color.copy(c); l.glow.material.opacity = 0.35 * Math.min(1, f);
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
