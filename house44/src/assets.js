// Asset loader — CC0 photo-scanned textures & models from Poly Haven (polyhaven.com)
// textures: assets/tex/<name>_{diff,nor,rough}.webp   models: window.H44_MODELS (base64 GLB, works offline/file://)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const TEX_NAMES = ['floor', 'floor2', 'wallpaper', 'plaster', 'peel', 'panel', 'ceiling', 'tile_floor', 'tile_wall', 'lino', 'velvet', 'carpet', 'linen', 'roof', 'beam', 'ground', 'ext_wall'];
export const MODEL_NAMES = ['Rockingchair_01', 'vintage_grandfather_clock_01', 'Television_01', 'painted_wooden_sofa', 'chinese_tea_table', 'side_table_01',
  'plastic_monobloc_chair_01', 'painted_wooden_cabinet', 'painted_wooden_cabinet_02', 'vintage_cabinet_01', 'painted_wooden_nightstand', 'old_bed_frame',
  'SchoolDesk_01', 'SchoolChair_01', 'ceiling_fan', 'potted_plant_01', 'pot_enamel_01', 'wooden_bucket_01', 'plastic_crate_01', 'cardboard_box_01',
  'vintage_suitcase', 'wall_clock', 'security_camera_01', 'desk_lamp_arm_01', 'cassette_player', 'wooden_bookshelf_worn', 'wicker_basket_01',
  'vintage_microwave', 'wooden_crate_01', 'television_02', 'jug_01', 'wooden_broom', 'trashbag', 'old_tyre'];

const T = {}, M = {};
let maxAniso = 8;

export async function loadAssets(renderer, onProgress) {
  maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const total = TEX_NAMES.length * 3 + MODEL_NAMES.length;
  let done = 0;
  const tick = () => { done++; onProgress && onProgress(done / total); };
  const tl = new THREE.TextureLoader();
  const loadTex = (url, srgb) => new Promise((res) => {
    tl.load(url, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = maxAniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      tick(); res(t);
    }, undefined, () => { tick(); res(null); });
  });
  const jobs = [];
  for (const n of TEX_NAMES) {
    const TS = window.H44_TEX || {};
    const url = (k) => TS[k] || `assets/tex/${k}.webp`;
    jobs.push(loadTex(url(`${n}_diff`), true).then(t => { (T[n] || (T[n] = {})).diff = t; }));
    jobs.push(loadTex(url(`${n}_nor`), false).then(t => { (T[n] || (T[n] = {})).nor = t; }));
    jobs.push(loadTex(url(`${n}_rough`), false).then(t => { (T[n] || (T[n] = {})).rough = t; }));
  }
  const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const src = window.H44_MODELS || {};
  for (const n of MODEL_NAMES) {
    const url = src[n] || `assets/models/${n}.glb`;
    jobs.push(gl.loadAsync(url).then(g => {
      g.scene.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const m = o.material;
          if (m && m.map) m.map.anisotropy = maxAniso;
          if (m) { m.envMapIntensity = 0.6; }
        }
      });
      M[n] = g.scene; tick();
    }).catch(() => { tick(); }));
  }
  await Promise.all(jobs);
  return { textures: T, models: M };
}

// physically based material from a scanned texture set; repeat = metres per tile
export function pbr(name, { repeat = 1, color = 0xffffff, rough = 1, normal = 1, side, envMapIntensity = 0.5 } = {}) {
  const s = T[name];
  const opts = { color, roughness: rough, metalness: 0, envMapIntensity };
  if (side) opts.side = side;
  if (!s || !s.diff) return new THREE.MeshStandardMaterial(opts);
  const c = (t) => { if (!t) return null; const k = t.clone(); k.needsUpdate = true; k.repeat.set(1 / repeat, 1 / repeat); return k; };
  const m = new THREE.MeshStandardMaterial({ ...opts, map: c(s.diff), normalMap: c(s.nor), roughnessMap: c(s.rough) });
  m.normalScale.set(normal, normal);
  return m;
}

export function hasModel(name) { return !!M[name]; }

// a fresh copy of a model; footprint helpers for placement
export function model(name, { scale = 1, tint = null } = {}) {
  const src = M[name];
  if (!src) return null;
  const g = src.clone(true);
  g.scale.setScalar(scale);
  if (tint) g.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiply(new THREE.Color(tint)); } });
  const w = new THREE.Group(); w.add(g);
  w.userData.inner = g;
  return w;
}

export function bbox(obj) { obj.updateMatrixWorld(true); return new THREE.Box3().setFromObject(obj); }
