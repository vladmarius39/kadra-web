import { POSES, SPOTS, GROUPS, FRAMING, drawPose, match } from "./poses.js";
import { TONES, applyTone } from "./tones.js";

const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const byId = Object.fromEntries(POSES.map((p) => [p.id, p]));

// ---------- state ----------
const DEFAULTS = { theme: "linen", onboarded: false, auto: true, sens: 80, countdown: 0, skeleton: true, mirror: true, favs: [], boards: [] };
const S = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem("kadra") || "{}"));
const save = () => localStorage.setItem("kadra", JSON.stringify(S));
let tab = "poses", fGroup = null, fSpot = null;

function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]').content = bg;
}

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1800);
}

// ---------- artwork ----------
const artCache = {};
function art(pose) {
  if (artCache[pose.id]) return artCache[pose.id];
  const c = document.createElement("canvas");
  c.width = 300; c.height = 400;
  const ctx = c.getContext("2d");
  const [a, b] = SPOTS[pose.spots[0]].grad;
  const g = ctx.createLinearGradient(0, 0, 300, 400);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 300, 400);
  ctx.fillStyle = "rgba(255,255,255,.18)";
  ctx.beginPath(); ctx.arc(250, 60, 150, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(15, 15);
  drawPose(ctx, pose, 270, 370, { fill: "#fff", fillAlpha: 0.88, outline: "#fff", outlineWidth: 1.5 });
  ctx.restore();
  return (artCache[pose.id] = c.toDataURL("image/png"));
}

const dots = (n) => `<div class="dots">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}<span>${["Easy", "Medium", "Tricky"][n - 1]}</span></div>`;
const isFav = (id) => S.favs.includes(id);
function toggleFav(id) { S.favs = isFav(id) ? S.favs.filter((x) => x !== id) : [...S.favs, id]; save(); }

function poseCard(p) {
  return `<div class="pc"><button data-open="${p.id}" style="width:100%;text-align:left">
      <img src="${art(p)}" alt="">
      <span class="tag">${GROUPS[p.group]} · ${FRAMING[p.framing].title}</span>
      <div class="name">${esc(p.name)}</div>${dots(p.difficulty)}</button>
    <button class="heart ${isFav(p.id) ? "on" : ""}" data-fav="${p.id}">${isFav(p.id) ? "♥" : "♡"}</button></div>`;
}

// ---------- tabs ----------
const ICONS = {
  poses: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="4.5" r="2.2"/><path d="M12 8v7M8 10l4-1 4 1M10 21l2-6 2 6"/></svg>',
  spot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="3.5"/></svg>',
  boards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="10" r="3.2"/><path d="M6 18.5c1.5-2.2 3.6-3.2 6-3.2s4.5 1 6 3.2"/></svg>',
};

function renderTabs() {
  $("#tabbar").innerHTML = ["poses", "spot", "boards", "profile"].map((t) =>
    `<button class="${t === tab ? "on" : ""}" data-tab="${t}">${ICONS[t]}${t[0].toUpperCase() + t.slice(1)}</button>`).join("");
}

function render() {
  renderTabs();
  const m = $("#main");
  if (tab === "poses") m.innerHTML = posesView();
  else if (tab === "spot") { m.innerHTML = spotView(); afterSpot(); }
  else if (tab === "boards") m.innerHTML = boardsView();
  else m.innerHTML = profileView();
}

function posesView() {
  const day = Math.floor(Date.now() / 86400000);
  const solos = POSES.filter((p) => p.group === "solo");
  const pick = solos[day % solos.length];
  const list = POSES.filter((p) => (!fGroup || p.group === fGroup) && (!fSpot || p.spots.includes(fSpot)));
  return `<h1 class="serif">Kadra</h1>
    <div class="muted small">Pick a pose. Match the outline. Kadra takes the shot.</div>
    <button class="card" data-shoot="${pick.id}" style="display:flex;gap:16px;align-items:center;padding:14px;width:100%;margin:18px 0;text-align:left">
      <img src="${art(pick)}" style="width:78px;height:104px;border-radius:16px">
      <div style="flex:1"><div style="font-size:12px;font-weight:700;letter-spacing:1.2px;color:var(--accent)">POSE OF THE DAY</div>
      <div class="serif" style="font-size:22px;font-weight:600">${esc(pick.name)}</div><div class="muted small">📷 Open camera</div></div><span class="muted">›</span></button>
    <div class="chips">${chip("All", !fGroup, "g:")}${Object.entries(GROUPS).map(([k, v]) => chip(v, fGroup === k, "g:" + k)).join("")}</div>
    <div class="chips">${chip("Anywhere", !fSpot, "s:")}${Object.entries(SPOTS).map(([k, v]) => chip(v.title, fSpot === k, "s:" + k)).join("")}</div>
    <div class="grid">${list.map(poseCard).join("")}</div>
    ${list.length ? "" : '<p class="muted" style="text-align:center;padding:40px 0">No poses for this mix yet — try another filter.</p>'}`;
}
const chip = (label, on, val) => `<button class="chip ${on ? "on" : ""}" data-filter="${val}">${esc(label)}</button>`;

function boardsView() {
  const favs = S.favs.map((id) => byId[id]).filter(Boolean);
  const tile = (key, title, icon, poses) => `<button class="bt" data-board="${key}">
      <div class="pv">${poses.length ? poses.slice(0, 3).map((p) => `<img src="${art(p)}">`).join("") : icon}</div>
      <div style="font-weight:600;margin-top:8px">${esc(title)}</div><div class="muted small">${poses.length} pose${poses.length === 1 ? "" : "s"}</div></button>`;
  return `<div style="display:flex;justify-content:space-between;align-items:center"><h1 class="serif">Boards</h1>
      <button class="iconbtn" data-newboard style="background:var(--soft);color:var(--accent)">＋</button></div>
    <div class="boards">${tile("favs", "Favorites", "♥", favs)}${S.boards.map((b) => tile(b.id, b.name, "✦", b.poses.map((id) => byId[id]).filter(Boolean))).join("")}</div>
    ${S.boards.length ? "" : '<p class="muted small" style="margin-top:20px">Make boards for trips, birthdays or nights out and keep the poses you want to try there.</p>'}`;
}

function profileView() {
  const sw = (key, label) => `<div class="set"><span>${label}</span><button class="sw ${S[key] ? "on" : ""}" data-toggle="${key}"></button></div>`;
  const themes = { linen: ["#F6F1EA", "#C2643B", "#1E1B18"], blush: ["#F8EDEE", "#B9576D", "#2A1D20"], midnight: ["#101114", "#E9A15B", "#F3F1EE"], sage: ["#EEF1EA", "#4F7A5A", "#1C2219"] };
  return `<h1 class="serif">Profile</h1>
    <h3>Look</h3>
    <div class="themes">${Object.entries(themes).map(([k, [bg, ac, tx]]) => `<button class="${S.theme === k ? "on" : ""}" data-theme="${k}">
      <div class="sw2" style="background:${bg}"><i style="width:34px;height:8px;border-radius:4px;background:${ac}"></i><i style="width:44px;height:5px;border-radius:3px;background:${tx};opacity:.8"></i></div>${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div>
    <h3 style="margin-top:26px">Camera</h3>
    <div class="card">${sw("auto", "Auto shutter")}
      <div class="set"><span>Match needed</span><select data-select="sens">${[[70, "Relaxed · 70%"], [80, "Standard · 80%"], [88, "Strict · 88%"]].map(([v, l]) => `<option value="${v}" ${S.sens === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="set"><span>Countdown after match</span><select data-select="countdown">${[[0, "Off"], [3, "3 seconds"], [5, "5 seconds"]].map(([v, l]) => `<option value="${v}" ${S.countdown === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${sw("skeleton", "Show my live skeleton")}${sw("mirror", "Mirror selfies")}</div>
    <p class="muted small">Kadra takes the photo when your match stays above the chosen level for a moment.</p>
    <h3 style="margin-top:26px">Privacy</h3>
    <div class="card"><div class="set">No account, no sign-up</div><div class="set">Pose detection runs on your phone</div><div class="set">Photos are saved only where you choose</div></div>
    <h3 style="margin-top:26px">Kadra</h3>
    <div class="card"><button class="set" style="width:100%" data-install>Add Kadra to your Home Screen</button>
      <button class="set" style="width:100%" data-ideas>Ideas &amp; wishes</button>
      <button class="set" style="width:100%" data-intro>Show the intro again</button><div class="set"><span>Version</span><span class="muted">Web 1.0</span></div></div>`;
}

// ---------- pose detail ----------
function openDetail(p) {
  const L = $("#layer");
  L.innerHTML = `<div class="overlay" id="detail">
    <div class="topbar"><button class="iconbtn" data-close>‹</button>
      <div class="row"><button class="iconbtn" data-addboard="${p.id}">⊕</button><button class="iconbtn" data-fav="${p.id}" style="color:var(--accent)">${isFav(p.id) ? "♥" : "♡"}</button></div></div>
    <img src="${art(p)}" style="width:70%;display:block;margin:0 auto;border-radius:28px">
    <h2 class="serif" style="margin-top:18px">${esc(p.name)}</h2>
    <div class="muted small">${GROUPS[p.group]} · ${FRAMING[p.framing].title}</div>${dots(p.difficulty)}
    <div class="chips" style="margin-top:8px">${p.spots.map((s) => `<span class="chip">${SPOTS[s].title}</span>`).join("")}</div>
    <div class="card" style="padding:18px;margin-top:16px"><b>How to do it</b>
      ${p.steps.map((s, i) => `<div class="step"><b>${i + 1}</b><span>${esc(s)}</span></div>`).join("")}</div>
    <div class="card" style="margin-top:16px"><div style="padding:16px 16px 4px;font-weight:700">📷 Photographer card</div>
      ${[["Phone height", p.tips.height], ["Tilt", p.tips.tilt], ["Lens", p.tips.lens], ["Distance", p.tips.distance], ["Format", p.tips.format]].map(([k, v]) => `<div class="kv"><span class="muted">${k}</span><span>${esc(v)}</span></div>`).join("")}</div>
    <div class="note">💡 ${esc(p.tips.note)}</div>
    <button class="btn alt" data-sharecard="${p.id}">Send to photographer</button>
  </div>
  <div class="sticky"><button class="btn" data-shoot="${p.id}">📷 Try this pose</button></div>`;
}

function shareCard(p) {
  const t = p.tips;
  const text = `📸 ${p.name} — photographer card\n• Phone height: ${t.height}\n• Tilt: ${t.tilt}\n• Lens: ${t.lens}\n• Distance: ${t.distance}\n• Format: ${t.format}\nTip: ${t.note}\n\nShot with Kadra`;
  if (navigator.share) navigator.share({ text }).catch(() => {});
  else navigator.clipboard?.writeText(text).then(() => toast("Copied"));
}

// ---------- boards modal ----------
function openBoardPicker(poseId) {
  const m = document.createElement("div");
  m.className = "modal";
  const draw = () => {
    m.innerHTML = `<div class="panel"><div class="topbar"><b>Save to board</b><button class="iconbtn" data-mclose>✕</button></div>
      <div class="list">${S.boards.map((b) => `<button data-mtoggle="${b.id}"><span>✦ ${esc(b.name)}</span><span style="color:var(--accent)">${b.poses.includes(poseId) ? "✓" : ""}</span></button>`).join("") || '<p class="muted">No boards yet</p>'}</div>
      <div class="row" style="margin-top:16px"><input type="text" id="bname" placeholder="New board, e.g. Lisbon trip"><button class="btn" style="width:auto;padding:0 20px" data-mcreate>Add</button></div></div>`;
  };
  draw();
  m.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (e.target === m || t?.dataset.mclose !== undefined) { m.remove(); render(); return; }
    if (!t) return;
    if (t.dataset.mtoggle) {
      const b = S.boards.find((x) => x.id === t.dataset.mtoggle);
      b.poses = b.poses.includes(poseId) ? b.poses.filter((x) => x !== poseId) : [...b.poses, poseId];
      save(); draw();
    }
    if (t.dataset.mcreate !== undefined) {
      const name = $("#bname", m).value.trim();
      if (!name) return;
      S.boards.unshift({ id: "b" + Date.now(), name, poses: poseId ? [poseId] : [] });
      save(); draw();
    }
  });
  document.body.appendChild(m);
}

function openBoard(key) {
  const b = key === "favs" ? { name: "Favorites", poses: S.favs } : S.boards.find((x) => x.id === key);
  const poses = b.poses.map((id) => byId[id]).filter(Boolean);
  $("#layer").innerHTML = `<div class="overlay"><div class="topbar"><button class="iconbtn" data-close>‹</button>
      ${key !== "favs" ? `<button class="iconbtn" data-delboard="${key}">🗑</button>` : ""}</div>
    <h2 class="serif">${esc(b.name)}</h2>
    ${poses.length ? `<div class="grid">${poses.map(poseCard).join("")}</div>` : '<p class="muted" style="text-align:center;padding:60px 0">Nothing here yet.<br>Open a pose and tap ⊕ to add it.</p>'}</div>`;
}

// ---------- onboarding ----------
function onboarding() {
  const slides = [
    ["Never wonder<br>how to stand", "65 poses for solo shots, couples and friends — in cafés, cities, beaches and at home.", "easy-lean"],
    ["Match the<br>outline", "A soft mannequin sits over your camera. Your match score and gentle tips guide you into the pose.", "hair-touch"],
    ["It shoots<br>for you", "Hold the pose and Kadra takes the photo. No timer, no running back and forth.", "sunset-reach"],
  ];
  let i = 0;
  const draw = () => {
    const last = i === slides.length;
    $("#layer").innerHTML = `<div class="overlay" style="padding-bottom:140px">
      ${last ? `<h1 class="serif" style="margin-top:40px">Put Kadra on<br>your Home Screen</h1>
        <p class="muted">It then opens full screen, like an app.</p>
        <div class="card" style="padding:18px;line-height:2">1. Tap <b>Share</b> <span style="font-size:20px">⎋</span> at the bottom of Safari<br>2. Choose <b>Add to Home Screen</b><br>3. Tap <b>Add</b></div>
        <p class="muted small" style="margin-top:20px">Free — every pose, tone and tool. No account. Pose detection runs on your phone.</p>`
      : `<img src="${art(byId[slides[i][2]])}" style="width:72%;display:block;margin:20px auto;border-radius:30px">
        <h1 class="serif">${slides[i][0]}</h1><p class="muted">${slides[i][1]}</p>`}
      </div><div class="sticky"><div class="dotsnav">${[0, 1, 2, 3].map((k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>
      <button class="btn" data-next>${last ? "Take my first photo" : "Continue"}</button></div>`;
  };
  draw();
  $("#layer").onclick = (e) => {
    if (!e.target.closest("[data-next]")) return;
    if (i < slides.length) { i++; draw(); return; }
    S.onboarded = true; save();
    $("#layer").onclick = null; $("#layer").innerHTML = "";
    render();
    openCamera(byId["hand-on-hip"]);
  };
}

// ---------- camera ----------
const LIGHTS = [["Daylight", "#FFFFFF"], ["Morning", "#FFF4E2"], ["Warm", "#FFDDAA"], ["Peach", "#FFC9B2"], ["Rose", "#FFC6D9"], ["Ember", "#FFB06A"]];
let landmarker = null, landmarkerLoading = null;
const C = { pose: null, stream: null, facing: "user", running: false, bodies: [], score: 0, hint: "", hintAt: 0, highlight: null, since: 0, busy: false, countdown: 0, light: -1, last: 0 };

async function loadLandmarker() {
  if (landmarker) return landmarker;
  if (!landmarkerLoading) {
    landmarkerLoading = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import(`${MP}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", delegate },
        runningMode: "VIDEO", numPoses: 3, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      try { landmarker = await PoseLandmarker.createFromOptions(files, opts("GPU")); }
      catch { landmarker = await PoseLandmarker.createFromOptions(files, opts("CPU")); }
      return landmarker;
    })();
  }
  return landmarkerLoading;
}

function openCamera(pose) {
  C.pose = pose; C.score = 0; C.since = 0; C.highlight = null; C.busy = false; C.countdown = 0;
  C.facing = pose.group === "solo" ? "user" : "environment";
  const L = $("#layer");
  L.innerHTML = `<div id="cam">
    <div class="bar"><button class="cbtn" data-camclose>✕</button>
      <div style="text-align:center"><div style="font-weight:700" id="camname"></div><div style="font-size:12px;opacity:.7" id="camframe"></div></div>
      <button class="cbtn" data-caminfo>ⓘ</button></div>
    <div id="stageWrap"><div id="stage">
      <video playsinline muted autoplay></video>
      <canvas id="ov"></canvas>
      <div class="score"><svg width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="12" stroke="rgba(255,255,255,.25)" stroke-width="4" fill="none"/><circle id="ring" cx="15" cy="15" r="12" stroke="#FF8A5B" stroke-width="4" fill="none" stroke-linecap="round" stroke-dasharray="75.4" stroke-dashoffset="75.4" transform="rotate(-90 15 15)"/></svg><span id="pct">0%</span></div>
      <button class="cbtn" data-light style="position:absolute;top:12px;right:12px;background:rgba(0,0,0,.4)">💡</button>
      <div class="lights" id="lights" hidden>${LIGHTS.map(([n, c], i) => `<button data-lt="${i}"><i style="background:${c}"></i>${n}</button>`).join("")}</div>
      <div class="hint" id="hint">Starting camera…</div>
      <div class="count" id="count" hidden></div>
      <div class="flash" id="flash"></div>
      <div class="loading" id="loading">Loading pose guide…</div>
    </div></div>
    <div class="strip" id="strip"></div>
    <div class="controls"><button class="auto ${S.auto ? "on" : ""}" data-auto>AUTO</button>
      <button class="shutter" data-shutter><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="37" stroke="rgba(255,255,255,.35)" stroke-width="5" fill="none"/><circle id="sring" cx="40" cy="40" r="37" stroke="#FF8A5B" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="232.5" stroke-dashoffset="232.5" transform="rotate(-90 40 40)"/></svg><div></div></button>
      <button class="cbtn" data-flip style="width:74px;border-radius:99px">⟲</button></div>
  </div>`;
  updateCamHeader();
  startStream();
}

function updateCamHeader() {
  $("#camname").textContent = C.pose.name;
  $("#camframe").textContent = FRAMING[C.pose.framing].title;
  $("#strip").innerHTML = POSES.filter((p) => p.group === C.pose.group)
    .map((p) => `<img src="${art(p)}" data-camPose="${p.id}" class="${p.id === C.pose.id ? "on" : ""}">`).join("");
  const on = $("#strip img.on"); on?.scrollIntoView({ inline: "center", block: "nearest" });
  updateLightUI();
}

async function startStream() {
  stopStream();
  const video = $("#stage video");
  try {
    C.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: C.facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
  } catch (e) {
    $("#loading").innerHTML = "Kadra needs the camera.<br><span style='font-weight:400;opacity:.8'>Allow camera access for this site in Safari (aA → Website Settings → Camera) and reopen.</span>";
    $("#hint").hidden = true;
    return;
  }
  video.srcObject = C.stream;
  video.style.transform = C.facing === "user" ? "scaleX(-1)" : "none";
  await video.play().catch(() => {});
  updateLightUI();
  try { await loadLandmarker(); }
  catch (e) { $("#loading").textContent = "Could not load the pose guide. Check your internet connection."; return; }
  $("#loading").hidden = true;
  C.running = true;
  requestAnimationFrame(loop);
}

function stopStream() {
  C.running = false;
  C.stream?.getTracks().forEach((t) => t.stop());
  C.stream = null;
}

function closeCamera() { stopStream(); $("#layer").innerHTML = ""; }

/** MediaPipe landmarks -> screen-space joint maps in stage CSS pixels. */
function toBodies(res, cw, ch, vw, vh, mirror) {
  const s = Math.max(cw / vw, ch / vh), ox = (cw - vw * s) / 2, oy = (ch - vh * s) / 2;
  return (res.landmarks || []).map((lm) => {
    const P = (i) => { const p = lm[i]; if (!p || (p.visibility ?? 1) < 0.5) return null; return [ox + (mirror ? 1 - p.x : p.x) * vw * s, oy + p.y * vh * s]; };
    const j = {};
    const pair = (a, b, names) => {
      const pa = P(a), pb = P(b);
      // decide which side is on the left of the screen
      let aLeft = mirror;
      if (names.ref !== undefined) aLeft = names.ref; else if (pa && pb) aLeft = pa[0] < pb[0];
      const [l, r] = aLeft ? [pa, pb] : [pb, pa];
      if (l) j["left" + names.n] = l; if (r) j["right" + names.n] = r;
      return aLeft;
    };
    const s11 = P(11), s12 = P(12), h23 = P(23), h24 = P(24);
    const armALeft = s11 && s12 ? s11[0] < s12[0] : mirror;
    const legALeft = h23 && h24 ? h23[0] < h24[0] : armALeft;
    pair(11, 12, { n: "Shoulder", ref: armALeft }); pair(13, 14, { n: "Elbow", ref: armALeft }); pair(15, 16, { n: "Wrist", ref: armALeft });
    pair(23, 24, { n: "Hip", ref: legALeft }); pair(25, 26, { n: "Knee", ref: legALeft }); pair(27, 28, { n: "Ankle", ref: legALeft });
    pair(2, 5, { n: "Eye" });
    const n = P(0); if (n) j.nose = n;
    if (j.leftShoulder && j.rightShoulder) j.neck = [(j.leftShoulder[0] + j.rightShoulder[0]) / 2, (j.leftShoulder[1] + j.rightShoulder[1]) / 2];
    if (j.leftHip && j.rightHip) j.root = [(j.leftHip[0] + j.rightHip[0]) / 2, (j.leftHip[1] + j.rightHip[1]) / 2];
    return j;
  }).filter((j) => Object.keys(j).length >= 4);
}

function loop() {
  if (!C.running) return;
  const video = $("#stage video");
  if (!video) { C.running = false; return; }
  const now = performance.now();
  if (video && video.readyState >= 2 && now - C.last > 70 && !C.busy) {
    C.last = now;
    const st = $("#stage");
    const cw = st.clientWidth, ch = st.clientHeight;
    try {
      const res = landmarker.detectForVideo(video, now);
      C.bodies = toBodies(res, cw, ch, video.videoWidth, video.videoHeight, C.facing === "user");
    } catch { C.bodies = []; }
    process(cw, ch);
    drawOverlay(cw, ch);
  }
  requestAnimationFrame(loop);
}

function process(cw, ch) {
  if (C.countdown) return;
  const r = match(C.pose, C.bodies, cw, ch, C.facing === "user", S.sens);
  C.score = C.score * 0.6 + r.score * 0.4;
  const perfect = C.score >= S.sens;
  const now = performance.now();
  if (now - C.hintAt > 1100 || perfect || !r.found) {
    const h = perfect ? "Perfect — hold it" : r.hint;
    if (h !== C.hint) { C.hint = h; C.hintAt = now; $("#hint").textContent = h; }
    C.highlight = perfect ? null : r.highlight;
  }
  const pct = Math.round(C.score);
  $("#pct").textContent = pct + "%";
  const col = C.score >= S.sens ? "#6BD68A" : C.score >= S.sens - 20 ? "#FFD166" : "#FF8A5B";
  $("#ring").style.stroke = col; $("#ring").style.strokeDashoffset = 75.4 * (1 - Math.min(1, C.score / 100));
  $("#sring").style.stroke = col; $("#sring").style.strokeDashoffset = 232.5 * (1 - Math.min(1, C.score / S.sens));
  if (!S.auto || C.busy) return;
  if (perfect) {
    if (!C.since) { C.since = now; navigator.vibrate?.(15); }
    else if (now - C.since > 600) { C.since = 0; trigger(); }
  } else C.since = 0;
}

function drawOverlay(cw, ch) {
  const cv = $("#ov");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(cw * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
  const ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.globalAlpha = C.score >= S.sens ? 0.5 : 1;
  drawPose(ctx, C.pose, cv.width, cv.height, { highlight: C.highlight, outlineWidth: 2.5 * dpr });
  ctx.globalAlpha = 1;
  if (S.skeleton) {
    const lines = [["leftShoulder", "rightShoulder"], ["leftHip", "rightHip"], ["neck", "root"], ["neck", "nose"], ["leftShoulder", "leftElbow"], ["leftElbow", "leftWrist"],
      ["rightShoulder", "rightElbow"], ["rightElbow", "rightWrist"], ["leftHip", "leftKnee"], ["leftKnee", "leftAnkle"], ["rightHip", "rightKnee"], ["rightKnee", "rightAnkle"]];
    ctx.strokeStyle = "rgba(255,138,91,.8)"; ctx.fillStyle = "#FF8A5B"; ctx.lineWidth = 2 * dpr; ctx.lineCap = "round";
    for (const b of C.bodies) {
      ctx.beginPath();
      for (const [p, q] of lines) if (b[p] && b[q]) { ctx.moveTo(b[p][0] * dpr, b[p][1] * dpr); ctx.lineTo(b[q][0] * dpr, b[q][1] * dpr); }
      ctx.stroke();
      for (const k in b) { ctx.beginPath(); ctx.arc(b[k][0] * dpr, b[k][1] * dpr, 3 * dpr, 0, Math.PI * 2); ctx.fill(); }
    }
  }
}

function trigger() {
  if (C.busy) return;
  if (S.countdown > 0) {
    C.busy = true;
    let n = S.countdown;
    const el = $("#count");
    const tick = () => {
      if (!$("#cam")) return;
      if (n === 0) { el.hidden = true; C.busy = false; capture(); return; }
      el.hidden = false; el.textContent = n; navigator.vibrate?.(10); n--;
      setTimeout(tick, 1000);
    };
    tick();
  } else capture();
}

function capture() {
  const video = $("#stage video");
  if (!video || !video.videoWidth) return;
  C.busy = true;
  const st = $("#stage"), cw = st.clientWidth, ch = st.clientHeight, vw = video.videoWidth, vh = video.videoHeight;
  const s = Math.max(cw / vw, ch / vh);
  const sw = cw / s, sh = ch / s, sx = (vw - sw) / 2, sy = (vh - sh) / 2;
  const scale = Math.min(1, 2048 / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  const ctx = c.getContext("2d");
  if (C.facing === "user" && S.mirror) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const f = $("#flash"); f.style.opacity = 1; setTimeout(() => (f.style.opacity = 0), 150);
  navigator.vibrate?.([20, 40, 20]);
  setTimeout(() => openReview(c), 220);
}

function updateLightUI() {
  const cam = $("#cam"); if (!cam) return;
  const front = C.facing === "user", on = front && C.light >= 0;
  cam.style.background = on ? LIGHTS[C.light][1] : "#000";
  cam.style.color = on ? "#000" : "#fff";
  $("#stageWrap").style.padding = on ? "14px" : "0";
  $("#stage").style.borderRadius = on ? "24px" : "0";
  $("[data-light]").hidden = !front;
  $("#lights").hidden = !on;
  document.querySelectorAll("[data-lt]").forEach((b) => b.classList.toggle("on", +b.dataset.lt === C.light));
}

// ---------- review ----------
function openReview(src) {
  C.running = false;
  const r = document.createElement("div");
  r.id = "review";
  let current = src, sel = "original";
  const small = document.createElement("canvas");
  const k = 160 / src.width; small.width = 160; small.height = Math.round(src.height * k);
  small.getContext("2d").drawImage(src, 0, 0, small.width, small.height);
  r.innerHTML = `<div class="topbar" style="padding:0 20px"><button data-rretake style="font-weight:600">↺ Retake</button>
      <b id="rtone">Original</b><button data-rdone style="font-weight:600">Done</button></div>
    <div class="photo"><img id="rimg" src="${src.toDataURL("image/jpeg", 0.92)}"></div>
    <div class="tones">${TONES.map((t) => `<button data-tone="${t.id}" class="${t.id === "original" ? "on" : ""}"><img data-thumb="${t.id}">${t.name}</button>`).join("")}</div>
    <div class="row" style="padding:0 20px"><button class="btn alt" data-rshare>Share</button><button class="btn" data-rsave>Save photo</button></div>`;
  document.body.appendChild(r);
  // thumbnails, a few at a time so the UI stays responsive
  let i = 0;
  const nextThumb = () => {
    if (i >= TONES.length || !r.isConnected) return;
    const t = TONES[i++];
    const img = r.querySelector(`[data-thumb="${t.id}"]`);
    if (img) img.src = applyTone(small, t).toDataURL("image/jpeg", 0.8);
    setTimeout(nextThumb, 0);
  };
  nextThumb();
  const close = (done) => {
    r.remove();
    if (done) closeCamera();
    else { C.busy = false; C.score = 0; C.since = 0; C.running = true; requestAnimationFrame(loop); }
  };
  const blob = () => new Promise((res) => current.toBlob(res, "image/jpeg", 0.92));
  r.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.rretake !== undefined) close(false);
    else if (b.dataset.rdone !== undefined) close(true);
    else if (b.dataset.tone) {
      sel = b.dataset.tone;
      r.querySelectorAll("[data-tone]").forEach((x) => x.classList.toggle("on", x === b));
      const t = TONES.find((x) => x.id === sel);
      $("#rtone", r).textContent = t.name + " …";
      setTimeout(() => {
        current = applyTone(src, t);
        $("#rimg", r).src = current.toDataURL("image/jpeg", 0.92);
        $("#rtone", r).textContent = t.name;
      }, 30);
    } else if (b.dataset.rsave !== undefined || b.dataset.rshare !== undefined) {
      const file = new File([await blob()], `kadra-${Date.now()}.jpg`, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); } catch {}
        if (b.dataset.rsave !== undefined) toast("Tap “Save Image” to keep it in Photos");
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file); a.download = file.name; a.click();
        toast("Saved");
      }
    }
  });
}

// ---------- spot preview ----------
const SP = { img: null, spot: null, pose: byId["hand-on-hip"], tx: 0, ty: 0, sc: 1 };

function spotView() {
  if (!SP.img) {
    return `<h1 class="serif">See it there first</h1>
      <p class="muted small">Snap the empty spot. Kadra places the pose in the scene, so you know which one fits before you shoot.</p>
      <div style="position:relative;margin:18px 0"><img src="${art(byId["landmark-point"])}" style="width:100%;border-radius:26px;display:block;opacity:.9"></div>
      <label class="btn" style="margin-bottom:12px">📷 Photograph the spot<input type="file" accept="image/*" capture="environment" data-spotfile hidden></label>
      <label class="btn alt">🖼 Choose from library<input type="file" accept="image/*" data-spotfile hidden></label>`;
  }
  const list = POSES.filter((p) => !SP.spot || p.spots.includes(SP.spot));
  return `<h1 class="serif">See it there first</h1>
    <div id="spotStage" style="position:relative;aspect-ratio:3/4;border-radius:26px;overflow:hidden;margin-top:12px;background:#111">
      <img src="${SP.img}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
      <canvas id="spotCv" style="position:absolute;inset:0;width:100%;height:100%;touch-action:none"></canvas>
      <div style="position:absolute;bottom:10px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,.4);color:#fff;font-size:12px;padding:5px 12px;border-radius:99px;white-space:nowrap;pointer-events:none">Drag to move · pinch to resize</div>
    </div>
    <div class="muted small" style="margin-top:14px">What kind of place is it?</div>
    <div class="chips">${chip("Any", !SP.spot, "sp:")}${Object.entries(SPOTS).map(([k, v]) => chip(v.title, SP.spot === k, "sp:" + k)).join("")}</div>
    <div class="strip" style="padding:10px 0">${list.map((p) => `<img src="${art(p)}" data-spotpose="${p.id}" class="${p.id === SP.pose.id ? "on" : ""}" style="border-color:${p.id === SP.pose.id ? "var(--accent)" : "transparent"}">`).join("")}</div>
    <div style="font-weight:600;margin-bottom:12px">${esc(SP.pose.name)} <span class="muted small">· ${GROUPS[SP.pose.group]}</span></div>
    <div class="row"><button class="btn alt" data-spotsave>Save preview</button><button class="btn" data-shoot="${SP.pose.id}">📷 Shoot here</button></div>
    <button class="muted small" style="display:block;margin:16px auto 0" data-spotreset>Use another photo</button>`;
}

function drawSpot() {
  const cv = $("#spotCv"); if (!cv) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
  if (cv.width !== W) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, W, H);
  spotOverlay(ctx, W, H, dpr);
}

function spotOverlay(ctx, W, H, scale) {
  ctx.save();
  ctx.translate(W / 2 + SP.tx * scale, H / 2 + SP.ty * scale);
  ctx.scale(SP.sc, SP.sc);
  ctx.translate(-W / 2, -H / 2);
  drawPose(ctx, SP.pose, W, H, { outlineWidth: 2.5 * scale, fillAlpha: 0.35 });
  ctx.restore();
}

function afterSpot() {
  const cv = $("#spotCv"); if (!cv) return;
  requestAnimationFrame(drawSpot);
  const pts = new Map();
  let startDist = 0, startSc = 1;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { startDist = dist(); startSc = SP.sc; }
  });
  cv.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) { SP.tx += e.clientX - p.x; SP.ty += e.clientY - p.y; }
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 2 && startDist) SP.sc = Math.max(0.3, Math.min(3, startSc * dist() / startDist));
    drawSpot();
  });
  const up = (e) => { pts.delete(e.pointerId); startDist = 0; };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", (e) => { e.preventDefault(); SP.sc = Math.max(0.3, Math.min(3, SP.sc * (e.deltaY < 0 ? 1.08 : 0.92))); drawSpot(); }, { passive: false });
}

function loadSpotFile(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 2048 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    SP.img = c.toDataURL("image/jpeg", 0.9);
    SP.tx = 0; SP.ty = 0; SP.sc = 1;
    URL.revokeObjectURL(url);
    render();
  };
  img.src = url;
}

async function saveSpot() {
  const stage = $("#spotStage"), img = stage.querySelector("img");
  const W = 1080, H = 1440;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  ctx.drawImage(img, (W - img.naturalWidth * s) / 2, (H - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
  spotOverlay(ctx, W, H, W / stage.clientWidth);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
  const file = new File([blob], `kadra-spot-${Date.now()}.jpg`, { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch {} }
  else { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); toast("Saved"); }
}

// ---------- ideas ----------
function openIdeas() {
  const m = document.createElement("div");
  m.className = "modal";
  m.innerHTML = `<div class="panel"><div class="topbar"><b>Ideas &amp; wishes</b><button class="iconbtn" data-iclose>✕</button></div>
    <p class="muted small">Missing a pose or a feature? Write it here and send it.</p>
    <textarea id="idea" rows="5" style="width:100%;padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit" placeholder="I'd love a pose for…"></textarea>
    <button class="btn" style="margin-top:14px" data-isend>Send</button></div>`;
  m.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (e.target === m || b?.dataset.iclose !== undefined) { m.remove(); return; }
    if (b?.dataset.isend !== undefined) {
      const text = $("#idea", m).value.trim();
      if (!text) return;
      const msg = `Kadra idea: ${text}`;
      if (navigator.share) { try { await navigator.share({ text: msg }); } catch {} }
      else { await navigator.clipboard?.writeText(msg); toast("Copied — paste it in a message"); }
      m.remove();
    }
  });
  document.body.appendChild(m);
}

// ---------- events ----------
document.addEventListener("click", (e) => {
  const b = e.target.closest("button, img[data-camPose], img[data-spotpose]");
  if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; $("#main").scrollTop = 0; render(); }
  else if (d.filter) {
    const [k, v] = d.filter.split(":");
    if (k === "g") fGroup = v || null; else if (k === "sp") SP.spot = v || null; else fSpot = v || null;
    if (k === "sp") { const list = POSES.filter((p) => !SP.spot || p.spots.includes(SP.spot)); if (!list.includes(SP.pose)) SP.pose = list[0] || SP.pose; }
    render();
  }
  else if (d.spotpose) { SP.pose = byId[d.spotpose]; render(); }
  else if (d.spotsave !== undefined) saveSpot();
  else if (d.spotreset !== undefined) { SP.img = null; render(); }
  else if (d.ideas !== undefined) openIdeas();
  else if (d.fav) { toggleFav(d.fav); render(); if ($("#detail")) openDetail(byId[d.fav]); }
  else if (d.open) openDetail(byId[d.open]);
  else if (d.shoot) openCamera(byId[d.shoot]);
  else if (d.close !== undefined) { $("#layer").innerHTML = ""; render(); }
  else if (d.addboard) openBoardPicker(d.addboard);
  else if (d.sharecard) shareCard(byId[d.sharecard]);
  else if (d.newboard !== undefined) openBoardPicker(null);
  else if (d.board) openBoard(d.board);
  else if (d.delboard) { if (confirm("Delete this board?")) { S.boards = S.boards.filter((x) => x.id !== d.delboard); save(); $("#layer").innerHTML = ""; render(); } }
  else if (d.toggle) { S[d.toggle] = !S[d.toggle]; save(); render(); }
  else if (d.theme) { S.theme = d.theme; save(); applyTheme(); render(); }
  else if (d.intro !== undefined) onboarding();
  else if (d.install !== undefined) toast("In Safari: Share ⎋ → Add to Home Screen");
  else if (d.camclose !== undefined) closeCamera();
  else if (d.caminfo !== undefined) { closeCamera(); openDetail(C.pose); }
  else if (d.campose) { C.pose = byId[d.campose]; C.score = 0; C.highlight = null; updateCamHeader(); }
  else if (d.auto !== undefined) { S.auto = !S.auto; save(); b.classList.toggle("on", S.auto); }
  else if (d.shutter !== undefined) { if (!C.busy) trigger(); }
  else if (d.flip !== undefined) { C.facing = C.facing === "user" ? "environment" : "user"; C.bodies = []; startStream(); }
  else if (d.light !== undefined) { C.light = C.light < 0 ? 1 : -1; updateLightUI(); }
  else if (d.lt) { C.light = +d.lt; updateLightUI(); }
});
document.addEventListener("change", (e) => {
  const k = e.target.dataset?.select;
  if (k) { S[k] = +e.target.value; save(); }
  if (e.target.dataset?.spotfile !== undefined && e.target.files?.[0]) loadSpotFile(e.target.files[0]);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && C.stream) stopStream();
  else if (!document.hidden && $("#cam") && !C.stream && !$("#review")) startStream();
});

applyTheme();
render();
if (!S.onboarded) onboarding();
