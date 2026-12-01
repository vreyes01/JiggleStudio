/** Pruebas de extremo a extremo: la app construida (dist/index.html) en Chromium real. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, newPage, loadImage } from './helpers.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

test('arranca vacío, con la pantalla de bienvenida y sin errores', async () => {
  const { page, errors } = await newPage(browser);
  assert.equal(await page.evaluate(() => window.__jiggle.S.img), null);
  assert.ok(await page.isVisible('#empty'));
  assert.ok(!(await page.isVisible('#zoomBar')));
  assert.match(await page.evaluate(() => window.__jiggle.version), /^\d+\.\d+\.\d+/);
  assert.deepEqual(errors, []);
});

test('carga un PNG con transparencia: adopta la proporción y activa exportar con transparencia', async () => {
  const { page, errors } = await newPage(browser);
  await loadImage(page, { w: 1200, h: 800, alpha: true });
  const r = await page.evaluate(() => ({ hasAlpha: __jiggle.S.img.hasAlpha, asp: __jiggle.S.img.w / __jiggle.S.img.h, transp: __jiggle.S.set.expTransparent }));
  assert.equal(r.hasAlpha, true); assert.ok(Math.abs(r.asp - 1.5) < 0.01); assert.equal(r.transp, true);
  assert.ok(!(await page.isVisible('#empty')));
  assert.deepEqual(errors, []);
});

test('zoom con la rueda mantiene fijo el punto bajo el cursor; «Ajustar» vuelve a 100 %', async () => {
  const { page, errors } = await newPage(browser);
  await loadImage(page);
  const r = await page.locator('#stage').boundingBox(), x = r.x + r.width / 2 + 100, y = r.y + r.height / 2 - 50;
  const under = () => page.evaluate(([x, y]) => { const t = toSim({ clientX: x, clientY: y }); return [Math.round(t.x), Math.round(t.y)]; }, [x, y]);
  const before = await under(); await page.mouse.move(x, y);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(200);
  const after = await under(), zoom = await page.evaluate(() => view.zoom);
  assert.ok(zoom > 1.5, 'zoom ' + zoom);
  assert.ok(Math.abs(before[0] - after[0]) <= 2 && Math.abs(before[1] - after[1]) <= 2, `punto movido ${before} → ${after}`);
  await page.click('#zoomFit'); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => view.zoom), 1);
  assert.deepEqual(errors, []);
});

test('una zona dibujada con zoom queda donde está el cursor', async () => {
  const { page, errors } = await newPage(browser);
  await loadImage(page);
  const r = await page.locator('#stage').boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  await page.mouse.move(cx, cy); for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -120); await page.waitForTimeout(200);
  await page.keyboard.press('c'); await page.mouse.move(cx - 80, cy); await page.mouse.down(); await page.mouse.move(cx - 20, cy, { steps: 4 }); await page.mouse.up();
  const out = await page.evaluate(([x, y]) => { const z = __jiggle.S.zones.at(-1), t = toSim({ clientX: x, clientY: y }); return { dx: z.cx - t.x, dy: z.cy - t.y, n: __jiggle.S.zones.length }; }, [cx - 80, cy]);
  assert.equal(out.n, 1); assert.ok(Math.hypot(out.dx, out.dy) < 3, JSON.stringify(out));
  assert.deepEqual(errors, []);
});

test('modo Auto detecta zonas (cuerpo/regiones y ojos), no cambia de modo y el bucle posterior es válido', async () => {
  const { page, errors } = await newPage(browser);
  await loadImage(page, { alpha: true });
  await page.click('#btnAuto'); await page.waitForTimeout(500);
  const z = await page.evaluate(() => __jiggle.S.zones.map(z => z.name));
  assert.ok(z.length >= 3, 'zonas: ' + z);
  assert.ok(z.some(n => /Ojo/.test(n)), 'sin ojos: ' + z);
  assert.equal(await page.evaluate(() => __jiggle.S.mode), 'live', 'Auto no debe cambiar de modo');
  await page.evaluate(() => setMode('loop'));
  await page.waitForFunction(() => __jiggle.Loop.valid, null, { timeout: 120000 });
  const res = await page.evaluate(() => __jiggle.Loop.residual); assert.ok(res < 1.5, 'el bucle no cierra: residuo ' + res + ' px');
  assert.deepEqual(errors, []);
});

test('proyecto JSON: se carga con la imagen incrustada y conserva zonas y sincronía', async () => {
  const { page, errors } = await newPage(browser);
  await loadImage(page, { alpha: false });
  const proj = await page.evaluate(async () => {
    const mk = (n, x, sync) => { const z = newZone('ellipse', { name: n, type: 'free', cx: x, cy: 400, w: 200, h: 160 }); z.sync = sync; return z; };
    S.zones = [mk('A', 300, 1), mk('B', 700, 1)]; S.nextId += 5;
    const c = S.img.work, dataUrl = c.toDataURL ? c.toDataURL('image/png') : null;
    const settings = {}; SAVED_SETTINGS.forEach(k => settings[k] = S.set[k]);
    return { app: 'jiggle-studio', version: 1, name: 'x', image: dataUrl, imageSize: [S.img.nw, S.img.nh], simSize: [S.img.w, S.img.h], zones: S.zones, nextId: S.nextId, settings };
  });
  const p2 = await newPage(browser);
  await p2.page.setInputFiles('#fileProj', { name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(proj)) });
  await p2.page.waitForFunction(() => __jiggle.S.zones.length === 2, null, { timeout: 10000 });
  const r = await p2.page.evaluate(() => ({ img: !!__jiggle.S.img, sync: __jiggle.S.zones.map(z => z.sync) }));
  assert.equal(r.img, true); assert.deepEqual(r.sync, [1, 1]);
  assert.deepEqual([...errors, ...p2.errors], []);
});

test('un proyecto sin imagen, abierto sin imagen cargada, avisa en vez de cargar nada', async () => {
  const { page, errors } = await newPage(browser);
  const proj = { app: 'jiggle-studio', version: 1, image: null, simSize: [1000, 1000], zones: [], settings: {} };
  await page.setInputFiles('#fileProj', { name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(proj)) });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => __jiggle.S.img), null);
  assert.match(await page.locator('#toast').innerText(), /imagen/i);
  assert.deepEqual(errors, []);
});

test('deshacer y rehacer devuelven el estado de las zonas', async () => {
  const { page, errors } = await newPage(browser);
  await loadImage(page);
  const n = () => page.evaluate(() => __jiggle.S.zones.length);
  const r = await page.locator('#stage').boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  await page.keyboard.press('e'); await page.mouse.move(cx - 60, cy); await page.mouse.down(); await page.mouse.move(cx + 60, cy + 50, { steps: 4 }); await page.mouse.up();
  assert.equal(await n(), 1);
  await page.keyboard.press('Control+z'); assert.equal(await n(), 0);
  await page.keyboard.press('Control+Shift+z'); assert.equal(await n(), 1);
  assert.deepEqual(errors, []);
});

for (const transparent of [false, true]) {
  test(`exportar GIF (${transparent ? 'con transparencia' : 'opaco'}) funciona sin red y genera un GIF válido`, async () => {
    const { page, errors } = await newPage(browser);
    await page.context().route(/^https?:/, r => r.abort());   // sin red: el codificador es propio
    await loadImage(page, { w: 600, h: 600, alpha: transparent });
    await page.evaluate(([t]) => {
      const z = newZone('ellipse', { name: 'Pelo', type: 'free', cx: 500, cy: 260, w: 560, h: 260, feather: 30 }); applyPreset(z, 'viento');
      S.zones = [z]; S.set.exciters = true; S.set.expFormat = 'gif'; S.set.expSize = 320; S.set.fps = 20; S.set.loopDur = 2; S.set.expTransparent = t;
      markPhys(); setMode('loop');
    }, [transparent]);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.evaluate(() => doExport())]);
    const path = await dl.path(), { readFileSync } = await import('node:fs'), buf = readFileSync(path);
    assert.equal(buf.slice(0, 6).toString(), 'GIF89a'); assert.equal(buf[buf.length - 1], 0x3B);
    assert.ok(buf.length > 2000 && buf.length < 4e6, 'tamaño ' + buf.length);
    assert.match(dl.suggestedFilename(), /\.gif$/);
    assert.deepEqual(errors, []);
  });
}
