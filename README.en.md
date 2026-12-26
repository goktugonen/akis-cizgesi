<div align="center">

<a href="README.md"><img src="docs/gorseller/tr.svg" height="20" alt="Flag of Türkiye"> Türkçe</a>
&nbsp;&nbsp;|&nbsp;&nbsp;
<a href="README.en.md"><img src="docs/gorseller/en.svg" height="20" alt="Flag of the United Kingdom"> <b>English</b></a>

# Stream Graph Analysis

**A browser tool for analysing networks that change over time, without cutting time into slices**

[![Checks](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml/badge.svg)](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml)
[![Version](https://img.shields.io/badge/version-0.1.0-0066d6)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-0066d6)](LICENSE)

[Quick start](#quick-start) · [Features](#features) · [Bipartite networks](#from-a-bipartite-to-a-one-mode-network) · [Validation](#validation-and-limits) · [Documentation](#documentation) · [Citation](#citation)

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
2. Pick one of the built-in examples, or drop your CSV, TSV or JSON file onto the window.
3. Confirm the column mapping and the observation period.

```csv
source,target,start,end
Ada,Baran,2020-01-05,2020-03-01
Baran,Cem,2020-02-10,
```

Times can be dates or numbers. An empty end means that the link lasts until the end of the observation period. Data is processed in the browser and never leaves your computer.

## Features

| View | Contents |
|---|---|
| **Stream** | Drawing of the stream, playback over time, the network at a chosen instant |
| **Measures** | Size, density, degree, clustering and transitivity, for the stream, instants, nodes and links |
| **Structure** | Maximal cliques, connected components, k-cores |
| **Paths** | Foremost, shortest and fastest paths; distance, latency, closeness and betweenness |
| **Clusters** | Time-dependent clusters, density within and between clusters |
| **Transform** | Substream, projection, line stream, quotient stream, Δ-analysis, union, intersection |

- **Weighted, bipartite and directed** streams have their own measures.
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

<sub>The people, countries and organisations in the screenshots are fictional.</sub>

## From a bipartite to a one-mode network

A stream with two kinds of nodes, such as countries and organisations or authors and papers, is turned into a stream with a single kind of node with **Transform › Top projection**. In the result, two nodes are linked for as long as they share a neighbour, and this link changes over time. There are three choices of link weight:

| Weight | Meaning |
|---|---|
| Unweighted | At least one common neighbour at that time |
| Common neighbours | Number of common neighbours at that time |
| Jaccard coefficient | Common neighbours divided by all neighbours of the two nodes at that time |

Jaccard reduces the effect by which nodes with many neighbours look close to everyone.

## Validation and limits

Time is not sampled; measures are summed exactly over the periods in which nothing changes. The tests reproduce the numerical examples in the papers and compare the core, on random streams, with a second computation written separately from the definitions. The interface is exercised in a real browser on every change.

Known limits:

- Node weights and shortest and fastest path trees are not available yet.
- Betweenness is slow on large streams: about 13 seconds for 25 nodes and 200 links.
- Two values printed in the papers do not fully match their own definitions. These, and the choices made where a definition is open to interpretation, are listed in the [definitions](docs/tanimlar.md) document (in Turkish).

## Use as a library

The computational core is a JavaScript module without dependencies. It runs in browsers and in Node.js 20 or later.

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
npm run build
```

## Documentation

These documents are in Turkish for now.

| Document | Contents |
|---|---|
| [Data format](docs/veri-bicimi.md) | CSV and JSON structure, node table, kinds of time |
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
