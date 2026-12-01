/**
 * Codificador GIF: se genera un GIF, se decodifica con un decodificador independiente (escrito aquí, compone
 * fotogramas con descartes y transparencia) y se compara con los píxeles originales.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../../src/js');
const code = readFileSync(join(SRC, '72-gif.js'), 'utf8') + '\n;globalThis.__g = { GifEncoder, gifBuildPalette };';
const ctx = { Math, Uint8Array, Uint8ClampedArray, Int16Array, Int32Array, Uint32Array, Array, Number }; ctx.globalThis = ctx;
vm.createContext(ctx); vm.runInContext(code, ctx);
const { GifEncoder, gifBuildPalette } = ctx.__g;

/** Decodificador GIF mínimo y estricto: devuelve [{rgba, delay}] ya compuestos sobre el lienzo. */
function decode(buf) {
  let p = 0; const u8 = () => buf[p++], u16 = () => { const v = buf[p] | buf[p + 1] << 8; p += 2; return v; };
  assert.equal(String.fromCharCode(...buf.slice(0, 6)), 'GIF89a'); p = 6;
  const W = u16(), H = u16(), flags = u8(); u8(); u8();
  const gct = flags & 0x80 ? buf.slice(p, p += 3 * (2 << (flags & 7))) : null;
  const canvas = new Uint8ClampedArray(W * H * 4), frames = []; let gce = null, loops = null;
  while (true) {
    const b = u8();
    if (b === 0x3B) break;
    if (b === 0x21) {
      const label = u8();
      if (label === 0xF9) { u8(); const pk = u8(), delay = u16(), tr = u8(); u8(); gce = { dispose: pk >> 2 & 7, hasT: pk & 1, delay, tr }; }
      else if (label === 0xFF) { const n = u8(); const id = String.fromCharCode(...buf.slice(p, p + n)); p += n; for (let s = u8(); s; s = u8()) { if (id === 'NETSCAPE2.0') loops = buf[p + 1] | buf[p + 2] << 8; p += s; } }
      else for (let s = u8(); s; s = u8()) p += s;
    } else if (b === 0x2C) {
      const x = u16(), y = u16(), w = u16(), h = u16(); assert.equal(u8(), 0); const minCode = u8();
      const bytes = []; for (let s = u8(); s; s = u8()) { for (let i = 0; i < s; i++) bytes.push(buf[p + i]); p += s; }
      const idx = lzwDecode(bytes, minCode, w * h); assert.equal(idx.length, w * h, 'tamaño de datos LZW');
      const saved = gce.dispose === 3 ? canvas.slice() : null;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const v = idx[j * w + i]; if (gce.hasT && v === gce.tr) continue;
        const o = ((y + j) * W + x + i) * 4; canvas[o] = gct[v * 3]; canvas[o + 1] = gct[v * 3 + 1]; canvas[o + 2] = gct[v * 3 + 2]; canvas[o + 3] = 255;
      }
      frames.push({ rgba: canvas.slice(), delay: gce.delay });
      if (gce.dispose === 2) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) canvas.fill(0, ((y + j) * W + x + i) * 4, ((y + j) * W + x + i) * 4 + 4);
      if (saved) canvas.set(saved);
    } else assert.fail('bloque desconocido 0x' + b.toString(16));
  }
  return { W, H, frames, loops };
}
function lzwDecode(bytes, minCode, n) {
  const clear = 1 << minCode, eoi = clear + 1; let size = minCode + 1, next = eoi + 1, bitBuf = 0, bits = 0, bi = 0;
  const dict = []; const reset = () => { dict.length = 0; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = dict[eoi] = null; size = minCode + 1; next = eoi + 1; };
  reset(); const out = []; let prev = null;
  while (out.length < n) {
    while (bits < size) { if (bi >= bytes.length) return out; bitBuf |= bytes[bi++] << bits; bits += 8; }
    const code = bitBuf & ((1 << size) - 1); bitBuf >>>= size; bits -= size;
    if (code === clear) { reset(); prev = null; continue; }
    if (code === eoi) break;
    let entry; if (code < next && dict[code]) entry = dict[code]; else { assert.ok(prev, 'código inválido'); entry = [...prev, prev[0]]; }
    for (const v of entry) out.push(v);
    if (prev && next < 4096) { dict[next++] = [...prev, entry[0]]; if (next === (1 << size) && size < 12) size++; }
    prev = entry;
  }
  return out;
}

function frameRGBA(W, H, t, alpha) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4; const inCircle = Math.hypot(x - (W / 2 + t * 6), y - H / 2) < H / 4;
    if (inCircle) { d[o] = 240; d[o + 1] = 80; d[o + 2] = 120; d[o + 3] = 255; }
    else if (alpha) { d[o + 3] = 0; }
    else { d[o] = 16 * (1 + (x >> 4) % 14); d[o + 1] = 16 * (1 + (y >> 4) % 14); d[o + 2] = 200; d[o + 3] = 255; }   // fondo con muchos colores estáticos
  }
  return d;
}
function encode(W, H, n, alpha) {
  const frames = Array.from({ length: n }, (_, t) => frameRGBA(W, H, t, alpha));
  const palette = gifBuildPalette(frames), enc = new GifEncoder({ w: W, h: H, palette, transparent: alpha });
  frames.forEach(f => enc.addFrame(f, 4)); return { bytes: enc.finish(0), frames, enc };
}
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i += 4) { if ((a[i + 3] < 128) !== (b[i + 3] < 128)) return 999; if (a[i + 3] >= 128) for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(a[i + k] - b[i + k])); } return m; };

test('GIF opaco: se decodifica igual que el original (error de color ≤ 6) y es infinito', () => {
  const { bytes, frames } = encode(96, 80, 12, false), g = decode(bytes);
  assert.equal(g.W, 96); assert.equal(g.H, 80); assert.equal(g.frames.length, 12); assert.equal(g.loops, 0);
  g.frames.forEach((f, i) => assert.ok(maxDiff(frames[i], f.rgba) <= 6, `fotograma ${i}: ${maxDiff(frames[i], f.rgba)}`));
});
test('GIF opaco: los fotogramas diferenciales pesan mucho menos que el primero', () => {
  const { enc } = encode(160, 120, 10, false);
  const first = enc.frames[0].data.reduce((s, c) => s + c.length, 0), rest = enc.frames.slice(1).map(f => f.data.reduce((s, c) => s + c.length, 0));
  assert.ok(Math.max(...rest) < first * 0.5, `primero ${first} B, siguientes ${rest}`);
  assert.ok(enc.frames.slice(1).every(f => f.w < 160 || f.h < 120), 'los recortes deberían ser menores que el lienzo');
});
test('GIF con transparencia: mismos píxeles visibles/transparentes en cada fotograma', () => {
  const { bytes, frames } = encode(80, 80, 8, true), g = decode(bytes);
  assert.equal(g.frames.length, 8);
  g.frames.forEach((f, i) => assert.ok(maxDiff(frames[i], f.rgba) <= 6, `fotograma ${i}`));
});
test('fotogramas idénticos consecutivos se fusionan sumando el retardo', () => {
  const f = frameRGBA(48, 48, 0, false), palette = gifBuildPalette([f]), enc = new GifEncoder({ w: 48, h: 48, palette, transparent: false });
  enc.addFrame(f, 5); enc.addFrame(f, 7); enc.addFrame(frameRGBA(48, 48, 3, false), 4);
  const g = decode(enc.finish(0)); assert.equal(g.frames.length, 2); assert.equal(g.frames[0].delay, 12);
});
test('paleta: una imagen de pocos colores se reproduce exacta', () => {
  const d = new Uint8ClampedArray(32 * 32 * 4); for (let i = 0; i < 32 * 32; i++) { const c = [[8, 8, 8], [248, 248, 248], [200, 40, 40]][i % 3]; d.set([...c, 255], i * 4); }
  const palette = gifBuildPalette([d]), enc = new GifEncoder({ w: 32, h: 32, palette, transparent: false }); enc.addFrame(d, 5);
  const g = decode(enc.finish(0)); assert.ok(maxDiff(d, g.frames[0].rgba) <= 4);
});
