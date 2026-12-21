// Kadra pose library + kinematic model + layout + matcher (screen space: "left" = left side of the screen).
const RAD = Math.PI / 180;
const dirv = (d) => [Math.sin(d * RAD), Math.cos(d * RAD)];
const axisv = (d) => [Math.cos(d * RAD), Math.sin(d * RAD)];

export const SPOTS = {
  city: { title: "City", grad: ["#D9D4CE", "#A9A39C"] },
  cafe: { title: "Café", grad: ["#E8D3BE", "#B98E6A"] },
  beach: { title: "Beach", grad: ["#F5DFC2", "#8DB9C9"] },
  nature: { title: "Nature", grad: ["#D6E2C9", "#7F9C76"] },
  home: { title: "Home", grad: ["#EFE1D6", "#C9AE9C"] },
  mirror: { title: "Mirror", grad: ["#E3E6EC", "#A7AEBD"] },
  night: { title: "Night out", grad: ["#4A4366", "#1D1B2C"] },
  dinner: { title: "Dinner", grad: ["#E9C9BE", "#9C5C52"] },
  travel: { title: "Travel", grad: ["#F0E2C4", "#C2955A"] },
};
export const GROUPS = { solo: "Solo", couple: "Couples", friends: "Friends" };
export const FRAMING = {
  full: { title: "Full body", top: 0.08, anchor: 0.94 },
  knees: { title: "Knees up", top: 0.07, anchor: 1.0 },
  waist: { title: "Waist up", top: 0.09, anchor: 1.04 },
};

const DEF = {
  x: 0.5, y: 0, scale: 1, lean: 0, turn: 0, shoulderTilt: 0, hipTilt: 0, head: 0, chin: 0,
  leftArm: [-10, -5], rightArm: [10, 5], leftLeg: [-3, -1], rightLeg: [3, 1],
};
const fig = (x, o = {}) => ({ ...DEF, x, ...o });
const T = (height, tilt, lens, distance, note, format = "3:4 portrait") => ({ height, tilt, lens, distance, format, note });
const P = (id, name, group, spots, framing, difficulty, steps, tips, figures) =>
  ({ id, name, group, spots, framing, difficulty, steps, tips, figures });

export function modelJoints(f) {
  const s = f.scale;
  const mv = (p, v, len) => [p[0] + v[0] * len * s, p[1] + v[1] * len * s];
  const w = 1 - 0.75 * f.turn;
  const j = {};
  const root = [0, f.y];
  const neck = mv(root, dirv(180 - f.lean), 0.30);
  j.root = root; j.neck = neck;
  const sa = axisv(f.lean + f.shoulderTilt);
  j.leftShoulder = mv(neck, sa, -0.105 * w);
  j.rightShoulder = mv(neck, sa, 0.105 * w);
  const ha = axisv(f.hipTilt);
  j.leftHip = mv(root, ha, -0.07 * w);
  j.rightHip = mv(root, ha, 0.07 * w);
  const limb = (base, L, a, b, la, lb) => {
    const mid = mv(base, dirv(L[0]), la * (L[2] ?? 1));
    return [mid, mv(mid, dirv(L[1]), lb * (L[3] ?? 1))];
  };
  [j.leftElbow, j.leftWrist] = limb(j.leftShoulder, f.leftArm, 0, 0, 0.165, 0.15);
  [j.rightElbow, j.rightWrist] = limb(j.rightShoulder, f.rightArm, 0, 0, 0.165, 0.15);
  [j.leftKnee, j.leftAnkle] = limb(j.leftHip, f.leftLeg, 0, 0, 0.235, 0.235);
  [j.rightKnee, j.rightAnkle] = limb(j.rightHip, f.rightLeg, 0, 0, 0.235, 0.235);
  const headAngle = 180 - (f.lean + f.head);
  const nose = mv(neck, dirv(headAngle), 0.085 * (1 + f.chin * 0.3));
  const eyeC = mv(nose, dirv(headAngle), 0.018);
  const ea = axisv(f.lean + f.head);
  j.nose = nose;
  j.leftEye = mv(eyeC, ea, -0.022 * w);
  j.rightEye = mv(eyeC, ea, 0.022 * w);
  return j;
}

const SPREAD = 1.12; // multi-person poses: a little more room between people
const figX = (pose, f) => pose.figures.length > 1 ? 0.5 + (f.x - 0.5) * SPREAD : f.x;

export function layout(pose, W, H) {
  const models = pose.figures.map(modelJoints);
  let top = Infinity, anchor = -Infinity;
  for (const m of models) {
    const ys = Object.values(m).map((p) => p[1]);
    top = Math.min(top, m.nose[1] - 0.105, m.leftWrist[1] - 0.03, m.rightWrist[1] - 0.03);
    if (pose.framing === "full") anchor = Math.max(anchor, Math.max(...ys) + 0.03);
    else if (pose.framing === "knees") anchor = Math.max(anchor, m.leftKnee[1], m.rightKnee[1]);
    else anchor = Math.max(anchor, m.root[1] + 0.04);
  }
  const fr = FRAMING[pose.framing];
  let unit = (fr.anchor - fr.top) * H / Math.max(anchor - top, 0.1);
  pose.figures.forEach((f, i) => {
    const xs = Object.values(models[i]).map((p) => p[0]);
    const mn = Math.min(...xs), mx = Math.max(...xs);
    const fx = figX(pose, f);
    if (mn < 0) unit = Math.min(unit, (fx - 0.03) * W / -mn);
    if (mx > 0) unit = Math.min(unit, (0.97 - fx) * W / mx);
  });
  const ay = fr.anchor * H;
  const figures = models.map((m, i) => {
    const out = {};
    for (const k in m) out[k] = [figX(pose, pose.figures[i]) * W + m[k][0] * unit, ay - (anchor - m[k][1]) * unit];
    return out;
  });
  return { figures, unit };
}

// ---------- Drawing ----------
const BONES = [["leftShoulder", "leftElbow"], ["leftElbow", "leftWrist"], ["rightShoulder", "rightElbow"], ["rightElbow", "rightWrist"],
  ["leftHip", "leftKnee"], ["leftKnee", "leftAnkle"], ["rightHip", "rightKnee"], ["rightKnee", "rightAnkle"]];

function silhouette(ctx, j, unit, grow, color) {
  const lw = Math.max(unit * 0.058, 3) + grow * 2;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.lineWidth = lw;
  ctx.beginPath();
  for (const [a, b] of BONES) { ctx.moveTo(...j[a]); ctx.lineTo(...j[b]); }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(...j.leftShoulder); ctx.lineTo(...j.rightShoulder); ctx.lineTo(...j.rightHip); ctx.lineTo(...j.leftHip); ctx.closePath();
  ctx.fill(); ctx.lineWidth = lw * 0.9; ctx.stroke();
  const dx = j.nose[0] - j.neck[0], dy = j.nose[1] - j.neck[1], len = Math.hypot(dx, dy) || 1;
  const hc = [j.nose[0] + dx / len * unit * 0.03, j.nose[1] + dy / len * unit * 0.03];
  ctx.lineWidth = lw * 0.75;
  ctx.beginPath(); ctx.moveTo(...j.neck); ctx.lineTo(...hc); ctx.stroke();
  ctx.beginPath(); ctx.arc(hc[0], hc[1], unit * 0.062 + grow, 0, Math.PI * 2); ctx.fill();
  return hc;
}

const scratch = [document.createElement("canvas"), document.createElement("canvas")];

/** Draws the pose mannequin into ctx (canvas pixel space). */
export function drawPose(ctx, pose, W, H, opts = {}) {
  const { fill = "rgba(255,255,255,0.28)", fillAlpha = 0.28, outline = "#fff", outlineWidth = 2.5,
    highlight = null, highlightColor = "#FF8A5B" } = opts;
  const L = layout(pose, W, H);
  const [a, b] = scratch;
  for (const c of scratch) { if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } }
  const ca = a.getContext("2d"), cb = b.getContext("2d");
  L.figures.forEach((j, i) => {
    ca.clearRect(0, 0, W, H); cb.clearRect(0, 0, W, H);
    // outline ring
    silhouette(ca, j, L.unit, outlineWidth, outline);
    ca.globalCompositeOperation = "destination-out";
    silhouette(ca, j, L.unit, 0, "#000");
    ca.globalCompositeOperation = "source-over";
    // body fill
    silhouette(cb, j, L.unit, 0, fill.startsWith("rgba") ? "#fff" : fill);
    ctx.save();
    ctx.globalAlpha = fillAlpha; ctx.drawImage(b, 0, 0);
    ctx.globalAlpha = 1; ctx.drawImage(a, 0, 0);
    ctx.restore();
    if (highlight && highlight.figure === i) {
      const lw = Math.max(L.unit * 0.058, 3);
      ctx.save();
      ctx.strokeStyle = highlightColor; ctx.lineCap = "round"; ctx.lineWidth = lw * 0.55;
      ctx.beginPath();
      for (const [p, q] of BONES) if (highlight.joints.includes(p) && highlight.joints.includes(q)) { ctx.moveTo(...j[p]); ctx.lineTo(...j[q]); }
      if (highlight.joints.includes("root")) { ctx.moveTo(...j.neck); ctx.lineTo(...j.root); }
      if (highlight.part === "shoulders") { ctx.moveTo(...j.leftShoulder); ctx.lineTo(...j.rightShoulder); }
      ctx.stroke();
      if (highlight.joints.includes("nose")) {
        const dx = j.nose[0] - j.neck[0], dy = j.nose[1] - j.neck[1], len = Math.hypot(dx, dy) || 1;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(j.nose[0] + dx / len * L.unit * 0.03, j.nose[1] + dy / len * L.unit * 0.03, L.unit * 0.062, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  });
}

// ---------- Matching ----------
const PARTS = {
  torso: ["neck", "root", "leftHip", "rightHip", "leftShoulder", "rightShoulder"],
  head: ["nose", "leftEye", "rightEye", "neck"],
  shoulders: ["leftShoulder", "rightShoulder", "neck"],
  leftArm: ["leftShoulder", "leftElbow", "leftWrist"],
  rightArm: ["rightShoulder", "rightElbow", "rightWrist"],
  leftLeg: ["leftHip", "leftKnee", "leftAnkle"],
  rightLeg: ["rightHip", "rightKnee", "rightAnkle"],
};
const SEGS = [
  ["neck", "root", 1.2, "torso"], ["neck", "nose", 0.6, "head"], ["leftEye", "rightEye", 0.4, "head"],
  ["leftShoulder", "rightShoulder", 0.5, "shoulders"],
  ["leftShoulder", "leftElbow", 1.0, "leftArm"], ["leftElbow", "leftWrist", 0.8, "leftArm"],
  ["rightShoulder", "rightElbow", 1.0, "rightArm"], ["rightElbow", "rightWrist", 0.8, "rightArm"],
  ["leftHip", "leftKnee", 0.9, "leftLeg"], ["leftKnee", "leftAnkle", 0.6, "leftLeg", true],
  ["rightHip", "rightKnee", 0.9, "rightLeg"], ["rightKnee", "rightAnkle", 0.6, "rightLeg", true],
];
const segsFor = (fr) => fr === "full" ? SEGS : fr === "knees" ? SEGS.filter((s) => !s[4]) : SEGS.filter((s) => !s[3].endsWith("Leg"));
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const adiff = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; return d / RAD; };
const torso = (m) => (m.neck && m.root) ? Math.hypot(m.neck[0] - m.root[0], m.neck[1] - m.root[1]) : null;
const center = (m) => m.root || m.neck || m.nose;

/** bodies: arrays of joint maps in container pixels. */
export function match(pose, bodies, W, H, isFront, threshold) {
  const targets = layout(pose, W, H).figures;
  if (!bodies.length) return { score: 0, hint: isFront ? "Step into the frame" : "Point the camera at them", highlight: null, found: false };
  const picked = bodies.map((b) => [b, torso(b) || 0]).sort((a, b) => b[1] - a[1]).slice(0, targets.length).map((x) => x[0])
    .sort((a, b) => (center(a)?.[0] ?? W / 2) - (center(b)?.[0] ?? W / 2));
  const order = targets.map((t, i) => [t, i]).sort((a, b) => a[0].root[0] - b[0].root[0]);
  const evals = [];
  order.forEach(([t, idx], k) => { if (k < picked.length) evals.push(evaluate(t, picked[k], idx, pose.framing, W, isFront)); });
  const total = evals.reduce((s, e) => s + e.score, 0) / targets.length;
  if (picked.length < targets.length) {
    return { score: total, hint: targets.length === 2 ? "Waiting for your partner to step in" : "Waiting for everyone to be in frame", highlight: null, found: true };
  }
  if (total >= threshold) return { score: total, hint: "Perfect — hold it", highlight: null, found: true };
  const worst = evals.reduce((a, b) => (b.score < a.score ? b : a));
  return { score: total, hint: worst.hint, highlight: worst.highlight, found: true };
}

function evaluate(t, d, idx, framing, W, isFront) {
  let wsum = 0, total = 0, missing = 0;
  const parts = {};
  for (const [a, b, w, part] of segsFor(framing)) {
    total += w;
    let s = 0;
    if (d[a] && d[b]) s = Math.max(0, Math.min(1, 1 - (adiff(ang(t[a], t[b]), ang(d[a], d[b])) - 8) / 52));
    else missing += w;
    wsum += s * w;
    parts[part] = parts[part] || [0, 0];
    parts[part][0] += s * w; parts[part][1] += w;
  }
  let score = wsum / total;
  // One clearly wrong limb must block the shot: weight the score by the worst body part.
  const worstPart = Math.min(...Object.values(parts).map(([s, w]) => (w ? s / w : 1)));
  score *= 0.5 + 0.5 * Math.sqrt(Math.max(0, worstPart));
  const tT = torso(t) || 1, dT = torso(d);
  const ratio = dT ? dT / tT : 1;
  const tc = center(t), dc = center(d);
  const dx = tc && dc ? (dc[0] - tc[0]) / W : 0;
  const placement = 1 - Math.min(1, Math.abs(dx) / 0.25) * 0.5 - Math.min(1, Math.abs(Math.log(Math.max(ratio, 0.01))) / 0.5) * 0.5;
  score *= 0.85 + 0.15 * placement;
  const pct = score * 100;
  const R = (hint, hl = null) => ({ score: pct, hint, highlight: hl });
  if (missing / total > 0.35) {
    return R(framing === "full" ? (isFront ? "Step back so your whole body fits" : "Step back to fit the whole body")
      : framing === "knees" ? "Step back a little — knees in frame" : "Move so the upper body is in frame");
  }
  if (ratio < 0.78) return R(isFront ? "Come a little closer" : "Move a little closer");
  if (ratio > 1.28) return R(isFront ? "Step back a little" : "Take a step back");
  if (Math.abs(dx) > 0.12) {
    const toLeft = dx > 0;
    return R(isFront ? (toLeft ? "Step a little to your left" : "Step a little to your right")
      : (toLeft ? "Ask them to step to their right" : "Ask them to step to their left"));
  }
  const ranked = Object.entries(parts).map(([p, [s, w]]) => [p, w ? s / w : 1]).sort((a, b) => a[1] - b[1]);
  if (!ranked.length || ranked[0][1] >= 0.8) return R("Almost there — relax and hold");
  const part = ranked[0][0];
  return R(partHint(part, t, d, tT, dT || 1), { figure: idx, part, joints: PARTS[part] });
}

function partHint(part, t, d, tT, dT) {
  const rel = (m, j, base, T) => (m[j] && m[base]) ? [(m[j][0] - m[base][0]) / T, (m[j][1] - m[base][1]) / T] : null;
  if (part.endsWith("Arm") || part.endsWith("Leg")) {
    const L = part.startsWith("left"), arm = part.endsWith("Arm");
    const side = L ? "left" : "right";
    const base = arm ? side + "Shoulder" : side + "Hip";
    const mid = arm ? side + "Elbow" : side + "Knee";
    const end = arm ? side + "Wrist" : side + "Ankle";
    const te = rel(t, end, base, tT) || rel(t, mid, base, tT), de = rel(d, end, base, dT) || rel(d, mid, base, dT);
    if (!te || !de) return arm ? "Adjust the highlighted arm" : "Adjust the highlighted leg";
    const out = L ? -1 : 1, dh = (de[0] - te[0]) * out, dv = de[1] - te[1];
    if (arm) {
      if (Math.abs(dv) >= Math.abs(dh)) return dv > 0 ? "Raise the highlighted arm a little" : "Lower the highlighted arm a little";
      return dh < 0 ? "Move the highlighted arm away from the body" : "Bring the highlighted arm closer to the body";
    }
    if (Math.abs(dh) >= Math.abs(dv)) return dh < 0 ? "Move the highlighted foot out a little" : "Bring the highlighted foot in a little";
    return dv > 0 ? "Bend the highlighted knee a little" : "Straighten the highlighted leg";
  }
  if (part === "torso") {
    const lean = (m) => (m.neck && m.root) ? Math.atan2(m.neck[0] - m.root[0], m.root[1] - m.neck[1]) / RAD : 0;
    const a = Math.abs(lean(t)), b = Math.abs(lean(d));
    return a > b + 4 ? "Lean a little more" : b > a + 4 ? "Stand a little straighter" : "Shift your weight onto one hip";
  }
  if (part === "head") {
    const tn = rel(t, "nose", "neck", tT), dn = rel(d, "nose", "neck", dT);
    if (tn && dn) { if (dn[1] - tn[1] > 0.05) return "Lift your chin slightly"; if (tn[1] - dn[1] > 0.05) return "Lower your chin slightly"; }
    return "Tilt your head a little";
  }
  const tilt = (m) => (m.leftShoulder && m.rightShoulder) ? Math.abs(ang(m.leftShoulder, m.rightShoulder) / RAD) : 0;
  return tilt(t) > tilt(d) ? "Drop one shoulder slightly" : "Level your shoulders";
}

// ---------- Library ----------
export const POSES = [
  P("hand-on-hip", "Hand on Hip", "solo", ["city", "travel", "night"], "full", 1,
    ["Put one hand on your waist, elbow pointing out", "Shift your weight onto the back leg", "Let the other arm hang soft, fingers relaxed", "Tilt your head slightly toward the raised hip"],
    T("Waist height", "Straight, no tilt", "1x", "3 m", "Shoot from waist height to make legs look longer."),
    [fig(0.5, { rightArm: [40, -70], leftArm: [-8, -4], hipTilt: -6, shoulderTilt: 3, head: -5, leftLeg: [-6, -2], rightLeg: [4, 2] })]),
  P("easy-lean", "Easy Lean", "solo", ["city", "cafe"], "full", 1,
    ["Rest one shoulder against a wall", "Cross the outer foot in front, toes down", "One hand in your pocket, the other hanging loose", "Chin slightly down, eyes to the lens"],
    T("Waist height", "Tilt up a little", "1x", "3–4 m", "Leave some wall visible next to them for context."),
    [fig(0.5, { lean: -4, hipTilt: 6, shoulderTilt: -4, head: 6, chin: -0.2, leftArm: [-15, -8], rightArm: [20, -25], leftLeg: [-2, 0], rightLeg: [-6, -10] })]),
  P("hair-touch", "Hair Touch", "solo", ["home", "mirror", "beach"], "knees", 1,
    ["Raise one hand and rest it on top of your head", "Tilt your head toward that arm", "Lift your chin a touch", "Soft smile, or close your eyes"],
    T("Chest height", "Straight", "1x or 2x", "2 m", "2x zoom gives a flattering, soft background."),
    [fig(0.5, { rightArm: [150, -95], leftArm: [-10, -6], head: 8, chin: 0.2, hipTilt: 4 })]),
  P("over-shoulder", "Over the Shoulder", "solo", ["city", "travel", "night"], "full", 2,
    ["Turn your body away from the camera", "Look back over your shoulder", "Drop the shoulder closest to the camera", "Take a small step as if walking away"],
    T("Chest height", "Straight", "1x", "3 m", "Shoot a burst while they turn — the second glance is usually best."),
    [fig(0.5, { turn: 0.7, head: -12, chin: -0.2, leftArm: [-5, 0], rightArm: [5, 10], leftLeg: [-8, -4], rightLeg: [10, 6] })]),
  P("mid-stride", "Mid-Stride", "solo", ["city", "travel"], "full", 1,
    ["Walk slowly toward the camera", "Swing your arms naturally", "Look slightly past the lens", "Repeat the walk a few times"],
    T("Knee height", "Tilt up slightly", "1x", "4–5 m", "Use burst mode and pick the frame where the front heel touches the ground."),
    [fig(0.5, { leftLeg: [-16, -4], rightLeg: [14, 22], leftArm: [12, 20], rightArm: [-12, -5] })]),
  P("coffee-moment", "Coffee Moment", "solo", ["cafe", "home"], "waist", 1,
    ["Hold the cup close to your chin", "Rest the other forearm on the table", "Look out of the window, not at the lens", "Let your shoulders drop"],
    T("Chest height", "Straight", "2x", "1.5 m", "Window light from the side gives the nicest skin tones."),
    [fig(0.5, { rightArm: [15, 175, 0.75, 0.9], leftArm: [-15, 40, 0.8, 0.8], head: 6, chin: -0.1 })]),
  P("window-seat", "Window Seat", "solo", ["cafe", "travel"], "full", 2,
    ["Sit sideways to the camera", "Knees together, feet on the floor", "Rest your hands on your knees", "Lean back slightly and look out of the window"],
    T("Waist height", "Straight", "1x", "2.5 m", "Keep the window in the frame — it tells the story."),
    [fig(0.5, { turn: 0.85, lean: -8, head: -10, leftLeg: [85, 5], rightLeg: [85, 5], rightArm: [30, 80, 0.9, 0.9], leftArm: [10, 60] })]),
  P("chin-rest", "Chin Rest", "solo", ["cafe", "dinner"], "waist", 1,
    ["Put your elbow on the table", "Rest your chin lightly on your hand", "Other arm relaxed on the table", "Tilt your head a little and smile with your eyes"],
    T("Chest height", "Straight", "2x", "1.5 m", "Focus on the eyes; a blurred table edge in front looks great."),
    [fig(0.5, { leftArm: [5, 170, 0.6, 0.9], rightArm: [20, 70, 0.8, 0.9], head: -8 })]),
  P("sunset-reach", "Sunset Reach", "solo", ["beach", "nature"], "full", 1,
    ["Face the light", "Stretch both arms up, fingers soft", "Lift your chin and close your eyes", "Stand on your toes if you like"],
    T("Knee height", "Tilt up", "0.5x or 1x", "4 m", "Expose for the sky; a silhouette works beautifully."),
    [fig(0.5, { leftArm: [-160, -175], rightArm: [160, 175], chin: 0.3, leftLeg: [-4, -2], rightLeg: [4, 2] })]),
  P("wind-in-hair", "Wind in Hair", "solo", ["beach", "nature"], "full", 1,
    ["Turn so the wind blows your hair back", "One hand gently in your hair", "Cross one leg over the other", "Tilt your head toward the raised hand"],
    T("Waist height", "Straight", "1x", "3 m", "Wait for a gust and shoot a burst."),
    [fig(0.5, { rightArm: [140, -100], leftArm: [-12, -6], head: 10, lean: 3, leftLeg: [6, 8], rightLeg: [2, 1] })]),
  P("shoreline-walk", "Shoreline Walk", "solo", ["beach"], "full", 1,
    ["Walk along the water line", "Look down toward your feet", "Let your arms swing loosely", "Keep walking — don't stop for the photo"],
    T("Knee height", "Straight", "1x", "5 m", "Shoot from the side so the horizon stays straight."),
    [fig(0.5, { turn: 0.3, head: -8, chin: -0.3, leftLeg: [-14, -4], rightLeg: [12, 18], leftArm: [10, 16], rightArm: [-10, -4] })]),
  P("sand-sit", "Sand Sit", "solo", ["beach", "nature"], "full", 1,
    ["Sit down and pull your knees up", "Wrap your arms loosely around your knees", "Lean slightly forward", "Rest your head sideways or look at the lens"],
    T("Close to the ground", "Straight", "1x", "2.5 m", "Go low — at their eye level the photo feels intimate."),
    [fig(0.5, { leftLeg: [-160, 0, 0.5, 0.8], rightLeg: [160, 0, 0.5, 0.8], leftArm: [-10, 20], rightArm: [10, -20], head: 6 })]),
  P("summit", "Summit", "solo", ["nature", "travel"], "full", 1,
    ["Stand with your feet wide", "Raise one arm high", "Other hand on your hip", "Look up toward your hand"],
    T("Knee height", "Tilt up", "0.5x", "5 m", "Ultra wide makes the landscape feel huge."),
    [fig(0.5, { rightArm: [165, 175], leftArm: [-40, 70], leftLeg: [-12, -6], rightLeg: [12, 6], chin: 0.3, head: 5 })]),
  P("forest-glance", "Forest Glance", "solo", ["nature"], "knees", 1,
    ["Hands in your pockets", "Turn your body slightly", "Look off to the side", "Lift your chin a little"],
    T("Chest height", "Straight", "2x", "3 m", "Shoot through leaves in the foreground for depth."),
    [fig(0.5, { turn: 0.4, head: 12, chin: 0.2, leftArm: [-18, 25], rightArm: [18, -25] })]),
  P("trail-sit", "Trail Sit", "solo", ["nature", "travel"], "full", 2,
    ["Sit sideways on a rock or bench", "Rest your forearms on your knees", "Lean forward slightly", "Look toward the view"],
    T("Waist height", "Straight", "0.5x", "3 m", "Leave space in the direction they look."),
    [fig(0.5, { turn: 0.9, lean: 10, head: 15, leftLeg: [80, 10], rightLeg: [80, 10], rightArm: [40, 85], leftArm: [30, 80] })]),
  P("mirror-classic", "Mirror Classic", "solo", ["mirror", "home"], "full", 1,
    ["Hold the phone at chest height in front of the mirror", "Free hand on your hip", "Pop one knee inward", "Look at the phone screen, not the mirror"],
    T("Chest height", "Straight", "1x", "1.5 m from mirror", "Wipe the mirror and turn on all the lights."),
    [fig(0.5, { rightArm: [25, 165, 0.7, 0.9], leftArm: [-35, 65], hipTilt: 6, shoulderTilt: -3, leftLeg: [-2, 0], rightLeg: [8, 10] })]),
  P("mirror-lean", "Mirror Lean", "solo", ["mirror"], "knees", 1,
    ["Lean your body slightly to one side", "Phone at chest height", "Other arm relaxed", "Cross your legs"],
    T("Chest height", "Straight", "1x", "1 m from mirror", "Angle the mirror a little to avoid your reflection behind."),
    [fig(0.5, { lean: 6, rightArm: [10, 150, 0.7, 0.8], leftArm: [-10, -4], leftLeg: [6, 8] })]),
  P("sofa-curl", "Sofa Curl", "solo", ["home"], "full", 2,
    ["Sit sideways on the sofa", "Pull your knees toward your chest", "Hug your legs loosely", "Rest your cheek on your knees"],
    T("Waist height", "Straight", "1x", "2 m", "A blanket or warm lamp makes it cozy."),
    [fig(0.5, { turn: 0.8, head: -10, chin: 0.1, leftLeg: [130, 10, 0.8, 1], rightLeg: [130, 10, 0.8, 1], leftArm: [40, 100], rightArm: [45, 100] })]),
  P("morning-stretch", "Morning Stretch", "solo", ["home", "travel"], "knees", 1,
    ["Raise both arms above your head", "Let your hands touch", "Tilt your head to one side", "Yawn, laugh, stay loose"],
    T("Chest height", "Straight", "1x", "2.5 m", "Backlight from a window gives a soft glow."),
    [fig(0.5, { leftArm: [-150, 160], rightArm: [150, -160], head: 6, chin: 0.2 })]),
  P("neon-glow", "Neon Glow", "solo", ["night", "city"], "knees", 1,
    ["Hands in your jacket pockets", "Turn slightly away from the light", "Chin down, eyes up", "Keep a serious face"],
    T("Chest height", "Straight", "1x", "2 m", "Let the neon light hit one side of the face."),
    [fig(0.5, { turn: 0.2, head: -6, chin: -0.25, leftArm: [-15, 20], rightArm: [15, -20], leftLeg: [-5, -2], rightLeg: [3, 6] })]),
  P("look-up", "City Lights Look-Up", "solo", ["night", "city", "travel"], "waist", 1,
    ["Stand under the lights", "Look up to the sky", "Let your arms fall slightly back", "Small, natural smile"],
    T("Chest height", "Tilt up a little", "1x", "1.5 m", "Bokeh lights behind look best with 2x."),
    [fig(0.5, { chin: 0.5, head: 6, leftArm: [-14, -12], rightArm: [14, 12] })]),
  P("dinner-toast", "Dinner Toast", "solo", ["dinner", "night"], "waist", 1,
    ["Lift your glass to shoulder height", "Other hand resting on the table", "Lean in slightly", "Laugh — a real one"],
    T("Chest height", "Straight", "1x", "1.5 m", "Candles in the foreground add warmth."),
    [fig(0.5, { rightArm: [30, 165, 0.7, 0.9], leftArm: [-10, 60, 0.8, 0.8], head: 5, chin: 0.15 })]),
  P("table-lean", "Table Lean", "solo", ["dinner", "cafe"], "waist", 1,
    ["Rest both forearms on the table", "Lean toward the camera", "Tilt your head slightly", "Look right into the lens"],
    T("Chest height", "Straight", "2x", "1.5 m", "Clear the table in front of them."),
    [fig(0.5, { leftArm: [-5, 60, 0.7, 0.9], rightArm: [5, -60, 0.7, 0.9], head: -6 })]),
  P("suitcase-stroll", "Suitcase Stroll", "solo", ["travel"], "full", 1,
    ["Pull your suitcase behind you", "Walk past the camera", "Free arm swinging naturally", "Glance at the camera once"],
    T("Waist height", "Straight", "0.5x or 1x", "4 m", "Train stations and airports love this one."),
    [fig(0.5, { turn: 0.3, rightArm: [25, 30], leftArm: [-15, -25], leftLeg: [-15, -4], rightLeg: [13, 20] })]),
  P("landmark-point", "Landmark Point", "solo", ["travel", "city"], "full", 1,
    ["Point at the landmark behind you", "Turn your head toward it", "Other hand relaxed", "Big smile"],
    T("Waist height", "Tilt up", "0.5x", "4 m", "Fit the whole landmark in — ultra wide helps."),
    [fig(0.5, { leftArm: [-120, -115], rightArm: [15, 8], head: -15, chin: 0.2, leftLeg: [-6, -3], rightLeg: [5, 2] })]),
  P("hat-hold", "Hat Hold", "solo", ["travel", "beach"], "full", 1,
    ["One hand holding the top of your hat", "Other hand on your hip", "Look down and to the side", "Shift your weight onto one leg"],
    T("Waist height", "Straight", "1x", "3 m", "Works with sunglasses, too."),
    [fig(0.5, { rightArm: [150, -110], leftArm: [-40, 70], head: -6, chin: -0.2, hipTilt: 5 })]),
  P("crossed-arms", "Confident Cross", "solo", ["city", "travel"], "knees", 1,
    ["Cross your arms loosely", "Feet hip-width apart", "Shoulders back", "Chin slightly up, small smile"],
    T("Waist height", "Tilt up a little", "1x", "2.5 m", "A strong backdrop like brick or glass fits well."),
    [fig(0.5, { leftArm: [-10, 80, 0.9, 1], rightArm: [10, -80, 0.9, 1], leftLeg: [-6, -2], rightLeg: [6, 2], chin: 0.15 })]),
  P("step-sit", "Step Sit", "solo", ["city", "travel"], "full", 1,
    ["Sit on a step with knees apart", "Rest your forearms on your knees", "Lean forward a little", "Look up into the lens"],
    T("Waist height", "Tilt down slightly", "1x", "2.5 m", "Stairs create nice leading lines."),
    [fig(0.5, { leftLeg: [-25, -5, 0.45, 1], rightLeg: [25, 5, 0.45, 1], leftArm: [-15, 40, 0.9, 0.8], rightArm: [15, -40, 0.9, 0.8], chin: -0.1 })]),

  P("side-by-side", "Side by Side", "couple", ["city", "travel", "dinner"], "full", 1,
    ["Stand close, hips touching", "Arms around each other's waist", "Lean your heads toward each other", "Look at the lens, then at each other"],
    T("Waist height", "Straight", "1x", "3 m", "Shoot both looks — at the lens and at each other."),
    [fig(0.38, { lean: 4, head: 8, rightArm: [30, 60] }), fig(0.62, { lean: -4, head: -8, leftArm: [-30, -60] })]),
  P("forehead-touch", "Forehead Touch", "couple", ["home", "nature", "night"], "knees", 1,
    ["Face each other", "Lean in until your foreheads touch", "Hold each other's arms", "Close your eyes"],
    T("Chest height", "Straight", "2x", "2.5 m", "Backlight makes the outline glow."),
    [fig(0.40, { lean: 10, head: 12, turn: 0.4, rightArm: [35, 72, 0.7, 0.5] }), fig(0.60, { lean: -10, head: -12, turn: 0.4, leftArm: [-35, -72, 0.7, 0.5] })]),
  P("back-hug", "Back Hug", "couple", ["home", "travel", "nature"], "knees", 2,
    ["One stands behind the other", "Wrap your arms around their waist", "Rest your chin on their shoulder", "Front partner holds the arms"],
    T("Chest height", "Straight", "1x", "2.5 m", "Taller partner behind works best."),
    [fig(0.44, { scale: 1.05, head: 15, rightArm: [15, -60] }), fig(0.56, { head: -8, leftArm: [-30, -75, 0.8, 0.6], rightArm: [-20, -80, 0.8, 0.75] })]),
  P("walk-together", "Walk Together", "couple", ["city", "beach", "travel"], "full", 1,
    ["Hold hands", "Walk slowly away from or toward the camera", "Talk to each other while walking", "Ignore the camera"],
    T("Knee height", "Straight", "1x", "5 m", "Shoot a burst and pick a natural step."),
    [fig(0.38, { turn: 0.4, rightArm: [20, 15], leftLeg: [-14, -4], rightLeg: [12, 18] }), fig(0.62, { turn: 0.4, leftArm: [-20, -15], leftLeg: [-12, -18], rightLeg: [14, 4] })]),
  P("dance-twirl", "Dance Twirl", "couple", ["night", "dinner", "beach"], "full", 3,
    ["Hold hands above one partner's head", "That partner spins slowly", "Free hand out to the side", "Laugh — it never looks bad"],
    T("Waist height", "Straight", "1x", "4 m", "Fast shutter: use good light or the back camera."),
    [fig(0.36, { rightArm: [140, 170], head: 6 }), fig(0.62, { leftArm: [-150, -175], lean: -6, rightArm: [40, 70], head: -10, rightLeg: [20, 40] })]),
  P("cafe-across", "Across the Table", "couple", ["cafe", "dinner"], "waist", 1,
    ["Sit opposite each other", "Lean in over the table", "One of you rests the chin on a hand", "Look at each other"],
    T("Chest height", "Straight", "1x", "2 m", "Shoot from the side of the table.", "4:5 or 3:4"),
    [fig(0.28, { turn: 0.6, lean: 8, rightArm: [30, 80] }), fig(0.72, { turn: 0.6, lean: -8, head: -10, leftArm: [-5, -170, 0.6, 0.9] })]),
  P("shoulder-lean", "Shoulder Lean", "couple", ["beach", "nature", "city"], "knees", 1,
    ["Stand side by side", "One rests their head on the other's shoulder", "Arms around each other", "Soft smiles"],
    T("Chest height", "Straight", "1x", "2.5 m", "Golden hour makes this one."),
    [fig(0.40, { head: 4, rightArm: [35, 70] }), fig(0.60, { head: -18, lean: -6, leftArm: [-35, -70] })]),
  P("eye-to-eye", "Eye to Eye", "couple", ["nature", "city", "home"], "full", 1,
    ["Face each other, a step apart", "Hold hands low between you", "Look into each other's eyes", "Try not to laugh"],
    T("Waist height", "Straight", "0.5x or 1x", "4 m", "Center the gap between them."),
    [fig(0.36, { turn: 0.6, head: 10, rightArm: [25, 20] }), fig(0.64, { turn: 0.6, head: -10, leftArm: [-25, -20] })]),

  P("line-up", "Shoulder Line-Up", "friends", ["city", "travel", "night"], "full", 1,
    ["Stand in a line, shoulders touching", "Arms around each other's shoulders", "Lean your heads toward the middle", "Count to three and laugh"],
    T("Waist height", "Straight", "0.5x", "4 m", "Tallest in the middle."),
    [fig(0.22, { head: 8, rightArm: [80, 85, 0.9, 0.9] }), fig(0.5, { leftArm: [-80, -85, 0.9, 0.9], rightArm: [80, 85, 0.9, 0.9] }), fig(0.78, { head: -8, leftArm: [-80, -85, 0.9, 0.9] })]),
  P("jump-shot", "Jump Shot", "friends", ["beach", "nature", "travel"], "full", 3,
    ["Count down together", "Jump at the same time", "Arms up, legs bent", "Try a few times"],
    T("Close to the ground", "Tilt up", "0.5x", "4 m", "Shoot from low — the jump looks twice as high."),
    [fig(0.22, { y: -0.08, leftArm: [-150, -160], rightArm: [150, 160], leftLeg: [-15, 15, 0.8, 0.7], rightLeg: [15, -15, 0.8, 0.7] }),
     fig(0.5, { y: -0.10, leftArm: [-40, -20], rightArm: [165, 175], leftLeg: [-20, 20, 0.8, 0.7], rightLeg: [10, -10, 0.8, 0.7] }),
     fig(0.78, { y: -0.08, leftArm: [-120, -120], rightArm: [120, 120], leftLeg: [-25, -25], rightLeg: [25, 25] })]),
  P("walking-squad", "Walking Squad", "friends", ["city", "travel"], "full", 1,
    ["Walk toward the camera in a line", "Talk to each other", "Different steps for everyone", "No one looks at the lens"],
    T("Knee height", "Tilt up", "0.5x", "6 m", "Walk 10 steps, shoot the whole way."),
    [fig(0.22, { turn: 0.2, head: 10, leftLeg: [-14, -4], rightLeg: [12, 18] }), fig(0.5, { leftLeg: [-12, -18], rightLeg: [14, 4], leftArm: [-15, -25] }), fig(0.78, { turn: 0.2, head: -10, leftLeg: [-14, -4], rightLeg: [12, 18] })]),
  P("cheers", "Cheers!", "friends", ["dinner", "night", "cafe"], "waist", 1,
    ["Raise your glasses to the middle", "Lean in toward each other", "Glasses touch above the table", "Everyone laughs"],
    T("Chest height", "Straight", "0.5x", "2 m", "Shoot from the end of the table."),
    [fig(0.20, { lean: 6, rightArm: [60, 140, 0.8, 0.8] }), fig(0.5, { rightArm: [20, 170, 0.7, 0.9] }), fig(0.80, { lean: -6, leftArm: [-60, -140, 0.8, 0.8] })]),
];

// ---------- More poses ----------
POSES.push(
  P("pocket-walk", "Pocket Stroll", "solo", ["city", "travel"], "full", 1,
    ["Hands in your pockets", "Walk slowly toward the camera", "Look down and to the side", "Keep your shoulders loose"],
    T("Knee height", "Tilt up slightly", "1x", "4 m", "Shoot a burst and pick the step with the longest stride."),
    [fig(0.5, { leftArm: [-15, 22], rightArm: [15, -22], leftLeg: [-14, -4], rightLeg: [12, 18], head: -8, chin: -0.2 })]),
  P("bench-cross", "Bench Cross", "solo", ["city", "travel", "cafe"], "full", 1,
    ["Sit on the front half of a bench", "Cross one leg over the other", "Hands resting on the top knee", "Sit tall, chin slightly forward"],
    T("Waist height", "Straight", "1x", "2.5 m", "Leave the bench edges in the frame."),
    [fig(0.5, { leftLeg: [12, 14, 0.45, 1], rightLeg: [22, 6, 0.45, 1], leftArm: [-5, 40, 0.9, 0.8], rightArm: [10, -30, 0.9, 0.8] })]),
  P("shades-touch", "Shades Touch", "solo", ["city", "beach", "travel"], "waist", 1,
    ["Put on sunglasses", "Touch the frame with one hand", "Turn your face slightly", "Small, confident smile"],
    T("Chest height", "Straight", "2x", "1.5 m", "Watch for reflections of the photographer in the lenses."),
    [fig(0.5, { rightArm: [20, 170, 0.7, 0.9], head: -5, chin: 0.1 })]),
  P("jacket-shoulder", "Jacket Over Shoulder", "solo", ["city", "night"], "full", 1,
    ["Hook your jacket on one finger over your shoulder", "Other hand in your pocket", "Weight on the back leg", "Look past the camera"],
    T("Waist height", "Straight", "1x", "3 m", "Works best with a plain wall behind."),
    [fig(0.5, { rightArm: [150, -30], leftArm: [-18, 22], hipTilt: 5, leftLeg: [-6, -2], rightLeg: [4, 6], head: 6 })]),
  P("doorway-lean", "Doorway Lean", "solo", ["home", "city", "travel"], "full", 2,
    ["Stand in a doorway", "Raise one hand onto the frame", "Lean your body toward it", "Cross your feet"],
    T("Waist height", "Straight", "1x", "3 m", "Frame them with the doorway — it's a picture in a picture."),
    [fig(0.5, { lean: 8, rightArm: [160, 175], leftArm: [-10, -4], leftLeg: [6, 10], rightLeg: [2, 0], head: 8 })]),
  P("floor-lounge", "Floor Lounge", "solo", ["home"], "full", 2,
    ["Sit on the floor sideways to the camera", "Legs stretched out, ankles crossed", "Lean back on your hands", "Tip your head back and laugh"],
    T("Close to the ground", "Straight", "1x", "2.5 m", "Get down to their level."),
    [fig(0.5, { turn: 0.9, lean: -20, leftLeg: [80, 85], rightLeg: [82, 88], leftArm: [-30, -20], rightArm: [-25, -15], chin: 0.3 })]),
  P("flower-smell", "Bouquet", "solo", ["nature", "travel", "home"], "waist", 1,
    ["Hold flowers with both hands close to your face", "Close your eyes", "Tilt your head slightly", "Breathe in"],
    T("Chest height", "Straight", "2x", "1.5 m", "Focus on the flowers or the eyes, not in between."),
    [fig(0.5, { leftArm: [-15, 165, 0.7, 0.9], rightArm: [15, -165, 0.7, 0.9], chin: -0.2, head: 6 })]),
  P("spin-out", "Spin Out", "solo", ["beach", "nature", "night"], "full", 2,
    ["Open your arms wide", "Spin slowly on one foot", "Let your dress or coat fly", "Lift your chin and laugh"],
    T("Waist height", "Straight", "1x", "4 m", "Use burst mode during the spin."),
    [fig(0.5, { leftArm: [-70, -80], rightArm: [70, 80], leftLeg: [4, 8], rightLeg: [6, 2], head: 10, chin: 0.2 })]),
  P("wall-sit", "Wall Sit", "solo", ["city", "beach", "travel"], "full", 1,
    ["Sit on a low wall", "Let your legs hang", "Hands on the edge beside you", "Lean forward a little"],
    T("Waist height", "Straight", "1x", "3 m", "Shoot from slightly below to make it feel bigger."),
    [fig(0.5, { leftLeg: [-8, -2, 0.45, 1], rightLeg: [8, 2, 0.45, 1], leftArm: [-20, -10], rightArm: [20, 10] })]),
  P("peace-sign", "Peace Sign", "solo", ["city", "travel", "night"], "waist", 1,
    ["Make a peace sign next to your face", "Tilt your head toward your hand", "Big smile or a wink", "Other arm relaxed"],
    T("Chest height", "Tilt down slightly", "1x", "1.5 m", "A slightly higher camera angle is the classic look."),
    [fig(0.5, { rightArm: [20, 175, 0.75, 0.9], head: 8 })]),
  P("back-view", "The View", "solo", ["travel", "nature", "beach"], "full", 1,
    ["Turn your back to the camera", "Face the view", "Arms slightly out from the body", "Turn your head just a little"],
    T("Waist height", "Straight", "0.5x", "4 m", "Give the view most of the frame."),
    [fig(0.5, { leftArm: [-15, -10], rightArm: [15, 10], head: 10, leftLeg: [-5, -2], rightLeg: [5, 2] })]),
  P("street-squat", "Street Squat", "solo", ["city", "night"], "full", 2,
    ["Squat down low", "Forearms resting on your knees", "Hands loose between your knees", "Look straight into the lens"],
    T("Knee height", "Straight", "1x", "2 m", "Get as low as they are."),
    [fig(0.5, { leftLeg: [-60, -5, 0.7, 1], rightLeg: [60, 5, 0.7, 1], leftArm: [-20, 50, 0.9, 0.8], rightArm: [20, -50, 0.9, 0.8], lean: 0 })]),
  P("laugh-cover", "Hidden Laugh", "solo", ["cafe", "dinner", "home"], "waist", 1,
    ["Laugh for real", "Cover your mouth with your hand", "Tilt your head down and to the side", "Let your eyes crinkle"],
    T("Chest height", "Straight", "2x", "1.5 m", "Tell them a bad joke."),
    [fig(0.5, { leftArm: [10, 170, 0.65, 0.9], head: 10, chin: -0.2 })]),
  P("mirror-floor", "Mirror Floor Sit", "solo", ["mirror", "home"], "full", 2,
    ["Sit cross-legged in front of a mirror", "Hold the phone at face height", "Other hand on your knee", "Look at the screen"],
    T("Chest height", "Straight", "1x", "1 m from mirror", "A full-length mirror on the floor works best."),
    [fig(0.5, { leftLeg: [-75, 40, 0.8, 0.8], rightLeg: [75, -40, 0.8, 0.8], rightArm: [20, 165, 0.7, 0.9], leftArm: [-30, 20] })]),
  P("collar-grab", "Collar Grab", "solo", ["night", "city"], "waist", 1,
    ["Hold your jacket collar with both hands", "Pull it slightly together", "Chin down", "Serious face"],
    T("Chest height", "Straight", "1x", "1.5 m", "Light from the side adds drama."),
    [fig(0.5, { leftArm: [-5, 150, 0.7, 0.8], rightArm: [5, -150, 0.7, 0.8], chin: -0.3 })]),
  P("both-hands-hair", "Both Hands Up", "solo", ["home", "beach", "mirror"], "knees", 1,
    ["Put both hands on your head", "Elbows wide", "Tilt your head", "Relax your face"],
    T("Chest height", "Straight", "1x", "2 m", "Works with messy hair."),
    [fig(0.5, { leftArm: [-150, 95], rightArm: [150, -95], head: 6, hipTilt: 4 })]),
  P("train-gaze", "Window Dreamer", "solo", ["travel", "cafe"], "waist", 1,
    ["Sit by a window", "Rest your head on your hand", "Look outside", "Let the light hit your face"],
    T("Chest height", "Straight", "1x", "1.2 m", "Expose for the face, not the window."),
    [fig(0.5, { turn: 0.5, rightArm: [10, 175, 0.65, 0.9], head: 15, chin: 0.1 })]),

  P("piggyback", "Piggyback", "couple", ["travel", "nature", "beach"], "full", 3,
    ["One climbs on the other's back", "Arms around the shoulders", "Both look at the camera", "Big laughs"],
    T("Waist height", "Straight", "1x", "4 m", "Warm up a couple of times before the shot."),
    [fig(0.46, { lean: 10, leftArm: [-30, 40], rightArm: [30, -40] }), fig(0.56, { y: -0.2, lean: -5, leftArm: [-60, 60], rightArm: [40, 80], leftLeg: [-60, 10, 0.8, 0.8], rightLeg: [70, 10, 0.8, 0.8] })]),
  P("cheek-kiss", "Cheek Kiss", "couple", ["city", "dinner", "travel"], "knees", 1,
    ["Stand side by side", "One kisses the other's cheek", "The other smiles at the camera", "Arms around each other"],
    T("Chest height", "Straight", "1x", "2 m", "Shoot a second one with both laughing."),
    [fig(0.40, { lean: 10, head: 15, turn: 0.4, rightArm: [35, 70] }), fig(0.60, { head: -5, leftArm: [-35, -70] })]),
  P("bench-together", "Bench Together", "couple", ["city", "nature"], "full", 1,
    ["Sit together on a bench", "Lean your heads together", "Hold hands on your knees", "Legs crossed toward each other"],
    T("Waist height", "Straight", "1x", "3 m", "Center the bench."),
    [fig(0.38, { head: 10, lean: 4, leftLeg: [-8, -2, 0.45, 1], rightLeg: [10, 4, 0.45, 1], rightArm: [20, 60, 0.9, 0.8] }),
     fig(0.62, { head: -10, lean: -4, leftLeg: [-10, -4, 0.45, 1], rightLeg: [8, 2, 0.45, 1], leftArm: [-20, -60, 0.9, 0.8] })]),
  P("follow-me", "Follow Me", "couple", ["travel", "city", "beach"], "full", 2,
    ["One walks ahead and reaches back", "The other holds the hand", "Front partner looks back over the shoulder", "Walk, don't pose"],
    T("Chest height", "Straight", "1x", "3 m", "Shoot from behind the second person."),
    [fig(0.38, { turn: 0.6, head: 15, rightArm: [70, 80], leftLeg: [-12, -4], rightLeg: [12, 18] }), fig(0.66, { leftArm: [-60, -70], leftLeg: [-10, -16], rightLeg: [12, 4] })]),
  P("coat-share", "Under One Coat", "couple", ["night", "city"], "knees", 2,
    ["Hold one coat over both your heads", "Stand close", "Look at each other", "Laugh like it's raining"],
    T("Chest height", "Straight", "1x", "2.5 m", "Street lights behind make it magic."),
    [fig(0.40, { rightArm: [150, 120], leftArm: [-10, -5], head: 8 }), fig(0.60, { leftArm: [-150, -120], rightArm: [10, 5], head: -8 })]),

  P("huddle", "Huddle", "friends", ["city", "night", "travel"], "knees", 1,
    ["Squeeze in close", "Arms around shoulders", "Heads tilted toward the middle", "Everyone looks at the lens"],
    T("Chest height", "Straight", "0.5x", "2.5 m", "Middle person slightly in front."),
    [fig(0.25, { lean: 8, head: 10, rightArm: [80, 85, 0.9, 0.9] }), fig(0.5, { leftArm: [-80, -85, 0.9, 0.9], rightArm: [80, 85, 0.9, 0.9] }), fig(0.75, { lean: -8, head: -10, leftArm: [-80, -85, 0.9, 0.9] })]),
  P("stairs-stagger", "Stairs Stagger", "friends", ["city", "travel"], "full", 2,
    ["Sit on stairs at different heights", "Lean on your knees", "Look in different directions", "One looks at the camera"],
    T("Waist height", "Straight", "1x", "4 m", "Use the stairs as leading lines."),
    [fig(0.25, { y: 0.1, leftLeg: [-20, -4, 0.45, 1], rightLeg: [20, 4, 0.45, 1], leftArm: [-15, 40, 0.9, 0.8], rightArm: [15, -40, 0.9, 0.8] }),
     fig(0.5, { y: -0.05, leftLeg: [-15, -2, 0.45, 1], rightLeg: [15, 2, 0.45, 1], head: 10 }),
     fig(0.75, { y: 0.15, leftLeg: [-20, -4, 0.45, 1], rightLeg: [20, 4, 0.45, 1], head: -10 })]),
  P("back-to-back", "Back to Back", "friends", ["city", "nature", "beach"], "full", 1,
    ["Stand back to back", "Cross your arms", "Turn your heads to the camera", "Serious faces — then laugh"],
    T("Waist height", "Straight", "0.5x", "4 m", "Leave a little gap between each person."),
    [fig(0.25, { turn: 0.7, head: 10, leftArm: [-10, 80, 0.9, 1], rightArm: [10, -80, 0.9, 1] }),
     fig(0.5, { leftArm: [-10, 80, 0.9, 1], rightArm: [10, -80, 0.9, 1] }),
     fig(0.75, { turn: 0.7, head: -10, leftArm: [-10, 80, 0.9, 1], rightArm: [10, -80, 0.9, 1] })]),
);
const ORDER = { solo: 0, couple: 1, friends: 2 };
POSES.sort((a, b) => ORDER[a.group] - ORDER[b.group]);
