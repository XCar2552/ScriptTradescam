// Touch controls — จอยสติ๊กซ้าย, ลากจอขวาเพื่อหันมอง, ปุ่มแอ็กชันฝั่งขวา (รองรับมัลติทัช)
const $ = (id) => document.getElementById(id);

export function detectTouch() {
  try {
    return matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);
  } catch (e) { return false; }
}

// แปลงข้อความที่อ้างถึงปุ่มคีย์บอร์ด ให้เป็นปุ่มบนจอ
export function adaptText(s) {
  return s
    .replace(/คลิกซ้าย\s*\/\s*Q/g, 'ปุ่ม 📷')
    .replace(/คลิกซ้าย/g, 'ปุ่ม 📷')
    .replace(/SPACE/g, 'ปุ่ม 👁')
    .replace(/<kbd>E<\/kbd>/g, '✋')
    .replace(/(^|[^A-Za-z])E(?![A-Za-z])/g, '$1ปุ่ม ✋');
}

export class TouchControls {
  constructor(game) {
    this.g = game;
    this.enabled = false;
    this.move = { x: 0, z: 0, mag: 0 };
    this.stick = null;   // {id, ox, oy}
    this.look = null;    // {id, x, y}
    this.root = $('touch');
    this.base = $('stickBase'); this.knob = $('stickKnob');
    const opts = { passive: false };
    this.root.addEventListener('touchstart', (e) => this.onStart(e), opts);
    this.root.addEventListener('touchmove', (e) => this.onMove(e), opts);
    this.root.addEventListener('touchend', (e) => this.onEnd(e), opts);
    this.root.addEventListener('touchcancel', (e) => this.onEnd(e), opts);

    const btn = (id, down, up) => {
      const el = $(id);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); this.haptic(8); down && down(); }, opts);
      const rel = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('down'); up && up(); };
      el.addEventListener('touchend', rel, opts);
      el.addEventListener('touchcancel', rel, opts);
    };
    const g = game;
    btn('tPhoto', () => g.takePhoto());
    btn('tUse', () => { g.keys.KeyE = true; g.interactPress(); }, () => { g.keys.KeyE = false; g.holdT = 0; });
    btn('tEye', () => { g.keys.Space = true; }, () => { g.keys.Space = false; });
    btn('tFlash', () => g.toggleFlash());
    btn('tAim', () => { g.aiming = !g.aiming; $('tAim').classList.toggle('on', g.aiming); });
    btn('tRun', () => { this.runLock = !this.runLock; $('tRun').classList.toggle('on', this.runLock); });
    btn('tPause', () => g.pause());
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    document.body.classList.add('touch');
  }

  haptic(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* not supported */ } }

  onStart(e) {
    e.preventDefault();
    if (this.g.state !== 'play') return;
    for (const t of e.changedTouches) {
      const leftSide = t.clientX < innerWidth * 0.42;
      if (leftSide && !this.stick) {
        this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY };
        this.base.style.transform = `translate(${t.clientX - 60}px, ${t.clientY - 60}px)`;
        this.knob.style.transform = `translate(${t.clientX - 26}px, ${t.clientY - 26}px)`;
        this.base.classList.add('on'); this.knob.classList.add('on');
      } else if (!this.look) {
        this.look = { id: t.identifier, x: t.clientX, y: t.clientY };
      }
    }
  }

  onMove(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (this.stick && t.identifier === this.stick.id) {
        let dx = t.clientX - this.stick.ox, dy = t.clientY - this.stick.oy;
        const R = 55, d = Math.hypot(dx, dy);
        // floating stick: drag the base along when the thumb goes far
        if (d > R * 1.6) { const k = (d - R * 1.6) / d; this.stick.ox += dx * k; this.stick.oy += dy * k; dx = t.clientX - this.stick.ox; dy = t.clientY - this.stick.oy; this.base.style.transform = `translate(${this.stick.ox - 60}px, ${this.stick.oy - 60}px)`; }
        const dd = Math.hypot(dx, dy), cl = Math.min(dd, R);
        const nx = dd ? dx / dd : 0, ny = dd ? dy / dd : 0;
        this.knob.style.transform = `translate(${this.stick.ox + nx * cl - 26}px, ${this.stick.oy + ny * cl - 26}px)`;
        const mag = Math.max(0, (Math.min(dd, R * 1.4) - 6) / R);
        this.move = { x: nx * Math.min(1, mag), z: ny * Math.min(1, mag), mag };
      } else if (this.look && t.identifier === this.look.id) {
        const dx = t.clientX - this.look.x, dy = t.clientY - this.look.y;
        this.look.x = t.clientX; this.look.y = t.clientY;
        const P = this.g.player;
        const s = (this.g.aiming ? 0.0026 : 0.0052) * (900 / Math.max(600, Math.min(innerWidth, 1400)));
        P.yaw -= dx * s;
        P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - dy * s * 0.85));
      }
    }
  }

  onEnd(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (this.stick && t.identifier === this.stick.id) { this.stick = null; this.move = { x: 0, z: 0, mag: 0 }; this.base.classList.remove('on'); this.knob.classList.remove('on'); }
      if (this.look && t.identifier === this.look.id) this.look = null;
    }
  }

  reset() { this.stick = this.look = null; this.move = { x: 0, z: 0, mag: 0 }; this.base.classList.remove('on'); this.knob.classList.remove('on'); for (const k of ['KeyE', 'Space']) this.g.keys[k] = false; }

  // per-frame HUD bits
  update() {
    if (!this.enabled) return;
    const g = this.g;
    $('tUse').classList.toggle('ready', !!g.focus);
    $('tPhoto').style.setProperty('--cd', (g.photoCD / 2.4).toFixed(3));
    $('tFlash').classList.toggle('on', g.flashOn);
  }
}
