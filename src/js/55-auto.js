/* =====================================================================
 *  MODO AUTOMÁTICO · análisis de la imagen y creación de zonas
 *  1) separa el sujeto del fondo (canal alfa o color de los bordes)
 *  2) detecta apéndices (mechones, brazos, colas, orejas…) y les pone un péndulo con raíz en el cuerpo
 *  3) detecta un par de ojos (manchas oscuras compactas) y les da parpadeo sincronizado
 *  4) crea una zona de respiración para el cuerpo
 *  Todo es heurístico y local: las zonas resultantes se pueden editar como cualquier otra.
 * ===================================================================== */
const Auto = (() => {
  const AN = 176;   // lado mayor del análisis

  /** Distancia de chaflán (3-4) al valor "falso" más cercano. */
  function chamfer(mask, W, H, inside) {
    const INF = 1e6, d = new Float32Array(W * H);
    for (let i = 0; i < d.length; i++) d[i] = (mask[i] ? inside : !inside) ? INF : 0;
    // si inside=true: distancia de cada punto activo al más cercano inactivo (borde); si false: distancia desde puntos inactivos a activos
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; let v = d[i]; if (!v) continue;
      if (x > 0) v = Math.min(v, d[i - 1] + 3);
      if (y > 0) { v = Math.min(v, d[i - W] + 3); if (x > 0) v = Math.min(v, d[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4); }
      d[i] = v;
    }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x; let v = d[i]; if (!v) continue;
      if (x < W - 1) v = Math.min(v, d[i + 1] + 3);
      if (y < H - 1) { v = Math.min(v, d[i + W] + 3); if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4); if (x > 0) v = Math.min(v, d[i + W - 1] + 4); }
      d[i] = v;
    }
    for (let i = 0; i < d.length; i++) d[i] = d[i] >= INF ? INF : d[i] / 3;
    return d;
  }
  /** Componentes conexas (8 vecinos). Devuelve lista con área, bbox y píxeles. */
  function components(mask, W, H) {
    const lab = new Int32Array(W * H).fill(-1), out = [], stack = [];
    for (let s = 0; s < W * H; s++) {
      if (!mask[s] || lab[s] >= 0) continue;
      const id = out.length, px = []; let x0 = W, y0 = H, x1 = 0, y1 = 0;
      stack.push(s); lab[s] = id;
      while (stack.length) {
        const p = stack.pop(); px.push(p); const x = p % W, y = (p / W) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx; if (mask[q] && lab[q] < 0) { lab[q] = id; stack.push(q); }
        }
      }
      out.push({ id, px, area: px.length, x0, y0, x1, y1 });
    }
    return out;
  }
  function morph(mask, W, H, grow) {   // dilatación (grow) o erosión 3x3
    const o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let hit = grow ? 0 : 1;
      for (let dy = -1; dy <= 1 && (grow ? !hit : hit); dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, v = (nx < 0 || ny < 0 || nx >= W || ny >= H) ? 0 : mask[ny * W + nx];
        if (grow ? v : !v) { hit = grow ? 1 : 0; break; }
      }
      o[y * W + x] = hit;
    }
    return o;
  }

  /** Máscara del sujeto. */
  function subjectMask(d, W, H, hasAlpha) {
    const m = new Uint8Array(W * H);
    if (hasAlpha) { for (let i = 0; i < W * H; i++) m[i] = d[i * 4 + 3] > 40 ? 1 : 0; }
    else {
      const bx = [], by = [], bz = [];
      const add = (x, y) => { const i = (y * W + x) * 4; bx.push(d[i]); by.push(d[i + 1]); bz.push(d[i + 2]); };
      for (let x = 0; x < W; x++) { add(x, 0); add(x, H - 1); } for (let y = 1; y < H - 1; y++) { add(0, y); add(W - 1, y); }
      const med = a => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
      const mr = med(bx), mg = med(by), mb = med(bz);
      let sd = 0; for (let i = 0; i < bx.length; i++) sd += Math.hypot(bx[i] - mr, by[i] - mg, bz[i] - mb); sd /= bx.length;
      if (sd > 40) return null;   // fondo demasiado variado para separarlo con un color
      const thr = Math.max(34, sd * 3.2);
      for (let i = 0; i < W * H; i++) m[i] = Math.hypot(d[i * 4] - mr, d[i * 4 + 1] - mg, d[i * 4 + 2] - mb) > thr ? 1 : 0;
    }
    // limpieza: apertura+cierre ligeros, mayor componente y relleno de huecos
    let mm = morph(morph(m, W, H, false), W, H, true); mm = morph(morph(mm, W, H, true), W, H, false);
    const comps = components(mm, W, H); if (!comps.length) return null;
    comps.sort((a, b) => b.area - a.area);
    const keep = new Uint8Array(W * H); const total = W * H;
    for (const c of comps) { if (c.area < comps[0].area * 0.15 && c !== comps[0]) break; for (const p of c.px) keep[p] = 1; }
    // huecos: lo que no es alcanzable desde el borde
    const inv = new Uint8Array(W * H); for (let i = 0; i < total; i++) inv[i] = keep[i] ? 0 : 1;
    const outside = new Uint8Array(W * H), st = [];
    for (let x = 0; x < W; x++) { st.push(x, (H - 1) * W + x); } for (let y = 0; y < H; y++) { st.push(y * W, y * W + W - 1); }
    while (st.length) { const p = st.pop(); if (!inv[p] || outside[p]) continue; outside[p] = 1; const x = p % W, y = (p / W) | 0; if (x > 0) st.push(p - 1); if (x < W - 1) st.push(p + 1); if (y > 0) st.push(p - W); if (y < H - 1) st.push(p + W); }
    let area = 0; for (let i = 0; i < total; i++) { keep[i] = outside[i] ? 0 : 1; area += keep[i]; }
    return { mask: keep, area: area / total };
  }

  /** Momentos de un conjunto de píxeles → elipse orientada. */
  function fitEllipse(px, W) {
    let n = px.length, sx = 0, sy = 0; for (const p of px) { sx += p % W; sy += (p / W) | 0; }
    const cx = sx / n, cy = sy / n; let a = 0, b = 0, c = 0;
    for (const p of px) { const x = (p % W) - cx, y = ((p / W) | 0) - cy; a += x * x; b += x * y; c += y * y; }
    a /= n; b /= n; c /= n;
    const th = 0.5 * Math.atan2(2 * b, a - c), co = Math.cos(th), si = Math.sin(th);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const p of px) { const x = (p % W) - cx, y = ((p / W) | 0) - cy, u = x * co + y * si, v = -x * si + y * co; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const ccx = cx + (u0 + u1) / 2 * co - (v0 + v1) / 2 * si, ccy = cy + (u0 + u1) / 2 * si + (v0 + v1) / 2 * co;
    return { cx: ccx, cy: ccy, th, u0, u1, v0, v1, len: u1 - u0, thick: v1 - v0, co, si, mx: cx, my: cy };
  }

  /** Ojos: manchas oscuras, compactas y emparejadas, dentro del sujeto. */
  function findEyes(d, W, H, mask, bbox) {
    const lum = new Float32Array(W * H), vals = [];
    for (let i = 0; i < W * H; i++) { lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; if (mask[i]) vals.push(lum[i]); }
    if (vals.length < 50) return null;
    vals.sort((a, b) => a - b);
    const T = Math.min(95, vals[Math.floor(vals.length * 0.12)] + 28);
    const dark = new Uint8Array(W * H); const bh = bbox.y1 - bbox.y0 + 1, bw = bbox.x1 - bbox.x0 + 1;
    for (let y = bbox.y0 + Math.floor(bh * 0.12); y <= bbox.y0 + Math.floor(bh * 0.78); y++) for (let x = bbox.x0; x <= bbox.x1; x++) { const i = y * W + x; if (mask[i] && lum[i] < T) dark[i] = 1; }
    const area = vals.length, cands = [];
    for (const c of components(dark, W, H)) {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, fill = c.area / (w * h);
      if (c.area < area * 0.0025 || c.area > area * 0.06 || fill < 0.5 || w / h < 0.35 || w / h > 3 || w > bw * 0.3) continue;
      cands.push({ cx: (c.x0 + c.x1 + 1) / 2, cy: (c.y0 + c.y1 + 1) / 2, w, h, a: c.area });
    }
    let best = null, bestS = 0;
    for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
      const A = cands[i], B = cands[j], r = Math.min(A.a, B.a) / Math.max(A.a, B.a), avgH = (A.h + B.h) / 2, avgW = (A.w + B.w) / 2;
      const dx = Math.abs(A.cx - B.cx), dy = Math.abs(A.cy - B.cy);
      if (r < 0.5 || dy > avgH * 0.7 || dx < avgW * 1.3 || dx > bw * 0.7) continue;
      const s = (A.a + B.a) * r; if (s > bestS) { bestS = s; best = A.cx < B.cx ? [A, B] : [B, A]; }
    }
    return best;
  }


  /* ---------- análisis detallado: regiones de color ---------- */
  function rgb2lab(r, g, b) {
    const f = v => { v /= 255; return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92; };
    const R = f(r), G = f(g), B = f(b);
    const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
    const g3 = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    return [116 * g3(Y) - 16, 500 * (g3(X) - g3(Y)), 200 * (g3(Y) - g3(Z))];
  }
  /** k-means determinista (semillas por punto más lejano) sobre los píxeles del sujeto. Devuelve etiquetas por píxel (-1 fuera). */
  function colorLabels(d, W, H, mask, k) {
    const P = []; for (let i = 0; i < W * H; i++) if (mask[i]) P.push(i);
    const F = new Float32Array(P.length * 3);
    P.forEach((p, j) => { const l = rgb2lab(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]); F[j * 3] = l[0] * 0.9; F[j * 3 + 1] = l[1]; F[j * 3 + 2] = l[2]; });
    const N = P.length, C = [];
    // primera semilla: color mediano en luminosidad; el resto: el más lejano a las ya elegidas
    const order = Array.from({ length: N }, (_, j) => j).sort((a, b) => F[a * 3] - F[b * 3]); C.push(F.slice(order[N >> 1] * 3, order[N >> 1] * 3 + 3));
    const dmin = new Float32Array(N).fill(1e9);
    while (C.length < k) {
      const c = C[C.length - 1]; let bi = 0, bd = -1;
      for (let j = 0; j < N; j += 2) { const dd = (F[j * 3] - c[0]) ** 2 + (F[j * 3 + 1] - c[1]) ** 2 + (F[j * 3 + 2] - c[2]) ** 2; if (dd < dmin[j]) dmin[j] = dd; if (dmin[j] > bd) { bd = dmin[j]; bi = j; } }
      if (bd < 60) break; C.push(F.slice(bi * 3, bi * 3 + 3));
    }
    const lab = new Int16Array(N);
    for (let it = 0; it < 10; it++) {
      const sum = C.map(() => [0, 0, 0, 0]);
      for (let j = 0; j < N; j++) {
        let b = 0, bd = 1e12; for (let c = 0; c < C.length; c++) { const dd = (F[j * 3] - C[c][0]) ** 2 + (F[j * 3 + 1] - C[c][1]) ** 2 + (F[j * 3 + 2] - C[c][2]) ** 2; if (dd < bd) { bd = dd; b = c; } }
        lab[j] = b; const q = sum[b]; q[0] += F[j * 3]; q[1] += F[j * 3 + 1]; q[2] += F[j * 3 + 2]; q[3]++;
      }
      C.forEach((c, i) => { const q = sum[i]; if (q[3]) { c[0] = q[0] / q[3]; c[1] = q[1] / q[3]; c[2] = q[2] / q[3]; } });
    }
    const L = new Int16Array(W * H).fill(-1); P.forEach((p, j) => { L[p] = lab[j]; });
    return { L, centers: C };
  }
  /** Filtro de moda 3x3 (quita motas); si only >= 0 solo reasigna esas etiquetas. */
  function modeFilter(L, W, H, only) {
    const O = L.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (L[i] < 0 || (only !== undefined && !only.has(L[i]))) continue;
      const cnt = {}; let best = L[i], bc = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = L[i + dy * W + dx]; if (v < 0 || (only !== undefined && only.has(v))) continue; const c = (cnt[v] = (cnt[v] || 0) + 1); if (c > bc) { bc = c; best = v; } }
      if (bc > 0) O[i] = best;
    }
    return O;
  }
  /** Contorno exterior de una componente (Moore) → polígono en píxeles de análisis. */
  function traceOuter(cc, W, H, inComp) {
    let s = cc.px[0]; for (const p of cc.px) if (p < s) s = p;
    const sx = s % W, sy = (s / W) | 0, dirs = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
    const fg = (x, y) => x >= 0 && y >= 0 && x < W && y < H && inComp[y * W + x];
    let cx = sx, cy = sy, bx = sx - 1, by = sy; const out = [[cx + 0.5, cy + 0.5]]; let guard = 0;
    do {
      const k = dirs.findIndex(q => cx + q[0] === bx && cy + q[1] === by); let found = false;
      for (let i = 1; i <= 8; i++) {
        const q = dirs[(k + i) % 8], nx = cx + q[0], ny = cy + q[1];
        if (fg(nx, ny)) { const pq = dirs[(k + i - 1) % 8]; bx = cx + pq[0]; by = cy + pq[1]; cx = nx; cy = ny; found = true; break; }
      }
      if (!found) break; out.push([cx + 0.5, cy + 0.5]);
    } while ((cx !== sx || cy !== sy) && ++guard < 40000);
    return out;
  }
  /** RDP para un contorno cerrado: se parte por el punto más lejano del inicio (si no, la "recta" inicio→fin sería nula). */
  function simplifyClosed(pts, tol) {
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
    if (pts.length < 4) return pts;
    let m = 0, md = -1; for (let i = 1; i < pts.length; i++) { const dd = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (dd > md) { md = dd; m = i; } }
    const a = simplifyPath(pts.slice(0, m + 1), tol), b = simplifyPath(pts.slice(m).concat([pts[0]]), tol);
    return a.concat(b.slice(1, -1));
  }
  function smoothPoly(pts, it) {   // suavizado de esquinas (Chaikin) para que el borde no sea escalonado
    let P = pts;
    for (let t = 0; t < it; t++) { const Q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } P = Q; }
    return P;
  }
  function eyeZones(eyes, sc) {
    return eyes.map((q, i) => {
      const z = newZone('ellipse', { name: i ? 'Ojo derecho' : 'Ojo izquierdo', type: 'free', cx: q.cx * sc, cy: q.cy * sc, rot: 0, w: q.w * 1.55 * sc, h: q.h * 1.8 * sc, feather: Math.max(8, q.h * 0.35 * sc) });
      applyPreset(z, 'parpadeo'); z.sync = 1; z.syncAmt = 90; return z;
    });
  }

  /** Divide el sujeto en regiones de color y asigna a cada una un papel (rostro, pelo, ropa, detalle) y un movimiento. */
  function regionZones(d, W, H, mask, n, sc, eyes, dCore, notes, level) {
    const k = [0, 6, 9, 12][level] || 9;
    let { L, centers } = colorLabels(d, W, H, mask, k);
    // unir centros casi idénticos
    const map = centers.map((_, i) => i);
    for (let i = 0; i < centers.length; i++) for (let j = 0; j < i; j++) if (map[j] === j && Math.hypot(centers[i][0] - centers[j][0], centers[i][1] - centers[j][1], centers[i][2] - centers[j][2]) < 9) { map[i] = j; break; }
    for (let i = 0; i < L.length; i++) if (L[i] >= 0) L[i] = map[L[i]];
    // clusters "línea" (finos, p. ej. contornos): se rellenan con sus vecinos
    const thin = new Set();
    for (let c = 0; c < centers.length; c++) {
      if (map[c] !== c) continue; const m = new Uint8Array(W * H); let a = 0; for (let i = 0; i < L.length; i++) if (L[i] === c) { m[i] = 1; a++; }
      if (!a || a > n * 0.2) continue; const dtc = chamfer(m, W, H, true); let t = 0; for (let i = 0; i < L.length; i++) if (m[i] && dtc[i] <= 1.6) t++;
      if (t / a > 0.8) thin.add(c);
    }
    if (thin.size && thin.size < centers.length) for (let pass = 0; pass < 10; pass++) L = modeFilter(L, W, H, thin);
    L = modeFilter(modeFilter(L, W, H), W, H);
    // regiones
    const regs = [], minA = n * (level >= 3 ? 0.004 : level === 2 ? 0.007 : 0.015);
    const ids = new Set(); for (let i = 0; i < L.length; i++) if (L[i] >= 0) ids.add(L[i]);
    for (const c of ids) {
      const m = new Uint8Array(W * H); for (let i = 0; i < L.length; i++) if (L[i] === c) m[i] = 1;
      for (const cc of components(m, W, H)) if (cc.area >= minA) { cc.mask = m; cc.c = c; regs.push(cc); }
    }
    regs.sort((a, b) => b.area - a.area); regs.length = Math.min(regs.length, [0, 7, 11, 15][level] || 11);
    if (regs.length < 3) return null;
    // geometría de referencia
    let cxs = 0, cys = 0, cn = 0; for (let i = 0; i < W * H; i++) if (mask[i]) { cxs += i % W; cys += (i / W) | 0; cn++; }
    const ref = { x: cxs / cn, y: cys / cn };
    let head = null;
    if (eyes) { const mx = (eyes[0].cx + eyes[1].cx) / 2, my = (eyes[0].cy + eyes[1].cy) / 2, span = Math.abs(eyes[1].cx - eyes[0].cx); head = { x: mx, y: my, r: Math.max(span * 1.5, 6) }; ref.x = mx; ref.y = my + head.r * 0.5; }
    // región del rostro: la que domina bajo/entre los ojos
    let faceReg = null;
    if (head) {
      const votes = new Map();
      for (let dy = 0; dy <= Math.round(head.r * 0.6); dy++) for (let dx = -3; dx <= 3; dx++) { const x = Math.round(head.x) + dx, y = Math.round(head.y) + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const l = L[y * W + x]; if (l >= 0) votes.set(l, (votes.get(l) || 0) + 1); }
      let bv = 0, bl = -1; votes.forEach((v, l) => { if (v > bv) { bv = v; bl = l; } });
      faceReg = regs.find(r => r.c === bl && r.mask[Math.round(head.y + head.r * 0.2) * W + Math.round(head.x)]) || regs.find(r => r.c === bl) || null;
    }
    const zones = [], tol = Math.max(1.1, 0.011 * Math.max(W, H));
    let hairN = 0, bodyN = 0, partN = 0;
    regs.forEach((rg, idx) => {
      const e = fitEllipse(rg.px, W), elong = e.len / Math.max(1, e.thick);
      if (eyes && eyes.some(q => Math.abs(e.mx - q.cx) < q.w * 0.9 && Math.abs(e.my - q.cy) < q.h * 0.9)) return;   // pupilas/iris: ya los cubre la zona de parpadeo
      let poly = traceOuter(rg, W, H, rg.mask); if (poly.length < 6) return;
      poly = simplifyClosed(poly, tol); if (poly.length < 3) return; poly = smoothPoly(poly, 1);
      const wp = poly.map(q => [q[0] * sc, q[1] * sc]);
      const feather = clamp(Math.sqrt(rg.area) * sc * 0.12, 5, 34);
      const z = zoneFromPoints('poly', wp, { type: 'free', feather });
      // punto de la región más cercano al centro del sujeto/cabeza = raíz natural de un balanceo
      let rx = e.mx, ry = e.my, bd = 1e9; for (const p of rg.px) { const dd = Math.hypot((p % W) - ref.x, ((p / W) | 0) - ref.y); if (dd < bd) { bd = dd; rx = p % W; ry = (p / W) | 0; } }
      const pivot = [clamp(((rx + 0.5) * sc - z.cx) / z.w, -0.5, 0.5), clamp(((ry + 0.5) * sc - z.cy) / z.h, -0.5, 0.5)];
      const sizeF = Math.sqrt(rg.area / n), dist = bd / Math.max(W, H);
      const isFace = faceReg && rg === faceReg;
      const aboveEyes = head && e.my < head.y + head.r * 0.35 && Math.abs(e.mx - head.x) < head.r * 2.6;
      const belowHead = head ? e.my > head.y + head.r * 0.9 : e.my > ref.y + (H * 0.1);
      const ph = (rg.mask && (e.mx / W) * 0.35 + idx * 0.07) % 1;
      if (isFace) {
        z.name = 'Rostro'; applyPreset(z, 'respiracion'); z.ex.amp = 7; z.ex.period = 4.2; z.stiffness = .7; z.propagation = .6;
      } else if (head ? aboveEyes : (elong > 1.7 && dist > 0.08)) {
        z.name = 'Pelo ' + (++hairN);
        if (elong > 1.8) { applyPreset(z, 'pendulo'); z.ex.pivot = pivot; z.ex.amp = clamp(16 + Math.sqrt(rg.area / n) * 60, 16, 38); z.ex.period = 2.2 + (idx % 3) * 0.4; z.ex.wave = .2; }
        else { applyPreset(z, 'viento'); z.ex.pivot = pivot; z.ex.amp = 24; z.ex.tip = .6; z.ex.period = 3.6 + (idx % 3) * 0.5; }
        z.ex.phase = ph;
      } else if (belowHead || sizeF > 0.35) {
        z.name = (head ? 'Ropa ' : 'Cuerpo ') + (++bodyN); applyPreset(z, bodyN % 2 ? 'respiracion' : 'gelatina'); z.ex.amp = 12; z.ex.period = 4; z.ex.phase = ph; z.stiffness = .5;
        if (z.ex.mode === 'linear') z.ex.pivot = [0, -0.5];
      } else {
        z.name = 'Detalle ' + (++partN);
        if (elong > 1.4) { applyPreset(z, 'pendulo'); z.ex.pivot = pivot; z.ex.amp = 26; z.ex.period = 2 + (idx % 3) * 0.5; }
        else { applyPreset(z, 'resorte'); z.ex.amp = 16; z.ex.period = 1.6 + (idx % 3) * 0.3; z.ex.tip = 0; z.ex.pivot = [0, 0]; z.ex.mode = 'radial'; }
        z.ex.phase = ph;
      }
      zones.push(z);
    });
    return zones.length >= 3 ? zones : null;
  }

  function analyze(level) {
    if (level == null) level = S.set.autoDetail == null ? 2 : S.set.autoDetail;
    const img = S.img; if (!img) return { err: 'Carga una imagen primero.' };
    const k = AN / Math.max(img.w, img.h), W = Math.max(8, Math.round(img.w * k)), H = Math.max(8, Math.round(img.h * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img.work, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, sc = img.w / W;   // píxeles de análisis → unidades de simulación
    const sm = subjectMask(d, W, H, img.hasAlpha);
    const zones = [], notes = [];
    let mask, area;
    let simple = false;
    if (!sm || sm.area < 0.03 || sm.area > 0.72) {
      simple = true; notes.push('Fondo demasiado complejo para separar el sujeto: creé solo una zona general. Prueba con un PNG sin fondo o dibuja las zonas a mano.');
      mask = new Uint8Array(W * H); area = 0.4;
      const cx = W / 2, cy = H / 2, rx = W * 0.33, ry = H * 0.33;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) mask[y * W + x] = 1;
    } else { mask = sm.mask; area = sm.area; }
    // bbox y núcleo
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0;
    for (let i = 0; i < W * H; i++) if (mask[i]) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; n++; }
    const bbox = { x0, y0, x1, y1 };
    const dt = chamfer(mask, W, H, true); let maxD = 0; for (let i = 0; i < dt.length; i++) if (mask[i] && dt[i] > maxD) maxD = dt[i];
    const r = Math.max(2, maxD * 0.42);
    const eroded = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) eroded[i] = mask[i] && dt[i] >= r ? 1 : 0;
    const dCore = chamfer(eroded, W, H, false);      // distancia al núcleo erosionado
    const core = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) core[i] = dCore[i] <= r + 0.5 && mask[i] ? 1 : 0;   // apertura morfológica
    const app = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) app[i] = mask[i] && !core[i] ? 1 : 0;

    let eyes0 = null;
    if (!simple) eyes0 = findEyes(d, W, H, mask, bbox);
    if (!simple && level > 0) {
      let rz = null; try { rz = regionZones(d, W, H, mask, n, sc, eyes0, dCore, notes, level); } catch (e) { console.error(String(e && e.stack || e)); }
      if (rz) {
        const all = rz.concat(eyes0 ? eyeZones(eyes0, sc) : []);
        if (!eyes0) notes.push('No encontré un par de ojos claros; puedes añadirlos a mano con el preset «Parpadeo».');
        return { zones: all, notes, appendages: rz.length, eyes: !!eyes0, detailed: true };
      }
      notes.push('No pude separar regiones de color; usé el modo básico.');
    }
    // --- cuerpo ---
    const corePx = []; for (let i = 0; i < W * H; i++) if (core[i]) corePx.push(i);
    if (corePx.length > 20) {
      const e = fitEllipse(corePx, W);
      const z = newZone('ellipse', { name: 'Cuerpo', type: 'free', cx: e.cx * sc, cy: e.cy * sc, rot: e.th, w: Math.max(40, e.len * 0.95 * sc), h: Math.max(40, e.thick * 0.95 * sc), feather: Math.max(20, r * 1.4 * sc) });
      applyPreset(z, 'respiracion'); z.ex.amp = 14; z.ex.period = 4; z.stiffness = .5; zones.push(z);
    }
    if (simple) return { zones, notes, appendages: 0, eyes: false };
    // --- apéndices ---
    const comps = components(app, W, H).filter(cc => cc.area >= n * 0.012 && Math.max(cc.x1 - cc.x0, cc.y1 - cc.y0) >= r * 0.9).sort((a, b) => b.area - a.area).slice(0, 6);
    comps.forEach((cc, idx) => {
      const e = fitEllipse(cc.px, W);
      // raíz: el extremo del eje mayor más cercano al núcleo
      let sMin = 0, nMin = 0, sMax = 0, nMax = 0;
      for (const p of cc.px) { const x = (p % W) - e.mx, y = ((p / W) | 0) - e.my, u = x * e.co + y * e.si; if (u < e.u0 + e.len * 0.25) { sMin += dCore[p]; nMin++; } else if (u > e.u1 - e.len * 0.25) { sMax += dCore[p]; nMax++; } }
      const rootMin = (sMin / Math.max(1, nMin)) <= (sMax / Math.max(1, nMax));
      const len = Math.max(e.len, e.thick), thick = Math.min(e.len, e.thick);
      const z = newZone('ellipse', { name: 'Apéndice ' + (idx + 1), type: 'free', cx: e.cx * sc, cy: e.cy * sc, rot: e.th, w: e.len * 1.12 * sc, h: Math.max(e.thick * 1.25, e.len * 0.28) * sc, feather: Math.max(10, thick * 0.35 * sc) });
      applyPreset(z, 'pendulo');
      z.ex.pivot = [rootMin ? -0.5 : 0.5, 0]; z.ex.amp = clamp(14 + len / Math.max(W, H) * 60, 14, 42);
      z.ex.period = 2 + (idx % 3) * 0.5; z.ex.phase = (idx * 0.19) % 1; z.ex.wave = 0.2;
      zones.push(z);
    });
    // --- ojos ---
    const eyes = eyes0;
    if (eyes) eyeZones(eyes, sc).forEach(z => zones.push(z));
    if (eyes) {   // pelo: la franja sobre los ojos, con la raíz abajo
      const top = bbox.y0, eyeTop = Math.min(eyes[0].cy - eyes[0].h / 2, eyes[1].cy - eyes[1].h / 2), bot = eyeTop - 0.3 * Math.max(eyes[0].h, eyes[1].h), hh = bot - top;
      if (hh > (bbox.y1 - bbox.y0) * 0.08) {
        const mx = (eyes[0].cx + eyes[1].cx) / 2, wdt = Math.min(bbox.x1 - bbox.x0 + 1, Math.max((bbox.x1 - bbox.x0 + 1) * 0.85, (eyes[1].cx - eyes[0].cx) * 2.4));
        const z = newZone('ellipse', { name: 'Pelo', type: 'free', cx: mx * sc, cy: (top + bot) / 2 * sc, rot: 0, w: wdt * sc, h: hh * sc, feather: Math.max(10, hh * 0.18 * sc) });
        applyPreset(z, 'viento'); z.ex.amp = 22; z.ex.pivot = [0, 0.5]; z.ex.tip = 0.6; z.ex.period = 4; zones.push(z);
      }
    }
    if (!eyes) notes.push('No encontré un par de ojos claros; puedes añadirlos a mano con el preset «Parpadeo».');
    return { zones, notes, appendages: comps.length, eyes: !!eyes };
  }

  /** Aplica el resultado: reemplaza las zonas (el modo actual, tiempo real o bucle, no cambia). */
  async function run() {
    if (!S.img) { toast('Carga una imagen primero.', 'err'); return; }
    if (S.zones.length && !(await askConfirm('Modo automático', 'Se reemplazarán las zonas actuales por las que detecte la imagen. Puedes deshacer con Ctrl+Z.'))) return;
    toast('Analizando imagen…');
    await new Promise(r => setTimeout(r, 30));
    let res; try { res = analyze(); } catch (e) { console.error(e); toast('No se pudo analizar la imagen.', 'err'); return; }
    if (res.err || !res.zones.length) { toast(res.err || 'No encontré nada que animar.', 'err'); return; }
    S.zones = res.zones; S.selId = res.zones[0].id;
    markPhys(); commit(); refreshAll();
    S.set.exciters = true;
    if (S.mode === 'loop') scheduleBake(30);   // en tiempo real las zonas se animan al instante; el bucle solo se recalcula si ya estás en él
    toast(`Auto: ${res.zones.length} zonas${res.detailed ? ' por regiones de color' : ' · ' + res.appendages + ' apéndice(s)'}${res.eyes ? ' · ojos' : ''}` + (res.notes.length ? ' · ' + res.notes[0] : ''), 'ok');
  }
  return { analyze, run };
})();
