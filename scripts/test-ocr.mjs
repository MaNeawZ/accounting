import assert from 'node:assert/strict';
import { mkdtemp, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';

const cachePath = await mkdtemp(join(tmpdir(), 'accounting-ocr-test-'));
let worker;
try {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="white"/><g font-family="Arial" font-size="56" fill="black"><text x="70" y="120">Merchant: Lunch Cafe</text><text x="70" y="240">28/11/2026</text><text x="70" y="360">Total 1,234.50 THB</text></g></svg>`;
  const image = await sharp(Buffer.from(svg)).png().toBuffer();
  worker = await createWorker(['tha', 'eng'], 1, { cachePath, langPath: fileURLToPath(new URL('../public/ocr/lang', import.meta.url)) });
  const { data } = await worker.recognize(image);
  assert.match(data.text, /1,?234\.50/);
  assert.match(data.text, /28\/11\/2026/);
  console.log('PASS: actual Thai/English Tesseract worker reads date and amount from a generated receipt image.');
} finally {
  await worker?.terminate();
  for (const name of await readdir(cachePath)) await unlink(join(cachePath, name));
  await rmdir(cachePath);
}
