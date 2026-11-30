// UI helpers: icon set (SVG, stroke-based) + floor-plan camera map + report type list
const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICON = {
  report: svg('<path d="M5 21V4"/><path d="M5 4h11.5l-2.2 4 2.2 4H5"/>'),
  ir: svg('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v1.5M4.5 4.5l1 1M19.5 4.5l-1 1"/>'),
  monitor: svg('<rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M8.5 20.5h7M12 16.5v4"/>'),
  down: svg('<rect x="3" y="3.5" width="18" height="11" rx="2"/><path d="M8 18l4 3 4-3"/>'),
  radio: svg('<rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M7 8l10-4.5"/><circle cx="8.5" cy="14" r="2.6"/><path d="M14.5 12.5h3.5M14.5 15.5h3.5"/>'),
  valve: svg('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="1.6"/><path d="M12 4.5v15M4.5 12h15M6.7 6.7l10.6 10.6"/>'),
  light: svg('<path d="M8.5 3h7v3.5l-1.5 3V21h-4V9.5L8.5 6.5z"/><path d="M12 13v2.5"/>'),
  pause: svg('<path d="M9 5v14M15 5v14"/>'),
  full: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  exitfull: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
};

export const TYPES = [
  { id: 'moved', name: 'วัตถุเคลื่อนที่', sub: 'ของย้ายที่ / หัน / ลอย', icon: svg('<path d="M4 12h16M16 8l4 4-4 4M8 8l-4 4 4 4"/>') },
  { id: 'extra', name: 'วัตถุแปลกปลอม', sub: 'มีของที่ไม่เคยมี', icon: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>') },
  { id: 'missing', name: 'วัตถุหายไป', sub: 'ของที่เคยมีหายไป', icon: svg('<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 2.6"/><path d="M8.5 12h7"/>') },
  { id: 'picture', name: 'ภาพ / รอย / ข้อความ', sub: 'รูปเปลี่ยน คราบ รอยมือ', icon: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15.5l5-4.5 4 3.5 3-2.5 6 5"/><circle cx="16" cy="9" r="1.4"/>') },
  { id: 'device', name: 'แสง / อุปกรณ์', sub: 'ไฟ ทีวี นาฬิกา พัดลม', icon: svg('<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.8 10.6c.6.5.8 1.3.8 2.4h6c0-1.1.2-1.9.8-2.4A6 6 0 0 0 12 3z"/>') },
  { id: 'door', name: 'ประตู / หน้าต่าง', sub: 'เปิด ปิด หรือเกินมา', icon: svg('<path d="M6 21V3.5h11V21"/><path d="M4 21h16"/><circle cx="14" cy="12.5" r="0.9"/>') },
  { id: 'entity', name: 'ผี / สิ่งมีชีวิต', sub: 'ร่าง เงา ใบหน้า ดวงตา', icon: svg('<path d="M6 20.5V10a6 6 0 0 1 12 0v10.5l-2-1.6-2 1.6-2-1.6-2 1.6-2-1.6z"/><circle cx="10" cy="10.5" r="0.9"/><circle cx="14" cy="10.5" r="0.9"/>') },
  { id: 'frozen', n2: true, name: 'ภาพค้าง / กล้องขัดข้อง', sub: 'เวลาไม่เดิน ภาพไม่ขยับ', icon: svg('<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M10 9v4M14 9v4"/><path d="M8 20.5h8"/>') },
];

// floor plan in world metres (x: -10..6, z: -10..9.5)
export const MAP_ROOMS = [
  { id: 'kitchen', n: 2, x0: -10, x1: -4, z0: -2, z1: 6 },
  { id: 'living', n: 1, x0: -4, x1: 4, z0: -2, z1: 6 },
  { id: 'child', n: 4, x0: -6, x1: -1.2, z0: -10, z1: -6 },
  { id: 'bath', n: 5, x0: -6, x1: -1.2, z0: -6, z1: -2 },
  { id: 'hall', n: 3, x0: -1.2, x1: 1.2, z0: -10, z1: -2 },
  { id: 'master', n: 6, x0: 1.2, x1: 6, z0: -10, z1: -2 },
  { id: 'yard', n: 7, x0: 2.6, x1: 6, z0: 6.6, z1: 9.5 },
  { id: 'office', n: 0, x0: -2, x1: 2, z0: 6, z1: 9.5 },
  { id: 'attic', n: 8, x0: -10, x1: -6.6, z0: -10, z1: -6.6 },
];

export function buildMap(el, onPick) {
  el.innerHTML = '';
  for (const r of MAP_ROOMS) {
    const b = document.createElement(r.id === 'office' ? 'div' : 'button');
    b.className = 'mroom' + (r.id === 'office' ? ' office' : '') + (r.id === 'yard' ? ' yard' : '') + (r.id === 'attic' ? ' attic' : '');
    b.style.left = `calc(${r.x0 + 10} * var(--s))`;
    b.style.top = `calc(${r.z0 + 10} * var(--s))`;
    b.style.width = `calc(${r.x1 - r.x0} * var(--s))`;
    b.style.height = `calc(${r.z1 - r.z0} * var(--s))`;
    b.dataset.room = r.id;
    b.innerHTML = r.id === 'office' ? '<span>คุณ</span>' : `<span>${r.n}</span><i></i>`;
    if (r.id !== 'office') b.addEventListener('click', (e) => { e.stopPropagation(); onPick(r.id); });
    el.appendChild(b);
  }
}
