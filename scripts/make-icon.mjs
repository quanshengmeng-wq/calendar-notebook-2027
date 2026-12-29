// Generate build/icon.png (512px) and build/icon.ico (multi-size) for the app.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'build');
fs.mkdirSync(outDir, { recursive: true });

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8FA189"/>
      <stop offset="1" stop-color="#5F735F"/>
    </linearGradient>
    <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FBF8F2"/>
      <stop offset="1" stop-color="#EFE9DE"/>
    </linearGradient>
    <clipPath id="card"><rect x="78" y="78" width="356" height="362" rx="46"/></clipPath>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#263629" flood-opacity="0.28"/>
    </filter>
  </defs>
  <rect width="512" height="512" rx="118" fill="url(#bg)"/>
  <rect x="78" y="78" width="356" height="362" rx="46" fill="url(#paper)" filter="url(#shadow)"/>
  <g clip-path="url(#card)">
    <rect x="78" y="78" width="356" height="102" fill="#DCE6D8"/>
    <line x1="78" y1="180" x2="434" y2="180" stroke="#B9C7B4" stroke-width="4"/>
  </g>
  <rect x="160" y="60" width="22" height="54" rx="11" fill="#3F5644"/>
  <rect x="330" y="60" width="22" height="54" rx="11" fill="#3F5644"/>
  <circle cx="171" cy="74" r="5" fill="#F1EEE6"/>
  <circle cx="341" cy="74" r="5" fill="#F1EEE6"/>
  <text x="256" y="352" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="188" fill="#3E5648">27</text>
  <text x="256" y="412" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="30" letter-spacing="8" fill="#7E8F78">CALENDAR</text>
</svg>`;

const png512 = await sharp(Buffer.from(svg)).png().toBuffer();
fs.writeFileSync(path.join(outDir, 'icon.png'), png512);

const sizes = [16, 24, 32, 48, 64, 128, 256];
const pngs = [];
for (const size of sizes) {
  pngs.push(await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer());
}
const ico = await pngToIco(pngs);
fs.writeFileSync(path.join(outDir, 'icon.ico'), ico);

console.log(`icon generated: ${path.join(outDir, 'icon.png')}, ${path.join(outDir, 'icon.ico')} (${sizes.join('/')} px)`);
