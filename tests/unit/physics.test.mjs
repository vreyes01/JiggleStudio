/**
 * Pruebas del motor de física (sin navegador): estabilidad, bucle periódico, sincronía y parpadeo.
 * Carga core + geometry + physics en un contexto aislado de `vm`, igual que lo haría el navegador.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../../src/js');
const code = ['10-core.js', '20-geometry.js', '30-physics.js'].map(f => readFileSync(join(SRC, f), 'utf8')).join('\n')
  + '\n;globalThis.__t = { S, World, newZone, applyPreset, snapDur, DT };';
const ctx = { console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Int16Array, JSON, Object, Array, Number, Infinity, isFinite, setTimeout, performance };
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(code, ctx);
const { S, World, newZone, applyPreset, snapDur } = ctx.__t;

function zone(kind, props, preset, type = 'free') { S.newType = type; const z = newZone(kind, props); if (preset) applyPreset(z, preset); return z; }
function makeWorld(zones, W = 1000, H = 800, n = 40) { const w = new World(); w.init(W, H, n); w.rebuild(zones, S.set); return w; }
const maxDisp = w => { let m = 0; for (let q = 0; q < w.nAct; q++) { const i = w.act[q]; m = Math.max(m, Math.hypot(w.x[i] - w.rx[i], w.y[i] - w.ry[i])); } return m; };
const finite = w => { for (let i = 0; i < w.count; i++) if (!Number.isFinite(w.x[i]) || !Number.isFinite(w.y[i])) return false; return true; };

const scene = () => [
  zone('ellipse', { cx: 500, cy: 150, w: 680, h: 360, feather: 40 }, 'viento'),
  zone('ellipse', { cx: 500, cy: 440, w: 480, h: 450, feather: 36 }, null, 'anchor'),
  zone('rect', { cx: 845, cy: 420, w: 250, h: 560, feather: 30 }, 'pendulo'),
  zone('rect', { cx: 500, cy: 735, w: 560, h: 210, feather: 40 }, 'respiracion'),
];

test('la simulación se mantiene estable (sin NaN) durante 10 s con excitadores', () => {
  const w = makeWorld(scene()); w.reset();
  for (let i = 0; i < 1200; i++) w.step();
  assert.ok(finite(w), 'hay coordenadas no finitas');
  assert.ok(maxDisp(w) < 400, 'desplazamiento desbocado: ' + maxDisp(w));
});

test('agarrar, soltar y sacudir no desestabiliza la malla y vuelve al reposo', () => {
  const w = makeWorld(scene()); w.reset(); w.exciteOn = false;
  w.beginGrab(500, 150, 90); w.updateGrab(560, 60); for (let i = 0; i < 60; i++) w.step();
  assert.ok(maxDisp(w) > 5, 'el agarre debería deformar');
  w.endGrab(); for (let i = 0; i < 960; i++) w.step();
  assert.ok(finite(w)); assert.ok(maxDisp(w) < 1.5, 'no vuelve al reposo: ' + maxDisp(w));
  w.poke(845, 300, 120, 8); w.shake(1.5); for (let i = 0; i < 240; i++) w.step();
  assert.ok(finite(w));
});

test('con el período ajustado al bucle, el movimiento converge a un ciclo periódico', () => {
  const w = makeWorld(scene()); w.reset();
  const T = snapDur(4), steps = Math.round(T * 120);
  const snap = () => { const o = new Float32Array(w.count * 2); w.fillDisplay(1, o, true); return o; };
  let prev = null, res = Infinity;
  for (let L = 0; L < 14; L++) {
    const s = snap(); if (prev) { res = 0; for (let k = 0; k < s.length; k++) res = Math.max(res, Math.abs(s[k] - prev[k])); } prev = s;
    for (let i = 0; i < steps; i++) w.step();
  }
  assert.ok(res < 0.5, 'residuo del ciclo demasiado grande: ' + res.toFixed(3) + ' px');
});

test('snapDur ajusta la duración a múltiplos de 1/60 s', () => {
  assert.equal(snapDur(4), 4); assert.ok(Math.abs(snapDur(2.013) * 60 - Math.round(snapDur(2.013) * 60)) < 1e-9);
});

function twoCircles(sync) {
  return ['A', 'B'].map((n, i) => {
    const z = zone('circle', { cx: 250 + i * 500, cy: 300, w: 200, h: 200, feather: 30 }); z.stiffness = .3; z.damping = .2; z.ex.type = 'none'; z.sync = sync; return z;
  });
}
function meanDx(w, cx) { let s = 0, n = 0; for (let k = 0; k < w.count; k++) if (Math.hypot(w.rx[k] - cx, w.ry[k] - 300) < 60) { s += w.x[k] - w.rx[k]; n++; } return s / n; }
test('sincronía: al arrastrar una zona, la enlazada la sigue en la misma dirección (y no sin enlace)', () => {
  const res = [0, 1].map(sync => {
    const w = makeWorld(twoCircles(sync), 1000, 600, 50); w.reset(); w.exciteOn = false;
    w.beginGrab(250, 300, 90); for (let i = 0; i < 240; i++) { w.updateGrab(250 + 60 * Math.min(1, i / 60), 300); w.step(); }
    return meanDx(w, 750);
  });
  assert.ok(Math.abs(res[0]) < 0.5, 'sin enlace no debería moverse: ' + res[0]);
  assert.ok(res[1] > 2, 'con enlace debería seguirla (+x): ' + res[1]);
});

test('parpadeo: la zona de ojo se aplasta en vertical durante el pulso', () => {
  const z = zone('ellipse', { cx: 330, cy: 300, w: 170, h: 150, feather: 30 }, 'parpadeo');
  const w = makeWorld([z], 1000, 600, 60); w.reset();
  const idx = []; for (let k = 0; k < w.count; k++) if (Math.hypot(w.rx[k] - 330, w.ry[k] - 300) < 50) idx.push(k);
  const h = (a, b) => { let lo = 1e9, hi = -1e9; for (const k of idx) { lo = Math.min(lo, a[k]); hi = Math.max(hi, a[k]); } return hi - lo; };
  const rest = h(w.ry, w.ry); let min = 1e9;
  for (let i = 0; i < 480; i++) { w.step(); min = Math.min(min, h(w.y, w.y)); }
  assert.ok(min < rest * 0.7, `no se cierra lo suficiente: ${min.toFixed(1)} / ${rest.toFixed(1)}`);
});

test('agarre 3D: el nodo agarrado sigue al cursor, la zona se eleva y se asienta a cero al soltar', () => {
  const z = zone('ellipse', { cx: 500, cy: 400, w: 700, h: 600, feather: 60 }, 'gelatina'); z.ex.type = 'none';
  const w = makeWorld([z], 1000, 800, 50); w.reset(); w.exciteOn = false;
  assert.ok(w.beginGrab(500, 400, 150));
  for (let i = 0; i < 180; i++) { w.updateGrab(500 + 160 * Math.min(1, i / 60), 400 - 40 * Math.min(1, i / 60)); w.step(); }
  w.fillDisplay(1);
  const target = [660, 360]; let best = 1e9, bk = 0;
  for (let k = 0; k < w.count; k++) { const d = Math.hypot(w.rx[k] - 500, w.ry[k] - 400); if (d < best) { best = d; bk = k; } }
  assert.ok(Math.hypot(w.disp[2 * bk] - target[0], w.disp[2 * bk + 1] - target[1]) < 25, `el nodo agarrado debe seguir al cursor: (${w.disp[2 * bk].toFixed(0)}, ${w.disp[2 * bk + 1].toFixed(0)})`);
  assert.ok(Math.max(...w.lift) > 20, 'sin elevación');
  assert.ok(Math.max(...w.shade) > 0.05 && Math.min(...w.shade) < -0.05, 'sin sombreado');
  assert.ok(w.grab.reff > 150 * 1.3, 'el alcance debe crecer al estirar: ' + w.grab.reff);
  // el desplazamiento va hacia el lado del arrastre (derecha y algo arriba)
  assert.ok(w.disp[2 * bk] > 560 && w.disp[2 * bk + 1] < 400);
  w.endGrab(); for (let i = 0; i < 600; i++) w.step();
  assert.equal(w.liftOn, false, 'la elevación debería asentarse'); assert.equal(Math.max(...w.lift), 0); assert.ok(finite(w));
});
