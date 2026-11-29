// Importă articolele de pe vechiul WordPress (ninjaromania.ro) în data/news.json + content/stiri/<slug>.html
// și descarcă pozele în public/media/stiri/. Se rulează din GitHub Actions (workflow „Import știri WordPress”).
// Rulare locală: node scripts/import-wp.mjs   (Node 20+, fără dependențe)
import fs from 'node:fs';
import path from 'node:path';

const WP = process.env.WP_URL || 'https://ninjaromania.ro';
const MEDIA_DIR = 'public/media/stiri';
fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync('content/stiri', { recursive: true });

const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'ninjaromania-import' } }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; };
const json = async (u) => (await get(u)).json();
const decode = (s) => s.replace(/&#8211;/g, '–').replace(/&#8212;/g, '—').replace(/&#8217;/g, '’').replace(/&#8220;|&#8221;/g, '"').replace(/&#038;|&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n));

const mediaCache = {};
async function mediaUrl(id) {
  if (!id) return null;
  if (mediaCache[id] !== undefined) return mediaCache[id];
  try { const m = await json(`${WP}/wp-json/wp/v2/media/${id}`); mediaCache[id] = m.source_url; } catch { mediaCache[id] = null; }
  return mediaCache[id];
}
const saved = {};
async function download(url) {
  if (!url) return null;
  url = url.replace(/^http:/, 'https:');
  if (saved[url]) return saved[url];
  const rel = url.split('/wp-content/uploads/')[1];
  if (!rel) return url;
  const local = path.join(MEDIA_DIR, rel.replace(/\//g, '-'));
  if (!fs.existsSync(local)) {
    try { const b = Buffer.from(await (await get(url)).arrayBuffer()); fs.writeFileSync(local, b); }
    catch (e) { console.warn('poză lipsă:', url, e.message); return (saved[url] = null); }
  }
  return (saved[url] = '/' + local.replace(/^public\//, ''));
}

async function clean(html) {
  // imagini din shortcode-uri WPBakery
  const ids = [...html.matchAll(/\[vc_single_image[^\]]*image="(\d+)"[^\]]*\]/g)].map((m) => m[1]);
  for (const id of ids) {
    const u = await download(await mediaUrl(id));
    html = html.replace(new RegExp(`\\[vc_single_image[^\\]]*image="${id}"[^\\]]*\\]`), u ? `<figure><img src="${u}" alt="" loading="lazy"></figure>` : '');
  }
  // galerii WPBakery
  for (const m of [...html.matchAll(/\[vc_gallery[^\]]*images="([\d,]+)"[^\]]*\]/g)]) {
    const imgs = [];
    for (const id of m[1].split(',')) { const u = await download(await mediaUrl(id)); if (u) imgs.push(`<img src="${u}" alt="" loading="lazy">`); }
    html = html.replace(m[0], `<div class="gal">${imgs.join('')}</div>`);
  }
  // restul shortcode-urilor: scoatem doar etichetele
  html = html.replace(/\[\/?(vc_|trx_|contact-form|mc4wp)[^\]]*\]/g, '');
  // imagini <img> directe din wp-content
  for (const m of [...html.matchAll(/(?:src|href)="(https?:\/\/(?:www\.)?ninjaromania\.ro\/wp-content\/uploads\/[^"]+)"/g)]) {
    const u = await download(m[1].replace(/-\d+x\d+(\.\w+)$/, '$1'));
    if (u) html = html.split(m[1]).join(u);
  }
  html = html.replace(/ (class|style|srcset|sizes|width|height)="[^"]*"/g, '').replace(/<p>\s*(&nbsp;)?\s*<\/p>/g, '').replace(/\n{3,}/g, '\n\n');
  return html.trim();
}

const posts = [];
for (let page = 1; ; page++) {
  let batch;
  try { batch = await json(`${WP}/wp-json/wp/v2/posts?per_page=50&page=${page}&_fields=id,slug,date,title,content,excerpt,featured_media,categories,link`); }
  catch { break; }
  if (!batch.length) break;
  posts.push(...batch);
  if (batch.length < 50) break;
}
const news = [];
for (const p of posts) {
  const slug = decodeURIComponent(p.slug);
  const body = await clean(p.content.rendered || '');
  const image = await download(await mediaUrl(p.featured_media)) || (body.match(/<img src="([^"]+)"/) || [])[1] || null;
  const text = decode(body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
  fs.writeFileSync(`content/stiri/${slug}.html`, body + '\n');
  news.push({ slug, date: p.date.slice(0, 10), title: decode(p.title.rendered), excerpt: text.slice(0, 220) + (text.length > 220 ? '…' : ''), image, old_url: new URL(p.link).pathname });
  console.log('✓', p.date.slice(0, 10), slug);
}
news.sort((a, b) => b.date.localeCompare(a.date));
fs.writeFileSync('data/news.json', JSON.stringify(news, null, 1) + '\n');
console.log(`Gata: ${news.length} articole, ${Object.values(saved).filter(Boolean).length} poze.`);
