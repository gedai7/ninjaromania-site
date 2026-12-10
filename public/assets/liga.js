// Căutare sportivi + filtre competiții (fără dependențe)
(() => {
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = document.getElementById('q');
  if (q) {
    const rows = [...document.querySelectorAll('table.athletes tbody tr')];
    const n = document.getElementById('qn');
    const run = () => {
      const v = norm(q.value.trim()); let k = 0;
      rows.forEach((r) => { const ok = !v || norm(r.textContent).includes(v); r.hidden = !ok; if (ok) k++; });
      document.querySelectorAll('.ath-group').forEach((g) => (g.hidden = ![...g.querySelectorAll('tbody tr')].some((r) => !r.hidden)));
      n.textContent = `${k} sportivi`;
    };
    q.addEventListener('input', run); run();
  }
  document.querySelectorAll('.filters').forEach((bar) => {
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      bar.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      const f = b.dataset.f;
      document.querySelectorAll('.ev-card').forEach((c) => (c.hidden = f && !c.classList.contains(f)));
      document.querySelectorAll('section.year').forEach((s) => (s.hidden = ![...s.querySelectorAll('.ev-card')].some((c) => !c.hidden)));
    });
  });
  // calendar: filtre combinate (format × regiune × țară)
  const cal = document.querySelectorAll('.cal-filters');
  if (cal.length) {
    const sel = {};
    const cards = [...document.querySelectorAll('.cal-card')];
    const n = document.getElementById('calN'), none = document.getElementById('calNone');
    const run = () => {
      let k = 0;
      cards.forEach((c) => { const ok = Object.values(sel).every((v) => !v || c.classList.contains(v) || c.dataset.c === v); c.hidden = !ok; if (ok) k++; });
      document.querySelectorAll('.cal-month').forEach((s) => (s.hidden = ![...s.querySelectorAll('.cal-card')].some((c) => !c.hidden)));
      if (n) n.textContent = `${k} competiții`;
      if (none) none.hidden = k > 0;
    };
    cal.forEach((bar) => bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      bar.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      sel[bar.dataset.group] = b.dataset.v; run();
    }));
    run();
  }
  // planner privat
  const plData = document.getElementById('plData');
  if (plData) {
    const root = document.querySelector('.pl'), data = JSON.parse(plData.textContent || '{}');
    const detail = document.getElementById('plDetail');
    const LUN = ['ianuarie','februarie','martie','aprilie','mai','iunie','iulie','august','septembrie','octombrie','noiembrie','decembrie'];
    const fmt = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${LUN[m - 1]} ${y}`; };
    const show = (iso) => {
      const x = data[iso];
      document.querySelectorAll('.pl-day.sel').forEach((b) => b.classList.remove('sel'));
      const day = document.querySelector(`.pl-day[data-d="${iso}"]`); if (day) day.classList.add('sel');
      detail.textContent = '';
      const h = document.createElement('h4'); h.textContent = fmt(iso); detail.appendChild(h);
      if (!x) { const p = document.createElement('p'); p.textContent = 'Nimic programat.'; detail.appendChild(p); return; }
      const ul = document.createElement('ul');
      x.e.forEach((e) => { const li = document.createElement('li'); li.className = e.c; const b = document.createElement('b'); b.textContent = e.n; li.appendChild(b); li.appendChild(document.createTextNode(` · ${e.r} · ${e.p} · ${e.f}`)); if (e.u) { const a = document.createElement('a'); a.href = e.u; a.target = '_blank'; a.rel = 'noopener'; a.textContent = ' ↗'; li.appendChild(a); } ul.appendChild(li); });
      x.l.forEach((n) => { const li = document.createElement('li'); li.className = 'ly'; li.textContent = n; ul.appendChild(li); });
      detail.appendChild(ul);
    };
    root.addEventListener('click', (ev) => {
      const t = ev.target.closest('[data-d]'); if (!t || t.closest('#plDetail')) return;
      show(t.dataset.d);
      if (!t.classList.contains('pl-day')) detail.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    // straturi
    const layers = ['vacante', 'examene', 'sarbatori'];
    const sync = () => layers.forEach((k) => { const on = root.querySelector(`.pl-ly-f [data-layer="${k}"]`).classList.contains('on'); root.classList.toggle('pl-hide-' + k, !on); root.classList.toggle('pl-on-' + k, on); });
    root.querySelectorAll('.pl-ly-f button').forEach((b) => b.addEventListener('click', () => { b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); sync(); }));
    sync();
    // format
    root.querySelector('.pl-f').addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      root.querySelectorAll('.pl-f button').forEach((x) => x.classList.toggle('on', x === b));
      const v = b.dataset.v;
      root.querySelectorAll('.pl-ev[data-f], .pl-day').forEach((el) => el.classList.toggle('is-dim', !!v && !(el.dataset.f || '').split(' ').includes(v)));
      root.querySelectorAll('.pl-plan li.pl-ev').forEach((el) => el.classList.toggle('is-dim', !!v && !el.classList.contains(v)));
    });
    // următoarea etapă
    const nx = document.getElementById('plNext');
    try {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const list = JSON.parse(nx.dataset.club || '[]').map((c) => ({ ...c, t: new Date(c.d + 'T00:00:00') })).filter((c) => c.t >= today);
      if (list.length) { const c = list[0], n = Math.round((c.t - today) / 864e5); nx.querySelector('b').textContent = `${c.n.replace(/^.*– /, '')} · ${fmt(c.d)} · ${n === 0 ? 'azi' : 'peste ' + n + (n === 1 ? ' zi' : ' zile')}`; }
      else nx.querySelector('b').textContent = 'Sezon încheiat';
    } catch (e) {}
  }
})();
