// Writes static HTML for public pages, plus the sitemap, robots.txt, llms.txt and share images.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
const root = path.resolve(import.meta.dirname, '..'), dist = path.join(root, 'dist'), repo = path.resolve(root, '..');
let envUrl = process.env.PUBLIC_APP_URL;
if (!envUrl) envUrl = (await fs.readFile(path.join(repo, '.env'), 'utf8').catch(() => '')).match(/^PUBLIC_APP_URL=(.+)$/m)?.[1]?.trim();
const site = (envUrl || 'http://localhost:4000').replace(/\/$/, '');
const { PAGES, render } = await import(path.join(root, 'dist-ssr', 'entry-server.js'));
const shell = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const fill = (head, app, lang, dir) => shell.replace(/<!--head-->[\s\S]*?<!--\/head-->/, () => head).replace('<div id="root"><!--app-->', () => `<div id="root"${app ? ` data-lang="${lang}"` : ''}>${app}`).replace(/<html[^>]*>/, `<html lang="${lang}" dir="${dir}">`);
for (const p of PAGES) {
  const r = await render(p, site), url = site + p.path;
  const head = [`<title>${esc(r.title)}</title>`, `<meta name="description" content="${esc(r.desc)}" />`, '<meta name="robots" content="index, follow, max-image-preview:large" />', `<link rel="canonical" href="${url}" />`, ...Object.entries(p.alt).map(([l, h]) => `<link rel="alternate" hreflang="${l}" href="${site + h}" />`),
    '<meta property="og:type" content="website" />', '<meta property="og:site_name" content="NextDrop" />', `<meta property="og:title" content="${esc(r.title)}" />`, `<meta property="og:description" content="${esc(r.desc)}" />`, `<meta property="og:url" content="${url}" />`, `<meta property="og:image" content="${site}/og.png" />`, '<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />', `<meta property="og:locale" content="${{ fr: 'fr_MA', en: 'en_US', ar: 'ar_MA', 'ar-MA': 'ar_MA' }[r.lang]}" />`, '<meta name="twitter:card" content="summary_large_image" />',
    r.ld && `<script type="application/ld+json">${r.ld.replace(/</g, '\\u003c')}</script>`].filter(Boolean).join('\n    ');
  const dir = path.join(dist, p.path); await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'index.html'), fill(head, r.html, r.lang, r.dir));
}
await fs.writeFile(path.join(dist, 'app.html'), fill('<title>NextDrop</title>\n    <meta name="robots" content="noindex, nofollow" />', '', 'fr', 'ltr'));
const now = new Date().toISOString().slice(0, 10);
await fs.writeFile(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${PAGES.map((p) => `  <url><loc>${site}${p.path}</loc><lastmod>${now}</lastmod>${Object.entries(p.alt).map(([l, h]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${site}${h}"/>`).join('')}</url>`).join('\n')}\n</urlset>\n`);
// Private pages stay crawlable so that their noindex header can be read; only the API is blocked.
await fs.writeFile(path.join(dist, 'robots.txt'), `User-agent: *\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`);
await fs.writeFile(path.join(dist, 'llms.txt'), `# NextDrop\n\n> Web app for DJs in Morocco. Guests scan a QR code to request songs and send tips; the DJ controls the queue. Guests need no app and no account.\n\n- Plans: Starter 49 DH/month with 15% commission on tips, Pro 99 DH/month with 8%, Elite 199 DH/month with 3%.\n- Free trial: 30 days with Pro features and 8% commission, no bank card.\n- A tip raises a song's priority and never guarantees that it is played.\n- Languages: French, English, Arabic, Moroccan Darija.\n- Status: payments are simulated until a Moroccan payment provider contract is in place.\n\n## Pages\n\n- [Home, French](${site}/)\n- [Home, English](${site}/en)\n- [Home, Arabic](${site}/ar)\n- [Home, Darija](${site}/darija)\n- [Guide to QR code song requests, French](${site}/guide)\n- [Guide to QR code song requests, English](${site}/en/guide)\n- [Refund policies](${site}/legal/refunds)\n`);
const mark = (x, y, s, w = '#fff') => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke-width="3.6" stroke-linecap="round"><path d="M4.5 13v4M10.25 9.5v13M21.75 9.5v13M27.5 13v4" stroke="${w}"/><path d="M16 3.5v25" stroke="#8B5CF6"/></g>`;
const heat = ['#00E5FF', '#4d9dff', '#8B5CF6', '#c945c6', '#FF2D95'];
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#08080C"/>${[120, 200, 310, 440, 560].map((h, i) => `<rect x="${790 + i * 72}" y="${630 - h}" width="56" height="${h + 20}" rx="12" fill="${heat[i]}"/>`).join('')}${mark(64, 56, 2.2)}<g font-family="Space Grotesk, Helvetica Neue, Arial, sans-serif" font-weight="700" fill="#fff"><text x="148" y="108" font-size="46">NextDrop</text><text x="72" y="300" font-size="84">Your Crowd.</text><text x="72" y="394" font-size="84">Your Music.</text><text x="72" y="488" font-size="84">Your Money.</text></g></svg>`)).png().toFile(path.join(dist, 'og.png'));
await fs.rm(path.join(root, 'dist-ssr'), { recursive: true, force: true });
console.log(`Prerendered ${PAGES.length} pages for ${site}`);
