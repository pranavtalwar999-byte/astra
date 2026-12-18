/* ThirdPersonCamera — over-the-shoulder follow camera for Astra.
   Every tunable value lives in CAMERA_CONFIG. The game supplies the world through callbacks:
     getPlayer()      -> THREE.Vector3 (feet position)
     getLockTarget()  -> {pos:Vector3, boss:bool} | null
     countEnemies(r)  -> number of live enemies within r metres
     sphereCast(from, dir, maxDist, radius) -> distance to first hit (or maxDist)
     groundAt(x,z)    -> terrain height
     getOccluders()   -> Object3D[] or {obj, center, radius} items that may fade when they block the view (never the boss)
     onLockBreak()    -> called when the lock target gets too far away */
import * as THREE from 'three';

export const CAMERA_CONFIG = {
  pivotHeight: 1.6,          // pivot = player + (0, 1.6, 0)
  damping: 10,               // exponential damping k for position and look-at
  pitchMin: -10, pitchMax: 50, // degrees
  pitchDefault: 12,
  armLength: 5,              // metres behind the pivot
  shoulderOffset: 0.6,       // metres to the right
  fov: 60,
  sensitivity: { yaw: 0.0032, pitch: 0.0025 },
  collision: { radius: 0.3, skin: 0.2, pullInDamp: 20, returnDamp: 4, minHeight: 0.5, minDist: 0.8 },
  occlusion: { opacity: 0.25, fadeTime: 0.15, chestHeight: 1.3 },
  lockOn: { lookBlend: 0.4, shoulderOffset: 1.15, closeRange: 2, closePushBack: 1.6, closeLift: 14, maxTurnDeg: 180, breakDist: 20, pitch: 16 },
  combat: { radius: 10, perEnemy: 0.5, maxDist: 8, fov: 68, ease: 0.5 },
  feel: { fovKick: 3, kickDecay: 7, cineBlend: 0.8, shakeFreq: 22 },
};

const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const ease = t => t * t * (3 - 2 * t);
/* smooth 1D value noise for shake */
function vnoise(x, seed) { const i = Math.floor(x), f = x - i; const h = n => { const s = Math.sin((n + seed * 57.3) * 127.1) * 43758.5453; return s - Math.floor(s); }; const u = f * f * (3 - 2 * f); return (h(i) * (1 - u) + h(i + 1) * u) * 2 - 1; }

export class ThirdPersonCamera {
  constructor(camera, hooks, config = CAMERA_CONFIG) {
    this.cam = camera; this.h = hooks; this.c = config;
    this.yaw = Math.PI; this.pitch = config.pitchDefault * D2R;
    this.armScale = 1;                 // mouse-wheel multiplier
    this.dist = config.armLength;      // current (collision-limited) arm
    this.wantDist = config.armLength;  // combat zoom target before collision
    this.fovNow = config.fov; this.kick = 0;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.ready = false;
    this.shakes = []; this.shakeT = 0;
    this.cine = null;                  // {pos, target, w, dir}
    this.faded = new Map();            // Object3D -> {o: current opacity, mats:[{m, op, tr, dw}]}
    this.ray = new THREE.Raycaster();
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
  }
  /* ---- input ---- */
  rotate(dx, dy, invertY = false) {
    const s = this.c.sensitivity; this.yaw -= dx * s.yaw;
    this.pitch = clamp(this.pitch + dy * s.pitch * (invertY ? -1 : 1), this.c.pitchMin * D2R, this.c.pitchMax * D2R);
    this.lastInput = performance.now();
  }
  turn(rad) { this.yaw += rad; }
  zoom(delta) { this.armScale = clamp(this.armScale + delta, 0.6, 1.6); }
  snapBehind(yaw) { this.yaw = yaw; this.ready = false; }
  /* ---- feel ---- */
  shake(strength, dur) { this.shakes.push({ s: strength, d: Math.max(0.01, dur), t: 0, seed: Math.random() * 100 }); }
  fovKick(amount = this.c.feel.fovKick) { this.kick = Math.max(this.kick, amount); }
  cinematic(pos, target) { this.cine = { pos: pos.clone(), target: target.clone(), w: this.cine ? this.cine.w : 0, dir: 1 }; }
  endCinematic() { if (this.cine) this.cine.dir = -1; }
  get inCinematic() { return !!this.cine; }

  /* ---- per-frame ---- */
  update(dt) {
    const c = this.c, h = this.h, cam = this.cam;
    const player = h.getPlayer();
    const pivot = this._v.set(player.x, player.y + c.pivotHeight, player.z).clone();
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));

    /* combat zoom: 5 + 0.5 per enemy within 10 m, max 8; fov 60 -> 68 */
    const n = h.countEnemies(c.combat.radius);
    const easeK = 1 / Math.max(0.05, c.combat.ease / 3); // ~95% settled after `ease` seconds
    const zoomDist = Math.min(c.combat.maxDist, c.armLength + c.combat.perEnemy * n);
    let shoulder = c.shoulderOffset, lookAt = null, extraDist = 0, extraPitch = 0;

    /* lock-on */
    const lock = h.getLockTarget();
    if (lock) {
      const L = c.lockOn, tp = lock.pos;
      const dx = tp.x - player.x, dz = tp.z - player.z, d = Math.hypot(dx, dz);
      if (d > L.breakDist) { h.onLockBreak && h.onLockBreak(); }
      else {
        if (d >= L.closeRange) {
          const want = Math.atan2(dx, dz), maxStep = L.maxTurnDeg * D2R * dt;
          this.yaw += clamp(angDiff(want, this.yaw), -maxStep, maxStep);
          this.pitch += (L.pitch * D2R - this.pitch) * damp(3, dt);
        } else { /* too close: back off and rise instead of whipping round */
          const k = 1 - d / L.closeRange; extraDist = L.closePushBack * k; extraPitch = L.closeLift * D2R * k;
        }
        shoulder = L.shoulderOffset; // Veer sits on the left third
        lookAt = new THREE.Vector3(player.x, player.y + c.pivotHeight, player.z).lerp(new THREE.Vector3(tp.x, tp.y + c.pivotHeight * (lock.boss ? 1.2 : 0.9), tp.z), L.lookBlend);
      }
    }
    this.wantDist += (zoomDist * this.armScale + extraDist - this.wantDist) * damp(easeK, dt);
    const fovT = (n > 0 ? c.combat.fov : c.fov);
    this.fovNow += (fovT - this.fovNow) * damp(easeK, dt);
    this.kick *= Math.exp(-dt * c.feel.kickDecay);

    /* orbit direction */
    const pitch = clamp(this.pitch + extraPitch, c.pitchMin * D2R, c.pitchMax * D2R);
    const back = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.yaw) * Math.cos(pitch));
    const origin = pivot.clone().addScaledVector(right, shoulder);

    /* collision: sphere-cast pivot -> camera, stop 0.2 m before the hit */
    const C = c.collision;
    const fromPivot = origin.clone().sub(pivot); const sideLen = fromPivot.length();
    let side = sideLen; if (sideLen > 1e-3) { const hs = h.sphereCast(pivot, fromPivot.clone().normalize(), sideLen, C.radius); side = Math.max(0, hs - C.skin); }
    const o2 = pivot.clone().addScaledVector(right, Math.min(shoulder, side));
    const hit = h.sphereCast(o2, back, this.wantDist, C.radius);
    const allowed = Math.max(C.minDist, Math.min(this.wantDist, hit - C.skin));
    this.dist += (allowed - this.dist) * damp(allowed < this.dist ? C.pullInDamp : C.returnDamp, dt);
    const want = o2.clone().addScaledVector(back, this.dist);
    const gy = h.groundAt(want.x, want.z) + C.minHeight; if (want.y < gy) want.y = gy;
    const lookWant = lookAt || o2.clone();

    if (!this.ready) { this.pos.copy(want); this.look.copy(lookWant); this.ready = true; }
    const k = damp(c.damping, dt);
    this.pos.lerp(want, k); this.look.lerp(lookWant, k);
    const gy2 = h.groundAt(this.pos.x, this.pos.z) + C.minHeight; if (this.pos.y < gy2) this.pos.y = gy2;

    let camPos = this.pos.clone(), camLook = this.look.clone();
    /* cinematic blend (0.8 s in / out) */
    if (this.cine) {
      const ci = this.cine; ci.w = clamp(ci.w + ci.dir * dt / c.feel.cineBlend, 0, 1);
      const w = ease(ci.w); camPos.lerp(ci.pos, w); camLook.lerp(ci.target, w);
      if (ci.dir < 0 && ci.w <= 0) this.cine = null;
    }
    /* noise shake */
    this.shakeT += dt; let sx = 0, sy = 0, sr = 0;
    for (let i = this.shakes.length - 1; i >= 0; i--) {
      const s = this.shakes[i]; s.t += dt; if (s.t >= s.d) { this.shakes.splice(i, 1); continue; }
      const a = s.s * (1 - s.t / s.d) ** 2, f = this.shakeT * c.feel.shakeFreq;
      sx += vnoise(f, s.seed) * a; sy += vnoise(f, s.seed + 11) * a; sr += vnoise(f * 0.7, s.seed + 23) * a * 0.04;
    }
    cam.position.copy(camPos); cam.lookAt(camLook);
    if (sx || sy) { cam.translateX(sx * 0.25); cam.translateY(sy * 0.25); cam.rotateZ(sr); }
    cam.fov = this.fovNow + this.kick; cam.updateProjectionMatrix();

    this.updateOcclusion(dt, player);
  }

  /* ---- occlusion: anything (not the boss) between camera and chest fades to 25% ---- */
  updateOcclusion(dt, player) {
    const c = this.c.occlusion, list = this.h.getOccluders ? this.h.getOccluders() : [];
    const chest = new THREE.Vector3(player.x, player.y + c.chestHeight, player.z);
    const dir = chest.clone().sub(this.cam.position); const len = dir.length(); dir.normalize();
    const blocking = new Set();
    if (list.length && len > 0.3) {
      this.ray.set(this.cam.position, dir); this.ray.far = len - 0.35;
      this.ray.camera = this.cam;
      for (const it of list) {
        /* items are either {obj, center, radius} (cheap sphere test, used for skinned enemies) or plain Object3D props */
        if (it.obj) { if (it.obj.visible && this.ray.ray.intersectsSphere(new THREE.Sphere(it.center, it.radius))) { const t = this.ray.ray.origin.distanceTo(it.center); if (t < len - 0.35) blocking.add(it.obj); } }
        else if (it.visible && this.ray.intersectObject(it, true).length) blocking.add(it);
      }
    }
    const step = dt * (1 - c.opacity) / c.fadeTime;
    for (const root of blocking) if (!this.faded.has(root)) {
      const mats = []; root.traverse(o => { if (!o.isMesh || !o.material) return; for (const m of [].concat(o.material)) if (!mats.find(x => x.m === m)) mats.push({ m, op: m.opacity, tr: m.transparent, dw: m.depthWrite }); });
      this.faded.set(root, { o: 1, mats });
    }
    for (const [root, f] of this.faded) {
      const tgt = blocking.has(root) ? c.opacity : 1; f.o = tgt < f.o ? Math.max(tgt, f.o - step) : Math.min(tgt, f.o + step);
      for (const r of f.mats) { r.m.transparent = f.o < 0.999 || r.tr; r.m.depthWrite = f.o < 0.999 ? false : r.dw; r.m.opacity = r.op * f.o; }
      if (f.o >= 1 && !blocking.has(root)) { for (const r of f.mats) { r.m.opacity = r.op; r.m.transparent = r.tr; r.m.depthWrite = r.dw; } this.faded.delete(root); }
    }
  }
}
