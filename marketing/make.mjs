/* Makes the promo videos:  node marketing/make.mjs   (needs a Chromium browser; set BROWSER to its path if needed) */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const here = import.meta.dirname, root = path.join(here, '..'), out = path.join(here, 'videos');
const BROWSER = process.env.BROWSER || ['/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));
const QR = createRequire(path.join(root, 'server/package.json'))('qrcode').create('NextDrop', { errorCorrectionLevel: 'H' }).modules;
const font = (name, file) => `@font-face{font-family:'${name}';font-weight:300 700;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(root, 'node_modules/@fontsource-variable', file)).toString('base64')})}`;
const fonts = [font('Space Grotesk', 'space-grotesk/files/space-grotesk-latin-wght-normal.woff2'), font('Readex Pro', 'readex-pro/files/readex-pro-arabic-wght-normal.woff2')].join('');
const scene = fs.readFileSync(path.join(here, 'scene.js'), 'utf8');
const stills = process.argv.includes('--stills');

/** Browsers record a streaming kind of MP4. On macOS, rewrite it as the ordinary kind that every app accepts (no re-encoding). */
function standardMp4(file) {
  const next = `${file}.tmp.mp4`;
  if (spawnSync('avconvert', ['--preset', 'PresetPassthrough', '--source', file, '--output', next]).status === 0) fs.renameSync(next, file);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-video-'));
fs.mkdirSync(out, { recursive: true });
const browser = spawn(BROWSER, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${tmp}/profile`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let tab;
  for (let i = 0; i < 40 && !tab; i++) { await sleep(500); tab = (await fetch('http://127.0.0.1:9334/json').then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page'); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); };
  const cdp = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'Page error'); return r.result.result.value; };
  for (const kind of ['dj', 'guest']) for (const lang of ['fr', 'darija']) {
    const name = `nextdrop-${kind}-${lang}`, page = path.join(tmp, `${name}.html`);
    fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>${fonts}body{margin:0;background:#000}</style><canvas width="1080" height="1920"></canvas><script>const LANG='${lang}',KIND='${kind}',QR={size:${QR.size},data:${JSON.stringify([...QR.data])}};\n${scene}</script>`);
    await cdp('Page.navigate', { url: `file://${page}` }); await sleep(800);
    await run(`document.fonts.load("700 40px 'Space Grotesk'").then(() => document.fonts.load("700 40px 'Readex Pro'", 'ا'))`);
    if (stills) {
      for (const t of [2, 5, 9, 12, 16]) fs.writeFileSync(path.join(tmp, `${name}-${t}.png`), Buffer.from((await run(`draw(${t}), canvas.toDataURL('image/png')`)).split(',')[1], 'base64'));
      continue;
    }
    fs.writeFileSync(path.join(out, `${name}.mp4`), Buffer.from(await run('record()'), 'base64'));
    standardMp4(path.join(out, `${name}.mp4`));
    console.log(`marketing/videos/${name}.mp4`);
  }
  if (stills) console.log(tmp);
} finally {
  browser.kill();
}
