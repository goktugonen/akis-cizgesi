// Çekirdeğin akıtarak okuması, tabloyu bir bütün olarak okuyan JavaScript okuyucusuyla aynı akışı vermeli.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core/index.js';
import { splitTable, tablesToSpec } from '../src/core/io.js';
import { E, sameStream } from './engine.test.js';

const N = Number(process.env.SEEDS || 200) * 5;
function rng(a) { return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Rastgele tablolar: tarih ya da sayı, dönemler, boş ve bozuk hücreler, tırnaklar, açıklama satırları, CRLF. */
function randomTables(seed) {
  const r = rng(seed * 104729), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = (x) => x[int(0, x.length - 1)];
  const delim = pick([',', ';', '\t']), dated = r() < 0.4, nl = pick(['\n', '\r\n']), mess = r() < 0.5;
  const dates = [() => `20${int(10, 24)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`, () => `${int(1, 28)}.${int(1, 12)}.20${int(10, 24)}`, () => `2015-0${int(1, 9)}`, () => `2016/3/${int(1, 31)} ${int(0, 23)}:${int(10, 59)}`, () => `2016-02-${int(27, 31)}T0${int(0, 9)}:30:${int(10, 59)}.5Z`];
  const num = () => pick([`${int(0, 20)}`, `${int(0, 20)}.5`, ...(delim === ',' ? [] : [`${int(0, 9)},25`]), `${int(1, 9)}e0`, `-${int(0, 3)}`]);
  const time = () => (mess && r() < 0.06 ? pick(['', 'NA', '-', 'null', 'yok', '2020-13-01', '1.2.3']) : dated ? pick(dates)() : num());
  const names = ['ali', 'Ayşe', 'x y', 'q"r', `a${delim}b`, 'çok "iyi"', 'm\nn', 'z'], esc = (x) => (/["\n]/.test(x) || x.includes(delim) ? `"${x.replace(/"/g, '""')}"` : r() < 0.1 ? ` "${x}" ` : x);
  const bipartite = r() < 0.35, side = (i) => (bipartite && r() < 0.97 ? names.filter((_, k) => k % 2 === i) : names);
  const make = (header, rows) => { const out = [header.join(delim)]; for (const x of rows) { if (mess && r() < 0.08) out.push(pick(['', '   ', '# açıklama', '%x'])); out.push(x.map(esc).join(delim)); } return out.join(nl) + (r() < 0.5 ? nl : ''); };
  const tables = [], raw = [], add = (kind, header, rows, roles) => { const text = make(header, rows), tab = splitTable(text); if (!tab.header) tab.header = tab.rows.shift(); tab.delim = delim; tables.push({ name: kind, kind, tab, roles }); raw.push({ kind, roles, delim, header: true, text }); };
  const period = r() < 0.25;
  if (period || r() < 0.2) add('time', period ? ['id', 'start', 'end'] : ['start', 'end'], Array.from({ length: int(1, 3) }, (_, i) => { let a = int(0, 10), b = a + int(0, 8); return [...(period ? [`D${i}`] : []), dated ? `201${a % 10}-01-01` : `${a}`, dated ? `202${b % 10}-01-01` : `${b}`]; }), period ? { id: 0, b: 1, e: 2 } : { b: 0, e: 1 });
  const when = () => (period && r() < 0.5 ? `D${int(0, 3)}` : time()), shape = pick(['be', 'be', 'be', 'b', 't', '-']), tr = { be: { b: 2, e: 3 }, b: { b: 2 }, t: { t: 2 }, '-': {} }[shape];
  const weighted = r() < 0.4, w = () => (mess && r() < 0.05 ? pick(['', 'ağır']) : pick(['1', '2', '0.5', '3'])), wide = Object.keys(tr).length;
  if (r() < 0.5) {
    const roles = { id: 0 }, head = ['id'], cells = [() => (mess && r() < 0.05 ? '' : pick(names))];
    const col = (k, f) => { roles[k] = head.length; head.push(k); cells.push(f); };
    if (r() < 0.5) { col('b', time); col('e', time); }
    if (head.length < 2 || r() < 0.6) col('side', () => pick(['top', 'alt', 'Üst', 'bottom', '1', '', 'T']));
    if (r() < 0.4) col('group', () => pick(['g1', 'g2', '']));
    if (r() < 0.3) col('label', () => pick(['bir', '']));
    if (r() < 0.2) col('w', w);
    add('nodes', head, Array.from({ length: int(1, 8) }, () => cells.map((f) => f())), roles);
  }
  for (let k = r() < 0.2 ? 2 : 1; k--;) add('links', ['u', 'v', ...Object.keys(tr), ...(weighted ? ['w'] : [])], Array.from({ length: int(1, 14) }, () => [mess && r() < 0.04 ? '' : pick(side(0)), pick(side(1)), ...Object.keys(tr).map(when), ...(weighted ? [w()] : [])]), { u: 0, v: 1, ...tr, ...(weighted ? { w: 2 + wide } : {}) });
  const o = { bipartite, directed: r() < 0.3, discrete: r() < 0.4, ...(r() < 0.2 ? { T: dated ? ['2012-01-01', '2018-06-01'] : [2, 12] } : {}), ...(r() < 0.2 ? { duration: 2 } : {}) };
  return { tables, raw, o, cut: () => int(1, 60) };
}

describe('Akıtarak okuma', { skip: !E }, () => {
  test(`${N} rastgele tablo takımında bütün okumayla aynı akış`, () => {
    const fails = [];
    let good = 0;
    for (let seed = 1; seed <= N; seed++) {
      if (process.env.SEED && +process.env.SEED !== seed) continue;
      const { tables, raw, o, cut } = randomTables(seed);
      let js, rs, e1, e2;
      try { js = tablesToSpec(tables, o); C.createStream(js.spec); } catch (e) { e1 = e; }
      try {
        E.call('open', o);
        for (const { text, ...t } of raw) { const u8 = new TextEncoder().encode(text); E.call('table', { ...t, size: u8.length }); for (let i = 0; i < u8.length;) { const k = cut(); E.feed(u8.subarray(i, i + k)); i += k; } }
        rs = E.call('close', {});
      } catch (e) { e2 = e; }
      try {
        assert.equal(!!e2, !!e1, `Rust ${e2?.message || 'okudu'}, JS ${e1?.message || 'okudu'}`);
        if (e1) continue;
        const spec = E.call('spec', {});
        sameStream(spec, js.spec, 'akış');
        const marks = (s) => s.nodes.map((n) => [n.id, n.side || '', n.group || '', n.label || ''].join('|')).sort();
        assert.deepEqual(marks(spec), marks(js.spec));
        assert.equal(rs.report.timeFormat, js.spec.timeFormat);
        assert.deepEqual(rs.report.warnings, js.warnings);
        good++;
      } catch (e) { fails.push(`#${seed} ${e.message}\n${JSON.stringify(o)}\n${raw.map((x) => `${JSON.stringify(x.roles)}\n${x.text}`).join('\n')}`); }
    }
    assert.ok(!fails.length, `${fails.length} uyuşmazlık\n${fails.slice(0, Number(process.env.SHOW || 3)).join('\n---\n')}`);
    if (!process.env.SEED) assert.ok(good > N / 3, `yalnız ${good} geçerli takım`);
  });
});
