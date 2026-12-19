// Render the actual hero with local assets only; no analytics, services or site scripts.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { resolve, join, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--browser')) {
  throw new Error('Usage: node scripts/build-social-preview.mjs [--browser <Chromium executable>]');
}
const browserPath = args[1] || process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].find(path => existsSync(path));
if (!browserPath) throw new Error('Supply --browser or CHROME_PATH with an installed Chromium executable.');

const homepage = await readFile(join(root, 'index.html'), 'utf8');
const heroStart = homepage.indexOf('<section class="hero"');
const heroEnd = homepage.indexOf('<section class="selected-work', heroStart);
if (heroStart < 0 || heroEnd < 0) throw new Error('Homepage hero boundaries changed; review the preview template.');
const hero = homepage.slice(heroStart, heroEnd);
const origin = homepage.match(/<meta property="og:url" content="([^"]+)"/)?.[1];
if (!origin) throw new Error('Homepage canonical share URL is missing.');
const address = new URL(origin).host;
const html = `<!doctype html><html lang="en" data-theme="mono"><head><meta charset="utf-8">
<link rel="stylesheet" href="/assets/css/site.css">
<link rel="stylesheet" href="/assets/css/secondary-fonts.css">
<style>
  html, body { width: 1200px; height: 630px; margin: 0; overflow: hidden; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .hero { width: 1200px; height: 630px; min-height: 0; max-width: none; margin: 0;
    padding: 82px 58px 78px; grid-template-columns: 640px 330px; gap: 54px; }
  .hero h1 { max-width: 640px; font-size: 56px; line-height: 1.04; }
  .hero-intro { max-width: 570px; font-size: 18px; line-height: 1.6; }
  .hero-art { width: 330px; max-width: none; }
  .portrait-assistant, .portrait-flip, .portrait-front { display: block; position: static; transform: none; }
  .hero-landscape { display: block; }
  .profile-return, .hero-engagement, .assistant-companion, .assistant-panel, .art-note,
  .portrait-hint, .portrait-reveal-control, .hero .icon { display: none !important; }
  .hero-actions { margin-top: 24px; }
  .hero-proof { margin-top: 24px; padding-top: 16px; }
  .share-name, .share-address { position: absolute; z-index: 2; margin: 0;
    font: 500 19px/1.4 var(--body); color: var(--ink); }
  .share-name { top: 28px; left: 58px; font-family: var(--display); font-size: 24px; }
  .share-address { right: 58px; bottom: 26px; }
</style></head><body><p class="share-name">Sujeet Khadka</p>${hero}
<a class="share-address" href="${origin}">${address} ↗</a></body></html>`;

const mime = { '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname === '/') {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'");
      response.end(html); return;
    }
    const path = resolve(root, `.${pathname}`);
    if (!path.startsWith(join(root, 'assets') + sep) || !mime[extname(path)]) {
      response.writeHead(404).end(); return;
    }
    response.setHeader('Content-Type', mime[extname(path)]);
    response.end(await readFile(path));
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
await mkdir(join(root, '.tmp'), { recursive: true });
const profile = await mkdtemp(join(root, '.tmp/social-preview-'));
let browser, socket;
try {
  browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let launchError;
  browser.on('error', error => { launchError = error; });
  let port;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (launchError) throw launchError;
    try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await new Promise(done => setTimeout(done, 100)); }
  }
  if (!port) throw new Error('Chromium did not start.');
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, reject) => { socket.addEventListener('open', done, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    const job = pending.get(message.id);
    if (job) { pending.delete(message.id); message.error ? job.reject(new Error(message.error.message)) : job.done(message.result); }
  });
  const send = (method, params = {}) => new Promise((done, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 20000);
    pending.set(id, { done: result => { clearTimeout(timer); done(result); }, reject: error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await send('Runtime.evaluate', { expression: 'document.readyState === "complete" && !!document.querySelector(".share-address")', returnByValue: true });
    if (result.result.value) { ready = true; break; }
    await new Promise(done => setTimeout(done, 100));
  }
  if (!ready) throw new Error('Preview document did not finish loading.');
  const checked = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
    await Promise.all([document.fonts.load('700 56px "Product Sans"'), document.fonts.load('500 19px "DM Sans"')]);
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const bounds = selector => { const box = document.querySelector(selector).getBoundingClientRect();
      if (box.x < 0 || box.y < 0 || box.right > 1200 || box.bottom > 630) throw new Error(selector + ' is clipped'); };
    ['.hero-copy', '.hero-art', '.share-address'].forEach(bounds);
    return { width: innerWidth, height: innerHeight, address: document.querySelector('.share-address').textContent };
  })()` });
  if (checked.exceptionDetails) throw new Error(checked.exceptionDetails.exception?.description || 'Preview validation failed.');
  const screenshot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
  await writeFile(join(root, 'assets/images/portfolio-open-graph.png'), Buffer.from(screenshot.data, 'base64'));
  console.log('Generated assets/images/portfolio-open-graph.png', checked.result.value);
} finally {
  socket?.close();
  if (browser?.pid && browser.exitCode === null) {
    const exited = new Promise(done => browser.once('exit', done));
    browser.kill();
    await exited;
  }
  await new Promise(done => server.close(done));
  if (!resolve(profile).startsWith(resolve(root, '.tmp') + sep)) throw new Error('Unexpected browser profile path.');
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
