// Builds chars/veer_rig.glb (Mixamo-rigged Veer, no textures: the game applies its own) and anim/mx/<name>.json clips.
import fs from 'fs'; import path from 'path';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
globalThis.self = globalThis; globalThis.window = { URL: { createObjectURL: () => 'blob:x' } };
globalThis.FileReader = class { readAsArrayBuffer(b) { b.arrayBuffer().then(r => { this.result = r; this.onload && this.onload({ target: this }); this.onloadend && this.onloadend(); }); } readAsDataURL(b) { b.arrayBuffer().then(r => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(r).toString('base64'); this.onload && this.onload({ target: this }); this.onloadend && this.onloadend(); }); } };
THREE.TextureLoader.prototype.load = function () { return new THREE.Texture(); };
const load = f => { const b = fs.readFileSync(f); return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
const [,, skinFbx, outDir, ...animFbx] = process.argv;
fs.mkdirSync(path.join(outDir, 'anim/mx'), { recursive: true }); fs.mkdirSync(path.join(outDir, 'chars'), { recursive: true });
// ---- rig + mesh ----
if (skinFbx !== '-') {
  const S = load(skinFbx); let sk = null; S.traverse(o => { if (o.isSkinnedMesh) sk = o; });
  const g = sk.geometry; const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); // glTF image orientation, like the game's other characters
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
  g.clearGroups(); const gm = mergeVertices(g, 1e-5); gm.computeBoundingSphere(); sk.geometry = gm;
  sk.material = new THREE.MeshStandardMaterial({ name: 'skin' });
  S.animations = [];
  const glb = await new Promise((res, rej) => new GLTFExporter().parse(S, res, rej, { binary: true, onlyVisible: false }));
  fs.writeFileSync(path.join(outDir, 'chars/veer_rig.glb'), Buffer.from(glb));
  const bones = []; sk.skeleton.bones.forEach(b => bones.push(b.name));
  console.log('rig', (glb.byteLength / 1e6).toFixed(2) + 'MB', bones.length, 'bones', 'verts', sk.geometry.attributes.position.count, 'tris', sk.geometry.index.count/3);
}
// ---- clips: every bone's rotation, plus the hips' height; the hips' sideways travel is stored as root motion ----
for (const f of animFbx) {
  const name = path.basename(f).replace(/^veer_/, '').replace(/\d*\.fbx$/, '');
  const A = load(f); const clip = A.animations[0]; if (!clip) { console.log('no clip', f); continue; }
  const fps = 30, n = Math.max(2, Math.round(clip.duration * fps) + 1);
  const qt = clip.tracks.filter(t => t.name.endsWith('.quaternion'));
  const hp = clip.tracks.find(t => t.name === 'mixamorigHips.position');
  const bones = qt.map(t => t.name.replace('.quaternion', ''));
  const q = new Float32Array(n * bones.length * 4), pos = new Float32Array(n * 3);
  const qi = qt.map(t => t.createInterpolant()), pi = hp.createInterpolant();
  for (let i = 0; i < n; i++) { const tm = Math.min(clip.duration, i / fps);
    qi.forEach((ip, b) => { const v = ip.evaluate(tm); const o = (i * bones.length + b) * 4; let x = v[0], y = v[1], z = v[2], w = v[3]; const l = Math.hypot(x, y, z, w) || 1; q[o] = x / l; q[o + 1] = y / l; q[o + 2] = z / l; q[o + 3] = w / l; });
    const p = pi.evaluate(tm); pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2]; }
  const b64 = a => Buffer.from(a.buffer).toString('base64');
  const out = { v: 3, fps, n, dur: (n - 1) / fps, bones, q: b64(q), hp: b64(pos), units: 1 };
  fs.writeFileSync(path.join(outDir, 'anim/mx', name + '.json'), JSON.stringify(out));
  const dx = pos[(n - 1) * 3] - pos[0], dz = pos[(n - 1) * 3 + 2] - pos[2];
  console.log('clip', name.padEnd(12), out.dur.toFixed(2) + 's', bones.length, 'bones', 'travel', dx.toFixed(2), dz.toFixed(2), 'hipsY', pos[1].toFixed(2), (JSON.stringify(out).length / 1e3).toFixed(0) + 'KB');
}
