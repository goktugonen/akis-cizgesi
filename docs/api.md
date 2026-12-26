# Hesap çekirdeği arabirimi

Bütün işlevler `src/core/index.js` dosyasından ES modülü olarak dışa aktarılır, saf JavaScript'tir ve bağımlılığı yoktur. Aynı dosya hem tarayıcıda hem Node 20+ üzerinde çalışır.

## Akış nesnesi

```js
import { createStream, metrics } from '../src/core/index.js';

const S = createStream({
  T: [0, 10],            // ya da ayrık aralık listesi [[0,4],[6,10]]
  discrete: false,       // true: zaman ℕ aralığıdır, [b,e] boyu e-b+1
  directed: false,       // true: links u→v yönlüdür, döngü (u=v) olabilir
  bipartite: false,      // true: her düğümün side alanı 'top' ya da 'bottom'
  nodes: [{ id: 'a', times: [[0, 10]], side: undefined }],   // times yoksa: hep mevcut
  links: [{ u: 'a', v: 'b', times: [[1, 3], [7, 8]], weight: 1 }],
});
```

Zamanlar kapalı aralıktır. `[t,t]` anlık bağlantıdır: sürekli zamanda ölçüsü 0, ayrık zamanda 1'dir. `links[].times` içindeki bir aralık `[b, e, w]` ya da `[b, e, w0, w1]` (doğrusal değişen ağırlık) olabilir. Aynı bağlantının üst üste binen aralıkları birleşir, ağırlıkları toplanır. Bağlantı aralıkları iki ucunun mevcut olduğu zamana kırpılır (`strict: true` verilirse hata olur).

## İşlevler

Aşağıda `S` akış, `C` küme, `t` zaman, `u v w` düğüm kimliği (dizgi) demektir. Küme: `{ a: [[1,4],[5,8]], b: [[5,9]] }`.

| İşlev | Döndürdüğü |
|---|---|
| `metrics(S)` | `{cov,n,m,k,l,uniformity,compactness,density,dV,dT,dS,dSExp,ccV,ccT,ccS,tr,sizeT,sizeW,sizeE,isLinkStream,isGraphEquivalent}` |
| `nodeMetrics(S)` | `Map(id → {n, presence, density, degree, expDegree, cc, ccMeanPresent, ccMeanAll})` |
| `pairMetrics(S,u,v)` | `{m, presence, density, uniformity}` |
| `instant(S,t)` | `{nodes, links, k, l, d, dExp, density, cc, ccMeanPresent, ccMeanAll, degree:Map, ccv:Map}` (`cc` = tr(G_t)) |
| `subStream(S,{nodes,time:[a,b],cluster})` | akış; `time` T'yi de daraltır, `nodes` V'yi de daraltır |
| `intersect(S,S2)`, `union(S,S2)` | akış |
| `isClique(S,C)`, `maximalCliques(S)` | mantıksal; `[{nodes:[...],b,e}]` (en az iki düğümlü, en büyük kompakt klikler; iki parçalı akışta iki parçalı klikler) |
| `clusterDegrees(S,C)` | `{internal,external,avg,nodes:Map(id→{int,ext})}` = d(C), d̄(C), d_C, d_C(v), d̄_C(v) |
| `familyDensities(S,{A:C1,B:C2})` | `{intra, inter}` |
| `externalDensity(S,C)` | sayı |
| `quotientStream(S,F)`, `lineStream(S)`, `reachabilityStream(S)`, `deltaStream(S,D,{weighted})`, `thresholdStream(S,tau,{nodeTau})`, `undirectedView(S)` | akış (çizgi akışında düğüm kimliği `u–v`) |
| `coreNumbers(S)` | `[{id, core, b, e}]`; `kCore(S,k)` ve `kShell(S,k)` küme döndürür |
| `weakComponents(S)` | küme listesi |
| `strongComponents(S)` | `[{nodes,b,e,openLeft,openRight}]` |
| `isWeaklyConnected(S)`, `isStronglyConnected(S)` | mantıksal |
| `foremostPath/shortestPath/fastestPath/shortestFastestPath/fastestShortestPath(S,[α,u],[ω,v],{gamma,nodeDelay})` | `null` ya da `{hops:[{t,u,v}],length,duration,start,arrival,timeToReach}` |
| `pathSummary(S)` | `{distance, latency (iç içe Map, erişilemeyen Infinity), diameter, lapse, floodTime}` |
| `reachable(S,[α,u])` | `[{id,b,e}]` = R(r); `cascade(S,[α,u])` akış döndürür |
| `closeness(S,v,t,{cost:'distance'\|'time',gamma})` | sayı |
| `betweenness(S,X)` | sayı; `X` bir küme. `betweennessAt(S,t,v)`, `betweennessNode(S,v)`, `betweennessTime(S,t)` kısayolları |
| `weightedMetrics(S)` | `{wMin,wMax,wMean,densityMaxPresent,densityMaxPossible,densityCertainty,tr:{product,mean,geometric,max,min}}` |
| `weightedNode(S)` | `Map(id → {strength, ccBarrat, cc:{product,mean,geometric,max,min}})` |
| `bipartiteMetrics(S)` | `{nTop,nBottom,dTop,dBottom,density,tr}`; `bipartiteTr5(S)` sayı |
| `jaccardPairs(S,'top'\|'bottom')` | `[{u,v,jaccard,common}]` |
| `jaccard(S,u,v)`, `jaccardAt(S,t,u,v)`, `bipartiteNode(S)` | sayı; `Map(id → {ccJaccard, redundancy})`; `ccStar(S)` `Map(id → sayı)` |
| `directedMetrics(S)` | `{density, loops, symmetric, trCyclic, trTransitive}` |
| `directedNode(S)` | `Map(id → {dOut,dIn,sOut,sIn,ccOut,ccIn,ccCyclic,ccTransitive})` |
| `inducedGraph(S)` | `{nodes:[{id,weight,presence}], links:[{u,v,weight,presence}]}` |
| `projection(S,side,{weighted})` | akış; `side` `'top'` ya da `'bottom'`, `weighted` `PROJECTION_WEIGHTS` listesinden biri |
| `pathTree(S,[α,u],kind)` | `{stream, reached, covered}`; `kind` `'foremost'`, `'shortest'` ya da `'fastest'` |
| `isTree(S,[α,u])` | mantıksal |
| `nodeWeightMetrics(S)` | `{wMin,wMax,wMean,node:Map(id → {mean,meanPresent,wMin,wMax})}` |
| `weightedSeries(S)` | `[{b,e,strength,weight,tr,nodeWeight}]` |
| `thresholdCurve(S)` | `[{tau,m,density,degree,tr,pairs}]` |

Tablo okuma işlevleri `src/core/io.js` dosyasındadır: `classify(tables)` türleri ve sütunları bulur, `tablesToSpec(tables, {bipartite,directed,discrete,T})` akış tanımını verir, `specToCSV(spec)` tabloları ve kodlarını geri yazar.

Yönlü akışta yön kullanmayan ölçüler yönsüz görünüm üzerinden hesaplanır; yollar okları izler. Paydası sıfır olan oranlar makaledeki gibi 0'dır.
