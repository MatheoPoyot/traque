// Génère les icônes PNG de l'appli à partir de public/icons/icon.svg.
// À relancer seulement si tu changes le dessin : node apps/web/scripts/make-icons.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const svg = readFileSync(join(dir, 'icon.svg'), 'utf8');

// « maskable » : Android découpe l'icône en rond/goutte → on réduit le dessin (zone de sécurité 80 %).
const sizes = [
  { file: 'icon-192.png', size: 192, scale: 1 },
  { file: 'icon-512.png', size: 512, scale: 1 },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.78 },
  { file: 'apple-touch-icon.png', size: 180, scale: 0.9 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, scale } of sizes) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;background:#0E0E10;display:grid;place-items:center;height:${size}px">
       <div style="width:${size * scale}px;height:${size * scale}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
     </body>`,
  );
  await page.screenshot({ path: join(dir, file) });
  console.log('✓', file);
}
await browser.close();
