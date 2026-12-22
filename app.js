import { POSES, SPOTS, GROUPS, FRAMING, drawPose, match } from "./poses.js?v=14";
import { drawMannequin, drawScene, drawGroundShadow } from "./mannequin.js?v=14";
import { TONES, applyTone } from "./tones.js?v=14";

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

// ---------- artwork: 3D figures over real photos (falls back to painted art offline) ----------
let R3 = null, assetsReady = false;
const PHOTOS = {
  beach: ["photo-1769107993668-83447fbc3359", "photo-1596181452905-8036db2c8179"],
  city: ["photo-1617121346253-43ef95179ac9", "photo-1617634529552-bfa794bf1fc4"],
  cafe: ["photo-1567880905822-56f8e06fe630", "photo-1613274554329-70f997f5789f"],
  nature: ["photo-1603492501465-2d1bf970b974", "photo-1780478474257-334344ea3dc7"],
  home: ["photo-1589459072535-550f4fae08d2", "photo-1571684137408-c9f1dea76e62"],
  mirror: ["photo-1718894070052-c7ec7c536ac1", "photo-1660324407967-572d05e41def"],
  night: ["photo-1517328894681-0f5dfabd463c", "photo-1541702467897-41915a07d3a7"],
  dinner: ["photo-1636405189493-181ecf851006", "photo-1777709350744-cc5bff90929f"],
  travel: ["photo-1602521519815-85c4548bff5e", "photo-1633106237908-1d73ab41272f"],
};
const BG = {};
const photoUrl = (id) => `https://images.unsplash.com/${id}?w=720&h=960&fit=crop&crop=entropy&q=70&auto=format`;
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
function photoFor(p) { const l = (BG[p.spots[0]] || []).filter(Boolean); return l.length ? l[hash(p.id) % l.length] : null; }
function drawCover(ctx, img, W, H) {
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  ctx.drawImage(img, (W - img.naturalWidth * s) / 2, (H - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
}
function drawBackground(ctx, p, W, H) {
  const img = photoFor(p);
  if (!img) { drawScene(ctx, p.spots[0], W, H, p.id); return; }
  drawCover(ctx, img, W, H);
  const g = ctx.createLinearGradient(0, H * 0.5, 0, H);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.2)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
/** Average colour of a photo (cached), so the figures are lit like the place. */
function photoTint(img) {
  if (!img) return null;
  if (img._tint === undefined) {
    try {
      const c = document.createElement("canvas"); c.width = c.height = 8;
      const g = c.getContext("2d"); g.drawImage(img, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data; const s = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
      img._tint = s.map((v) => v / 64);
    } catch { img._tint = null; }
  }
  return img._tint;
}
/** Draws the figure(s) of a pose: real 3D when available, painted 2D otherwise. */
function drawFigure(ctx, p, W, H, { alpha = 1, shadow = true, spin = 0, simple = false } = {}) {
  if (R3) {
    try {
      const c = R3.renderFigures(p, W, H, { spin, simple, tint: simple ? null : photoTint(photoFor(p)) });
      ctx.save(); ctx.globalAlpha = alpha;
      // the sculpted people bring their own shadows on the ground
      if (shadow && Math.abs(spin) < 0.05 && (simple || !R3.hasPeople?.())) drawGroundShadow(ctx, p, W, H);
      ctx.drawImage(c, 0, 0);
      ctx.restore();
      return;
    } catch (err) { console.warn("3D off:", err); R3 = null; }
  }
  drawMannequin(ctx, p, W, H, { alpha, shadow });
}
// Pose pictures are made on demand, a few per frame, visible ones first, so the app opens instantly.
const artCache = {};
const artQueue = new Set();
const PH = (id) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 4" data-k="${id}"></svg>`);
const phId = (src) => (src.startsWith("data:image/svg+xml,") ? (/data-k%3D%22([^%]+)%22/.exec(src) || [])[1] : null);
/** Poses with a finished photo-style picture (web/art). The others are drawn in 3D. */
const ART = new Set(["back-view", "bench-cross", "bench-together", "coffee-moment", "doorway-lean", "easy-lean", "eye-to-eye", "floor-lounge", "flower-smell", "hair-touch", "hand-on-hip", "jacket-shoulder", "over-shoulder", "shades-touch", "spin-out", "wall-sit", "window-seat"]);
const artUrl = (id) => `art/${id}.jpg?v=1`;
function art(pose) {
  if (ART.has(pose.id)) return artUrl(pose.id);
  if (artCache[pose.id]) return artCache[pose.id];
  artQueue.add(pose.id);
  return PH(pose.id);
}
function pumpArt() {
  requestAnimationFrame(pumpArt);
  if (!artQueue.size) return;
  const t0 = performance.now();
  const imgs = [...document.images].filter((i) => phId(i.src));
  const vis = imgs.filter((i) => { const r = i.getBoundingClientRect(); return r.width > 0 && r.bottom > -100 && r.top < innerHeight + 300; });
  while (artQueue.size && performance.now() - t0 < 14) {
    let id = null;
    for (const i of vis) { const k = phId(i.src); if (artQueue.has(k)) { id = k; break; } }
    if (!id) id = artQueue.values().next().value;
    artQueue.delete(id);
    if (!byId[id]) continue;
    const url = artNow(byId[id]);
    for (const i of imgs) if (phId(i.src) === id) i.src = url;
  }
}
requestAnimationFrame(pumpArt);
function artNow(pose) {
  if (ART.has(pose.id)) return artUrl(pose.id);
  if (artCache[pose.id]) return artCache[pose.id];
  const c = document.createElement("canvas");
  c.width = 420; c.height = 560;
  const ctx = c.getContext("2d");
  drawBackground(ctx, pose, 420, 560);
  drawFigure(ctx, pose, 420, 560);
  return (artCache[pose.id] = c.toDataURL("image/jpeg", 0.86));
}
/** Cached figure-only layer (camera and Spot overlays). The camera uses the exact-fit simple figure. */
const figCache = new Map();
function figureLayer(p, W, H, simple = false) {
  const k = p.id + ":" + W + "x" + H + (simple ? ":s" : "");
  if (!figCache.has(k)) {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    drawFigure(c.getContext("2d"), p, W, H, { shadow: false, simple });
    figCache.set(k, c);
    if (figCache.size > 6) figCache.delete(figCache.keys().next().value);
  }
  return figCache.get(k);
}

// ---------- live figures: the mannequin breathes and sways gently ----------
const sceneCache = new Map();
const live = (p, style = "", turn = false) => ART.has(p.id)
  ? `<img src="${artUrl(p.id)}" alt="" style="${style};object-fit:cover">`
  : `<canvas data-live="${p.id}" ${turn ? "data-turn" : ""} style="${style}"></canvas>`;
function swayed(p, k) {
  const w = (v, a, ph) => v + Math.sin(k + ph) * a;
  const arm = (A, ph) => [w(A[0], 2.2, ph), w(A[1], 3.2, ph + 0.7), ...A.slice(2)];
  return { ...p, figures: p.figures.map((f, i) => ({
    ...f, lean: w(f.lean, 1.1, i), head: w(f.head, 2.4, i * 1.7 + 0.4), shoulderTilt: w(f.shoulderTilt, 1.2, i + 2),
    leftArm: arm(f.leftArm, i + 1), rightArm: arm(f.rightArm, i + 2.3),
  })) };
}
let liveLast = 0;
function liveTick(t) {
  requestAnimationFrame(liveTick);
  if (t - liveLast < 33 || document.hidden) return;
  liveLast = t;
  const list = document.querySelectorAll("canvas[data-live]");
  if (!list.length) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2), k = t / 1000 * 1.25;
  for (const cv of list) {
    const p = byId[cv.dataset.live]; if (!p || !cv.clientWidth) continue;
    const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const key = p.id + W + "x" + H + (assetsReady ? "r" : "");
    let bg = sceneCache.get(key);
    if (!bg) { bg = document.createElement("canvas"); bg.width = W; bg.height = H; drawBackground(bg.getContext("2d"), p, W, H); sceneCache.set(key, bg); if (sceneCache.size > 12) sceneCache.delete(sceneCache.keys().next().value); }
    // still picture: drawn once per size (and again when the 3D people finish loading)
    if (cv.dataset.drawn === key) continue;
    const ctx = cv.getContext("2d");
    ctx.drawImage(bg, 0, 0);
    drawFigure(ctx, p, W, H);
    cv.dataset.drawn = key;
  }
}
// drag a turnable live figure to look at the pose from the side
let turnDrag = null;
document.addEventListener("pointerdown", (e) => {
  const cv = e.target.closest?.("canvas[data-turn]"); if (!cv) return;
  turnDrag = { cv, x: e.clientX, s: +(cv.dataset.spin || 0) };
  cv.dataset.drag = "1"; cv.setPointerCapture?.(e.pointerId);
  $(".dhint")?.classList.add("gone");
});
document.addEventListener("pointermove", (e) => {
  if (!turnDrag) return;
  const s = Math.max(-1.6, Math.min(1.6, turnDrag.s + (e.clientX - turnDrag.x) / 110));
  turnDrag.cv.dataset.spin = s; turnDrag.cv.dataset.target = s;
  document.querySelectorAll("[data-view]").forEach((b) => b.classList.remove("on"));
});
const endTurn = () => { if (turnDrag) { delete turnDrag.cv.dataset.drag; turnDrag = null; } };
document.addEventListener("pointerup", endTurn); document.addEventListener("pointercancel", endTurn);
requestAnimationFrame(liveTick);const dots = (n) => `<div class="dots">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}<span>${["Easy", "Medium", "Tricky"][n - 1]}</span></div>`;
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
  const plan = S.plan ? [...(S.plan.loves || []).map((id) => byId[id]).filter(Boolean), ...planPoses(S.plan)].slice(0, 14) : [];
  const mom = S.plan && MOMENTS.find((m) => m[0] === S.plan.moment);
  return `<h1 class="serif">${S.name ? "Hi, " + esc(S.name) : "Kadra"}</h1>
    <div class="muted small">Pick a pose. Match the outline. Kadra takes the shot.</div>
    ${plan.length ? `<div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:18px"><b class="serif" style="font-size:19px">Your pose plan</b><span class="muted small">${mom ? mom[1] : ""}</span></div>
      <div class="strip planrow" style="padding:10px 0 0">${plan.map((p) => `<img src="${art(p)}" data-open="${p.id}">`).join("")}</div>` : ""}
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
      <button class="set" style="width:100%" data-intro>Show the intro again</button><div class="set"><span>Version</span><span class="muted">Web 3.0</span></div><div class="set"><span>Background photos</span><span class="muted">Unsplash</span></div></div>`;
}

// ---------- pose detail ----------
function openDetail(p) {
  const L = $("#layer");
  const people = p.figures.length === 1 ? "1 person" : p.figures.length + " people";
  L.innerHTML = `<div class="overlay detail" id="detail">
    <div class="dhero">
      ${live(p, "position:absolute;inset:0;width:100%;height:100%")}
      <div class="dtop"><button class="iconbtn glass" data-close aria-label="Back">‹</button>
        <div class="row"><button class="iconbtn glass" data-addboard="${p.id}" aria-label="Add to board">⊕</button><button class="iconbtn glass" data-fav="${p.id}" aria-label="Favourite">${isFav(p.id) ? "♥" : "♡"}</button></div></div>
    </div>
    <div class="dbody">
      <h1 class="serif">${esc(p.name)}</h1>
      <div class="facts">
        <div><small>WHO</small><b>${people}</b></div>
        <div><small>FRAME</small><b>${FRAMING[p.framing].title}</b></div>
        <div><small>LEVEL</small><b>${["Easy", "Medium", "Tricky"][p.difficulty - 1]}</b></div>
      </div>
      <h3>How to do it</h3>
      <ol class="steps2">${p.steps.map((s, i) => `<li><b>${i + 1}</b><span>${esc(s)}</span></li>`).join("")}</ol>
      <h3>For the photographer</h3>
      <div class="pgrid">
        ${[["📏", "Phone height", p.tips.height], ["↕️", "Tilt", p.tips.tilt], ["🔍", "Lens", p.tips.lens], ["↔️", "Distance", p.tips.distance]].map(([ic, k, v]) => `<div><span>${ic}</span><small>${k}</small><b>${esc(v)}</b></div>`).join("")}
      </div>
      <div class="note">💡 ${esc(p.tips.note)}</div>
      <button class="btn alt" data-sharecard="${p.id}">Send the card to your photographer</button>
      <div class="muted small" style="margin:20px 0 6px">Works well in</div>
      <div class="chips" style="padding:0">${p.spots.map((s) => `<span class="chip">${SPOTS[s].title}</span>`).join("")}</div>
    </div>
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

// ---------- onboarding v2: a short quiz that builds a personal pose plan ----------
const MOODS = [["😬", "Awkward", "I never know what to do"], ["🧍", "Stiff", "I freeze when it clicks"], ["🙂", "Okay", "Fine, could be better"], ["😍", "Love it", "I just want new ideas"]];
const HARD = [["🙌", "My hands"], ["🙂", "My face"], ["📍", "Where to stand"], ["🌿", "Finding a pose"], ["📣", "Directing my photographer"]];
const MOMENTS = [["travel", "Vacation", "Beaches, cities, mountains", "sunset-reach"], ["city", "Everyday & socials", "Coffee, streets, stories", "easy-lean"],
  ["night", "Night out", "Dinners, bars, city lights", "neon-glow"], ["dinner", "Date night", "Two of you, one table", "cheek-kiss"], ["home", "Cozy at home", "Mirror, sofa, morning light", "mirror-classic"]];
const WHO = [["solo", "Me", "Selfies & self-timer", "mirror-classic"], ["couple", "My partner", "Photos of each other", "side-by-side"],
  ["friends", "Friends", "Group shots & trips", "line-up"], ["solo", "Strangers", "Asking someone nearby", "landmark-point"]];

const hl = (s) => s.replace(/\*(.+?)\*/g, '<em>$1</em>');

function onboarding() {
  const P0 = S.plan || {};
  const OB = { mood: P0.mood ?? null, hard: P0.hard || [], moment: P0.moment ?? null, who: P0.who ?? null, name: S.name || "", loves: P0.loves || [] };
  const L = $("#layer");
  let i = 0, timer = null;

  const steps = [
    { // 0 hook
      html: () => `<h1 class="serif hl">${hl("Freeze up the second the *camera* comes out?")}</h1>
        <div class="hero">${live(byId["wind-in-hair"], "width:100%;height:100%;display:block")}<span class="pill">✦ Your pose coach</span></div>`,
      cta: "Show me how",
    },
    { // 1 all in one
      html: () => `<h1 class="serif hl">${hl("Everything for the shot. *One app.*")}</h1>
        <div class="phone">${live(byId["hair-touch"], "width:100%;height:100%;display:block;border-radius:31px")}<div class="ring">92%</div>
          <span class="float f1">✦ Pose guide</span><span class="float f2">⚡ Auto shutter</span><span class="float f3">💡 Screen light</span></div>`,
    },
    { // 2 mood
      html: () => `<h1 class="serif hl">${hl("How do you feel *in photos*?")}</h1><p class="muted small">Be honest — it shapes your plan.</p>
        <div class="tiles">${MOODS.map(([e, t, s], k) => `<button class="tile ${OB.mood === k ? "on" : ""}" data-ob="mood:${k}"><span class="emo">${e}</span><b>${t}</b><span class="muted small">${s}</span></button>`).join("")}</div>`,
      ok: () => OB.mood !== null,
    },
    { // 3 social proof
      html: () => `<h1 class="serif hl">${hl("Good shots already? Let's make them *great*.")}</h1>
        <div class="fan">${["easy-lean", "summit", "hair-touch", "wind-in-hair", "neon-glow"].map((id, k) => `<img src="${art(byId[id])}" style="--r:${(k - 2) * 9}deg;--x:${(k - 2) * 58}px;--z:${k === 2 ? 3 : k % 2 ? 2 : 1}">`).join("")}</div>
        <div style="text-align:center"><div class="serif" style="font-size:44px;font-weight:700">${POSES.length}</div><div class="muted small">poses for solo, couples and friends — and growing</div></div>`,
    },
    { // 4 hardest part
      html: () => `<h1 class="serif hl">${hl("What's the *hardest* part?")}</h1><p class="muted small">Pick all that apply.</p>
        <div class="bubbles">${HARD.map(([e, t], k) => `<button class="bubble b${k} ${OB.hard.includes(k) ? "on" : ""}" data-ob="hard:${k}"><span class="emo">${e}</span>${t}</button>`).join("")}</div>`,
      ok: () => OB.hard.length > 0,
    },
    { // 5 next moment
      html: () => `<h1 class="serif hl">${hl("What's your next *photo moment*?")}</h1><p class="muted small">Swipe and pick one.</p>
        <div class="carousel">${MOMENTS.map(([k, t, s, pid]) => `<button class="moment ${OB.moment === k ? "on" : ""}" data-ob="moment:${k}"><img src="${art(byId[pid])}"><div><b>${t}</b><span>${s}</span></div></button>`).join("")}</div>`,
      ok: () => OB.moment !== null,
    },
    { // 6 who takes photos
      html: () => `<h1 class="serif hl">${hl("Who usually *takes* your photos?")}</h1>
        <div class="polaroids">${WHO.map(([g, t, s, pid], k) => `<button class="polaroid p${k} ${OB.who === k ? "on" : ""}" data-ob="who:${k}"><img src="${art(byId[pid])}"><b>${t}</b><span class="muted small">${s}</span></button>`).join("")}</div>`,
      ok: () => OB.who !== null,
    },
    { // 7 name
      html: () => `<div class="hero small">${live(byId["summit"], "width:100%;height:100%;display:block")}<span class="pill">Hi there 👋</span></div>
        <h1 class="serif hl" style="text-align:center">${hl("What should we *call* you?")}</h1>
        <input type="text" id="obname" value="${esc(OB.name)}" placeholder="Your first name" autocomplete="given-name" style="text-align:center;font-size:20px">
        <p class="muted small" style="text-align:center">We use it only to personalise your plan.</p>`,
      cta: "Continue", skip: true,
      before: () => { OB.name = ($("#obname")?.value || "").trim(); },
    },
    { // 8 theme
      html: () => `<h1 class="serif hl">${hl("Pick your *look*")}</h1><p class="muted small">You can change it any time in Profile.</p>
        <div class="themepick">${[["linen", "Linen", "#F6F1EA", "#C2643B", "#1E1B18"], ["midnight", "Midnight", "#101114", "#E9A15B", "#F3F1EE"], ["blush", "Blush", "#F8EDEE", "#B9576D", "#2A1D20"], ["sage", "Sage", "#EEF1EA", "#4F7A5A", "#1C2219"]]
          .map(([k, n, bg, ac, tx]) => `<button class="${S.theme === k ? "on" : ""}" data-ob="theme:${k}"><div class="mini" style="background:${bg};color:${tx}"><i style="background:${ac}"></i><img src="${art(byId["easy-lean"])}"><u style="background:${tx}"></u><u style="background:${tx};width:40%"></u></div>${n}</button>`).join("")}</div>`,
    },
    { // 9 loves
      html: () => {
        const ids = ["hand-on-hip", "hair-touch", "over-shoulder", "sunset-reach", "coffee-moment", "mirror-classic", "neon-glow", "summit", "spin-out", "side-by-side", "walk-together", "line-up"];
        return `<h1 class="serif hl">${hl("Which poses do you *love* most?")}</h1><p class="muted small">Pick a few — they go straight into your plan.</p>
          <div class="lovegrid">${ids.map((id) => `<button class="${OB.loves.includes(id) ? "on" : ""}" data-ob="love:${id}"><img src="${art(byId[id])}"><span>${esc(byId[id].name)}</span></button>`).join("")}</div>`;
      },
      ok: () => OB.loves.length > 0, cta: () => OB.loves.length ? `Continue with ${OB.loves.length}` : "Pick at least one",
    },
    { // 10 building
      html: () => `<div class="build"><div class="bring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" stroke="var(--border)" stroke-width="6" fill="none"/><circle id="bprog" cx="60" cy="60" r="54" stroke="var(--accent)" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="339.3" stroke-dashoffset="339.3" transform="rotate(-90 60 60)"/></svg><img src="${art(byId[OB.loves[0] || "easy-lean"])}"></div>
        <div class="serif" style="font-size:34px;font-weight:700" id="bpct">0%</div><div class="serif hl" style="font-size:22px">${hl("Building your *pose plan*")}</div>
        <div class="checks">${["Matching poses to your moment", "Adapting tips for your photographer", "Tuning hints for your hardest part", "Picking your first shot"].map((t, k) => `<div class="chk" id="chk${k}"><span>${t}</span><i>✓</i></div>`).join("")}</div></div>`,
      auto: true,
    },
    { // 11 tour: see it there
      html: () => `<div class="eyebrow">YOUR TOOLS · 1/4</div><h1 class="serif hl">${hl("See the pose *there* first.")}</h1>
        <p class="muted small">Snap the empty spot. Kadra places the pose in it, so you know it works before you stand there.</p>
        <div class="tourpic" style="background:linear-gradient(#9DB8C9,#E8D9BD 70%,#CDB48E)"><img class="ghost" src="${ghost("summit")}"><span class="pill" style="bottom:12px;top:auto">The Trail · Solo</span></div>`,
    },
    { // 12 tour: line up
      html: () => `<div class="eyebrow">YOUR TOOLS · 2/4</div><h1 class="serif hl">${hl("Line up with the *guide*.")}</h1>
        <p class="muted small">A soft figure shows the pose. Your match score climbs as you get closer — at the top, Kadra takes the photo.</p>
        <div class="tourpic" style="background:linear-gradient(#5d6b73,#a49a8c)"><img class="ghost" src="${ghost("hair-touch")}"><div class="ring big" id="tring">0%</div><span class="pill hintpill" id="thint">Lift your chin slightly</span></div>`,
      enter: () => {
        let v = 0;
        timer = setInterval(() => {
          v = Math.min(100, v + 4);
          const r = $("#tring"); if (!r) return clearInterval(timer);
          r.textContent = v + "%"; r.classList.toggle("good", v >= 80);
          $("#thint").textContent = v < 40 ? "Lift your chin slightly" : v < 80 ? "Raise the highlighted arm a little" : "Perfect — hold it";
          if (v >= 100) clearInterval(timer);
        }, 90);
      },
    },
    { // 13 tour: light
      html: () => `<div class="eyebrow">YOUR TOOLS · 3/4</div><h1 class="serif hl">${hl("Your screen is the *light*.")}</h1>
        <p class="muted small">Selfie in a dark bar? The frame around the camera glows in six soft tones.</p>
        <div class="glowphone" id="gp"><div><img src="${art(byId["dinner-toast"])}"></div></div>
        <div class="lightdots">${["#FFFFFF", "#FFF4E2", "#FFDDAA", "#FFC9B2", "#FFC6D9", "#FFB06A"].map((c, k) => `<button style="background:${c}" data-ob="glow:${c}" class="${k === 2 ? "on" : ""}"></button>`).join("")}</div>`,
      enter: () => { $("#gp").style.setProperty("--glow", "#FFDDAA"); },
    },
    { // 14 tour: tones
      html: () => `<div class="eyebrow">YOUR TOOLS · 4/4</div><h1 class="serif hl">${hl("Finish with a *tone*.")}</h1>
        <p class="muted small">18 colour grades — from golden hour to ink — one tap after the shot.</p>
        <div class="tourpic" id="tonepic"><img id="toneimg" src="${art(byId["sunset-reach"])}" style="width:100%;height:100%;object-fit:cover"></div>
        <div class="tonerow" id="tonerow"></div>`,
      enter: () => {
        const src = document.createElement("canvas"), img = new Image();
        img.onload = () => {
          src.width = 150; src.height = 200; src.getContext("2d").drawImage(img, 0, 0, 150, 200);
          const picks = ["original", "golden", "film200", "rose", "ink", "bluehour"];
          $("#tonerow").innerHTML = picks.map((id) => { const t = TONES.find((x) => x.id === id); return `<button data-ob="tone:${id}" class="${id === "golden" ? "on" : ""}"><img src="${applyTone(src, t).toDataURL()}"><span>${t.name}</span></button>`; }).join("");
          const big = document.createElement("canvas"); big.width = 300; big.height = 400; big.getContext("2d").drawImage(img, 0, 0, 300, 400);
          window.__obTone = big;
          $("#toneimg").src = applyTone(big, TONES.find((x) => x.id === "golden")).toDataURL();
        };
        img.src = artNow(byId["sunset-reach"]);
      },
    },
    { // 15 plan ready
      html: () => {
        const first = firstShot(OB);
        const mom = MOMENTS.find((m) => m[0] === OB.moment);
        return `<div style="text-align:center"><span class="pill static">✦ Plan ready</span></div>
        <h1 class="serif hl" style="text-align:center">${hl(`${OB.name ? esc(OB.name) + ", your" : "Your"} *pose plan* is ready.`)}</h1>
        <div class="plan">
          <div><small>MOMENT</small><b>${mom ? mom[1] : "Anything"}</b></div>
          <div><small>POSES PICKED</small><b>${OB.loves.length + planPoses(OB).length}</b></div>
          <div><small>FOCUS</small><b>${OB.hard.map((k) => HARD[k][1]).slice(0, 2).join(" & ") || "All-round"}</b></div>
          <div><small>PHOTOGRAPHER</small><b>${WHO[OB.who ?? 0][1]}</b></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:18px"><b>Your first shot</b><span class="muted small">${FRAMING[first.framing].title}</span></div>
        <div class="firstshot"><img src="${art(first)}"><div><b class="serif" style="font-size:20px">${esc(first.name)}</b><span class="muted small">${esc(first.steps[0])}</span></div></div>`;
      },
      cta: "Start my first pose",
    },
    { // 16 camera permission
      html: () => `<div class="camperm">${live(firstShot(OB), "width:100%;height:100%;display:block")}</div>
        <h1 class="serif hl" style="text-align:center">${hl("Allow the *camera*")}</h1>
        <p class="muted small" style="text-align:center">Kadra needs it to place the guide and see your pose.</p>
        <div class="card" style="padding:6px 16px">
          <div class="perm"><span>🔒</span><div><b>Stays on your phone</b><span class="muted small">Your body is analysed on the device, nothing is uploaded.</span></div></div>
          <div class="perm"><span>🖼</span><div><b>Only what you save</b><span class="muted small">Photos go only where you choose to save them.</span></div></div>
          <div class="perm"><span>📲</span><div><b>Tip: add to Home Screen</b><span class="muted small">Safari → Share → Add to Home Screen, to open Kadra like an app.</span></div></div>
        </div>`,
      cta: "Allow camera",
    },
  ];

  const ghostCache = {};
  function ghost(id) {
    if (ghostCache[id]) return ghostCache[id];
    const c = document.createElement("canvas"); c.width = 300; c.height = 400;
    drawPose(c.getContext("2d"), byId[id], 300, 400, { fill: "#fff", fillAlpha: 0.55, outline: "#fff", outlineWidth: 2 });
    return (ghostCache[id] = c.toDataURL());
  }

  const draw = () => {
    clearInterval(timer);
    const st = steps[i];
    const cta = typeof st.cta === "function" ? st.cta() : st.cta || "Continue";
    const ok = !st.ok || st.ok();
    L.innerHTML = `<div class="overlay ob" id="ob">
      <div class="obtop"><button class="obback" data-obback ${i === 0 ? "style='visibility:hidden'" : ""}>‹</button><span class="serif" style="font-weight:600">Kadra</span><span style="width:32px"></span></div>
      <div class="obbar"><i style="width:${Math.round((i + 1) / steps.length * 100)}%"></i></div>
      <div class="obbody">${st.html()}</div></div>
      ${st.auto ? "" : `<div class="sticky">${st.skip ? `<button class="obskip" data-obskip>Skip</button>` : ""}<button class="btn ob-cta" data-obnext ${ok ? "" : "disabled"}>${cta} →</button></div>`}`;
    st.enter?.();
    if (st.auto) runBuild();
  };

  function runBuild() {
    let v = 0;
    timer = setInterval(() => {
      v += 2;
      const p = $("#bprog"); if (!p) return clearInterval(timer);
      p.style.strokeDashoffset = 339.3 * (1 - v / 100);
      $("#bpct").textContent = v + "%";
      for (let k = 0; k < 4; k++) $("#chk" + k)?.classList.toggle("done", v >= (k + 1) * 25);
      if (v >= 100) { clearInterval(timer); setTimeout(() => { i++; draw(); }, 600); }
    }, 60);
  }

  function finish() {
    clearInterval(timer);
    S.onboarded = true;
    S.name = OB.name;
    S.plan = { mood: OB.mood, hard: OB.hard, moment: OB.moment, who: OB.who, loves: OB.loves };
    save();
    L.onclick = null; L.innerHTML = "";
    render();
    openCamera(firstShot(OB));
  }

  L.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const d = b.dataset;
    if (d.obback !== undefined) { if (i > 0) { i--; if (steps[i].auto) i--; draw(); } return; }
    if (d.obskip !== undefined) { OB.name = ""; i++; draw(); return; }
    if (d.obnext !== undefined) {
      const st = steps[i];
      if (st.ok && !st.ok()) return;
      st.before?.();
      if (i === steps.length - 1) { finish(); return; }
      i++; draw(); return;
    }
    if (d.ob) {
      const [k, v] = d.ob.split(/:(.*)/s);
      if (k === "mood") OB.mood = +v;
      else if (k === "hard") { const n = +v; OB.hard = OB.hard.includes(n) ? OB.hard.filter((x) => x !== n) : [...OB.hard, n]; }
      else if (k === "moment") { OB.moment = v; b.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); }
      else if (k === "who") OB.who = +v;
      else if (k === "theme") { S.theme = v; save(); applyTheme(); }
      else if (k === "love") OB.loves = OB.loves.includes(v) ? OB.loves.filter((x) => x !== v) : [...OB.loves, v];
      else if (k === "glow") { $("#gp").style.setProperty("--glow", v); L.querySelectorAll("[data-ob^='glow']").forEach((x) => x.classList.toggle("on", x === b)); return; }
      else if (k === "tone") {
        const t = TONES.find((x) => x.id === v);
        if (window.__obTone) $("#toneimg").src = applyTone(window.__obTone, t).toDataURL();
        L.querySelectorAll("[data-ob^='tone']").forEach((x) => x.classList.toggle("on", x === b)); return;
      }
      const scroller = $(".carousel");
      const sx = scroller ? scroller.scrollLeft : 0;
      draw();
      if (scroller) $(".carousel").scrollLeft = sx;
    }
  };
  draw();
}

/** Poses that fit the user's plan (moment + photographer). */
function planPoses(plan) {
  if (!plan) return [];
  const who = plan.who != null ? WHO[plan.who][0] : null;
  return POSES.filter((p) => (!plan.moment || p.spots.includes(plan.moment) || (plan.moment === "travel" && p.spots.includes("beach")))
    && (!who || p.group === who)).filter((p) => !(plan.loves || []).includes(p.id)).slice(0, 12);
}

function firstShot(plan) {
  const who = plan?.who != null ? WHO[plan.who][0] : "solo";
  const loved = (plan?.loves || []).map((id) => byId[id]).find((p) => p.group === who && p.difficulty === 1);
  return loved || planPoses(plan).find((p) => p.difficulty === 1) || byId["hand-on-hip"];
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
  ctx.globalAlpha = C.score >= S.sens ? 0.22 : 0.45;
  ctx.drawImage(figureLayer(C.pose, cv.width, cv.height, true), 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalAlpha = C.score >= S.sens ? 0.5 : 1;
  drawPose(ctx, C.pose, cv.width, cv.height, { highlight: C.highlight, outlineWidth: 2.5 * dpr, fillAlpha: 0 });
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
  drawGroundShadow(ctx, SP.pose, W, H);
  ctx.drawImage(figureLayer(SP.pose, W, H), 0, 0);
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
  const b = e.target.closest("button, img[data-camPose], img[data-spotpose], img[data-open]");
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
  else if (d.view !== undefined) { const cv = $("#detail canvas[data-turn]"); if (cv) cv.dataset.target = d.view; b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); $(".dhint")?.classList.add("gone"); }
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

async function boot() {
  applyTheme();
  $("#main").innerHTML = `<div style="height:70vh;display:grid;place-items:center;text-align:center" class="muted"><div><div class="serif" style="font-size:30px;color:var(--text)">Kadra</div>Loading poses…</div></div>`;
  const three = import("./render3d.js?v=14").then((m) => { R3 = m; }).catch((err) => console.warn("3D unavailable:", err));
  const photos = Promise.all(Object.entries(PHOTOS).map(async ([k, ids]) => { BG[k] = await Promise.all(ids.map((id) => loadImg(photoUrl(id)))); }));
  const all = Promise.all([three, photos]).then(() => { assetsReady = true; });
  await Promise.race([all, new Promise((r) => setTimeout(r, 7000))]);
  const late = !assetsReady;
  render();
  if (!S.onboarded || !S.plan) onboarding();
  if (late) all.then(() => { for (const k in artCache) delete artCache[k]; figCache.clear(); if (!$("#cam") && !$("#layer").innerHTML) render(); });
}
boot();
