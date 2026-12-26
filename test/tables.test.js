// Tablo sözlüğü: her tablo türü tanınmalı ve bütün birleşimler akışa dönüşmeli.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitTable, classify, tablesToSpec, tableCode, codeName, kindFromName, specToCSV, parseTime } from '../src/core/io.js';
import { createStream, metrics, toSpec, instant, projection, weightedNode } from '../src/core/index.js';
import { OPS } from '../src/core/ops.js';

const CODES = ['NT', 'ET', 'TT', 'WT', 'TNT', 'TET', 'WNT', 'WET', 'WTNT', 'WTET'];
const file = (c, name = c) => ({ name, tab: splitTable(readFileSync(new URL(`../examples/tablolar/${c}.csv`, import.meta.url), 'utf8')) });
const csv = (name, text) => ({ name, tab: splitTable(text) });
const spec = (tables, o) => tablesToSpec(classify(tables), o);
const day = (s) => parseTime(s).v;

test('sözlükteki on tür hem adından hem sütunlarından tanınır', () => {
  for (const c of CODES) assert.equal(tableCode(classify([file(c), file('ET')])[0]), c, c);
  // Ad ipucu vermiyorsa: TT ve WT dışındakiler sütunlardan bulunur; ağırlık tablosu WTET ile aynı biçimdedir.
  for (const c of CODES) assert.equal(tableCode(classify([file(c, 'veri'), file('ET')])[0]), c === 'WT' ? 'WTET' : c, c);
  assert.equal(codeName('BDWTET'), 'BipartiteDirectedWeightedTemporalEdgeTable'); assert.equal(codeName('NT'), 'NodeTable');
});
test('adlar', () => {
  const k = (n) => kindFromName(n);
  assert.deepEqual(k('DWTET'), { kind: 'links', directed: true }); assert.deepEqual(k('veri-BTET'), { kind: 'links', bipartite: true });
  for (const [n, kind] of [['WeightedTemporalNodeTable', 'nodes'], ['TemporalEdgeTable', 'links'], ['TimeTable', 'time'], ['WeightTable', 'weights'], ['Bağlantılar', 'links'], ['Düğümler', 'nodes'], ['Zaman', 'time'], ['Dönemler', 'time'], ['Ağırlıklar', 'weights'], ['Links', 'links'], ['Nodes', 'nodes']]) assert.equal(k(n)?.kind, kind, n);
  assert.equal(k('DirectedEdgeTable').directed, true); assert.equal(k('UndirectedEdgeTable').directed, false);
  for (const n of ['Notlar', 'liste', 'internet', 'kurgusal-okul-temasi', 'Sheet1']) assert.equal(k(n), null, n);
});

describe('bütün birleşimler', () => {
  for (const edge of ['ET', 'WET', 'TET', 'WTET']) for (const node of [null, 'NT', 'WNT', 'TNT', 'WTNT']) test([edge, node].filter(Boolean).join(' + '), () => {
    for (const extra of [[], ['TT'], ['WT'], ['TT', 'WT']]) for (const directed of [false, true]) for (const bipartite of [false, true]) for (const discrete of [false, true]) {
      const { spec: x, skipped } = spec([file(edge), ...(node ? [file(node)] : []), ...extra.map((e) => file(e))], { directed, bipartite, discrete }), where = `${extra} ${directed} ${bipartite} ${discrete}`;
      assert.equal(skipped.length, 0, where);
      const S = createStream(x), r = OPS.overview(S);
      assert.equal(S.directed, directed); assert.equal(S.bipartite, bipartite); assert.equal(S.discrete, discrete);
      assert.equal(S.weighted, edge.includes('W') || extra.includes('WT'), where); assert.equal(S.nodeWeighted, !!node?.includes('W'), where);
      assert.equal(!!r.bipartite, bipartite); assert.equal(!!r.directed, directed); assert.ok(r.metrics.density > 0 && r.metrics.m > 0, where);
      if (!edge.includes('T') && !extra.length && !node?.includes('T')) assert.ok(r.metrics.isGraphEquivalent, where);
      if (extra.includes('TT')) assert.deepEqual(S.T.map((t) => [t.b, t.e - (discrete ? 1 : 0)]), [[day('2020-01-01'), day('2022-12-31')]]);
      assert.deepEqual(toSpec(createStream(toSpec(S))), toSpec(S));
      if (bipartite) assert.ok(projection(S, 'top', { weighted: 'newman' }).V.length === 3);
    }
  });
});

test('zamansız tablo bilinen çizge ölçülerini verir', () => {
  const { spec: x, isStatic } = spec([csv('ET', 'a,b\nb,c\na,c\nc,d\n')]), S = createStream(x), m = metrics(S);
  assert.ok(isStatic); assert.equal(m.n, 4); assert.equal(m.m, 4); assert.ok(Math.abs(m.density - 4 / 6) < 1e-12); assert.ok(Math.abs(m.tr - 3 / 5) < 1e-12);
  const w = createStream(spec([csv('WET', 'source,target,weight\na,b,2\nb,c,3\n')]).spec);
  assert.equal(weightedNode(w).get('b').strength, 5);
});
test('ayrı ağırlık tablosu yalnız yazıldığı zamanı değiştirir', () => {
  const T = [csv('TET', 'source,target,start,end\na,b,0,10\nb,c,2,6\n'), csv('WT', 'source,target,start,end,weight\nb,a,4,8,5\nx,y,,,2\n')];
  const { spec: x, warnings } = spec(T), S = createStream(x), at = (t) => instant(S, t).links.find((l) => l.u === 'a').weight;
  assert.deepEqual([at(3.9), at(4), at(8), at(8.1)], [1, 5, 5, 1]); assert.equal(metrics(S).sizeE, 14); assert.match(warnings[0], /1 kayıt/);
  const N = createStream(spec([T[0], csv('Weights', 'id,start,end,weight\na,0,5,3\n')]).spec);
  assert.deepEqual([1, 5, 6].map((t) => instant(N, t).nodeWeight.get('a')), [3, 3, 1]); assert.equal(instant(N, 1).nodeWeight.get('b'), 1);
});
test('zaman tablosu: gözlem pencereleri ve adlı dönemler', () => {
  const links = 'source,target,start,end\na,b,1,9\n';
  const S = createStream(spec([csv('TET', links), csv('TT', 'start,end\n0,4\n6,12\n')]).spec);
  assert.deepEqual(toSpec(S).T, [[0, 4], [6, 12]]); assert.equal(metrics(S).sizeE, 6);
  const P = spec([csv('TET', 'source,target,time\na,b,Bahar\nb,c,Güz\n'), csv('Dönemler', 'id,start,end\nBahar,2020-02-01,2020-06-15\nGüz,2020-09-15,2021-01-15\n')]).spec;
  assert.deepEqual(P.T, [day('2020-02-01'), day('2021-01-15')]); assert.deepEqual(P.links[1].times, [[day('2020-09-15'), day('2021-01-15')]]);
});
test('yönlü iki parçalı veride oklar iki yöne gidebilir', () => {
  const t = [csv('BDTET', 'source,target,start,end\nm1,s1,0,2\ns1,m2,1,3\nm2,s2,2,4\n')], S = createStream(spec(t, { directed: true, bipartite: true }).spec);
  assert.deepEqual([...S.side].sort(), [['m1', 'top'], ['m2', 'top'], ['s1', 'bottom'], ['s2', 'bottom']]);
  assert.throws(() => spec(t, { bipartite: true }), /iki parçalı değil/);
  assert.throws(() => spec([csv('DTET', 'source,target,start,end\na,b,0,2\nb,c,1,3\nc,a,2,4\n')], { directed: true, bipartite: true }), /iki parçalı değil/);
});
test('Excel not sayfaları alınmaz, eksik bağlantı tablosu söylenir', () => {
  const xs = [{ ...file('TET', 'Bağlantılar'), file: 'a.xlsx' }, { ...file('NT', 'Açıklama'), file: 'a.xlsx' }];
  assert.deepEqual(classify(xs).map((t) => t.kind), ['links', 'skip']);
  assert.throws(() => spec([file('NT')]), /Bağlantı tablosu yok/);
  assert.deepEqual(classify([csv('liste', 'Ad,Etkinlik,Tarih\nAda,Konser,2020-01-01\nCem,Konser,2020-01-02\n')])[0].roles, { u: 0, v: 1, t: 2 });
});
test('dışa aktarılan üç tablo aynı akışı geri verir', () => {
  const o = { bipartite: true }, a = createStream(spec([file('WTET'), file('WTNT'), file('TT')], o).spec), c = specToCSV(toSpec(a));
  const b = createStream(spec([csv('ad-WTET', c.links), csv('ad-WTNT', c.nodes), csv('ad-TT', c.time)], o).spec);
  assert.deepEqual(toSpec(b), toSpec(a));
});

test('bağlantısı olmayan düğümün tarafı grubundan bulunur, bulunamazsa söylenir', () => {
  const links = { name: 'ET', tab: splitTable('kaynak,hedef\nAda,Proje 1\nBaran,Proje 2') };
  const run = (csv) => tablesToSpec(classify([links, { name: 'NT', tab: splitTable(csv) }]), { bipartite: true });
  const a = run('id,grup\nAda,kişi\nBaran,kişi\nCem,kişi\nProje 1,proje\nProje 3,proje'), side = (r, id) => r.spec.nodes.find((n) => n.id === id).side;
  assert.deepEqual([side(a, 'Cem'), side(a, 'Proje 3'), a.warnings.length], ['top', 'bottom', 0]);
  const b = run('id\nAda\nCem');
  assert.equal(side(b, 'Cem'), 'bottom'); assert.match(b.warnings[0], /taraf/);
});
