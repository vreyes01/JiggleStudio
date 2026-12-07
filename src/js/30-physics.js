/* =====================================================================
   3. MOTOR DE FÍSICA · cuerpo blando con Verlet + XPBD
   ---------------------------------------------------------------------
   · Malla regular de N×M nodos sobre la imagen (≈60 nodos en el lado mayor).
   · Cada nodo "libre" tiene un resorte hacia su posición de reposo (más el
     desplazamiento del excitador), amortiguación por velocidad (distinta al
     ir y al volver = "rebote") y masa.
   · Restricciones XPBD (independientes del nº de iteraciones y del paso):
       - estructurales (vecinos 4-conexos)       → coherencia de la tela
       - de cizalla (diagonales)                  → evita que se "pliegue"
       - de flexión (vecino a distancia 2)        → suaviza curvaturas
       - de ÁREA por celda                        → conserva el volumen (gelatina)
   · Amortiguación por propagación: suavizado laplaciano de las velocidades,
     de modo que el movimiento viaja como una onda por la zona.
   · Paso de tiempo fijo (120 Hz) con acumulador en el bucle principal.
   ===================================================================== */
const kHomeOf = s => 25 * Math.pow(800, s);     // rigidez del resorte de reposo
const kEdgeOf = s => 80 * Math.pow(500, s);     // rigidez de las aristas
const cDampOf = d => 0.15 + 18 * Math.pow(d, 1.6);
const kVolOf  = v => 40 * Math.pow(400, v);
const EDGE_FACTOR = [1.0, 0.7, 0.3];            // estructural, cizalla, flexión

class World {
  constructor() {
    this.count = 0; this.t = 0; this.exciteOn = true; this.iters = 3;
    this.exc = []; this.syncZ = []; this.grab = null; this.nAct = 0; this.hasProp = false;
    this.nE = 0; this.nC = 0;
  }

  /* ---------- creación de la malla ---------- */
  init(W, H, N) {
    this.W = W; this.H = H;
    const long = Math.max(W, H), short = Math.min(W, H);
    const nLong = clamp(Math.round(N), 8, 160);
    const h = long / (nLong - 1);
    const nShort = Math.max(4, Math.round(short / h) + 1);
    const nx = this.nx = W >= H ? nLong : nShort;
    const ny = this.ny = W >= H ? nShort : nLong;
    const n = this.count = nx * ny;
    this.sx = W / (nx - 1); this.sy = H / (ny - 1);
    const F64 = Float64Array, F32 = Float32Array;
    this.rx = new F64(n); this.ry = new F64(n);
    this.x = new F64(n); this.y = new F64(n); this.px = new F64(n); this.py = new F64(n);
    this.vxA = new F64(n); this.vyA = new F64(n); this.tx = new F64(n); this.ty = new F64(n);
    this.uv = new F32(2 * n); this.restDisp = new F32(2 * n); this.disp = new F32(2 * n);
    // elevación 3D del agarre (px hacia el espectador), su velocidad/objetivo y el sombreado resultante por nodo
    this.lift = new F32(n); this.liftV = new F32(n); this.liftT = new F32(n); this.shade = new F32(n); this.depth = new F32(n);
    this.liftIdx = null; this.liftOn = false; this.liftC = [0, 0]; this.shadeVer = 0; this.k3d = 1;
    this.dw = new F32(n); this.w = new F32(n); this.kh = new F32(n);
    this.cOut = new F32(n); this.cRet = new F32(n); this.beta = new F32(n);
    this.kE = new F32(n); this.vol = new F32(n);
    this.act = new Int32Array(n); this.nAct = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, X = i * this.sx, Y = j * this.sy;
      this.rx[k] = this.x[k] = this.px[k] = X; this.ry[k] = this.y[k] = this.py[k] = Y;
      this.uv[2 * k] = X / W; this.uv[2 * k + 1] = Y / H;
      this.restDisp[2 * k] = this.disp[2 * k] = X; this.restDisp[2 * k + 1] = this.disp[2 * k + 1] = Y;
    }
    this._topology();
    this.exc = []; this.grab = null; this.t = 0; this.nE = this.nC = 0;
  }

  /** Topología estática: todas las aristas y celdas posibles de la malla. */
  _topology() {
    const { nx, ny, rx, ry } = this;
    const A = [], B = [], T = [], CA = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (i < nx - 1) { A.push(k); B.push(k + 1); T.push(0); }
      if (j < ny - 1) { A.push(k); B.push(k + nx); T.push(0); }
      if (i < nx - 1 && j < ny - 1) { A.push(k); B.push(k + nx + 1); T.push(1); A.push(k + 1); B.push(k + nx); T.push(1); CA.push(k); }
      if (i < nx - 2) { A.push(k); B.push(k + 2); T.push(2); }
      if (j < ny - 2) { A.push(k); B.push(k + 2 * nx); T.push(2); }
    }
    const m = A.length, L = new Float32Array(m);
    for (let e = 0; e < m; e++) L[e] = Math.hypot(rx[A[e]] - rx[B[e]], ry[A[e]] - ry[B[e]]);
    this.eAll = { A: Int32Array.from(A), B: Int32Array.from(B), T: Uint8Array.from(T), L, n: m };
    this.cAll = Int32Array.from(CA);
  }

  reset() {
    const n = this.count;
    for (let k = 0; k < n; k++) { this.x[k] = this.px[k] = this.rx[k]; this.y[k] = this.py[k] = this.ry[k]; }
    this.vxA.fill(0); this.vyA.fill(0); this.disp.set(this.restDisp);
    if (this.lamE) this.lamE.fill(0); if (this.lamC) this.lamC.fill(0);
    this.t = 0; this.grab = null; this._clearLift();
  }

  /* ---------- reconstrucción a partir de las zonas ---------- */
  rebuild(zones, set) {
    const { nx, ny, count: n, sx, sy } = this;
    this.iters = set.iters;
    const fProd = new Float32Array(n).fill(1), aProd = new Float32Array(n).fill(1), sw = new Float32Array(n);
    const aK = new Float32Array(n), aE = new Float32Array(n), aC = new Float32Array(n), aM = new Float32Array(n),
          aB = new Float32Array(n), aP = new Float32Array(n), aV = new Float32Array(n);
    this.exc = []; this.syncZ = [];
    const minF = 0.75 * Math.max(sx, sy);
    for (const z of zones) {
      const sd = makeSDF(z), f = Math.max(z.feather, minF);
      const R = 0.5 * Math.hypot(z.w, z.h) + f + 2;
      const i0 = Math.max(0, Math.floor((z.cx - R) / sx)), i1 = Math.min(nx - 1, Math.ceil((z.cx + R) / sx));
      const j0 = Math.max(0, Math.floor((z.cy - R) / sy)), j1 = Math.min(ny - 1, Math.ceil((z.cy + R) / sy));
      const anchor = z.type === 'anchor';
      const kH = kHomeOf(z.stiffness), kE = kEdgeOf(z.stiffness), c = cDampOf(z.damping);
      const mass = clamp(z.mass, 0.1, 10);
      const wantEx = !anchor && z.ex.type !== 'none' && z.ex.amp > 0;
      const idx = [], wt = [], sIdx = [], sWt = [], wantSync = !anchor && (z.sync | 0) > 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        const m = smoothstep(f, -f, sd(this.rx[k], this.ry[k]));
        if (m < 0.002) continue;
        if (anchor) { aProd[k] *= (1 - m); continue; }
        fProd[k] *= (1 - m); sw[k] += m;
        aK[k] += m * kH; aE[k] += m * kE; aC[k] += m * c; aM[k] += m * mass;
        aB[k] += m * z.bounce; aP[k] += m * z.propagation; aV[k] += m * z.volume;
        if (wantEx) { idx.push(k); wt.push(m); }
        if (wantSync) { sIdx.push(k); sWt.push(m); }
      }
      if (sIdx.length) this.syncZ.push({ g: z.sync | 0, idx: Int32Array.from(sIdx), wgt: Float32Array.from(sWt), gain: clamp((z.syncAmt == null ? 80 : z.syncAmt) / 100, 0, 1) * 0.95, mx: 0, my: 0 });
      if (idx.length) this.exc.push(this._makeExciter(z, idx, wt, set));
    }

    // parámetros finales por nodo + lista de nodos activos
    let nAct = 0, hasProp = false;
    const { w, dw, kh, cOut, cRet, beta, kEd, vol } = { w: this.w, dw: this.dw, kh: this.kh, cOut: this.cOut, cRet: this.cRet, beta: this.beta, kEd: this.kE, vol: this.vol };
    for (let k = 0; k < n; k++) {
      const fm = 1 - fProd[k], am = 1 - aProd[k], d = fm * (1 - am);
      if (d > 0.01 && sw[k] > 0) {
        const s = sw[k], mass = aM[k] / s;
        dw[k] = d; w[k] = 1 / mass;
        kh[k] = Math.min(aK[k] / s / mass, 40000);
        cOut[k] = aC[k] / s; cRet[k] = cOut[k] * (1 - 0.9 * aB[k] / s);
        beta[k] = aP[k] / s * 0.25; if (beta[k] > 0.002) hasProp = true;
        kEd[k] = aE[k] / s; vol[k] = aV[k] / s;
        this.act[nAct++] = k;
      } else {
        if (w[k] > 0 || dw[k] > 0) { this.x[k] = this.px[k] = this.rx[k]; this.y[k] = this.py[k] = this.ry[k]; }
        dw[k] = 0; w[k] = 0; beta[k] = 0;
      }
    }
    this.nAct = nAct; this.hasProp = hasProp;
    this.vxA.fill(0); this.vyA.fill(0);
    this.disp.set(this.restDisp);

    // restricciones de distancia compactas (solo las que tocan algún nodo libre)
    const E = this.eAll; let nE = 0;
    for (let e = 0; e < E.n; e++) if (w[E.A[e]] > 0 || w[E.B[e]] > 0) nE++;
    this.ea = new Int32Array(nE); this.eb = new Int32Array(nE); this.el = new Float32Array(nE);
    this.eal = new Float32Array(nE); this.lamE = new Float32Array(nE);
    let q = 0;
    for (let e = 0; e < E.n; e++) {
      const a = E.A[e], b = E.B[e];
      if (!(w[a] > 0 || w[b] > 0)) continue;
      const ka = w[a] > 0 ? kEd[a] : 0, kb = w[b] > 0 ? kEd[b] : 0;
      const ke = (ka && kb) ? 0.5 * (ka + kb) : (ka || kb);
      this.ea[q] = a; this.eb[q] = b; this.el[q] = E.L[e];
      this.eal[q] = 1 / (ke * EDGE_FACTOR[E.T[e]] * DT * DT);
      q++;
    }
    this.nE = nE;

    // restricciones de área (volumen) por celda
    const C = this.cAll, area0 = this.sx * this.sy, invH = 1 / Math.sqrt(area0);
    const keep = [];
    for (let c = 0; c < C.length; c++) {
      const a = C[c], nodes = [a, a + 1, a + nx + 1, a + nx];
      let sv = 0, na = 0;
      for (const k of nodes) if (w[k] > 0) { sv += vol[k]; na++; }
      if (na && sv / na > 0.02) keep.push(a, sv / na);
    }
    const nC = keep.length / 2;
    this.ca = new Int32Array(nC); this.cal = new Float32Array(nC); this.lamC = new Float32Array(nC);
    for (let c = 0; c < nC; c++) { this.ca[c] = keep[2 * c]; this.cal[c] = 1 / (kVolOf(keep[2 * c + 1]) * DT * DT); }
    this.cArea0 = area0; this.cInvH = invH; this.nC = nC;
  }

  _makeExciter(z, idx, wt, set) {
    const ex = z.ex, c = Math.cos(z.rot), s = Math.sin(z.rot);
    const pxl = ex.pivot[0] * z.w, pyl = ex.pivot[1] * z.h;
    const pvx = z.cx + pxl * c - pyl * s, pvy = z.cy + pxl * s + pyl * c;
    const half = Math.max(z.w, z.h) / 2 || 1;
    const ang = rad(ex.angle), dx = Math.cos(ang), dy = Math.sin(ang);
    const n = idx.length;
    const e = {
      idx: Int32Array.from(idx), wgt: Float32Array.from(wt),
      ox: new Float32Array(n), oy: new Float32Array(n), wp: new Float32Array(n), tipw: new Float32Array(n),
      mode: ex.mode === 'linear' ? 0 : ex.mode === 'radial' ? 1 : ex.mode === 'squash' ? 3 : 2, cr: c, sr: s,
      dx, dy, wave: ex.wave, phase: ex.phase,
      period: zonePeriod(ex, set.loopDur),
      ampPx: ex.amp / 100 * 0.08 * SIM, ampScale: ex.amp / 100 * 0.25, ampAng: ex.amp / 100 * 0.6, ampSq: ex.amp / 100 * 1.0,
      fn: makeWave(ex.type, z.id)
    };
    let maxd = 1e-6;
    for (let q = 0; q < n; q++) {
      const k = idx[q], ox = this.rx[k] - pvx, oy = this.ry[k] - pvy;
      e.ox[q] = ox; e.oy[q] = oy;
      const d = Math.hypot(ox, oy); if (d > maxd) maxd = d;
      e.wp[q] = e.mode === 0 ? (ox * dx + oy * dy) / half : d / half;
    }
    for (let q = 0; q < n; q++) {
      const d = Math.hypot(e.ox[q], e.oy[q]) / maxd;
      e.tipw[q] = (1 - ex.tip) + ex.tip * clamp(d, 0, 1);
    }
    return e;
  }

  /* ---------- un paso de simulación (DT fijo) ---------- */
  step() {
    const { x, y, px, py, rx, ry, act, nAct, kh, cOut, cRet, w, tx, ty } = this;
    const dt2 = DT * DT;
    if (this.liftOn) this._stepLift();
    const useEx = this.exciteOn && this.exc.length > 0, useSync = this.syncZ.length > 1;
    const useT = useEx || useSync;
    if (useT) { tx.fill(0); ty.fill(0); }
    if (useEx) this._excite();
    if (useSync) this._sync();

    // 1) integración de Verlet con resorte de reposo y amortiguación asimétrica (rebote)
    for (let q = 0; q < nAct; q++) {
      const i = act[q], xi = x[i], yi = y[i];
      const vx = xi - px[i], vy = yi - py[i];
      const c = (vx * (xi - rx[i]) + vy * (yi - ry[i])) < 0 ? cRet[i] : cOut[i];   // volviendo → menos amortiguación
      const f = 1 / (1 + c * DT), k = kh[i];
      let gx = rx[i], gy = ry[i];
      if (useT) { gx += tx[i]; gy += ty[i]; }
      px[i] = xi; py[i] = yi;
      x[i] = xi + vx * f + k * (gx - xi) * dt2;
      y[i] = yi + vy * f + k * (gy - yi) * dt2;
    }

    // 2) restricciones XPBD (Gauss-Seidel)
    const nE = this.nE, nC = this.nC, ea = this.ea, eb = this.eb, el = this.el, eal = this.eal, lamE = this.lamE;
    const ca = this.ca, cal = this.cal, lamC = this.lamC, nx = this.nx, A0 = this.cArea0, invH = this.cInvH;
    lamE.fill(0); lamC.fill(0);
    const grab = this.grab;
    for (let it = 0; it < this.iters; it++) {
      if (grab) this._applyGrab();
      for (let e = 0; e < nE; e++) {
        const a = ea[e], b = eb[e];
        const dx = x[a] - x[b], dy = y[a] - y[b];
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1e-9) continue;
        const wa = w[a], wb = w[b], al = eal[e];
        const dl = (-(d - el[e]) - al * lamE[e]) / (wa + wb + al);
        lamE[e] += dl;
        const s = dl / d;
        x[a] += wa * s * dx; y[a] += wa * s * dy;
        x[b] -= wb * s * dx; y[b] -= wb * s * dy;
      }
      for (let c = 0; c < nC; c++) {
        const i0 = ca[c], i1 = i0 + 1, i2 = i0 + nx + 1, i3 = i0 + nx;
        const d1x = x[i2] - x[i0], d1y = y[i2] - y[i0], d2x = x[i3] - x[i1], d2y = y[i3] - y[i1];
        const A = 0.5 * (d1x * d2y - d1y * d2x);
        const C = (A - A0) * invH, hf = 0.5 * invH;
        const g0x = -d2y * hf, g0y = d2x * hf, g2x = d2y * hf, g2y = -d2x * hf;
        const g1x = d1y * hf, g1y = -d1x * hf, g3x = -d1y * hf, g3y = d1x * hf;
        const w0 = w[i0], w1 = w[i1], w2 = w[i2], w3 = w[i3], al = cal[c];
        const sum = w0 * (g0x * g0x + g0y * g0y) + w1 * (g1x * g1x + g1y * g1y) + w2 * (g2x * g2x + g2y * g2y) + w3 * (g3x * g3x + g3y * g3y);
        const dl = (-C - al * lamC[c]) / (sum + al);
        lamC[c] += dl;
        x[i0] += w0 * dl * g0x; y[i0] += w0 * dl * g0y;
        x[i1] += w1 * dl * g1x; y[i1] += w1 * dl * g1y;
        x[i2] += w2 * dl * g2x; y[i2] += w2 * dl * g2y;
        x[i3] += w3 * dl * g3x; y[i3] += w3 * dl * g3y;
      }
    }

    // 3) propagación: suavizado laplaciano de las velocidades (viscosidad entre vecinos)
    if (this.hasProp) {
      const vxA = this.vxA, vyA = this.vyA, beta = this.beta, ny = this.ny;
      for (let q = 0; q < nAct; q++) { const i = act[q]; vxA[i] = x[i] - px[i]; vyA[i] = y[i] - py[i]; }
      for (let q = 0; q < nAct; q++) {
        const i = act[q], b = beta[i]; if (b <= 0) continue;
        const gi = i % nx, gj = (i - gi) / nx;
        let sxv = 0, syv = 0, cnt = 0;
        if (gi > 0) { sxv += vxA[i - 1]; syv += vyA[i - 1]; cnt++; }
        if (gi < nx - 1) { sxv += vxA[i + 1]; syv += vyA[i + 1]; cnt++; }
        if (gj > 0) { sxv += vxA[i - nx]; syv += vyA[i - nx]; cnt++; }
        if (gj < ny - 1) { sxv += vxA[i + nx]; syv += vyA[i + nx]; cnt++; }
        const vx = vxA[i], vy = vyA[i];
        px[i] = x[i] - (vx + b * (sxv / cnt - vx));
        py[i] = y[i] - (vy + b * (syv / cnt - vy));
      }
    }

    // 4) seguridad numérica
    const lim = SIM * 0.6;
    for (let q = 0; q < nAct; q++) {
      const i = act[q], dx = x[i] - rx[i], dy = y[i] - ry[i];
      if (!(dx * dx + dy * dy < lim * lim)) { this._panic(); break; }
    }
    this.t += DT;
  }

  _panic() { const t = this.t; this.reset(); this.t = t; }

  /** Sincronía: cada zona toma como objetivo el desplazamiento medio de las demás zonas de su grupo,
   *  así que si una se mueve (cursor, excitador o rebote) las enlazadas la siguen en la misma dirección. */
  _sync() {
    const { x, y, rx, ry, w, tx, ty } = this, Z = this.syncZ, sum = {}, cnt = {};
    for (const z of Z) {
      let sx = 0, sy = 0, sw = 0;
      for (let q = 0; q < z.idx.length; q++) { const i = z.idx[q]; if (!(w[i] > 0)) continue; const m = z.wgt[q]; sx += (x[i] - rx[i]) * m; sy += (y[i] - ry[i]) * m; sw += m; }
      z.mx = sw ? sx / sw : 0; z.my = sw ? sy / sw : 0;
      const s = sum[z.g] || (sum[z.g] = [0, 0]); s[0] += z.mx; s[1] += z.my; cnt[z.g] = (cnt[z.g] || 0) + 1;
    }
    for (const z of Z) {
      const n = cnt[z.g]; if (n < 2) continue;
      const ox = (sum[z.g][0] - z.mx) / (n - 1) * z.gain, oy = (sum[z.g][1] - z.my) / (n - 1) * z.gain;
      for (let q = 0; q < z.idx.length; q++) { const i = z.idx[q]; if (!(w[i] > 0)) continue; tx[i] += ox * z.wgt[q]; ty[i] += oy * z.wgt[q]; }
    }
  }

  _excite() {
    const { tx, ty, w } = this, t = this.t;
    for (const e of this.exc) {
      const base = t / e.period + e.phase, n = e.idx.length, idx = e.idx, wgt = e.wgt, fn = e.fn;
      const flat = e.wave === 0, s0 = flat ? fn(base) : 0;
      for (let q = 0; q < n; q++) {
        const i = idx[q]; if (!(w[i] > 0)) continue;
        const s = (flat ? s0 : fn(base + e.wave * e.wp[q])) * wgt[q];
        if (e.mode === 0) { const a = e.ampPx * s * e.tipw[q]; tx[i] += e.dx * a; ty[i] += e.dy * a; }
        else if (e.mode === 1) { const a = e.ampScale * s; tx[i] += e.ox[q] * a; ty[i] += e.oy[q] * a; }
        else if (e.mode === 3) {   // parpadeo: acerca los nodos al eje horizontal de la zona (en su eje local Y)
          const yl = -e.ox[q] * e.sr + e.oy[q] * e.cr, a = -yl * e.ampSq * s;
          tx[i] += -e.sr * a; ty[i] += e.cr * a; }
        else { const th = e.ampAng * s, c = Math.cos(th), sn = Math.sin(th);
          tx[i] += e.ox[q] * (c - 1) - e.oy[q] * sn; ty[i] += e.ox[q] * sn + e.oy[q] * (c - 1); }
      }
    }
  }

  /* ---------- posiciones para dibujar (interpoladas entre pasos) ---------- */
  fillDisplay(alpha = 1, out = this.disp, fromRest = false) {
    const { x, y, px, py, rx, ry, dw, act, nAct } = this;
    if (fromRest) out.set(this.restDisp);
    for (let q = 0; q < nAct; q++) {
      const i = act[q], d = dw[i];
      const xi = px[i] + (x[i] - px[i]) * alpha, yi = py[i] + (y[i] - py[i]) * alpha;
      out[2 * i] = rx[i] + d * (xi - rx[i]);
      out[2 * i + 1] = ry[i] + d * (yi - ry[i]);
    }
    if (this.liftOn && out === this.disp) this._applyLift(out);
    return out;
  }

  /* ---------- interacción ---------- */
  _range(cx, cy, R) {
    return [Math.max(0, Math.floor((cx - R) / this.sx)), Math.min(this.nx - 1, Math.ceil((cx + R) / this.sx)),
            Math.max(0, Math.floor((cy - R) / this.sy)), Math.min(this.ny - 1, Math.ceil((cy + R) / this.sy))];
  }
  /** Barrido: añade velocidad proporcional al desplazamiento del cursor. */
  swipe(cx, cy, R, dx, dy, gain) {
    const [i0, i1, j0, j1] = this._range(cx, cy, R), R2 = R * R;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * this.nx + i; if (!(this.w[k] > 0)) continue;
      const ddx = this.x[k] - cx, ddy = this.y[k] - cy, d2 = ddx * ddx + ddy * ddy; if (d2 >= R2) continue;
      const q = 1 - d2 / R2, f = q * q * gain * this.w[k];
      this.px[k] -= dx * f; this.py[k] -= dy * f;
    }
  }
  /** Golpe radial: empuja los nodos hacia fuera desde el punto. */
  poke(cx, cy, R, strength) {
    const [i0, i1, j0, j1] = this._range(cx, cy, R), R2 = R * R;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * this.nx + i; if (!(this.w[k] > 0)) continue;
      const ddx = this.x[k] - cx, ddy = this.y[k] - cy, d2 = ddx * ddx + ddy * ddy; if (d2 >= R2) continue;
      const d = Math.sqrt(d2) || 1, q = 1 - d2 / R2, f = q * q * strength * this.w[k];
      this.px[k] -= ddx / d * f; this.py[k] -= ddy / d * f;
    }
  }
  /** Agarra la imagen en (cx, cy). Los nodos cercanos siguen al cursor con una caída suave (mayor radio cuanto más se estira). */
  beginGrab(cx, cy, R) {
    const RM = R * 1.9, [i0, i1, j0, j1] = this._range(cx, cy, RM), RM2 = RM * RM, gi = [], gd = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * this.nx + i; if (!(this.w[k] > 0)) continue;
      const ddx = this.rx[k] + (this.x[k] - this.rx[k]) * this.dw[k] - cx, ddy = this.ry[k] + (this.y[k] - this.ry[k]) * this.dw[k] - cy, d2 = ddx * ddx + ddy * ddy;
      if (d2 >= RM2) continue;
      gi.push(k); gd.push(Math.sqrt(d2));
    }
    if (!gi.length) return false;
    const n = gi.length, g = { gi: Int32Array.from(gi), d0: Float32Array.from(gd), wt: new Float32Array(n), x0: new Float64Array(n), y0: new Float64Array(n), R, reff: R, eng: 0, ox: cx, oy: cy, dx: 0, dy: 0 };
    for (let q = 0; q < n; q++) { g.x0[q] = this.x[gi[q]]; g.y0[q] = this.y[gi[q]]; }
    // los nodos de un agarre anterior que aún se están asentando se conservan en la lista de elevación
    const mark = new Uint8Array(this.count), all = [];
    for (const k of gi) { mark[k] = 1; all.push(k); }
    if (this.liftIdx) for (const k of this.liftIdx) if (!mark[k]) { mark[k] = 1; all.push(k); }
    this.liftIdx = Int32Array.from(all); this.liftOn = true; this.liftC = [cx, cy];
    this.grab = g; return true;
  }
  updateGrab(cx, cy) { if (this.grab) { this.grab.dx = cx - this.grab.ox; this.grab.dy = cy - this.grab.oy; } }
  endGrab() { if (this.grab && this.liftIdx) for (const k of this.liftIdx) this.liftT[k] = 0; this.grab = null; }
  _applyGrab() {
    const g = this.grab, x = this.x, y = this.y, dw = this.dw, dist = Math.hypot(g.dx, g.dy), R = g.R;
    // estirar más → el área afectada crece y la elevación aumenta (con un mínimo para que "agarrar" ya se note)
    const s = smooth01(dist / (R * 1.25)); g.reff = R * (1 + 0.75 * s); g.eng = 0.4 + 0.6 * smooth01(dist / (R * 1.1));
    const lmax = R * 0.62 * g.eng * this.k3d;
    for (let q = 0; q < g.gi.length; q++) {
      const i = g.gi[q], wq = smoother01(1 - g.d0[q] / g.reff); g.wt[q] = wq;
      const gain = wq / Math.max(0.35, dw[i]);
      x[i] += (g.x0[q] + g.dx * gain - x[i]) * 0.4;
      y[i] += (g.y0[q] + g.dy * gain - y[i]) * 0.4;
      this.liftT[i] = wq * lmax;
    }
    this.liftC[0] = g.ox + g.dx; this.liftC[1] = g.oy + g.dy;
  }
  /** Elevación hacia el espectador: muelle amortiguado por nodo (rebota un poco al soltar). */
  _stepLift() {
    const idx = this.liftIdx, z = this.lift, v = this.liftV, T = this.liftT, W2 = 26 * 26, C = 2 * 0.5 * 26; let energy = 0;
    for (let q = 0; q < idx.length; q++) {
      const k = idx[q]; v[k] += ((T[k] - z[k]) * W2 - C * v[k]) * DT; z[k] += v[k] * DT;
      energy += Math.abs(z[k]) + Math.abs(v[k]) * 0.05;
    }
    if (!this.grab && energy < 0.05 * idx.length * 0.01 + 0.02) this._clearLift();
  }
  _clearLift() {
    if (this.lift) { this.lift.fill(0); this.liftV.fill(0); this.liftT.fill(0); if (this.liftOn) { this.shade.fill(0); this.depth.fill(0); this.shadeVer++; } }
    this.liftIdx = null; this.liftOn = false;
  }
  /** Perspectiva (los puntos elevados se agrandan alrededor del cursor) y sombreado por pendiente. Solo sobre `this.disp`. */
  _applyLift(out) {
    const idx = this.liftIdx; if (!idx) return;
    const { lift, dw, shade, nx, sx, sy } = this, D = Math.max(this.W, this.H) * 1.1, cx = this.liftC[0], cy = this.liftC[1];
    const Lx = -0.45, Ly = -0.55, Lz = 0.70, k2 = 1.0;
    for (let q = 0; q < idx.length; q++) {
      const k = idx[q], z = lift[k] * dw[k]; this.depth[k] = z;
      if (z > 1e-3 || z < -1e-3) { const f = D / (D - z); out[2 * k] = cx + (out[2 * k] - cx) * f; out[2 * k + 1] = cy + (out[2 * k + 1] - cy) * f; }
      const zl = k % nx > 0 ? lift[k - 1] : lift[k], zr = k % nx < nx - 1 ? lift[k + 1] : lift[k], zu = k >= nx ? lift[k - nx] : lift[k], zd = k + nx < this.count ? lift[k + nx] : lift[k];
      const gx = (zr - zl) / (2 * sx) * k2, gy = (zd - zu) / (2 * sy) * k2, inv = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      shade[k] = ((-gx * Lx - gy * Ly + Lz) * inv - Lz) * 1.2;
    }
    this.shadeVer++;
  }
  /** Sacudida aleatoria: campo de velocidades suave + golpes. */
  shake(power = 1) {
    const r = () => Math.random() * TAU, p1 = r(), p2 = r(), p3 = r(), p4 = r();
    const bx = (Math.random() - .5) * 5 * power, by = (Math.random() - .5) * 5 * power;
    for (let q = 0; q < this.nAct; q++) {
      const i = this.act[q], X = this.rx[i], Y = this.ry[i], wi = this.w[i];
      const vx = (bx + 3.2 * power * Math.sin(X * 0.011 + p1 + 1.4 * Math.sin(Y * 0.008 + p2))) * wi;
      const vy = (by + 3.2 * power * Math.sin(Y * 0.012 + p3 + 1.4 * Math.sin(X * 0.009 + p4))) * wi;
      this.px[i] -= vx; this.py[i] -= vy;
    }
    for (let n = 0; n < 4; n++) {
      const k = this.nAct ? this.act[(Math.random() * this.nAct) | 0] : 0;
      this.poke(this.rx[k], this.ry[k], 120, (4 + Math.random() * 6) * power);
    }
  }
}
