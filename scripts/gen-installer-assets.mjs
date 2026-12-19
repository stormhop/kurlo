import sharp from 'sharp';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(root, 'apps/desktop/build');
const icon = await sharp(join(build, 'appicon.png')).trim().png().toBuffer();
const mark = icon.toString('base64');
const font = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const svg = (width, height, content) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`);
const logo = (x, y, size) => `<image href="data:image/png;base64,${mark}" x="${x}" y="${y}" width="${size}" height="${size}"/>`;
const text = (x, y, size, color, label, extra = '') => `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${color}" ${extra}>${label}</text>`;

async function bmp(input, path) {
  const { data, info } = await sharp(input).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const stride = Math.ceil(info.width * 3 / 4) * 4;
  const result = Buffer.alloc(54 + stride * info.height);
  result.write('BM');
  result.writeUInt32LE(result.length, 2);
  result.writeUInt32LE(54, 10);
  result.writeUInt32LE(40, 14);
  result.writeInt32LE(info.width, 18);
  result.writeInt32LE(info.height, 22);
  result.writeUInt16LE(1, 26);
  result.writeUInt16LE(24, 28);
  result.writeUInt32LE(stride * info.height, 34);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const src = (y * info.width + x) * 3;
      const dst = 54 + (info.height - 1 - y) * stride + x * 3;
      result[dst] = data[src + 2];
      result[dst + 1] = data[src + 1];
      result[dst + 2] = data[src];
    }
  }
  writeFileSync(path, result);
}

const windows = join(build, 'windows/installer/assets');
const panorama = join(build, 'windows/installer/panorama/art');
const frontend = join(root, 'apps/desktop/frontend/src/lib');
mkdirSync(panorama, { recursive: true });
copyFileSync(join(frontend, 'assets/about-night.webp'), join(panorama, 'night.webp'));
const shapes = readFileSync(join(frontend, 'bird.ts'), 'utf8');
const shape = name => shapes.match(new RegExp(name + " =\\s*'([^']+)'"))[1];
const bird = (i) => `<g transform="translate(${i * 232 - 88} -116) scale(.4)">
  ${i ? `<g transform="translate(495 752) rotate(-5)">
    <rect x="-62" width="124" height="82" rx="6" fill="#f7f3ea" stroke="#d9cfb8" stroke-width="4"/>
    <path d="M-62 2L0 44L62 2" fill="none" stroke="#b9ad93" stroke-width="6"/>
  </g>` : ''}
  <g fill="#8f98ff">
    <rect x="450" y="640" width="24" height="95" rx="12"/>
    <rect x="516" y="640" width="24" height="95" rx="12"/>
    <path d="${shape('BIRD_BODY')}"/>
  </g>
  <path d="${shape('BIRD_STRIPE')}" fill="none" stroke="#c4caff" stroke-width="34" stroke-linecap="round"/>
  <circle cx="660" cy="366" r="19" fill="white"/>
  <path d="${shape('BIRD_WING')}" fill="#c4caff" transform="rotate(${i ? -10 + (i - 1) * 6.5 : 0} 574 502)"/>
</g>`;
await sharp(svg(2320, 224, Array.from({ length: 10 }, (_, i) => bird(i)).join('')))
  .png().toFile(join(panorama, 'bird.png'));
if (process.argv.includes('--panorama')) process.exit(0);
const darwin = join(build, 'darwin/assets');
mkdirSync(windows, { recursive: true });
mkdirSync(darwin, { recursive: true });
const welcome = svg(328, 628, `
  <defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#111322"/><stop offset="1" stop-color="#232a63"/></linearGradient></defs>
  <rect width="328" height="628" fill="url(#bg)"/>
  <circle cx="305" cy="350" r="175" fill="none" stroke="#6672df" stroke-opacity=".18"/>
  <circle cx="305" cy="350" r="125" fill="none" stroke="#6672df" stroke-opacity=".18"/>
  ${logo(36, 54, 90)}
  ${text(36, 194, 46, '#ffffff', 'Kurlo', 'font-weight="bold"')}
  ${text(36, 240, 21, '#c3c8f6', 'Your APIs.')}
  ${text(36, 272, 21, '#c3c8f6', 'Your workspace.')}
  <rect x="36" y="506" width="38" height="4" rx="2" fill="#8993ff"/>
  ${text(36, 549, 17, '#c3c8f6', 'Local-first API client')}
  ${text(36, 577, 15, '#a2a9d3', 'No account required.')}
`);
await bmp(welcome, join(windows, 'welcome.bmp'));
await sharp(welcome).png().toFile(join(windows, 'welcome.png'));
await bmp(svg(300, 114, `<rect width="300" height="114" fill="#ffffff"/>${text(38, 70, 32, '#292d45', 'Kurlo', 'font-weight="bold"')}${logo(206, 21, 72)}`), join(windows, 'header.bmp'));

const dmgBackground = svg(720, 500, `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfbfe"/><stop offset="1" stop-color="#eceef7"/></linearGradient>
    <radialGradient id="glow" cx="360" cy="250" r="300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#5865f2" stop-opacity="0.07"/><stop offset="1" stop-color="#5865f2" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="720" height="500" fill="url(#bg)"/>
  <rect width="720" height="500" fill="url(#glow)"/>
  ${logo(314, 44, 30)}
  ${text(352, 67, 21, '#1f2333', 'Kurlo', 'font-weight="600" letter-spacing="-0.3"')}
  <path d="M282 244C322 214 398 214 438 244" fill="none" stroke="#5865f2" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9"/>
  <path d="M435.5 233.6L441 246.5L427.1 244.8" fill="none" stroke="#5865f2" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  ${text(360, 398, 14, '#6a7088', 'Drag Kurlo to Applications to install', 'text-anchor="middle"')}
`);
await sharp(dmgBackground).png().toFile(join(darwin, 'dmg-background.png'));
await sharp(dmgBackground, { density: 144 }).withMetadata({ density: 144 }).png().toFile(join(darwin, 'dmg-background@2x.png'));
console.log('Installer artwork regenerated.');
