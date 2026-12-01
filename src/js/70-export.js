/* =====================================================================
   7. EXPORTACIÓN · GIF (gif.js desde CDN), WebM/MP4 (MediaRecorder),
      secuencia PNG en ZIP (escritor ZIP propio), captura PNG, proyecto JSON
   ===================================================================== */
let exportBusy = false, busyCancel = false;
const baseName = () => ((S.img && S.img.name) || 'jiggle').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_') + '-jiggle';
function downloadBlob(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name, style: 'display:none' });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
function busyShow(title) {
  busyCancel = false; $('#busyT').textContent = title; $('#busyP').textContent = ''; $('#busyBar').style.width = '0%';
  const d = $('#busy'); if (!d.open) d.showModal();
}
function busySet(p, t) { $('#busyBar').style.width = (clamp(p, 0, 1) * 100).toFixed(0) + '%'; if (t != null) $('#busyP').textContent = t; }
function busyHide() { const d = $('#busy'); if (d.open) d.close(); }
function bindBusy() {
  $('#busyCancel').onclick = () => { busyCancel = true; cancelBake(); };
  $('#busy').addEventListener('cancel', () => { busyCancel = true; cancelBake(); });
}
const CANCEL = 'cancel';
const chkCancel = () => { if (busyCancel) throw CANCEL; };

/* ---------- exportador: un renderer aparte con el tamaño de salida ---------- */
function prescale(src, target) {
  const m = Math.max(src.width, src.height);
  if (m <= target * 1.5) return src;
  const k = target * 1.25 / m, c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); return c;
}
function makeExporter(maxSide) {
  const side = Math.min(maxSide, Math.max(S.img.nw, S.img.nh)), asp = S.img.w / S.img.h;
  let W = asp >= 1 ? side : Math.round(side * asp), H = asp >= 1 ? Math.round(side / asp) : side;
  W = Math.max(2, W & ~1); H = Math.max(2, H & ~1);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const r = createRenderer(cv, { preserve: true });
  r.setImage(prescale(S.img.work, Math.max(W, H))); r.setMesh(world); r.resize(W, H);
  const comp = document.createElement('canvas'); comp.width = W; comp.height = H;
  const g = comp.getContext('2d', { willReadFrequently: true });
  return {
    r, W, H, comp, g, buf: new Float32Array(world.count * 2),
    /** Dibuja la malla `pos` y la compone sobre `bg` (o transparente si bg == null). */
    render(pos, bg) {
      r.draw(pos);
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (bg) { g.globalCompositeOperation = 'source-over'; g.fillStyle = bg; g.fillRect(0, 0, W, H); } else g.clearRect(0, 0, W, H);
      g.drawImage(r.canvas, 0, 0);
      return comp;
    },
    atTime(t, bg) { loopFrame(t, this.buf); return this.render(this.buf, bg); },
    destroy() { r.destroy(); }
  };
}
const wantTransparent = () => !!S.set.expTransparent;
const toBlob = (cv, type = 'image/png') => new Promise(res => cv.toBlob(res, type));

/* ---------- PNG de un fotograma ---------- */
async function doScreenshot() {
  if (!S.img || !lastPos) return;
  let ex;
  try {
    ex = makeExporter(S.set.expSize);
    const cv = ex.render(lastPos, wantTransparent() ? null : S.set.expBg);
    downloadBlob(await toBlob(cv), baseName() + '.png');
    toast('Captura guardada', 'ok');
  } catch (e) { console.error(e); toast('No se pudo crear la captura: ' + e.message, 'err'); }
  finally { ex && ex.destroy(); }
}

/* ---------- exportar bucle ---------- */
async function doExport() {
  if (!S.img || exportBusy) return;
  exportBusy = true; busyShow('Preparando el bucle…');
  const liveBefore = S.mode === 'live';
  try {
    if (!(await ensureLoop((p, t) => busySet(p * 0.35, t)))) throw CANCEL;
    chkCancel();
    const f = S.set.expFormat;
    if (f === 'gif') await exportGIF();
    else if (f === 'png') await exportPNGZip();
    else await exportVideo(f);
  } catch (e) {
    if (e !== CANCEL) { console.error(e); toast('No se pudo exportar: ' + (e && e.message || e), 'err'); }
    else toast('Exportación cancelada');
  } finally {
    busyHide(); exportBusy = false;
    if (liveBefore && S.mode === 'live') { world.reset(); world.warm = false; acc = 0; }
  }
}

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script')); document.head.append(s); });
}
const GIF_SRCS = [
  ['https://cdnjs.cloudflare.com/ajax/libs/gif.js/0.2.0/gif.js', 'https://cdnjs.cloudflare.com/ajax/libs/gif.js/0.2.0/gif.worker.js'],
  ['https://cdn.jsdelivr.net/npm/gif.js@0.2.0/dist/gif.js', 'https://cdn.jsdelivr.net/npm/gif.js@0.2.0/dist/gif.worker.js']
];
let gifLib = null;
async function loadGifLib() {
  if (gifLib) return gifLib;
  for (const [js, worker] of GIF_SRCS) {
    try {
      if (!window.GIF) await loadScript(js);
      const blob = await (await fetch(worker)).blob();               // el worker debe ser del mismo origen → blob URL
      gifLib = { GIF: window.GIF, workerURL: URL.createObjectURL(blob) }; return gifLib;
    } catch (_) { /* probar el siguiente CDN */ }
  }
  throw new Error('no se pudo cargar la librería GIF (¿sin conexión?). Prueba WebM, MP4 o PNG.');
}
/** Color clave para la transparencia de 1 bit del GIF: el que menos aparece en la imagen. */
function pickKeyColor() {
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(S.img.work, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; let best = 0x00ff00, bc = 1e9;
  for (const k of [0x00ff00, 0xff00ff, 0x00ffff, 0xffff00, 0xff0000, 0x0000ff, 0xff8000, 0x8000ff]) {
    const kr = k >> 16 & 255, kg = k >> 8 & 255, kb = k & 255; let n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const a = d[i] - kr, b = d[i + 1] - kg, e = d[i + 2] - kb; if (a * a + b * b + e * e < 4000) n++; }
    if (n < bc) { bc = n; best = k; }
  }
  return best;
}
async function exportGIF() {
  busySet(0.35, 'Cargando librería GIF…');
  const lib = await loadGifLib(); chkCancel();
  const T = Loop.T, fps = Math.min(S.set.fps, 50), n = Math.max(2, Math.round(T * fps));
  const ex = makeExporter(S.set.expSize);
  const transparent = wantTransparent(), key = transparent ? pickKeyColor() : null;
  const gif = new lib.GIF({ workers: 2, quality: S.set.gifQuality, width: ex.W, height: ex.H, workerScript: lib.workerURL, repeat: 0, transparent: key, background: S.set.expBg });
  try {
    let prevCs = 0;
    for (let k = 0; k < n; k++) {
      chkCancel();
      const cv = ex.atTime(k * T / n, transparent ? null : S.set.expBg);
      const cs = Math.round((k + 1) * 100 * T / n), delay = Math.max(20, (cs - prevCs) * 10); prevCs = cs;
      if (transparent) {
        const id = ex.g.getImageData(0, 0, ex.W, ex.H), d = id.data, kr = key >> 16 & 255, kg = key >> 8 & 255, kb = key & 255;
        for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) { d[i] = kr; d[i + 1] = kg; d[i + 2] = kb; } d[i + 3] = 255; }
        gif.addFrame(id, { delay, dispose: 2 });
      } else gif.addFrame(cv.getContext('2d'), { copy: true, delay });
      if ((k & 3) === 3) { busySet(0.35 + 0.3 * k / n, `Preparando fotogramas… ${k + 1}/${n}`); await nextTick(); }
    }
    const blob = await new Promise((res, rej) => {
      gif.on('progress', p => { busySet(0.65 + 0.35 * p, 'Codificando GIF… ' + Math.round(p * 100) + '%'); if (busyCancel) { try { gif.abort(); } catch (_) {} rej(CANCEL); } });
      gif.on('finished', res); gif.on('abort', () => rej(CANCEL)); gif.render();
    });
    downloadBlob(blob, baseName() + '.gif'); toast(`GIF exportado (${(blob.size / 1048576).toFixed(1)} MB)`, 'ok');
  } finally { ex.destroy(); }
}

async function exportVideo(fmt) {
  const types = fmt === 'mp4' ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4'] : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error('este navegador no puede grabar ' + fmt.toUpperCase());
  const ex = makeExporter(S.set.expSize), fps = S.set.fps, total = Loop.T * S.set.expReps;
  const stream = ex.comp.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(Math.min(40e6, Math.max(2e6, ex.W * ex.H * fps * 0.18))) });
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(res => rec.onstop = res);
  try {
    busySet(0.4, 'Grabando… mantén esta pestaña visible');
    ex.atTime(0, S.set.expBg); rec.start(200);
    const t0 = performance.now();
    await new Promise((resolve, reject) => {
      const tick = () => {
        if (busyCancel) return reject(CANCEL);
        const t = (performance.now() - t0) / 1000;
        if (t >= total) return resolve();
        ex.atTime(t % Loop.T, S.set.expBg); busySet(0.4 + 0.6 * t / total, `Grabando… ${t.toFixed(1)} / ${total.toFixed(1)} s · mantén esta pestaña visible`);
        requestAnimationFrame(tick);
      }; tick();
    });
    ex.atTime(0, S.set.expBg);
    rec.stop(); await stopped;
    const blob = new Blob(chunks, { type: mime.split(';')[0] });
    downloadBlob(blob, baseName() + (fmt === 'mp4' ? '.mp4' : '.webm')); toast(`Video exportado (${(blob.size / 1048576).toFixed(1)} MB)`, 'ok');
  } finally { try { if (rec.state !== 'inactive') rec.stop(); } catch (_) {} stream.getTracks().forEach(t => t.stop()); ex.destroy(); }
}

/* ---------- ZIP "store" (sin compresión: los PNG ya van comprimidos) ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
  const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF,
        dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + size;
  }
  let cs = 0; central.forEach(c => cs += c.length);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
async function exportPNGZip() {
  const T = Loop.T, fps = S.set.fps, n = Math.max(2, Math.round(T * fps)), ex = makeExporter(S.set.expSize), files = new Array(n), pad = String(n).length + 1;
  const transparent = wantTransparent();
  try {
    let jobs = [], doneN = 0;
    for (let k = 0; k < n; k++) {
      chkCancel();
      const cv = ex.atTime(k * T / n, transparent ? null : S.set.expBg);
      // toBlob toma una copia del bitmap en el momento de la llamada → se puede seguir dibujando; se codifican varios en paralelo
      jobs.push(toBlob(cv).then(b => b.arrayBuffer()).then(ab => { files[k] = { name: `frame_${String(k).padStart(pad, '0')}.png`, data: new Uint8Array(ab) }; doneN++; }));
      if (jobs.length >= 8) { await Promise.all(jobs); jobs = []; busySet(0.35 + 0.6 * doneN / n, `Renderizando PNG ${doneN}/${n}`); }
    }
    await Promise.all(jobs);
    chkCancel();
    const zip = makeZip(files); downloadBlob(zip, baseName() + '-png.zip');
    toast(`ZIP exportado: ${n} fotogramas (${(zip.size / 1048576).toFixed(1)} MB)`, 'ok');
  } finally { ex.destroy(); }
}

/* =====================================================================
   PROYECTO · guardar y cargar (JSON)
   ===================================================================== */
const SAVED_SETTINGS = ['meshN', 'iters', 'loopDur', 'fps', 'warm', 'radius', 'strength', 'dragMode', 'exciters', 'expFormat', 'expSize', 'expBg', 'expTransparent', 'expReps', 'autoDetail'];
async function saveProject() {
  if (!S.img) return;
  let include = false;
  if (!S.img.sample) {
    include = await askDialog('Guardar proyecto', '¿Quieres incluir la imagen dentro del archivo? Será más grande, pero podrás abrirlo en cualquier sitio sin buscar la imagen.', [['Solo zonas y parámetros', false], ['Incluir la imagen', true, 'primary']]);
    if (include === null) return;
  }
  let image = null;
  if (include) image = S.img.src || (S.img.file ? await readAsDataURL(S.img.file) : null);
  const settings = {}; SAVED_SETTINGS.forEach(k => settings[k] = S.set[k]);
  const proj = { app: 'jiggle-studio', version: 1, appVersion: APP_VERSION, name: S.img.name, sample: !!S.img.sample, image, imageSize: [S.img.nw, S.img.nh], simSize: [S.img.w, S.img.h], zones: S.zones, nextId: S.nextId, settings };
  downloadBlob(new Blob([JSON.stringify(proj)], { type: 'application/json' }), baseName() + '.json');
  toast('Proyecto guardado', 'ok');
}
const fin = (v, d) => Number.isFinite(+v) ? +v : d;
function sanitizeZone(z, k) {
  if (!z || !['circle', 'rect', 'ellipse', 'poly', 'lasso'].includes(z.kind)) return null;
  const out = newZone(z.kind, {}); S.nextId--;
  out.id = Math.max(1, fin(z.id, S.nextId++));
  out.name = String(z.name || out.name).slice(0, 40); out.type = z.type === 'anchor' ? 'anchor' : 'free';
  out.cx = fin(z.cx, 0) * k; out.cy = fin(z.cy, 0) * k; out.rot = fin(z.rot, 0);
  out.w = Math.max(MINSZ, fin(z.w, 100) * k); out.h = Math.max(MINSZ, fin(z.h, 100) * k); out.feather = clamp(fin(z.feather, 40) * k, 0, 400);
  for (const key of PHYS_KEYS) out[key] = fin(z[key], out[key]);
  out.mass = clamp(out.mass, 0.1, 10);
  out.preset = PRESETS[z.preset] ? z.preset : 'gelatina';
  out.sync = clamp(Math.round(fin(z.sync, 0)), 0, 4); out.syncAmt = clamp(fin(z.syncAmt, 80), 0, 100);
  const e = z.ex || {}, d = out.ex;
  out.ex = { type: WAVE_TYPES.some(t => t[0] === e.type) ? e.type : 'none', mode: ['linear', 'radial', 'rotate', 'squash'].includes(e.mode) ? e.mode : 'linear',
    amp: fin(e.amp, d.amp), angle: fin(e.angle, d.angle), period: Math.max(0.05, fin(e.period, d.period)), phase: fin(e.phase, 0), wave: fin(e.wave, 0), tip: clamp(fin(e.tip, 0), 0, 1),
    pivot: Array.isArray(e.pivot) ? [fin(e.pivot[0], 0), fin(e.pivot[1], 0)] : [0, 0] };
  if (z.kind === 'poly' || z.kind === 'lasso') {
    if (!Array.isArray(z.pts) || z.pts.length < 3) return null;
    out.pts = z.pts.map(p => [fin(p[0], 0), fin(p[1], 0)]);
  }
  return out;
}
async function loadProject(file) {
  try {
    const p = JSON.parse(await file.text());
    if (!p || p.app !== 'jiggle-studio' || !Array.isArray(p.zones)) throw new Error('formato');
    let k = 1;
    if (p.sample) setImageSource(makeSampleCanvas(), { name: 'ejemplo', sample: true });
    else if (typeof p.image === 'string' && p.image.startsWith('data:image/')) setImageSource(await loadImageEl(p.image), { name: p.name, src: p.image });
    else {
      if (!S.img) { toast('Este proyecto no incluye la imagen: abre primero la imagen y luego carga el proyecto.', 'err'); return; }
      if (p.simSize && p.simSize[0]) k = S.img.w / p.simSize[0];
    }
    if (p.settings) for (const key of SAVED_SETTINGS) if (key in p.settings && typeof p.settings[key] === typeof S.set[key]) S.set[key] = p.settings[key];
    S.nextId = Math.max(S.nextId, fin(p.nextId, 1));
    S.zones = p.zones.map(z => sanitizeZone(z, k)).filter(Boolean); S.selId = null;
    const ids = new Set(); S.zones.forEach(z => { if (ids.has(z.id)) z.id = S.nextId++; ids.add(z.id); });
    rebuildWorld(); histInit(); refreshAll();
    toast(`Proyecto cargado · ${S.zones.length} zonas`, 'ok');
  } catch (e) { console.error(e); toast('No se pudo abrir el proyecto: archivo no válido.', 'err'); }
}
