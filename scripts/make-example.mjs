#!/usr/bin/env node
/** Regenera examples/personaje-demo.json: personaje de ejemplo (dibujado por código) + zonas del modo Auto + imagen incrustada. */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, newPage, loadImage } from '../tests/e2e/helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const browser = await launch();
const { page } = await newPage(browser);
await loadImage(page, { alpha: true });
await page.click('#btnAuto');
await page.waitForFunction(() => __jiggle.Loop.valid, null, { timeout: 120000 });
const project = await page.evaluate(() => {
  const settings = {}; SAVED_SETTINGS.forEach(k => settings[k] = S.set[k]);
  return { app: 'jiggle-studio', version: 1, appVersion: APP_VERSION, name: 'personaje-demo', sample: false, image: S.img.work.toDataURL('image/png'),
    imageSize: [S.img.nw, S.img.nh], simSize: [S.img.w, S.img.h], zones: S.zones, nextId: S.nextId, settings };
});
writeFileSync(join(ROOT, 'examples/personaje-demo.json'), JSON.stringify(project));
console.log('examples/personaje-demo.json', project.zones.length, 'zonas');
await browser.close();
