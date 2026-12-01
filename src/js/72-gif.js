/* =====================================================================
   7b. CODIFICADOR GIF PROPIO (sin librerías ni red)
   - Una sola paleta global de 255 colores (mediana de corte sobre fotogramas de muestra) → sin parpadeo de colores
     entre fotogramas y sin cuantizar cada fotograma por separado.
   - Opacos: fotogramas diferenciales (solo se codifica el rectángulo que cambia; el resto es "transparente = sin cambio").
   - Con transparencia: cada fotograma recortado a su caja de píxeles visibles, con descarte 2.
   - LZW con tabla hash por "marcas" (sin reasignar memoria entre fotogramas).
   Es independiente del DOM: recibe RGBA (Uint8ClampedArray) y devuelve bytes.
   ===================================================================== */
const GIF_TRANSP = 255;   // índice reservado: transparente / "sin cambio"

/** Paleta global por mediana de corte sobre un histograma de 15 bits (5-5-5). `frames` = lista de RGBA. */
function gifBuildPalette(frames, maxColors = 255) {
  const hist = new Uint32Array(32768);
  let total = 0; for (const f of frames) total += f.length >> 2;
  const stride = Math.max(1, Math.floor(total / 600000));
  for (const f of frames) for (let i = 0; i < f.length; i += 4 * stride) { if (f[i + 3] < 128) continue; hist[(f[i] >> 3) << 10 | (f[i + 1] >> 3) << 5 | (f[i + 2] >> 3)]++; }
  const bins = []; for (let i = 0; i < 32768; i++) if (hist[i]) bins.push(i);
  const pal = new Uint8Array(256 * 3);
  if (!bins.length) return { pal, n: 1, lut: new Int16Array(32768).fill(0) };
  const rgb = b => [b >> 10, b >> 5 & 31, b & 31];
  const mkBox = list => {
    let pop = 0, lo = [31, 31, 31], hi = [0, 0, 0];
    for (const b of list) { pop += hist[b]; const c = rgb(b); for (let k = 0; k < 3; k++) { if (c[k] < lo[k]) lo[k] = c[k]; if (c[k] > hi[k]) hi[k] = c[k]; } }
    const rng = [(hi[0] - lo[0]) * 1.0, (hi[1] - lo[1]) * 1.15, (hi[2] - lo[2]) * 0.8];   // el ojo distingue más el verde
    const axis = rng[0] >= rng[1] && rng[0] >= rng[2] ? 0 : rng[1] >= rng[2] ? 1 : 2;
    return { list, pop, axis, score: list.length > 1 ? pop * (1 + rng[axis]) : 0 };
  };
  const boxes = [mkBox(bins)];
  while (boxes.length < maxColors) {
    let bi = -1, bs = 0; boxes.forEach((b, i) => { if (b.score > bs) { bs = b.score; bi = i; } });
    if (bi < 0) break;
    const b = boxes[bi], ax = b.axis, sh = [10, 5, 0][ax];
    const sorted = b.list.slice().sort((p, q) => ((p >> sh) & 31) - ((q >> sh) & 31));
    let acc = 0, cut = 1; for (let i = 0; i < sorted.length - 1; i++) { acc += hist[sorted[i]]; if (acc >= b.pop / 2) { cut = i + 1; break; } cut = i + 1; }
    boxes[bi] = mkBox(sorted.slice(0, cut)); boxes.push(mkBox(sorted.slice(cut)));
  }
  boxes.forEach((b, i) => {
    let r = 0, g = 0, bl = 0, p = 0;
    for (const bin of b.list) { const c = rgb(bin), w = hist[bin]; r += c[0] * w; g += c[1] * w; bl += c[2] * w; p += w; }
    pal[i * 3] = Math.min(255, Math.round(r / p * 8 + 4)); pal[i * 3 + 1] = Math.min(255, Math.round(g / p * 8 + 4)); pal[i * 3 + 2] = Math.min(255, Math.round(bl / p * 8 + 4));
  });
  return { pal, n: boxes.length, lut: new Int16Array(32768).fill(-1) };
}
/** Índice de paleta más cercano para un color de 15 bits (con caché en `pl.lut`). */
function gifNearest(pl, key) {
  const c = pl.lut[key]; if (c >= 0) return c;
  const r = (key >> 10) * 8 + 4, g = (key >> 5 & 31) * 8 + 4, b = (key & 31) * 8 + 4; let best = 0, bd = 1e9;
  for (let i = 0; i < pl.n; i++) { const dr = pl.pal[i * 3] - r, dg = pl.pal[i * 3 + 1] - g, db = pl.pal[i * 3 + 2] - b, d = 2 * dr * dr + 4 * dg * dg + 3 * db * db; if (d < bd) { bd = d; best = i; } }
  return pl.lut[key] = best;
}
/** RGBA → índices de paleta (GIF_TRANSP donde alfa < 128). */
function gifIndexFrame(rgba, pl, out) {
  const lut = pl.lut;
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
    if (rgba[i + 3] < 128) { out[j] = GIF_TRANSP; continue; }
    const key = (rgba[i] >> 3) << 10 | (rgba[i + 1] >> 3) << 5 | (rgba[i + 2] >> 3), c = lut[key];
    out[j] = c >= 0 ? c : gifNearest(pl, key);
  }
  return out;
}

class GifEncoder {
  /** @param {{w,h,palette,transparent:boolean,tolerance:number}} o  `transparent` → fotogramas con alfa (descarte 2); si no, diferenciales.
   *  `tolerance` (0 = sin pérdida): un píxel cuyo color cambia menos que esto respecto al mostrado se deja como está (ahorra mucho en degradados). */
  constructor({ w, h, palette, transparent, tolerance = 0 }) {
    this.tol = tolerance; this.w = w; this.h = h; this.pl = palette; this.transparent = !!transparent;
    this.prev = null; this.frames = []; this.tab = new Int32Array(1 << 20); this.stamps = new Int32Array(1 << 20); this.stamp = 0;
    this.cur = new Uint8Array(w * h);
  }
  /** Añade un fotograma (RGBA completo del lienzo) con retardo en centésimas. Devuelve el nº de bytes codificados. */
  addFrame(rgba, delayCs) {
    const { w, h } = this, cur = gifIndexFrame(rgba, this.pl, this.cur);
    let x0 = w, y0 = h, x1 = -1, y1 = -1, region, rw, rh, dispose;
    if (this.transparent) {            // caja de píxeles visibles
      for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) if (cur[o + x] !== GIF_TRANSP) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      dispose = 2;
    } else {                           // caja de píxeles que cambian respecto al fotograma anterior
      const pv = this.prev, same = this._same;
      if (!pv) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
      else for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) if (!same.call(this, cur[o + x], pv[o + x])) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      dispose = 1;
    }
    if (x1 < 0) {                      // nada cambia / nada visible
      if (!this.transparent && this.frames.length) { this.frames[this.frames.length - 1].delay += delayCs; return 0; }
      x0 = 0; y0 = 0; x1 = 0; y1 = 0; region = new Uint8Array([GIF_TRANSP]); rw = rh = 1;
    } else {
      rw = x1 - x0 + 1; rh = y1 - y0 + 1; region = new Uint8Array(rw * rh);
      const pv = this.transparent ? null : this.prev;
      if (!this.transparent && !pv) this.prev = new Uint8Array(w * h);
      const pr = this.prev;
      for (let y = 0; y < rh; y++) {
        const so = (y0 + y) * w + x0, d = y * rw;
        for (let x = 0; x < rw; x++) {
          const v = cur[so + x];
          if (pv && this._same(v, pv[so + x])) region[d + x] = GIF_TRANSP;
          else { region[d + x] = v; if (pr) pr[so + x] = v; }   // lo mostrado = lo codificado (así la tolerancia no acumula deriva)
        }
      }
    }
    const data = this._lzw(region);
    this.frames.push({ x: x0, y: y0, w: rw, h: rh, delay: delayCs, dispose, data });
    return data.reduce((n, c) => n + c.length, 0);
  }
  /** ¿Se ve igual el índice `a` (nuevo) que el `b` (ya mostrado)? */
  _same(a, b) {
    if (a === b) return true;
    const t = this.tol; if (!t || a === GIF_TRANSP || b === GIF_TRANSP) return false;
    const p = this.pl.pal, dr = p[a * 3] - p[b * 3], dg = p[a * 3 + 1] - p[b * 3 + 1], db = p[a * 3 + 2] - p[b * 3 + 2];
    return 2 * dr * dr + 4 * dg * dg + 3 * db * db <= t;
  }
  /** LZW de GIF (código mínimo 8). Devuelve los sub-bloques de datos (cada uno ≤ 255 bytes). */
  _lzw(idx) {
    const minCode = 8, clear = 256, eoi = 257, tab = this.tab, st = this.stamps, chunks = [];
    let block = new Uint8Array(255), bl = 0, cur = 0, shift = 0, size = minCode + 1, next = eoi + 1, stamp = ++this.stamp;
    const putByte = b => { block[bl++] = b; if (bl === 255) { chunks.push(block); block = new Uint8Array(255); bl = 0; } };
    const emit = code => { cur |= code << shift; shift += size; while (shift >= 8) { putByte(cur & 255); cur >>>= 8; shift -= 8; } };
    emit(clear);
    let ib = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = ib << 8 | k;
      if (st[key] === stamp) { ib = tab[key]; continue; }
      emit(ib);
      if (next === 4096) { emit(clear); next = eoi + 1; size = minCode + 1; stamp = ++this.stamp; }   // tabla llena → reinicio (las marcas invalidan la tabla sin borrarla)
      else { if (next >= (1 << size)) size++; tab[key] = next++; st[key] = stamp; }
      ib = k;
    }
    emit(ib); emit(eoi); if (shift > 0) putByte(cur & 255);
    if (bl) chunks.push(block.slice(0, bl));
    return chunks;
  }
  /** Serializa el GIF completo. `loops` = 0 → infinito. */
  finish(loops = 0) {
    const { w, h, pl } = this, parts = [], u16 = v => [v & 255, v >> 8 & 255];
    parts.push(Uint8Array.from([...'GIF89a'].map(c => c.charCodeAt(0))));
    parts.push(Uint8Array.from([...u16(w), ...u16(h), 0xF7, 0, 0]));            // pantalla lógica · tabla global de 256 colores
    const gct = new Uint8Array(768); gct.set(pl.pal.subarray(0, pl.n * 3)); parts.push(gct);
    parts.push(Uint8Array.from([0x21, 0xFF, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, ...u16(loops), 0]));
    for (const f of this.frames) {
      parts.push(Uint8Array.from([0x21, 0xF9, 4, f.dispose << 2 | 1, ...u16(Math.max(2, f.delay)), GIF_TRANSP, 0]));   // control gráfico: descarte, retardo, índice transparente
      parts.push(Uint8Array.from([0x2C, ...u16(f.x), ...u16(f.y), ...u16(f.w), ...u16(f.h), 0, 8]));
      for (const c of f.data) { parts.push(Uint8Array.of(c.length)); parts.push(c); }
      parts.push(Uint8Array.of(0));
    }
    parts.push(Uint8Array.of(0x3B));
    let n = 0; for (const p of parts) n += p.length;
    const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
}
