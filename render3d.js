// Kadra 3D figures: real lit, self-shadowing clay mannequins rendered with three.js.
// The figure is built straight from the same 2D joint layout the camera guide uses,
// so what you see in a pose card is exactly what you match in the camera.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as skClone } from "three/addons/utils/SkeletonUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { layout } from "./poses.js?v=14";

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
cam.position.set(0, 0, 2000);

const hemi = new THREE.HemisphereLight(0xfff1e0, 0x6a5444, 0.8);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffeed6, 2.3);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.bias = -0.0004;
key.shadow.radius = 4;
scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0xdfe7ff, 0.55);
scene.add(fill, fill.target);
const rim = new THREE.DirectionalLight(0xffffff, 1.1);
scene.add(rim, rim.target);

const CLAYS = [
  { body: 0xe0c6a6, hair: 0xa9805a },
  { body: 0xcfa983, hair: 0x5a3e2c },
  { body: 0xe9d3bf, hair: 0x8f6b4e },
];
const mats = CLAYS.map((c) => ({
  body: new THREE.MeshStandardMaterial({ color: c.body, roughness: 0.52, metalness: 0 }),
  hair: new THREE.MeshStandardMaterial({ color: c.hair, roughness: 0.72, metalness: 0 }),
}));

const SPHERE = new THREE.SphereGeometry(1, 32, 22);
const CAP = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
const cylCache = new Map();
function cyl(ra, rb) {
  const k = ra + ":" + rb;
  if (!cylCache.has(k)) cylCache.set(k, new THREE.CylinderGeometry(rb, ra, 1, 28, 1, true));
  return cylCache.get(k);
}
// Torso: a lathe profile from the crotch (y<0) up to the base of the neck (y≈1.07).
const TORSO = (() => {
  const prof = [[0, -0.2], [0.42, -0.175], [0.64, -0.11], [0.71, 0.0], [0.67, 0.14], [0.56, 0.33], [0.57, 0.46], [0.73, 0.64], [0.86, 0.8], [0.9, 0.9], [0.78, 0.98], [0.45, 1.04], [0.28, 1.075], [0, 1.085]];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 40);
  g.computeVertexNormals();
  return g;
})();

// pivot lets the viewer turn the whole scene around its vertical centre line
const pivot = new THREE.Group();
const group = new THREE.Group();
pivot.add(group);
scene.add(pivot);
const v3 = (p, z = 0) => new THREE.Vector3(p[0], -p[1], z);
const Y = new THREE.Vector3(0, 1, 0);

function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  group.add(m);
  return m;
}
function ball(c, rx, ry, rz, mat, quat) {
  const m = mesh(SPHERE, mat);
  m.position.copy(c); m.scale.set(rx, ry, rz);
  if (quat) m.quaternion.copy(quat);
  return m;
}
function limb(a, b, ra, rb, u, mat) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length() || 1;
  const m = mesh(cyl(ra, rb), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(u, L, u);
  m.quaternion.setFromUnitVectors(Y, d.normalize());
  ball(a, ra * u, ra * u, ra * u, mat);
  ball(b, rb * u, rb * u, rb * u, mat);
}

function figure(j, u, mat, f, yaw) {
  const sinY = Math.sin(yaw), cosY = Math.cos(yaw), sc = f.scale || 1;
  const fwd = new THREE.Vector3(sinY, 0, cosY);           // where the body faces
  const yawQ = new THREE.Quaternion().setFromAxisAngle(Y, yaw);
  const neck = v3(j.neck), root = v3(j.root);
  const spine = new THREE.Vector3().subVectors(neck, root);
  const spineLen = spine.length() || 1;
  const up = spine.clone().normalize();
  const sx = new THREE.Vector3().subVectors(v3(j.rightShoulder), v3(j.leftShoulder));
  const halfW = u * (0.105 * sc + 0.022);
  const X = sx.clone().addScaledVector(up, -sx.dot(up)).normalize();
  if (!isFinite(X.x) || X.lengthSq() < 0.5) X.set(1, 0, 0);
  const Z = new THREE.Vector3().crossVectors(X, up).normalize();
  const basis = new THREE.Matrix4().makeBasis(X, up, Z);
  const tq = new THREE.Quaternion().setFromRotationMatrix(basis);

  // where the torso is, to bring crossing arms in front of the body
  const inTorso = (p) => {
    const d = new THREE.Vector3().subVectors(v3(p), root);
    const lx = d.dot(X), ly = d.dot(up) / spineLen;
    return ly > -0.3 && ly < 1.05 && Math.abs(lx) < (halfW * cosY + u * 0.078 * Math.abs(sinY)) * 0.92;
  };
  const inHead = (p, hc) => Math.hypot(p[0] - hc[0], p[1] - hc[1]) < u * 0.085;

  // torso
  const t = mesh(TORSO, mat.body);
  t.position.copy(root);
  t.quaternion.copy(tq).multiply(yawQ);
  t.scale.set(halfW, spineLen, u * 0.078);

  // legs
  for (const s of ["left", "right"]) {
    const side = s === "left" ? -1 : 1;
    const zoff = side * u * 0.012 - side * u * 0.07 * sc * sinY;
    const hip = v3(j[s + "Hip"], zoff).addScaledVector(X, (s === "left" ? -1 : 1) * u * 0.008), knee = v3(j[s + "Knee"], zoff), ank = v3(j[s + "Ankle"], zoff);
    limb(hip, knee, 0.05, 0.033, u, mat.body);
    limb(knee, ank, 0.033, 0.021, u, mat.body);
    const foot = ank.clone().add(new THREE.Vector3(0, -u * 0.016, 0)).addScaledVector(fwd, u * 0.03);
    ball(foot, u * 0.026, u * 0.017, u * 0.05, mat.body, yawQ);
  }

  // neck + head
  const hd = [j.nose[0] - j.neck[0], j.nose[1] - j.neck[1]];
  const hl = Math.hypot(...hd) || 1;
  const hc2 = [j.nose[0] + hd[0] / hl * u * 0.028, j.nose[1] + hd[1] / hl * u * 0.028];
  const hc = v3(hc2);
  limb(neck.clone().addScaledVector(up, -u * 0.02), neck.clone().lerp(hc, 0.5), 0.03, 0.026, u, mat.body);
  const hq = new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3(hd[0], -hd[1], 0).normalize()).multiply(yawQ);
  ball(hc, u * 0.056, u * 0.07, u * 0.062, mat.body, hq);
  // sculpted hair: a cap tipped back, plus a low bun behind
  const cap = mesh(CAP, mat.hair);
  cap.position.copy(hc).addScaledVector(fwd, -u * 0.006);
  cap.scale.set(u * 0.063, u * 0.078, u * 0.07);
  cap.quaternion.copy(hq).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.12));
  // a small nose so you can always read which way the face points
  const nose = new THREE.Vector3(0, -u * 0.008, u * 0.058).applyQuaternion(hq).add(hc);
  ball(nose, u * 0.011, u * 0.018, u * 0.014, mat.body, hq);
  const bun = new THREE.Vector3(0, u * 0.05, -u * 0.055).applyQuaternion(hq).add(hc);
  ball(bun, u * 0.03, u * 0.03, u * 0.03, mat.hair);

  // arms
  for (const s of ["left", "right"]) {
    const zS = (s === "left" ? 1 : -1) * u * 0.105 * sc * sinY;
    const zE = inTorso(j[s + "Elbow"]) ? u * 0.095 : zS;
    const zW = inTorso(j[s + "Wrist"]) ? u * 0.11 : inHead(j[s + "Wrist"], hc2) ? u * 0.05 : zE * 0.6;
    const sh = v3(j[s + "Shoulder"], zS), el = v3(j[s + "Elbow"], zE), wr = v3(j[s + "Wrist"], zW);
    ball(sh.clone().addScaledVector(up, -u * 0.008), u * 0.034, u * 0.034, u * 0.034, mat.body);
    limb(sh, el, 0.031, 0.023, u, mat.body);
    limb(el, wr, 0.023, 0.017, u, mat.body);
    const fa = new THREE.Vector3().subVectors(wr, el).normalize();
    ball(wr.clone().addScaledVector(fa, u * 0.024), u * 0.019, u * 0.031, u * 0.013, mat.body, new THREE.Quaternion().setFromUnitVectors(Y, fa));
  }
}

// ---------- sculpted human models (Mixamo characters, converted to plain-geometry GLB) ----------
// Rendered in one stone-like colour so they read as statues. If they can't load, the simple
// mannequin above is used instead.
const MODEL_URL = (n) => new URL(`./models/${n}.glb`, import.meta.url).href;
const TPL = {};
const STONE = [0xe6d3ba, 0xd8bf9f, 0xeddcc8];
try {
  const loader = new GLTFLoader();
  const [w, m] = await Promise.all(["woman", "man"].map((n) => loader.loadAsync(MODEL_URL(n))));
  TPL.woman = w.scene; TPL.man = m.scene;
} catch (err) { console.warn("Kadra: 3D people unavailable, using simple figures", err); }

let MAN_YAW = 0; // set if the male model is built facing away from the camera
const pool = { woman: [], man: [] };
function instance(kind, slot) {
  if (!TPL[kind]) return null;
  if (!pool[kind][slot]) {
    const root = skClone(TPL[kind]);
    const bones = {};
    root.traverse((o) => {
      if (o.isBone) bones[o.name.replace("mixamorig", "")] = o;
      if (o.isMesh) {
        if (/visor/i.test(o.name)) { o.visible = false; return; }
        const src = o.material;
        o.material = new THREE.MeshStandardMaterial({
          color: STONE[slot % STONE.length], roughness: 0.62, metalness: 0,
          normalMap: src.normalMap || null, normalScale: new THREE.Vector2(0.9, 0.9),
        });
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      }
    });
    const rest = new Map();
    for (const b of Object.values(bones)) rest.set(b, b.quaternion.clone());
    root.updateMatrixWorld(true);
    // which way each palm faces in the rest (T) pose: palms down
    const palmSign = {};
    for (const M of ["Left", "Right"]) palmSign[M] = palmNormal(bones, M).y < 0 ? 1 : -1;
    pool[kind][slot] = { root, bones, rest, palmSign };
  }
  return pool[kind][slot];
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion();
/** Rotate `bone` so the direction from it to `child` points along `dir` (world space). */
function aim(root, bone, child, dir) {
  if (!bone || !child || dir.lengthSq() < 1e-9) return;
  root.updateMatrixWorld(true);
  bone.getWorldPosition(_a); child.getWorldPosition(_b);
  const cur = _b.sub(_a).normalize();
  _q.setFromUnitVectors(cur, dir.clone().normalize());
  const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(_q);
  bone.parent.getWorldQuaternion(_p);
  bone.quaternion.copy(_p.invert().multiply(world));
}

/** Two-bone IK: bend upper/lower so `end` lands on `target`, elbow/knee towards `hint`. */
function ik(root, upper, lower, end, target, hint) {
  if (!upper || !lower || !end) return;
  root.updateMatrixWorld(true);
  const S = upper.getWorldPosition(new THREE.Vector3()), E0 = lower.getWorldPosition(new THREE.Vector3()), H0 = end.getWorldPosition(new THREE.Vector3());
  const L1 = S.distanceTo(E0), L2 = E0.distanceTo(H0);
  const to = target.clone().sub(S); let d = to.length();
  if (d < 1e-6) return;
  const dir = to.clone().divideScalar(d);
  d = Math.min(d, (L1 + L2) * 0.999); d = Math.max(d, Math.abs(L1 - L2) * 1.01);
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const pole = hint.clone().sub(S); pole.sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (pole.lengthSq() < 1e-8) pole.set(0, 0, 1).sub(dir.clone().multiplyScalar(dir.z));
  pole.normalize();
  const E = S.clone().add(dir.clone().multiplyScalar(a)).add(pole.multiplyScalar(h));
  aim(root, upper, lower, E.clone().sub(S));
  root.updateMatrixWorld(true);
  const E1 = lower.getWorldPosition(new THREE.Vector3());
  aim(root, lower, end, S.clone().add(dir.multiplyScalar(d)).sub(E1));
}
/** Raw palm normal of a hand, from its finger roots (sign fixed per model at rest). */
function palmNormal(B, M) {
  const g = (n) => B[M + n] ? B[M + n].getWorldPosition(new THREE.Vector3()) : null;
  const h = g("Hand"), i = g("HandIndex1"), p = g("HandPinky1") || g("HandRing1"), m = g("HandMiddle1");
  if (!h || !i || !p || !m) return new THREE.Vector3(0, -1, 0);
  return new THREE.Vector3().crossVectors(i.sub(p), m.sub(h)).normalize();
}
/** Twist the forearm about its own axis so the palm faces `toward` (world point). */
function turnPalm(root, P, M, toward) {
  const B = P.bones, fore = B[M + "ForeArm"], hand = B[M + "Hand"];
  if (!fore || !hand) return;
  root.updateMatrixWorld(true);
  const e = fore.getWorldPosition(new THREE.Vector3()), h = hand.getWorldPosition(new THREE.Vector3());
  const axis = h.clone().sub(e).normalize();
  const flat = (v) => v.sub(axis.clone().multiplyScalar(v.dot(axis)));
  const cur = flat(palmNormal(B, M).multiplyScalar(P.palmSign[M]));
  const want = flat(toward.clone().sub(h));
  if (cur.lengthSq() < 1e-8 || want.lengthSq() < 1e-8) return;
  cur.normalize(); want.normalize();
  let ang = Math.acos(Math.max(-1, Math.min(1, cur.dot(want))));
  if (new THREE.Vector3().crossVectors(cur, want).dot(axis) < 0) ang = -ang;
  // split the twist between forearm and wrist so the skin does not wring
  for (const [bone, part] of [[fore, 0.65], [hand, 0.35]]) {
    root.updateMatrixWorld(true);
    const q = new THREE.Quaternion().setFromAxisAngle(axis, ang * part);
    const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
    bone.parent.getWorldQuaternion(_p);
    bone.quaternion.copy(_p.invert().multiply(world));
  }
}
const CURL = new THREE.Quaternion();
/** Relaxed, slightly closed fingers instead of a flat open hand. */
function relaxHands(B) {
  for (const M of ["Left", "Right"]) for (const fg of ["Index", "Middle", "Ring", "Pinky"]) for (let k = 1; k <= 3; k++) {
    const b = B[M + "Hand" + fg + k]; if (!b) continue;
    const a = (k === 1 ? 0.32 : 0.45) + (fg === "Pinky" ? 0.12 : fg === "Ring" ? 0.06 : 0);
    b.quaternion.multiply(CURL.setFromAxisAngle(FINGER_AXIS, a * FINGER_SIGN));
  }
}
const FINGER_AXIS = new THREE.Vector3(1, 0, 0);
let FINGER_SIGN = 1;
export function _fingerTest(axis, sign) { FINGER_AXIS.set(...axis); FINGER_SIGN = sign; }

const depth = (a, b, L) => Math.sqrt(Math.max(0, L * L - (b[0] - a[0]) ** 2 - (b[1] - a[1]) ** 2));
/** 3D target points for a figure: the 2D layout joints plus a depth estimate. */
function targets(j, u, f, yaw, others = []) {
  const sinY = Math.sin(yaw), sc = f.scale || 1;
  const T = {};
  const neck = v3(j.neck), root = v3(j.root);
  const up = new THREE.Vector3().subVectors(neck, root).normalize();
  const halfW = u * (0.105 * sc + 0.022) * Math.cos(yaw) + u * 0.078 * Math.abs(sinY);
  const inTorso = (p) => {
    const d = new THREE.Vector3().subVectors(v3(p), root);
    const ly = d.dot(up) / (neck.distanceTo(root) || 1);
    return ly > -0.3 && ly < 1.05 && Math.abs(d.x) < halfW * 0.92;
  };
  const hd = [j.nose[0] - j.neck[0], j.nose[1] - j.neck[1]], hl = Math.hypot(...hd) || 1;
  const hc2 = [j.nose[0] + hd[0] / hl * u * 0.028, j.nose[1] + hd[1] / hl * u * 0.028];
  T.root = root; T.neck = neck; T.head = v3(hc2);
  for (const s of ["left", "right"]) {
    const side = s === "left" ? -1 : 1;
    const zL = side * u * 0.012 - side * u * 0.07 * sc * sinY;
    // A limb drawn shorter than its real length points towards the camera: recover that depth.
    const thigh = depth(j[s + "Hip"], j[s + "Knee"], u * 0.235 * sc), shin = depth(j[s + "Knee"], j[s + "Ankle"], u * 0.235 * sc);
    const zK = zL + thigh;
    const zA = zK + (thigh > u * 0.07 ? -shin : shin); // seated / cross-legged: feet come back under the knees
    T[s + "Hip"] = v3(j[s + "Hip"], zL); T[s + "Knee"] = v3(j[s + "Knee"], zK); T[s + "Ankle"] = v3(j[s + "Ankle"], zA);
  }
  // seated: both thighs roughly level, so hands near the knees rest on the thighs
  const seated = ["left", "right"].every((s) => (T[s + "Hip"].y - T[s + "Knee"].y) < 0.5 * T[s + "Hip"].distanceTo(T[s + "Knee"]));
  for (const s of ["left", "right"]) {
    const side = s === "left" ? -1 : 1;
    const zS = -side * u * 0.105 * sc * sinY;
    const upper = depth(j[s + "Shoulder"], j[s + "Elbow"], u * 0.165 * sc), fore = depth(j[s + "Elbow"], j[s + "Wrist"], u * 0.15 * sc);
    const zE = Math.max(zS + upper, inTorso(j[s + "Elbow"]) ? u * 0.1 : -Infinity);
    const nearHead = Math.hypot(j[s + "Wrist"][0] - hc2[0], j[s + "Wrist"][1] - hc2[1]) < u * 0.085;
    let wr = j[s + "Wrist"].slice(), zW, zE2 = zE;
    const partner = overPartner(wr, others, u, j[s + "Shoulder"]), pe = overPartner(j[s + "Elbow"], others, u);
    if (partner) {
      if (partner.wrapX !== undefined) wr[0] = partner.wrapX;
      // arm around a partner: behind someone further back, in front of someone nearer the camera
      zW = partner.z < 0 ? partner.z - u * 0.085 : partner.z + u * 0.11;
      zE2 = pe ? zW : (zS + zW) / 2;
    } else if (Math.hypot(wr[0] - hc2[0], wr[1] - hc2[1]) < u * 0.11) {
      if (wr[1] < j.nose[1]) {
        // hand in the hair / on the head: beside and slightly behind the head, never over the face
        zW = -u * 0.015;
        const dx = wr[0] - hc2[0], side2 = dx === 0 ? side : Math.sign(dx);
        if (Math.abs(dx) < u * 0.07) wr[0] = hc2[0] + side2 * u * 0.07;
      } else zW = u * 0.075; // chin / mouth / cheek: in front of the face
    } else if (["leftKnee", "rightKnee"].some((k) => Math.hypot(wr[0] - j[k][0], wr[1] - j[k][1]) < u * (seated ? 0.26 : 0.1))) {
      // hand resting on the thigh, just behind the knee
      const k = ["leftKnee", "rightKnee"].sort((a, b) => Math.hypot(wr[0] - j[a][0], wr[1] - j[a][1]) - Math.hypot(wr[0] - j[b][0], wr[1] - j[b][1]))[0];
      const v = T[k.replace("Knee", "Hip")].clone().lerp(T[k], 0.72); v.y += u * 0.05;
      wr = [v.x, -v.y]; zW = v.z;
      zE2 = (zS + zW) / 2;
    } else if (inTorso(wr) && (j.root[1] - wr[1]) < 0.5 * (j.root[1] - j.neck[1]) && Math.abs(j[s + "Elbow"][0] - j.root[0]) > halfW) {
      // hand on the hip with the elbow out: the hand sits on the side of the waist, not on the belly
      const out = Math.sign(j[s + "Elbow"][0] - j.root[0]);
      wr = [j.root[0] + out * halfW * 0.95, wr[1]];
      zW = u * 0.02; zE2 = Math.min(zE, u * 0.02);
    } else if (Math.hypot(wr[0] - j[s + "Hip"][0], wr[1] - j[s + "Hip"][1]) < u * 0.1 && wr[1] > j.root[1] - u * 0.06) {
      zW = u * 0.02; // hand in pocket / on the hip: at the side, not in front of the body
    } else zW = nearHead ? u * 0.04 : Math.max(zE + fore, inTorso(wr) ? u * 0.12 : -Infinity);
    T[s + "Shoulder"] = v3(j[s + "Shoulder"], zS); T[s + "Elbow"] = v3(j[s + "Elbow"], zE2); T[s + "Wrist"] = v3(wr, zW);
  }
  return T;
}

/** The other figure whose torso a point lies over, with its depth relative to this figure. */
function overPartner(p, others, u, from = null) {
  for (const o of others) {
    const oj = o.j;
    const level = p[1] > oj.neck[1] - u * 0.05 && p[1] < oj.root[1] + u * 0.1;
    if (!level) continue;
    if (Math.abs(p[0] - oj.root[0]) < u * 0.14) return o;
    // reaching past the partner at body height: the arm goes around them
    if (from && (p[0] - oj.root[0]) * (oj.root[0] - from[0]) > 0 && Math.abs(p[0] - oj.root[0]) < u * 0.5)
      return { ...o, wrapX: oj.root[0] + Math.sign(p[0] - oj.root[0]) * u * 0.1 };
  }
  return null;
}
const SEAT = new THREE.MeshStandardMaterial({ color: 0x8f877c, roughness: 0.9, metalness: 0 });
const SEATS = [];
// ground that only shows shadows, plus a soft contact shadow under each figure
const GROUND = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.3 }));
GROUND.rotation.x = -Math.PI / 2; GROUND.receiveShadow = true;
const blobTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  r.addColorStop(0, "rgba(0,0,0,0.55)"); r.addColorStop(0.5, "rgba(0,0,0,0.22)"); r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const BLOB = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
const blobs = [];
const blob = (i) => {
  if (!blobs[i]) { blobs[i] = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), BLOB); blobs[i].rotation.x = -Math.PI / 2; blobs[i].renderOrder = 1; }
  return blobs[i];
};
let SEAT_MESH = null;
/** A plain stone block under a seated figure, so it does not sit on air. */
function seatFor(T, u) {
  const legs = ["left", "right"].map((s) => {
    const th = T[s + "Hip"].distanceTo(T[s + "Knee"]), sh = T[s + "Knee"].distanceTo(T[s + "Ankle"]);
    return { flat: (T[s + "Hip"].y - T[s + "Knee"].y) < 0.5 * th, down: (T[s + "Knee"].y - T[s + "Ankle"].y) > 0.55 * sh };
  });
  if (!legs.every((l) => l.flat) || !legs.some((l) => l.down)) return null;
  const top = (T.leftHip.y + T.rightHip.y) / 2 - u * 0.07, bottom = Math.min(T.leftAnkle.y, T.rightAnkle.y) - u * 0.01;
  if (top - bottom < u * 0.1) return null; // sitting on the ground
  const pts = [T.leftHip, T.rightHip, T.leftHip.clone().lerp(T.leftKnee, 0.55), T.rightHip.clone().lerp(T.rightKnee, 0.55)];
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  const x0 = Math.min(...xs) - u * 0.09, x1 = Math.max(...xs) + u * 0.09, z0 = Math.min(...zs) - u * 0.13, z1 = Math.max(...zs) + u * 0.03;
  return { x0, x1, z0, z1, top, bottom };
}
const dist = (a, b) => a.distanceTo(b);
/** Poses a sculpted person to match the figure. Returns false if no model is available. */
function person(kind, slot, j, u, f, yaw, others = [], seat = true) {
  const P = instance(kind, slot);
  if (!P) return false;
  const { root, bones: B, rest } = P;
  for (const [b, q] of rest) b.quaternion.copy(q);
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  const T = targets(j, u, f, yaw, others);
  const w = (n) => B[n].getWorldPosition(new THREE.Vector3());
  // scale: match spine + leg length of the guide
  const mSpine = dist(w("Hips"), w("Neck")), mLeg = dist(w("RightUpLeg"), w("RightLeg")) + dist(w("RightLeg"), w("RightFoot"));
  const tSpine = dist(T.root, T.neck), tLeg = (dist(T.leftHip, T.leftKnee) + dist(T.leftKnee, T.leftAnkle) + dist(T.rightHip, T.rightKnee) + dist(T.rightKnee, T.rightAnkle)) / 2;
  root.scale.setScalar((tSpine + tLeg) / (mSpine + mLeg));
  root.rotation.y = yaw + (kind === "man" ? MAN_YAW : 0);
  root.updateMatrixWorld(true);
  root.position.add(new THREE.Vector3().subVectors(T.root, w("Hips")));
  const d = (a, b) => new THREE.Vector3().subVectors(T[b], T[a]);
  aim(root, B.Spine, B.Neck, d("root", "neck"));
  aim(root, B.Neck, B.Head, d("neck", "head"));
  // the model faces the camera, so screen-left limbs are its anatomical right side
  for (const [s, M] of [["left", "Right"], ["right", "Left"]]) {
    aim(root, B[M + "UpLeg"], B[M + "Leg"], d(s + "Hip", s + "Knee"));
    aim(root, B[M + "Leg"], B[M + "Foot"], d(s + "Knee", s + "Ankle"));
    // arms: the hand goes exactly where the guide puts it, elbow bending the way the guide shows
    root.updateMatrixWorld(true);
    const sh = B[M + "Arm"].getWorldPosition(new THREE.Vector3());
    const wrist = sh.clone().add(d(s + "Shoulder", s + "Wrist"));
    const elbowHint = sh.clone().add(d(s + "Shoulder", s + "Elbow"));
    ik(root, B[M + "Arm"], B[M + "ForeArm"], B[M + "Hand"], wrist, elbowHint);
  }
  // palms face the body (or the head when the hand is up there), like a relaxed real hand
  for (const [s, M] of [["left", "Right"], ["right", "Left"]]) {
    const wr = T[s + "Wrist"];
    const toward = wr.distanceTo(T.head) < u * 0.13 ? T.head.clone()
      : T.root.clone().lerp(T.neck, 0.45).setZ(u * 0.0);
    turnPalm(root, P, M, toward);
  }
  relaxHands(B);
  group.add(root);
  if (seat) { const st = seatFor(T, u); if (st) SEATS.push({ ...st, slot }); }
  return true;
}
export const hasPeople = () => !!TPL.woman;

function clearGroup() {
  for (let i = group.children.length - 1; i >= 0; i--) group.remove(group.children[i]);
}

/** Renders the pose's figures into a transparent W×H canvas (returned; valid until the next call). */
/** opts.spin: extra rotation (radians) of the whole scene around its vertical axis, to see a pose from the side. */
export function renderFigures(pose, W, H, opts = {}) {
  const L = layout(pose, W, H);
  clearGroup();
  SEATS.length = 0;
  L.figures.forEach((j, i) => {
    const f = pose.figures[i];
    // turned figures face the middle of the frame (their partner); solo turns face right
    const dir = pose.figures.length > 1 ? (f.x < 0.5 ? 1 : -1) : 1;
    const yaw = Math.acos(Math.max(0.2, Math.min(1, 1 - 0.75 * (f.turn || 0)))) * dir;
    const start = group.children.length;
    const kind = pose.figures.length > 1 && i % 2 === 1 ? "man" : "woman";
    const others = L.figures.map((oj, k) => ({ j: oj, z: -(k - i) * L.unit * 0.16 })).filter((_, k) => k !== i);
    if (opts.simple || !person(kind, i, j, L.unit, f, yaw, others, !/squat|jump|piggy|floor|stairs/.test(pose.id))) figure(j, L.unit, mats[i % mats.length], f, yaw);
    for (let k = start; k < group.children.length; k++) group.children[k].position.z -= i * L.unit * 0.16;
  });
  const cx = L.figures.reduce((a, j) => a + j.root[0], 0) / L.figures.length || W / 2;
  const u = L.unit;
  const groundY = Math.max(...L.figures.flatMap((j) => [j.leftAnkle[1], j.rightAnkle[1]])) + u * 0.035;
  const stage = !opts.simple;
  if (stage) {
    // ground, contact shadows and (for seated poses) one long stone ledge that reads as part of the place
    GROUND.scale.set(W * 6, W * 6, 1); GROUND.position.set(cx, -groundY, 0); group.add(GROUND);
    L.figures.forEach((j, i) => {
      const b = blob(i), ax = (j.leftAnkle[0] + j.rightAnkle[0]) / 2;
      b.scale.set(u * 0.42, u * 0.2, 1); b.position.set(ax, -groundY + 0.5, -i * u * 0.16); group.add(b);
    });
    if (SEATS.length) {
      const top = Math.min(...SEATS.map((b) => b.top)) - u * 0.015, bottom = -groundY; // the lowest sitter decides, nobody sinks into the bench
      const z0 = Math.min(...SEATS.map((b) => b.z0 - b.slot * u * 0.16)) - u * 0.12, z1 = Math.max(...SEATS.map((b) => b.z1 - b.slot * u * 0.16));
      // a plain park bench: a thick slab on two stone supports, only as wide as the people need
      const x0 = Math.min(...SEATS.map((b) => b.x0)) - u * 0.12, x1 = Math.max(...SEATS.map((b) => b.x1)) + u * 0.12;
      if (SEAT_MESH) SEAT_MESH.traverse((o) => o.geometry && o.geometry.dispose());
      SEAT_MESH = new THREE.Group();
      const slabH = u * 0.06, depthZ = Math.max(z1 - z0, u * 0.3);
      const slab = new THREE.Mesh(new RoundedBoxGeometry(x1 - x0, slabH, depthZ, 3, u * 0.012), SEAT);
      slab.position.set((x0 + x1) / 2, top - slabH / 2, (z0 + z1) / 2);
      SEAT_MESH.add(slab);
      const legH = top - slabH - bottom;
      if (legH > u * 0.02) for (const lx of [x0 + u * 0.1, x1 - u * 0.1]) {
        const leg = new THREE.Mesh(new RoundedBoxGeometry(u * 0.09, legH, depthZ * 0.8, 2, u * 0.008), SEAT);
        leg.position.set(lx, bottom + legH / 2, (z0 + z1) / 2);
        SEAT_MESH.add(leg);
      }
      SEAT_MESH.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      group.add(SEAT_MESH);
    }
  }
  // place the people in the photo: a little smaller, feet on the ground near the bottom, seen slightly from above
  const full = pose.framing === "full";
  const sc = stage ? (full ? 0.74 : pose.framing === "knees" ? 0.86 : 0.92) : 1;
  const ay = stage && full ? groundY : H, ty = stage && full ? Math.min(H * 0.94, groundY + (H - groundY) * 0.3 + H * 0.06) : H;
  pivot.position.set(W / 2 + (cx - W / 2) * sc, -ty, 0); group.position.set(-cx, ay, 0);
  pivot.scale.setScalar(sc);
  pivot.rotation.set(stage ? 0.15 : 0, opts.spin || 0, 0);
  // light tinted like the photo
  if (opts.tint) {
    const t = new THREE.Color(opts.tint[0] / 255, opts.tint[1] / 255, opts.tint[2] / 255);
    hemi.color.setRGB(1, 0.96, 0.9).lerp(t.clone().multiplyScalar(1.6), 0.35);
    hemi.groundColor.copy(t).multiplyScalar(0.55);
    key.color.setRGB(1, 0.93, 0.84).lerp(t.clone().multiplyScalar(1.5), 0.2);
  } else { hemi.color.set(0xfff1e0); hemi.groundColor.set(0x6a5444); key.color.set(0xffeed6); }
  renderer.setSize(W, H, false);
  cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; cam.updateProjectionMatrix();
  const c = new THREE.Vector3(W / 2, -H / 2, 0), D = Math.max(W, H);
  key.target.position.copy(c); key.position.copy(c).add(new THREE.Vector3(-0.5, 0.75, 0.9).multiplyScalar(D));
  const shc = key.shadow.camera;
  shc.left = -D; shc.right = D; shc.top = D; shc.bottom = -D; shc.near = 1; shc.far = D * 4; shc.updateProjectionMatrix();
  key.shadow.normalBias = L.unit * 0.004;
  fill.target.position.copy(c); fill.position.copy(c).add(new THREE.Vector3(0.8, 0.1, 0.6).multiplyScalar(D));
  rim.target.position.copy(c); rim.position.copy(c).add(new THREE.Vector3(0.4, 0.6, -0.9).multiplyScalar(D));
  renderer.render(scene, cam);
  return renderer.domElement;
}
