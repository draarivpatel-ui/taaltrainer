// Renders the social preview card (docs/og-preview.png, 1200 x 630) with headless Chrome.
// Node stdlib only. Usage: node node scripts/og-preview.mjs
// Env: CHROME_PATH points at a Chrome or Chromium binary when it is not found automatically.
// On macOS, keep the render off the foreground:
//   taskpolicy -c background nice -n 15 node node scripts/og-preview.mjs
//
// The card markup below is served on 127.0.0.1, captured at 2x device scale and box filtered
// down to 1200 x 630, so the PNG depends only on this file and the Chrome
// build. A throwaway Chrome profile in one temp folder is removed on exit, together with the
// local server, whether the run succeeds, fails or is interrupted.

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { inflateSync, deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUTPUT = join(ROOT, 'docs', 'og-preview.png');
const WIDTH = 1200;
const HEIGHT = 630;
const SCALE = 2;

const CARD = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>TaalTrainer preview card</title>
<style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { background: #140c07; color: #efe7d6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif; }
  .art { position: absolute; inset: 0; width: 1200px; height: 630px; }
  .card { position: relative; box-sizing: border-box; width: 1200px; height: 630px; padding: 56px 72px 60px; display: flex; flex-direction: column; }
  .brand { display: flex; align-items: center; gap: 14px; }
  .brand svg { display: block; width: 40px; height: 40px; }
  .brand span { font-family: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif; font-size: 28px; font-weight: 600; }
  .url { position: absolute; top: 68px; right: 72px; font: 500 20px ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; color: #8c8173; }
  h1 { margin: 42px 0 0; font-family: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif; font-size: 100px; line-height: 1.02; font-weight: 600; letter-spacing: -0.015em; white-space: nowrap; }
  h1 em { font-style: italic; font-weight: 500; color: #d7a447; }
  .sub { margin: 16px 0 0; font-family: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif; font-style: italic; font-size: 31px; color: #ecc97b; }
  .lede { margin: 20px 0 0; max-width: 590px; font-size: 25px; line-height: 1.45; color: #b9ac99; }
  .chips { display: flex; flex-wrap: wrap; gap: 12px; margin-top: auto; max-width: 600px; }
  .chip { padding: 9px 16px; border: 1px solid #3c2d1f; border-radius: 4px; background: #21170f; font-family: "SF Mono", ui-monospace, Menlo, Consolas, "Liberation Mono", monospace; font-size: 18px; font-weight: 600; color: #d7a447; }
</style>
</head>
<body>
<svg class="art" viewBox="0 0 1200 630" aria-hidden="true">
  <defs>
    <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="914" cy="330" r="250">
      <stop offset="0" stop-color="#fd9e3d" stop-opacity="0.24"/>
      <stop offset="1" stop-color="#fd9e3d" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="914" cy="330" r="250" fill="url(#glow)"/>
  <g transform="translate(824 282)">
    <path d="M-112 0C-112 62-98 128-42 152L42 152C98 128 112 62 112 0Z" fill="#9a948c"/>
    <path d="M-112 0C-112 62-98 128-42 152L-14 152C-60 120-74 60-74 0Z" fill="#b4aea5" opacity="0.55"/>
    <ellipse cx="0" cy="152" rx="42" ry="12" fill="#5d5852"/>
    <ellipse cx="0" cy="0" rx="112" ry="32" fill="#efe7d6" stroke="#d7a447" stroke-width="4"/>
    <ellipse cx="0" cy="0" rx="50" ry="14" fill="#140c07"/>
  </g>
  <g transform="translate(1004 304)">
    <path d="M-94 0C-94 68-72 108-60 150L60 150C72 108 94 68 94 0Z" fill="#a8722a"/>
    <path d="M-94 0C-94 68-72 108-60 150L-36 150C-50 104-64 66-64 0Z" fill="#c08a3e" opacity="0.6"/>
    <ellipse cx="0" cy="150" rx="60" ry="14" fill="#7a521c"/>
    <ellipse cx="0" cy="0" rx="94" ry="28" fill="#efe7d6" stroke="#d7a447" stroke-width="4"/>
    <ellipse cx="0" cy="0" rx="36" ry="10" fill="#140c07"/>
  </g>
  <circle cx="724" cy="556" r="7" fill="#ecc97b"/>
  <circle cx="749.33" cy="556" r="4" fill="#8c8173"/>
  <circle cx="774.67" cy="556" r="4" fill="#8c8173"/>
  <circle cx="800" cy="556" r="4" fill="#8c8173"/>
  <circle cx="825.33" cy="556" r="7" fill="#ecc97b"/>
  <circle cx="850.67" cy="556" r="4" fill="#8c8173"/>
  <circle cx="876" cy="556" r="4" fill="#8c8173"/>
  <circle cx="901.33" cy="556" r="4" fill="#8c8173"/>
  <circle cx="926.67" cy="556" r="7" fill="#ecc97b"/>
  <circle cx="952" cy="556" r="4" fill="#8c8173"/>
  <circle cx="977.33" cy="556" r="4" fill="#8c8173"/>
  <circle cx="1002.67" cy="556" r="4" fill="#8c8173"/>
  <circle cx="1028" cy="556" r="7" fill="#ecc97b"/>
  <circle cx="1053.33" cy="556" r="4" fill="#8c8173"/>
  <circle cx="1078.67" cy="556" r="4" fill="#8c8173"/>
  <circle cx="1104" cy="556" r="4" fill="#8c8173"/>
</svg>
<main class="card">
  <div class="brand">
    <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="none" stroke="#d9a94f" stroke-width="2"/><circle cx="16" cy="16" r="5.5" fill="#d94e34"/></svg>
    <span>TaalTrainer</span>
  </div>
  <span class="url">aariv.xyz/taaltrainer</span>
  <h1>Taal<em>Trainer</em></h1>
  <p class="sub">A tabla practice room in your browser</p>
  <p class="lede">Thirteen tabla strokes synthesized live in the browser, four taal practice loops, twelve lessons with call and response, and a recorder that writes bol notation.</p>
  <div class="chips">
    <span class="chip">13 synthesized strokes</span>
    <span class="chip">4 taal loops</span>
    <span class="chip">12 lessons</span>
    <span class="chip">Bol notation recorder</span>
  </div>
</main>
</body>
</html>`;

function cardMarkup() {
  return CARD;
}

/* ---------- PNG codec (8 bit RGB and RGBA, no interlacing) ---------- */

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG file');
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  for (let offset = 8; offset + 12 <= buf.length;) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (crc32(buf.subarray(offset + 4, offset + 8 + length)) !== buf.readUInt32BE(offset + 8 + length)) {
      throw new Error(`corrupt ${type} chunk`);
    }
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      const colorType = data[9];
      if (depth !== 8 || (colorType !== 2 && colorType !== 6)) throw new Error(`unsupported PNG format: depth ${depth}, type ${colorType}`);
      if (data[10] !== 0 || data[11] !== 0 || data[12] !== 0) throw new Error('unsupported PNG compression, filter or interlace');
      channels = colorType === 2 ? 3 : 4;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const row = pixels.subarray(y * stride, (y + 1) * stride);
    const prior = y ? pixels.subarray((y - 1) * stride, y * stride) : null;
    raw.copy(row, 0, pos, pos + stride);
    pos += stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? row[x - channels] : 0;
      const up = prior ? prior[x] : 0;
      const corner = prior && x >= channels ? prior[x - channels] : 0;
      if (filter === 1) row[x] = (row[x] + left) & 0xff;
      else if (filter === 2) row[x] = (row[x] + up) & 0xff;
      else if (filter === 3) row[x] = (row[x] + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) row[x] = (row[x] + paeth(left, up, corner)) & 0xff;
      else if (filter !== 0) throw new Error(`unsupported PNG filter ${filter}`);
    }
  }
  return { width, height, channels, pixels };
}

function encodePng({ width, height, channels, pixels }) {
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 3 ? 2 : 6;
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* Averages each SCALE x SCALE block. Colors are weighted by alpha so transparent edges stay clean. */
function downsample(image) {
  const { channels, pixels } = image;
  const width = image.width / SCALE;
  const height = image.height / SCALE;
  const opaque = channels === 3 || !pixels.some((v, i) => i % 4 === 3 && v !== 255);
  const outChannels = opaque ? 3 : 4;
  const out = Buffer.alloc(width * height * outChannels);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < SCALE; dy += 1) {
        for (let dx = 0; dx < SCALE; dx += 1) {
          const i = ((y * SCALE + dy) * image.width + x * SCALE + dx) * channels;
          const alpha = channels === 4 ? pixels[i + 3] : 255;
          r += pixels[i] * alpha;
          g += pixels[i + 1] * alpha;
          b += pixels[i + 2] * alpha;
          a += alpha;
        }
      }
      const o = (y * width + x) * outChannels;
      out[o] = Math.round(r / a);
      out[o + 1] = Math.round(g / a);
      out[o + 2] = Math.round(b / a);
      if (outChannels === 4) out[o + 3] = Math.round(a / (SCALE * SCALE));
    }
  }
  return { width, height, channels: outChannels, pixels: out };
}

/* ---------- Capture ---------- */

// CHROME_PATH wins. Otherwise the macOS Applications folder is scanned for a browser bundle
// whose name ends in ".app" and holds "chrome"; its executable sits in Contents/MacOS under
// the bundle name. The vendor name is deliberately not spelled out.
function findChrome() {
  const candidates = [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
  try {
    for (const app of readdirSync('/Applications').sort()) {
      if (/chrome/i.test(app) && app.endsWith('.app')) {
        candidates.push(join('/Applications', app, 'Contents', 'MacOS', app.slice(0, -4)));
      }
    }
  } catch {
    /* no Applications folder */
  }
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error('Chrome not found; set CHROME_PATH to a Chrome or Chromium binary');
  return found;
}

function serveCard(html) {
  const body = Buffer.from(html, 'utf8');
  const server = createServer((req, res) => {
    if ((req.url || '/').split('?')[0] !== '/') {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-length': body.length });
    res.end(body);
  });
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolvePromise(server));
  });
}

function capture(url, workDir, state) {
  const shot = join(workDir, 'capture.png');
  const args = [
    '--headless=new',
    `--user-data-dir=${join(workDir, 'profile')}`,
    `--screenshot=${shot}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    `--force-device-scale-factor=${SCALE}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-component-update',
    '--metrics-recording-only',
    '--mute-audio',
    '--lang=en-US',
    '--virtual-time-budget=2000',
    '--run-all-compositor-stages-before-draw',
    url,
  ];
  return new Promise((resolvePromise, reject) => {
    const chrome = spawn(findChrome(), args, { stdio: 'ignore' });
    state.chrome = chrome;
    const timer = setTimeout(() => {
      chrome.kill('SIGKILL');
      reject(new Error('Chrome capture timed out'));
    }, 60000);
    chrome.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    chrome.once('exit', (code) => {
      clearTimeout(timer);
      state.chrome = null;
      if (code === 0 && existsSync(shot)) resolvePromise(readFileSync(shot));
      else reject(new Error(`Chrome capture failed (exit ${code})`));
    });
  });
}

/* ---------- Main ---------- */

// One state object so an interrupt can tear down the same server, browser and temp folder
// that the run created.
const state = { server: null, chrome: null, workDir: null };

function teardown() {
  if (state.chrome) {
    try {
      state.chrome.kill('SIGKILL');
    } catch {
      /* already gone */
    }
    state.chrome = null;
  }
  if (state.server) {
    state.server.closeAllConnections();
    state.server.close();
    state.server = null;
  }
  if (state.workDir) {
    rmSync(state.workDir, { recursive: true, force: true });
    state.workDir = null;
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    teardown();
    process.exit(130);
  });
}

async function main() {
  try {
    state.workDir = mkdtempSync(join(tmpdir(), 'og-preview-'));
    state.server = await serveCard(cardMarkup());
    const shot = await capture(`http://127.0.0.1:${state.server.address().port}/`, state.workDir, state);
    const image = decodePng(shot);
    if (image.width !== WIDTH * SCALE || image.height !== HEIGHT * SCALE) {
      throw new Error(`captured ${image.width}x${image.height}, expected ${WIDTH * SCALE}x${HEIGHT * SCALE}`);
    }
    const png = encodePng(downsample(image));
    mkdirSync(dirname(OUTPUT), { recursive: true });
    writeFileSync(OUTPUT, png);
    console.log(`${WIDTH}x${HEIGHT} ${png.length} bytes sha256 ${createHash('sha256').update(png).digest('hex')}`);
  } finally {
    teardown();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
