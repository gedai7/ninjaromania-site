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
})();
