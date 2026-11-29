/**
 * Generates the PWA icon set from public/icons/icon.svg.
 *   npx tsx scripts/build-icons.ts
 */
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const svg = readFileSync(resolve(root, 'public/icons/icon.svg'));
const out = (n: string) => resolve(root, 'public/icons', n);

await sharp(svg).resize(192, 192).png().toFile(out('icon-192.png'));
await sharp(svg).resize(512, 512).png().toFile(out('icon-512.png'));
await sharp(svg).resize(180, 180).png().toFile(out('apple-touch-icon.png'));
// maskable: keep the art inside the 80% safe zone on a full-bleed background
const inner = await sharp(svg).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#2bb3c0' } })
  .composite([{ input: inner, left: 56, top: 56 }])
  .png()
  .toFile(out('icon-maskable-512.png'));
console.log('icons written to public/icons');
