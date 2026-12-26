// Küçük DOM yardımcıları. Dışarıdan gelen her metin textContent ile yazılır.
export function h(tag, props, ...kids) {
  const el = tag.startsWith('svg:') ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k in el && !tag.startsWith('svg:') && k !== 'list' && k !== 'role') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
let lang = localStorage.getItem('aca-dil') || ((navigator.language || 'tr').startsWith('tr') ? 'tr' : 'en');
export const getLang = () => lang;
export const setLang = (l) => { lang = l; localStorage.setItem('aca-dil', l); document.documentElement.lang = l; };
export const L = (tr, en) => (lang === 'tr' ? tr : en);

const P = {
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  stream: 'M3 6h18M3 12h18M3 18h18M7 6v6M14 12v6', measures: 'M4 20V10M10 20V4M16 20v-7M21 20H3', structure: 'M12 5a2 2 0 1 0 0-.01M5 18a2 2 0 1 0 0-.01M19 18a2 2 0 1 0 0-.01M11 7l-5 9M13 7l5 9M7 18h10',
  paths: 'M5 19a2 2 0 1 0 0-.01M19 5a2 2 0 1 0 0-.01M7 19h7a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-6h7', clusters: 'M9 10a5 5 0 1 0 0-.01M15 14a5 5 0 1 0 0-.01', transform: 'M4 8h13l-3-3M20 16H7l3 3',
  play: 'M8 5v14l11-7Z', pause: 'M8 5v14M16 5v14', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8v.01',
  close: 'M6 6l12 12M18 6 6 18', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', chevron: 'M9 6l6 6-6 6', undo: 'M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-1', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z', upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4 4', check: 'M5 13l4 4L19 7',
};
export const icon = (n, size = 22) => h('svg:svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'icon', 'aria-hidden': 'true' }, h('svg:path', { d: P[n], fill: n === 'play' ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

export const button = (label, onClick, o = {}) => h('button', { class: `btn ${o.kind || ''}`, type: 'button', onClick, disabled: o.disabled, title: o.title, 'aria-label': o.title }, o.icon && icon(o.icon, 18), label);
export function segmented(items, value, onChange, label) {
  const el = h('div', { class: 'segmented', role: 'tablist', 'aria-label': label }), thumb = h('span', { class: 'thumb' });
  const bs = items.map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === value), onClick: () => { if (k === value) return; value = k; paint(); onChange(k); } }, t));
  const paint = () => { const i = items.findIndex(([k]) => k === value); thumb.style.width = `calc((100% - 4px) / ${items.length})`; thumb.style.transform = `translateX(${i * 100}%)`; bs.forEach((b, j) => b.setAttribute('aria-selected', String(i === j))); };
  paint();
  el.append(thumb, ...bs);
  return el;
}
export function toggle(label, value, onChange, note) {
  const inp = h('input', { type: 'checkbox', role: 'switch', checked: value, onChange: (e) => onChange(e.target.checked) });
  return h('label', { class: 'row' }, h('span', { class: 'row-text' }, label, note && h('small', null, note)), h('span', { class: 'switch' }, inp, h('i')));
}
export const field = (label, input, note) => h('label', { class: 'row' }, h('span', { class: 'row-text' }, label, note && h('small', null, note)), input);
export const input = (value, onChange, o = {}) => h('input', { class: 'input', type: 'text', value: value ?? '', autocomplete: 'off', spellcheck: false, ...o, onChange: (e) => onChange(e.target.value) });
export const select = (items, value, onChange) => { const s = h('select', { class: 'input', onChange: (e) => onChange(e.target.value) }, items.map(([k, t]) => h('option', { value: k }, t))); s.value = value; return s; };
export const group = (title, kids, foot) => h('section', { class: 'group' }, title && h('h3', null, title), h('div', { class: 'list' }, kids), foot && h('p', { class: 'foot' }, foot));
export const card = (title, ...kids) => h('section', { class: 'card' }, title && h('header', { class: 'card-head' }, ...(Array.isArray(title) ? title : [h('h3', null, title)])), ...kids);

export function sheet(title, body, actions = []) {
  const prev = document.activeElement;
  const close = () => { if (wrap.dataset.closing) return; wrap.dataset.closing = '1'; removeEventListener('keydown', key); setTimeout(() => { wrap.remove(); prev?.focus?.(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320); };
  const key = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { const f = [...panel.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled); const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus(); } }
  };
  const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'grabber' }), h('header', { class: 'sheet-head' }, h('button', { class: 'btn plain', type: 'button', onClick: close }, L('Kapat', 'Close')), h('h2', null, title), h('div', { class: 'sheet-actions' }, actions.map((a) => button(a.label, () => a.run(close), { kind: 'plain strong' })))),
    h('div', { class: 'sheet-body' }, body));
  const wrap = h('div', { class: 'scrim', onPointerdown: (e) => { if (e.target === wrap) close(); } }, panel);
  document.body.append(wrap);
  addEventListener('keydown', key);
  panel.querySelector('button')?.focus();
  return close;
}
export function toast(text, kind = '') {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const el = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, text);
  document.body.append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, kind === 'error' ? 6500 : 3200);
}
export function save(name, data, type = 'text/csv') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([type === 'text/csv' ? '\uFEFF' : '', data], { type: `${type};charset=utf-8` }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export const num = (x, d = 4) => {
  if (x === null || x === undefined || Number.isNaN(x)) return '–';
  if (x === Infinity) return '∞';
  if (typeof x === 'boolean') return x ? L('Evet', 'Yes') : L('Hayır', 'No');
  if (Number.isInteger(x)) return x.toLocaleString(lang);
  const a = Math.abs(x);
  return x.toLocaleString(lang, a >= 1000 ? { maximumFractionDigits: 1 } : a < 0.001 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: d });
};

/** Sıralanabilir, aranabilir tablo. cols: [{key,label,num,title,fmt}] */
export function table(cols, rows, { onRow, name = 'tablo', search = true, sort: s0 } = {}) {
  let sort = s0 || null, q = '', shown = 60;
  const body = h('tbody'), more = h('button', { class: 'btn plain more', type: 'button', onClick: () => { shown += 200; paint(); } }), head = h('tr');
  const val = (r, c) => (typeof c.get === 'function' ? c.get(r) : r[c.key]);
  const view = () => {
    let v = q ? rows.filter((r) => cols.some((c) => !c.num && String(val(r, c) ?? '').toLocaleLowerCase(lang).includes(q))) : rows;
    if (sort) { const c = cols.find((x) => x.key === sort.key), k = sort.dir; v = [...v].sort((a, b) => { const x = val(a, c), y = val(b, c); return k * (typeof x === 'number' && typeof y === 'number' ? (x === y ? 0 : x - y) : String(x ?? '').localeCompare(String(y ?? ''), lang, { numeric: true })); }); }
    return v;
  };
  const paint = () => {
    const v = view();
    head.replaceChildren(...cols.map((c) => h('th', { class: c.num ? 'num' : '', scope: 'col', 'aria-sort': sort?.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none' }, h('button', { type: 'button', title: c.title, onClick: () => { sort = sort?.key === c.key ? { key: c.key, dir: -sort.dir } : { key: c.key, dir: c.num ? -1 : 1 }; paint(); } }, c.label, sort?.key === c.key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''))));
    body.replaceChildren(...v.slice(0, shown).map((r) => h('tr', { class: onRow ? 'tap' : '', tabIndex: onRow ? 0 : -1, onClick: onRow && (() => onRow(r)), onKeydown: onRow && ((e) => { if (e.key === 'Enter') onRow(r); }) }, cols.map((c) => { const x = val(r, c); return h('td', { class: c.num ? 'num' : '' }, c.fmt ? c.fmt(x, r) : c.num ? num(x) : x ?? ''); }))));
    more.hidden = v.length <= shown;
    more.textContent = L(`Daha fazla göster (${num(v.length - shown)} satır daha)`, `Show more (${num(v.length - shown)} more rows)`);
  };
  paint();
  const csv = () => { const e = (x) => { const s = x === undefined || x === null ? '' : String(x); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; save(`${name}.csv`, [cols.map((c) => e(c.label)), ...view().map((r) => cols.map((c) => { const x = val(r, c); return e(!c.num && c.fmt ? c.fmt(x, r) : x); }))].map((r) => r.join(',')).join('\n')); };
  return h('div', { class: 'table-wrap' },
    h('div', { class: 'table-tools' }, search && rows.length > 8 ? h('div', { class: 'search' }, icon('search', 16), h('input', { type: 'search', placeholder: L('Ara', 'Search'), 'aria-label': L('Tabloda ara', 'Search table'), onInput: (e) => { q = e.target.value.toLocaleLowerCase(lang); paint(); } })) : h('span'), button('CSV', csv, { kind: 'plain', icon: 'down', title: L('Tabloyu CSV olarak indir', 'Download table as CSV') })),
    h('div', { class: 'table-scroll' }, h('table', null, h('thead', null, head), body)), more);
}
