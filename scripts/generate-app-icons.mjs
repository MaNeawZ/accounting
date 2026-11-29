import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// The SVG is the editable source for all browser and home screen icons.
const source = await readFile(new URL('../src/app/icon.svg', import.meta.url));
const directory = new URL('../public/icons/', import.meta.url);
await mkdir(directory, { recursive: true });
for (const size of [192, 512]) {
  await writeFile(new URL(`wallet-${size}.png`, directory), await sharp(source).resize(size, size).png().toBuffer());
}
await writeFile(new URL('../src/app/apple-icon.png', import.meta.url), await sharp(source).resize(180, 180).png().toBuffer());
const badge = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><path fill="white" d="M19 22h56a9 9 0 0 1 9 9v41a9 9 0 0 1-9 9H21A12 12 0 0 1 9 69V28A12 12 0 0 1 21 16h43v6H21a6 6 0 0 0 0 12h63v9H67a12 12 0 0 0 0 24h17v5H21V40a12 12 0 0 1-12-12h10Z"/><circle fill="white" cx="68" cy="55" r="5"/></svg>');
await writeFile(new URL('notification-badge.png', directory), await sharp(badge).png().toBuffer());

// Embed PNG frames in an ICO container for tabs and high-density displays.
const sizes = [32, 48, 256];
const frames = await Promise.all(sizes.map(size => sharp(source).resize(size, size).png().toBuffer()));
const header = Buffer.alloc(6 + frames.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(frames.length, 4);
let offset = header.length;
frames.forEach((frame, index) => {
  const entry = 6 + index * 16;
  header[entry] = sizes[index] % 256;
  header[entry + 1] = sizes[index] % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(frame.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += frame.length;
});
await writeFile(new URL('../src/app/favicon.ico', import.meta.url), Buffer.concat([header, ...frames]));
console.log('Generated install icons, Apple icon and multi-size favicon.');
