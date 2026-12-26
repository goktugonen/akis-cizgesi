# Table glossary

[Türkçe](tablo-sozlugu.md)

Stream data answers up to four questions: who is there, who is linked, when, and how strongly. In this project each answer has a table and a short code.

## How to read the codes

| Letter | Position | Meaning |
|---|---|---|
| `N` or `E` | Second to last | Node or edge (link) |
| `T` | Last | Table |
| `T` | Before `N` or `E` | Temporal: has start and end columns |
| `W` | Before the temporal letter | Weighted: has a weight column |
| `D` or `U` | Before `W` | Directed or undirected. `U` can be left out |
| `B` | First | Bipartite |

`BDWTET` is therefore a **B**ipartite **D**irected **W**eighted **T**emporal **E**dge **T**able.

## Basic tables

| Code | Long name | Columns | What it says | Sample |
|---|---|---|---|---|
| **NT** | NodeTable | `id` | Nodes, all present for the whole observation | [NT.csv](../examples/tablolar/NT.csv) |
| **ET** | EdgeTable | `source`, `target` | Links without time: a static network | [ET.csv](../examples/tablolar/ET.csv) |
| **TT** | TimeTable | `start`, `end`, optionally `id` | Observation span, or named periods | [TT.csv](../examples/tablolar/TT.csv) |
| **WT** | WeightTable | `source`, `target` or `id`; `weight`; optionally `start`, `end` | Weights kept apart | [WT.csv](../examples/tablolar/WT.csv) |

The sample files use the Turkish column names; both languages are recognised.

## Node tables

| Code | Long name | Columns | Sample |
|---|---|---|---|
| **NT** | NodeTable | `id` | [NT.csv](../examples/tablolar/NT.csv) |
| **WNT** | WeightedNodeTable | `id`, `weight` | [WNT.csv](../examples/tablolar/WNT.csv) |
| **TNT** | TemporalNodeTable | `id`, `start`, `end` | [TNT.csv](../examples/tablolar/TNT.csv) |
| **WTNT** | WeightedTemporalNodeTable | `id`, `start`, `end`, `weight` | [WTNT.csv](../examples/tablolar/WTNT.csv) |

All four can also have `side` (`top` or `bottom`), `group` and `label` columns.

## Edge tables

Columns depend only on time and weight. Direction and sides decide how the same columns are read.

| Columns | Undirected | Directed | Bipartite | Bipartite and directed |
|---|---|---|---|---|
| `source`, `target` | **ET** | **DET** | **BET** | **BDET** |
| … and `weight` | **WET** | **DWET** | **BWET** | **BDWET** |
| … and `start`, `end` | **TET** | **DTET** | **BTET** | **BDTET** |
| … and all three | **WTET** | **DWTET** | **BWTET** | **BDWTET** |

- **Undirected:** the order of the two columns does not matter.
- **Directed:** the link goes from `source` to `target`.
- **Bipartite:** `source` is a top node and `target` a bottom node. A node cannot be on both sides. In bipartite directed data links may go either way; sides are found from the links, or taken from the `side` column of the node table. Give a `side` to nodes that have no link at all; otherwise the tool looks at nodes in the same `group`.

Samples: [ET](../examples/tablolar/ET.csv), [WET](../examples/tablolar/WET.csv), [TET](../examples/tablolar/TET.csv), [WTET](../examples/tablolar/WTET.csv).

## Combining tables

**Only one edge table is required** for a stream. You can add one of the four node tables, a time table and weight tables. All sixteen kinds of edge table work without a node table or with any of the four.

| Your data | Tables to use |
|---|---|
| Who is linked to whom, no time | `ET` |
| Who met whom, and when | `TET` |
| Who worked on which project, when, for how many hours | `BWTET` |
| People also join and leave at different times | `BWTET` + `TNT` |
| Their seniority also changes over the years | `BWTET` + `WTNT` |
| Sender, receiver and time of a message | `DTET` |
| Observation lasted longer than the dates in the data | One of the above + `TT` |

### Rules

1. **Tables without time.** Links and nodes without time columns are taken to exist for the whole observation. If no table has time, results equal the usual network measures.
2. **Interruptions.** Write several rows for a link that ends and starts again, a node that leaves and comes back, or a weight that changes.
3. **Trimming.** Links are trimmed to the times at which both ends are present.
4. **TT without `id`** gives the observation span. Several rows mean separate spans with unobserved gaps between them.
5. **TT with `id`** names periods. The single time column of other tables can then hold the name of a period instead of a date: `Ada,Project 1,Term 2`.
6. **WT takes precedence.** If a link or node has a weight both in its own table and in WT, WT is used for the times it covers. A row with empty times applies to the whole duration of the link.

## In the tool

- End a file or Excel sheet name with the code (`sales-BWTET.csv`) and the type is chosen automatically. The long name (`WeightedTemporalEdgeTable`) works too. If the name says nothing, the tool looks at the columns; type and columns can be changed on the import screen.
- Drop several tables together, or put them on separate sheets of one Excel file.
- The **Data** view shows the codes of the active stream (`BWTET + WTNT + TT`) and downloads the tables under the same names.
- **Data › Table glossary** is a short version of this page and downloads the samples.
