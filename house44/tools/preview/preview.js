import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
const names = window.NAMES;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(256, 256); document.body.appendChild(r.domElement);
r.toneMapping = THREE.ACESFilmicToneMapping;
const pm = new THREE.PMREMGenerator(r);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
window.results = [];
(async () => {
  for (const n of names) {
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x404040);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const g = await loader.loadAsync('../../assets/models/' + n + '.glb');
    scene.add(g.scene);
    const b = new THREE.Box3().setFromObject(g.scene); const s = b.getSize(new THREE.Vector3()); const c = b.getCenter(new THREE.Vector3());
    const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    const d = Math.max(s.x, s.y, s.z) * 2.2;
    cam.position.set(c.x, c.y + d * 0.25, c.z + d); cam.lookAt(c);
    r.render(scene, cam);
    window.results.push({ n, size: [s.x, s.y, s.z].map(v => +v.toFixed(2)), min: [b.min.x, b.min.y, b.min.z].map(v => +v.toFixed(2)), img: r.domElement.toDataURL('image/jpeg', 0.8) });
  }
  window.done = true;
})();
