/* =====================================================================
   5. APLICACIÓN · imagen, escenario, bucle perfecto y bucle principal
   ===================================================================== */
const world = new World();
let renderer = null;
const stage = $('#stage'), wrap = $('#wrap'), ovc = $('#ov'), octx = ovc.getContext('2d');
let glc = $('#gl');
const view = { cssW: 0, cssH: 0, dpr: 1, s: 1, zoom: 1, panX: 0, panY: 0, baseW: 1, baseH: 1, pad: 20, ah: 1 };   // s = píxeles CSS por unidad de simulación
let physDirty = true;
const markPhys = () => { physDirty = true; Loop.stale = true; };

/* ---------- utilidades de UI mínimas (usadas por todo el código) ---------- */
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
let toastTimer = 0;
function toast(msg, kind = '') {
  const t = $('#toast'); t.textContent = msg; t.className = 'show ' + kind;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', kind === 'err' ? 4800 : 2600);
}
function askDialog(title, msg, buttons) {
  return new Promise(res => {
    const d = $('#dlg'); $('#dlgT').textContent = title; $('#dlgP').textContent = msg;
    const b = $('#dlgB'); b.innerHTML = '';
    buttons.forEach(([label, val, cls]) => b.append(el('button', { class: 'btn ' + (cls || ''), onclick: () => { d.close(); res(val); } }, label)));
    d.addEventListener('close', () => res(null), { once: true });
    d.showModal();
  });
}
const askConfirm = (title, msg, ok = 'Continuar') => askDialog(title, msg, [['Cancelar', false], [ok, true, 'primary']]).then(v => !!v);

/* ---------- imagen ---------- */
function detectAlpha(cv) {
  const k = Math.min(1, 160 / Math.max(cv.width, cv.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(cv.width * k)); c.height = Math.max(1, Math.round(cv.height * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

/** Instala una imagen (canvas/ImageBitmap/Image) como escenario nuevo. */
function setImageSource(source, meta = {}) {
  const nw = source.naturalWidth || source.width, nh = source.naturalHeight || source.height;
  const k = Math.min(1, 2048 / Math.max(nw, nh));
  const work = document.createElement('canvas');
  work.width = Math.max(1, Math.round(nw * k)); work.height = Math.max(1, Math.round(nh * k));
  const g = work.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, work.width, work.height);
  const kk = SIM / Math.max(nw, nh);
  S.img = { work, w: nw * kk, h: nh * kk, nw, nh, hasAlpha: detectAlpha(work), name: meta.name || 'imagen', file: meta.file || null, src: meta.src || null, sample: !!meta.sample };
  S.set.expTransparent = S.img.hasAlpha;
  view.zoom = 1; view.panX = view.panY = 0;
  document.body.classList.add('hasimg');
  rebuildWorld();
  renderer.setImage(work);
  layout();
}
function rebuildWorld() {
  world.init(S.img.w, S.img.h, S.set.meshN);
  world.warm = false;
  renderer.setMesh(world);
  loopBuf = new Float32Array(world.count * 2);
  invalidateLoop(true);
  markPhys();
}

function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
function loadImageEl(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('img')); im.src = src; });
}
async function loadImageFile(file) {
  if (!file) return;
  const okType = /^image\/(png|jpe?g|webp|gif|avif|bmp)/i.test(file.type) || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name);
  if (!okType) { toast('Formato no compatible' + (/hei[cf]/i.test(file.type + file.name) ? ' (HEIC/HEIF: conviértela a JPG o PNG)' : '') + '. Usa PNG, JPG o WEBP.', 'err'); return; }
  if (S.zones.length && !(await askConfirm('Cargar imagen nueva', 'Se quitarán las zonas actuales para empezar con la imagen nueva (guarda el proyecto antes si quieres conservarlas).'))) return;
  try {
    const url = URL.createObjectURL(file);
    let im; try { im = await loadImageEl(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
    S.zones = []; S.selId = null;
    setImageSource(im, { name: file.name, file });
    histInit(); refreshAll();
    toast('Imagen cargada · se procesa solo en tu dispositivo', 'ok');
  } catch (e) {
    console.error(e);
    toast('No se pudo cargar la imagen: ' + (e && e.message === 'img' ? 'el navegador no pudo decodificarla (¿archivo dañado o formato no soportado?)' : (e && e.message) || e), 'err');
  }
}
async function loadSample(askFirst = false) {
  if (askFirst && S.zones.length && !(await askConfirm('Cargar el ejemplo', 'Se reemplazarán la imagen y las zonas actuales.'))) return;
  setImageSource(makeSampleCanvas(), { name: 'ejemplo', sample: true });
  sampleZones(); histInit(); refreshAll();
}

/* ---------- imagen de ejemplo (dibujada por código) ---------- */
function makeSampleCanvas() {
  const W = 1000, H = 800, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round';
  const circ = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // fondo
  let gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#ffe4ef'); gr.addColorStop(.55, '#e6e2ff'); gr.addColorStop(1, '#cdeaff');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  [[130, 140, 110, '#ffffff66'], [900, 650, 170, '#ffffff55'], [80, 640, 80, '#ff9ec455'], [940, 80, 60, '#a5b4fc77'], [250, 70, 30, '#ffffff77'], [700, 90, 22, '#ffffff77']]
    .forEach(([x, y, r, col]) => { g.fillStyle = col; circ(x, y, r); g.fill(); });
  // cuerda y globo
  g.strokeStyle = '#6b5b8a'; g.lineWidth = 4; g.beginPath(); g.moveTo(870, 332); g.bezierCurveTo(850, 430, 900, 540, 745, 695); g.stroke();
  gr = g.createRadialGradient(840, 195, 8, 870, 235, 115); gr.addColorStop(0, '#ffc2d4'); gr.addColorStop(.5, '#ff5f8f'); gr.addColorStop(1, '#d42a62');
  g.fillStyle = gr; g.beginPath(); g.ellipse(870, 235, 72, 92, 0, 0, TAU); g.fill();
  g.fillStyle = '#d42a62'; g.beginPath(); g.moveTo(870, 326); g.lineTo(857, 346); g.lineTo(883, 346); g.closePath(); g.fill();
  g.fillStyle = '#ffffff99'; g.beginPath(); g.ellipse(842, 192, 12, 25, -.5, 0, TAU); g.fill();
  // cuerpo
  gr = g.createLinearGradient(0, 640, 0, 800); gr.addColorStop(0, '#7de0cf'); gr.addColorStop(1, '#3fb0a0');
  g.fillStyle = gr; rr(250, 645, 500, 240, 100); g.fill();
  g.fillStyle = '#ffffff55'; g.beginPath(); g.ellipse(500, 650, 110, 26, 0, 0, TAU); g.fill();
  g.fillStyle = '#ff6f9c'; g.beginPath();   // corazón
  g.moveTo(500, 790); g.bezierCurveTo(430, 740, 440, 700, 475, 704); g.bezierCurveTo(490, 706, 498, 716, 500, 724);
  g.bezierCurveTo(502, 716, 510, 706, 525, 704); g.bezierCurveTo(560, 700, 570, 740, 500, 790); g.fill();
  g.fillStyle = '#ffd1b5'; circ(742, 696, 26); g.fill();    // mano
  // orejas
  g.fillStyle = '#ffc7a3'; circ(315, 460, 38); g.fill(); circ(685, 460, 38); g.fill();
  g.fillStyle = '#ff9db8'; circ(317, 460, 19); g.fill(); circ(683, 460, 19); g.fill();
  // mechones de pelo
  const cols = ['#8b5cf6', '#a78bfa', '#c084fc', '#7c3aed', '#d946ef', '#6d28d9', '#a855f7'];
  const strands = [
    [430, 320, 385, 250, 300, 235, 220, 165], [460, 300, 440, 215, 380, 150, 335, 62], [500, 295, 520, 200, 470, 120, 520, 38],
    [540, 300, 575, 215, 630, 170, 675, 72], [570, 320, 620, 262, 680, 250, 730, 180], [400, 345, 340, 305, 250, 305, 185, 255],
    [600, 345, 655, 310, 715, 305, 765, 272]
  ];
  strands.forEach((s, i) => {
    g.strokeStyle = cols[i % cols.length]; g.lineWidth = 38;
    g.beginPath(); g.moveTo(s[0], s[1]); g.bezierCurveTo(s[2], s[3], s[4], s[5], s[6], s[7]); g.stroke();
    g.strokeStyle = '#ffffff40'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(s[0] - 6, s[1] - 4); g.bezierCurveTo(s[2] - 6, s[3] - 4, s[4] - 6, s[5] - 4, s[6] - 6, s[7] - 4); g.stroke();
    g.fillStyle = cols[(i + 3) % cols.length]; circ(s[6], s[7], 24); g.fill();
    g.fillStyle = '#ffffff55'; circ(s[6] - 7, s[7] - 8, 7); g.fill();
  });
  // cara
  gr = g.createRadialGradient(450, 390, 20, 500, 455, 215); gr.addColorStop(0, '#ffeade'); gr.addColorStop(1, '#ffc4a0');
  g.fillStyle = gr; circ(500, 455, 188); g.fill();
  // flequillo (recortado al círculo de la cara)
  g.save(); circ(500, 455, 188); g.clip();
  gr = g.createLinearGradient(0, 260, 0, 390); gr.addColorStop(0, '#9b6bff'); gr.addColorStop(1, '#7c3aed');
  g.fillStyle = gr; g.beginPath(); g.moveTo(290, 240); g.lineTo(710, 240); g.lineTo(710, 400);
  g.bezierCurveTo(650, 340, 600, 400, 545, 345); g.bezierCurveTo(500, 310, 450, 395, 405, 350); g.bezierCurveTo(360, 320, 330, 385, 290, 400); g.closePath(); g.fill();
  g.restore();
  // rasgos
  g.fillStyle = '#ff5f8f55'; g.beginPath(); g.ellipse(400, 515, 34, 20, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(600, 515, 34, 20, 0, 0, TAU); g.fill();
  g.fillStyle = '#2d2540'; g.beginPath(); g.ellipse(432, 455, 17, 24, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(568, 455, 17, 24, 0, 0, TAU); g.fill();
  g.fillStyle = '#fff'; circ(438, 446, 6.5); g.fill(); circ(574, 446, 6.5); g.fill(); circ(428, 466, 3); g.fill(); circ(564, 466, 3); g.fill();
  g.strokeStyle = '#8a3550'; g.lineWidth = 7; g.beginPath(); g.arc(500, 505, 42, .18 * Math.PI, .82 * Math.PI); g.stroke();
  g.fillStyle = '#e9a587'; g.beginPath(); g.ellipse(500, 488, 6, 4, 0, 0, TAU); g.fill();
  return c;
}
function sampleZones() {
  S.newType = 'free';
  const z1 = newZone('ellipse', { name: 'Pelo', cx: 478, cy: 150, w: 660, h: 360, feather: 44 }); applyPreset(z1, 'viento'); z1.ex.pivot = [0, 0.5];
  const z2 = newZone('ellipse', { name: 'Cara (ancla)', type: 'anchor', cx: 500, cy: 455, w: 470, h: 440, feather: 36 });
  const z3 = newZone('rect', { name: 'Globo', cx: 880, cy: 420, w: 200, h: 560, feather: 30 }); applyPreset(z3, 'pendulo'); z3.ex.pivot = [-0.675, 0.5]; z3.ex.amp = 18; z3.ex.period = 2;
  const z4 = newZone('rect', { name: 'Cuerpo', cx: 500, cy: 745, w: 560, h: 200, feather: 44 }); applyPreset(z4, 'respiracion');
  S.zones = [z1, z2, z3, z4]; S.selId = z1.id;
}

/* ---------- maquetación del lienzo ---------- */
let lastPW = 0, lastPH = 0, layoutQ = 0;
function layoutSoon() { if (!layoutQ) layoutQ = requestAnimationFrame(() => { layoutQ = 0; layout(); }); }   // agrupa varios eventos (rueda, arrastre) en un solo layout por fotograma
function layout() {
  if (!S.img || !renderer) return;
  const r = stage.getBoundingClientRect(), pad = S.set.preview ? 12 : 20, reserve = S.set.preview ? 0 : 36;   // reserva para la pista de ayuda
  const aw = Math.max(60, r.width - pad * 2), ah = Math.max(60, r.height - pad * 2 - reserve);
  const asp = S.img.w / S.img.h;
  let bw = aw, bh = aw / asp; if (bh > ah) { bh = ah; bw = ah * asp; }
  bw = Math.floor(bw); bh = Math.floor(bh);
  Object.assign(view, { baseW: bw, baseH: bh, pad, ah });
  const z = view.zoom, cw = Math.round(bw * z), ch = Math.round(bh * z);
  const cl = (r.width - cw) / 2, ct = pad + (ah - ch) / 2;
  if (z <= 1.0001) { view.panX = view.panY = 0; }
  else {   // la imagen nunca puede salirse del todo de la vista
    const m = 80;
    view.panX = clamp(view.panX, m - cw - cl, r.width - m - cl); view.panY = clamp(view.panY, m - ch - ct, r.height - m - ct);
  }
  Object.assign(wrap.style, { width: cw + 'px', height: ch + 'px', left: Math.round(cl + view.panX) + 'px', top: Math.round(ct + view.panY) + 'px' });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let pw = cw * dpr, ph = ch * dpr; const kc = Math.min(1, 2048 / Math.max(pw, ph)); pw = Math.max(1, Math.round(pw * kc)); ph = Math.max(1, Math.round(ph * kc));
  view.cssW = cw; view.cssH = ch; view.dpr = pw / cw; view.s = cw / S.img.w;
  if (pw !== lastPW || ph !== lastPH) { lastPW = pw; lastPH = ph; renderer.resize(pw, ph); ovc.width = pw; ovc.height = ph; }   // redimensionar el lienzo es caro: solo si cambia
  updateZoomUI();
}
/** Cambia el zoom manteniendo fijo el punto de la imagen que está bajo (cx, cy) en pantalla. */
function zoomAt(nz, cx, cy) {
  if (!S.img) return;
  nz = clamp(nz, 1, 16);
  const r = stage.getBoundingClientRect();
  const ow = view.baseW * view.zoom, oh = view.baseH * view.zoom;   // se calcula desde el estado, no desde el DOM (aún sin actualizar)
  const ol = r.left + (r.width - ow) / 2 + view.panX, ot = r.top + view.pad + (view.ah - oh) / 2 + view.panY;
  const u = (cx - ol) / ow, v = (cy - ot) / oh;
  view.zoom = nz;
  const cw = view.baseW * nz, ch = view.baseH * nz, cl = (r.width - cw) / 2, ct = view.pad + (view.ah - ch) / 2;
  view.panX = (cx - r.left - u * cw) - cl; view.panY = (cy - r.top - v * ch) - ct;
  layoutSoon();
}
function zoomCenter(f) { const r = stage.getBoundingClientRect(); zoomAt(view.zoom * f, r.left + r.width / 2, r.top + r.height / 2); }
function zoomFit() { view.zoom = 1; view.panX = view.panY = 0; layout(); }
function updateZoomUI() { const e = $('#zoomVal'); if (e) e.textContent = Math.round(view.zoom * 100) + '%'; }
function toSim(e) {
  const r = ovc.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * S.img.w, y: (e.clientY - r.top) / r.height * S.img.h };
}

/* =====================================================================
   BUCLE PERFECTO
   Se simula con los excitadores periódicos (cada período = T / n ciclos)
   durante varios bucles de calentamiento hasta que el movimiento es
   periódico; después se graba un bucle completo a 60 fotogramas "maestros".
   El residuo que quede entre el último y el primer fotograma se reparte con
   una rampa suave (smoothstep) para que el cierre sea exacto.
   ===================================================================== */
const Loop = { valid: false, stale: true, baking: false, token: 0, N: 0, T: 4, frames: null, actIdx: null, nAct: 0, count: 0, residual: 0 };
let loopBuf = null, bakeTimer = 0;

function invalidateLoop(clear) {
  cancelBake();
  Loop.stale = true;
  if (clear) { Loop.valid = false; Loop.frames = null; }
}
function cancelBake() { Loop.token++; clearTimeout(bakeTimer); Loop.baking = false; setBakeUI(null); }
function scheduleBake(delay = 450) {
  clearTimeout(bakeTimer); Loop.stale = true;
  bakeTimer = setTimeout(() => { bakeLoop().catch(console.error); }, delay);
}
function setBakeUI(pct, text) {
  const b = $('#bakebar');
  if (pct == null) { b.hidden = true; return; }
  b.hidden = false; $('#bakeText').textContent = text || 'Calculando bucle…'; $('#bakebar .bar i').style.width = (pct * 100).toFixed(0) + '%';
}
const maxAbsDiff = (a, b) => { let m = 0; for (let k = 0; k < a.length; k++) { const d = Math.abs(a[k] - b[k]); if (d > m) m = d; } return m; };

async function bakeLoop(opts = {}) {
  if (!S.img) return false;
  clearTimeout(bakeTimer);
  const token = ++Loop.token; Loop.baking = true;
  const onProg = opts.onProgress || ((p, t) => setBakeUI(p, t));
  if (physDirty) { world.rebuild(S.zones, S.set); physDirty = false; }
  const T = snapDur(S.set.loopDur), N = Math.round(T * MASTER_FPS), perLoop = N * 2;
  const minLoops = world.warm ? 1 : 2, maxLoops = Math.max(minLoops, S.set.warm), tol = 0.2;
  world.exciteOn = true; world.endGrab();
  if (!world.warm) world.reset();
  world.t = 0;
  const len = world.count * 2, a0 = new Float32Array(len), a1 = new Float32Array(len);
  const total = (maxLoops + 1) * perLoop; let done = 0, lastYield = performance.now();
  const run = async n => {
    for (let i = 0; i < n; i++) {
      world.step(); done++;
      if ((i & 7) === 7 && performance.now() - lastYield > 22) {
        onProg(Math.min(0.98, done / total), `Calculando bucle… ${Math.round(Math.min(0.98, done / total) * 100)}%`);
        await nextTick(); lastYield = performance.now();
        if (Loop.token !== token) return false;
      }
    }
    return true;
  };
  // 1) calentamiento hasta régimen periódico
  let residual = Infinity;
  for (let L = 0; L < maxLoops; L++) {
    world.fillDisplay(1, a0, true);
    if (!(await run(perLoop))) return false;
    world.fillDisplay(1, a1, true);
    residual = maxAbsDiff(a0, a1);
    if (L + 1 >= minLoops && residual < tol) break;
    // si ya vamos muy sobrados de tiempo estimado, avanzar el total para que la barra no se quede corta
    done = Math.min(done, total - perLoop * 1.0);
  }
  // 2) grabar un bucle (solo nodos activos)
  const nAct = world.nAct, actIdx = Int32Array.from(world.act.subarray(0, nAct)), fl = nAct * 2;
  const frames = new Float32Array(N * fl), snap = new Float32Array(len);
  const grabFrame = (dst, off) => { world.fillDisplay(1, snap, false); for (let q = 0; q < nAct; q++) { const i = actIdx[q]; frames[off + 2 * q] = snap[2 * i]; frames[off + 2 * q + 1] = snap[2 * i + 1]; } };
  world.disp.set(world.restDisp);
  for (let j = 0; j < N; j++) {
    grabFrame(null, j * fl);
    world.step(); world.step(); done += 2;
    if ((j & 7) === 7 && performance.now() - lastYield > 22) {
      onProg(Math.min(0.99, done / total), 'Grabando bucle…'); await nextTick(); lastYield = performance.now();
      if (Loop.token !== token) return false;
    }
  }
  // 3) cierre exacto: reparte (último estado − primer fotograma) con una rampa suave
  world.fillDisplay(1, snap, false);
  const D = new Float32Array(fl); let maxD = 0;
  for (let q = 0; q < nAct; q++) {
    const i = actIdx[q];
    D[2 * q] = snap[2 * i] - frames[2 * q]; D[2 * q + 1] = snap[2 * i + 1] - frames[2 * q + 1];
    maxD = Math.max(maxD, Math.abs(D[2 * q]), Math.abs(D[2 * q + 1]));
  }
  for (let j = 1; j < N; j++) {
    const u = j / N, s = u * u * (3 - 2 * u), off = j * fl;
    for (let k = 0; k < fl; k++) frames[off + k] -= D[k] * s;
  }
  Object.assign(Loop, { valid: true, stale: false, baking: false, N, T, frames, actIdx, nAct, count: world.count, residual: maxD });
  world.warm = true; world.t = 0;
  setBakeUI(null);
  if (!opts.silent) {
    const any = S.zones.some(z => z.type === 'free' && z.ex.type !== 'none' && z.ex.amp > 0);
    if (!any) toast('Ninguna zona tiene excitador: activa uno (Forma de onda ≠ Ninguno) para animar el bucle.');
    else if (maxD > 3) toast('El movimiento aún no es del todo periódico; sube la amortiguación o los ciclos de calentamiento.');
  }
  return true;
}
async function ensureLoop(onProgress) {
  if (Loop.valid && !Loop.stale && !physDirty && Loop.count === world.count) return true;
  cancelBake();
  return bakeLoop({ onProgress, silent: true });
}
/** Posiciones de la malla (todas las del bucle) en el instante t, interpolando entre fotogramas maestros. */
function loopFrame(t, out) {
  const L = Loop, f = (((t % L.T) + L.T) % L.T) / L.T * L.N, i0 = Math.floor(f) % L.N, i1 = (i0 + 1) % L.N, a = f - Math.floor(f);
  const fl = L.nAct * 2, o0 = i0 * fl, o1 = i1 * fl, fr = L.frames, idx = L.actIdx;
  out.set(world.restDisp);
  for (let q = 0; q < L.nAct; q++) {
    const i = idx[q];
    out[2 * i] = fr[o0 + 2 * q] * (1 - a) + fr[o1 + 2 * q] * a;
    out[2 * i + 1] = fr[o0 + 2 * q + 1] * (1 - a) + fr[o1 + 2 * q + 1] * a;
  }
  return out;
}

/* =====================================================================
   BUCLE PRINCIPAL · paso fijo con acumulador
   ===================================================================== */
let lastNow = performance.now(), acc = 0, fpsEMA = 60, physMs = 0, lastPos = null, uiTick = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dtR = Math.min(0.1, Math.max(0, (now - lastNow) / 1000)); lastNow = now;
  fpsEMA = lerp(fpsEMA, 1 / Math.max(dtR, 1e-3), 0.05);
  if (!S.img || !renderer) return;

  if (physDirty) {
    if (Loop.baking) cancelBake();
    world.rebuild(S.zones, S.set); physDirty = false;
    if (S.mode === 'loop') scheduleBake();
  }
  let pos;
  if (S.mode === 'live') {
    if (Loop.baking) pos = lastPos || world.restDisp;                 // la malla está ocupada calculando el bucle (exportación)
    else {
      world.exciteOn = S.set.exciters;
      if (S.playing) {
        applyPointers();
        acc += dtR * S.speed;
        let n = 0; const t0 = performance.now();
        while (acc >= DT && n < 8) { world.step(); acc -= DT; n++; }
        if (acc >= DT) acc = 0;
        if (n) physMs = lerp(physMs, (performance.now() - t0) / n, 0.1);
        world.fillDisplay(acc / DT);
      } else world.fillDisplay(1);
      pos = world.disp;
    }
  } else {
    if (Loop.valid && Loop.count === world.count) {
      if (S.playing) S.playhead = (S.playhead + dtR * S.speed) % Loop.T;
      pos = loopFrame(S.playhead, loopBuf);
    } else pos = world.restDisp;
  }
  lastPos = pos;
  renderer.draw(pos);
  drawOverlay(pos);
  if (now - uiTick > 90) { uiTick = now; updateTransportUI(); }
}
function updateTransportUI() {
  const rng = $('#rngTime'), tt = $('#timeText');
  if (S.mode === 'loop') {
    const T = Loop.valid ? Loop.T : snapDur(S.set.loopDur);
    if (document.activeElement !== rng) rng.value = Math.round(S.playhead / T * 1000);
    tt.textContent = S.playhead.toFixed(2) + ' / ' + T.toFixed(2) + ' s';
  } else tt.textContent = world.t.toFixed(1) + ' s';
  if (S.set.showStats) $('#stats').textContent = `${fpsEMA.toFixed(0)} fps · física ${physMs.toFixed(2)} ms/paso\nnodos ${world.count} · libres ${world.nAct} · aristas ${world.nE} · celdas ${world.nC}\nrender: ${renderer.kind}`;
}
