'use strict';
/* =====================================================================
   1. NÚCLEO · utilidades, constantes, estado global, presets
   ===================================================================== */
const APP_VERSION = '__APP_VERSION__';   // lo sustituye scripts/build.mjs con la versión de package.json
const SIM  = 1000;        // lado mayor del espacio de simulación (unidades)
const DT   = 1 / 120;     // paso fijo de la física (120 Hz)
const TAU  = Math.PI * 2;
const MASTER_FPS = 60;    // frecuencia a la que se "hornea" el bucle

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = x => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };
const smoother01 = x => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * t * (t * (6 * t - 15) + 10); };
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;
const nextTick = () => new Promise(r => setTimeout(r, 0));
const clone = o => JSON.parse(JSON.stringify(o));

/** Duración del bucle ajustada a múltiplos de 1/60 s (para que los fotogramas "maestros" encajen exactos). */
const snapDur = T => Math.max(1, Math.round(T * MASTER_FPS)) / MASTER_FPS;
/** Período efectivo de un excitador: la duración del bucle dividida en un número entero de ciclos. */
const zonePeriod = (ex, T) => { T = snapDur(T); return T / Math.max(1, Math.round(T / Math.max(0.05, ex.period))); };

/* ---------- Estado global ---------- */
const S = {
  img: null,                 // { work, w, h, hasAlpha, nw, nh, name, src }
  zones: [],
  selId: null,
  nextId: 1,
  tool: 'interact',          // interact | select | circle | rect | ellipse | poly | lasso
  newType: 'free',           // tipo de las zonas nuevas
  mode: 'live',              // live | loop
  playing: true,
  speed: 1,
  playhead: 0,               // posición dentro del bucle (s)
  set: {
    meshN: 60, iters: 3,
    loopDur: 4, fps: 30, warm: 6,
    radius: 70, strength: 1, dragMode: 'grab',
    autoDetail: 2, exciters: true, showZones: true, showMesh: false, showStats: false, preview: false,
    expFormat: 'gif', expSize: 640, expBg: '#ffffff', expTransparent: false, expReps: 2, gifQuality: 'balanced', grab3d: 60
  }
};

/* ---------- Presets físicos por zona ---------- */
const PHYS_KEYS = ['stiffness', 'damping', 'mass', 'bounce', 'propagation', 'volume'];
const PRESETS = {
  gelatina:   { label: 'Gelatina',    phys: { stiffness: .36, damping: .28, mass: 1.0, bounce: .80, propagation: .35, volume: .85 },
                ex: { type: 'pulse', mode: 'linear', amp: 30, angle: 90, period: 2.0, phase: 0, wave: .15, tip: 0, pivot: [0, 0] } },
  resorte:    { label: 'Resorte',     phys: { stiffness: .62, damping: .16, mass: .8,  bounce: .95, propagation: .10, volume: .30 },
                ex: { type: 'sine', mode: 'linear', amp: 42, angle: 90, period: 1.0, phase: 0, wave: 0, tip: .3, pivot: [0, 0.5] } },
  pendulo:    { label: 'Péndulo',     phys: { stiffness: .12, damping: .17, mass: 1.6, bounce: .85, propagation: .20, volume: .20 },
                ex: { type: 'sine', mode: 'rotate', amp: 40, angle: 0, period: 2.0, phase: 0, wave: 0, tip: 0, pivot: [0, -0.5] } },
  respiracion:{ label: 'Respiración', phys: { stiffness: .45, damping: .35, mass: 1.2, bounce: .20, propagation: .50, volume: .50 },
                ex: { type: 'sine', mode: 'radial', amp: 28, angle: 0, period: 4.0, phase: 0, wave: 0, tip: 0, pivot: [0, 0] } },
  viento:     { label: 'Viento',      phys: { stiffness: .22, damping: .20, mass: .6,  bounce: .60, propagation: .40, volume: .10 },
                ex: { type: 'noise', mode: 'linear', amp: 55, angle: 0, period: 4.0, phase: 0, wave: .6, tip: .7, pivot: [0, 0.5] } },
  latido:     { label: 'Latido',      phys: { stiffness: .50, damping: .30, mass: 1.0, bounce: .50, propagation: .40, volume: .60 },
                ex: { type: 'beat', mode: 'radial', amp: 38, angle: 0, period: 1.0, phase: 0, wave: 0, tip: 0, pivot: [0, 0] } },
  // Ojos: colocar una zona sobre cada ojo (con borde suave). "Parpadeo" aplasta la zona en vertical; "Mirada" la desplaza de lado a lado.
  parpadeo:   { label: 'Parpadeo',    phys: { stiffness: .8, damping: .30, mass: .5,  bounce: .10, propagation: .05, volume: 0 },
                ex: { type: 'pulse', mode: 'squash', amp: 100, angle: 0, period: 3.0, phase: 0, wave: 0, tip: 0, pivot: [0, 0] } },
  mirada:     { label: 'Mirada',      phys: { stiffness: .80, damping: .35, mass: .6,  bounce: .10, propagation: .05, volume: 0 },
                ex: { type: 'noise', mode: 'linear', amp: 20, angle: 0, period: 4.0, phase: 0, wave: 0, tip: 0, pivot: [0, 0] } }
};

const WAVE_TYPES = [['none', 'Ninguno'], ['sine', 'Onda senoidal'], ['pulse', 'Pulso'], ['noise', 'Ruido suave'], ['beat', 'Latido (doble pulso)']];
const EX_MODES = [['squash', 'Aplastar en vertical (parpadeo)'], ['linear', 'Lineal (empuje)'], ['radial', 'Radial (inflar/desinflar)'], ['rotate', 'Rotación (péndulo)']];
const PIVOTS = { center: [0, 0], top: [0, -0.5], bottom: [0, 0.5], left: [-0.5, 0], right: [0.5, 0] };
const PIVOT_LABELS = [['center', 'Centro'], ['top', 'Arriba'], ['bottom', 'Abajo'], ['left', 'Izquierda'], ['right', 'Derecha']];

function pivotName(p) {
  for (const k in PIVOTS) if (Math.abs(PIVOTS[k][0] - p[0]) < 1e-3 && Math.abs(PIVOTS[k][1] - p[1]) < 1e-3) return k;
  return 'center';
}

/** Forma de onda periódica. Devuelve una función f(fase) -> valor, con fase en ciclos. */
function makeWave(type, seed) {
  const frac = p => p - Math.floor(p);
  const bump = (p, c, sig) => { let d = frac(p) - c; d -= Math.round(d); return Math.exp(-d * d / (2 * sig * sig)); };
  switch (type) {
    case 'sine':  return p => Math.sin(TAU * p);
    case 'pulse': return p => bump(p, 0, 0.05);
    case 'beat':  return p => bump(p, 0, 0.035) + 0.7 * bump(p, 0.2, 0.045);
    case 'noise': {
      const H = [1, 2, 3, 5, 8], A = [1, .75, .5, .32, .18];
      const ph = H.map((h, i) => { const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return (s - Math.floor(s)) * TAU; });
      const norm = 1 / A.reduce((a, b) => a + b, 0) * 1.4;
      return p => { let s = 0; for (let i = 0; i < 5; i++) s += A[i] * Math.sin(TAU * H[i] * p + ph[i]); return s * norm; };
    }
    default: return () => 0;
  }
}
