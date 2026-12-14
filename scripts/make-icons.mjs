// Generuje ikony PNG (favicon 32, apple-touch-icon 180, 192, 512, 512 maskable) z public/favicon.svg.
// Wymaga Playwright z Chromium: node scripts/make-icons.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PUBLIC } from './lib.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = readFileSync(path.join(PUBLIC, 'favicon.svg'), 'utf8');
const b = await chromium.launch();
for (const [name, size, pad] of [['favicon-32.png', 32, 0], ['apple-touch-icon.png', 180, 0], ['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['icon-512-maskable.png', 512, 0.12]]) {
  const pg = await b.newPage({ viewport: { width: size, height: size } });
  const inner = Math.round(size * (1 - 2 * pad));
  await pg.setContent(`<html><body style="margin:0;background:${pad || name.startsWith('apple') ? '#065f46' : 'transparent'};display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</body></html>`);
  await pg.screenshot({ path: path.join(PUBLIC, name), omitBackground: !(pad || name.startsWith('apple')) });
  await pg.close();
}
await b.close();
console.log('OK: ikony w public/');
