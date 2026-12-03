// Renders the build cards' pictures: each CAD model, in its colours, from the site's own
// 3D viewer, on plain white (the card multiplies it into its tint), cropped to the model.
//
//   npm run dev            # or next start, on port 3000
//   node scripts/render-cad-cards.js [http://localhost:3000] [air-engine]
//
// Name a folder to render just that card.
//
// Needs Playwright (npm i -D playwright, or a global install) and a browser with WebGL.

const path = require('path');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'public', 'cad');
const ONLY = process.argv[3];
const MODELS = [
  { page: '/cad/uv-index-meter', out: 'uv-index-meter/render.jpg' },
  { page: '/cad/indoor-ice-ax', out: 'indoor-ice-ax/render.jpg' },
  { page: '/cad/air-engine', out: 'air-engine/render.jpg' },
].filter((m) => !ONLY || m.out.startsWith(`${ONLY}/`));
const PAD = 12; // CSS px of white kept around the model

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 }, deviceScaleFactor: 2 });
  for (const m of MODELS) {
    await page.goto(`${BASE}${m.page}?poster`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !document.querySelector('.cadv-status'), null, { timeout: 120000 });
    await page.waitForTimeout(1500);
    const stage = page.locator('.cadv-stage canvas');
    const shot = await stage.screenshot();
    // Where the model is: every pixel that isn't (nearly) white, measured in the page.
    const box = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const { data } = g.getImageData(0, 0, c.width, c.height);
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      const E = 16; // skip the stage's rounded border
      for (let y = E; y < c.height - E; y++) {
        for (let x = E; x < c.width - E; x++) {
          const k = (y * c.width + x) * 4;
          if (Math.min(data[k], data[k + 1], data[k + 2]) < 246) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      return { x0, y0, x1, y1, dpr: window.devicePixelRatio };
    }, shot.toString('base64'));
    const r = await stage.boundingBox();
    const clip = {
      x: r.x + box.x0 / box.dpr - PAD,
      y: r.y + box.y0 / box.dpr - PAD,
      width: (box.x1 - box.x0) / box.dpr + 2 * PAD,
      height: (box.y1 - box.y0) / box.dpr + 2 * PAD,
    };
    await page.screenshot({ path: path.join(OUT, m.out), clip, type: 'jpeg', quality: 90 });
    console.log(`${m.out}: ${Math.round(clip.width * 2)} x ${Math.round(clip.height * 2)} px`);
  }
  await browser.close();
})();
