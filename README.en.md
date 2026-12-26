<div align="center">

<a href="README.md"><img src="docs/gorseller/tr.svg" height="20" alt="Flag of Türkiye"> Türkçe</a>
&nbsp;&nbsp;|&nbsp;&nbsp;
<a href="README.en.md"><img src="docs/gorseller/en.svg" height="20" alt="Flag of the United Kingdom"> <b>English</b></a>

# Stream Graph Analysis

**A browser tool for analysing networks that change over time, without cutting time into slices**

[![Checks](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml/badge.svg)](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml)
[![Version](https://img.shields.io/badge/version-0.2.0-0066d6)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-0066d6)](LICENSE)

[Quick start](#quick-start) · [Method](#learn-the-method-in-five-minutes) · [Prepare data](#prepare-your-data) · [Metrics and formulas](#metrics-and-formulas) · [Which measure](#which-measure-for-which-question) · [Documentation](#documentation) · [Citation](#citation)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/gorseller/en-akis-koyu.png">
  <img src="docs/gorseller/en-akis-acik.png" width="860" alt="Stream view: each row is a node, blue lines are the periods in which two nodes are linked">
</picture>

</div>

## Why stream graphs

Longitudinal network data is usually studied in one of two ways. Compressing all years into a single network loses the order and duration of relations. Splitting the data into time slices makes the result depend on the slice length.

In a stream graph, time is a dimension of the network. Density, degree, cliques and paths are defined directly over nodes and time. This tool computes the concepts of the two papers that established the approach: [Latapy, Viard and Magnien (2018)](https://doi.org/10.1007/s13278-018-0537-7), and [Latapy, Magnien and Viard (2021)](https://arxiv.org/abs/1906.04840), which adds weighted, bipartite and directed streams.

## Quick start

1. Download [`index.html`](index.html) and double-click it to open it in your browser. No installation or internet connection is needed.
2. Open one of the built-in examples and look around.
3. Fill in the [Excel template](sablonlar/template.xlsx), or drop your own `.xlsx` or `.csv` file onto the window. See [prepare your data](#prepare-your-data) for the rules.
4. Confirm the columns and the observation span on the screen that opens, then press **Import**.
5. Start with the **Measures** view; [this table](#which-measure-for-which-question) shows which measure answers which question.

Data is processed in the browser and never leaves your computer.

## Features

| View | Contents |
|---|---|
| **Stream** | Drawing of the stream, playback over time, the network at a chosen instant |
| **Measures** | Size, density, degree, clustering and transitivity, for the stream, instants, nodes and links |
| **Structure** | Maximal cliques, connected components, k-cores and k-shells |
| **Paths** | Foremost, shortest and fastest paths and path trees; distance, latency, closeness and betweenness |
| **Clusters** | Time-dependent clusters, density within and between clusters |
| **Transform** | Substream, projection, line stream, quotient stream, Δ-analysis, union, intersection |

- **Directed or undirected, weighted or unweighted, temporal or static, one-mode or bipartite:** every combination can be opened, and each kind has its own measures.
- **Projection buttons** turn a bipartite network into a [one-mode network](#from-a-bipartite-to-a-one-mode-network) with 15 choices of weight.
- **Every transformation returns a new stream**, and all measures work on it too.
- **Export:** tables as CSV, drawings as SVG, streams as JSON.
- **The interface** is available in English and Turkish, in light and dark mode, and also works on phones.

<table>
  <tr>
    <td width="72%"><img src="docs/gorseller/en-yollar.png" alt="Paths view: the foremost path between two nodes drawn over the stream"></td>
    <td width="28%" rowspan="2"><img src="docs/gorseller/en-telefon.png" alt="The tool on a phone"></td>
  </tr>
  <tr>
    <td><img src="docs/gorseller/en-zaman.png" alt="Number of links, degree, density and clustering over time in a projected network"></td>
  </tr>
</table>

<sub>The people and projects in the screenshots are fictional.</sub>

## Learn the method in five minutes

A **stream graph** is a network that also records when each relation starts and ends. Take three people observed for ten days. Filled squares are the time during which two people are linked:

```text
day         0  1  2  3  4  5  6  7  8  9  10
Ada–Baran   ■■■■■■■■■■■■■■■■■■·············   0–6
Baran–Cem   ············■■■■■■■■■■■■······   4–8
Ada–Cem     ···············■■■■■■·········   5–7
```

You can try this data yourself with [`ilk-ornek.csv`](examples/ilk-ornek.csv).

1. **Count time.** Ada–Baran are linked for 6 days, Baran–Cem for 4 and Ada–Cem for 2; 12 days in total.
2. **Number of links.** 12 / 10 = **1.2**. On a random day there are 1.2 links on average. A static network would just say “3 links”.
3. **Density.** Three pairs could have been linked for ten days: 12 / 30 = **0.4**. A static network would say 1, because everyone was linked at some point.
4. **Degree.** Baran's neighbourhoods last 6 + 4 = 10 days: 10 / 10 = **1**. Ada's degree is 0.8 and Cem's is 0.6.
5. **Clique.** All three are linked together only between 5 and 6. The group exists, but it lasted one day.
6. **Path.** Something leaving Ada on day 0 reaches Cem on day 4 through Baran. The direct link is shorter, but one has to wait until day 5. The order of time decides who can reach whom.

This is the core of the method: whatever you *count* in a static network, you measure here by its *duration*. If nodes and links never change, all measures equal the familiar network measures.

## Prepare your data

One row is one period of one relation. The easiest way is to download the [Excel template](sablonlar/template.xlsx) and replace the sample rows with your own. The tool opens `.xlsx`, `.csv`, `.tsv` and `.json` files directly; cells copied from Excel can also be added with **Paste table**.

### Table types

Each table has a short code. Only one edge table is required; add the others when you need them.

| Code | Table | Columns |
|---|---|---|
| **NT** | NodeTable: nodes | `id` |
| **ET** | EdgeTable: links | `source`, `target` |
| **TT** | TimeTable: observation span or named periods | `start`, `end` |
| **WT** | WeightTable: weights kept apart | `source`, `target`, `weight` |
| **TNT**, **TET** | Temporal node and edge tables | … and `start`, `end` |
| **WNT**, **WET** | Weighted node and edge tables | … and `weight` |
| **WTNT**, **WTET** | Weighted temporal node and edge tables | … and `start`, `end`, `weight` |

The code of an edge table starts with `D` for directed and `B` for bipartite networks: `BDWTET` is a bipartite, directed, weighted, temporal edge table. End a file or sheet name with the code (`sales-WTET.csv`) and the type is chosen automatically. All combinations, rules and sample files are in the [table glossary](docs/table-glossary.md).

### Link table (required)

| Column | Type | Required | Meaning |
|---|---|---|---|
| `source`, `kaynak` | Text | Yes | Name of the first node. The top node in a bipartite network |
| `target`, `hedef` | Text | Yes | Name of the second node. The bottom node in a bipartite network |
| `start`, `baslangic` | Date or number | No | When the link starts. Empty cell: since the start of observation. With no time column at all, links are taken to exist for the whole observation |
| `end`, `bitis` | Date or number | No | When the link ends. Empty cell: still ongoing. If the column is missing, links are instantaneous |
| `time`, `zaman` | Date or number | No | Instead of a start: a single time column for instantaneous events |
| `weight`, `agirlik` | Number | No | Strength, frequency or amount of the link |

The order of columns does not matter. If your names differ, map them by hand on the import screen. In Excel the table looks like this:

| | A | B | C | D |
|---|---|---|---|---|
| **1** | source | target | start | end |
| **2** | Aylin | Project 1 | 2020-01-15 | 2021-06-30 |
| **3** | Bora | Project 1 | 2020-03-01 | |
| **4** | Bora | Project 2 | 2021-09-01 | 2022-02-28 |

The same table as CSV:

```csv
source,target,start,end
Aylin,Project 1,2020-01-15,2021-06-30
Bora,Project 1,2020-03-01,
Bora,Project 2,2021-09-01,2022-02-28
```

### Node table (optional)

Add it when nodes are not present for the whole observation (they join later or leave), or when they belong to groups. In Excel it goes on a second sheet named `Nodes`; with CSV, drop both files together.

| Column | Type | Meaning |
|---|---|---|
| `id` | Text | Name of the node, spelled exactly as in the link table |
| `start`, `end` | Date or number | Period in which the node is present. Two rows for two separate periods |
| `weight` | Number | Weight of the node in that period: size, budget, seniority |
| `side` | `top` or `bottom` | Bipartite networks only |
| `group` | Text | Cluster name; loaded into the Clusters view |

### The kind of your network

| Kind | Example | How to choose it |
|---|---|---|
| Plain | Contacts between people | Default |
| Bipartite | People and projects, authors and papers, customers and products | Chosen automatically when the two columns share no name |
| Directed | Sender and receiver, citing and cited | Turn on “Directed” on import |
| Weighted | Amount, frequency, strength | Automatic when there is a weight column |

### Common mistakes

- **Wide tables.** A table with people in rows and years in columns is not read. Each period of a relation needs its own row.
- **Interrupted relations.** Write two rows for a link that ends and starts again; a single row counts the gap as linked.
- **Spelling.** `Bora` and `bora` are two different nodes.
- **Day and month order.** `05/01/2020` is read as 5 January. To avoid doubt, write `2020-01-05` or keep the cell as a date in Excel.
- **Years only.** `2020` is treated as a plain number, which works for calculations in years. Do not mix years and full dates in one column.
- **Observation span.** Ratios are divided by the length of the observation. If you observed longer than the first and last dates in the data, enter the span on the import screen.
- **Old formats.** `.xls` and password-protected files cannot be opened; save them again as `.xlsx`.

In a JSON file, `T` is the observation span, `nodes` lists nodes and `links` lists links with their `times`; `directed`, `bipartite`, `weighted` and `discrete` can be set to `true`. See the files in [`examples`](examples).

## Metrics and formulas

Measures fall into seven classes. In the tool, tap a measure to see its definition.

| Class | Question | Source |
|---|---|---|
| 1. Size and presence | How large is the network, how long are nodes present? | [1] |
| 2. Density | What share of possible links exists? | [1] |
| 3. Degree | Who is how connected? | [1] |
| 4. Clustering | Are neighbours linked to each other? | [1] |
| 5. Structure | Which groups, and when? | [1] |
| 6. Paths and centrality | Who reaches whom, and how fast? | [1] |
| 7. Extensions | What are the counterparts in weighted, bipartite and directed networks? | [2] |

<sub>[1] Latapy, Viard, Magnien (2018) · [2] Latapy, Magnien, Viard (2021)</sub>

### Notation

| Symbol | Meaning |
|---|---|
| $`T`$ | Observation span |
| $`V`$ | Nodes |
| $`W\subseteq T\times V`$ | Which node is present at which times |
| $`E\subseteq T\times V\otimes V`$ | Which two nodes are linked at which times |
| $`T_v`$, $`T_{uv}`$ | Times at which node $`v`$ is present and pair $`uv`$ is linked |
| $`V_t`$, $`E_t`$, $`G_t`$ | Nodes, links and network at time $`t`$ |
| $`N(v)`$ | Neighbourhood of $`v`$: pairs $`(t,u)`$ |
| $`\lvert X\rvert`$ | Size: duration for times, total duration for $`W`$ and $`E`$ |

### 1. Size and presence

| Measure | Formula | How to read it |
|---|---|---|
| Coverage | $`\mathrm{cov}(S)=\frac{\lvert W\rvert}{\lvert T\rvert\cdot\lvert V\rvert}`$ | 1 means every node is always present |
| Number of nodes | $`n=\frac{\lvert W\rvert}{\lvert T\rvert}`$ | Expected number of nodes at a random time; a node present half the time counts 0.5 |
| Number of links | $`m=\frac{\lvert E\rvert}{\lvert T\rvert}`$ | Expected number of links at a random time |
| Node duration | $`k=\frac{\lvert W\rvert}{\lvert V\rvert}`$ | Mean presence of a node |
| Link duration | $`l=\frac{\lvert E\rvert}{\lvert V\otimes V\rvert}`$ | Mean linked time of a pair of nodes |
| Uniformity | $`\frac{\sum_{uv}\lvert T_u\cap T_v\rvert}{\sum_{uv}\lvert T_u\cup T_v\rvert}`$ | How far node presence times overlap |
| Compactness | $`c=\frac{\lvert W\rvert}{\lvert T'\rvert\cdot\lvert V'\rvert}`$ | 1 means all are present over one same interval. $`T'`$, $`V'`$: smallest interval and node set enclosing $`W`$ |

### 2. Density

| Measure | Formula | How to read it |
|---|---|---|
| Density | $`\delta(S)=\frac{\sum_{uv}\lvert T_{uv}\rvert}{\sum_{uv}\lvert T_u\cap T_v\rvert}`$ | Probability that two nodes present at the same time are linked |
| Node density | $`\delta(v)=\frac{\sum_{u}\lvert T_{uv}\rvert}{\sum_{u\neq v}\lvert T_u\cap T_v\rvert}`$ | Probability that $`v`$ is linked to a random other node present with it |
| Pair density | $`\delta(uv)=\frac{\lvert T_{uv}\rvert}{\lvert T_u\cap T_v\rvert}`$ | Share of their common time during which two nodes are linked |
| Density at a time | $`\delta(t)=\frac{\lvert E_t\rvert}{\lvert V_t\otimes V_t\rvert}`$ | Usual density of the network at time $`t`$ |

### 3. Degree

| Measure | Formula | How to read it |
|---|---|---|
| Degree | $`d(v)=\frac{\lvert N(v)\rvert}{\lvert T\rvert}=\sum_{u}\frac{\lvert T_{uv}\rvert}{\lvert T\rvert}`$ | Mean number of neighbours over the whole observation |
| Expected degree | $`\hat d(v)=\frac{\lvert N(v)\rvert}{\lvert T_v\rvert}`$ | Mean number of neighbours while the node is present |
| Degree at a time | $`d(t)=\frac{2\lvert E_t\rvert}{\lvert V\rvert},\quad \hat d(t)=\frac{2\lvert E_t\rvert}{\lvert V_t\rvert}`$ | Mean at time $`t`$ over all nodes, or over those present |
| Average node degree | $`d(V)=\sum_{v}\frac{\lvert T_v\rvert}{\lvert W\rvert}\,d(v)`$ | Mean weighted by presence |
| Average time degree | $`d(T)=\int_T\frac{\lvert V_t\rvert}{\lvert W\rvert}\,d(t)\,dt`$ | Mean over times, weighted by nodes present |
| Degree of the stream | $`d(S)=\frac{2\lvert E\rvert}{\lvert T\rvert\cdot\lvert V\rvert},\quad \hat d(S)=\frac{2\lvert E\rvert}{\lvert W\rvert}`$ | Mean over all of $`T\times V`$, or over $`W`$ only |

### 4. Clustering

| Measure | Formula | How to read it |
|---|---|---|
| Clustering coefficient | $`cc(v)=\frac{\sum_{uw}\lvert T_{vu}\cap T_{vw}\cap T_{uw}\rvert}{\sum_{uw}\lvert T_{vu}\cap T_{vw}\rvert}`$ | Probability that two nodes linked to $`v`$ at the same time are also linked together |
| Transitivity ratio | $`tr(S)=\frac{\lvert\triangledown\rvert}{\lvert\vee\rvert}`$ | Share, in time, of connected triplets that are triangles |
| Average node clustering | $`cc(V)=\sum_{v}\frac{\lvert T_v\rvert}{\lvert W\rvert}\,cc(v)`$ | Mean weighted by presence |
| Time and stream clustering | $`cc(T)=\int_T\frac{\lvert V_t\rvert}{\lvert W\rvert}\,cc(t)\,dt,\quad cc(S)=\frac{\sum_v\int_{T_v}cc_t(v)\,dt}{\lvert T\rvert\cdot\lvert V\rvert}`$ | Time averages of instantaneous transitivity and of instantaneous node clustering |

### 5. Structure

| Measure | Definition | How to read it |
|---|---|---|
| Clique | Set of nodes and times whose members are all linked at each instant | The tool lists cliques that cover one time interval and cannot be extended: “these five were all linked between these dates” |
| Weak component | Parts connected when the direction of time is ignored | How many disconnected parts the stream has |
| Strong component | Nodes that reach each other at the same time, with the interval over which they do | When the network merges and when it splits |
| k-core | Largest set in which every member has at least $`k`$ neighbours inside the set at each instant | Who forms the tightly linked centre, and when |
| Density within and between clusters | $`\delta(F)=\frac{\sum_{i}\sum_{uv}\lvert T^{C_i}_{uv}\rvert}{\sum_{i}\sum_{uv}\lvert T^{C_i}_u\cap T^{C_i}_v\rvert}`$ | Whether your groups are linked more inside than outside. The density between clusters is the same ratio for nodes of different clusters |

### 6. Paths and centrality

A path is a sequence of links that never goes back in time. In the tool, each link crossing can be given a delay of $`\gamma`$.

| Measure | Definition | How to read it |
|---|---|---|
| Foremost path | Path that arrives earliest | Its cost is the time to reach |
| Shortest path | Path with the fewest hops | Its number of hops is the distance $`\partial`$ |
| Fastest path | Path with the least time between departure and arrival | Its duration is the latency $`\ell`$ |
| Closeness | $`\mathcal C_t(v)=\sum_{u}\int_{s}\frac{ds}{c_t(v,(s,u))}`$ | How cheaply others are reached when starting at $`t`$; the cost $`c_t`$ is hops or time |
| Betweenness | $`\mathcal B(X)=\sum_{u,w}\int_{T_u}\int_{T_w}\frac{\sigma((i,u),(j,w),X)}{\sigma((i,u),(j,w))}\,dj\,di`$ | Share of shortest fastest paths that go through $`X`$; finds bridging nodes and times |

The diameter of the stream is its largest finite distance; the largest finite latency is its *lapse* and the largest finite time to reach is its *flood time*.

### 7. Extensions

**Weighted streams.** $`\omega(t,uv)`$ is the weight of the link at time $`t`$.

| Measure | Formula | How to read it |
|---|---|---|
| Strength | $`s(v)=\frac{1}{\lvert T\rvert}\sum_{u}\int_{T_{uv}}\omega(t,uv)\,dt`$ | Weighted counterpart of degree |
| Degree and strength combined | $`d(v)\left(\frac{s(v)}{d(v)}\right)^{\alpha}`$ | $`\alpha=0`$ is degree only, $`\alpha=1`$ is strength only |
| Weighted density | $`\frac{\sum_{uv}\int_{T_{uv}}\omega(t,uv)\,dt}{\omega_{\max}\cdot\lvert E\rvert}`$ | How close existing links are to the strongest one. A version over all possible links is given too |
| Weighted density of the neighbourhood | $`\frac{\sum_{uw}\int_{T_{vu}\cap T_{vw}\cap T_{uw}}\omega(t,uw)\,dt}{\omega_{\max}\sum_{uw}\lvert T_{vu}\cap T_{vw}\rvert}`$ | How strongly the neighbours of $`v`$ are linked to each other |
| Weighted clustering | $`\frac{\sum_{\text{closed}}\int\omega_{\text{triplet}}}{\sum_{\text{all}}\int\omega_{\text{triplet}}}`$ | Weight share of triplets that close into triangles. A triplet is valued by product, mean, geometric mean, maximum or minimum; the Barrat coefficient is computed too |
| Node weight | $`\omega(v)=\frac{1}{\lvert T\rvert}\int_{T_v}\omega(t,v)\,dt`$ | Time average of the node's own weight. Minimum, maximum and mean while present are given too |
| Degree-strength correlation | $`r(d,s)`$ | Near 1, nodes with many neighbours also have a high total weight |

**Bipartite streams.** $`\top`$ are the top nodes and $`\bot`$ the bottom nodes.

| Measure | Formula | How to read it |
|---|---|---|
| Bipartite density | $`\delta(S)=\frac{\lvert E\rvert}{\sum_{u\in\top,\,v\in\bot}\lvert T_u\cap T_v\rvert}`$ | Only pairs of a top and a bottom node count as possible; use this density for such data |
| Average top and bottom degree | $`d_\top=\frac{\sum_{v\in\top}\lvert T_v\rvert\,d(v)}{\sum_{v\in\top}\lvert T_v\rvert}`$ | $`d_\bot`$ is the same formula for bottom nodes |
| Jaccard coefficient | $`cc(uv)=\frac{\lvert N(u)\cap N(v)\rvert}{\lvert N(u)\cup N(v)\rvert}`$ | How far two nodes on the same side share the same neighbours at the same time |
| Redundancy | $`rc(v)=\frac{\lvert\{(t,uw):u,w\in N_t(v),\ \exists x\neq v:\ u,w\in N_t(x)\}\rvert}{\lvert\{(t,uw):u,w\in N_t(v)\}\rvert}`$ | If $`v`$ were removed, how many pairs of its neighbours would stay linked in the projection |
| Transitivity | $`\frac{\lvert\bowtie\rvert}{\lvert\mathsf N\rvert}`$ | Share of four-node paths that close. A five-node version $`cc^{*}`$ is available too |

**Directed streams.** Links go from $`u`$ to $`v`$.

| Measure | Formula | How to read it |
|---|---|---|
| Directed density | $`\delta(S)=\frac{\lvert E\rvert}{\sum_{(u,v)\in V\times V}\lvert T_u\cap T_v\rvert}`$ | Pairs are ordered and self-loops are possible |
| Out- and in-degree | $`d^{+}(v)=\sum_u\frac{\lvert T_{v,u}\rvert}{\lvert T\rvert},\quad d^{-}(v)=\sum_u\frac{\lvert T_{u,v}\rvert}{\lvert T\rvert}`$ | Mean number of links it sends and receives. The weighted versions are $`s^{+}`$ and $`s^{-}`$ |
| Cyclic and transitive clustering | $`u\to v\to w\to u,\qquad u\to v\to w,\ u\to w`$ | Share of directed triplets closed by a cycle, and by a shortcut |

### Transformations

| Transformation | Result | What it is for |
|---|---|---|
| Substream, k-core, k-shell | The nodes and times you select | Studying one period or group on its own |
| Δ-analysis | $`T^{\Delta}_{uv}=\{t:\ \exists t^{\prime}\in T_{uv},\ \lvert t-t^{\prime}\rvert\le\Delta/2\}`$ | Turning instantaneous events (messages, transactions) into lasting links |
| Weight threshold | $`\omega(t,uv)\ge\tau`$, $`\omega(t,v)\ge\tau`$ | Removing weak links and nodes. How the network falls apart as the threshold changes is also drawn |
| Projection | See the section below | Going from two kinds of nodes to one |
| Line stream | Each link becomes a node | Studying relations rather than nodes |
| Quotient stream | Each cluster becomes a node | Seeing relations between groups |
| Union, intersection | What is in either stream, or in both | Comparing two kinds of relation or two sources |

## Which measure for which question

| Your question | Where to look |
|---|---|
| Is the network getting denser? | Measures › Time, $`\delta(t)`$ |
| Who is most connected over the whole period? | Measures › Nodes, degree |
| Who joined late but is highly connected? | Measures › Nodes, expected degree |
| Which relation is most lasting? | Measures › Links, duration and pair density |
| Who formed a group together, and when? | Structure › Cliques |
| From whom to whom could something spread, and how fast? | Paths › Find and Reach |
| Which nodes act as bridges? | Paths › Centrality, betweenness |
| Do groups I already know really separate? | Clusters |
| Which two people share the most projects? | Measures › Extension, pair overlap; Transform › Top projection |

## From a bipartite to a one-mode network

A stream with two kinds of nodes, such as people and projects or authors and papers, is turned into a stream with a single kind of node with the **Top projection** and **Bottom projection** buttons, found in the **Stream** and **Transform** views. In the result, two nodes are linked for as long as they share a neighbour, and this link changes over time. The link weight can be computed in 15 ways:

| Weight | Formula | When to choose it |
|---|---|---|
| Common neighbours [2] | $`x=\lvert N_t(u)\cap N_t(v)\rvert`$ | Default. Neighbours shared at that time |
| Unweighted [2] | $`x\geq 1`$ | At least one common neighbour |
| Jaccard, at each time [2] | $`\frac{x}{\lvert N_t(u)\cup N_t(v)\rvert}`$ | Keeps well-connected nodes from looking close to everyone |
| Jaccard, whole observation [2] | $`\frac{\lvert N(u)\cap N(v)\rvert}{\lvert N(u)\cup N(v)\rvert}`$ | One value per pair, constant over time |
| Dice | $`\frac{2x}{d_u+d_v}`$ | Like Jaccard, giving overlap more value |
| Cosine (Salton) | $`\frac{x}{\sqrt{d_u\,d_v}}`$ | Penalises different degrees less than Jaccard |
| Overlap (Simpson) | $`\frac{x}{\min(d_u,d_v)}`$ | 1 when all neighbours of the smaller node are shared |
| Newman | $`\sum_w\frac{1}{d_w-1}`$ | A crowded common neighbour counts little, one shared by only two counts fully |
| Resource allocation | $`\sum_w\frac{1}{d_w}`$ | Each common neighbour splits one unit equally |
| Adamic-Adar | $`\sum_w\frac{1}{\ln d_w}`$ | Discounts crowded common neighbours more gently |
| Mean of weights * | $`\sum_w\frac{\omega_{uw}+\omega_{vw}}{2}`$ | Mean strength of the two links |
| Product of weights * | $`\sum_w\omega_{uw}\,\omega_{vw}`$ | High when both links are strong |
| Minimum weight * | $`\sum_w\min(\omega_{uw},\omega_{vw})`$ | The weaker link decides |
| Maximum weight * | $`\sum_w\max(\omega_{uw},\omega_{vw})`$ | The stronger link decides |
| Weighted cosine * | $`\frac{\sum_w\omega_{uw}\,\omega_{vw}}{\lVert\omega_u\rVert\,\lVert\omega_v\rVert}`$ | How similar the weight profiles are |

<sub>$`w`$ is a common neighbour of $`u`$ and $`v`$ at time $`t`$, and $`d`$ is the degree at that time. * appears only for weighted streams. Measures marked [2] are in the paper (there, Jaccard is a similarity of two nodes; using it as a link weight is an addition of this tool); the others are similarity measures common in network analysis.</sub>

Density and clustering are high in projections, because a single common neighbour links everyone who shares it. Read them together with the bipartite measures.

## Big data

The computations are written in Rust and run inside the page as WebAssembly, still without installation or an internet connection. Long computations are divided among the processor cores. Measured in Chromium on a 4-core machine with synthetic data:

| Data | Opening the file | Everything in the Measures view |
|---|---|---|
| 1 million rows, 10,000 nodes (25 MB) | 2.5 s | 0.9 s |
| 10 million rows, 100,000 nodes (292 MB) | 11 s | 12 s |

Above 60,000 rows the tool switches to big data mode. Drawings show the 300 most connected nodes and tables show their first 2,000 rows, while every measure is computed from the whole data. Complete tables can be downloaded as CSV.

### Windows program

For data that does not fit in the memory of a browser tab there is a Windows program with the same interface. It is a single `.exe` file with no installer; the core runs natively and uses all of the computer's memory and processor cores. On a 4-core machine the same core read 30 million rows (861 MB) in 18 seconds and computed the basic measures in 16 seconds.

The program is built and tried on a Windows machine at every change, on the [Checks](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml) page: open the latest green run and download **AkisCizgesi-windows-x64** (a GitHub account is needed). To build it yourself, install Rust and run `cargo build --release` in the `masaustu` folder.

The program is not signed, so Windows may show a warning on first start; choose **More info** and **Run anyway**. It uses the Microsoft Edge WebView2 component found in Windows 10 and 11.

## Validation and limits

Time is not sampled; measures are summed exactly over the periods in which nothing changes. Times are kept as whole numbers and rounding happens only when the final ratio is taken. The tests reproduce the numerical examples in the papers and compare every measure, on random streams, between two separate implementations: the Rust core and the JavaScript library, which is itself checked against a computation written directly from the definitions. The interface is exercised in a real browser on every change.

Known limits:

- The lists of cliques and strong components contain only those that cover a single time interval.
- All fastest paths from a node do not always fit into one tree. The tool reports how many nodes are left out.
- In Δ-analysis, Δ is the same for the whole stream.
- All-pairs path measures and betweenness grow quickly with the number of nodes and links. The tool shows the remaining time, and you can stop it. It never replaces an exact result with an approximate one.
- A browser tab can use about 4 GB of memory; 10 million rows take about 3.2 GB. The fastest path tree is not meant for very large streams.
- With big data a separate weight table cannot be read; put the weight in a column of the link table.
- Two values printed in the papers do not fully match their own definitions. These, and the choices made where a definition is open to interpretation, are listed in the [definitions](docs/tanimlar.md) document (in Turkish).

## Use as a library

The library is a JavaScript module without dependencies. It runs in browsers and in Node.js 20 or later, and gives the same results as the Rust core behind the interface.

```js
import { createStream, metrics, projection } from './src/core/index.js';

const S = createStream({
  T: [0, 10], bipartite: true,
  nodes: [{ id: 'A', side: 'top' }, { id: 'B', side: 'top' }, { id: 'x', side: 'bottom' }],
  links: [{ u: 'A', v: 'x', times: [[1, 6]] }, { u: 'B', v: 'x', times: [[4, 9]] }],
});

metrics(projection(S, 'top')).density; // 0.2
```

For development:

```bash
git clone https://github.com/goktugonen/akis-cizgesi.git
cd akis-cizgesi
npm ci
npm test
npm run rust    # only after changing cekirdek/; needs Rust and the wasm32-unknown-unknown target
npm run build
```

## Documentation

Apart from the table glossary, these documents are in Turkish for now.

| Document | Contents |
|---|---|
| [Table glossary](docs/table-glossary.md) | NT, ET, TT, WT and all their combinations |
| [Data format](docs/veri-bicimi.md) | Excel, CSV and JSON structure, kinds of time |
| [Definitions and interpretation](docs/tanimlar.md) | Computed concepts, differences from the papers |
| [Function reference](docs/api.md) | Interface of the computational core |
| [Contributing](CONTRIBUTING.md) | Development steps and rules |
| [Changelog](CHANGELOG.md) | Versions |

## Citation

If you use the tool, please cite it ([CITATION.cff](CITATION.cff)) together with the papers it is based on:

> Latapy, M., Viard, T., & Magnien, C. (2018). Stream graphs and link streams for the modeling of interactions over time. *Social Network Analysis and Mining*, *8*, 61. https://doi.org/10.1007/s13278-018-0537-7

> Latapy, M., Magnien, C., & Viard, T. (2021). Weighted, bipartite, or directed stream graphs for the modeling of temporal networks. arXiv. https://arxiv.org/abs/1906.04840

This is an independent project with no affiliation to the authors of the papers or their team.

## Related software

- [Programs of the Complex Networks team](https://www.complexnetworks.fr/programs/), who developed the concept
- [stream_graph](https://github.com/ysig/stream_graph) and [Straph](https://github.com/StraphX/Straph): Python
- [StreamGraphs.jl](https://github.com/juliastreamgraphs/StreamGraphs.jl): Julia

[GraphStream](https://github.com/graphstream) (Java) has a similar name but a different purpose: it runs a network that changes through events and computes measures on its current state.

## License

[MIT](LICENSE)
