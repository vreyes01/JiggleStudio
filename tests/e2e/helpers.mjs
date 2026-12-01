import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { build } from '../../scripts/build.mjs';

export const DIST = 'file://' + join(dirname(fileURLToPath(import.meta.url)), '../../dist/index.html');

/** Lanza Chromium (CHROME_PATH opcional) con WebGL por software, para que funcione también en CI sin GPU. */
export async function launch() {
  build();   // las pruebas siempre se ejecutan contra el build actual
  return chromium.launch({
    headless: true, executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
  });
}
export async function newPage(browser, viewport = { width: 1440, height: 860 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.stack || e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(DIST); await page.waitForFunction(() => window.__jiggle, null, { timeout: 15000 });
  return { page, errors };
}
/** PNG de prueba generado en el propio navegador: personaje sencillo con fondo transparente o liso. */
export async function makePng(page, { w = 900, h = 900, alpha = true } = {}) {
  const b64 = await page.evaluate(([w, h, alpha]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    if (!alpha) { g.fillStyle = '#ebf0fa'; g.fillRect(0, 0, w, h); }
    const el = (x, y, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
    el(450, 760, 300, 240, '#4659aa'); el(450, 420, 190, 200, '#ffe1c8'); el(450, 260, 220, 120, '#ebaa3c');
    el(250, 560, 90, 270, '#ebaa3c'); el(650, 560, 90, 270, '#ebaa3c');
    for (const x of [370, 530]) { el(x, 440, 36, 46, '#1e1428'); el(x + 8, 425, 11, 13, '#fff'); }
    return c.toDataURL('image/png').split(',')[1];
  }, [w, h, alpha]);
  return { name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}
export async function loadImage(page, opts) { await page.setInputFiles('#file', await makePng(page, opts)); await page.waitForFunction(() => window.__jiggle.S.img, null, { timeout: 10000 }); await page.waitForTimeout(300); }
