// Kadra 3D figures: real lit, self-shadowing clay mannequins rendered with three.js.
// The figure is built straight from the same 2D joint layout the camera guide uses,
// so what you see in a pose card is exactly what you match in the camera.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as skClone } from "three/addons/utils/SkeletonUtils.js";
import { layout } from "./poses.js?v=9";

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

scene.add(new THREE.HemisphereLight(0xfff1e0, 0x6a5444, 0.8));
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

// ---------- sculpted human models (Mixamo "Michelle" and "Xbot", via the three.js examples) ----------
// Rendered in one stone-like colour so they read as statues. If they can't load, the simple
// mannequin above is used instead.
const MODEL_URL = (n) => `https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/${n}.glb`;
const TPL = {};
const STONE = [0xe6d3ba, 0xd8bf9f, 0xeddcc8];
try {
  const loader = new GLTFLoader();
  const [w, m] = await Promise.all(["Michelle", "Xbot"].map((n) => loader.loadAsync(MODEL_URL(n))));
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
    // more natural head-to-body proportion for the stylised model
    if (kind === "woman" && bones.Head) bones.Head.scale.setScalar(0.8);
    pool[kind][slot] = { root, bones, rest };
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

const depth = (a, b, L) => Math.sqrt(Math.max(0, L * L - (b[0] - a[0]) ** 2 - (b[1] - a[1]) ** 2));
/** 3D target points for a figure: the 2D layout joints plus a depth estimate. */
function targets(j, u, f, yaw) {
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
    const zS = -side * u * 0.105 * sc * sinY;
    const upper = depth(j[s + "Shoulder"], j[s + "Elbow"], u * 0.165 * sc), fore = depth(j[s + "Elbow"], j[s + "Wrist"], u * 0.15 * sc);
    const zE = Math.max(zS + upper, inTorso(j[s + "Elbow"]) ? u * 0.1 : -Infinity);
    const nearHead = Math.hypot(j[s + "Wrist"][0] - hc2[0], j[s + "Wrist"][1] - hc2[1]) < u * 0.085;
    const zW = nearHead ? u * 0.04 : Math.max(zE + fore, inTorso(j[s + "Wrist"]) ? u * 0.12 : -Infinity);
    T[s + "Shoulder"] = v3(j[s + "Shoulder"], zS); T[s + "Elbow"] = v3(j[s + "Elbow"], zE); T[s + "Wrist"] = v3(j[s + "Wrist"], zW);
  }
  return T;
}

const dist = (a, b) => a.distanceTo(b);
/** Poses a sculpted person to match the figure. Returns false if no model is available. */
function person(kind, slot, j, u, f, yaw) {
  const P = instance(kind, slot);
  if (!P) return false;
  const { root, bones: B, rest } = P;
  for (const [b, q] of rest) b.quaternion.copy(q);
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  const T = targets(j, u, f, yaw);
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
    aim(root, B[M + "Arm"], B[M + "ForeArm"], d(s + "Shoulder", s + "Elbow"));
    aim(root, B[M + "ForeArm"], B[M + "Hand"], d(s + "Elbow", s + "Wrist"));
    aim(root, B[M + "UpLeg"], B[M + "Leg"], d(s + "Hip", s + "Knee"));
    aim(root, B[M + "Leg"], B[M + "Foot"], d(s + "Knee", s + "Ankle"));
  }
  group.add(root);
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
  L.figures.forEach((j, i) => {
    const f = pose.figures[i];
    // turned figures face the middle of the frame (their partner); solo turns face right
    const dir = pose.figures.length > 1 ? (f.x < 0.5 ? 1 : -1) : 1;
    const yaw = Math.acos(Math.max(0.2, Math.min(1, 1 - 0.75 * (f.turn || 0)))) * dir;
    const start = group.children.length;
    const kind = pose.figures.length > 1 && i % 2 === 1 ? "man" : "woman";
    if (opts.simple || !person(kind, i, j, L.unit, f, yaw)) figure(j, L.unit, mats[i % mats.length], f, yaw);
    for (let k = start; k < group.children.length; k++) group.children[k].position.z -= i * L.unit * 0.16;
  });
  const cx = L.figures.reduce((a, j) => a + j.root[0], 0) / L.figures.length || W / 2;
  pivot.position.set(cx, 0, 0); group.position.set(-cx, 0, 0);
  pivot.rotation.y = opts.spin || 0;
  renderer.setSize(W, H, false);
  cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; cam.updateProjectionMatrix();
  const c = new THREE.Vector3(W / 2, -H / 2, 0), D = Math.max(W, H);
  key.target.position.copy(c); key.position.copy(c).add(new THREE.Vector3(-0.5, 0.75, 0.9).multiplyScalar(D));
  const sc = key.shadow.camera;
  sc.left = -D; sc.right = D; sc.top = D; sc.bottom = -D; sc.near = 1; sc.far = D * 4; sc.updateProjectionMatrix();
  key.shadow.normalBias = L.unit * 0.004;
  fill.target.position.copy(c); fill.position.copy(c).add(new THREE.Vector3(0.8, 0.1, 0.6).multiplyScalar(D));
  rim.target.position.copy(c); rim.position.copy(c).add(new THREE.Vector3(0.4, 0.6, -0.9).multiplyScalar(D));
  renderer.render(scene, cam);
  return renderer.domElement;
}
