import test from 'node:test';
import assert from 'node:assert/strict';
import { splitTable, guessRoles, tableToSpec, parseTime, formatDate, specToCSV } from '../src/core/io.js';
import { createStream, metrics, toSpec, reachabilityStream, strongComponents } from '../src/core/index.js';
import { OPS } from '../src/core/ops.js';

test('Türkçe başlıklı, tarihli, iki parçalı tablo; boş bitiş sürüyor demek', () => {
  const t = splitTable('Kişi;Proje;İlk tarih;Son tarih\nA;"X;1";2001-01-01;\nB;"X;1";2003-01-01;2004-01-01\nA;Y;01.06.2002;2005-01-01\n');
  assert.equal(t.delim, ';');
  const r = guessRoles(t);
  assert.deepEqual(r, { u: 0, v: 1, b: 2, e: 3 });
  const { spec, warnings } = tableToSpec(t, r, { bipartite: true });
  assert.equal(spec.timeFormat, 'date'); assert.deepEqual(warnings, []);
  assert.equal(formatDate(spec.links[0].times[0][1]), '2005-01-01');
  assert.equal(formatDate(spec.links.find((l) => l.v === 'Y').times[0][0]), '2002-06-01');
  assert.equal(createStream(spec).side.get('A'), 'top');
});
test('başlıksız biçimler', () => {
  assert.deepEqual(guessRoles(splitTable('1 a b\n2 b c\n')), { t: 0, u: 1, v: 2 });
  assert.deepEqual(guessRoles(splitTable('1 3 a b\n2 5 b c\n')), { b: 0, e: 1, u: 2, v: 3 });
  assert.deepEqual(guessRoles(splitTable('a,b,1,3\nb,c,2,5\n')), { u: 0, v: 1, b: 2, e: 3 });
});
test('bozuk satırlar atlanır ve bildirilir', () => {
  const t = splitTable('source,target,start,end\na,b,1,3\na,b,5,2\na,b,x,9\n');
  const r = tableToSpec(t, guessRoles(t));
  assert.equal(r.skipped.length, 2); assert.equal(r.skipped[0].line, 3);
});
test('tarih doğrulama', () => { assert.throws(() => parseTime('2001-02-30')); assert.equal(formatDate(parseTime('1995-07-04').v), '1995-07-04'); });
test('toSpec gidiş-dönüşü açık uçları ve ağırlığı korur', () => {
  const S = createStream({ T: [0, 10], nodes: [...'abc'], links: [{ u: 'a', v: 'b', times: [[0, 5, 2], [5, 9, 1, 4]] }, { u: 'b', v: 'c', times: [[2, 5]] }] });
  assert.deepEqual(toSpec(createStream(toSpec(S))), toSpec(S));
  const R = reachabilityStream(S);
  assert.deepEqual(strongComponents(createStream(toSpec(R))), strongComponents(R));
  assert.match(specToCSV(toSpec(S)).links, /a,b,0,5,2/);
});
test('işçi işlemleri uçtan uca', () => {
  const S = createStream({ T: [0, 10], bipartite: true, nodes: [], links: [{ u: 'A', v: 'x', times: [[0, 5]] }, { u: 'B', v: 'x', times: [[3, 9]] }] });
  assert.equal(OPS.overview(S).links.length, 2);
  const P = createStream(OPS.transform(S, null, { kind: 'top', args: { weighted: true } }));
  assert.equal(metrics(P).sizeE, 2);
});
