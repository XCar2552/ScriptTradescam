// โมเดลตัวละคร (entities) — สร้างจาก primitive + texture ที่วาดด้วยโค้ด
import * as THREE from 'three';
import * as TX from './textures.js';

const std = (o) => new THREE.MeshStandardMaterial(o);

function shadowAll(g) { g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g; }

function limb(len, r0, r1, mat) {
  // cylinder pivoting at its top
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 10), mat);
  m.position.y = -len / 2; g.add(m);
  return g;
}

function hand(mat, fingerLen = 0.09, scale = 1) {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.025), mat); palm.position.y = -0.035; g.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = limb(fingerLen, 0.007, 0.004, mat); f.position.set(-0.022 + i * 0.015, -0.07, 0); f.rotation.x = 0.25 + Math.random() * 0.2; g.add(f);
  }
  g.scale.setScalar(scale);
  return g;
}

// sculpted head: sphere displaced into a skull with eye sockets, brow, nose, cheekbones, mouth & jaw
function sculptHead(kind, r) {
  const g = new THREE.SphereGeometry(r, 64, 48);
  const p = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  const G = (a, b) => Math.exp(-a / b);
  const deep = { grandma: 1.25, boy: 1.0, mother: 1.1, father: 1.5 }[kind];
  const mouthOpen = { grandma: 0.4, boy: 0.3, mother: 1.0, father: 1.8 }[kind];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); n.copy(v).normalize();
    const fx = n.x, fy = n.y, fz = Math.max(0, n.z);
    let d = 0;
    if (fz > 0) {
      for (const sx of [-1, 1]) d -= 0.2 * deep * G((fx - sx * 0.31) ** 2 + ((fy - 0.05) ** 2) * 1.4, 0.011) * fz;   // eye sockets
      d += 0.06 * G((fy - 0.17) ** 2, 0.003) * G(fx * fx, 0.2) * fz;                                                // brow ridge
      d += 0.2 * G(fx * fx, 0.004) * G((fy + 0.07) ** 2, 0.012) * fz;                                                // nose
      for (const sx of [-1, 1]) d += 0.07 * G((fx - sx * 0.46) ** 2 + (fy + 0.1) ** 2, 0.02) * fz;                    // cheekbones
      for (const sx of [-1, 1]) d -= 0.05 * deep * G((fx - sx * 0.42) ** 2 + (fy + 0.3) ** 2, 0.015) * fz;            // hollow cheeks
      d -= 0.06 * mouthOpen * G(fx * fx, 0.03) * G((fy + 0.36) ** 2, 0.004 * (1 + mouthOpen)) * fz;                   // mouth
      d += 0.05 * G(fx * fx, 0.03) * G((fy + 0.62) ** 2, 0.01) * fz;                                                 // chin
    }
    v.x *= 0.86 * (fy < 0 ? 1 - (-fy) * 0.28 : 1);   // narrow jaw, flat temples
    v.z *= fy < -0.2 ? 0.95 : 1;
    v.addScaledVector(n, d * r);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function head(kind, r, skinMat) {
  const faceMat = std({ map: TX.faceTexture(kind), roughness: 0.62, color: 0xb8b8b8 });
  const h = new THREE.Mesh(sculptHead(kind, r), faceMat);
  h.scale.set(1.0, 1.1, 1.0);
  // glossy wet eyeballs deep in the sockets
  const eyeM = kind === 'grandma' ? std({ color: 0xb8bcb0, roughness: 0.15 }) : kind === 'father' ? std({ color: 0x0a0806, emissive: 0x402008, roughness: 0.1 }) : std({ color: 0x020202, roughness: 0.05, metalness: 0.3 });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(r * 0.13, 12, 10), eyeM);
    e.position.set(sx * r * 0.29, r * 0.05, r * 0.8);
    h.add(e);
  }
  void skinMat;
  return h;
}

function hairCurtain(len, width, mat, count, radius, arc = Math.PI * 2, startAngle = 0) {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const a = startAngle + (i / count) * arc;
    const geo = new THREE.PlaneGeometry(width, len, 1, 6);
    // slight curl outward
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k); p.setZ(k, ((len / 2 - y) / len) ** 2 * 0.06); }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(Math.sin(a) * radius, -len / 2, Math.cos(a) * radius);
    m.rotation.y = a;
    g.add(m);
  }
  return g;
}

// ---------------- ยายผิน ----------------
export function makeGrandma(seated = false) {
  const g = new THREE.Group();
  const skin = std({ color: 0x8a8070, roughness: 0.8 });
  const blouse = std({ color: 0x8c8676, roughness: 0.95 });
  const sarong = std({ map: TX.fabric([50, 34, 52]), roughness: 0.95 });
  const hairM = std({ map: TX.hairTexture('#ccc', true), transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 1 });

  const torso = new THREE.Group(); g.add(torso);
  if (!seated) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.78, 16), sarong); skirt.position.y = 0.39; g.add(skirt);
    torso.position.y = 0.76; torso.rotation.x = 0.5; // hunched
  } else {
    const lap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.45), sarong); lap.position.set(0, 0.55, 0.12); g.add(lap);
    const shins = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 0.14), sarong); shins.position.set(0, 0.25, 0.33); g.add(shins);
    torso.position.set(0, 0.6, -0.05); torso.rotation.x = 0.25;
  }
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.32, 6, 12), blouse); chest.position.y = 0.27; torso.add(chest);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 8), skin); neck.position.y = 0.6; torso.add(neck);
  const headG = new THREE.Group(); headG.position.set(0, 0.72, 0.04); torso.add(headG);
  headG.rotation.x = seated ? -0.15 : -0.45;
  const hd = head('grandma', 0.11, skin); headG.add(hd);
  // hair: grey, thin, long
  const hair = hairCurtain(seated ? 0.5 : 0.75, 0.12, hairM, 9, 0.1, Math.PI * 1.3, Math.PI * 0.35);
  hair.position.y = 0.09; headG.add(hair);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), hairM); cap.position.y = 0.01; cap.scale.set(0.92, 1.1, 0.97); headG.add(cap);
  // arms
  for (const s of [-1, 1]) {
    const up = limb(0.3, 0.04, 0.035, blouse); up.position.set(s * 0.17, 0.48, 0); up.rotation.set(seated ? -0.8 : -0.9, 0, s * 0.12); torso.add(up);
    const lo = limb(0.3, 0.03, 0.022, skin); lo.position.y = -0.3; lo.rotation.x = seated ? -0.5 : -0.3; up.add(lo);
    const hnd = hand(skin, 0.1); hnd.position.y = -0.3; lo.add(hnd);
  }
  g.userData.head = headG;
  return shadowAll(g);
}

// ---------------- เด็กชายต้น ----------------
export function makeBoy() {
  const g = new THREE.Group();
  const skin = std({ color: 0x86827a, roughness: 0.8 });
  const shirt = std({ color: 0x9c9c96, roughness: 0.9 });
  const shorts = std({ color: 0x1a2440, roughness: 0.9 });
  const shoe = std({ color: 0x0a0a0a, roughness: 0.4 });
  const hairM = std({ color: 0x0a0806, roughness: 0.9 });
  for (const s of [-1, 1]) {
    const leg = limb(0.42, 0.045, 0.04, skin); leg.position.set(s * 0.07, 0.5, 0); g.add(leg);
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.16), shoe); sh.position.set(0, -0.44, 0.03); leg.add(sh);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.1, 8), shirt); sock.position.y = -0.36; leg.add(sock);
  }
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.2, 14), shorts); sh.position.y = 0.55; g.add(sh);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.22, 6, 12), shirt); torso.position.y = 0.8; g.add(torso);
  // name tag / school emblem
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.02), std({ color: 0x223388 })); tag.position.set(0.06, 0.88, 0.14); g.add(tag);
  const headG = new THREE.Group(); headG.position.y = 1.12; g.add(headG);
  const hd = head('boy', 0.14, skin); headG.add(hd);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.142, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), hairM); hair.scale.set(0.92, 1.1, 0.97); hair.position.y = 0.012; headG.add(hair);
  const arms = [];
  for (const s of [-1, 1]) {
    const up = limb(0.25, 0.035, 0.03, shirt); up.position.set(s * 0.17, 0.98, 0); up.rotation.z = s * 0.15; g.add(up);
    const lo = limb(0.24, 0.028, 0.022, skin); lo.position.y = -0.25; up.add(lo);
    const hnd = hand(skin, 0.06, 0.8); hnd.position.y = -0.24; lo.add(hnd);
    arms.push(up);
  }
  g.userData.head = headG; g.userData.arms = arms;
  return shadowAll(g);
}

// glowing eyes peeking from a hiding spot
export function makeEyes() {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: 0xfff4d8 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), m); e.position.x = s * 0.035; g.add(e);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.soft('255,240,210'), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(0.06); glow.position.x = s * 0.035; g.add(glow);
  }
  return g;
}

// ---------------- แม่ศรี ----------------
export function makeMother() {
  const g = new THREE.Group();
  const skin = std({ color: 0x6a7676, roughness: 0.4, metalness: 0.05 });
  const dress = std({ color: 0x86888a, roughness: 0.55, transparent: true, opacity: 0.96, side: THREE.DoubleSide });
  const hairM = std({ map: TX.hairTexture('#000', false), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.3, color: 0x777777 });
  // long dress (lathe), wet & torn at hem
  const pts = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(0.3 - t * 0.17 + Math.sin(t * 9) * 0.01, t * 1.35)); }
  const dg = new THREE.LatheGeometry(pts, 24);
  const p = dg.attributes.position;
  for (let k = 0; k < p.count; k++) if (p.getY(k) < 0.05) p.setY(k, p.getY(k) + Math.random() * 0.12);
  const body = new THREE.Mesh(dg, dress); g.add(body);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.25, 6, 12), dress); chest.position.y = 1.45; g.add(chest);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.14, 8), skin); neck.position.y = 1.72; g.add(neck);
  const headG = new THREE.Group(); headG.position.y = 1.86; g.add(headG);
  headG.rotation.x = 0.35; headG.rotation.z = 0.12; // tilted, broken posture
  const hd = head('mother', 0.11, skin); headG.add(hd);
  // hair covering the face completely, down to the waist
  const hairFront = hairCurtain(0.95, 0.1, hairM, 14, 0.115, Math.PI * 2, 0); hairFront.position.y = 0.08; headG.add(hairFront);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), std({ color: 0x050403, roughness: 0.3 })); cap.scale.set(0.92, 1.1, 0.97); headG.add(cap);
  const arms = [];
  for (const s of [-1, 1]) {
    const up = limb(0.36, 0.035, 0.03, skin); up.position.set(s * 0.15, 1.62, 0); up.rotation.z = s * 0.08; g.add(up);
    const lo = limb(0.36, 0.028, 0.02, skin); lo.position.y = -0.36; up.add(lo);
    const hnd = hand(skin, 0.13); hnd.position.y = -0.36; lo.add(hnd);
    arms.push(up);
  }
  g.userData.head = headG; g.userData.arms = arms; g.userData.dress = dress;
  return shadowAll(g);
}

// ---------------- พ่อชาติ (คนบนฝ้า) ----------------
export function makeFather() {
  const g = new THREE.Group();
  const skin = std({ color: 0x5a5650, roughness: 0.6 });
  const cloth = std({ color: 0x2a2824, roughness: 1 });
  // hanging upside-down from the ceiling — group origin at ceiling
  const body = new THREE.Group(); g.add(body);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.55, 6, 12), cloth); torso.position.y = -0.55; body.add(torso);
  const ribs = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.3, 6, 12), skin); ribs.position.set(0, -0.6, 0.06); body.add(ribs);
  // legs going up to the ceiling (bent)
  for (const s of [-1, 1]) {
    const th = limb(0.55, 0.05, 0.04, cloth); th.position.set(s * 0.1, -0.2, 0); th.rotation.set(Math.PI + 0.6, 0, s * 0.5); body.add(th);
    const sh = limb(0.55, 0.04, 0.03, skin); sh.position.y = -0.55; sh.rotation.x = -1.6; th.add(sh);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.3, 8), skin); neck.position.y = -1.05; body.add(neck);
  const headG = new THREE.Group(); headG.position.y = -1.28; body.add(headG);
  headG.rotation.z = Math.PI; // upside down
  const hd = head('father', 0.13, skin); hd.scale.set(0.85, 1.35, 0.9); headG.add(hd);
  const hairM = std({ map: TX.hairTexture('#000'), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, color: 0x555555 });
  const hair = hairCurtain(0.35, 0.1, hairM, 8, 0.1, Math.PI * 1.4, Math.PI * 0.3); hair.position.y = 0.12; hair.rotation.z = 0; headG.add(hair);
  // very long arms reaching down
  const arms = [];
  for (const s of [-1, 1]) {
    const up = limb(0.6, 0.04, 0.032, skin); up.position.set(s * 0.17, -0.85, 0); up.rotation.set(-0.3, 0, Math.PI + s * -0.35); body.add(up);
    // rotate so it points downward
    up.rotation.set(0.5, 0, s * 0.35);
    const lo = limb(0.65, 0.03, 0.02, skin); lo.position.y = -0.6; lo.rotation.x = -0.7; up.add(lo);
    const hnd = hand(skin, 0.18, 1.2); hnd.position.y = -0.65; lo.add(hnd);
    arms.push(up);
  }
  g.userData.head = headG; g.userData.arms = arms; g.userData.body = body;
  return shadowAll(g);
}

// peeking head (from attic hatch)
export function makeFatherPeek() {
  const g = new THREE.Group();
  const skin = std({ color: 0x5a5650, roughness: 0.6 });
  const hd = head('father', 0.13, skin); hd.scale.set(0.85, 1.35, 0.9); hd.rotation.z = Math.PI; g.add(hd);
  const hairM = std({ map: TX.hairTexture('#000'), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, color: 0x555555 });
  const hair = hairCurtain(0.5, 0.1, hairM, 10, 0.1, Math.PI * 2, 0); hair.rotation.x = Math.PI; hair.position.y = -0.1; g.add(hair);
  for (const s of [-1, 1]) {
    const f = hand(skin, 0.18, 1.3); f.position.set(s * 0.3, 0.12, 0.15); f.rotation.x = Math.PI * 0.8; g.add(f);
  }
  return shadowAll(g);
}

// porcelain doll (ตุ๊กตา)
export function makeDoll() {
  const g = new THREE.Group();
  const porcelain = std({ color: 0xe8e0d8, roughness: 0.25 });
  const dress = std({ color: 0x7a1a24, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 12), dress); body.position.y = 0.11; g.add(body);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), porcelain); hd.position.y = 0.28; g.add(hd);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.063, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), std({ color: 0x1a0a05 })); hair.position.y = 0.285; g.add(hair);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x000000 });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), eyeM); e.position.set(s * 0.02, 0.29, 0.053); g.add(e); }
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.004, 0.05), eyeM); crack.position.set(0.02, 0.305, 0.06); crack.rotation.z = 0.4; g.add(crack);
  return shadowAll(g);
}
