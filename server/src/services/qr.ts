import QRCode from 'qrcode';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { badRequest } from '../utils/errors.js';

export interface QrStyle { fg: string; bg: string; shape: 'square' | 'rounded' | 'dots'; logo: boolean; eye?: string | null }
export const STANDARD: QrStyle = { fg: '#08080C', bg: '#FFFFFF', shape: 'square', logo: false };
export const eventUrl = (slug: string) => `${env.PUBLIC_APP_URL}/event/${slug}`;

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
/** Scanners need dark modules on a light ground with strong contrast. */
export function assertScannable(s: Pick<QrStyle, 'fg' | 'bg' | 'eye'>) {
  for (const c of [s.fg, s.eye].filter(Boolean) as string[]) {
    if ((lum(s.bg) + 0.05) / (lum(c) + 0.05) < 4.5) throw badRequest('QR_CONTRAST', 'Pick a darker code color or a lighter background so phones can scan it');
  }
}

export function qrSvg(text: string, s: QrStyle): string {
  // Highest error correction when the centre is covered by the logo.
  const { modules } = QRCode.create(text, { errorCorrectionLevel: s.logo ? 'H' : 'Q' });
  const n = modules.size, q = 4, total = n + q * 2;
  const isEye = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const hole = s.logo ? Math.ceil(n * 0.2) | 1 : 0;
  const h0 = (n - hole) / 2;
  const inHole = (x: number, y: number) => s.logo && x >= h0 && x < h0 + hole && y >= h0 && y < h0 + hole;
  let d = '', shapes = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!modules.get(y, x) || isEye(x, y) || inHole(x, y)) continue;
    const px = x + q, py = y + q;
    if (s.shape === 'dots') shapes += `<circle cx="${px + 0.5}" cy="${py + 0.5}" r=".46"/>`;
    else if (s.shape === 'rounded') shapes += `<rect x="${px + 0.02}" y="${py + 0.02}" width=".96" height=".96" rx=".3"/>`;
    else d += `M${px} ${py}h1v1h-1z`;
  }
  const r = s.shape === 'square' ? 0 : s.shape === 'rounded' ? 1.6 : 2.4;
  const eye = s.eye || s.fg;
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) =>
    `<rect x="${x + q + 0.5}" y="${y + q + 0.5}" width="6" height="6" rx="${r}" fill="none" stroke="${eye}" stroke-width="1"/><rect x="${x + q + 2}" y="${y + q + 2}" width="3" height="3" rx="${r / 2}" fill="${eye}"/>`).join('');
  let logo = '';
  if (s.logo) {
    const k = (hole - 1.2) / 32, o = q + h0 + 0.6;
    logo = `<g transform="translate(${o} ${o}) scale(${k})" stroke="${s.fg}" stroke-width="3.6" stroke-linecap="round"><path d="M4.5 13v4M10.25 9.5v13M16 3.5v25M21.75 9.5v13M27.5 13v4"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="1024" height="1024"${s.shape === 'square' ? ' shape-rendering="crispEdges"' : ''}><rect width="${total}" height="${total}" fill="${s.bg}"/><g fill="${s.fg}">${d ? `<path d="${d}"/>` : shapes}</g>${eyes}${logo}</svg>`;
}
export const qrPng = (svg: string) => sharp(Buffer.from(svg), { density: 144 }).resize(2048, 2048).png().toBuffer();
