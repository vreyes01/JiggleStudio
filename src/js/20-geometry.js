/* =====================================================================
   2. GEOMETRÍA DE ZONAS · modelo, distancias con signo, rutas
   Cada zona vive en una caja local [-w/2,w/2]x[-h/2,h/2] transformada por
   (cx, cy, rot). Polígonos y lazos guardan sus puntos normalizados en [-.5,.5].
   ===================================================================== */
const KIND_NAMES = { circle: 'Círculo', rect: 'Rectángulo', ellipse: 'Elipse', poly: 'Polígono', lasso: 'Forma libre' };

function newZone(kind, props) {
  const z = {
    id: S.nextId++, name: '', kind, type: S.newType,
    cx: 0, cy: 0, rot: 0, w: 100, h: 100, pts: null,
    feather: 40,
    stiffness: .4, damping: .25, mass: 1, bounce: .6, propagation: .3, volume: .6,
    preset: 'gelatina', sync: 0, syncAmt: 80,
    ex: clone(PRESETS.gelatina.ex)
  };
  Object.assign(z, props || {});
  if (!z.name) z.name = KIND_NAMES[kind] + ' ' + z.id;
  return z;
}

function applyPreset(z, key) {
  const p = PRESETS[key]; if (!p) return;
  Object.assign(z, p.phys);
  z.ex = clone(p.ex);
  z.preset = key;
}

/** Distancia con signo (negativa dentro) al borde de la zona, en unidades de simulación. */
function makeSDF(z) {
  const c = Math.cos(z.rot), s = Math.sin(z.rot), cx = z.cx, cy = z.cy;
  const hw = Math.max(1e-3, z.w / 2), hh = Math.max(1e-3, z.h / 2);
  switch (z.kind) {
    case 'circle': {
      const r = Math.max(hw, hh);
      return (x, y) => Math.hypot(x - cx, y - cy) - r;
    }
    case 'ellipse':
      return (x, y) => {
        const dx = x - cx, dy = y - cy, lx = dx * c + dy * s, ly = -dx * s + dy * c;
        const k = Math.hypot(lx / hw, ly / hh);
        if (k < 1e-6) return -Math.min(hw, hh);
        const gx = lx / (hw * hw * k), gy = ly / (hh * hh * k);
        return (k - 1) / Math.hypot(gx, gy);
      };
    case 'rect':
      return (x, y) => {
        const dx = x - cx, dy = y - cy, lx = Math.abs(dx * c + dy * s) - hw, ly = Math.abs(-dx * s + dy * c) - hh;
        return Math.hypot(Math.max(lx, 0), Math.max(ly, 0)) + Math.min(Math.max(lx, ly), 0);
      };
    default: { // poly | lasso
      const n = z.pts.length, X = new Float64Array(n), Y = new Float64Array(n);
      for (let i = 0; i < n; i++) { X[i] = z.pts[i][0] * z.w; Y[i] = z.pts[i][1] * z.h; }
      return (x, y) => {
        const dx = x - cx, dy = y - cy, lx = dx * c + dy * s, ly = -dx * s + dy * c;
        let d2 = Infinity, inside = false;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const ax = X[j], ay = Y[j], bx = X[i], by = Y[i];
          const ex = bx - ax, ey = by - ay, wx = lx - ax, wy = ly - ay;
          const len2 = ex * ex + ey * ey;
          const t = len2 > 0 ? clamp((wx * ex + wy * ey) / len2, 0, 1) : 0;
          const qx = wx - ex * t, qy = wy - ey * t, q = qx * qx + qy * qy;
          if (q < d2) d2 = q;
          if ((ay > ly) !== (by > ly) && lx < (bx - ax) * (ly - ay) / (by - ay) + ax) inside = !inside;
        }
        const d = Math.sqrt(d2);
        return inside ? -d : d;
      };
    }
  }
}

/** Traza el contorno de la zona en un contexto 2D (en coordenadas de simulación). */
function tracePath(g, z) {
  g.save();
  g.translate(z.cx, z.cy); g.rotate(z.rot);
  g.beginPath();
  const hw = z.w / 2, hh = z.h / 2;
  if (z.kind === 'circle') g.arc(0, 0, Math.max(hw, hh), 0, TAU);
  else if (z.kind === 'ellipse') g.ellipse(0, 0, hw, hh, 0, 0, TAU);
  else if (z.kind === 'rect') g.rect(-hw, -hh, z.w, z.h);
  else { z.pts.forEach((p, i) => i ? g.lineTo(p[0] * z.w, p[1] * z.h) : g.moveTo(p[0] * z.w, p[1] * z.h)); g.closePath(); }
  g.restore();
}

/** Normaliza una lista de puntos del mundo en una zona poly/lasso (centro + caja local). */
function zoneFromPoints(kind, worldPts, props) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of worldPts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const w = Math.max(8, x1 - x0), h = Math.max(8, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const pts = worldPts.map(p => [(p[0] - cx) / w, (p[1] - cy) / h]);
  return newZone(kind, Object.assign({ cx, cy, w, h, pts }, props || {}));
}

/** Simplificación Ramer–Douglas–Peucker (para el lazo). */
function simplifyPath(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let md = 0, mi = -1;
    const ax = pts[a][0], ay = pts[a][1], bx = pts[b][0], by = pts[b][1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
