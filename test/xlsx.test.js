import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readXLSX } from '../src/core/xlsx.js';
import { toTable, guessRoles, tableToSpec, formatDate } from '../src/core/io.js';
import { createStream, metrics } from '../src/core/index.js';

for (const [file, sheets] of [['sablon', ['Bağlantılar', 'Düğümler', 'Açıklama']], ['template', ['Links', 'Nodes', 'Notes']]]) test(`${file}.xlsx okunur ve akışa dönüşür`, async () => {
  const S = await readXLSX(readFileSync(new URL(`../sablonlar/${file}.xlsx`, import.meta.url)));
  assert.deepEqual(S.map((s) => s.name), sheets);
  const [links, nodes] = S.map((s) => toTable(s.rows));
  assert.deepEqual(links.rows[0].slice(2), ['2020-01-15', '2021-06-30', '1']);
  assert.equal(links.rows[1][3], '');
  const { spec, warnings } = tableToSpec(links, guessRoles(links), { bipartite: true, nodeTab: nodes, nodeRoles: guessRoles(nodes, 'nodes') });
  assert.deepEqual(warnings, []);
  assert.deepEqual(spec.T.map(formatDate), ['2020-01-01', '2022-12-31']);
  const G = createStream(spec);
  assert.equal(G.side.get('Bora'), 'top'); assert.equal(G.V.length, 4); assert.ok(metrics(G).m > 0);
});
test('Excel olmayan dosya anlaşılır hata verir', async () => { await assert.rejects(readXLSX(new TextEncoder().encode('a,b,1,2')), /okunamadı/); });
