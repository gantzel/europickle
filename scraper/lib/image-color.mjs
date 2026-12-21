// The main colour of a tour's graphic, for its entries in the calendar.
//
// Zero dependencies: the image is shrunk to 32×32 BMP by a tool the machine already has
// (sips on macOS, ImageMagick's magick/convert elsewhere), then the pixels are read here.
// White, black, grey and transparent pixels are left out, so a logo on a white or dark
// background gives its brand colour, not the background. Results are cached per image URL,
// so a machine without such a tool keeps using the colours already found. No colour found
// (or no image) means the calendar keeps its default green.

import { execFile } from 'node:child_process';
import { readFile, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { get } from './http.mjs';

const run = promisify(execFile);
// Owners who gave the hub's owner permission to collect their pages (see their adapters' `permission`).
const PERMITTED = /(^|\.)(pickleball\.global|pickleballtournaments\.com)$/i;

async function toBmp(input, output) {
  const tries = [
    ['sips', ['-s', 'format', 'bmp', '-z', '32', '32', input, '--out', output]],
    ['magick', [input + '[0]', '-background', 'white', '-flatten', '-resize', '32x32!', '-type', 'TrueColor', 'BMP3:' + output]],
    ['convert', [input + '[0]', '-background', 'white', '-flatten', '-resize', '32x32!', '-type', 'TrueColor', 'BMP3:' + output]],
  ];
  for (const [cmd, args] of tries) {
    try {
      await run(cmd, args, { timeout: 20_000 });
      return true;
    } catch {}
  }
  return false;
}

/** Pixels of an uncompressed 24/32-bit BMP as [r, g, b, a] arrays. */
function bmpPixels(buf) {
  if (buf.toString('latin1', 0, 2) !== 'BM') return [];
  const offset = buf.readUInt32LE(10);
  const width = buf.readInt32LE(18);
  const rawH = buf.readInt32LE(22);
  const height = Math.abs(rawH);
  const bpp = buf.readUInt16LE(28);
  if (bpp !== 24 && bpp !== 32) return [];
  const step = bpp / 8;
  const row = Math.ceil((width * step) / 4) * 4;
  const out = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = offset + y * row + x * step;
      if (i + step > buf.length) continue;
      out.push([buf[i + 2], buf[i + 1], buf[i], step === 4 ? buf[i + 3] : 255]);
    }
  }
  return out;
}

const hex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** The dominant clear colour of the pixels, or null when the picture is (nearly) all neutral. */
export function mainColor(pixels) {
  const buckets = new Map();
  let colourful = 0;
  for (const [r, g, b, a] of pixels) {
    if (a < 128) continue;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max < 40 || min > 225 || max - min < 45) continue; // black, white, grey
    colourful++;
    const d = max - min;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = ((h * 60) + 360) % 360;
    const key = Math.floor(h / 15);
    const bk = buckets.get(key) || { w: 0, r: 0, g: 0, b: 0 };
    const w = d / 255; // clearer colours weigh more
    bk.w += w;
    bk.r += r * w;
    bk.g += g * w;
    bk.b += b * w;
    buckets.set(key, bk);
  }
  if (!pixels.length || colourful / pixels.length < 0.04) return null;
  const best = [...buckets.values()].sort((a, b) => b.w - a.w)[0];
  return hex([best.r / best.w, best.g / best.w, best.b / best.w]);
}

/**
 * Sets `color` on each tour that has an image. `tours` is mutated.
 */
export async function addTourColors(tours, { cachePath, log = console.log }) {
  let cache = {};
  try {
    cache = JSON.parse(await readFile(cachePath, 'utf8'));
  } catch {}
  const dir = await mkdtemp(join(tmpdir(), 'tour-color-'));
  let found = 0;
  try {
    for (const t of tours) {
      if (!t.image) continue;
      if (!(t.image in cache)) {
        try {
          const img = await get(t.image, { as: 'buffer', ignoreRobots: PERMITTED.test(new URL(t.image).hostname) });
          const src = join(dir, 'in'), out = join(dir, 'out.bmp');
          await writeFile(src, img);
          if (await toBmp(src, out)) cache[t.image] = mainColor(bmpPixels(await readFile(out)));
          // No converting tool here: leave it uncached, so a machine with one fills it in.
        } catch (e) {
          log(`  tour colour ${t.id}: ${e.message}`);
          cache[t.image] = null;
        }
      }
      t.color = cache[t.image] ?? null;
      if (t.color) found++;
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  await writeFile(cachePath, JSON.stringify(cache, null, 1));
  log(`  ${found} of ${tours.length} tours have a colour from their graphic`);
}
