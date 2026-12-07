/* =====================================================================
   6. INTERFAZ · historial, herramientas, interacción, overlay, paneles
   ===================================================================== */
const byId = id => S.zones.find(z => z.id === id) || null;
const selZone = () => byId(S.selId);

/* ---------- deshacer / rehacer (instantáneas de las zonas) ---------- */
const History = { stack: [], idx: -1 };
const snapshot = () => JSON.stringify({ zones: S.zones, nextId: S.nextId });
function histInit() { History.stack = [snapshot()]; History.idx = 0; updateUndoUI(); }
function commit() {
  const s = snapshot();
  if (History.stack[History.idx] === s) return;
  History.stack.length = History.idx + 1; History.stack.push(s);
  if (History.stack.length > 200) History.stack.shift();
  History.idx = History.stack.length - 1; updateUndoUI();
}
function restoreSnap(js) {
  const o = JSON.parse(js); S.zones = o.zones; S.nextId = Math.max(S.nextId, o.nextId);
  if (!byId(S.selId)) S.selId = null;
  markPhys(); refreshPanel(); updateUndoUI();
}
function undo() { if (History.idx > 0) { History.idx--; restoreSnap(History.stack[History.idx]); } }
function redo() { if (History.idx < History.stack.length - 1) { History.idx++; restoreSnap(History.stack[History.idx]); } }
function updateUndoUI() { $('#btnUndo').disabled = History.idx <= 0; $('#btnRedo').disabled = History.idx >= History.stack.length - 1; }

/* ---------- operaciones sobre zonas ---------- */
function addZone(z) { S.zones.push(z); S.selId = z.id; markPhys(); commit(); setTool('select'); refreshPanel(); switchTab('zone'); }
function selectZone(id) { S.selId = id; refreshPanel(); }
function deleteZone(id) {
  const i = S.zones.findIndex(z => z.id === id); if (i < 0) return;
  S.zones.splice(i, 1); if (S.selId === id) S.selId = null;
  markPhys(); commit(); refreshPanel();
}
function duplicateZone(id) {
  const z = byId(id); if (!z) return;
  const c = clone(z); c.id = S.nextId++; c.name = z.name + ' (copia)'; c.cx += 28; c.cy += 28;
  S.zones.push(c); S.selId = c.id; markPhys(); commit(); refreshPanel();
}

/* ---------- herramientas ---------- */
const TOOLS = [
  ['interact', 'hand', 'Interactuar (I): pasa el cursor para empujar · clic = golpe · arrastra = agarrar y estirar', 'I'],
  ['select', 'cursor', 'Seleccionar / editar zonas (V)', 'V'],
  ['sep'],
  ['circle', 'circle', 'Círculo (C): arrastra desde el centro', 'C'],
  ['rect', 'square', 'Rectángulo (R): arrastra una diagonal · Mayús = cuadrado', 'R'],
  ['ellipse', 'ellipse', 'Elipse (E): arrastra una diagonal', 'E'],
  ['poly', 'polygon', 'Polígono (P): clic en cada vértice · doble clic o clic en el primero para cerrar', 'P'],
  ['lasso', 'lasso', 'Forma libre (L): dibuja a mano alzada', 'L']
];
const HINTS = {
  interact: '<b>Interactuar</b> · pasa el cursor para empujar · clic = golpe · arrastra = agarrar y estirar',
  select: '<b>Seleccionar</b> · clic en una zona · arrastra para mover · tiradores para redimensionar/rotar',
  circle: '<b>Círculo</b> · arrastra desde el centro hacia afuera (o haz clic para uno por defecto)',
  rect: '<b>Rectángulo</b> · arrastra una diagonal · <b>Mayús</b> = cuadrado',
  ellipse: '<b>Elipse</b> · arrastra una diagonal',
  poly: '<b>Polígono</b> · clic en cada vértice · doble clic, Enter o clic en el primer punto para cerrar',
  lasso: '<b>Forma libre</b> · mantén pulsado y dibuja el contorno; al soltar se cierra'
};
function buildTools() {
  const box = $('#tools'); box.innerHTML = '';
  for (const t of TOOLS) {
    if (t[0] === 'sep') { box.append(el('div', { class: 'tdiv' })); continue; }
    const b = el('button', { class: 'tool', 'data-tool': t[0], title: t[2], 'aria-label': t[2], onclick: () => setTool(t[0]) }, icon(t[1]), el('kbd', null, t[3]));
    box.append(b);
  }
  box.append(el('div', { class: 'tdiv' }));
  box.append(el('div', { class: 'newtype', title: 'Tipo de las zonas nuevas' }, el('small', null, 'Nueva'),
    el('button', { 'data-t': 'free', class: 'on', onclick: () => setNewType('free'), title: 'Zona libre: se mueve y vuelve' }, 'Libre'),
    el('button', { 'data-t': 'anchor', onclick: () => setNewType('anchor'), title: 'Ancla: queda fija y protege esa parte' }, 'Ancla')));
}
function setNewType(t) { S.newType = t; $$('.newtype button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); }
function setTool(t) {
  if (draw) draw = null;
  if (poly) cancelPoly();
  S.tool = t;
  $$('#tools .tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  if (!['interact', 'select'].includes(t) && !S.set.showZones) setZonesVisible(true);
  ovc.style.cursor = t === 'interact' ? 'grab' : t === 'select' ? 'default' : 'crosshair';
  ptrs.clear(); world.endGrab();
  $('#hint').innerHTML = HINTS[t] || '';
}
function setZonesVisible(v) {
  S.set.showZones = v; $('#btnZones').setAttribute('aria-pressed', String(v)); $('#btnZones').classList.toggle('on', v);
}

/* ---------- interacción con el puntero ---------- */
const ptrs = new Map();
let draw = null, poly = null, drag = null, grabOwner = null, hoverP = null;
const MINSZ = 12;
const HANDLES = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const l2w = (z, lx, ly) => { const c = Math.cos(z.rot), s = Math.sin(z.rot); return [z.cx + lx * c - ly * s, z.cy + lx * s + ly * c]; };
const w2l = (z, x, y) => { const c = Math.cos(z.rot), s = Math.sin(z.rot), dx = x - z.cx, dy = y - z.cy; return [dx * c + dy * s, -dx * s + dy * c]; };

function hitZone(x, y) {
  for (let i = S.zones.length - 1; i >= 0; i--) {
    const z = S.zones[i];
    if (makeSDF(z)(x, y) <= 3 / view.s) return z;
  }
  return null;
}
function hitHandle(z, p) {
  const tol = 11 / view.s;
  const [rx, ry] = l2w(z, 0, -z.h / 2 - 28 / view.s);
  if (Math.hypot(p.x - rx, p.y - ry) <= tol) return { type: 'rotate' };
  for (const [hx, hy] of HANDLES) {
    const [x, y] = l2w(z, hx * z.w / 2, hy * z.h / 2);
    if (Math.hypot(p.x - x, p.y - y) <= tol) return { type: 'resize', hx, hy };
  }
  return null;
}
function cursorFor(z, h) {
  if (h.type === 'rotate') return 'grab';
  const a = Math.atan2(h.hy, h.hx) + z.rot, i = (((Math.round(a / (Math.PI / 4)) % 4) + 4) % 4);
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][i];
}
function hoverCursor(p) {
  const z = selZone(); let cur = 'default';
  if (z) { const h = hitHandle(z, p); if (h) cur = cursorFor(z, h); else if (hitZone(p.x, p.y)) cur = 'move'; }
  else if (hitZone(p.x, p.y)) cur = 'pointer';
  ovc.style.cursor = cur;
}

function interactDown(e, p) {
  const rec = { x: p.x, y: p.y, lx: p.x, ly: p.y, down: true, type: e.pointerType };
  ptrs.set(e.pointerId, rec);
  if (S.mode !== 'live' || !S.playing) return;
  const R = S.set.radius;
  world.poke(p.x, p.y, R * 1.5, 5 * S.set.strength);
  if (S.set.dragMode === 'grab' && world.beginGrab(p.x, p.y, R * 1.15)) { grabOwner = e.pointerId; rec.grab = true; }
  ovc.style.cursor = 'grabbing';
}
/** Fuerzas del puntero sobre la física (se aplican una vez por fotograma). */
function applyPointers() {
  if (S.tool !== 'interact') return;
  const R = S.set.radius;
  for (const [id, r] of ptrs) {
    if (id === grabOwner && r.grab) { world.k3d = (S.set.grab3d == null ? 60 : S.set.grab3d) / 60; world.updateGrab(r.x, r.y); }
    else { const dx = r.x - r.lx, dy = r.y - r.ly; if (dx || dy) world.swipe(r.x, r.y, R, dx, dy, 0.09 * S.set.strength); }
    r.lx = r.x; r.ly = r.y;
  }
}

function selectDown(e, p) {
  const z = selZone();
  if (z) {
    const h = hitHandle(z, p);
    if (h) {
      drag = { type: h.type, id: z.id, start: p, orig: { cx: z.cx, cy: z.cy, rot: z.rot, w: z.w, h: z.h }, hx: h.hx, hy: h.hy, a0: Math.atan2(p.y - z.cy, p.x - z.cx), pid: e.pointerId };
      return;
    }
  }
  const hit = hitZone(p.x, p.y);
  if (hit) {
    if (S.selId !== hit.id) selectZone(hit.id);
    drag = { type: 'move', id: hit.id, start: p, orig: { cx: hit.cx, cy: hit.cy, rot: hit.rot, w: hit.w, h: hit.h }, pid: e.pointerId };
  } else if (S.selId != null) selectZone(null);
}
function dragMove(e, p) {
  const z = byId(drag.id); if (!z) return; const o = drag.orig;
  if (drag.type === 'move') { z.cx = o.cx + p.x - drag.start.x; z.cy = o.cy + p.y - drag.start.y; }
  else if (drag.type === 'rotate') {
    let r = o.rot + Math.atan2(p.y - o.cy, p.x - o.cx) - drag.a0;
    if (e.shiftKey) r = Math.round(r / (Math.PI / 12)) * (Math.PI / 12);
    z.rot = r;
  } else {
    const [lx, ly] = w2l(o, p.x, p.y), { hx, hy } = drag;
    if (z.kind === 'circle') { z.w = z.h = Math.max(MINSZ, 2 * Math.hypot(lx, ly)); }
    else {
      let nw = o.w, nh = o.h, sx, sy;
      if (e.altKey) {
        if (hx) nw = Math.max(MINSZ, 2 * hx * lx);
        if (hy) nh = Math.max(MINSZ, 2 * hy * ly);
        sx = sy = 0;
      } else {
        if (hx) nw = Math.max(MINSZ, hx * (lx + hx * o.w / 2));
        if (hy) nh = Math.max(MINSZ, hy * (ly + hy * o.h / 2));
        if (e.shiftKey && hx && hy) { const s = Math.max(nw / o.w, nh / o.h); nw = o.w * s; nh = o.h * s; }
        sx = hx * (nw - o.w) / 2; sy = hy * (nh - o.h) / 2;
      }
      const [wx, wy] = l2w(o, sx, sy); z.cx = wx; z.cy = wy; z.w = nw; z.h = nh;
    }
  }
  markPhys();
}

function finishDraw() {
  const d = draw; draw = null; if (!d) return;
  const minDim = Math.min(S.img.w, S.img.h); let z = null;
  if (d.kind === 'circle') {
    let r = Math.hypot(d.x1 - d.x0, d.y1 - d.y0); if (r * view.s < 5) r = minDim * 0.1;
    z = newZone('circle', { cx: d.x0, cy: d.y0, w: 2 * r, h: 2 * r });
  } else if (d.kind === 'rect' || d.kind === 'ellipse') {
    let { x0, y0, x1, y1 } = d;
    if (d.shift) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + (x1 >= x0 ? s : -s); y1 = y0 + (y1 >= y0 ? s : -s); }
    let w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (w * view.s < 6 && h * view.s < 6) { w = h = minDim * 0.2; cx = x0; cy = y0; }
    z = newZone(d.kind, { cx, cy, w: Math.max(MINSZ, w), h: Math.max(MINSZ, h) });
  } else if (d.kind === 'lasso') {
    let tol = 2.2 / view.s, pts = simplifyPath(d.pts, tol);
    while (pts.length > 120) { tol *= 1.4; pts = simplifyPath(d.pts, tol); }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    pts.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    if (pts.length < 3 || (x1 - x0) * view.s < 8 || (y1 - y0) * view.s < 8) { toast('Dibuja un contorno más grande para crear la zona.'); return; }
    z = zoneFromPoints('lasso', pts);
  }
  if (z) addZone(z);
}
function polyDown(e, p) {
  if (!poly) { poly = { pts: [], cur: p }; $('#polyBar').hidden = false; }
  const pts = poly.pts;
  if (pts.length >= 3 && Math.hypot(p.x - pts[0][0], p.y - pts[0][1]) * view.s < 12) { closePoly(); return; }
  const last = pts[pts.length - 1];
  if (last && Math.hypot(p.x - last[0], p.y - last[1]) * view.s < 4) return;
  pts.push([p.x, p.y]);
}
function closePoly() {
  if (!poly) return;
  if (poly.pts.length < 3) { cancelPoly(); toast('Un polígono necesita al menos 3 vértices.'); return; }
  const z = zoneFromPoints('poly', poly.pts); poly = null; $('#polyBar').hidden = true; addZone(z);
}
function cancelPoly() { poly = null; $('#polyBar').hidden = true; }

let spaceDown = false, panUsed = false, panDrag = null, gesture = null;
const touches = new Map();
const restoreCursor = () => { ovc.style.cursor = S.tool === 'interact' ? 'grab' : S.tool === 'select' ? 'default' : 'crosshair'; };
function cancelInteractions() { draw = null; drag = null; ptrs.clear(); world.endGrab(); grabOwner = null; if (poly) cancelPoly(); }
function gestureInfo() {
  const [a, b] = [...touches.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
}
function bindPointer() {
  ovc.addEventListener('contextmenu', e => e.preventDefault());
  ovc.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  ovc.addEventListener('pointerdown', e => {
    if (!S.img) return;
    if (e.pointerType === 'touch') {                         // dos dedos = pellizcar para zoom y desplazar
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) { cancelInteractions(); const g = gestureInfo(); gesture = { d: g.d, cx: g.cx, cy: g.cy }; return; }
      if (touches.size > 2) return;
    }
    if (e.pointerType !== 'touch' && (e.button === 1 || (e.button === 0 && spaceDown))) {   // botón central o Espacio+arrastrar = mover la vista
      e.preventDefault(); try { ovc.setPointerCapture(e.pointerId); } catch (_) {}
      panDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: view.panX, py: view.panY }; panUsed = true; ovc.style.cursor = 'grabbing'; return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); const p = toSim(e);
    try { ovc.setPointerCapture(e.pointerId); } catch (_) {}
    if (S.tool === 'interact') interactDown(e, p);
    else if (S.tool === 'select') selectDown(e, p);
    else if (S.tool === 'poly') polyDown(e, p);
    else draw = { kind: S.tool, x0: p.x, y0: p.y, x1: p.x, y1: p.y, pts: [[p.x, p.y]], id: e.pointerId, shift: e.shiftKey };
  });
  ovc.addEventListener('pointermove', e => {
    if (!S.img) return;
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gesture && touches.size === 2) {
        const g = gestureInfo(); zoomAt(view.zoom * g.d / gesture.d, g.cx, g.cy);
        view.panX += g.cx - gesture.cx; view.panY += g.cy - gesture.cy; layoutSoon();
        gesture = { d: g.d, cx: g.cx, cy: g.cy };
      }
      if (gesture) return;
    }
    if (panDrag && panDrag.id === e.pointerId) { view.panX = panDrag.px + e.clientX - panDrag.x; view.panY = panDrag.py + e.clientY - panDrag.y; layoutSoon(); return; }
    const p = toSim(e); hoverP = p;
    if (S.tool === 'interact') {
      let r = ptrs.get(e.pointerId);
      if (!r) { if (e.pointerType !== 'mouse') return; r = { x: p.x, y: p.y, lx: p.x, ly: p.y, down: false, type: 'mouse' }; ptrs.set(e.pointerId, r); }
      r.x = p.x; r.y = p.y;
    } else if (draw && draw.id === e.pointerId) {
      draw.x1 = p.x; draw.y1 = p.y; draw.shift = e.shiftKey;
      if (draw.kind === 'lasso') {
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ce of (evs.length ? evs : [e])) { const q = toSim(ce); const l = draw.pts[draw.pts.length - 1]; if (Math.hypot(q.x - l[0], q.y - l[1]) * view.s > 1.5) draw.pts.push([q.x, q.y]); }
      }
    } else if (drag && drag.pid === e.pointerId) dragMove(e, p);
    else if (poly) poly.cur = p;
    else if (S.tool === 'select') hoverCursor(p);
  });
  const up = e => {
    touches.delete(e.pointerId); if (touches.size < 2) gesture = null;
    if (panDrag && panDrag.id === e.pointerId) { panDrag = null; spaceDown ? ovc.style.cursor = 'grab' : restoreCursor(); return; }
    const r = ptrs.get(e.pointerId);
    if (r) {
      if (grabOwner === e.pointerId) { world.endGrab(); grabOwner = null; }
      r.down = false; r.grab = false;
      if (e.pointerType !== 'mouse') ptrs.delete(e.pointerId);
      if (S.tool === 'interact') ovc.style.cursor = 'grab';
    }
    if (draw && draw.id === e.pointerId) finishDraw();
    if (drag && drag.pid === e.pointerId) { commit(); drag = null; refreshPanel(); }
  };
  ovc.addEventListener('pointerup', up);
  ovc.addEventListener('pointercancel', up);
  ovc.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !e.buttons) ptrs.delete(e.pointerId); hoverP = null; });
  ovc.addEventListener('dblclick', e => { if (S.tool === 'poly' && poly) { e.preventDefault(); closePoly(); } });
  $('#polyOk').onclick = closePoly;
  $('#polyCancel').onclick = cancelPoly;
}

/* ---------- overlay: zonas, tiradores, malla, cursor de interacción ---------- */
const ZCOL = { free: [56, 189, 248], anchor: [255, 183, 3] };
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function drawOverlay(pos) {
  const g = octx, k = ovc.width / S.img.w, u = 1 / view.s;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, ovc.width, ovc.height);
  if (S.set.preview) return;
  g.setTransform(k, 0, 0, k, 0, 0);
  if (S.set.showMesh) drawMesh(g, pos, u);
  if (S.set.showZones) {
    const sel = selZone(), editing = S.tool !== 'interact';
    for (const z of S.zones) drawZone(g, z, u, z.id === S.selId, editing);
    if (sel && S.tool === 'select') drawHandles(g, sel, u);
  }
  if (draw) drawInProgress(g, u);
  if (poly) drawPoly(g, u);
  if (S.tool === 'interact' && S.mode === 'live') {
    g.lineWidth = 1.5 * u;
    for (const r of ptrs.values()) {
      g.strokeStyle = r.down ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.38)';
      g.beginPath(); g.arc(r.x, r.y, S.set.radius, 0, TAU); g.stroke();
    }
    const gr = world.grab;   // retroalimentación del agarre: punto de origen, "cuerda" hasta el cursor y alcance actual
    if (gr && (gr.dx || gr.dy)) {
      const hx = gr.ox + gr.dx, hy = gr.oy + gr.dy;
      g.save(); g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 4 * u; g.beginPath(); g.moveTo(gr.ox, gr.oy); g.lineTo(hx, hy); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.8 * u; g.setLineDash([6 * u, 5 * u]); g.beginPath(); g.moveTo(gr.ox, gr.oy); g.lineTo(hx, hy); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(255,255,255,.95)'; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5 * u;
      g.beginPath(); g.arc(gr.ox, gr.oy, 3.5 * u, 0, TAU); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1.2 * u; g.setLineDash([3 * u, 6 * u]);
      g.beginPath(); g.arc(hx, hy, gr.reff, 0, TAU); g.stroke();
      g.restore();
    }
  }
}
function drawZone(g, z, u, sel, editing) {
  const c = ZCOL[z.type];
  tracePath(g, z);
  g.fillStyle = rgba(c, sel ? .20 : .09); g.fill();
  if (z.feather > 1 && (sel || editing)) { g.save(); g.lineWidth = 2 * Math.max(z.feather, 1); g.strokeStyle = rgba(c, sel ? .11 : .06); g.lineJoin = 'round'; g.stroke(); g.restore(); }
  g.lineWidth = (sel ? 2.2 : 1.4) * u; g.strokeStyle = rgba(c, sel ? 1 : .75);
  if (z.type === 'anchor') g.setLineDash([7 * u, 5 * u]);
  g.stroke(); g.setLineDash([]);
  if (editing || sel) {
    g.font = `600 ${11 * u}px ui-sans-serif,system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = (z.type === 'anchor' ? '⚓ ' : '') + z.name;
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(txt, z.cx + u, z.cy + u); g.fillStyle = '#fff'; g.fillText(txt, z.cx, z.cy);
  }
}
function drawHandles(g, z, u) {
  g.save(); g.translate(z.cx, z.cy); g.rotate(z.rot);
  g.lineWidth = 1 * u; g.strokeStyle = 'rgba(255,255,255,.7)'; g.setLineDash([4 * u, 3 * u]);
  g.strokeRect(-z.w / 2, -z.h / 2, z.w, z.h); g.setLineDash([]);
  g.beginPath(); g.moveTo(0, -z.h / 2); g.lineTo(0, -z.h / 2 - 28 * u); g.stroke();
  g.fillStyle = '#fff'; g.strokeStyle = '#8b6cff'; g.lineWidth = 2 * u;
  g.beginPath(); g.arc(0, -z.h / 2 - 28 * u, 6 * u, 0, TAU); g.fill(); g.stroke();
  const hs = 4.5 * u;
  for (const [hx, hy] of HANDLES) { g.beginPath(); g.rect(hx * z.w / 2 - hs, hy * z.h / 2 - hs, 2 * hs, 2 * hs); g.fill(); g.stroke(); }
  if (z.ex.type !== 'none' && z.type === 'free') { // pivote del excitador
    const px = z.ex.pivot[0] * z.w, py = z.ex.pivot[1] * z.h;
    g.strokeStyle = '#ff5fa2'; g.lineWidth = 1.6 * u; g.beginPath(); g.arc(px, py, 6 * u, 0, TAU); g.moveTo(px - 9 * u, py); g.lineTo(px + 9 * u, py); g.moveTo(px, py - 9 * u); g.lineTo(px, py + 9 * u); g.stroke();
  }
  g.restore();
}
function drawMesh(g, pos, u) {
  const { nx, ny } = world, step = Math.max(1, Math.round(nx / 38));
  g.lineWidth = 0.8 * u; g.strokeStyle = 'rgba(255,255,255,.28)'; g.beginPath();
  for (let j = 0; j < ny; j += step) for (let i = 0; i < nx; i++) { const k = j * nx + i; i ? g.lineTo(pos[2 * k], pos[2 * k + 1]) : g.moveTo(pos[2 * k], pos[2 * k + 1]); }
  for (let i = 0; i < nx; i += step) for (let j = 0; j < ny; j++) { const k = j * nx + i; j ? g.lineTo(pos[2 * k], pos[2 * k + 1]) : g.moveTo(pos[2 * k], pos[2 * k + 1]); }
  g.stroke();
}
function drawInProgress(g, u) {
  const d = draw; g.lineWidth = 1.8 * u; g.strokeStyle = '#fff'; g.fillStyle = 'rgba(139,108,255,.18)'; g.setLineDash([6 * u, 4 * u]);
  g.beginPath();
  if (d.kind === 'circle') g.arc(d.x0, d.y0, Math.hypot(d.x1 - d.x0, d.y1 - d.y0), 0, TAU);
  else if (d.kind === 'lasso') { d.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }
  else {
    let { x0, y0, x1, y1 } = d;
    if (d.shift) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + (x1 >= x0 ? s : -s); y1 = y0 + (y1 >= y0 ? s : -s); }
    if (d.kind === 'rect') g.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    else g.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, TAU);
  }
  g.fill(); g.stroke(); g.setLineDash([]);
}
function drawPoly(g, u) {
  const pts = poly.pts; g.lineWidth = 1.8 * u; g.strokeStyle = '#fff'; g.fillStyle = 'rgba(139,108,255,.16)';
  g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
  if (poly.cur) g.lineTo(poly.cur.x, poly.cur.y);
  g.closePath(); g.fill(); g.stroke();
  pts.forEach((p, i) => { g.beginPath(); g.arc(p[0], p[1], (i === 0 ? 6 : 4) * u, 0, TAU); g.fillStyle = i === 0 ? '#8b6cff' : '#fff'; g.fill(); g.strokeStyle = '#000a'; g.lineWidth = u; g.stroke(); });
}

/* =====================================================================
   PANELES
   ===================================================================== */
function slider({ label, min, max, step = 0.01, value, fmt = v => v.toFixed(2), onInput, onChange, help }) {
  const out = el('output'), inp = el('input', { type: 'range', min, max, step });
  const fill = () => inp.style.setProperty('--p', ((inp.value - min) / (max - min) * 100) + '%');
  inp.value = value; out.textContent = fmt(+inp.value); fill();
  inp.addEventListener('input', () => { const v = parseFloat(inp.value); out.textContent = fmt(v); fill(); onInput && onInput(v); });
  inp.addEventListener('change', () => onChange && onChange(parseFloat(inp.value)));
  const root = el('div', { class: 'sl', title: help || '' }, el('label', null, label, out), inp);
  root.update = v => { inp.value = v; out.textContent = fmt(+inp.value); fill(); };
  return root;
}
function selectField(label, options, value, onChange, help) {
  const s = el('select', null, options.map(([v, t]) => el('option', { value: v }, t)));
  s.value = value; s.addEventListener('change', () => onChange(s.value));
  return el('div', { class: 'fld', title: help || '' }, el('label', null, label), s);
}
function checkField(label, checked, onChange, help) {
  const c = el('input', { type: 'checkbox' }); c.checked = !!checked; c.addEventListener('change', () => onChange(c.checked));
  return el('label', { class: 'chk', title: help || '' }, c, label);
}
const section = (title, ...kids) => el('div', { class: 'sec' }, title ? el('h4', null, title) : null, ...kids);

function buildZonePane() {
  const pane = $('#pane-zone'), scroll = pane.parentElement.scrollTop; pane.innerHTML = '';
  // lista
  const list = el('div', { class: 'zlist' });
  if (!S.zones.length) list.append(el('p', { class: 'hintp', style: 'margin:4px 0' }, 'Aún no hay zonas. Elige una figura en la barra de herramientas y dibújala sobre la imagen.'));
  S.zones.slice().reverse().forEach(z => list.append(el('div', { class: 'zitem' + (z.id === S.selId ? ' on' : '') + (z.type === 'anchor' ? ' anchor' : ''), onclick: () => { selectZone(z.id); if (S.tool === 'interact') setTool('select'); } },
    el('i', { class: 'dot' }), el('span', null, z.name), el('em', null, (z.type === 'anchor' ? 'ancla' : KIND_NAMES[z.kind].toLowerCase()) + (z.type !== 'anchor' && z.sync ? ' · 🔗' + 'ABCD'[z.sync - 1] : '')))));
  pane.append(section('Zonas · ' + S.zones.length, list));

  const z = selZone();
  if (!z) { if (S.zones.length) pane.append(el('p', { class: 'hintp' }, 'Selecciona una zona de la lista (o con la herramienta Seleccionar) para ajustar su física.')); pane.parentElement.scrollTop = scroll; return; }

  const upd = () => { markPhys(); };
  // identidad
  const name = el('input', { type: 'text', value: z.name, maxlength: 40 });
  name.addEventListener('input', () => { z.name = name.value; $$('.zitem.on span', pane)[0].textContent = z.name; });
  name.addEventListener('change', commit);
  const type = el('div', { class: 'seg sm', style: 'display:flex' },
    ['free', 'anchor'].map(t => el('button', { class: z.type === t ? 'on' : '', style: 'flex:1', onclick: () => { z.type = t; upd(); commit(); buildZonePane(); } }, t === 'free' ? 'Libre' : 'Ancla')));
  pane.append(section('Zona seleccionada',
    el('div', { class: 'fld' }, el('label', null, 'Nombre'), name),
    el('div', { class: 'fld', title: 'Libre: se mueve y vuelve. Ancla: queda fija y protege esa parte aunque esté dentro de una zona libre.' }, el('label', null, 'Tipo'), type),
    el('div', { class: 'btnrow' },
      el('button', { class: 'btn sm', onclick: () => duplicateZone(z.id) }, icon('copy'), 'Duplicar'),
      el('button', { class: 'btn sm danger', onclick: () => deleteZone(z.id) }, icon('trash'), 'Borrar'))));

  const setP = key => v => { z[key] = v; upd(); };
  const sl = (label, key, min, max, step, fmt, help) => slider({ label, min, max, step, value: z[key], fmt, onInput: setP(key), onChange: commit, help });
  const pct = v => Math.round(v * 100) + '%';

  if (z.type === 'free') {
    pane.append(section('Presets',
      el('div', { class: 'chips' }, Object.keys(PRESETS).map(k => el('button', { class: 'chip' + (z.preset === k ? ' on' : ''), onclick: () => { applyPreset(z, k); upd(); commit(); buildZonePane(); }, title: 'Aplica parámetros físicos y excitador de ejemplo' }, PRESETS[k].label)))));
    pane.append(section('Física',
      sl('Rigidez', 'stiffness', 0, 1, .01, pct, 'Alta: vibra rápido y recupera enseguida. Baja: lento y blando.'),
      sl('Amortiguación', 'damping', 0, 1, .01, pct, 'Cuánta energía se pierde. Baja: oscila mucho tiempo.'),
      sl('Masa', 'mass', .2, 5, .05, v => v.toFixed(2) + '×', 'Alta: pesado, perezoso, responde menos a los golpes.'),
      sl('Rebote', 'bounce', 0, 1, .01, pct, 'Cuánto se pasa de su posición y vuelve (menos amortiguación al regresar).'),
      sl('Propagación', 'propagation', 0, 1, .01, pct, 'Acopla las velocidades de los vecinos: el movimiento viaja como una onda y se suaviza.'),
      sl('Conservación de volumen', 'volume', 0, 1, .01, pct, 'Alta: al aplastar se ensancha (gelatina). Baja: se comprime libremente (tela).')));
  }
  pane.append(section('Borde',
    sl('Suavizado (feather)', 'feather', 0, 160, 1, v => Math.round(v) + ' px', 'Anchura de la transición entre la zona y el resto de la imagen.'),
    z.type === 'anchor' ? el('p', { class: 'note' }, '⚓ Las anclas protegen esta región: aunque quede dentro de una zona libre, no se moverá. Úsalas, por ejemplo, para fijar la cara y mover solo el pelo.') : null));

  if (z.type === 'free') {
    const GROUPS = [[0, 'Ninguno'], [1, 'Grupo A'], [2, 'Grupo B'], [3, 'Grupo C'], [4, 'Grupo D']];
    pane.append(section('Sincronizar movimiento',
      selectField('Enlazar con', GROUPS.map(g => [String(g[0]), g[1]]), String(z.sync || 0), v => { z.sync = +v; upd(); commit(); buildZonePane(); },
        'Las zonas libres del mismo grupo se mueven en la misma dirección: si empujas o agarras una, las demás la siguen.'),
      z.sync ? slider({ label: 'Intensidad', min: 0, max: 100, step: 1, value: z.syncAmt, fmt: v => Math.round(v) + '%', onInput: v => { z.syncAmt = v; upd(); }, onChange: commit, help: '100% = copian casi todo el movimiento de las otras. Menos = siguen con menos fuerza.' }) : null,
      el('div', { class: 'btnrow' },
        el('button', { class: 'btn sm', onclick: () => { S.zones.forEach(q => { if (q.type === 'free') { q.sync = z.sync || 1; } }); upd(); commit(); buildZonePane(); }, title: 'Mete todas las zonas libres en este grupo (o en el A)' }, 'Enlazar todas'),
        z.sync ? el('button', { class: 'btn sm', onclick: () => { S.zones.forEach(q => { if (q.sync === z.sync) q.sync = 0; }); upd(); commit(); buildZonePane(); } }, 'Desenlazar grupo') : null)));
    const ex = z.ex, exs = (key, fmt) => v => { ex[key] = v; upd(); };
    const cyc = () => Math.max(1, Math.round(snapDur(S.set.loopDur) / Math.max(.05, ex.period)));
    pane.append(section('Excitador (bucle y tiempo real)',
      selectField('Forma de onda', WAVE_TYPES, ex.type, v => { ex.type = v; upd(); commit(); buildZonePane(); }, 'Qué mueve la zona de forma periódica. "Ninguno" = solo reacciona al cursor.'),
      ex.type === 'none' ? el('p', { class: 'note' }, 'Sin excitador esta zona solo se mueve al interactuar. Elige una forma de onda para animar el bucle.') : [
        selectField('Patrón', EX_MODES, ex.mode, v => { ex.mode = v; upd(); commit(); buildZonePane(); }, 'Cómo se reparte el movimiento por la zona.'),
        slider({ label: 'Intensidad', min: 0, max: 100, step: 1, value: ex.amp, fmt: v => Math.round(v), onInput: exs('amp'), onChange: commit }),
        ex.mode === 'linear' ? slider({ label: 'Dirección', min: 0, max: 360, step: 1, value: ex.angle, fmt: v => Math.round(v) + '°', onInput: exs('angle'), onChange: commit, help: '0° = derecha · 90° = abajo' }) : null,
        slider({ label: 'Período', min: .2, max: 20, step: .05, value: ex.period, fmt: v => { const n = Math.max(1, Math.round(snapDur(S.set.loopDur) / v)); return (snapDur(S.set.loopDur) / n).toFixed(2) + ' s · ' + n + (n === 1 ? ' ciclo' : ' ciclos'); }, onInput: exs('period'), onChange: commit, help: 'Se ajusta a un número entero de ciclos dentro de la duración del bucle para que cierre perfecto.' }),
        slider({ label: 'Fase', min: 0, max: 1, step: .01, value: ex.phase, fmt: v => Math.round(v * 360) + '°', onInput: exs('phase'), onChange: commit }),
        slider({ label: 'Onda (retardo espacial)', min: 0, max: 1.5, step: .01, value: ex.wave, fmt: v => v.toFixed(2), onInput: exs('wave'), onChange: commit, help: 'Desfasa el movimiento a lo largo de la zona: la onda viaja de un extremo a otro.' }),
        ex.mode === 'linear' ? slider({ label: 'Más en la punta', min: 0, max: 1, step: .01, value: ex.tip, fmt: pct, onInput: exs('tip'), onChange: commit, help: 'El movimiento crece con la distancia al pivote (pelo, bandera, cola).' }) : null,
        selectField('Pivote', PIVOT_LABELS, pivotName(ex.pivot), v => { ex.pivot = PIVOTS[v].slice(); upd(); commit(); }, 'Punto de la zona que sirve de eje (rotación/escala) o de raíz (punta).')
      ]));
  }
  pane.parentElement.scrollTop = scroll;
}

function buildScenePane() {
  const pane = $('#pane-scene'); pane.innerHTML = '';
  const st = S.set;
  pane.append(section('Imagen',
    el('p', { class: 'note', style: 'margin:0 0 8px' }, S.img ? `${S.img.name} · ${S.img.nw}×${S.img.nh} px${S.img.hasAlpha ? ' · con transparencia' : ''}` : 'Sin imagen'),
    el('div', { class: 'btnrow' },
      el('button', { class: 'btn sm', onclick: () => $('#file').click() }, icon('image'), 'Abrir imagen')),
    el('p', { class: 'note', style: 'margin:8px 0 0' }, '🔒 Todo se procesa en tu navegador; la imagen nunca sale del dispositivo.')));
  pane.append(section('Modo automático',
    selectField('Detalle del análisis', [['0', 'Básico (cuerpo y apéndices)'], ['1', 'Medio (~7 regiones)'], ['2', 'Alto (~11 regiones)'], ['3', 'Máximo (~15 regiones)']], String(st.autoDetail == null ? 2 : st.autoDetail), v => { st.autoDetail = +v; },
      'Cuánto se subdivide la imagen al pulsar «Auto». Más detalle = más zonas (pelo por mechones, ropa, accesorios), y el bucle tarda más en calcularse.'),
    el('button', { class: 'btn sm', onclick: () => Auto.run() }, icon('sparkles'), 'Ejecutar Auto')));
  pane.append(section('Malla y solver',
    slider({ label: 'Resolución de malla (nodos)', min: 24, max: 100, step: 2, value: st.meshN, fmt: v => v + ' nodos', help: 'Más nodos = más detalle y más coste. ~60 es un buen equilibrio.',
      onInput: () => {}, onChange: v => { st.meshN = v; if (S.img) rebuildWorld(); } }),
    slider({ label: 'Iteraciones del solver', min: 1, max: 8, step: 1, value: st.iters, fmt: v => v, help: 'Más iteraciones = restricciones más firmes y más coste.', onInput: v => { st.iters = v; world.iters = v; }, onChange: () => { markPhys(); } })));
  pane.append(section('Interacción (tiempo real)',
    slider({ label: 'Radio del cursor', min: 20, max: 220, step: 1, value: st.radius, fmt: v => v + ' px', onInput: v => st.radius = v }),
    slider({ label: 'Fuerza', min: 0, max: 3, step: .05, value: st.strength, fmt: v => v.toFixed(2) + '×', onInput: v => st.strength = v }),
    selectField('Al arrastrar', [['grab', 'Agarrar y estirar'], ['push', 'Empujar (barrido)']], st.dragMode, v => st.dragMode = v, 'Con "Empujar" el dedo/ratón solo da fuerza proporcional a su velocidad.'),
    slider({ label: 'Efecto 3D del agarre', min: 0, max: 100, step: 1, value: st.grab3d, fmt: v => v + ' %', onInput: v => st.grab3d = v, help: 'Cuánto se eleva hacia ti la zona agarrada (perspectiva y sombreado). 0 = plano.' }),
    checkField('Mostrar la malla', st.showMesh, v => st.showMesh = v),
    checkField('Mostrar estadísticas de rendimiento', st.showStats, v => { st.showStats = v; $('#stats').textContent = ''; })));
  pane.append(section('Bucle',
    slider({ label: 'Ciclos de calentamiento (máx.)', min: 1, max: 14, step: 1, value: st.warm, fmt: v => v, help: 'Se detiene antes si el movimiento ya es periódico.', onInput: v => st.warm = v, onChange: () => { if (S.mode === 'loop') scheduleBake(50); } }),
    el('button', { class: 'btn sm', onclick: () => { world.warm = false; invalidateLoop(); if (S.mode === 'loop') scheduleBake(20); else toast('Cambia a modo Bucle para calcularlo.'); } }, icon('reset'), 'Recalcular bucle desde cero')));
  pane.append(section('Atajos',
    el('p', { class: 'note', style: 'line-height:1.9' },
      ...[['I', 'interactuar'], ['V', 'seleccionar'], ['C R E P L', 'figuras'], ['Espacio', 'reproducir / pausa'], ['Rueda · + · −', 'zoom (0 = ajustar)'], ['Espacio+arrastrar / botón central', 'mover la vista'], ['Supr', 'borrar zona'], ['Ctrl+D', 'duplicar'], ['Ctrl+Z', 'deshacer'], ['Ctrl+Mayús+Z', 'rehacer'], ['Flechas', 'mover zona (Mayús ×10)'], ['Esc', 'cancelar / salir']]
        .map(([k, t]) => [el('kbd', { class: 'k' }, k), ' ' + t, el('br')]))));
}

function buildExportPane() {
  const pane = $('#pane-export'); pane.innerHTML = '';
  const st = S.set, hasMp4 = typeof MediaRecorder !== 'undefined' && ['video/mp4;codecs=avc1', 'video/mp4'].some(t => MediaRecorder.isTypeSupported(t));
  const hasWebm = typeof MediaRecorder !== 'undefined' && ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].some(t => MediaRecorder.isTypeSupported(t));
  const fmts = [['gif', 'GIF animado'], ['png', 'Secuencia PNG (ZIP)']];
  if (hasWebm) fmts.splice(1, 0, ['webm', 'Video WebM']);
  if (hasMp4) fmts.splice(hasWebm ? 2 : 1, 0, ['mp4', 'Video MP4']);
  if (!fmts.some(f => f[0] === st.expFormat)) st.expFormat = 'gif';
  const T = snapDur(st.loopDur), info = el('p', { class: 'note', style: 'margin:0 0 10px' });
  const refreshInfo = () => { const Tn = snapDur(st.loopDur); info.innerHTML = `<b>${Tn.toFixed(2)} s</b> · <b>${st.fps} fps</b> · ${Math.round(Tn * st.fps)} fotogramas por bucle`; };
  refreshInfo(); pane._refreshInfo = refreshInfo;
  const reps = slider({ label: 'Repeticiones del bucle (video)', min: 1, max: 8, step: 1, value: st.expReps, fmt: v => v + '×', onInput: v => st.expReps = v });
  const transp = checkField('Fondo transparente (GIF y PNG)', st.expTransparent, v => st.expTransparent = v, 'En vídeo siempre se usa el color de fondo. En GIF la transparencia es de 1 bit (sin semitransparencias).');
  const gifQ = selectField('Calidad del GIF', [['high', 'Alta (255 colores, sin pérdida)'], ['balanced', 'Equilibrada (128 colores, ~20 % menos)'], ['small', 'Pequeña (96 colores, ~45 % menos)']], st.gifQuality, v => st.gifQuality = v,
    'El GIF es un formato pesado. «Alta» conserva todos los colores; «Equilibrada» y «Pequeña» reducen la paleta y omiten cambios de color imperceptibles. Para menos peso también ayudan bajar el tamaño o los FPS.');
  const syncReps = () => { reps.style.display = (st.expFormat === 'webm' || st.expFormat === 'mp4') ? '' : 'none'; gifQ.style.display = st.expFormat === 'gif' ? '' : 'none'; };
  pane.append(section('Bucle a exportar', info,
    el('p', { class: 'note' }, 'La duración y los FPS se ajustan en la barra inferior. La animación exportada es el bucle perfecto calculado con los excitadores de cada zona.')));
  pane.append(section('Formato',
    selectField('Formato', fmts, st.expFormat, v => { st.expFormat = v; syncReps(); }),
    selectField('Tamaño (lado mayor)', [[360, '360 px'], [480, '480 px'], [640, '640 px'], [720, '720 px'], [960, '960 px'], [1080, '1080 px'], [2048, 'Original (máx. 2048)']], st.expSize, v => st.expSize = +v, 'GIF y secuencias grandes consumen mucha memoria.'),
    el('div', { class: 'fld' }, el('label', null, 'Color de fondo'), el('input', { type: 'color', value: st.expBg, oninput: e => st.expBg = e.target.value })),
    gifQ, transp, reps));
  syncReps();
  pane.append(el('div', { class: 'btnrow' },
    el('button', { class: 'btn primary', style: 'flex:1', onclick: () => doExport() }, icon('download'), 'Exportar bucle'),
    el('button', { class: 'btn', style: 'flex:1', onclick: () => doScreenshot() }, icon('camera'), 'Captura PNG')));
  pane.append(el('p', { class: 'note', style: 'margin-top:12px' }, 'Proyecto: guarda y carga las zonas y parámetros (y opcionalmente la imagen) en un archivo JSON con los botones de la barra superior.'));
}

function refreshPanel() { buildZonePane(); updateUndoUI(); }
function refreshAll() {
  buildZonePane(); buildScenePane(); buildExportPane(); updateUndoUI();
  $('#rngDur').value = S.set.loopDur; $('#outDur').textContent = snapDur(S.set.loopDur).toFixed(1) + ' s';
  $('#rngFps').value = S.set.fps; $('#outFps').textContent = S.set.fps;
  setNewType(S.newType);
}
function switchTab(t) {
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $$('.pane').forEach(p => p.classList.toggle('on', p.id === 'pane-' + t));
  $('.pbody').scrollTop = 0;
}
