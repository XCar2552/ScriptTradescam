// Procedural canvas textures — ทุกพื้นผิวในเกมวาดด้วยโค้ด ไม่มีไฟล์ภาพภายนอก
import * as THREE from 'three';

let seed = 1337;
export function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
export function rr(a, b) { return a + (b - a) * rand(); }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

export function toTex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// soft dirt / grime blotches
function grime(ctx, w, h, n, color, maxR, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w, y = rand() * h, r = rr(maxR * 0.2, maxR);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${color},${alpha * rand()})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function noiseFill(ctx, w, h, amt) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amt;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

// ---------- WOOD FLOOR (ไม้กระดานเก่า) ----------
export function woodFloor() {
  const W = 1024, H = 1024;
  const [c, ctx] = canvas(W, H);
  const planks = 6;
  const pw = W / planks;
  for (let p = 0; p < planks; p++) {
    let y = 0;
    while (y < H) {
      const len = rr(300, 700);
      const base = [rr(70, 98), rr(45, 62), rr(28, 40)];
      ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      ctx.fillRect(p * pw, y, pw, len);
      // grain
      for (let g = 0; g < 40; g++) {
        const gx = p * pw + rand() * pw;
        ctx.strokeStyle = `rgba(${rand() < 0.5 ? '30,18,10' : '130,95,60'},${rr(0.05, 0.22)})`;
        ctx.lineWidth = rr(0.6, 2.4);
        ctx.beginPath();
        ctx.moveTo(gx, y);
        const amp = rr(1, 6), fr = rr(0.005, 0.02), ph = rand() * 6;
        for (let yy = y; yy < y + len; yy += 8) ctx.lineTo(gx + Math.sin(yy * fr + ph) * amp, yy);
        ctx.stroke();
      }
      // knot
      if (rand() < 0.4) {
        const kx = p * pw + rr(20, pw - 20), ky = y + rr(30, len - 30);
        for (let k = 6; k > 0; k--) {
          ctx.strokeStyle = `rgba(35,20,10,${0.08 * k})`;
          ctx.beginPath(); ctx.ellipse(kx, ky, k * 2.2, k * 4.5, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
      // plank end seam
      ctx.fillStyle = 'rgba(15,8,4,0.9)';
      ctx.fillRect(p * pw, y + len - 2, pw, 3);
      y += len;
    }
    ctx.fillStyle = 'rgba(12,6,3,0.95)';
    ctx.fillRect(p * pw, 0, 3, H);
  }
  grime(ctx, W, H, 50, '20,12,6', 160, 0.35);
  grime(ctx, W, H, 20, '160,140,110', 60, 0.08); // dust
  noiseFill(ctx, W, H, 14);
  return toTex(c);
}

// ---------- WALLPAPER (วอลเปเปอร์ลายเก่า เปื้อนน้ำ) ----------
export function wallpaper(tint = [92, 98, 78]) {
  const W = 512, H = 512;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`;
  ctx.fillRect(0, 0, W, H);
  // damask-ish motif
  const tile = 128;
  for (let y = -tile; y < H + tile; y += tile) {
    for (let x = -tile; x < W + tile; x += tile) {
      const ox = ((y / tile) % 2) * tile / 2;
      ctx.save();
      ctx.translate(x + ox + tile / 2, y + tile / 2);
      ctx.strokeStyle = `rgba(${tint[0] + 40},${tint[1] + 38},${tint[2] + 30},0.35)`;
      ctx.fillStyle = `rgba(${tint[0] - 25},${tint[1] - 25},${tint[2] - 20},0.35)`;
      ctx.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(14, -10, 26, -34, 0, -50);
        ctx.bezierCurveTo(-26, -34, -14, -10, 0, 0);
        ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, -56, 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
  // vertical stripes
  for (let x = 0; x < W; x += 64) {
    ctx.fillStyle = 'rgba(255,240,200,0.04)';
    ctx.fillRect(x, 0, 6, H);
  }
  noiseFill(ctx, W, H, 18);
  return toTex(c);
}

// grime overlay painted per-wall would be costly; we bake stains into a second variant
export function stainedWallpaper(tint) {
  const t = wallpaper(tint);
  const c = t.image, ctx = c.getContext('2d');
  // water stains running down
  for (let i = 0; i < 7; i++) {
    const x = rand() * 512, w = rr(20, 70), len = rr(120, 480);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(50,40,20,0.5)');
    g.addColorStop(1, 'rgba(50,40,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= len; y += 20) ctx.lineTo(x + Math.sin(y * 0.05) * 6 + w * (1 - y / len), y);
    for (let y = len; y >= 0; y -= 20) ctx.lineTo(x + Math.sin(y * 0.04) * 5, y);
    ctx.fill();
  }
  grime(ctx, 512, 512, 30, '30,30,15', 90, 0.4);
  t.needsUpdate = true;
  return t;
}

// ---------- WOOD PANEL (ไม้สักผนังส่วนล่าง) ----------
export function woodPanel() {
  const W = 512, H = 256;
  const [c, ctx] = canvas(W, H);
  const boards = 8, bw = W / boards;
  for (let b = 0; b < boards; b++) {
    ctx.fillStyle = `rgb(${rr(52, 68)},${rr(30, 40)},${rr(18, 26)})`;
    ctx.fillRect(b * bw, 0, bw, H);
    for (let g = 0; g < 18; g++) {
      ctx.strokeStyle = `rgba(20,10,5,${rr(0.1, 0.3)})`;
      ctx.lineWidth = rr(0.5, 2);
      const gx = b * bw + rand() * bw;
      ctx.beginPath(); ctx.moveTo(gx, 0);
      for (let y = 0; y < H; y += 10) ctx.lineTo(gx + Math.sin(y * 0.03 + g) * 3, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(8,4,2,0.9)'; ctx.fillRect(b * bw, 0, 3, H);
    ctx.fillStyle = 'rgba(255,220,180,0.06)'; ctx.fillRect(b * bw + 3, 0, 2, H);
  }
  grime(ctx, W, H, 20, '10,5,2', 60, 0.4);
  noiseFill(ctx, W, H, 10);
  return toTex(c);
}

// ---------- CEILING ----------
export function ceiling() {
  const W = 512, H = 512;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#8c8676'; ctx.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 64) {
    ctx.fillStyle = 'rgba(30,25,18,0.7)'; ctx.fillRect(x, 0, 3, H);
  }
  grime(ctx, W, H, 18, '60,45,25', 140, 0.5);
  grime(ctx, W, H, 10, '20,20,10', 40, 0.5);
  noiseFill(ctx, W, H, 12);
  return toTex(c);
}

// ---------- TILES ----------
export function tiles(col = [150, 160, 150], size = 64) {
  const W = 512, H = 512;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#2a2a24'; ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += size) for (let x = 0; x < W; x += size) {
    const v = rr(-14, 14);
    ctx.fillStyle = `rgb(${col[0] + v},${col[1] + v},${col[2] + v})`;
    ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
    if (rand() < 0.12) { // crack
      ctx.strokeStyle = 'rgba(20,20,15,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); let cx = x + rand() * size, cy = y; ctx.moveTo(cx, cy);
      for (let k = 0; k < 6; k++) { cx += rr(-10, 10); cy += size / 6; ctx.lineTo(cx, cy); }
      ctx.stroke();
    }
  }
  grime(ctx, W, H, 40, '40,45,25', 80, 0.45);
  noiseFill(ctx, W, H, 12);
  return toTex(c);
}

export function fabric(col = [90, 24, 22]) {
  const W = 256, H = 256;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`; ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 2) { ctx.fillStyle = `rgba(0,0,0,${rr(0, 0.15)})`; ctx.fillRect(0, y, W, 1); }
  for (let x = 0; x < W; x += 2) { ctx.fillStyle = `rgba(255,255,255,${rr(0, 0.05)})`; ctx.fillRect(x, 0, 1, H); }
  grime(ctx, W, H, 12, '0,0,0', 50, 0.4);
  return toTex(c);
}

export function rug() {
  const W = 512, H = 768;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#4a1a16'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#a07a3a'; ctx.lineWidth = 10; ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = '#1c2a3a'; ctx.lineWidth = 18; ctx.strokeRect(50, 50, W - 100, H - 100);
  ctx.save(); ctx.translate(W / 2, H / 2);
  for (let r = 0; r < 8; r++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = r % 2 ? '#8a5a2a' : '#2a3a4a';
    ctx.beginPath(); ctx.ellipse(0, -90, 26, 70, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#c09a50'; ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  grime(ctx, W, H, 30, '10,5,3', 90, 0.5);
  noiseFill(ctx, W, H, 26);
  return toTex(c, false);
}

// ---------- FAMILY PORTRAIT (รูปครอบครัว) ----------
export function familyPhoto(variant = 'normal') {
  const W = 512, H = 384;
  const [c, ctx] = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#6b5a40'); g.addColorStop(1, '#3a2e20');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // people: grandma seated (center), father, mother, boy
  const people = [
    { x: 130, y: 120, s: 1.05, hair: '#1a1410' },  // father
    { x: 380, y: 125, s: 1.0, hair: '#120c08', long: true }, // mother
    { x: 255, y: 170, s: 0.95, hair: '#bbb4a6' },  // grandma seated
    { x: 300, y: 230, s: 0.65, hair: '#100a06' }   // boy
  ];
  if (variant === 'extra') people.push({ x: 455, y: 150, s: 1.1, hair: '#050505', ghost: true });
  for (const p of people) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.s, p.s);
    ctx.fillStyle = p.ghost ? 'rgba(20,16,12,0.85)' : '#2a2018';
    ctx.beginPath(); ctx.moveTo(-55, 220); ctx.quadraticCurveTo(-50, 70, 0, 60); ctx.quadraticCurveTo(50, 70, 55, 220); ctx.fill();
    ctx.fillStyle = p.ghost ? '#0b0907' : '#c8b393';
    ctx.beginPath(); ctx.ellipse(0, 25, 26, 33, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.hair;
    ctx.beginPath(); ctx.ellipse(0, 8, 28, 22, 0, Math.PI, 0); ctx.fill();
    if (p.long) ctx.fillRect(-28, 8, 10, 70), ctx.fillRect(18, 8, 10, 70);
    const blank = variant === 'faceless' || p.ghost;
    if (!blank) {
      ctx.fillStyle = '#2a1e14';
      ctx.fillRect(-12, 20, 7, 3); ctx.fillRect(5, 20, 7, 3);
      ctx.fillRect(-6, 42, 12, 2);
    } else if (variant === 'faceless' && !p.ghost) {
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(-10, 22, 6, 8, 0, 0, Math.PI * 2); ctx.ellipse(10, 22, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 46, 8, 11, 0, 0, Math.PI * 2); ctx.fill();
    } else if (p.ghost) {
      ctx.fillStyle = '#ddd';
      ctx.beginPath(); ctx.arc(-10, 22, 2.5, 0, 7); ctx.arc(10, 22, 2.5, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  // sepia & age
  const img = ctx.getImageData(0, 0, W, H); const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 + (rand() - 0.5) * 30;
    d[i] = l * 1.07 + 10; d[i + 1] = l * 0.9 + 5; d[i + 2] = l * 0.7;
  }
  ctx.putImageData(img, 0, 0);
  grime(ctx, W, H, 14, '30,20,10', 120, 0.5);
  const vg = ctx.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 330);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  return toTex(c, false);
}

// ---------- PAINTING (ภาพวาดคลองยามค่ำ) ----------
export function painting(variant = 'normal') {
  const W = 512, H = 360;
  const [c, ctx] = canvas(W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.55);
  sky.addColorStop(0, '#0e1420'); sky.addColorStop(1, '#3a4a50');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#d8d0a0'; ctx.beginPath(); ctx.arc(380, 70, 26, 0, 7); ctx.fill();
  // trees
  ctx.fillStyle = '#0a0f0c';
  for (let i = 0; i < 18; i++) { const x = rr(0, W), h = rr(60, 140); ctx.beginPath(); ctx.ellipse(x, H * 0.5 - h * 0.3, rr(25, 50), h * 0.5, 0, 0, 7); ctx.fill(); }
  // house on stilts
  ctx.fillStyle = '#1a1410'; ctx.fillRect(90, 120, 110, 60);
  ctx.beginPath(); ctx.moveTo(80, 122); ctx.lineTo(145, 80); ctx.lineTo(210, 122); ctx.fill();
  ctx.fillStyle = '#e0b050'; ctx.fillRect(110, 135, 16, 18);
  if (variant === 'figure') { ctx.fillStyle = '#c01818'; ctx.fillRect(160, 135, 16, 18); }
  for (let i = 0; i < 6; i++) ctx.fillRect(95 + i * 20, 180, 4, 40);
  // water
  const wtr = ctx.createLinearGradient(0, H * 0.55, 0, H);
  wtr.addColorStop(0, '#26343a'); wtr.addColorStop(1, '#0a0e10');
  ctx.fillStyle = wtr; ctx.fillRect(0, H * 0.55, W, H);
  for (let i = 0; i < 60; i++) { ctx.fillStyle = `rgba(200,200,160,${rr(0.03, 0.15)})`; ctx.fillRect(rr(300, 460), rr(H * 0.6, H), rr(10, 40), 2); }
  // boat
  ctx.fillStyle = '#100c08'; ctx.beginPath(); ctx.moveTo(250, 260); ctx.quadraticCurveTo(320, 285, 400, 258); ctx.lineTo(390, 268); ctx.quadraticCurveTo(320, 290, 260, 268); ctx.fill();
  if (variant === 'figure') {
    // pale woman standing in the water, hair covering face
    ctx.fillStyle = '#cfcac0';
    ctx.beginPath(); ctx.moveTo(300, 330); ctx.lineTo(310, 235); ctx.lineTo(330, 235); ctx.lineTo(340, 330); ctx.fill();
    ctx.fillStyle = '#050403';
    ctx.beginPath(); ctx.ellipse(320, 222, 13, 16, 0, 0, 7); ctx.fill();
    ctx.fillRect(306, 222, 28, 50);
  }
  // brush texture
  for (let i = 0; i < 1500; i++) { ctx.fillStyle = `rgba(${rand() < .5 ? '0,0,0' : '255,240,200'},${rr(0.01, 0.05)})`; ctx.fillRect(rand() * W, rand() * H, rr(4, 14), rr(1, 3)); }
  const vg = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 320);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,5,0,0.7)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  return toTex(c, false);
}

export function clockFace() {
  const S = 256; const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#d8ccae'; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 4, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = '#2a1e12'; ctx.font = 'bold 26px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const rn = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2; ctx.fillText(rn[i], S / 2 + Math.cos(a) * 95, S / 2 + Math.sin(a) * 95); }
  grime(ctx, S, S, 10, '60,40,20', 60, 0.5);
  return toTex(c, false);
}

// decal: text in blood
export function bloodText(text, w = 1024, h = 384, font = 'bold 150px "Sarabun", "Tahoma", sans-serif') {
  const [c, ctx] = canvas(w, h);
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5a0404';
  ctx.fillText(text, w / 2, h / 2 - 30);
  // drips
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(rr(w * 0.1, w * 0.9));
    let y0 = -1;
    for (let y = h - 1; y > 0; y--) { if (img.data[(y * w + x) * 4 + 3] > 100) { y0 = y; break; } }
    if (y0 < 0) continue;
    const len = rr(10, 140), dw = rr(2, 6);
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, 'rgba(90,4,4,1)'); g.addColorStop(1, 'rgba(70,2,2,0.6)');
    ctx.fillStyle = g; ctx.fillRect(x - dw / 2, y0, dw, len);
    ctx.beginPath(); ctx.arc(x, y0 + len, dw * 0.8, 0, 7); ctx.fill();
  }
  return toTex(c, false);
}

export function handprints() {
  const W = 512, H = 512; const [c, ctx] = canvas(W, H);
  for (let i = 0; i < 9; i++) {
    ctx.save(); ctx.translate(rr(60, 450), rr(60, 450)); ctx.rotate(rr(-0.6, 0.6));
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '110,10,8' : '200,210,215'},${rr(0.45, 0.8)})`;
    ctx.beginPath(); ctx.ellipse(0, 0, 26, 32, 0, 0, 7); ctx.fill();
    for (let f = 0; f < 5; f++) {
      const a = -0.9 + f * 0.42; const l = f === 0 ? 30 : rr(38, 52);
      ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, -28 - l / 2, 7, l / 2, 0, 0, 7); ctx.fill(); ctx.restore();
    }
    // smear
    ctx.fillRect(-15, 20, 30, rr(20, 80));
    ctx.restore();
  }
  return toTex(c, false);
}

export function footprints() {
  const W = 256, H = 1024; const [c, ctx] = canvas(W, H);
  for (let i = 0; i < 9; i++) {
    const x = 128 + (i % 2 ? 40 : -40), y = 950 - i * 110;
    ctx.fillStyle = 'rgba(20,30,35,0.85)';
    ctx.beginPath(); ctx.ellipse(x, y, 20, 34, 0, 0, 7); ctx.fill();
    for (let t = 0; t < 5; t++) { ctx.beginPath(); ctx.arc(x - 16 + t * 8, y - 44 - (t === 0 ? 2 : 0), 5, 0, 7); ctx.fill(); }
  }
  return toTex(c, false);
}

// ---------- FACES for entities ----------
export function faceTexture(kind) {
  const W = 512, H = 512; const [c, ctx] = canvas(W, H);
  const skin = { grandma: '#cbbfae', boy: '#b9b4ad', mother: '#9fa8a8', father: '#77736c' }[kind];
  ctx.fillStyle = skin; ctx.fillRect(0, 0, W, H);
  // sphere UV: u around, v top->bottom; face centered at u=0.75? we place at u=0.25 (front for three sphere with -z)
  // We'll draw face centered at x = W*0.25 (three.js sphere: u=0.25 maps to +z... handled by rotating mesh)
  const cx = W * 0.25, cy = H * 0.52;
  grime(ctx, W, H, 40, '60,50,40', 60, 0.3);
  if (kind === 'grandma') {
    // wrinkles
    ctx.strokeStyle = 'rgba(70,55,40,0.5)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 26; i++) { ctx.beginPath(); const y = cy + rr(-70, 80); ctx.moveTo(cx - rr(20, 60), y); ctx.quadraticCurveTo(cx, y + rr(-6, 6), cx + rr(20, 60), y + rr(-4, 4)); ctx.stroke(); }
  }
  // eye sockets
  const eyeY = cy - 18, eyeDX = kind === 'boy' ? 30 : 26;
  for (const s of [-1, 1]) {
    const g = ctx.createRadialGradient(cx + s * eyeDX, eyeY, 2, cx + s * eyeDX, eyeY, kind === 'boy' ? 30 : 26);
    g.addColorStop(0, '#000'); g.addColorStop(kind === 'grandma' ? 0.45 : 0.6, '#050302'); g.addColorStop(1, 'rgba(20,10,5,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx + s * eyeDX, eyeY, 32, 0, 7); ctx.fill();
    if (kind === 'grandma') { // milky cataract eyes
      ctx.fillStyle = 'rgba(220,225,215,0.92)'; ctx.beginPath(); ctx.ellipse(cx + s * eyeDX, eyeY, 9, 6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(160,170,165,0.9)'; ctx.beginPath(); ctx.arc(cx + s * eyeDX, eyeY, 3, 0, 7); ctx.fill();
    }
    if (kind === 'boy') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx + s * eyeDX + 3, eyeY - 4, 2.2, 0, 7); ctx.fill(); }
    if (kind === 'father') { ctx.fillStyle = '#ffdca0'; ctx.beginPath(); ctx.arc(cx + s * eyeDX, eyeY, 2.6, 0, 7); ctx.fill(); }
  }
  // nose
  ctx.fillStyle = 'rgba(40,30,20,0.6)';
  ctx.beginPath(); ctx.ellipse(cx - 6, cy + 16, 3, 2, 0, 0, 7); ctx.ellipse(cx + 6, cy + 16, 3, 2, 0, 0, 7); ctx.fill();
  // mouth
  ctx.fillStyle = '#120806';
  if (kind === 'boy') {
    ctx.beginPath(); ctx.moveTo(cx - 48, cy + 34); ctx.quadraticCurveTo(cx, cy + 78, cx + 48, cy + 34); ctx.quadraticCurveTo(cx, cy + 52, cx - 48, cy + 34); ctx.fill();
    ctx.fillStyle = '#d8d0b8'; for (let t = -4; t <= 4; t++) ctx.fillRect(cx + t * 9 - 3, cy + 42 + Math.abs(t) * -1.2, 5, 6);
  } else if (kind === 'father') {
    ctx.beginPath(); ctx.ellipse(cx, cy + 58, 22, 46, 0, 0, 7); ctx.fill();
  } else if (kind === 'grandma') {
    ctx.beginPath(); ctx.moveTo(cx - 26, cy + 44); ctx.quadraticCurveTo(cx, cy + 52, cx + 26, cy + 44); ctx.lineTo(cx + 24, cy + 47); ctx.quadraticCurveTo(cx, cy + 56, cx - 24, cy + 47); ctx.fill();
    // betel-stained lips (หมาก)
    ctx.fillStyle = 'rgba(110,20,15,0.8)'; ctx.fillRect(cx - 20, cy + 44, 40, 4);
  } else {
    ctx.beginPath(); ctx.ellipse(cx, cy + 46, 12, 18, 0, 0, 7); ctx.fill();
  }
  // veins
  ctx.strokeStyle = kind === 'mother' ? 'rgba(40,60,80,0.4)' : 'rgba(80,40,50,0.25)';
  for (let i = 0; i < 14; i++) { ctx.beginPath(); let x = cx + rr(-90, 90), y = cy + rr(-100, 100); ctx.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rr(-12, 12); y += rr(-12, 12); ctx.lineTo(x, y); } ctx.stroke(); }
  noiseFill(ctx, W, H, 16);
  return toTex(c, false);
}

export function hairTexture(col = '#0a0807', grey = false) {
  const W = 128, H = 512; const [c, ctx] = canvas(W, H);
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < 400; i++) {
    const x = rand() * W;
    const l = rr(H * 0.5, H);
    ctx.strokeStyle = grey ? `rgba(${rr(150, 210)},${rr(150, 205)},${rr(140, 195)},${rr(0.4, 0.9)})` : `rgba(${rr(5, 25)},${rr(3, 18)},${rr(2, 12)},${rr(0.5, 1)})`;
    ctx.lineWidth = rr(0.6, 2);
    ctx.beginPath(); ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + rr(-10, 10), l * 0.3, x + rr(-14, 14), l * 0.7, x + rr(-10, 10), l);
    ctx.stroke();
  }
  return toTex(c, false);
}

export function soft(col = '255,255,255') {
  const S = 64; const [c, ctx] = canvas(S, S);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(0.4, `rgba(${col},0.35)`); g.addColorStop(1, `rgba(${col},0)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  return toTex(c, false);
}

export function skyTexture() {
  const W = 2048, H = 512; const [c, ctx] = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#02040a'); g.addColorStop(0.55, '#0c1626'); g.addColorStop(0.72, '#1a2838'); g.addColorStop(1, '#05070a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 700; i++) { ctx.fillStyle = `rgba(255,255,240,${rr(0.1, 0.8)})`; ctx.fillRect(rand() * W, rand() * H * 0.6, 1.2, 1.2); }
  // moon glow
  const mx = W * 0.62, my = H * 0.22;
  const mg = ctx.createRadialGradient(mx, my, 10, mx, my, 160); mg.addColorStop(0, 'rgba(200,215,230,0.5)'); mg.addColorStop(1, 'rgba(200,215,230,0)');
  ctx.fillStyle = mg; ctx.fillRect(mx - 160, my - 160, 320, 320);
  ctx.fillStyle = '#e8ecdc'; ctx.beginPath(); ctx.arc(mx, my, 22, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(150,150,130,0.35)'; ctx.beginPath(); ctx.arc(mx - 6, my - 4, 6, 0, 7); ctx.arc(mx + 8, my + 6, 4, 0, 7); ctx.fill();
  // tree line silhouettes (coconut & banana trees)
  ctx.fillStyle = '#010203';
  for (let x = 0; x < W; x += 6) { const h = 40 + Math.sin(x * 0.01) * 20 + Math.sin(x * 0.043) * 12 + rand() * 8; ctx.fillRect(x, H * 0.72 - h, 6, h + 200); }
  for (let i = 0; i < 16; i++) {
    const x = rr(0, W), base = H * 0.72, h = rr(120, 200);
    ctx.strokeStyle = '#010203'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, base); ctx.quadraticCurveTo(x + rr(-30, 30), base - h / 2, x + rr(-20, 20), base - h); ctx.stroke();
    for (let f = 0; f < 9; f++) { const a = f / 9 * Math.PI * 2; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, base - h); ctx.quadraticCurveTo(x + Math.cos(a) * 40, base - h - 20 + Math.sin(a) * 10, x + Math.cos(a) * 70, base - h + 30); ctx.stroke(); }
  }
  const t = toTex(c, false);
  return t;
}

export function staticCanvas() {
  const [c, ctx] = canvas(160, 120);
  return { c, ctx, tex: toTex(c, false) };
}

export function noteTexture() {
  const W = 256, H = 320; const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#d9cfb4'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(60,50,40,0.35)';
  for (let y = 40; y < H; y += 22) { ctx.beginPath(); ctx.moveTo(16, y); ctx.lineTo(W - 16, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(30,30,60,0.6)';
  for (let y = 36; y < H - 30; y += 22) { ctx.beginPath(); ctx.moveTo(20, y); for (let x = 20; x < rr(120, W - 20); x += 8) ctx.lineTo(x, y + rr(-2, 2)); ctx.stroke(); }
  grime(ctx, W, H, 8, '100,80,40', 70, 0.4);
  return toTex(c, false);
}

// ---------- NORMAL MAP from a color texture (Sobel on luminance) ----------
export function normalFrom(tex, strength = 2.5, invert = false) {
  const src = tex.image; const w = src.width, h = src.height;
  const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const [c, ctx] = canvas(w, h);
  const out = ctx.createImageData(w, h); const o = out.data;
  const s = invert ? -strength : strength;
  for (let y = 0; y < h; y++) {
    const y0 = ((y - 1 + h) % h) * w, y1 = y * w, y2 = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const x0 = (x - 1 + w) % w, x2 = (x + 1) % w;
      const dx = (L[y0 + x2] + 2 * L[y1 + x2] + L[y2 + x2]) - (L[y0 + x0] + 2 * L[y1 + x0] + L[y2 + x0]);
      const dy = (L[y2 + x0] + 2 * L[y2 + x] + L[y2 + x2]) - (L[y0 + x0] + 2 * L[y0 + x] + L[y0 + x2]);
      let nx = -dx * s, ny = dy * s, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y1 + x) * 4;
      o[i] = (nx * 0.5 + 0.5) * 255; o[i + 1] = (ny * 0.5 + 0.5) * 255; o[i + 2] = (nz * 0.5 + 0.5) * 255; o[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const t = toTex(c, true, false);
  t.repeat.copy(tex.repeat);
  return t;
}

// roughness map: darker (dirtier / gaps) = rougher, with a base offset
export function roughFrom(tex, base = 0.6, amount = 0.35) {
  const src = tex.image; const w = src.width, h = src.height;
  const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, ctx] = canvas(w, h);
  const out = ctx.createImageData(w, h); const o = out.data;
  for (let i = 0; i < w * h; i++) {
    const l = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
    const r = Math.max(0, Math.min(1, base + (0.5 - l) * amount * 2)) * 255;
    o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = r; o[i * 4 + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return toTex(c, true, false);
}

export function cobweb() {
  const S = 256; const [c, ctx] = canvas(S, S);
  ctx.strokeStyle = 'rgba(220,220,210,0.55)'; ctx.lineWidth = 0.8;
  const spokes = 9;
  for (let i = 0; i < spokes; i++) { const a = (i / (spokes - 1)) * Math.PI / 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * S * rr(0.8, 1), Math.sin(a) * S * rr(0.8, 1)); ctx.stroke(); }
  for (let r = 18; r < S; r += rr(12, 22)) {
    ctx.beginPath();
    for (let i = 0; i < spokes; i++) { const a = (i / (spokes - 1)) * Math.PI / 2; const rr2 = r * rr(0.92, 1.05); const x = Math.cos(a) * rr2, y = Math.sin(a) * rr2; if (i === 0) ctx.moveTo(x, y); else ctx.quadraticCurveTo(Math.cos(a - 0.1) * r * 0.9, Math.sin(a - 0.1) * r * 0.9, x, y); }
    ctx.stroke();
  }
  return toTex(c, false);
}

export function calendar() {
  const W = 256, H = 360; const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#d8d0bc'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#8a1a14'; ctx.fillRect(0, 0, W, 60);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px Tahoma, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('ก.ค. 2540', W / 2, 42);
  ctx.fillStyle = '#2a2016'; ctx.font = '16px Tahoma, sans-serif';
  for (let i = 0; i < 31; i++) { const x = 22 + (i % 7) * 35, y = 100 + Math.floor(i / 7) * 46; ctx.fillText(String(i + 1), x + 6, y); if (i === 13) { ctx.strokeStyle = '#a01010'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 6, y - 6, 15, 0, 7); ctx.stroke(); } }
  grime(ctx, W, H, 12, '80,60,30', 80, 0.5);
  return toTex(c, false);
}
