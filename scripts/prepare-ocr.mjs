import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { mkdir, copyFile, readdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const root = new URL('../public/ocr/', import.meta.url);
await mkdir(new URL('core/', root), { recursive: true });
await mkdir(new URL('lang/', root), { recursive: true });
const tesseract = dirname(require.resolve('tesseract.js/package.json'));
await copyFile(join(tesseract, 'dist/worker.min.js'), new URL('worker.min.js', root));
await copyFile(join(tesseract, 'dist/worker.min.js.LICENSE.txt'), new URL('worker.min.js.LICENSE.txt', root));
await copyFile(join(tesseract, 'LICENSE.md'), new URL('LICENSE-tesseract.md', root));
const core = dirname(require.resolve('tesseract.js-core/package.json'));
await copyFile(join(core, 'LICENSE'), new URL('core/LICENSE', root));
for (const file of await readdir(core)) {
  if (/^tesseract-core.*\.wasm(?:\.js)?$/.test(file)) await copyFile(join(core, file), new URL(`core/${file}`, root));
}
for (const lang of ['tha', 'eng']) {
  const data = dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
  await copyFile(join(data, '4.0.0_best_int', `${lang}.traineddata.gz`), new URL(`lang/${lang}.traineddata.gz`, root));
}
console.log('Prepared local OCR worker, WebAssembly and Thai/English language assets.');
