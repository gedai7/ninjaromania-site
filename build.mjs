// Generează site-ul static ninjaromania.ro în dist/ din data/*.json și content/*.html.
// Rulare: node build.mjs        (fără dependențe)
// BASE=/ninjaromania-site node build.mjs   → pentru previzualizare pe GitHub Pages (site într-un subfolder)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const BASE = (process.env.BASE || '').replace(/\/$/, '');
const OUT = 'dist';
const R = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const site = R('data/site.json');
const seasonsCfg = R('data/seasons.json');
const comps = R('data/competitions.json');
const athletesArr = R('data/athletes.json');
const intl = R('data/international.json');
const history = R('data/history.json');
const content = (f) => fs.readFileSync(path.join('content', f), 'utf8');

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const L = (p) => (p.startsWith('/') ? BASE + p : p);
const ver = (u) => { try { return L(u) + '?v=' + createHash('md5').update(fs.readFileSync('public' + u)).digest('hex').slice(0, 8); } catch { return L(u); } };
const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const frange = (ev) => { if (!ev.date_end || ev.date_approx) return fdate(ev.date, ev.date_approx); const [y, m, z] = ev.date.split('-').map(Number), [y2, m2, z2] = ev.date_end.split('-').map(Number); return y === y2 && m === m2 ? `${z}–${z2} ${LUNI[m - 1]} ${y}` : `${fdate(ev.date)} – ${fdate(ev.date_end)}`; };
const fdate = (d, approx) => { const [y, m, z] = d.split('-').map(Number); return approx ? `${LUNI[m - 1]} ${y}` : `${z} ${LUNI[m - 1]} ${y}`; };
const ftime = (s) => { if (s == null) return '–'; const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r.toFixed(2).padStart(5, '0')}`; };
const DIVS = Object.fromEntries(seasonsCfg.divisions.map((d) => [d.id, d.label]));
const divLabel = (div, sex) => (div === 'OPEN' ? 'Open' : `${DIVS[div] || div} ${sex === 'F' ? 'fete' : 'băieți'}`).replace(/(Adulți|Elite|Pro|Amatori|Master 40\+) fete/, '$1 – Feminin').replace(/(Adulți|Elite|Pro|Amatori|Master 40\+) băieți/, '$1 – Masculin');
const DIV_ORDER = ['U7', 'U9', 'U11', 'U13', 'U15', 'KIDSOPEN', 'AMATEUR', 'ADULT', 'M40', 'PRO', 'ELITE', 'OPEN'];
Object.assign(DIVS, { PRO: 'Pro', AMATEUR: 'Amatori', M40: 'Master 40+', KIDSOPEN: 'Traseu copii – open' });
const divKey = (k) => { const [d, s] = k.split('|'); return DIV_ORDER.indexOf(d) * 2 + (s === 'M' ? 1 : 0); };
const leaguePts = (place) => seasonsCfg.scale[place - 1] ?? seasonsCfg.scale_rest;

/* ---------- date: sportivi, rezultate, clasamente ---------- */
// corecturi de nume (data/name-fixes.json): ordinea numelui de familie, scriere, unificare duplicate
const fixes = fs.existsSync('data/name-fixes.json') ? R('data/name-fixes.json') : {};
const mergeTo = (id) => { let x = id, n = 0; while (fixes[x]?.merge && n++ < 10) x = fixes[x].merge; return x; };
const displayName = (a) => {
  const f = fixes[a.id] || {};
  const w = (f.name || a.name).replace(/\s*-\s*/g, '-').split(/\s+/).filter(Boolean);
  const fam = (f.fam ?? a.family ?? [0]).filter((i) => i < w.length);
  return [...fam.map((i) => w[i]), ...w.filter((_, i) => !fam.includes(i))].join(' ');
};
// la o unire, numele afișat e al variantei cu cele mai multe rezultate (la egalitate, cel mai complet)
const rawCount = {};
for (const f of fs.readdirSync('data/results')) for (const r of R('data/results/' + f).results) rawCount[r.athlete] = (rawCount[r.athlete] || 0) + 1;
for (const e of intl) for (const r of e.results) rawCount[r.athlete] = (rawCount[r.athlete] || 0) + 1;
const groupBest = {};
for (const a of athletesArr) {
  const root = mergeTo(a.id), cur = groupBest[root];
  const score = (x) => [fixes[x.id]?.name ? 1 : 0, rawCount[x.id] || 0, x.name.split(/\s+/).length];
  const better = !cur || (() => { const A = score(a), B = score(cur); for (let i = 0; i < 3; i++) if (A[i] !== B[i]) return A[i] > B[i]; return false; })();
  if (better) groupBest[root] = a;
}
const ath = Object.fromEntries(athletesArr.filter((a) => mergeTo(a.id) === a.id).map((a) => [a.id, { ...a, name: displayName(groupBest[a.id] || a), aliases: [...a.aliases], results: [] }]));
for (const a of athletesArr) if (mergeTo(a.id) !== a.id) { const t = ath[mergeTo(a.id)]; if (t) { t.aliases.push(a.name, ...a.aliases); t.club ||= a.club; t.nwr ||= a.nwr; } }
// GET Warrior = numele sub care a concurat Ninja Sport până în 2023
const clubFor = (id, year) => { const c = ath[id]?.club || ''; return year && +year <= 2023 && /^(GET Warrior|Ninja Sport România)$/.test(c) ? 'Ninja Sport [GET Warrior]' : c === 'GET Warrior' ? (year ? 'Ninja Sport România' : 'Ninja Sport [GET Warrior]') : c; };
const compById = Object.fromEntries(comps.map((c) => [c.id, c]));

// rezultatele fiecărei competiții, cu locurile calculate (puncte, apoi timp)
for (const c of comps) {
  const f = `data/results/${c.id}.json`;
  c.groups = {};
  if (!fs.existsSync(f)) continue;
  const data = R(f);
  c.source = data.source;
  for (const r of data.results) (c.groups[`${r.div}|${r.sex}`] ||= []).push({ ...r, athlete: mergeTo(r.athlete) });
  for (const [k, list] of Object.entries(c.groups)) {
    if (list[0].place != null) list.sort((a, b) => a.place - b.place);
    else {
      list.sort((a, b) => b.pts - a.pts || (a.time ?? 1e9) - (b.time ?? 1e9));
      list.forEach((r, i) => { const p = list[i - 1]; r.place = p && p.pts === r.pts && (p.time ?? null) === (r.time ?? null) ? p.place : i + 1; });
    }
    const best = Math.max(...list.map((r) => r.pts ?? 0));
    for (const r of list) {
      r.lpts = r.lpts ?? (c.type === 'etapa' ? leaguePts(r.place) * (c.final ? seasonsCfg.final_multiplier : 1) : null);
      r.perf = r.pts != null && best > 0 ? r.pts / best : null;
      r.n = list.length;
      ath[r.athlete]?.results.push({ comp: c, ...r, key: k });
    }
  }
  c.hasResults = Object.keys(c.groups).length > 0;
}
for (const ev of intl) {
  ev.type = ev.type === 'ocr' ? 'international-ocr' : 'international';
  for (const r of ev.results) { r.athlete = mergeTo(r.athlete); ath[r.athlete]?.results.push({ comp: ev, ...r, intl: true }); }
}

// clasament pe sezon
const seasons = [...new Set(comps.filter((c) => c.type === 'etapa' || c.type === 'liga').map((c) => c.season))].sort((a, b) => b - a);
function seasonStandings(season) {
  const stages = comps.filter((c) => c.season === season && (c.type === 'etapa' || c.type === 'liga')).sort((a, b) => a.date.localeCompare(b.date));
  const held = stages.length, counted = stages[0]?.type === 'liga' ? held : Math.max(1, held - seasonsCfg.drop_worst);
  const tables = {};
  for (const st of stages) for (const [k, list] of Object.entries(st.groups)) for (const r of list) {
    const t = (tables[k] ||= {}); const row = (t[r.athlete] ||= { athlete: r.athlete, per: {}, wins: 0, best: 99 });
    row.per[st.id] = r; if (r.place === 1) row.wins++; row.best = Math.min(row.best, r.place);
  }
  const out = {};
  for (const [k, t] of Object.entries(tables)) {
    const rows = Object.values(t).map((row) => {
      const vals = stages.map((s) => ({ id: s.id, v: row.per[s.id]?.lpts ?? 0, final: s.final }));
      const must = vals.filter((x) => x.final), rest = vals.filter((x) => !x.final).sort((a, b) => b.v - a.v);
      const used = [...must, ...rest.slice(0, Math.max(0, counted - must.length))];
      row.total = Math.round(used.reduce((s, x) => s + x.v, 0) * 10) / 10;
      row.dropped = new Set(vals.filter((x) => !used.includes(x) && row.per[x.id]).map((x) => x.id));
      return row;
    });
    rows.sort((a, b) => b.total - a.total || b.wins - a.wins || a.best - b.best);
    rows.forEach((r, i) => (r.rank = i + 1));
    out[k] = rows;
  }
  return { stages, held, counted, tables: out };
}
const standings = Object.fromEntries(seasons.map((s) => [s, seasonStandings(s)]));

/* ---------- șablon ---------- */
const ICON = {
  facebook: '<svg viewBox="0 0 24 24"><path d="M14 8h3V4h-3c-2.8 0-4 1.7-4 4.3V10H7v4h3v8h4v-8h3l1-4h-4V8.6c0-.4.3-.6.6-.6z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24"><path d="M12 7.3A4.7 4.7 0 1 0 16.7 12 4.7 4.7 0 0 0 12 7.3zm0 7.7a3 3 0 1 1 3-3 3 3 0 0 1-3 3zm6-7.9a1.1 1.1 0 1 1-1.1-1.1A1.1 1.1 0 0 1 18 7.1zM21.9 7a5.4 5.4 0 0 0-1.5-3.9A5.4 5.4 0 0 0 16.5 1.6C15 1.5 9 1.5 7.5 1.6a5.4 5.4 0 0 0-3.9 1.5A5.4 5.4 0 0 0 2.1 7c-.1 1.5-.1 7.5 0 9a5.4 5.4 0 0 0 1.5 3.9 5.4 5.4 0 0 0 3.9 1.5c1.5.1 7.5.1 9 0a5.4 5.4 0 0 0 3.9-1.5 5.4 5.4 0 0 0 1.5-3.9c.1-1.5.1-7.5 0-9z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24"><path d="M19.6 6.7a4.8 4.8 0 0 1-3.8-4.2V2h-3.4v13.4a2.9 2.9 0 1 1-2-2.7V9.2a6.3 6.3 0 1 0 5.4 6.2V8.6a8.2 8.2 0 0 0 4.8 1.5V6.7z"/></svg>',
};
const wrapTitles = (html) => html.replace(/<(h1|h2)([^>]*class="page-title"[^>]*)>([\s\S]*?)<\/\1>/g, (m, t, a, inner) => `<${t}${a}><span class="tt">${inner}</span></${t}>`);
const linkify = (html) => html.replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}/`);

function layout({ title, active, body, desc = '', pathName = '/', noindex = false }) {
  const nav = site.nav.map(({ label, href }) => `<a href="${L(href)}"${href === active ? ' class="on" aria-current="page"' : ''}>${esc(label)}</a>`).join('');
  const soc = Object.entries(site.social).map(([k, u]) => `<a href="${u}" target="_blank" rel="noopener" aria-label="${k}">${ICON[k] || ''}</a>`).join('');
  const full = title ? `${title} – ${site.name}` : `${site.name} – ${site.tagline}`;
  return `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc || site.tagline)}">
<link rel="icon" href="${L('/favicon.ico')}" sizes="any">
<link rel="apple-touch-icon" href="${L('/apple-touch-icon.png')}">
<meta name="theme-color" content="#000000">
<link rel="canonical" href="${site.url}${pathName}">
<meta property="og:type" content="website"><meta property="og:locale" content="ro_RO">
<meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(desc || site.tagline)}">
<meta property="og:url" content="${site.url}${pathName}"><meta property="og:image" content="${site.url}/assets/og.jpg">
${BASE || noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}
<link rel="stylesheet" href="${ver('/assets/style.css')}">
<link rel="stylesheet" href="${ver('/assets/liga.css')}">
</head>
<body>
<header class="site-head"><div class="wrap">
  <div class="head-top"><a class="logo" href="${L('/')}"><img src="${L('/assets/logo.png')}" alt="${esc(site.name)}" width="156" height="64"><span class="logo-txt">Liga Română<br>de Ninja Sport</span></a><div class="head-social">${soc}</div></div>
  <nav class="nav nav-liga" aria-label="Meniu principal">${nav}</nav>
</div></header>
${BASE ? '<div class="preview-bar">Previzualizare – versiunea de test a noului sait ninjaromania.ro</div>' : ''}
<main><div class="wrap">
${linkify(wrapTitles(body))}
</div></main>
<footer class="site-foot"><div class="wrap">
  <div class="foot-grid">
    <div><h4>Liga Română de Ninja Sport</h4><p>Asociația Club Sportiv Ninja Sport</p><p>Sala de antrenament: <a href="${site.gym_url}" target="_blank" rel="noopener">ninjasport.ro</a></p></div>
    <div><h4>Contact</h4><p><a href="mailto:${site.email}">${esc(site.email)}</a></p><p><a href="${site.phone_href}">${esc(site.phone)}</a></p></div>
    <div><h4>Social</h4><div class="head-social">${soc}</div></div>
  </div>
  <p class="copy">© ${new Date().getFullYear()} Asociația Club Sportiv Ninja Sport · Pe sait se publică doar numele, clubul și categoria sportivilor.</p>
</div></footer>
<script src="${ver('/assets/liga.js')}" defer></script>
</body>
</html>`;
}
const pages = {};
const page = (p, opts) => (pages[p] = layout({ ...opts, pathName: p }));
const aLink = (id) => { const a = ath[id]; return a ? `<a href="/sportivi/${a.id}/">${esc(a.name)}</a>` : esc(id); };
const cLabel = (c) => { if (c.label) return c.label; const city = (c.location || '').split(',').pop().trim() || 'București'; const [y, m] = c.date.split('-').map(Number); return `${c.name.replace(/\s*\b(19|20)\d\d\b/g, '').replace(/\s+–\s*$/, '').trim()} (${city}, România, ${LUNI[m - 1]} ${y})`; };
const cLink = (c) => `<a href="/competitii/${c.id}/">${esc(cLabel(c))}</a>`;
const medal = (p) => (p === 1 ? '<span class="m m1">1</span>' : p === 2 ? '<span class="m m2">2</span>' : p === 3 ? '<span class="m m3">3</span>' : p ?? '–');
const typeLabel = { etapa: 'Etapă campionat', liga: 'Etapă LRNS', open: 'Competiție open', international: 'Internațional – Ninja', 'international-ocr': 'OCR / Spartan' };

/* ---------- pagini: competiții ---------- */
function resultsTable(c, list, k) {
  const etapa = c.type === 'etapa' || (c.type === 'open' && list.some((r) => r.pts != null)), liga = c.type === 'liga', lr = c.type === 'etapa' || liga;
  return `<div class="tw"><table class="res"><thead><tr><th>Loc</th><th>Sportiv</th><th>Club</th>${etapa ? '<th>Puncte traseu</th><th>Timp</th>' : ''}${lr ? '<th title="Puncte pentru clasamentul pe sezon">Puncte LRNS</th>' : ''}</tr></thead><tbody>${list.map((r) => `<tr><td class="pl">${medal(r.place)}</td><td>${aLink(r.athlete)}</td><td class="club">${esc(clubFor(r.athlete, c.season))}</td>${etapa ? `<td class="num">${r.pts}</td><td class="num">${ftime(r.time)}</td>` : ''}${lr ? `<td class="num">${r.lpts ?? '–'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
const allEvents = [...comps, ...intl].sort((a, b) => b.date.localeCompare(a.date));
for (const c of comps) {
  const groups = Object.entries(c.groups).sort((a, b) => divKey(a[0]) - divKey(b[0]));
  const n = groups.reduce((s, [, l]) => s + l.length, 0);
  page(`/competitii/${c.id}/`, {
    title: cLabel(c), active: '/competitii/', desc: `${c.name} – ${fdate(c.date)}${c.location ? ', ' + c.location : ''}. Rezultate și clasament.`,
    body: `<p class="crumbs"><a href="/competitii/">Competiții</a> › ${c.season}</p>
<h1 class="page-title">${esc(cLabel(c))}</h1>
<div class="facts"><span><b>Data</b>${frange(c)}</span>${c.location ? `<span><b>Locație</b>${esc(c.location)}</span>` : ''}${c.organizer ? `<span><b>Organizator</b>${esc(c.organizer)}</span>` : ''}<span><b>Tip</b>${typeLabel[c.type]}${c.cancelled ? ' – anulat' : ''}</span>${n ? `<span><b>Participanți</b>${n}</span>` : ''}</div>
${c.about ? `<div class="prose">${c.about}</div>` : ''}${c.cancelled ? '' : groups.length ? `<div class="jump">${groups.map(([k]) => `<a href="#${k.replace('|', '-')}">${divLabel(...k.split('|'))}</a>`).join('')}</div>` + groups.map(([k, list]) => `<section id="${k.replace('|', '-')}"><h2 class="sub">${divLabel(...k.split('|'))} <small>${list.length} sportivi</small></h2>${resultsTable(c, list, k)}</section>`).join('') : `<p class="empty">Rezultatele acestei competiții nu au fost încă introduse în baza de date.</p>`}${c.type === 'open' && c.source ? `<p class="src">Sursa: ${esc(c.source)}</p>` : ''}`,
  });
}
for (const ev of intl) {
  page(`/competitii/${ev.id}/`, {
    title: cLabel(ev), active: '/competitii/', desc: `${cLabel(ev)}, ${ev.location} – rezultatele sportivilor români.`,
    body: `<p class="crumbs"><a href="/competitii/">Competiții</a> › Internațional</p>
<h1 class="page-title">${esc(cLabel(ev))}</h1>
<div class="facts"><span><b>Data</b>${frange(ev)}</span><span><b>Locație</b>${esc(ev.location)}</span><span><b>Tip</b>${typeLabel[ev.type]}</span>${ev.level ? `<span><b>Nivel</b>${esc(ev.level)}</span>` : ''}<span><b>Sportivi români</b>${new Set(ev.results.map((r) => r.athlete)).size}</span></div>
${ev.type === 'international-ocr' ? '<p class="rules">Competiție de OCR / curse cu obstacole. Rezultatele apar în categoria separată <a href="/clasamente/ocr/">OCR</a> și nu intră în clasamentele de ninja.</p>' : ''}
<div class="tw"><table class="res"><thead><tr><th>Loc</th><th>Sportiv</th><th>Categorie / probă</th></tr></thead><tbody>${[...ev.results].sort((a, b) => (a.div || '').localeCompare(b.div || '') * (ev.type === 'international-ocr' ? 1 : 0) || (a.place ?? 999) - (b.place ?? 999)).map((r) => `<tr><td class="pl">${r.status ? esc(r.status) : medal(r.place)}${r.n ? `<small> / ${r.n}</small>` : ''}</td><td>${aLink(r.athlete)}</td><td>${esc(r.div || '')}</td></tr>`).join('')}</tbody></table></div>
<p class="src">Sursa: ${esc(ev.source)}.${ev.url ? ` <a href="${esc(ev.url)}" rel="noopener">Pagina competiției</a>.` : ''} Lipsa locului înseamnă participare fără rezultat cunoscut; clasamentul complet se găsește la organizator.</p>`,
  });
}
{
  const byYear = {};
  for (const e of allEvents) (byYear[e.date.slice(0, 4)] ||= []).push(e);
  const card = (e) => `<a class="ev-card t-${e.type}" href="/competitii/${e.id}/"><span class="d">${e.date_end ? frange(e) : fdate(e.date, e.date_approx)}</span><b>${esc(e.name)}</b><small>${esc(e.location || '')}</small><span class="tag">${typeLabel[e.type]}${e.cancelled ? ' · anulat' : ''}</span></a>`;
  page('/competitii/', {
    title: 'Competiții', active: '/competitii/', desc: 'Calendarul și arhiva competițiilor de ninja din România, plus participările echipei României la competiții internaționale.',
    body: `<h1 class="page-title">Competiții</h1>
<section class="next"><h2 class="sub">Calendar 2027</h2><p>Competițiile de Ninja, OCR și Spartan din 2027, din România, Europa și America, sunt în <a href="/calendar/">calendarul 2027</a>. Mai jos găsești arhiva tuturor competițiilor, din 2015 până azi.</p><p><a class="btn" href="/calendar/">Vezi calendarul 2027</a></p></section>
<div class="filters" data-filter="ev-card"><button class="on" data-f="">Toate</button><button data-f="t-etapa">Campionat</button><button data-f="t-international">Internațional – Ninja</button><button data-f="t-international-ocr">OCR / Spartan</button><button data-f="t-open">Open / arhivă</button><button data-f="t-liga">Liga 2019</button></div>
${Object.keys(byYear).sort().reverse().map((y) => `<section class="year"><h2 class="sub">${y}</h2><div class="ev-grid">${byYear[y].map(card).join('')}</div></section>`).join('')}`,
  });
}

/* ---------- calendar competițional (data/calendar-<an>.json) ---------- */
const HIDDEN = new Set();
const calFiles = fs.readdirSync('data').filter((f) => /^calendar-\d{4}\.json$/.test(f)).sort();
const calendar = calFiles.length ? R('data/' + calFiles.at(-1)) : null;
const icsFiles = {};
if (calendar) {
  const CY = calendar.year;
  const TARI = { RO: 'România', PL: 'Polonia', FR: 'Franța', DE: 'Germania', IT: 'Italia', CH: 'Elveția', AT: 'Austria', ES: 'Spania', SE: 'Suedia', UK: 'Marea Britanie', EE: 'Estonia', AD: 'Andorra', HR: 'Croația', GR: 'Grecia', US: 'SUA', MX: 'Mexic', AE: 'Emiratele Arabe Unite', CN: 'China', TR: 'Turcia', EG: 'Egipt' };
  const OTHER = new Set(['AE', 'CN', 'TR', 'EG']);
  const AMERICA = new Set(['US', 'MX', 'CA']);
  const FMT = { ninja: 'Ninja', ocr: 'OCR', spartan: 'Spartan', pentatlon: 'Pentatlon modern' };
  const LS = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'noi', 'dec'];
  const region = (c) => (c === 'RO' ? 'ro' : AMERICA.has(c) ? 'america' : OTHER.has(c) ? 'alte' : 'europa');
  const cls = (e) => ['cal-card', `f-${e.format}`, `r-${region(e.country)}`, e.champ ? 'f-champ' : ''].filter(Boolean).join(' ');
  const place = (e) => [e.city, TARI[e.country] || e.country].filter(Boolean).join(', ') + (e.tentative_place ? ' (de confirmat)' : '');
  const badge = (e) => {
    const [, m, d] = e.date.split('-').map(Number);
    if (!e.date_end) return `<b>${d}</b><span>${LS[m - 1]}</span>`;
    const [, m2, d2] = e.date_end.split('-').map(Number);
    return m === m2 ? `<b>${d}–${d2}</b><span>${LS[m - 1]}</span>` : `<b>${d} ${LS[m - 1]}</b><span>– ${d2} ${LS[m2 - 1]}</span>`;
  };
  // fișiere .ics (calendar de telefon): un eveniment pe zi întreagă, DTEND = ziua de după
  const icsDate = (d) => d.replace(/-/g, '');
  const nextDay = (d) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
  const icsEsc = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const vevent = (e) => ['BEGIN:VEVENT', `UID:${e.id}-${CY}@ninjaromania.ro`, `DTSTAMP:${icsDate(calendar.updated)}T000000Z`, `DTSTART;VALUE=DATE:${icsDate(e.date)}`, `DTEND;VALUE=DATE:${icsDate(nextDay(e.date_end || e.date))}`, `SUMMARY:${icsEsc(e.name + (e.tentative ? ' (dată de confirmat)' : ''))}`, `LOCATION:${icsEsc(place(e))}`, `DESCRIPTION:${icsEsc([FMT[e.format], e.champ ? 'Campionat' : '', e.note || '', e.url || ''].filter(Boolean).join(' · '))}`, e.url ? `URL:${e.url}` : '', 'END:VEVENT'].filter(Boolean).join('\r\n');
  const ics = (list, name) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ninjaromania.ro//Calendar//RO', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsEsc(name)}`, ...list.map(vevent), 'END:VCALENDAR', ''].join('\r\n');
  const all = [...calendar.events].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  icsFiles[`calendar/ninja-ocr-${CY}.ics`] = ics(all, `Ninja & OCR ${CY} – ninjaromania.ro`);
  for (const e of all) icsFiles[`calendar/ics/${e.id}.ics`] = ics([e], e.name);

  const card = (e) => `<article class="${cls(e)}"><div class="cal-date">${badge(e)}</div><div class="cal-body">
<h3>${esc(e.name)}${e.tentative ? ' <span class="cal-q" title="Dată de confirmat">?</span>' : ''}</h3>
<p class="cal-place">${esc(place(e))}</p>
<p class="cal-tags"><span class="tg tg-${e.format}">${FMT[e.format]}</span>${e.champ ? '<span class="tg tg-champ">Campionat</span>' : ''}${e.country === 'RO' ? '<span class="tg tg-ro">În România</span>' : ''}${e.tentative ? '<span class="tg tg-tba">De confirmat</span>' : ''}</p>
${e.note ? `<p class="cal-note">${esc(e.note)}</p>` : ''}
<p class="cal-links">${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">Site organizator ↗</a>` : ''}<a href="/calendar/ics/${e.id}.ics" download>+ În calendar</a></p>
</div></article>`;
  const byMonth = {};
  for (const e of all) (byMonth[+e.date.slice(5, 7)] ||= []).push(e);
  const countries = [...new Set(all.map((e) => e.country))].sort((a, b) => (TARI[a] || a).localeCompare(TARI[b] || b, 'ro'));
  page('/calendar/', {
    title: `Calendar ${CY} – Ninja & OCR`, active: '/calendar/',
    desc: `Calendarul competițiilor de Ninja, OCR și Spartan din ${CY}: România, Europa, America și Asia, cu campionatele europene și mondiale.`,
    body: `<h1 class="page-title">Calendar ${CY}</h1>
<p class="lead-in" style="margin-top:0">Competițiile de Ninja, OCR și Spartan din ${CY}, în România, Europa, America și Asia. Datele sunt cele anunțate de organizatori până la ${fdate(calendar.updated)} – verifică-le pe site-ul fiecărui organizator înainte să te înscrii.</p>
<p class="cta-row"><a class="btn" href="/calendar/ninja-ocr-${CY}.ics" download>Adaugă tot calendarul în telefon (.ics)</a></p>
<div class="cal-filters" data-group="f"><span>Format</span><button class="on" data-v="">Toate</button><button data-v="f-ninja">Ninja</button><button data-v="f-ocr">OCR</button><button data-v="f-spartan">Spartan</button><button data-v="f-pentatlon">Pentatlon</button><button data-v="f-champ">Campionate</button></div>
<div class="cal-filters" data-group="r"><span>Unde</span><button class="on" data-v="">Toate</button><button data-v="r-ro">România</button><button data-v="r-europa">Europa</button><button data-v="r-america">America</button><button data-v="r-alte">Asia și Africa</button></div>
<div class="cal-filters" data-group="c"><span>Țara</span><button class="on" data-v="">Toate</button>${countries.map((c) => `<button data-v="c-${c}">${esc(TARI[c] || c)}</button>`).join('')}</div>
<p class="cal-count" id="calN"></p>
${Object.keys(byMonth).map(Number).sort((a, b) => a - b).map((m) => `<section class="cal-month"><h2 class="sub">${LUNI[m - 1]} ${CY}</h2><div class="cal-list">${byMonth[m].map((e) => card(e).replace('class="cal-card', `data-c="c-${e.country}" class="cal-card`)).join('')}</div></section>`).join('')}
<p class="empty cal-none" id="calNone" hidden>Nicio competiție pentru filtrele alese.</p>
<section class="cal-tba"><h2 class="sub">Fără dată anunțată</h2><ul>${calendar.tba.map((t) => `<li><b>${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.name)}</a>` : esc(t.name)}</b> <span class="tg tg-${t.format}">${FMT[t.format]}</span>${t.champ ? '<span class="tg tg-champ">Campionat</span>' : ''}<small>${esc(t.when)}</small></li>`).join('')}</ul></section>
<p class="src">Ai un concurs care lipsește sau o dată schimbată? Scrie-ne la <a href="mailto:${site.email}">${esc(site.email)}</a>.</p>`,
  });
  /* ---------- planner privat (/planner/): nu apare în meniu, sitemap sau Google ---------- */
  const PL = fs.existsSync(`data/planner-${CY}.json`) ? R(`data/planner-${CY}.json`) : null;
  if (PL) {
    HIDDEN.add(PL.path);
    const D0 = Date.UTC(CY, 0, 1), NDAYS = (Date.UTC(CY + 1, 0, 1) - D0) / 864e5;
    const doy = (s) => Math.round((Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - D0) / 864e5);
    const span = (x) => [Math.max(0, doy(x.date)), Math.min(NDAYS - 1, doy(x.date_end || x.date))];
    const pct = (i) => ((i / NDAYS) * 100).toFixed(3);
    const isoOf = (i) => new Date(D0 + i * 864e5).toISOString().slice(0, 10);
    const club = (e) => e.country === 'RO' && /Ninja Sport/.test(e.city || '') ;
    const key = (e) => club(e) || e.country === 'RO' || e.champ;
    const rangeTxt = (x) => { const [, m, d] = x.date.split('-').map(Number); if (!x.date_end) return `${d} ${LS[m - 1]}`; const [, m2, d2] = x.date_end.split('-').map(Number); return m === m2 ? `${d}–${d2} ${LS[m - 1]}` : `${d} ${LS[m - 1]} – ${d2} ${LS[m2 - 1]}`; };
    const evCls = (e) => ['pl-ev', `f-${e.format}`, e.champ ? 'is-champ' : '', e.country === 'RO' ? 'is-ro' : '', club(e) ? 'is-club' : ''].filter(Boolean).join(' ');
    // rânduri pe linia anului
    const ROWS = [
      ['Sala Ninja Sport', (e) => club(e)],
      ['Alte concursuri în România', (e) => e.country === 'RO' && !club(e)],
      ['Ninja', (e) => e.country !== 'RO' && e.format === 'ninja'],
      ['OCR', (e) => e.country !== 'RO' && e.format === 'ocr'],
      ['Spartan', (e) => e.country !== 'RO' && e.format === 'spartan'],
      ['Pentatlon', (e) => e.country !== 'RO' && e.format === 'pentatlon'],
    ];
    const bar = (e) => { const [a, b] = span(e); return `<button type="button" class="${evCls(e)}" data-f="f-${e.format}" data-d="${e.date}" style="left:${pct(a)}%;width:max(6px,${pct(b - a + 1)}%)" aria-label="${esc(e.name)}, ${rangeTxt(e)}"><span>${esc(e.name)}</span></button>`; };
    const layerBar = (k, x) => { const [a, b] = span(x); return `<button type="button" class="pl-ly ly-${k}" data-d="${b < 0 ? CY + '-01-01' : isoOf(a)}" style="left:${pct(a)}%;width:max(4px,${pct(b - a + 1)}%)" aria-label="${esc(x.name)}, ${rangeTxt(x)}"><span>${esc(x.name)}</span></button>`; };
    const monthTicks = LUNI.map((m, i) => `<span style="left:${pct(doy(`${CY}-${String(i + 1).padStart(2, '0')}-01`))}%">${m.slice(0, 3)}</span>`).join('');
    const timeline = `<div class="pl-tl-scroll"><div class="pl-tl">
<div class="pl-row pl-head"><b></b><div class="pl-track">${monthTicks}</div></div>
${ROWS.map(([label, f]) => { const l = all.filter(f); return l.length ? `<div class="pl-row"><b>${label}</b><div class="pl-track">${l.map(bar).join('')}</div></div>` : ''; }).join('')}
<div class="pl-row pl-layer"><b>Vacanțe, examene, sărbători</b><div class="pl-track">${['vacante', 'examene', 'sarbatori'].filter((k) => PL.layers[k]).map((k) => PL.layers[k].items.map((x) => layerBar(k, x)).join('')).join('')}</div></div>
</div></div>`;
    // zile: evenimente + straturi
    const dayEv = {}, dayLy = {};
    for (const e of all) { const [a, b] = span(e); for (let i = a; i <= b; i++) (dayEv[i] ||= []).push(e); }
    for (const [k, ly] of Object.entries(PL.layers)) for (const x of ly.items) { const [a, b] = span(x); for (let i = a; i <= b; i++) (dayLy[i] ||= []).push([k, x.name]); }
    const DOW = ['L', 'Ma', 'Mi', 'J', 'V', 'S', 'D'];
    const months = LUNI.map((m, mi) => {
      const first = doy(`${CY}-${String(mi + 1).padStart(2, '0')}-01`), n = new Date(Date.UTC(CY, mi + 1, 0)).getUTCDate();
      const lead = (new Date(D0 + first * 864e5).getUTCDay() + 6) % 7;
      let cells = '<span class="pl-pad"></span>'.repeat(lead);
      for (let d = 1; d <= n; d++) {
        const i = first + d - 1, evs = dayEv[i] || [], lys = (dayLy[i] || []).map(([k]) => 'ly-' + k);
        const dots = evs.slice(0, 4).map((e) => `<i class="${evCls(e).replace('pl-ev', 'pl-dot')}"></i>`).join('');
        cells += `<button type="button" class="pl-day ${[...new Set(lys)].join(' ')}${(i + lead - first) % 7 === 6 ? ' is-sun' : ''}${evs.length ? ' has-ev' : ''}" data-d="${isoOf(i)}" data-f="${[...new Set(evs.map((e) => 'f-' + e.format))].join(' ')}" aria-label="${d} ${m}${evs.length ? ', ' + evs.length + ' concursuri' : ''}"><b>${d}</b><span class="pl-dots">${dots}</span></button>`;
      }
      return `<section class="pl-month"><h3>${m}</h3><div class="pl-grid">${DOW.map((x) => `<small>${x}</small>`).join('')}${cells}</div></section>`;
    }).join('');
    // planul sezonului: evenimente cheie + săptămâni între ele
    const keyEv = all.filter(key);
    const plan = keyEv.map((e, i) => { const gap = i ? Math.round((doy(e.date) - doy(keyEv[i - 1].date_end || keyEv[i - 1].date)) / 7) : null; return `${gap !== null && gap > 0 ? `<li class="pl-gap">${gap} ${gap === 1 ? 'săptămână' : 'săptămâni'}</li>` : ''}<li class="${evCls(e)}" data-d="${e.date}"><time>${rangeTxt(e)}</time><b>${esc(e.name)}</b><small>${esc(place(e))}</small></li>`; }).join('');
    // suprapuneri
    const conf = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j], [a1, a2] = span(a), [b1, b2] = span(b);
      if (a1 <= b2 && b1 <= a2 && ((key(a) && key(b)) || club(a) || club(b))) conf.push([Math.max(a1, b1), `<b>${esc(a.name)}</b> și <b>${esc(b.name)}</b> se suprapun (${rangeTxt(a)} / ${rangeTxt(b)}).`]);
    }
    for (const e of all.filter(key)) {
      const [a, b] = span(e);
      for (let i = a; i <= b; i++) for (const [k, name] of dayLy[i] || []) {
        const wd = new Date(D0 + i * 864e5).getUTCDay();
        if (k === 'sarbatori' || (k === 'examene' && wd > 0 && wd < 6) || (k === 'vacante' && club(e) && /schi/.test(name))) conf.push([i, `<b>${esc(e.name)}</b> (${rangeTxt(e)}) cade ${k === 'sarbatori' ? 'de' : k === 'examene' ? 'în timpul' : 'în'} <b>${esc(name)}</b>.`]);
      }
    }
    const confHtml = [...new Map(conf.sort((x, y) => x[0] - y[0]).map((c) => [c[1], c])).values()].map(([i, t]) => `<li data-d="${isoOf(i)}">${t}</li>`).join('');
    // date pentru panoul „ziua selectată”
    const dayData = {};
    for (let i = 0; i < NDAYS; i++) if (dayEv[i] || dayLy[i]) dayData[isoOf(i)] = { e: (dayEv[i] || []).map((e) => ({ n: e.name, p: place(e), f: FMT[e.format], c: evCls(e), r: rangeTxt(e), u: e.url || '' })), l: [...new Set((dayLy[i] || []).map(([, n]) => n))] };
    const stats = [[all.length, 'concursuri cu dată'], [all.filter((e) => e.country === 'RO').length, 'în România'], [all.filter((e) => e.champ).length, 'campionate']];
    const clubNext = all.filter(club).map((e) => ({ d: e.date, n: e.name }));
    page(PL.path, {
      title: `Planner ${CY}`, active: '', noindex: true,
      desc: `Planner privat ${CY}.`,
      body: `<div class="pl">
<h1 class="page-title pl-title">Planner ${CY}</h1>
<div class="pl-kpis">${stats.map(([v, l]) => `<div class="pl-kpi"><b>${v}</b><span>${l}</span></div>`).join('')}<div class="pl-kpi pl-next" id="plNext" data-club='${esc(JSON.stringify(clubNext))}'><b>–</b><span>următoarea etapă Ninja Sport</span></div></div>
<div class="pl-bar"><div class="cal-filters pl-f" data-group="f"><span>Format</span><button class="on" data-v="">Toate</button><button data-v="f-ninja">Ninja</button><button data-v="f-ocr">OCR</button><button data-v="f-spartan">Spartan</button><button data-v="f-pentatlon">Pentatlon</button></div>
<div class="cal-filters pl-ly-f"><span>Straturi</span>${Object.entries(PL.layers).map(([k, ly]) => `<button class="on ly-${k}" data-layer="${k}" aria-pressed="true">${esc(ly.label.replace(/ \(.*\)/, ''))}</button>`).join('')}</div></div>
<section class="pl-panel"><h2 class="sub">Anul pe scurt</h2>${timeline}<p class="pl-legend"><i class="pl-dot f-ninja"></i>Ninja <i class="pl-dot f-ocr"></i>OCR <i class="pl-dot f-spartan"></i>Spartan <i class="pl-dot f-pentatlon"></i>Pentatlon <i class="pl-dot is-champ"></i>Campionat <i class="pl-dot is-ro"></i>România</p></section>
<div class="pl-cols">
<section class="pl-panel pl-main"><h2 class="sub">Lunile</h2><div class="pl-detail" id="plDetail" aria-live="polite"><p>Atinge o zi ca să vezi ce e în ea.</p></div><div class="pl-months">${months}</div></section>
<aside class="pl-side">
<section class="pl-panel"><h2 class="sub">Planul sezonului</h2><ul class="pl-plan">${plan}</ul></section>
<section class="pl-panel"><h2 class="sub">Suprapuneri</h2><ul class="pl-conf">${confHtml || '<li>Nicio suprapunere.</li>'}</ul></section>
<section class="pl-panel"><h2 class="sub">Descărcări</h2><p><a class="btn" href="/calendar/ninja-ocr-${CY}.ics" download>Calendarul în telefon (.ics)</a></p><p><a href="/calendar/">Lista completă a concursurilor</a></p><p class="pl-src">${esc(PL.source)}</p></section>
</aside></div>
<script type="application/json" id="plData">${JSON.stringify(dayData).replace(/</g, '\\u003c')}</script>
</div>`,
    });
  }

}

/* ---------- pagini: clasamente ---------- */
function standingsHTML(season) {
  const S = standings[season];
  const keys = Object.keys(S.tables).sort((a, b) => divKey(a) - divKey(b));
  const isLiga = S.stages[0]?.type === 'liga';
  const head = S.stages.map((s, i) => `<th class="num"><a href="/competitii/${s.id}/" title="${esc(s.name)}">${isLiga ? esc(s.name.split(' ')[0]) : 'E' + (s.stage ?? i + 1)}</a></th>`).join('');
  return `<p class="rules">${isLiga ? 'Sezonul 2019 a folosit sistemul vechi: 10 puncte pentru locul 1, 9 pentru locul 2 … 1 punct pentru locul 10, adunate pe toate competițiile.' : `Puncte LRNS pe loc (100 – 80 – 65 – 55 – 50 …). Contează cele mai bune <b>${S.counted}</b> din ${S.held} etape; rezultatul eliminat apare tăiat. La egalitate decide numărul de victorii, apoi cel mai bun loc.`}</p>
<div class="jump">${keys.map((k) => `<a href="#${k.replace('|', '-')}">${divLabel(...k.split('|'))}</a>`).join('')}</div>
${keys.map((k) => `<section id="${k.replace('|', '-')}"><h2 class="sub">${divLabel(...k.split('|'))}</h2><div class="tw"><table class="res stand"><thead><tr><th>Loc</th><th>Sportiv</th><th>Club</th>${head}<th class="num">Total</th></tr></thead><tbody>${S.tables[k].map((r) => `<tr${r.rank <= 3 ? ` class="top${r.rank}"` : ''}><td class="pl">${medal(r.rank)}</td><td>${aLink(r.athlete)}</td><td class="club">${esc(clubFor(r.athlete, season))}</td>${S.stages.map((s) => { const x = r.per[s.id]; return `<td class="num${r.dropped.has(s.id) ? ' drop' : ''}">${x ? `<span title="Locul ${x.place}">${x.lpts}</span>` : '·'}</td>`; }).join('')}<td class="num tot">${r.total}</td></tr>`).join('')}</tbody></table></div></section>`).join('')}`;
}
const tabs = (cur) => `<div class="tabs">${seasons.map((s) => `<a href="/clasamente/${s}/"${s === cur ? ' class="on"' : ''}>${s}</a>`).join('')}<a href="/clasamente/cluburi/"${cur === 'cluburi' ? ' class="on"' : ''}>Cluburi</a><a href="/clasamente/international/"${cur === 'intl' ? ' class="on"' : ''}>Lotul internațional</a><a href="/clasamente/ocr/"${cur === 'ocr' ? ' class="on"' : ''}>OCR</a></div>`;
for (const s of seasons) {
  const body = `<h1 class="page-title">Clasament ${s}</h1>${tabs(s)}${standingsHTML(s)}`;
  page(`/clasamente/${s}/`, { title: `Clasament ${s}`, active: '/clasamente/', body, desc: `Clasamentul Ligii Române de Ninja Sport pe sezonul ${s}, pe categorii de vârstă.` });
}
page('/clasamente/', { title: 'Clasamente', active: '/clasamente/', body: `<h1 class="page-title">Clasament ${seasons[0]}</h1>${tabs(seasons[0])}${standingsHTML(seasons[0])}`, desc: 'Clasamentele Ligii Române de Ninja Sport pe categorii și sezoane.' });
{ // cluburi: suma punctelor LRNS ale sportivilor, pe sezon
  const rows = seasons.filter((s) => standings[s].stages[0]?.type === 'etapa').map((s) => {
    const t = {};
    for (const list of Object.values(standings[s].tables)) for (const r of list) { const c = clubFor(r.athlete, s) || 'Neafiliat'; (t[c] ||= { pts: 0, n: 0 }); t[c].pts += r.total; t[c].n++; }
    return `<section><h2 class="sub">${s}</h2><div class="tw"><table class="res"><thead><tr><th>Loc</th><th>Club</th><th class="num">Sportivi</th><th class="num">Puncte LRNS</th></tr></thead><tbody>${Object.entries(t).sort((a, b) => b[1].pts - a[1].pts).map(([c, v], i) => `<tr><td class="pl">${medal(i + 1)}</td><td>${esc(c)}</td><td class="num">${v.n}</td><td class="num tot">${Math.round(v.pts)}</td></tr>`).join('')}</tbody></table></div></section>`;
  }).join('');
  page('/clasamente/cluburi/', { title: 'Clasament cluburi', active: '/clasamente/', body: `<h1 class="page-title">Clasament cluburi</h1>${tabs('cluburi')}<p class="rules">Suma punctelor LRNS strânse de sportivii fiecărui club în clasamentul pe sezon.</p>${rows}` });
}
{ // lot internațional
  const coef = (ev) => (/^mondial/i.test(ev.level || '') ? seasonsCfg.international_coef.mondial : /^european/i.test(ev.level || '') ? seasonsCfg.international_coef.european : ev.level ? seasonsCfg.international_coef.international : /mondial|world/i.test(ev.name) ? seasonsCfg.international_coef.mondial : /europe|european/i.test(ev.name) ? seasonsCfg.international_coef.european : seasonsCfg.international_coef.international);
  const t = {};
  for (const ev of intl.filter((e) => e.type === 'international')) for (const r of ev.results) {
    if (r.place == null || ath[r.athlete]?.guest) continue;
    const x = (t[r.athlete] ||= { pts: 0, best: 999, n: 0, bestEv: null }); x.pts += leaguePts(r.place) * coef(ev); x.n++;
    if (r.place < x.best) { x.best = r.place; x.bestEv = ev; }
  }
  const rows = Object.entries(t).sort((a, b) => b[1].pts - a[1].pts);
  page('/clasamente/international/', { title: 'Lotul internațional', active: '/clasamente/', body: `<h1 class="page-title">Lotul internațional</h1>${tabs('intl')}<p class="rules">Rezultatele sportivilor români la competițiile internaționale de ninja. Punctele de pe loc (100 – 80 – 65 …) se înmulțesc cu un coeficient: Mondial ×${seasonsCfg.international_coef.mondial}, European ×${seasonsCfg.international_coef.european}, alte competiții internaționale ×${seasonsCfg.international_coef.international}. Clasamentul e separat de liga națională.</p>
<div class="tw"><table class="res"><thead><tr><th>Loc</th><th>Sportiv</th><th class="num">Competiții</th><th>Cel mai bun rezultat</th><th class="num">Puncte</th></tr></thead><tbody>${rows.map(([id, x], i) => `<tr><td class="pl">${medal(i + 1)}</td><td>${aLink(id)}</td><td class="num">${x.n}</td><td>locul ${x.best} – ${cLink(x.bestEv)}</td><td class="num tot">${Math.round(x.pts)}</td></tr>`).join('')}</tbody></table></div>` });
}

{ // OCR – categorie separată, fără punctaj
  const ocr = intl.filter((e) => e.type === 'international-ocr').sort((a, b) => b.date.localeCompare(a.date));
  const t = {};
  for (const ev of ocr) for (const r of ev.results) {
    const x = (t[r.athlete] ||= { evs: new Set(), starts: 0, pod: 0, gold: 0, best: null });
    x.evs.add(ev.id); x.starts++;
    if (r.place && r.place <= 3) x.pod++;
    if (r.place === 1) x.gold++;
    if (r.place && (!x.best || r.place < x.best.place)) x.best = { place: r.place, ev, div: r.div };
  }
  const rows = Object.entries(t).sort((a, b) => b[1].gold - a[1].gold || b[1].pod - a[1].pod || b[1].evs.size - a[1].evs.size || (a[1].best?.place ?? 999) - (b[1].best?.place ?? 999));
  page('/clasamente/ocr/', { title: 'OCR – curse cu obstacole', active: '/clasamente/', desc: 'Participările și rezultatele sportivilor români la competițiile de OCR și Spartan Race.', body: `<h1 class="page-title">OCR – curse cu obstacole</h1>${tabs('ocr')}<p class="rules">Categorie separată: Campionate Europene și Mondiale OCR, Spartan Race, Dac Warrior, Etruscan Race și alte curse cu obstacole. Rezultatele de aici <b>nu intră</b> în clasamentul ligii de ninja și nici în lotul internațional de ninja. Ordinea: victorii, podiumuri, competiții.</p>
<div class="tw"><table class="res"><thead><tr><th>#</th><th>Sportiv</th><th class="num">Competiții</th><th class="num">Starturi</th><th class="num">Podiumuri</th><th>Cel mai bun rezultat</th></tr></thead><tbody>${rows.map(([id, x], i) => `<tr><td class="pl">${i + 1}</td><td>${aLink(id)}</td><td class="num">${x.evs.size}</td><td class="num">${x.starts}</td><td class="num">${x.pod}</td><td>${x.best ? `${medal(x.best.place)} ${esc(x.best.div)} – ${cLink(x.best.ev)}` : '–'}</td></tr>`).join('')}</tbody></table></div>
<h2 class="sub">Competiții OCR</h2><div class="ev-grid">${ocr.map((e) => `<a class="ev-card t-${e.type}" href="/competitii/${e.id}/"><span class="d">${frange(e)}</span><b>${esc(e.name)}</b><small>${esc(e.location)}</small><span class="tag">${new Set(e.results.map((r) => r.athlete)).size} sportivi</span></a>`).join('')}</div>` });
}

/* ---------- pagini: sportivi ---------- */
const athList = Object.values(ath).filter((a) => a.results.length);
for (const a of athList) {
  a.results.sort((x, y) => y.comp.date.localeCompare(x.comp.date));
  const nat = a.results.filter((r) => !r.intl && r.comp.type === 'etapa');
  const wins = a.results.filter((r) => r.place === 1).length, pod = a.results.filter((r) => r.place && r.place <= 3).length;
  const perf = nat.filter((r) => r.perf != null);
  a.perf = perf.length ? Math.round((perf.reduce((s, r) => s + r.perf, 0) / perf.length) * 100) : null;
  a.lastDiv = nat[0] ? divLabel(nat[0].div, nat[0].sex) : a.results.find((r) => !r.intl) ? divLabel(a.results.find((r) => !r.intl).div, a.sex) : '';
  a.years = [...new Set(a.results.map((r) => r.comp.date.slice(0, 4)))].sort();
  const row = (r) => `<tr><td>${r.comp.date.split('-').reverse().join('.')}</td><td>${cLink(r.comp)}</td><td>${esc(r.intl ? r.div : divLabel(r.div, r.sex))}</td><td class="pl">${medal(r.place)}${r.n ? `<small> / ${r.n}</small>` : ''}</td><td class="num">${r.pts ?? '–'}</td><td class="num">${ftime(r.time)}</td></tr>`;
  page(`/sportivi/${a.id}/`, {
    title: a.name, active: '/sportivi/', desc: `${a.name} – rezultate la competițiile de ninja${a.club ? ', ' + a.club : ''}.`,
    body: `<p class="crumbs"><a href="/sportivi/">Sportivi</a></p>
<h1 class="page-title">${esc(a.name)}</h1>
<div class="facts">${a.club ? `<span><b>Club</b>${esc(clubFor(a.id, a.years.at(-1)))}</span>` : ''}${a.lastDiv ? `<span><b>Categorie</b>${esc(a.lastDiv)}</span>` : ''}<span><b>Activ</b>${a.years[0]}${a.years.length > 1 ? '–' + a.years.at(-1) : ''}</span>${a.nwr ? '<span><b>TV</b>Ninja Warrior România</span>' : ''}</div>
<div class="stats"><div><b>${a.results.length}</b>competiții</div><div><b>${wins}</b>victorii</div><div><b>${pod}</b>podiumuri</div><div><b>${a.results.filter((r) => r.comp.type === 'international').length}</b>internaționale ninja</div>${a.results.some((r) => r.comp.type === 'international-ocr') ? `<div><b>${a.results.filter((r) => r.comp.type === 'international-ocr').length}</b>starturi OCR</div>` : ''}${a.perf != null ? `<div title="Media procentului din punctajul câștigătorului categoriei, la etapele de campionat"><b>${a.perf}%</b>indice de performanță</div>` : ''}</div>
<div class="tw"><table class="res"><thead><tr><th>Data</th><th>Competiție</th><th>Categorie</th><th>Loc</th><th class="num">Puncte</th><th class="num">Timp</th></tr></thead><tbody>${a.results.filter((r) => r.comp.type !== 'international-ocr').map(row).join('')}</tbody></table></div>${a.results.some((r) => r.comp.type === 'international-ocr') ? `<h2 class="sub">OCR / Spartan</h2><p class="rules">Categorie separată, nu intră în clasamentele de ninja.</p><div class="tw"><table class="res"><thead><tr><th>Data</th><th>Competiție</th><th>Probă / categorie</th><th>Loc</th></tr></thead><tbody>${a.results.filter((r) => r.comp.type === 'international-ocr').map((r) => `<tr><td>${r.comp.date.split('-').reverse().join('.')}</td><td>${cLink(r.comp)}</td><td>${esc(r.div || '')}</td><td class="pl">${r.status ? esc(r.status) : medal(r.place)}</td></tr>`).join('')}</tbody></table></div>` : ''}`,
  });
}
const highlights = fs.existsSync('data/highlights.json') ? R('data/highlights.json') : [];
const allById = () => Object.fromEntries([...comps, ...intl].map((c) => [c.id, c]));
const hlCards = (list) => { const byId = allById(); return `<div class="hl-grid">${list.map((h) => ({ h, c: byId[h.comp] })).filter((x) => x.c).sort((a, b) => b.c.date.localeCompare(a.c.date)).map(({ h, c }) => `<a class="hl-card p${h.place}" href="/sportivi/${mergeTo(h.athlete)}/"><img src="${h.photo || '/media/sportivi/silueta.svg'}" alt="" loading="lazy"><span class="hl-pl">Locul ${h.place}</span><b>${esc(ath[mergeTo(h.athlete)]?.name || h.athlete)}</b><span class="hl-c">${esc(cLabel(c))}</span>${h.cat ? `<small>${esc(h.cat)}</small>` : ''}</a>`).join('')}</div>`; };
const athTabs = (cur) => `<div class="tabs"><a href="/sportivi/"${cur === 'all' ? ' class="on"' : ''}>Toți sportivii</a><a href="/sportivi/lot-international/"${cur === 'lot' ? ' class="on"' : ''}>Lotul internațional</a></div>`;
{ // lotul internațional – sportivii care au concurat la competiții internaționale de ninja
  const lot = athList.map((a) => {
    const nin = a.results.filter((r) => r.comp.type === 'international'), ocr = a.results.filter((r) => r.comp.type === 'international-ocr');
    if (!nin.length || a.guest) return null;
    const placed = nin.filter((r) => r.place);
    const best = placed.sort((x, y) => x.place - y.place)[0];
    return { a, nin, ocr, pod: placed.filter((r) => r.place <= 3).length, best, last: [...nin].sort((x, y) => y.comp.date.localeCompare(x.comp.date))[0] };
  }).filter(Boolean).sort((x, y) => y.last.comp.date.localeCompare(x.last.comp.date) || y.nin.length - x.nin.length || x.a.name.localeCompare(y.a.name));
  page('/sportivi/lot-international/', { title: 'Lotul internațional – sportivi', active: '/sportivi/', desc: 'Sportivii români care au reprezentat România la competiții internaționale de ninja.', body: `<h1 class="page-title">Sportivi</h1>${athTabs('lot')}<h2 class="sub">Podiumuri internaționale</h2>${hlCards(highlights)}<h2 class="sub">Toți sportivii lotului</h2><p class="rules">Sportivii care au concurat pentru România la competiții internaționale de ninja (${lot.length}), ordonați după ultima competiție. Startările la OCR / Spartan apar separat, în ultima coloană. Clasamentul pe puncte e la <a href="/clasamente/international/">Clasamente › Lotul internațional</a>.</p>
<div class="search"><input type="search" id="q" placeholder="Caută după nume sau club…" aria-label="Caută sportivi"><span id="qn"></span></div>
<div class="tw"><table class="res athletes"><thead><tr><th>Sportiv</th><th>Club</th><th class="num">Competiții ninja</th><th class="num">Podiumuri</th><th>Cel mai bun rezultat</th><th>Ultima competiție</th><th class="num">Starturi OCR</th></tr></thead><tbody>${lot.map((x) => `<tr><td>${aLink(x.a.id)}</td><td class="club">${esc(clubFor(x.a.id, x.last.comp.date.slice(0, 4)))}</td><td class="num">${x.nin.length}</td><td class="num">${x.pod}</td><td>${x.best ? `${medal(x.best.place)} ${cLink(x.best.comp)}` : '–'}</td><td>${cLink(x.last.comp)}</td><td class="num">${x.ocr.length || '–'}</td></tr>`).join('')}</tbody></table></div>` });
}
page('/sportivi/', {
  title: 'Sportivi', active: '/sportivi/', desc: 'Sportivii care au concurat în competițiile de ninja din România: rezultate, cluburi, categorii.',
  body: `<h1 class="page-title">Sportivi</h1>${athTabs('all')}
<div class="search"><input type="search" id="q" placeholder="Caută după nume sau club…" aria-label="Caută sportivi"><span id="qn"></span></div>
${(() => {
  const groups = {};
  for (const a of athList) (groups[a.years.at(-1)] ||= []).push(a);
  const head = '<thead><tr><th>Sportiv</th><th>Club</th><th>Categorie</th><th class="num">Competiții</th><th class="num">Podiumuri</th><th>Ani</th></tr></thead>';
  return Object.keys(groups).sort().reverse().map((y) => `<section class="ath-group"><h2 class="sub">Ultima participare: ${y} <small>${groups[y].length} sportivi</small></h2><div class="tw"><table class="res athletes">${head}<tbody>${groups[y].sort((a, b) => a.name.localeCompare(b.name, 'ro')).map((a) => `<tr><td>${aLink(a.id)}</td><td class="club">${esc(clubFor(a.id, y))}</td><td>${esc(a.lastDiv)}</td><td class="num">${a.results.length}</td><td class="num">${a.results.filter((r) => r.place && r.place <= 3).length}</td><td>${a.years.join(', ')}</td></tr>`).join('')}</tbody></table></div></section>`).join('');
})()}`,
});

/* ---------- istorie ---------- */
{
  const perYear = {};
  for (const c of comps) { const y = c.season; (perYear[y] ||= { comps: 0, athletes: new Set() }); perYear[y].comps++; for (const l of Object.values(c.groups)) for (const r of l) perYear[y].athletes.add(r.athlete); }
  for (const e of intl) { const y = +e.date.slice(0, 4); (perYear[y] ||= { comps: 0, athletes: new Set(), intl: 0 }); perYear[y].intl = (perYear[y].intl || 0) + 1; }
  const yrs = Object.keys(perYear).map(Number).sort();
  const maxA = Math.max(...yrs.map((y) => perYear[y].athletes.size), 1);
  const chart = `<div class="bars">${yrs.map((y) => `<div class="bar"><span style="height:${Math.max(4, (perYear[y].athletes.size / maxA) * 100)}%"><i>${perYear[y].athletes.size || ''}</i></span><b>${y}</b></div>`).join('')}</div><p class="src">Sportivi cu rezultate înregistrate în baza de date, pe an. Arhiva 2015–2023 este încă incompletă.</p>`;
  const evs = history.events.map((e) => `<li class="tl-${esc(e.tag)}"><span class="y">${e.year}</span><div><small>${esc(e.date)} · ${esc(e.tag)}</small><h3>${e.link ? `<a href="${e.link}">${esc(e.title)}</a>` : esc(e.title)}</h3><p>${esc(e.text)}</p></div></li>`).join('');
  page('/istorie/', {
    title: 'Istoria ninja în România', active: '/istorie/', desc: 'Cum a ajuns sportul ninja în România: de la primele obstacole GET Warrior din 2014 la Liga Română de Ninja Sport și echipa națională.',
    body: `<h1 class="page-title">Istoria ninja în România</h1>
<div class="prose"><p class="lead">${esc(history.intro)}</p></div>
<div class="eras">${history.eras.map((e) => `<div><b>${esc(e.years)}</b>${esc(e.title)}</div>`).join('')}</div>
<section><h2 class="sub">Evoluția în cifre</h2>${chart}</section>
<section><h2 class="sub">Cronologie</h2><ol class="timeline">${evs}</ol></section>
<p class="src">Cronologia se completează cu date din arhiva Facebook a Ninja Sport România și GET Warrior. Ai fotografii sau informații din primii ani? Scrie-ne.</p>`,
  });
}

/* ---------- știri ---------- */
const news = fs.existsSync('data/news.json') ? R('data/news.json') : [];
const newsCard = (n) => `<a class="news-card" href="/stiri/${n.slug}/">${n.image ? `<img src="${n.image}" alt="" loading="lazy">` : '<span class="ph"></span>'}<span class="d">${fdate(n.date)}</span><b>${esc(n.title)}</b><small>${esc(n.excerpt)}</small></a>`;
for (const n of news) {
  const body = fs.existsSync(`content/stiri/${n.slug}.html`) ? content(`stiri/${n.slug}.html`) : '';
  const showImg = n.image && !body.includes(n.image);
  page(`/stiri/${n.slug}/`, { title: n.title, active: '/stiri/', desc: n.excerpt, body: `<p class="crumbs"><a href="/stiri/">Știri</a> › ${n.date.slice(0, 4)}</p><h1 class="page-title">${esc(n.title)}</h1><p class="lead-in">${fdate(n.date)}</p><article class="prose news-body">${showImg ? `<figure><img src="${n.image}" alt=""></figure>` : ''}${body}</article><p class="cta-row"><a class="btn btn-dark" href="/stiri/">Toate știrile</a></p>` });
}
{
  const byY = {};
  for (const n of news) (byY[n.date.slice(0, 4)] ||= []).push(n);
  page('/stiri/', { title: 'Știri', active: '/stiri/', desc: 'Știri și relatări de la competițiile de ninja din România, din 2015 până azi.', body: `<h1 class="page-title">Știri</h1>${Object.keys(byY).sort().reverse().map((y) => `<section><h2 class="sub">${y}</h2><div class="news-grid">${byY[y].map(newsCard).join('')}</div></section>`).join('')}` });
}

/* ---------- liga, regulament, înscriere ---------- */
page('/liga/', { title: 'Liga Română de Ninja Sport', active: '/liga/', body: `<h1 class="page-title">Liga Română de Ninja Sport</h1>${content('liga.html')}<p class="cta-row"><a class="btn" href="/liga/regulament/">Regulament</a><a class="btn btn-dark" href="/clasamente/">Clasamente</a></p>` });
page('/liga/regulament/', { title: 'Regulament LRNS', active: '/liga/regulament/', body: `<h1 class="page-title">Regulament LRNS 2027</h1>${content('regulament.html')}`, desc: 'Regulamentul Ligii Române de Ninja Sport: categorii, punctaj, calificare, arbitraj.' });
page('/inscriere/', {
  title: 'Înscriere', active: '/inscriere/', body: `<h1 class="page-title">Înscriere</h1><div class="prose">
<p class="lead">Înscrierile pentru etapele sezonului 2027 se deschid odată cu publicarea calendarului.</p>
<ol><li>Citește <a href="/liga/regulament/">regulamentul</a> și alege categoria pentru sezon.</li><li>Completează formularul de înscriere pentru etapă. Pentru minori, formularul îl completează părintele sau tutorele.</li><li>Semnează declarația pe propria răspundere la sosire.</li></ol>
${site.registration_url ? `<p><a class="btn" href="${site.registration_url}" target="_blank" rel="noopener">Formular de înscriere</a></p>` : '<p class="note">Formularul pentru prima etapă din 2027 va apărea aici.</p>'}
<p>Întrebări: <a href="mailto:${site.email}">${site.email}</a></p></div>`,
});

/* ---------- acasă ---------- */
{
  const S = standings[seasons[0]];
  const lastStage = [...S.stages].reverse().find((s) => s.hasResults);
  const leaders = Object.keys(S.tables).sort((a, b) => divKey(a) - divKey(b)).map((k) => `<div class="lead-card"><h3>${divLabel(...k.split('|'))}</h3><ol>${S.tables[k].slice(0, 3).map((r) => `<li>${aLink(r.athlete)} <span>${r.total}</span></li>`).join('')}</ol></div>`).join('');
  const intlLatest = intl.filter((e) => e.type === 'international' && e.results.some((r) => r.place)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const podium = (ev) => ev.results.filter((r) => r.place && r.place <= 3).sort((a, b) => a.place - b.place).map((r) => `<li>${medal(r.place)} ${aLink(r.athlete)} <small>${esc(r.div)}</small></li>`).join('') || '<li>fără podium</li>';
  page('/', {
    active: '/', desc: 'Liga Română de Ninja Sport: rezultate, clasamente și sportivi de la competițiile de ninja din România.',
    body: `</div><section class="hero hero-liga"><div class="wrap">
  <h1>Liga Română<br>de <span class="accent">Ninja Sport</span></h1>
  <p>Rezultatele, clasamentele și sportivii din competițiile de ninja din România, din 2015 până azi.</p>
  <a class="btn" href="/clasamente/">Clasament ${seasons[0]}</a><a class="btn btn-dark" href="/competitii/">Competiții</a>
</div></section><div class="wrap" style="padding-top:28px">
<div class="kpis"><div><b>${athList.length}</b>sportivi</div><div><b>${comps.filter((c) => c.hasResults).length + intl.length}</b>competiții cu rezultate</div><div><b>${seasons.length}</b>sezoane de ligă</div><div><b>${intl.length}</b>competiții internaționale</div></div>
${lastStage ? `<section><h2 class="page-title">Ultima etapă</h2><p class="lead-in">${cLink(lastStage)} · ${fdate(lastStage.date)}</p><div class="winners">${Object.entries(lastStage.groups).sort((a, b) => divKey(a[0]) - divKey(b[0])).map(([k, l]) => `<div><small>${divLabel(...k.split('|'))}</small>${aLink(l[0].athlete)}</div>`).join('')}</div></section>` : ''}
<section><h2 class="page-title">Liderii sezonului ${seasons[0]}</h2><div class="leaders">${leaders}</div><p><a class="btn" href="/clasamente/">Clasamentul complet</a></p></section>
${highlights.length ? `<section><h2 class="page-title">Podiumuri internaționale</h2>${hlCards(highlights)}<p><a class="btn btn-dark" href="/sportivi/lot-international/">Lotul internațional</a></p></section>` : ''}<section><h2 class="page-title">Echipa României</h2><div class="ev-grid">${intlLatest.map((ev) => `<div class="intl-card"><span class="d">${fdate(ev.date, ev.date_approx)}</span><a href="/competitii/${ev.id}/"><b>${esc(ev.name)}</b></a><small>${esc(ev.location)}</small><ul>${podium(ev)}</ul></div>`).join('')}</div><p><a class="btn btn-dark" href="/clasamente/international/">Lotul internațional</a></p></section>
${news.length ? `<section><h2 class="page-title">Știri</h2><div class="news-grid">${news.slice(0, 3).map(newsCard).join('')}</div><p><a class="btn btn-dark" href="/stiri/">Toate știrile</a></p></section>` : ''}
<section class="hist-teaser"><h2 class="page-title">Din 2014</h2><p>De la prima structură de obstacole construită într-o curte, la emisiunea Ninja Warrior România și la podiumuri europene. <a href="/istorie/">Citește istoria ninja în România →</a></p></section>`,
  });
}

/* ---------- dashboard privat (/dashboard/): protejat cu parolă de folder din cPanel; nu apare în meniu, sitemap sau Google ---------- */
{
  const DP = '/dashboard/';
  HIDDEN.add(DP);
  const allAth = Object.values(ath);
  const ocr = intl.filter((e) => e.type === 'international-ocr');
  const nin = intl.filter((e) => e.type === 'international');
  const nRes = allAth.reduce((s, a) => s + a.results.length, 0);
  const clubsN = new Set(allAth.map((a) => a.club).filter(Boolean)).size;
  const calN = calendar ? calendar.events.length : 0;
  const sec = (p) => (p === '/' ? 'Acasă' : p.split('/')[1]);
  const pageList = Object.keys(pages).filter((p) => p !== '/404/' && !site.redirects[p]).concat(DP).sort();
  const groups = {};
  for (const p of pageList) (groups[sec(p)] ||= []).push(p);
  const tbl = (head, rows) => rows.length ? `<div class="tw"><table class="res"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nimic de semnalat.</p>';
  const pl = (p) => `<a href="${L(p)}">${esc(p)}</a>`;
  // verificări de date
  const noClub = allAth.filter((a) => a.results.length && !a.club).sort((a, b) => a.name.localeCompare(b.name));
  const noRes = allAth.filter((a) => !a.results.length).sort((a, b) => a.name.localeCompare(b.name));
  const guests = allAth.filter((a) => a.guest);
  const evNoPlace = intl.map((e) => ({ e, miss: e.results.filter((r) => r.place == null && !r.status).length })).filter((x) => x.miss).sort((a, b) => b.e.date.localeCompare(a.e.date));
  const approx = intl.filter((e) => e.date_approx);
  const compsNoRes = comps.filter((c) => !c.hasResults).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const links = [
    ['Repo GitHub', 'https://github.com/gedai7/ninjaromania-site'],
    ['GitHub Actions (urcare FTP, previzualizare)', 'https://github.com/gedai7/ninjaromania-site/actions'],
    ['Previzualizare GitHub Pages', 'https://gedai7.github.io/ninjaromania-site/'],
    ['Centralizator (Google Sheets)', 'https://docs.google.com/spreadsheets/d/1xIv3g7RvYf_mBSIF-eGLj7ncAHX6UhLGOnvgVDPNf78/edit'],
    ['2026 Romania Ninja & OCR qualification events', 'https://docs.google.com/spreadsheets/d/1bWe_cyp3xOJYHilssnYXSmDLeiqOD79uXu2N9--6zcY/edit'],
    ['cPanel', 'https://ninjaromania.ro/cpanel'],
    ['Site vechi (WordPress, arhivă)', '/vechi/'],
  ];
  const built = new Date().toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' });
  page(DP, {
    title: 'Dashboard', active: '', noindex: true,
    body: `<h1 class="page-title">Dashboard</h1>
<p class="rules">Pagină privată, protejată cu parolă din cPanel (Directory Privacy pe folderul <b>dashboard</b>). Nu apare în meniu, în sitemap sau în Google. Generată la ${esc(built)}.</p>
<div class="kpis"><div><b>${pageList.length}</b>pagini</div><div><b>${athList.length}</b>sportivi cu rezultate</div><div><b>${clubsN}</b>cluburi</div><div><b>${comps.filter((c) => c.hasResults).length}</b>competiții naționale</div><div><b>${nin.length}</b>internaționale ninja</div><div><b>${ocr.length}</b>competiții OCR</div><div><b>${nRes}</b>rezultate</div><div><b>${news.length}</b>știri</div><div><b>${calN}</b>în calendar ${calendar ? calendar.year : ''}</div><div><b>${highlights.length}</b>podiumuri evidențiate</div><div><b>${seasons.length}</b>sezoane</div><div><b>${Object.keys(site.redirects).length}</b>redirecționări</div></div>
<h2 class="sub">Legături utile</h2><ul>${links.map(([t, u]) => `<li><a href="${u}"${u.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(t)}</a></li>`).join('')}</ul>
<h2 class="sub">Pagini ascunse</h2>${tbl(['Pagina', 'Ce e'], [...HIDDEN].sort().map((p) => [pl(p), p === DP ? 'acest dashboard' : p.startsWith('/planner') ? 'planner privat' : 'ascunsă']))}
<h2 class="sub">Toate paginile, pe secțiuni</h2>${Object.entries(groups).map(([g, ps]) => `<details><summary><b>${esc(g)}</b> (${ps.length})</summary><ul>${ps.map((p) => `<li>${pl(p)}${HIDDEN.has(p) ? ' <small>(ascunsă)</small>' : ''}</li>`).join('')}</ul></details>`).join('')}
<h2 class="sub">Redirecționări de la adresele vechi (301, din .htaccess)</h2>${tbl(['De la', 'La'], Object.entries(site.redirects).map(([f, t]) => [esc(f), pl(t)]))}
<h2 class="sub">De verificat în date</h2>
<h3>Competiții internaționale cu rezultate fără loc (${evNoPlace.length})</h3>${tbl(['Data', 'Competiție', 'Tip', 'Fără loc / total'], evNoPlace.map(({ e, miss }) => [fdate(e.date, e.date_approx), pl(`/competitii/${e.id}/`) + ' ' + esc(e.name), e.type === 'international-ocr' ? 'OCR' : 'Ninja', `${miss} / ${e.results.length}`]))}
<h3>Competiții cu dată aproximativă (${approx.length})</h3>${tbl(['Data', 'Competiție'], approx.map((e) => [fdate(e.date, true), pl(`/competitii/${e.id}/`) + ' ' + esc(e.name)]))}
<h3>Competiții naționale fără rezultate (${compsNoRes.length})</h3>${tbl(['Data', 'Competiție'], compsNoRes.map((c) => [c.date ? fdate(c.date) : '–', esc(c.name || c.id)]))}
<h3>Sportivi fără club (${noClub.length})</h3>${tbl(['Sportiv', 'Rezultate'], noClub.map((a) => [pl(`/sportivi/${a.id}/`) + ' ' + esc(a.name), a.results.length]))}
<h3>Sportivi fără niciun rezultat (${noRes.length})</h3>${noRes.length ? `<p class="empty">${noRes.map((a) => esc(a.name)).join(', ')}</p>` : '<p class="empty">Nimic de semnalat.</p>'}
<h3>Sportivi invitați (excluși din clasamente) (${guests.length})</h3>${tbl(['Sportiv', 'Club'], guests.map((a) => [pl(`/sportivi/${a.id}/`) + ' ' + esc(a.name), esc(a.club || '')]))}`,
  });
}

/* ---------- redirecționări, 404, sitemap ---------- */
// pe hostingul Apache adresele vechi se redirecționează din .htaccess (301), fără foldere în rădăcină; paginile-stub rămân doar pentru previzualizarea GitHub Pages
if (BASE) for (const [from, to] of Object.entries(site.redirects)) pages[from] = `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${L(to)}"><link rel="canonical" href="${site.url}${to}"><title>Redirecționare</title><a href="${L(to)}">${site.url}${to}</a>`;
page('/404/', { title: 'Pagina nu există', body: `<h1 class="page-title">Pagina nu există</h1><p>Pagina căutată nu există sau a fost mutată. Încearcă <a href="/competitii/">competițiile</a>, <a href="/clasamente/">clasamentele</a> sau <a href="/sportivi/">sportivii</a>.</p>` });

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync('public', OUT, { recursive: true });
for (const [p, html] of Object.entries(pages)) {
  const file = p === '/404/' ? path.join(OUT, '404.html') : path.join(OUT, p, 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}
for (const [f, txt] of Object.entries(icsFiles)) { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), txt); }
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Object.keys(pages).filter((p) => p !== '/404/' && !site.redirects[p] && !HIDDEN.has(p)).map((p) => `<url><loc>${site.url}${p}</loc></url>`).join('')}</urlset>\n`);
fs.writeFileSync(path.join(OUT, 'robots.txt'), BASE ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
// .htaccess pentru hosting Apache (ninjaromania.ro): redirecționări 301 de la adresele vechi WordPress
fs.writeFileSync(path.join(OUT, '.htaccess'), `DirectoryIndex index.html index.php\nErrorDocument 404 /404.html\nRewriteEngine On\n${Object.entries(site.redirects).map(([f, t]) => `RewriteRule ^${f.replace(/^\//, '').replace(/\/$/, '')}/?$ ${t} [R=301,L]`).join('\n')}\n`);
console.log(`OK: ${Object.keys(pages).length} pagini în ${OUT}/ (BASE="${BASE}")`);
