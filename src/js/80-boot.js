/* =====================================================================
   8. ARRANQUE · iconos, eventos globales, atajos, inicialización
   ===================================================================== */
const ICONS = {
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/>',
  sparkles: '<path d="M11 3l1.8 4.6L17.5 9l-4.7 1.4L11 15l-1.8-4.6L4.5 9l4.7-1.4z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  zones: '<rect x="3" y="3" width="18" height="18" rx="3" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="4"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  save: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 20h16"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>',
  shake: '<path d="M2 12h3l2-6 4 12 3-9 2 3h6"/>',
  hand: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10M12 9.5V4.5a1.5 1.5 0 0 1 3 0V10M15 9V6.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8L3 14.5a1.5 1.5 0 0 1 2.3-1.9L9 15.5"/>',
  cursor: '<path d="M5 3l14 8-6 2-2 6z"/>',
  circle: '<circle cx="12" cy="12" r="8.5"/>',
  square: '<rect x="4" y="5" width="16" height="14" rx="1.5"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9.5" ry="6"/>',
  polygon: '<path d="M12 3l8 6-3 11H7L4 9z"/>',
  lasso: '<path d="M4 11c0-4 4-6.5 8.5-6.5S21 7 21 10.5 17 17 12 17c-1 0-2-.1-3-.4"/><path d="M9 16.6c.3 1.9-.6 3.2-2.4 3.9"/><circle cx="9" cy="16.6" r="1.2"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.innerHTML = ICONS[name] || ''; return s;
}

/* ---------- modo, reproducción, vista previa ---------- */
function setMode(m) {
  if (S.mode === m) return;
  S.mode = m; ptrs.clear(); world.endGrab(); grabOwner = null;
  $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  if (m === 'loop') {
    S.playhead = 0; S.playing = true; syncPlayIcon();
    if (!Loop.valid || Loop.stale || Loop.count !== world.count) scheduleBake(30);
    $('#hint').innerHTML = '<b>Bucle</b> · cada zona se anima con su excitador · edita y se recalcula solo';
  } else {
    cancelBake(); world.reset(); world.warm = false; acc = 0;
    $('#hint').innerHTML = HINTS[S.tool] || '';
  }
  updateModeUI();
}
function updateModeUI() {
  const loop = S.mode === 'loop';
  $('#btnShake').hidden = loop; $('#tglExc').hidden = loop;
  $('#rngTime').hidden = !loop;
  $('#timeline').style.flex = loop ? '1' : '0 0 auto';
}
function syncPlayIcon() { const b = $('#btnPlay'); b.innerHTML = ''; b.append(icon(S.playing ? 'pause' : 'play')); }
function setPreview(on) {
  S.set.preview = on; document.body.classList.toggle('preview', on); $('#exitPrev').hidden = !on;
  if (on) { setTool('interact'); if (S.mode === 'loop') S.playing = true; syncPlayIcon(); }
  requestAnimationFrame(() => requestAnimationFrame(layout));
}

/* ---------- eventos ---------- */
function bindUI() {
  $('#btnOpen').onclick = () => $('#file').click();
  $('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; loadImageFile(f); };
  $('#btnAuto').onclick = () => Auto.run();
  $('#emptyOpen').onclick = () => $('#file').click();
  $$('#modeSeg button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo;
  $('#btnZones').onclick = () => setZonesVisible(!S.set.showZones);
  $('#btnPreview').onclick = () => setPreview(true); $('#exitPrev').onclick = () => setPreview(false);
  $('#btnSave').onclick = saveProject; $('#btnLoad').onclick = () => $('#fileProj').click();
  $('#fileProj').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadProject(f); };
  $('#btnShot').onclick = doScreenshot;
  $('#btnExport').onclick = () => { $('#app').classList.remove('closed'); switchTab('export'); setTimeout(layout, 50); };
  $('#btnPanel').onclick = () => { $('#app').classList.toggle('closed'); setTimeout(layout, 30); setTimeout(layout, 300); };
  $$('#tabs button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));

  $('#btnPlay').onclick = () => { S.playing = !S.playing; syncPlayIcon(); };
  $('#btnReset').onclick = () => { if (S.mode === 'live') { world.reset(); acc = 0; } else S.playhead = 0; };
  $('#btnShake').onclick = () => { if (S.img && S.mode === 'live') { if (!S.playing) { S.playing = true; syncPlayIcon(); } world.shake(1); } };
  $('#tglExc').onclick = e => { S.set.exciters = !S.set.exciters; e.currentTarget.classList.toggle('on', S.set.exciters); };
  $('#selSpeed').onchange = e => S.speed = parseFloat(e.target.value);
  const setFill = r => r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%');
  const rd = $('#rngDur'), rf = $('#rngFps'), rt = $('#rngTime');
  [rd, rf, rt].forEach(setFill);
  rd.oninput = () => { S.set.loopDur = parseFloat(rd.value); $('#outDur').textContent = snapDur(S.set.loopDur).toFixed(1) + ' s'; setFill(rd); markPhys(); const p = $('#pane-export'); p._refreshInfo && p._refreshInfo(); };
  rd.onchange = () => { buildZonePane(); };
  rf.oninput = () => { S.set.fps = parseInt(rf.value, 10); $('#outFps').textContent = S.set.fps; setFill(rf); const p = $('#pane-export'); p._refreshInfo && p._refreshInfo(); };
  rt.oninput = () => { setFill(rt); if (S.mode === 'loop') { S.playhead = rt.value / 1000 * (Loop.valid ? Loop.T : snapDur(S.set.loopDur)); S.playing = false; syncPlayIcon(); } };

  // arrastrar y soltar imágenes / proyectos
  let dragDepth = 0;
  const isFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  window.addEventListener('dragenter', e => { if (isFiles(e)) { dragDepth++; $('#dropzone').hidden = false; } });
  window.addEventListener('dragleave', e => { if (isFiles(e) && --dragDepth <= 0) { dragDepth = 0; $('#dropzone').hidden = true; } });
  window.addEventListener('dragover', e => { if (isFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', e => {
    if (!isFiles(e)) return; e.preventDefault(); dragDepth = 0; $('#dropzone').hidden = true;
    const f = e.dataTransfer.files[0]; if (!f) return;
    if (/\.json$/i.test(f.name) || f.type === 'application/json') loadProject(f); else loadImageFile(f);
  });
  window.addEventListener('paste', e => {
    const it = Array.from((e.clipboardData && e.clipboardData.items) || []).find(i => i.type.startsWith('image/'));
    if (it) loadImageFile(it.getAsFile());
  });
  $('#zoomIn').onclick = () => zoomCenter(1.5); $('#zoomOut').onclick = () => zoomCenter(1 / 1.5); $('#zoomFit').onclick = zoomFit;
  stage.addEventListener('wheel', e => {                  // rueda / pellizco del trackpad = zoom hacia el cursor
    if (!S.img || $('#busy').open || $('#dlg').open) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt(view.zoom * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX, e.clientY);
  }, { passive: false });
  new ResizeObserver(() => layout()).observe(stage);
  window.addEventListener('resize', layout);
  bindBusy();
}

let nudgeTimer = 0;
function bindKeys() {
  window.addEventListener('keyup', e => {                 // Espacio: pausa/reproduce, salvo que se haya usado para mover la vista
    if (e.key !== ' ' || !spaceDown) return;
    spaceDown = false; if (!panDrag) restoreCursor();
    const t = e.target; if (t && (t.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(t.type) || t.tagName === 'SELECT')) return;
    if (!panUsed && !$('#dlg').open && !$('#busy').open) $('#btnPlay').click();
  });
  window.addEventListener('keydown', e => {
    const t = e.target, typing = t && (t.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(t.type) || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
    if (typing) { if (e.key === 'Escape') t.blur(); return; }
    if ($('#dlg').open || $('#busy').open) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && k === 'd') { e.preventDefault(); if (S.selId) duplicateZone(S.selId); return; }
    if (mod && k === 's') { e.preventDefault(); saveProject(); return; }
    if (mod || e.altKey) return;
    const map = { i: 'interact', v: 'select', c: 'circle', r: 'rect', e: 'ellipse', p: 'poly', l: 'lasso' };
    if (map[k]) { setTool(map[k]); return; }
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) { spaceDown = true; panUsed = false; ovc.style.cursor = 'grab'; } return; }
    if (e.key === '+' || e.key === '=') { zoomCenter(1.25); return; }
    if (e.key === '-' || e.key === '_') { zoomCenter(1 / 1.25); return; }
    if (e.key === '0') { zoomFit(); return; }
    switch (e.key) {
      case 'Delete': case 'Backspace': if (S.selId && !poly) { e.preventDefault(); deleteZone(S.selId); } else if (poly) { poly.pts.pop(); if (!poly.pts.length) cancelPoly(); } break;
      case 'Enter': if (poly) closePoly(); break;
      case 'Escape':
        if (S.set.preview) setPreview(false);
        else if (poly) cancelPoly();
        else if (draw) draw = null;
        else if (S.selId != null) selectZone(null);
        break;
      case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
        const z = selZone(); if (!z || S.tool === 'interact') break;
        e.preventDefault(); const st = (e.shiftKey ? 10 : 1) / view.s;
        z.cx += e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0; z.cy += e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0;
        markPhys(); clearTimeout(nudgeTimer); nudgeTimer = setTimeout(commit, 400); break;
      }
      case 'd': case 'D': S.set.showStats = !S.set.showStats; $('#stats').textContent = ''; break;
    }
  });
}

/* ---------- inicialización ---------- */
function boot() {
  $$('svg[data-i]').forEach(s => { s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = ICONS[s.dataset.i] || ''; });
  renderer = createRenderer($('#gl')); glc = renderer.canvas;
  buildTools(); bindPointer(); bindUI(); bindKeys();
  if (window.innerWidth < 860) $('#app').classList.add('closed');
  syncPlayIcon(); updateModeUI(); setTool('interact');
  $('#hint').innerHTML = HINTS.interact;
  refreshAll(); requestAnimationFrame(frame);
  window.__jiggle = { version: APP_VERSION, S, world, Loop, get renderer() { return renderer; } };   // útil para depurar desde la consola
}
try { boot(); } catch (err) {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:20px;background:#200;color:#fbb;padding:16px;z-index:999;overflow:auto">Error al iniciar Jiggle Studio:\n' + String(err && err.stack || err).replace(/</g, '&lt;') + '</pre>');
}
