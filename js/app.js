(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ROOT = 'materia.v1', LAST = 'materia.active';
  let KEY = ROOT;
  try {
    const last = localStorage.getItem(LAST);
    if (/^materia\.v1\.[a-z0-9]+$/.test(last) && localStorage.getItem(last)) KEY = last;
  } catch {}
  const COLS = [
    { k: 'idn', label: 'ID No.', opt: 1 },
    { k: 'idv', label: 'ID Vol.', opt: 1 },
    { k: 'name', label: 'Name', sug: 1 },
    { k: 'cls', label: 'Class', sug: 1, opt: 1 },
    { k: 'bud', label: 'Budget class', sug: 1, opt: 1 },
    { k: 'price', label: 'Price', num: 1 },
    { k: 'stock', label: 'Stock', num: 1 },
    { k: 'exp', label: 'Dispensed', num: 1 }
  ];
  const CALC = [
    { k: 'left', label: 'Left', num: 1, calc: 1 },
    { k: 'val', label: 'Value', num: 1, calc: 1 }
  ];
  const ALL = [...COLS, ...CALC];
  // held: false = stock is the quantity before dispensing, true = stock is already what is left
  const DEF = { title: '', held: false, on: { idn: false, idv: false, cls: false, bud: false }, labels: {}, rows: [], print: { per: 25, mode: 'page', sum: ['stock', 'exp', 'val'] } };
  // Ledgers saved before the class columns became optional always showed them.
  const legacyOn = d => ({ ...DEF.on, ...(Array.isArray(d.rows) ? { cls: true, bud: true } : {}), ...d.on });

  function load() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { d = {}; }
    return {
      title: d.title || '',
      held: !!d.held,
      on: legacyOn(d),
      labels: { ...d.labels },
      rows: Array.isArray(d.rows) ? d.rows : [],
      print: { ...DEF.print, ...d.print, sum: Array.isArray(d.print?.sum) ? d.print.sum : [...DEF.print.sum] }
    };
  }

  const S = load();
  let saveT, markQ = 0, toastT, jump = -1, mute = false;
  let sort = { k: null, d: 1 };

  const past = [], future = [];
  let pending = false, checkpoint = JSON.stringify(S), editing;
  function flush() {
    clearTimeout(saveT);
    if (!pending) return true;
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
      pending = false;
      return true;
    } catch {
      toast('Not saved. Back up this ledger before leaving.');
      return false;
    }
  }
  function save(separate = false) {
    $('#toast').classList.remove('open');
    const field = document.activeElement;
    const group = field.matches('#title,[data-k],[data-lab]') ? field : null;
    if (separate || !group || group !== editing) {
      past.push(checkpoint);
      if (past.length > 40 || past.length * checkpoint.length > 8000000) past.shift();
    }
    editing = separate ? null : group;
    checkpoint = JSON.stringify(S);
    future.length = 0;
    pending = true;
    clearTimeout(saveT);
    saveT = setTimeout(flush, 200);
    historyButtons();
  }
  function historyButtons() {
    $('#undo').disabled = !past.length;
    $('#redo').disabled = !future.length;
  }
  function travel(from, to) {
    if (!from.length) return;
    document.activeElement.blur();
    to.push(checkpoint);
    checkpoint = from.pop();
    Object.assign(S, JSON.parse(checkpoint));
    editing = null;
    pending = true;
    $('#toast').classList.remove('open');
    sort.k = null;
    $('#title').value = S.title;
    docTitle();
    render();
    hint();
    historyButtons();
    flush();
  }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const txt = v => String(v ?? '').trim();
  const norm = v => txt(v).toLowerCase().replace(/\s+/g, ' ');
  const num = v => {
    const n = parseFloat(txt(v).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/٫/g, '.').replace(/[٬،,\s]/g, ''));
    return isFinite(n) ? n : 0;
  };
  const r2 = n => Math.round(n * 100) / 100;
  const fmt = n => r2(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const hue = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.codePointAt(0)) % 360; return h; };
  const plural = (n, w) => `${w}${n === 1 ? '' : 's'}`;
  const col = k => ALL.find(c => c.k === k);
  const label = c => txt(S.labels[c.k]) || c.label;
  const active = () => COLS.filter(c => !c.opt || S.on[c.k]);
  const view = () => [...active(), ...CALC];
  const need = k => k === 'name' || k === 'price' || k === 'stock' || ((k === 'cls' || k === 'bud') && S.on[k]);
  const full = r => COLS.every(c => !need(c.k) || txt(r[c.k]));
  const str = n => String(+n.toFixed(6));
  const left = r => +(num(r.stock) - (S.held ? 0 : num(r.exp))).toFixed(6);
  const get = (r, k) => (k === 'left' ? left(r) : k === 'val' ? num(r.price) * left(r) : r[k]);
  const money = n => (r2(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const exact = n => n.toLocaleString('en-US', { maximumFractionDigits: 6 });
  const fmtOf = k => (k === 'val' ? money : k === 'price' ? exact : fmt);
  // Number fields accept sums: "860+20", or "+20" to add to what was there.
  function tally(s, was) {
    const t = txt(s).replace(/−/g, '-');
    if (!/^\+|[^\s+-]\s*[+-]/.test(t) || !/^[\d٠-٩.,٫٬\s+-]+$/.test(t)) return txt(s);
    return str((t.match(/[+-]?[^+-]+/g) || []).reduce((a, p) => a + (p[0] === '-' ? -1 : 1) * num(p.replace(/^[+-]/, '')), t[0] === '+' ? num(was) : 0));
  }
  const sig = r => COLS.map(c => (c.num ? num(r[c.k]) : norm(r[c.k]))).join('\u0001');
  const blank = base => ({ id: uid(), idn: '', idv: '', name: '', cls: '', bud: '', price: '', stock: '', exp: '', ...base });

  const I = {
    out: '<svg viewBox="0 0 16 16"><path d="M2.5 9.5v2.2a1.8 1.8 0 0 0 1.8 1.8h7.4a1.8 1.8 0 0 0 1.8-1.8V9.5M8 10V2.5M5 5.2l3-2.7 3 2.7"/></svg>',
    dup: '<svg viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="8" height="8" rx="2"/><path d="M10.5 3.5v-.2a1.8 1.8 0 0 0-1.8-1.8H4.3a1.8 1.8 0 0 0-1.8 1.8v4.4a1.8 1.8 0 0 0 1.8 1.8h.2"/></svg>',
    del: '<svg viewBox="0 0 16 16"><path d="m4 4 8 8m0-8-8 8"/></svg>'
  };

  const thead = $('#tbl thead'), tbody = $('#tbl tbody'), tfoot = $('#tbl tfoot');
  const qName = $('#qName'), qCopies = $('#qCopies'), find = $('#find'), sug = $('#sug'), move = $('#move');
  const qPrice = $('#qPrice'), qStock = $('#qStock'), qExp = $('#qExp'), qNums = [qPrice, qStock, qExp];

  function rowHTML(r, cols) {
    const cells = cols.map(c => c.calc ? `<td class="n calc c-${c.k}" data-l="${esc(label(c))}"></td>` : `<td class="${c.num ? 'n' : 't'} c-${c.k}" data-l="${esc(label(c))}"><input data-k="${c.k}" value="${esc(r[c.k])}" ${c.num ? 'inputmode="decimal"' : 'dir="auto"'} autocomplete="off" spellcheck="false" aria-label="${esc(label(c))}">${c.k === 'name' ? '<span class="grp"></span>' : ''}</td>`).join('');
    return `<tr data-id="${r.id}"><td class="g"><span class="ix"></span></td>${cells}<td class="a"><button data-act="out" aria-label="Dispense or receive" title="Dispense or receive">${I.out}</button><button data-act="dup" tabindex="-1" aria-label="Duplicate row" title="Same item, another price">${I.dup}</button><button data-act="del" tabindex="-1" aria-label="Remove row" title="Remove">${I.del}</button></td></tr>`;
  }

  function render() {
    const cols = view();
    move.hidden = true;
    $$('[data-for]').forEach(s => { s.textContent = label(col(s.dataset.for)); });
    thead.innerHTML = `<tr><th class="g"></th>${cols.map(c => `<th class="${c.num ? 'n' : 't'} c-${c.k}"><button class="hd${sort.k === c.k ? ' on' : ''}" data-sort="${c.k}" data-d="${sort.d}">${esc(label(c))}<i></i></button></th>`).join('')}<th class="a"></th></tr>`;
    tbody.innerHTML = S.rows.map(r => rowHTML(r, cols)).join('');
    tfoot.innerHTML = `<tr><td class="g"></td>${cols.map(c => `<td class="${c.num ? 'n' : 't'}"${c.num && c.k !== 'price' ? ` data-sum="${c.k}" data-l="${esc(label(c))}"` : ''}>${c.k === 'name' ? 'Total' : ''}</td>`).join('')}<td class="a"></td></tr>`;
    marks();
  }

  const queue = () => { if (!markQ) markQ = requestAnimationFrame(() => { markQ = 0; marks(); }); };

  function marks() {
    const cols = active(), q = norm(find.value);
    const names = new Map(), sigs = new Map(), seen = new Map(), sums = {};
    for (const r of S.rows) {
      const n = norm(r.name);
      if (n) names.set(n, (names.get(n) || 0) + 1);
      if (full(r)) { const s = sig(r); sigs.set(s, (sigs.get(s) || 0) + 1); }
    }
    let twins = 0, shown = 0, incomplete = 0, over = 0, spent = 0;
    const trs = tbody.children;
    S.rows.forEach((r, i) => {
      const tr = trs[i];
      if (!tr) return;
      const n = norm(r.name), cnt = names.get(n) || 0;
      const tw = full(r) && sigs.get(sig(r)) > 1;
      const hit = !q || cols.some(c => norm(r[c.k]).includes(q));
      const any = cols.some(c => txt(r[c.k]));
      tr.hidden = !hit && !tr.contains(document.activeElement);
      tr.classList.toggle('twin', tw);
      tr.classList.toggle('multi', cnt > 1);
      tr.style.setProperty('--h', n ? hue(n) : 90);
      for (const td of tr.children) {
        const k = td.firstElementChild?.dataset.k;
        if (k) td.classList.toggle('miss', any && need(k) && !txt(r[k]));
      }
      const g = tr.querySelector('.grp');
      if (g) {
        const o = (seen.get(n) || 0) + 1;
        seen.set(n, o);
        g.textContent = tw ? 'identical' : cnt > 1 ? `${o}/${cnt}` : '';
      }
      const lf = left(r), v = get(r, 'val'), known = txt(r.stock) || txt(r.exp);
      tr.querySelector('.c-left').textContent = known ? fmt(lf) : '–';
      tr.querySelector('.c-val').textContent = known && txt(r.price) ? money(v) : '–';
      tr.classList.toggle('over', lf < 0);
      if (hit && lf < 0) over++;
      if (hit && tw) twins++;
      if (hit && !full(r)) incomplete++;
      if (hit) {
        shown++;
        spent += num(r.price) * num(r.exp);
        sums.left = (sums.left || 0) + lf;
        sums.val = (sums.val || 0) + v;
        cols.forEach(c => { if (c.num) sums[c.k] = (sums[c.k] || 0) + num(r[c.k]); });
      }
    });
    $$('[data-sum]', tfoot).forEach(td => { td.textContent = fmtOf(td.dataset.sum)(sums[td.dataset.sum] || 0); });
    const worth = sums.val || 0, whole = worth + spent;
    $('#sum').hidden = !S.rows.length;
    $('#vLabel').textContent = q ? 'Value left, filtered' : 'Value left';
    $('#vLeft').textContent = money(worth);
    $('#vAll').textContent = money(whole);
    $('#vOut').textContent = money(spent);
    $('#vBar').style.clipPath = `inset(0 ${100 - (whole > 0 ? Math.max(0, Math.min(1, worth / whole)) * 100 : 0)}% 0 0 round 99px)`;
    const total = S.rows.length;
    tfoot.hidden = !shown;
    $('#noHits').hidden = !total || !!shown;
    $('#clearFind').hidden = !find.value;
    $('#empty').hidden = total > 0;
    $('#status').innerHTML = total
      ? `<span><b>${q ? shown + ' / ' : ''}${total}</b> ${plural(total, 'row')}</span><span><b>${names.size}</b> ${plural(names.size, 'item')}</span>${over ? `<button class="warn" data-over>${over} dispensed beyond stock</button>` : ''}${incomplete ? `<button class="missing" data-missing>${incomplete} incomplete</button>` : ''}${twins ? `<button class="warn" data-jump>${twins} identical rows</button>` : '<span class="ok">No identical rows</span>'}<span class="keys">Type <kbd>+20</kbd> in a number to add to it</span>`
      : '';
  }

  function patch() {
    const trs = tbody.children;
    S.rows.forEach((r, i) => {
      const tr = trs[i];
      if (!tr) return;
      for (const el of tr.querySelectorAll('input')) {
        const v = String(r[el.dataset.k] ?? '');
        if (el !== document.activeElement && el.value !== v) el.value = v;
      }
    });
    queue();
  }

  const rowOf = el => { const tr = el.closest('tr'); return tr && S.rows.find(r => r.id === tr.dataset.id); };
  const trOf = id => tbody.querySelector(`tr[data-id="${id}"]`);

  function focusCell(id, k) {
    const tr = trOf(id);
    if (!tr) return;
    if (tr.hidden) { find.value = ''; marks(); }
    const ins = [...tr.querySelectorAll('input')];
    const t = (k && ins.find(i => i.dataset.k === k)) || ins.find(i => !i.value.trim()) || ins.find(i => i.dataset.k === 'name');
    tr.scrollIntoView({ block: 'nearest' });
    if (t) t.focus();
  }

  function flash(ids) {
    ids.forEach(id => {
      const tr = trOf(id);
      if (!tr) return;
      tr.classList.add('new');
      setTimeout(() => tr.classList.remove('new'), 1300);
    });
  }

  function settle(r, k) {
    const n = norm(r.name);
    if (!n) return;
    const sib = S.rows.filter(x => x !== r && norm(x.name) === n);
    let touched = false;
    if (k === 'name') {
      for (const f of ['cls', 'bud']) {
        if (txt(r[f])) continue;
        const src = sib.find(x => txt(x[f]));
        if (src) { r[f] = src[f]; touched = true; }
      }
    } else if ((k === 'cls' || k === 'bud') && txt(r[k])) {
      for (const x of sib) if (!txt(x[k])) { x[k] = r[k]; touched = true; }
    }
    if (touched) { save(); patch(); }
  }

  function hideSug() { sug.hidden = true; sug._for = null; }

  function suggest(el, k) {
    if (mute) return;
    const q = norm(el.value), map = new Map();
    if (q) {
      for (const r of S.rows) {
        const v = txt(r[k]), n = norm(v);
        if (n && n !== q && n.includes(q) && !map.has(n)) map.set(n, { v, r });
      }
    }
    const list = [...map].sort((a, b) => a[0].indexOf(q) - b[0].indexOf(q) || a[0].localeCompare(b[0])).slice(0, 6);
    if (!list.length) return hideSug();
    sug._for = el;
    sug._ix = -1;
    sug.innerHTML = list.map(([, o]) => `<button role="option" tabindex="-1" data-v="${esc(o.v)}"><span dir="auto">${esc(o.v)}</span>${k === 'name' ? `<small>${esc([o.r.cls, o.r.bud].map(txt).filter(Boolean).join(' · '))}</small>` : ''}</button>`).join('');
    sug.hidden = false;
    const b = el.getBoundingClientRect(), h = sug.offsetHeight;
    sug.style.minWidth = Math.min(b.width, 420) + 'px';
    sug.style.left = Math.max(8, Math.min(b.left, innerWidth - sug.offsetWidth - 8)) + 'px';
    sug.style.top = (b.bottom + 4 + h > innerHeight ? b.top - 4 - h : b.bottom + 4) + 'px';
  }

  function pick(b) {
    const el = sug._for;
    if (!el || !b) return;
    el.value = b.dataset.v;
    hideSug();
    mute = true;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    mute = false;
  }

  function sugKey(e) {
    const items = [...sug.children];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sug._ix = e.key === 'ArrowDown' ? (sug._ix + 1) % items.length : (sug._ix <= 0 ? items.length : sug._ix) - 1;
      items.forEach((b, i) => b.classList.toggle('on', i === sug._ix));
      return true;
    }
    if (e.key === 'Enter' && sug._ix >= 0) { e.preventDefault(); pick(items[sug._ix]); return true; }
    if (e.key === 'Escape') { e.stopPropagation(); hideSug(); return true; }
    return false;
  }

  sug.addEventListener('mousedown', e => { e.preventDefault(); pick(e.target.closest('button')); });
  document.addEventListener('focusout', e => { if (e.target === sug._for) hideSug(); });
  $('#grid').addEventListener('scroll', () => { hideSug(); move.hidden = true; }, { passive: true });

  tbody.addEventListener('input', e => {
    const el = e.target, k = el.dataset.k, r = k && rowOf(el);
    if (!r) return;
    r[k] = el.value;
    save();
    queue();
    if (col(k).sug) suggest(el, k);
  });

  tbody.addEventListener('focusin', e => { if (e.target.dataset.k) e.target._was = e.target.value; });

  tbody.addEventListener('change', e => {
    const el = e.target, k = el.dataset.k, r = k && rowOf(el);
    if (!r) return;
    if (col(k).num) {
      const v = tally(el.value, el._was);
      if (v !== el.value) { r[k] = el.value = v; save(); queue(); }
      el._was = v;
    } else settle(r, k);
  });

  tbody.addEventListener('keydown', e => {
    const el = e.target, k = el.dataset.k;
    if (!k) return;
    if (!sug.hidden && sugKey(e)) return;
    const tr = el.closest('tr');
    const next = d => { let t = tr; do t = d > 0 ? t.nextElementSibling : t.previousElementSibling; while (t && t.hidden); return t; };
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); dupRow(tr.dataset.id); return; }
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const d = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1;
      const t = next(d)?.querySelector(`input[data-k="${k}"]`);
      if (t) { t.focus(); t.select(); } else if (e.key === 'Enter' && d > 0) qName.focus();
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && el === [...tr.querySelectorAll('input')].pop()) {
      const nx = next(1);
      const t = nx ? [...nx.querySelectorAll('input')].find(i => !i.value.trim()) : qName;
      if (t) { e.preventDefault(); t.focus(); }
    }
  });

  tbody.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('tr').dataset.id;
    if (b.dataset.act === 'out') openMove(id, b);
    else if (b.dataset.act === 'dup') dupRow(id);
    else delRow(id);
  });

  let mv = {};
  function openMove(id, b) {
    mv = { id, d: 1 };
    $('#mvQty').value = '';
    move.hidden = false;
    moveRender();
    const p = b.getBoundingClientRect(), h = move.offsetHeight;
    const top = p.bottom + 6 + h > innerHeight ? p.top - 6 - h : p.bottom + 6;
    move.style.left = Math.max(12, Math.min(p.right - move.offsetWidth, innerWidth - move.offsetWidth - 12)) + 'px';
    move.style.top = Math.max(12, matchMedia('(pointer: coarse)').matches ? Math.min(top, innerHeight * .3) : top) + 'px';
    $('#mvQty').focus({ preventScroll: true });
  }
  function moveRender() {
    const r = S.rows.find(x => x.id === mv.id);
    if (!r) return;
    const q = num($('#mvQty').value), after = left(r) - mv.d * q;
    $('#mvName').textContent = txt(r.name) || 'Unnamed item';
    $$('#mvDir button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.dir === mv.d));
    $('#mvGo').textContent = mv.d > 0 ? 'Dispense' : 'Receive';
    $('#mvNote').textContent = q > 0 ? `Leaves ${fmt(after)}, worth ${money(after * num(r.price))}${after < 0 ? '. That is more than you have.' : ''}` : `${fmt(left(r))} left now`;
    $('#mvNote').classList.toggle('bad', q > 0 && after < 0);
  }
  $('#mvQty').addEventListener('input', moveRender);
  $('#mvDir').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) { mv.d = +b.dataset.dir; moveRender(); $('#mvQty').focus(); }
  });
  move.addEventListener('submit', e => {
    e.preventDefault();
    const r = S.rows.find(x => x.id === mv.id), q = num($('#mvQty').value);
    if (!r || q <= 0) return $('#mvQty').focus();
    if (mv.d > 0) {
      r.exp = str(num(r.exp) + q);
      if (S.held) r.stock = str(num(r.stock) - q);
    } else r.stock = str(num(r.stock) + q);
    move.hidden = true;
    save(true);
    patch();
    flash([r.id]);
    toast(`${mv.d > 0 ? 'Dispensed' : 'Received'} ${fmt(q)}. ${fmt(left(r))} left.`, 'Undo', () => travel(past, future));
  });

  thead.addEventListener('click', e => {
    const b = e.target.closest('[data-sort]');
    if (!b) return;
    const k = b.dataset.sort, c = col(k), n = r => (c.calc ? get(r, k) : num(r[k]));
    sort = { k, d: sort.k === k ? -sort.d : 1 };
    S.rows.sort((x, y) => sort.d * (c.num ? n(x) - n(y) : norm(x[k]).localeCompare(norm(y[k]), undefined, { numeric: true })));
    save();
    render();
  });

  function dupRow(id) {
    const i = S.rows.findIndex(r => r.id === id);
    if (i < 0) return;
    const c = { ...S.rows[i], id: uid(), price: '', stock: '', exp: '' };
    S.rows.splice(i + 1, 0, c);
    sort.k = null;
    save(true);
    render();
    focusCell(c.id, 'price');
    flash([c.id]);
  }

  function delRow(id) {
    const i = S.rows.findIndex(r => r.id === id);
    if (i < 0) return;
    const [r] = S.rows.splice(i, 1);
    save();
    render();
    toast(`Removed ${txt(r.name) || 'empty row'}`, 'Undo', () => {
      S.rows.splice(Math.min(i, S.rows.length), 0, r);
      save();
      render();
      focusCell(r.id, 'name');
    });
  }

  function toast(msg, act, fn) {
    const t = $('#toast');
    t.innerHTML = `<span>${esc(msg)}</span>${act ? `<button>${esc(act)}</button>` : ''}`;
    t.classList.add('open');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('open'), 6000);
    const b = $('button', t);
    if (b) b.onclick = () => { t.classList.remove('open'); fn(); };
  }

  const clamp = (el, v) => Math.max(+el.dataset.min, Math.min(+el.dataset.max, v));
  const stepVal = el => clamp(el, Math.round(num($('input', el).value)) || +el.dataset.min);
  const setStep = (el, v) => { $('input', el).value = clamp(el, v); el.dispatchEvent(new CustomEvent('step', { detail: clamp(el, v) })); };
  const bump = (el, d) => setStep(el, stepVal(el) + d);

  $$('.step').forEach(el => {
    const inp = $('input', el);
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) bump(el, +b.dataset.d); });
    inp.addEventListener('change', () => setStep(el, stepVal(el)));
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(el, e.key === 'ArrowUp' ? 1 : -1); }
    });
  });

  function hint() {
    const n = norm(qName.value), c = stepVal(qCopies);
    const ex = n ? S.rows.filter(r => norm(r.name) === n) : [];
    const meta = ex.length ? [ex.find(r => txt(r.cls))?.cls, ex.find(r => txt(r.bud))?.bud].map(txt).filter(Boolean).join(' · ') : '';
    $('#qHint').innerHTML = !n
      ? 'Press <kbd>↵</kbd> to move along and add. You can also paste rows from a spreadsheet here.'
      : ex.length
        ? `<i style="--h:${hue(n)}"></i>Already here · ${fmt(ex.reduce((a, r) => a + left(r), 0))} left${meta ? ' · ' + esc(meta) : ''} · adds <b>${c}</b> more ${plural(c, 'price')}`
        : `<i style="--h:${hue(n)}"></i>New item${c > 1 ? ` · <b>${c}</b> prices` : ''}`;
    const [p, s, x] = qNums.map(el => tally(el.value, 0));
    $('#qVal').textContent = money(num(p) * left({ stock: s, exp: x }));
  }

  function addBatch() {
    const name = txt(qName.value);
    if (!name) return qName.focus();
    const n = norm(name), c = stepVal(qCopies);
    const ex = S.rows.filter(r => norm(r.name) === n);
    const take = f => txt(ex.find(r => txt(r[f]))?.[f]);
    const base = { name: ex[0] ? ex[0].name : name, cls: take('cls'), bud: take('bud') };
    const [price, stock, exp] = qNums.map(el => tally(el.value, 0));
    const fresh = Array.from({ length: c }, (_, i) => blank(i ? base : { ...base, price, stock, exp }));
    const at = ex.length ? S.rows.lastIndexOf(ex[ex.length - 1]) + 1 : S.rows.length;
    S.rows.splice(at, 0, ...fresh);
    sort.k = null;
    hideSug();
    qName.value = '';
    qNums.forEach(el => { el.value = ''; });
    find.value = '';
    setStep(qCopies, 1);
    save(true);
    render();
    trOf(fresh[0].id)?.scrollIntoView({ block: 'nearest' });
    if (c > 1) focusCell(fresh.find(r => !r.price)?.id || fresh[0].id, 'price');
    else qName.focus({ preventScroll: true });
    flash(fresh.map(r => r.id));
  }

  qName.addEventListener('input', () => { suggest(qName, 'name'); hint(); });
  qName.addEventListener('keydown', e => {
    if (!sug.hidden && sugKey(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!txt(qName.value)) return;
      if (stepVal(qCopies) > 1 || e.ctrlKey || e.metaKey) addBatch();
      else { hideSug(); qPrice.focus(); }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(qCopies, e.key === 'ArrowUp' ? 1 : -1); }
  });
  qNums.forEach((el, i) => {
    el.addEventListener('input', hint);
    el.addEventListener('focus', () => el.select());
    el.addEventListener('change', () => { el.value = tally(el.value, 0); hint(); });
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (i === 2 || e.ctrlKey || e.metaKey) addBatch(); else qNums[i + 1].focus();
    });
  });
  qCopies.addEventListener('step', hint);
  $('input', qCopies).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); setStep(qCopies, stepVal(qCopies)); addBatch(); } });
  $('#qAdd').addEventListener('click', addBatch);

  $('#empty').addEventListener('click', e => {
    if (e.target.closest('#goFile')) { openImp(); $('#impFile').click(); return; }
    if (e.target.closest('#goPaste')) { openImp(); $('#impPaste').focus(); return; }
    if (!e.target.closest('#goSample') || S.rows.length) return;
    find.value = '';
    S.on.cls = true;
    const mk = (name, cls, bud, price, stock, exp) => blank({ name, cls, bud, price, stock, exp });
    S.rows = [
      mk('Amoxicillin 500 mg caps', 'Antibiotic', 'Essential', '0.12', '2400', '860'),
      mk('Amoxicillin 500 mg caps', 'Antibiotic', 'Essential', '0.14', '1200', '300'),
      mk('Amoxicillin 500 mg caps', 'Antibiotic', 'Essential', '0.17', '600', '0'),
      mk('Paracetamol 500 mg tabs', 'Analgesic', 'Essential', '0.03', '9000', '4100'),
      mk('Paracetamol 500 mg tabs', 'Analgesic', 'Essential', '0.03', '9000', '4100'),
      mk('Insulin glargine 100 IU/ml', 'Antidiabetic', 'Special', '18.5', '140', '62'),
      mk('Omeprazole 20 mg caps', 'Gastrointestinal', 'General', '0.09', '3100', '1250')
    ];
    save();
    render();
  });

  $('#status').addEventListener('click', e => {
    if (e.target.closest('[data-missing]')) {
      const cells = $$('tr:not([hidden]) td input', tbody).filter(el => need(el.dataset.k) && !txt(el.value));
      const next = cells[(cells.indexOf(lastMissing) + 1) % cells.length];
      if (next) { lastMissing = next; next.focus(); next.scrollIntoView({block:'center',inline:'nearest'}); }
      return;
    }
    const beyond = e.target.closest('[data-over]');
    if (!beyond && !e.target.closest('[data-jump]')) return;
    const tw = $$(beyond ? 'tr.over' : 'tr.twin', tbody).filter(t => !t.hidden);
    if (!tw.length) return;
    jump = (jump + 1) % tw.length;
    tw[jump].scrollIntoView({ block: 'center' });
    tw[jump].querySelector(`input[data-k="${beyond ? 'exp' : 'name'}"]`).focus();
  });

  const docTitle = () => { document.title = (txt(S.title) || 'Materia') + ' — stock ledger'; };
  let lastMissing;
  find.addEventListener('input', () => { jump = -1; lastMissing = null; queue(); });
  $('#resetFind').onclick = $('#clearFind').onclick = () => { find.value = ''; marks(); find.focus(); };
  find.onkeydown = e => {
    if (e.key === 'Escape') $('#clearFind').click();
    if (e.key === 'Enter') $('tr:not([hidden]) input[data-k=name]', tbody)?.focus();
  };
  $('#undo').onclick = () => travel(past, future);
  $('#redo').onclick = () => travel(future, past);
  document.addEventListener('keydown', e => {
    if ($('dialog[open],.sheet.open') || !colsPop.hidden || !move.hidden || e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    if ((mod && key === 'f') || (key === '/' && !e.target.matches('input'))) {
      e.preventDefault(); find.focus(); find.select();
    } else if (mod && key === 'z' && (!e.target.matches('input') || e.target.matches('[data-k],#title'))) {
      e.preventDefault();
      $(e.shiftKey ? '#redo' : '#undo').click();
    }
  });
  document.addEventListener('focusout', e => { if (editing === e.target) editing = null; });
  tbody.addEventListener('focusout', queue);
  $('#title').value = S.title;
  docTitle();
  $('#title').addEventListener('input', e => { S.title = e.target.value; docTitle(); save(); });

  const colsPop = $('#cols');
  function colsRender() {
    colsPop.innerHTML = '<h3>Columns</h3>' + ALL.map(c => `<div class="crow"><input data-lab="${c.k}" value="${esc(label(c))}" placeholder="${esc(c.label)}" dir="auto" autocomplete="off" spellcheck="false" aria-label="Rename ${esc(c.label)}">${c.opt ? `<button class="sw" role="switch" aria-checked="${!!S.on[c.k]}" data-on="${c.k}" aria-label="Show ${esc(c.label)}"></button>` : '<span class="lock">always</span>'}</div>`).join('') + `<div class="fld"><span>The stock number is</span><div class="seg two"><button data-held="0" aria-pressed="${!S.held}">Before dispensing</button><button data-held="1" aria-pressed="${S.held}">What is left</button></div></div>`;
  }
  $('#colsBtn').addEventListener('click', e => {
    if (!colsPop.hidden) { colsPop.hidden = true; return; }
    colsRender();
    const b = e.currentTarget.getBoundingClientRect();
    colsPop.style.top = b.bottom + 8 + 'px';
    colsPop.style.left = Math.max(12, Math.min(b.right - 290, innerWidth - 302)) + 'px';
    colsPop.hidden = false;
  });
  colsPop.addEventListener('click', e => {
    const h = e.target.closest('[data-held]');
    if (h) {
      const held = h.dataset.held === '1';
      if (held === S.held) return;
      S.held = held;
      save(true); colsRender(); render(); hint();
      return;
    }
    const b = e.target.closest('[data-on]');
    if (!b) return;
    const k = b.dataset.on;
    S.on[k] = !S.on[k];
    b.setAttribute('aria-checked', S.on[k]);
    save();
    render();
  });
  colsPop.addEventListener('input', e => {
    const k = e.target.dataset.lab;
    if (!k) return;
    S.labels[k] = e.target.value;
    save();
    render();
  });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#cols,#colsBtn')) colsPop.hidden = true; if (!e.target.closest('#move')) move.hidden = true; });

  function shownRows() {
    const cols = active(), q = norm(find.value);
    return S.rows.filter(r => cols.some(c => txt(r[c.k])) && (!q || cols.some(c => norm(r[c.k]).includes(q))));
  }

  function layout() {
    const cols = view(), p = S.print, run = p.mode === 'run', pe = p.mode === 'page';
    const per = Math.max(1, p.per | 0);
    const sumK = p.mode === 'none' ? [] : cols.filter(c => c.num && p.sum.includes(c.k)).map(c => c.k);
    const rows = shownRows();
    const head = [{ v: '#', n: 1 }];
    cols.forEach(c => {
      head.push({ v: label(c), n: c.num });
      if (run && sumK.includes(c.k)) head.push({ v: 'Σ ' + label(c), n: 1, s: 1 });
    });
    const acc = {};
    sumK.forEach(k => { acc[k] = 0; });
    const pages = [];
    for (let i = 0; i < rows.length; i += per) {
      const sub = {};
      sumK.forEach(k => { sub[k] = 0; });
      const body = rows.slice(i, i + per).map((r, j) => {
        const line = [{ v: i + j + 1, n: 1 }];
        cols.forEach(c => {
          const raw = txt(get(r, c.k));
          line.push(c.num ? { v: raw === '' ? '' : c.k === 'price' ? num(raw) : r2(num(raw)), n: 1, f: fmtOf(c.k) } : { v: raw });
          if (c.k in acc) {
            acc[c.k] += num(raw);
            sub[c.k] += num(raw);
            if (run) line.push({ v: r2(acc[c.k]), n: 1, s: 1, f: fmtOf(c.k) });
          }
        });
        return line;
      });
      const foot = [];
      if (pe && sumK.length) {
        const mk = (t, src) => [{ v: '' }, ...cols.map(c => (c.k === 'name' ? { v: t } : c.k in src ? { v: r2(src[c.k]), n: 1, f: fmtOf(c.k) } : { v: '', n: c.num }))];
        foot.push(mk('Page total', sub), mk('Cumulative', acc));
      }
      pages.push({ body, foot });
    }
    return { head, pages, count: rows.length };
  }

  const cellH = (c, tag) => `<${tag} class="${c.n ? 'n' : ''}${c.s ? ' s' : ''}">${typeof c.v === 'number' ? (c.f || fmt)(c.v) : esc(c.v)}</${tag}>`;

  function pageHTML(L, i) {
    const pg = L.pages[i];
    if (!pg) return '';
    const line = r => `<tr>${r.map(c => cellH(c, 'td')).join('')}</tr>`;
    const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    return `<section class="pg"><header><h1 dir="auto">${esc(txt(S.title) || 'Stock ledger')}</h1><p>${date}<b>${i + 1} / ${L.pages.length}</b></p></header><table><thead><tr>${L.head.map(c => cellH(c, 'th')).join('')}</tr></thead><tbody>${pg.body.map(line).join('')}</tbody>${pg.foot.length ? `<tfoot>${pg.foot.map(line).join('')}</tfoot>` : ''}</table></section>`;
  }

  function outRefresh() {
    const p = S.print, nums = view().filter(c => c.num);
    $('#pPer input').value = p.per;
    $('#pPre').innerHTML = [15, 20, 25, 30, 40].map(n => `<button class="chip" aria-pressed="${p.per === n}" data-per="${n}">${n}</button>`).join('');
    $$('#pMode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === p.mode));
    $('#pModeHint').textContent = {
      none: 'No totals are added.',
      run: 'A running Σ column follows each chosen column, row by row.',
      page: 'Every page closes with its own total and the cumulative total so far.'
    }[p.mode];
    $('#pSumF').classList.toggle('off', p.mode === 'none');
    $('#pSum').innerHTML = nums.map(c => `<button class="chip" aria-pressed="${p.sum.includes(c.k)}" data-col="${c.k}">${esc(label(c))}</button>`).join('');
    const L = layout();
    $('#pInfo').innerHTML = L.count
      ? `<b>${L.count}</b> ${plural(L.count, 'row')} on <b>${L.pages.length}</b> ${plural(L.pages.length, 'page')}${norm(find.value) ? ' · filter applied' : ''}`
      : 'Nothing to print.';
    const pv = $('#pv');
    pv.innerHTML = pageHTML(L, 0);
    pv.style.setProperty('--z', pv.clientWidth / 794);
  }

  const openOut = on => {
    $('#sheet').classList.toggle('open', on);
    $('#scrim').classList.toggle('open', on);
    if (on) outRefresh();
  };

  $('#sheet').addEventListener('click', e => {
    const b = e.target.closest('button'), p = S.print;
    if (!b) return;
    if (b.dataset.per) p.per = +b.dataset.per;
    else if (b.dataset.v) p.mode = b.dataset.v;
    else if (b.dataset.col) p.sum = p.sum.includes(b.dataset.col) ? p.sum.filter(k => k !== b.dataset.col) : [...p.sum, b.dataset.col];
    else return;
    save();
    outRefresh();
  });
  $('#pPer').addEventListener('step', e => { S.print.per = e.detail; save(); outRefresh(); });
  $('#outBtn').addEventListener('click', () => openOut(true));
  $('#sheetX').addEventListener('click', () => openOut(false));
  $('#scrim').addEventListener('click', () => openOut(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { openOut(false); colsPop.hidden = move.hidden = true; } });

  function fillPrint() {
    const L = layout();
    $('#print').innerHTML = L.pages.map((_, i) => pageHTML(L, i)).join('');
    return L.count;
  }
  addEventListener('beforeprint', fillPrint);
  $('#printBtn').addEventListener('click', () => {
    if (!fillPrint()) return toast('Nothing to print.');
    print();
  });

  function summary(rows) {
    const L = k => label(col(k)), qty = ['stock', 'exp'];
    const heads = [...qty.map(L), L('left'), ...qty.map(k => `${L('price')} × ${L(k)}`), `${L('val')} (${L('price')} × ${L('left')})`];
    const cash = v => ({ t: 'n', v: r2(v), z: '#,##0.00' });
    const bag = r => ({ r, rows: 0, names: new Set(), q: [0, 0, 0], v: [0, 0, 0] });
    const add = (g, r) => {
      const n = norm(r.name), p = num(r.price);
      g.rows++;
      if (n) g.names.add(n);
      qty.forEach((k, i) => { g.q[i] += num(r[k]); g.v[i] += p * num(r[k]); });
      g.q[2] += left(r);
      g.v[2] += p * left(r);
    };
    const tail = g => [g.rows, ...g.q.map(r2), ...g.v.map(cash)];
    const group = k => {
      const m = new Map();
      for (const r of rows) {
        const id = norm(r[k]);
        if (!m.has(id)) m.set(id, bag(r));
        add(m.get(id), r);
      }
      return [...m].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(x => x[1]);
    };
    const all = bag(), sigs = new Map();
    for (const r of rows) {
      add(all, r);
      if (full(r)) sigs.set(sig(r), (sigs.get(sig(r)) || 0) + 1);
    }
    const twins = [...sigs.values()].reduce((a, n) => a + (n > 1 ? n : 0), 0);
    const sums = tail(all), q = txt(find.value);
    const aoa = [
      [txt(S.title) || 'Stock ledger'],
      ['Exported', new Date().toLocaleString()],
      ...(q ? [['Filter', q]] : []),
      [],
      ['Rows', all.rows],
      ['Items', all.names.size],
      ['Identical rows', twins],
      ...heads.map((h, i) => [h, sums[i + 1]]),
      []
    ];
    const section = (k, head, lead, total) => {
      aoa.push([`By ${L(k).toLowerCase()}`], [...head, 'Rows', ...heads]);
      group(k).forEach(g => aoa.push([...lead(g), ...tail(g)]));
      aoa.push([...total, ...sums], []);
    };
    for (const k of ['cls', 'bud']) section(k, [L(k), '', 'Items'], g => [txt(g.r[k]) || '—', '', g.names.size], ['Total', '', all.names.size]);
    section('name', [L('name'), L('cls'), L('bud')], g => [txt(g.r.name) || '—', txt(g.r.cls), txt(g.r.bud)], ['Total', '', '']);
    return aoa;
  }

  const sheetOf = aoa => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = Array.from({ length: Math.max(...aoa.map(r => r.length)) }, (_, i) => ({ wch: Math.min(42, aoa.reduce((m, r) => Math.max(m, String(r[i]?.v ?? r[i] ?? '').length), 5) + 2) }));
    return ws;
  };

  $('#xlsxBtn').addEventListener('click', () => {
    if (noXLSX()) return;
    const L = layout();
    if (!L.count) return toast('Nothing to export.');
    const aoa = [L.head.map(c => c.v)];
    L.pages.forEach(pg => [...pg.body, ...pg.foot].forEach(r => aoa.push(r.map(c => c.v))));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetOf(aoa), 'Ledger');
    XLSX.utils.book_append_sheet(wb, sheetOf(summary(shownRows())), 'Summary');
    XLSX.writeFile(wb, (txt(S.title) || 'stock-ledger').replace(/[\\/:*?"<>|]+/g, ' ') + '.xlsx');
  });

  const TKEY = 'materia.theme', mq = matchMedia('(prefers-color-scheme: dark)'), still = matchMedia('(prefers-reduced-motion: reduce)'), themeBtn = $('#themeBtn');
  const TH = {
    system: ['System default', '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="8" rx="1.5"/><path d="M6 13.5h4M8 11v2.5"/></svg>'],
    light: ['Light', '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.8"/><path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1"/></svg>'],
    dark: ['Dark', '<svg viewBox="0 0 16 16"><path d="M13.5 9.3A5.8 5.8 0 0 1 6.7 2.5a5.8 5.8 0 1 0 6.8 6.8Z"/></svg>']
  };
  let pref = 'system';
  try { pref = localStorage.getItem(TKEY) || 'system'; } catch {}
  function applyTheme() {
    if (!TH[pref]) pref = 'system';
    const dark = pref === 'dark' || (pref === 'system' && mq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('meta[name=theme-color]').content = dark ? '#17131d' : '#fbfaf6';
    $$('button', themeBtn).forEach(b => b.setAttribute('aria-pressed', b.dataset.theme === pref));
  }
  themeBtn.innerHTML = Object.entries(TH).map(([key, [name, icon]]) => `<button data-theme="${key}" aria-label="${name}" title="${name}">${icon}</button>`).join('');
  mq.addEventListener('change', applyTheme);
  addEventListener('storage', e => { if (e.key === TKEY) { pref = e.newValue; applyTheme(); } });
  themeBtn.addEventListener('click', e => {
    const key = e.target.closest('button')?.dataset.theme;
    if (!key || key === pref) return;
    pref = key;
    try { localStorage.setItem(TKEY, pref); } catch {}
    if (document.startViewTransition && !still.matches) document.startViewTransition(applyTheme);
    else applyTheme();
  });
  applyTheme();

  const SYN = {
    idn: ['id no', 'id number', 'id', 'no', 'number', 'item no', 'item number', 'code', 'item code', 'drug code', 'serial', 'serial no', 'sn', 'رقم', 'الرقم', 'رقم الصنف', 'التسلسل', 'رمز', 'الرمز', 'كود'],
    idv: ['id vol', 'vol', 'volume', 'id volume', 'book', 'page', 'folio', 'المجلد', 'مجلد', 'رقم المجلد', 'الصفحة', 'صفحة'],
    name: ['name', 'drug', 'drug name', 'item', 'item name', 'medicine', 'medicine name', 'medication', 'product', 'product name', 'description', 'generic name', 'trade name', 'material', 'الاسم', 'اسم', 'اسم الدواء', 'الدواء', 'المادة', 'اسم المادة', 'الصنف', 'اسم الصنف', 'البيان'],
    cls: ['class', 'category', 'drug class', 'therapeutic class', 'group', 'type', 'الفئة', 'التصنيف', 'الصنف الدوائي', 'المجموعة', 'النوع'],
    bud: ['budget class', 'budget', 'budget category', 'budget line', 'budget type', 'fund', 'account', 'الميزانية', 'بند الميزانية', 'تصنيف الميزانية', 'الموازنة', 'البند'],
    price: ['price', 'unit price', 'cost', 'unit cost', 'rate', 'السعر', 'سعر', 'سعر الوحدة', 'التكلفة', 'الكلفة'],
    stock: ['stock', 'qty', 'quantity', 'balance', 'on hand', 'in stock', 'available', 'inventory', 'remaining', 'left', 'opening stock', 'المتبقي', 'الرصيد', 'المخزون', 'الكمية', 'المتوفر'],
    exp: ['expended', 'expenditure', 'consumed', 'consumption', 'used', 'issued', 'dispensed', 'spent', 'المصروف', 'الصرف', 'المنصرف', 'المستهلك', 'الاستهلاك']
  };
  const hn = s => norm(s).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const isNum = v => typeof v === 'number' || /^-?[\d٠-٩][\d٠-٩.,٫٬\s]*$/.test(txt(v).replace(/^[^\d٠-٩-]{1,4}|[^\d٠-٩]{1,4}$/g, ''));
  const TOT = /^((grand|sub|page) ?)?totals?$|^cumulative$|^(ال)?(مجموع|اجمالي)/;
  const fields = () => COLS.map(c => ({ k: c.k, top: [...new Set([hn(c.label), hn(S.labels[c.k])])].filter(Boolean), alt: SYN[c.k].map(hn) }));
  const imp = $('#imp'), X = { sheets: [], si: 0, best: 0, mode: 'append', dedupe: true, carry: false, held: false, out: [], file: '', F: [] };
  const cur = () => X.sheets[X.si];
  const noXLSX = () => !window.XLSX && (toast('The spreadsheet engine could not load.'), true);

  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      p = c;
    }
    return p[b.length];
  }

  function hScore(h, f) {
    if (!h) return 0;
    if (f.top.includes(h)) return 110;
    let best = 0;
    for (const s of f.alt) {
      const v = h === s ? 100 : ` ${h} `.includes(` ${s} `) ? 55 + 40 * s.length / h.length : s.length > 4 && h.length > 4 && lev(h, s) <= (s.length > 7 ? 2 : 1) ? 70 : 0;
      if (v > best) best = v;
    }
    return best;
  }

  function stats(aoa, from, nc) {
    const st = Array.from({ length: nc }, () => ({ n: 0, num: 0, dec: 0, seq: 0, len: 0, set: new Set(), ex: '' }));
    for (let i = from; i < Math.min(aoa.length, from + 300); i++) {
      for (let c = 0; c < nc; c++) {
        const v = aoa[i][c], t = txt(v);
        if (!t) continue;
        const s = st[c];
        if (!s.ex) s.ex = t;
        s.n++; s.len += t.length; s.set.add(norm(t));
        if (isNum(v)) { const x = num(v); s.num++; if (x % 1) s.dec++; if (x === s.prev + 1) s.seq++; s.prev = x; }
      }
    }
    return st;
  }

  function mapCols(head, st, F) {
    const cand = [];
    head.forEach((h, c) => {
      const raw = txt(h);
      if (!raw || raw[0] === 'Σ') return;
      const n = hn(raw), s = st && st[c] && st[c].n ? st[c] : null;
      for (const f of F) {
        let v = hScore(n, f);
        if (v && s) {
          const nr = s.num / s.n, cn = col(f.k).num;
          if (cn ? nr < .5 : nr > .6 && f.k[0] !== 'i') v -= 60;
          if (f.k === 'idn' && v < 110 && s.n > 2 && s.seq >= (s.n - 1) * .9) v -= 60;
        }
        if (v >= 50) cand.push({ k: f.k, c, v });
      }
    });
    cand.sort((a, b) => b.v - a.v || a.c - b.c);
    const map = {}, conf = {}, used = new Set();
    const take = (k, c, v) => { map[k] = c; conf[k] = v; used.add(c); };
    for (const x of cand) if (!(x.k in map) && !used.has(x.c)) take(x.k, x.c, x.v);
    if (st) {
      const bestOf = fn => { let b = -1, bv = 0; st.forEach((s, c) => { const v = s.n && !used.has(c) ? fn(s) : 0; if (v > bv) { bv = v; b = c; } }); return b; };
      if (!('name' in map)) { const c = bestOf(s => (s.num / s.n < .3 && s.len / s.n > 2 ? Math.min(40, s.len / s.n) * s.set.size / s.n : 0)); if (c >= 0) take('name', c, 30); }
      if (!('price' in map)) { const c = bestOf(s => (s.num / s.n > .8 && s.dec / s.num > .3 ? s.dec / s.num : 0)); if (c >= 0) take('price', c, 30); }
      // No header row: read the remaining number columns left to right.
      if (!head.length) for (const k of ['price', 'stock', 'exp']) {
        if (k in map) continue;
        const c = st.findIndex((s, i) => s.n && !used.has(i) && s.num / s.n > .8 && !(i === 0 && s.n > 2 && s.seq >= (s.n - 1) * .9));
        if (c >= 0) take(k, c, 30);
      }
    }
    return { map, conf, total: Object.values(conf).reduce((a, b) => a + b, 0) };
  }

  function analyze(sh, force) {
    const a = sh.aoa, F = X.F;
    let hdr = force;
    if (hdr == null) {
      let bv = 0;
      hdr = 0;
      for (let i = 0; i < Math.min(a.length, 30); i++) {
        const m = mapCols(a[i], null, F), cs = Object.values(m.conf);
        if (cs.length < 2 && !(cs[0] >= 100)) continue;
        const v = m.total + ('name' in m.map ? 40 : 0);
        if (v > bv) { bv = v; hdr = i + 1; }
      }
    }
    hdr = Math.min(hdr, a.length);
    sh.hdr = hdr;
    sh.nc = a.slice(0, 300).reduce((m, r) => Math.max(m, r.length), 0);
    sh.st = stats(a, hdr, sh.nc);
    const m = mapCols(hdr ? a[hdr - 1] : [], sh.st, F);
    sh.map = m.map;
    sh.conf = m.conf;
    let n = 0, gaps = 0;
    for (let i = hdr; i < a.length; i++) if (a[i].some(v => txt(v))) { n++; if (m.map.name != null && !txt(a[i][m.map.name])) gaps++; }
    sh.n = n;
    sh.gaps = gaps;
    sh.score = n ? m.total + Math.min(n, 100) * .3 + (/ledger|drug|stock|inventor|item|medic|pharm|data|دواء|دوي|مخزون|صنف|صناف/i.test(sh.name) ? 10 : 0) - (/\bhow\b|help|read ?me|instruction|notes?\b|guide|summary|pivot|chart|cover|تعليمات|ملاحظات/i.test(sh.name) ? 25 : 0) - (sh.hidden ? 40 : 0) : -1;
  }

  const cell = (v, n) => {
    if (typeof v === 'number') return String(+v.toPrecision(12));
    const t = txt(v);
    if (!n || !t) return t;
    const m = t.replace(/[^\d٠-٩.,٫٬-]/g, '');
    return /[\d٠-٩]/.test(m) ? m : t;
  };

  function build(sh) {
    const m = sh.map, out = [], skip = { dup: 0, noname: 0, total: 0 };
    if (m.name == null) return { out, skip };
    const ks = COLS.filter(c => m[c.k] != null);
    const have = X.dedupe && X.mode === 'append' ? new Set(S.rows.map(sig)) : null;
    const hname = sh.hdr ? hn(sh.aoa[sh.hdr - 1][m.name]) : '';
    let last = '';
    for (let i = sh.hdr; i < sh.aoa.length; i++) {
      const src = sh.aoa[i], r = {};
      let any = false;
      for (const c of ks) if ((r[c.k] = cell(src[m[c.k]], c.num))) any = true;
      if (!any || (hname && hn(r.name) === hname)) continue;
      if (TOT.test(hn(r.name || src.find(v => txt(v) && !isNum(v))))) { skip.total++; continue; }
      if (m.stock != null && m.exp != null && X.held !== S.held && r.stock && num(r.exp)) r.stock = str(num(r.stock) + (X.held ? 1 : -1) * num(r.exp));
      if (r.name) last = r.name;
      else if (X.carry && last) r.name = last;
      else { skip.noname++; continue; }
      const row = blank(r);
      if (have && have.has(sig(row))) { skip.dup++; continue; }
      out.push(row);
    }
    return { out, skip };
  }

  const colName = (sh, c) => {
    const h = sh.hdr ? txt(sh.aoa[sh.hdr - 1][c]) : '';
    return XLSX.utils.encode_col(c + sh.c0) + (h ? ' · ' + h : '');
  };
  const pickSheet = i => { X.si = i; const s = cur(); X.carry = !!s && s.gaps > s.n * .1; guessHeld(); $('#impMore').open = !!s && (s.map.name == null || Object.values(s.conf).some(v => v < 50)); };
  const guessHeld = () => {
    const s = cur(), h = s && s.hdr && s.map.stock != null ? hn(s.aoa[s.hdr - 1][s.map.stock]) : '';
    X.held = /balance|remain|on hand|\bleft\b|available|رصيد|متبقي|متوفر/.test(h) || S.held;
  };

  function impRender() {
    const sh = cur(), go = $('#impGo');
    $('#impBody').hidden = !sh;
    $('#impName').textContent = sh ? `${X.file} · ${X.sheets.length} ${plural(X.sheets.length, 'sheet')} — choose another file` : 'Excel, CSV or ODS. You can also drop it anywhere on the page.';
    if (!sh) { go.disabled = true; go.textContent = 'Import'; return; }
    $('#impSheetsF').hidden = X.sheets.length < 2;
    $('#impModeF').hidden = !S.rows.length;
    $('#impHeldF').hidden = sh.map.stock == null || sh.map.exp == null;
    $$('#impHeld button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.held === '1') === X.held));
    $('#impSheets').innerHTML = X.sheets.map((s, i) => `<button class="chip" aria-pressed="${i === X.si}" data-si="${i}"${s.n ? '' : ' disabled'}><span dir="auto">${esc(s.name)}</span><small>${s.n ? s.n + ' ' + plural(s.n, 'row') : 'empty'}${i === X.best && X.sheets.length > 1 ? ' · best match' : ''}</small></button>`).join('');
    $('#impHdr input').value = sh.hdr;
    $('#impHdrHint').textContent = sh.hdr ? `Row ${sh.hdr} holds the column names; data starts on row ${sh.hdr + 1}.` : 'No header row — every row is treated as data.';
    $('#impMap').innerHTML = COLS.map(c => {
      const m = sh.map[c.k], cf = sh.conf[c.k];
      const cl = m == null ? '' : cf === 'u' ? 'cu' : cf >= 100 ? 'c3' : cf >= 50 ? 'c2' : 'c1';
      const mapped = m == null ? 'Not in this file' : colName(sh, m);
      return `<label for="im-${c.k}"><i class="${cl}"></i>${esc(label(c))}${c.k === 'name' ? ' *' : ''}</label><button id="im-${c.k}" data-map="${c.k}" aria-haspopup="dialog"><span>${esc(mapped)}</span><svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg></button><small dir="auto">${m == null ? '' : esc(sh.st[m].ex || 'empty column')}</small>`;
    }).join('');
    $$('#impMode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === X.mode));
    $('#impDup').checked = X.dedupe;
    $('#impDup').disabled = X.mode !== 'append';
    $('#impCarry').checked = X.carry;
    const { out, skip } = build(sh);
    X.out = out;
    const ks = [...COLS.filter(c => sh.map[c.k] != null), ...CALC];
    $('#impPv').innerHTML = out.length
      ? `<table><thead><tr>${ks.map(c => `<th class="${c.num ? 'n' : ''}">${esc(label(c))}</th>`).join('')}</tr></thead><tbody>${out.slice(0, 6).map(r => `<tr>${ks.map(c => `<td class="${c.num ? 'n' : ''}">${esc(c.calc ? fmtOf(c.k)(get(r, c.k)) : r[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : '<p class="hint">No rows to import with these settings.</p>';
    const notes = [[skip.dup, 'already in the ledger'], [skip.noname, 'without a name'], [skip.total, plural(skip.total, 'total line')]].filter(x => x[0]).map(x => `${x[0]} ${x[1]}`);
    $('#impInfo').innerHTML = sh.map.name == null
      ? 'Choose which column holds the <b>name</b> to continue.'
      : `<b>${out.length}</b> ${plural(out.length, 'row')} ready, worth <b>${money(out.reduce((a, r) => a + get(r, 'val'), 0))}</b>${notes.length ? ' · skipped: ' + notes.join(', ') : ''}${X.mode === 'replace' && S.rows.length ? ` · replaces the current <b>${S.rows.length}</b>` : ''}`;
    go.disabled = !out.length;
    go.textContent = out.length ? `Import ${out.length} ${plural(out.length, 'row')}` : 'Import';
  }

  async function readFile(f) {
    if (!f || noXLSX()) return;
    let wb;
    try {
      wb = /\.(csv|tsv|txt)$/i.test(f.name) ? XLSX.read(await f.text(), { type: 'string' }) : XLSX.read(await f.arrayBuffer(), { type: 'array' });
    } catch {
      X.sheets = [];
      impRender();
      $('#impName').textContent = `${f.name} could not be read as a spreadsheet — try another file`;
      return;
    }
    $('#impPaste').value = '';
    takeBook(wb, f.name);
  }

  function readText(t) {
    if (noXLSX()) return;
    t = t.replace(/^[\r\n]+|\s+$/g, '');
    if (!t) { X.sheets = []; impRender(); return; }
    try { takeBook(XLSX.read(t, { type: 'string', raw: true, ...(t.includes('\t') ? { FS: '\t' } : {}) }), 'Pasted rows'); } catch {
      X.sheets = [];
      impRender();
      $('#impName').textContent = 'Those rows could not be read. Try copying them again.';
    }
  }

  function takeBook(wb, file) {
    X.F = fields();
    X.file = file;
    X.sheets = wb.SheetNames.map((name, i) => {
      const ws = wb.Sheets[name] || {};
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true, range: 0 });
      while (aoa.length && !aoa[aoa.length - 1].some(v => txt(v))) aoa.pop();
      const sh = { name, aoa, c0: ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s.c : 0, hidden: !!wb.Workbook?.Sheets?.[i]?.Hidden };
      analyze(sh);
      return sh;
    });
    X.best = X.sheets.reduce((b, s, i, a) => (s.score > a[b].score ? i : b), 0);
    pickSheet(X.best);
    impRender();
  }

  function openImp() { if (!imp.open) { $('#impPaste').value = ''; X.sheets = []; X.out = []; X.mode = 'append'; impRender(); imp.showModal(); } }
  $('#impPaste').addEventListener('input', e => readText(e.target.value));
  document.addEventListener('paste', e => {
    if ($('dialog[open]') || (e.target !== qName && e.target.closest?.('input,textarea'))) return;
    const t = (e.clipboardData?.getData('text/plain') || '').replace(/^[\r\n]+|[\r\n]+$/g, '');
    if (!/[\t\n]/.test(t)) return;
    e.preventDefault();
    hideSug();
    openImp();
    $('#impPaste').value = t;
    readText(t);
  });
  $('#impBtn').addEventListener('click', openImp);
  $('#impX').addEventListener('click', () => imp.close());
  $('#impCancel').addEventListener('click', () => imp.close());
  $('#impDrop').addEventListener('click', () => $('#impFile').click());
  $('#impFile').addEventListener('change', e => { readFile(e.target.files[0]); e.target.value = ''; });
  addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  addEventListener('drop', e => {
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    if ($('#books').open || $('#picker').open) return;
    openImp();
    readFile(f);
  });
  imp.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) { if (e.target === imp) imp.close(); return; }
    if (b.dataset.si) pickSheet(+b.dataset.si);
    else if (b.dataset.m) X.mode = b.dataset.m;
    else if (b.dataset.held) X.held = b.dataset.held === '1';
    else return;
    impRender();
  });
  const picker = $('#picker');
  $$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
  $('#impMap').onclick = e => {
    const el = e.target.closest('[data-map]');
    if (!el) return;
    const sh = cur(), k = el.dataset.map;
    $('#pickHeading').textContent = label(col(k));
    $('#options').innerHTML = Array.from({length: sh.nc + 1}, (_, i) => `<button value="${i ? i - 1 : ''}" aria-pressed="${i ? sh.map[k] === i - 1 : sh.map[k] == null}"><span>${i ? esc(colName(sh, i - 1)) : 'Not in this file'}</span></button>`).join('');
    $('#options').onclick = event => {
      const option = event.target.closest('button');
      if (!option) return;
      picker.close();
      el.value = option.value;
      el.dispatchEvent(new Event('change', {bubbles:true}));
      $('#im-' + k).focus();
    };
    picker.showModal();
    $('#options [aria-pressed=true]')?.focus();
  };
  imp.addEventListener('change', e => {
    const el = e.target, k = el.dataset.map, sh = cur();
    if (!sh) return;
    if (k) {
      const c = el.value === '' ? null : +el.value;
      for (const o of Object.keys(sh.map)) if (o === k || sh.map[o] === c) { delete sh.map[o]; delete sh.conf[o]; }
      if (c != null) { sh.map[k] = c; sh.conf[k] = 'u'; }
      if (k === 'stock') guessHeld();
    } else if (el.id === 'impDup') X.dedupe = el.checked;
    else if (el.id === 'impCarry') X.carry = el.checked;
    else return;
    impRender();
  });
  $('#impHdr').addEventListener('step', e => { const sh = cur(); if (sh) { analyze(sh, e.detail); guessHeld(); impRender(); } });

  $('#impGo').addEventListener('click', () => {
    const out = X.out, sh = cur();
    if (!sh || !out.length) return;
    const snap = { rows: S.rows, on: { ...S.on } }, rep = X.mode === 'replace';
    S.rows = rep ? out.slice() : S.rows.concat(out);
    const by = new Map();
    for (const r of S.rows) {
      const n = norm(r.name);
      if (!by.has(n)) by.set(n, {});
      for (const f of ['cls', 'bud']) if (!by.get(n)[f] && txt(r[f])) by.get(n)[f] = r[f];
    }
    for (const r of out) for (const f of ['cls', 'bud']) if (!txt(r[f])) r[f] = by.get(norm(r.name))[f] || '';
    for (const k of ['idn', 'idv', 'cls', 'bud']) if (out.some(r => txt(r[k]))) S.on[k] = true;
    sort.k = null;
    find.value = '';
    save();
    render();
    imp.close();
    X.sheets = [];
    X.out = [];
    const tr = trOf(out[0].id);
    if (tr) tr.scrollIntoView({ block: 'center' });
    flash(out.slice(0, 80).map(r => r.id));
    toast(`${rep ? 'Replaced the ledger with' : 'Imported'} ${out.length} ${plural(out.length, 'row')} from “${sh.name}”`, 'Undo', () => { S.rows = snap.rows; S.on = snap.on; save(); render(); });
  });

  $('#tplBtn').addEventListener('click', () => {
    if (noXLSX()) return;
    const ex = (price, stock, used) => ['', '', 'Amoxicillin 500 mg caps', 'Antibiotic', 'Essential', price, stock, used];
    const ws = XLSX.utils.aoa_to_sheet([COLS.map(c => label(c)), ex(0.12, 2400, 860), ex(0.14, 1200, 300)]);
    ws['!cols'] = COLS.map(c => ({ wch: c.k === 'name' ? 34 : c.num ? 12 : 16 }));
    const how = XLSX.utils.aoa_to_sheet([
      'Materia import template',
      '',
      '1. Fill the "Ledger" sheet: one row per price. Repeat the name for every price you hold of the same item.',
      '2. Replace the two example rows with your own records.',
      `3. ${COLS.filter(c => c.opt).map(label).join(', ')} are optional — leave them empty or delete those columns.`,
      '4. Column order and extra columns do not matter. Headers are matched by name (English or Arabic).',
      '5. In Materia press Import, choose this file, review the sheet, the column matches and the preview, then import.'
    ].map(t => [t]));
    how['!cols'] = [{ wch: 110 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Ledger');
    XLSX.utils.book_append_sheet(wb, how, 'How to');
    XLSX.writeFile(wb, 'materia-template.xlsx');
  });

  const books = $('#books'), note = $('#bookNote');
  $('#ledgers').onclick = () => {
    note.textContent = '';
    books.showModal();
    try {
      const ids = [ROOT, ...Object.keys(localStorage).filter(k => /^materia\.v1\.[a-z0-9]+$/.test(k)).sort()];
      $('#bookList').innerHTML = ids.map(id => {
        const d = id === KEY ? S : JSON.parse(localStorage.getItem(id)) || DEF;
        return `<button data-book="${id}" aria-pressed="${id === KEY}"><span dir="auto">${esc(txt(d.title) || 'Untitled ledger')}</span><small>${d.rows.length} ${plural(d.rows.length,'row')}</small></button>`;
      }).join('');
    } catch { note.textContent = 'Could not read browser storage.'; }
  };
  function switchBook(id, data) {
    if (!flush()) { note.textContent = 'Changes not saved. Back up this ledger first.'; return; }
    try {
      if (data) localStorage.setItem(id, JSON.stringify(data));
      if (id !== ROOT && !localStorage.getItem(id)) throw Error();
      localStorage.setItem(LAST, id);
    } catch { note.textContent = 'Could not save. Check available browser storage.'; return; }
    books.close();
    if (id === KEY) return;
    KEY = id;
    Object.assign(S, load());
    past.length = future.length = 0;
    editing = null;
    checkpoint = JSON.stringify(S);
    historyButtons();
    $('#toast').classList.remove('open');
    X.sheets = []; X.out = []; X.mode = 'append';
    sort.k = null;
    jump = -1;
    find.value = qName.value = '';
    qNums.forEach(el => { el.value = ''; });
    setStep(qCopies, 1);
    $('#title').value = S.title;
    docTitle(); render(); hint();
    $('#grid').scrollTo(0, 0);
    qName.focus();
  }
  $('#bookList').onclick = e => {
    const b = e.target.closest('[data-book]');
    if (b) switchBook(b.dataset.book);
  };
  $('#newBook').onsubmit = e => {
    e.preventDefault();
    const title = txt($('#bookName').value);
    if (!title) { note.textContent = 'Enter a title for the new ledger.'; $('#bookName').focus(); return; }
    switchBook(ROOT + '.' + uid(), { ...($('#reuse').checked ? S : DEF), title, rows: [] });
    if (!books.open) e.target.reset();
  };
  $('#backup').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify({materia:1, ledger:S})], {type:'application/json'}));
    link.download = (txt(S.title) || 'Materia') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
  $('#restore').onclick = () => $('#restoreFile').click();
  $('#restoreFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      const {materia, ledger:d} = JSON.parse(await file.text());
      if (materia !== 1 || !Array.isArray(d.rows) || typeof d.title !== 'string') throw Error();
      const rows = d.rows.map(r => {
        if (!r || typeof r.name !== 'string') throw Error();
        return blank(Object.fromEntries(COLS.map(({k}) => [k, String(r[k] ?? '')])));
      });
      const labels = Object.fromEntries(ALL.map(({k}) => [k, String(d.labels?.[k] ?? '')]));
      const shown = legacyOn(d);
      const p = d.print;
      if (!['page','run','none'].includes(p.mode) || !Number.isInteger(p.per) || p.per < 5 || p.per > 200) throw Error();
      const print = {per:p.per, mode:p.mode, sum:p.sum.filter(k => col(k)?.num)};
      if (books.open) switchBook(ROOT + '.' + uid(), {title:(txt(d.title) || 'Untitled ledger') + ' (restored)', rows, labels, print, held:!!d.held, on:Object.fromEntries(Object.keys(DEF.on).map(k => [k, !!shown[k]]))});
    } catch { note.textContent = 'Choose a valid Materia JSON backup.'; }
  };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  render();
  hint();
  if (!matchMedia('(pointer: coarse)').matches) qName.focus();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
