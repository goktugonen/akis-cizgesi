//! Dış arabirim: JSON istek → JSON sonuç. Tarayıcıdaki işçi, masaüstü programı ve komut satırı bunu kullanır.
use crate::between::{Plan, What};
use crate::cluster::{self, Cluster};
use crate::json::{self, *};
use crate::num::*;
use crate::paths::{self, Graph};
use crate::stream::{NodeIn, Raw as Raw_, Spec, Stream, BOTTOM, R, TOP};
use crate::time::*;
use crate::{basic, bip, directed, structure, weighted};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Arc;

/// Yüklü akış ve ondan bir kez türetilen ara sonuçlar.
pub struct Loaded {
    pub s: Arc<Stream>,
    basics: Option<Arc<(basic::Basics, Vec<basic::Cell>)>>,
    graph: Option<Arc<Graph>>,
}
#[derive(Default)]
pub struct Engine {
    pub map: HashMap<String, Loaded>,
    pub loader: Option<crate::table::Loader>,
}

/// Bir sonuçta satır satır dönen en çok hücre; fazlası eşit süreli dilimlerde tam ortalamadır.
const CELLS: usize = 20_000;
const CLIQUES: usize = 20_000;
const REACH: usize = 20_000_000;

fn f(v: &Value, k: &str) -> Option<f64> {
    v.get(k).and_then(num)
}
fn num(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
}
fn b(v: &Value, k: &str) -> bool {
    v.get(k).and_then(|x| x.as_bool()).unwrap_or(false)
}
fn st<'a>(v: &'a Value, k: &str) -> Option<&'a str> {
    v.get(k).and_then(|x| x.as_str())
}
fn name(v: &Value) -> String {
    v.as_str().map(|s| s.to_string()).unwrap_or_else(|| v.to_string())
}

// ── Girdi ─────────────────────────────────────────────────────────────────

fn raw(v: &Value, weight: f64) -> R<Raw_> {
    let a = v.as_array().ok_or("Aralık bir dizi olmalı")?;
    let get = |i: usize| a.get(i).filter(|x| x.is_number()).and_then(|x| x.as_f64());
    let flag = |i: usize| a.get(i).and_then(|x| x.as_bool()).unwrap_or(false);
    let open = if a.get(2).is_some_and(|x| x.is_boolean()) { (flag(2), flag(3)) } else { (flag(4), flag(5)) };
    let w0 = get(2).unwrap_or(weight);
    let at = |i: usize| a.get(i).and_then(num).ok_or_else(|| format!("Geçersiz aralık: {v}"));
    Ok(Raw_ { b: at(0)?, e: at(1)?, open, w0, w1: get(3).unwrap_or(w0) })
}
fn raws(v: Option<&Value>, w: f64) -> R<Option<Vec<Raw_>>> {
    match v {
        Some(Value::Array(a)) => Ok(Some(a.iter().map(|x| raw(x, w)).collect::<R<_>>()?)),
        _ => Ok(None),
    }
}
/// createStream'in kabul ettiği düz nesne.
pub fn spec(v: &Value) -> R<Stream> {
    let mut s = Spec { discrete: b(v, "discrete"), directed: b(v, "directed"), bipartite: b(v, "bipartite"), weighted: b(v, "weighted"), node_weighted: b(v, "nodeWeighted"), strict: b(v, "strict"), ..Default::default() };
    s.t = match v.get("T") {
        Some(Value::Array(a)) if a.first().is_some_and(|x| x.is_array()) => raws(v.get("T"), 1.0)?,
        Some(x @ Value::Array(_)) => Some(vec![raw(x, 1.0)?]),
        _ => None,
    };
    for n in v.get("nodes").and_then(|x| x.as_array()).into_iter().flatten() {
        if !n.is_object() {
            s.nodes.push(NodeIn { id: name(n), ..Default::default() });
            continue;
        }
        let w = f(n, "weight");
        s.nodes.push(NodeIn {
            id: name(n.get("id").ok_or("Düğümün adı (id) yok")?),
            side: match st(n, "side") {
                Some("top") => TOP,
                Some(_) => BOTTOM,
                None => 0,
            },
            label: n.get("label").filter(|x| !x.is_null()).map(name),
            group: n.get("group").filter(|x| !x.is_null()).map(name),
            times: raws(n.get("times"), w.unwrap_or(1.0))?,
            weight: w,
        });
    }
    for l in v.get("links").and_then(|x| x.as_array()).into_iter().flatten() {
        let w = f(l, "weight").unwrap_or(1.0);
        let end = |k: &str| l.get(k).map(name).ok_or("Bağlantının ucu (u, v) yok");
        s.links.push((end("u")?, end("v")?, raws(l.get("times"), w)?, w));
    }
    s.build(None)
}
/// {düğüm: [[b,e],…]} içindeki bütün zamanlar.
fn times_in(v: &Value, out: &mut Vec<f64>) {
    match v {
        Value::Array(a) if a.first().is_some_and(|x| x.is_number()) => out.extend(a.iter().take(2).filter_map(num)),
        Value::Array(a) => a.iter().for_each(|x| times_in(x, out)),
        Value::Object(o) => o.values().for_each(|x| times_in(x, out)),
        _ => {}
    }
}
fn ivs(s: &Stream, v: &Value) -> R<Vec<Iv>> {
    let a = v.as_array().ok_or("Aralık listesi bekleniyordu")?;
    let one = |x: &Value| raw(x, 1.0).and_then(|r| s.raw(r.b, r.e, r.open));
    if a.first().is_some_and(|x| !x.is_array()) {
        return Ok(vec![one(v)?]);
    }
    a.iter().map(one).collect()
}
fn cluster_of(s: &Stream, at: &HashMap<&str, u32>, v: &Value) -> R<Cluster> {
    let o = v.as_object().ok_or("Küme {düğüm: [[b,e],…]} biçiminde olmalı")?;
    let mut items = vec![];
    for (k, x) in o {
        let i = *at.get(k.as_str()).ok_or_else(|| format!("Bilinmeyen düğüm: \"{k}\""))?;
        items.push((i, ivs(s, x)?));
    }
    Ok(cluster::cluster(s, items))
}
fn family_of(s: &Stream, v: &Value) -> R<(Vec<String>, Vec<Cluster>)> {
    let at = s.names.index();
    let o = v.as_object().ok_or("Küme ailesi bekleniyordu")?;
    let mut r = (vec![], vec![]);
    for (k, c) in o {
        r.0.push(k.clone());
        r.1.push(cluster_of(s, &at, c)?);
    }
    Ok(r)
}

// ── Çıktı ─────────────────────────────────────────────────────────────────

fn put_iv(s: &Stream, a: &mut Arr, iv: Iv, w: Option<(f64, f64)>) {
    a.arr(|a| {
        a.push(s.time(iv.start())).push(s.time(iv.last(s.discrete)));
        let (l, r) = (iv.b & 1 == 1, iv.e & 1 == 0);
        let open = !s.discrete && (l || r);
        if let Some((x, y)) = w {
            a.push(x);
            if open || x != y {
                a.push(y);
            }
        }
        if open {
            a.push(l).push(r);
        }
    });
}
fn put_ivs(s: &Stream, w: &mut W, x: &[Iv]) {
    w.arr(|a| x.iter().for_each(|&iv| put_iv(s, a, iv, None)));
}
/// {b, e, openLeft, openRight}
fn put_span(s: &Stream, o: &mut Obj, iv: Iv) {
    let c = !s.discrete;
    o.set("b", s.time(iv.start())).set("e", s.time(iv.last(s.discrete))).set("openLeft", c && iv.b & 1 == 1).set("openRight", c && iv.e & 1 == 0);
}
/// createStream'in kabul ettiği düz nesne.
pub fn to_spec(s: &Stream, o: &mut Obj) {
    o.with("T", |w| put_ivs(s, w, &s.t));
    o.set("discrete", s.discrete).set("directed", s.directed).set("bipartite", s.bipartite).set("weighted", s.weighted).set("nodeWeighted", s.node_weighted);
    o.arr("nodes", |a| {
        for v in 0..s.n() {
            a.obj(|o| {
                o.set("id", s.names.get(v));
                if s.node_weighted {
                    o.arr("times", |a| s.npieces.get(v).iter().for_each(|p| put_iv(s, a, p.iv, Some((p.w0, p.w1)))));
                } else if !s.is_t(s.times.get(v)) {
                    o.with("times", |w| put_ivs(s, w, s.times.get(v)));
                }
                if s.side[v] != 0 {
                    o.set("side", if s.side[v] == TOP { "top" } else { "bottom" });
                }
                for (k, m) in [("label", &s.label), ("group", &s.group)] {
                    if let Some(x) = m.get(&(v as u32)) {
                        o.set(k, x);
                    }
                }
            });
        }
    });
    o.arr("links", |a| {
        for (l, &(u, v)) in s.ends.iter().enumerate() {
            a.obj(|o| {
                o.set("u", s.names.get(u as usize)).set("v", s.names.get(v as usize));
                if s.weighted {
                    o.arr("times", |a| s.lpieces.get(l).iter().for_each(|p| put_iv(s, a, p.iv, Some((p.w0, p.w1)))));
                } else {
                    o.with("times", |w| put_ivs(s, w, s.ltimes.get(l)));
                }
            });
        }
    });
}
fn put_cluster(s: &Stream, o: &mut Obj, c: &[(u32, Vec<Iv>)]) {
    c.iter().for_each(|(v, x)| o.with(s.names.get(*v as usize), |w| put_ivs(s, w, x)));
}
fn put_metrics(o: &mut Obj, m: &basic::Metrics) {
    o.set("cov", m.cov).set("n", m.n).set("m", m.m).set("k", m.k).set("l", m.l).set("uniformity", m.uniformity).set("compactness", m.compactness).set("density", m.density);
    o.set("dV", m.d_v).set("dT", m.d_t).set("dS", m.d_s).set("dSExp", m.d_exp).set("ccV", m.cc_v).set("ccT", m.cc_t).set("ccS", m.cc_s).set("tr", m.tr);
    o.set("sizeT", m.size_t).set("sizeV", m.size_v).set("sizeW", m.size_w).set("sizeE", m.size_e).set("isLinkStream", m.link_stream).set("isGraphEquivalent", m.graph);
}
fn put_bip(o: &mut Obj, m: &bip::Bip) {
    o.set("nTop", m.n[0]).set("nBottom", m.n[1]).set("dTop", m.d[0]).set("dBottom", m.d[1]).set("density", m.density).set("tr", m.tr);
}
/// En büyük k öğenin sıra numaraları, büyükten küçüğe.
fn top(n: usize, k: usize, key: impl Fn(usize) -> f64) -> Vec<usize> {
    let mut x: Vec<usize> = (0..n).collect();
    if n <= k {
        return x;
    }
    x.select_nth_unstable_by(k, |&a, &b| key(b).total_cmp(&key(a)).then(a.cmp(&b)));
    x.truncate(k);
    x.sort_by(|&a, &b| key(b).total_cmp(&key(a)).then(a.cmp(&b)));
    x
}

/// Çok hücreli eğriyi eşit süreli dilimlere indirger; her değer dilim üzerindeki tam ortalamadır.
fn bins(s: &Stream, cells: &[basic::Cell], k: usize) -> Vec<(f64, f64, [f64; 9])> {
    let row = |c: &basic::Cell| {
        let r = basic::cell_row(s.n(), c);
        [r[0], r[1], c.nodes as f64, c.links as f64, r[2], r[3], r[4], r[5], r[6]]
    };
    if cells.len() <= k {
        return cells.iter().map(|c| (s.time(c.b), s.time(c.e), row(c))).collect();
    }
    let (a, z) = (cells[0].b, cells[cells.len() - 1].e);
    let edge = |i: usize| a + ((z - a) as i128 * i as i128 / k as i128) as i64;
    let mut out = vec![];
    let mut j = 0;
    for i in 0..k {
        let (b, e) = (edge(i), edge(i + 1));
        let (mut sum, mut len) = ([Dd::ZERO; 9], 0i64);
        while j < cells.len() && cells[j].b < e {
            let m = cells[j].e.min(e) - cells[j].b.max(b);
            if m > 0 {
                len += m;
                row(&cells[j]).iter().zip(&mut sum).for_each(|(x, s)| *s += Dd::prod(*x, m as f64));
            }
            if cells[j].e > e {
                break;
            }
            j += 1;
        }
        if len > 0 {
            out.push((s.time(b), s.time(e), sum.map(|x| ddiv(x, Dd::int(len as i128)))));
        }
    }
    out
}
const SERIES: [&str; 9] = ["k", "l", "nodes", "links", "d", "dExp", "density", "cc", "ccMean"];
const WSERIES: [&str; 4] = ["strength", "weight", "tr", "nodeWeight"];

impl Engine {
    pub fn load(&mut self, key: &str, s: Stream) {
        self.map.insert(key.into(), Loaded { s: Arc::new(s), basics: None, graph: None });
    }
    fn basics(&mut self, key: &str) -> R<Arc<(basic::Basics, Vec<basic::Cell>)>> {
        let l = self.map.get_mut(key).ok_or("Akış yüklenmedi")?;
        if l.basics.is_none() {
            let und = l.s.undirected();
            let mut cells = vec![];
            let b = basic::basics(&und, |c| cells.push(*c));
            l.basics = Some(Arc::new((b, cells)));
        }
        Ok(l.basics.clone().unwrap())
    }
    fn graph(&mut self, key: &str) -> R<Arc<Graph>> {
        let l = self.map.get_mut(key).ok_or("Akış yüklenmedi")?;
        if l.graph.is_none() {
            l.graph = Some(Arc::new(Graph::new(&l.s)));
        }
        Ok(l.graph.clone().unwrap())
    }
    pub fn call(&mut self, req: &str) -> R<String> {
        let v: Value = serde_json::from_str(req).map_err(|e| format!("İstek okunamadı: {e}"))?;
        let key = st(&v, "key").unwrap_or("").to_string();
        let null = Value::Null;
        let a = v.get("args").unwrap_or(&null);
        let op = st(&v, "op").unwrap_or("");
        match op {
            "load" => {
                let s = spec(v.get("spec").ok_or("Akış verilmedi")?)?;
                let r = info(&s);
                self.load(&key, s);
                return Ok(r);
            }
            "drop" => {
                self.map.remove(&key);
                return Ok("null".into());
            }
            "open" => {
                self.loader = Some(crate::table::Loader::new(a)?);
                return Ok("null".into());
            }
            "table" => {
                self.loader.as_mut().ok_or("Tablo açılmadı")?.next(a)?;
                return Ok("null".into());
            }
            "close" => {
                let (s, note) = self.loader.take().ok_or("Tablo açılmadı")?.finish()?;
                let r = json::obj(|o| {
                    o.set("info", json::Raw(info(&s))).set("report", json::Raw(note));
                });
                self.load(&key, s);
                return Ok(r);
            }
            _ => {}
        }
        let s = self.map.get(&key).ok_or("Akış yüklenmedi")?.s.clone();
        let cap = f(a, "cap").map_or(usize::MAX, |x| x as usize);
        let id = |v: u32| s.names.get(v as usize);
        Ok(match op {
            "info" => info(&s),
            "view" => view(&s, f(a, "nodes").unwrap_or(300.0) as usize, f(a, "intervals").unwrap_or(20000.0) as usize),
            "overview" => self.overview(&key, &s, cap)?,
            "instant" => {
                let s = s.fit(&[f(a, "t").unwrap_or(0.0)]);
                let i = basic::instant(&s, s.tick(f(a, "t").unwrap_or(0.0)));
                let r = basic::cell_row(s.n(), &i.cell);
                json::obj(|o| {
                    o.set("nodes", i.cell.nodes).set("links", i.cell.links).all(&basic::CELL_COLS, &r);
                    o.set("ccMeanAll", if s.n() == 0 { 0.0 } else { from90(i.cell.cc).div(Dd::int(s.n() as i128)).val() });
                    if i.nodes.len() <= cap {
                        o.map("degree", |a| i.nodes.iter().zip(&i.deg).for_each(|(v, d)| a.entry(id(v.0), |w| d.0.put(w))));
                        o.map("ccv", |a| i.nodes.iter().zip(&i.deg).for_each(|(v, d)| a.entry(id(v.0), |w| d.1.put(w))));
                        o.map("nodeWeight", |a| i.nodes.iter().for_each(|v| a.entry(id(v.0), |w| v.1.put(w))));
                        o.arr("pairs", |a| {
                            i.links.iter().for_each(|l| {
                                a.obj(|o| {
                                    o.set("u", id(l.0)).set("v", id(l.1)).set("weight", l.2);
                                })
                            })
                        });
                    }
                })
            }
            "bipartiteNode" => {
                let r = bip::node(&*s.undirected())?;
                json::map(|a| {
                    for v in top(s.n(), cap, |v| r[v][1]) {
                        a.entry(id(v as u32), |w| {
                            w.obj(|o| {
                                o.set("ccJaccard", r[v][0]).set("redundancy", r[v][1]);
                                mark(&s, o, v);
                            })
                        })
                    }
                })
            }
            "jaccardPairs" => {
                let und = s.undirected();
                let side = if st(a, "side") == Some("bottom") { BOTTOM } else { TOP };
                let r = bip::jaccard_pairs(&und, side)?;
                let k = s.side.iter().filter(|&&x| x == side).count();
                let put = |a: &mut Arr, u: u32, v: u32, j: f64, c: f64| {
                    a.obj(|o| {
                        o.set("u", id(u)).set("v", id(v)).set("jaccard", j).set("common", c);
                    })
                };
                json::arr(|a| {
                    if k <= 400 && cap == usize::MAX {
                        // Küçük veride ortak komşusu olmayan çiftler de listelenir.
                        let vs: Vec<u32> = (0..s.n() as u32).filter(|&v| s.side[v as usize] == side).collect();
                        let mut p = 0;
                        for (i, &u) in vs.iter().enumerate() {
                            for &v in &vs[i + 1..] {
                                if p < r.len() && (r[p].u, r[p].v) == (u, v) {
                                    put(a, u, v, r[p].jaccard, r[p].common);
                                    p += 1;
                                } else {
                                    put(a, u, v, 0.0, 0.0);
                                }
                            }
                        }
                    } else {
                        for i in top(r.len(), cap.min(5000), |i| r[i].jaccard) {
                            put(a, r[i].u, r[i].v, r[i].jaccard, r[i].common);
                        }
                    }
                })
            }
            "bipartiteFive" => {
                let (node, tr) = bip::fives(&*s.undirected())?;
                json::obj(|o| {
                    o.map("node", |a| top(s.n(), cap, |v| node[v]).into_iter().for_each(|v| a.entry(id(v as u32), |w| node[v].put(w))));
                    o.set("tr", tr);
                })
            }
            "cliques" | "strongClusters" => {
                let min = f(a, "minSize").unwrap_or(2.0) as usize;
                let limit = f(a, "limit").map_or(CLIQUES, |x| x as usize);
                let base = if op == "cliques" { if s.bipartite { s.undirected() } else { s.mutual() } } else { std::borrow::Cow::Owned(structure::reachability(&s.undirected(), REACH)?) };
                let r = structure::cliques(&base, limit, min, crate::progress);
                json::arr(|a| r.iter().for_each(|c| put_box(&s, a, &c.nodes, c.iv)))
            }
            "strong" => {
                let limit = cap.min(200_000);
                let (mut total, mut largest, mut kept) = (0usize, 0usize, Vec::<(Vec<u32>, Iv)>::new());
                let mut volume = 0usize;
                structure::strong(&s.undirected(), |c, iv| {
                    total += 1;
                    largest = largest.max(c.len());
                    // Büyük veride yalnız ilk bileşenler listelenir; sayım tamdır.
                    if kept.len() < limit && volume < 20_000_000 {
                        volume += c.len();
                        kept.push((c.to_vec(), iv));
                    }
                });
                kept.sort_by(|x, y| x.1.b.cmp(&y.1.b).then_with(|| x.0.cmp(&y.0)));
                json::obj(|o| {
                    o.set("total", total).set("largest", largest);
                    o.arr("list", |a| kept.iter().for_each(|(c, iv)| put_box(&s, a, c, *iv)));
                })
            }
            "weak" => {
                let r = structure::weak(&s);
                json::obj(|o| {
                    o.set("total", r.len());
                    o.arr("list", |a| {
                    for c in r.iter().take(cap) {
                        a.obj(|o| {
                            let mut i = 0;
                            while i < c.len() {
                                let j = i + c[i..].iter().take_while(|x| x.0 == c[i].0).count();
                                let x: Vec<Iv> = c[i..j].iter().map(|x| x.1).collect();
                                o.with(id(c[i].0), |w| put_ivs(&s, w, &x));
                                i = j;
                            }
                        })
                    }
                    });
                })
            }
            "connected" => {
                let g = self.graph(&key)?;
                json::obj(|o| {
                    o.set("weak", structure::weak(&s).len() <= 1).set("strong", paths::strongly_connected(&g));
                })
            }
            "cores" => {
                let r = structure::cores(&s.undirected());
                let max = r.val.iter().map(|x| x.0).max().unwrap_or(0) as usize;
                let mut shell = vec![(0i128, 0usize); max + 1];
                for x in r.iter() {
                    let mut seen: Vec<u32> = vec![];
                    for &(k, iv) in x {
                        shell[k as usize].0 += iv.len() as i128;
                        if !seen.contains(&k) {
                            seen.push(k);
                            shell[k as usize].1 += 1;
                        }
                    }
                }
                let rows: Vec<(u32, u32, Iv)> = r.iter().enumerate().flat_map(|(v, x)| x.iter().map(move |y| (v as u32, y.0, y.1))).collect();
                json::obj(|o| {
                    o.set("max", max);
                    o.arr("shells", |a| {
                        shell.iter().enumerate().for_each(|(k, x)| {
                            a.obj(|o| {
                                o.set("k", k).set("time", s.dur(x.0)).set("n", x.1);
                            })
                        })
                    });
                    o.arr("list", |a| {
                        for i in top(rows.len(), cap, |i| rows[i].1 as f64) {
                            let (v, k, iv) = rows[i];
                            a.obj(|o| {
                                o.set("id", id(v)).set("core", k);
                                put_span(&s, o, iv);
                            })
                        }
                    });
                    o.set("total", rows.len());
                })
            }
            "paths" => {
                let end = |k: &str| -> R<(f64, u32)> {
                    let x = a.get(k).and_then(|x| x.as_array()).ok_or("Yolun uçları verilmedi")?;
                    let v = name(x.get(1).ok_or("Yolun ucu eksik")?);
                    Ok((x.first().and_then(num).ok_or("Zaman sayı değil")?, find_name(&s, &v)?))
                };
                let (p, q) = (end("from")?, end("to")?);
                let (g0, d0) = (f(a, "gamma").unwrap_or(0.0), f(a, "nodeDelay").unwrap_or(0.0));
                if s.discrete && (g0.fract() != 0.0 || d0.fract() != 0.0) {
                    return Err("Ayrık zamanda geçiş süreleri tam sayı olmalı".into());
                }
                let s = s.fit(&[p.0, q.0, g0, d0]);
                let g = Graph::new(&s);
                let r = paths::best_paths(&s, &g, (s.tick(p.0), p.1), (s.tick(q.0), q.1), s.tick(g0), s.tick(d0))?;
                json::obj(|o| {
                    for (k, i) in [("foremostPath", 0), ("shortestPath", 1), ("fastestPath", 2), ("shortestFastestPath", 2), ("fastestShortestPath", 3)] {
                        match &r[i] {
                            None => {
                                o.set(k, None::<bool>);
                            }
                            Some(x) => o.obj(k, |o| {
                                o.arr("hops", |a| {
                                    x.hops.iter().for_each(|h| {
                                        a.obj(|o| {
                                            o.set("t", s.time(h.0)).set("u", s.names.get(h.1 as usize)).set("v", s.names.get(h.2 as usize));
                                        })
                                    })
                                });
                                let reach = if x.hops.is_empty() { 0.0 } else { s.time(x.arrival - s.tick(p.0)) };
                                o.set("length", x.hops.len()).set("duration", s.time(x.arrival - x.start)).set("start", s.time(x.start)).set("arrival", s.time(x.arrival)).set("timeToReach", reach);
                            }),
                        }
                    }
                })
            }
            "reachable" => {
                let x = a.get("from").and_then(|x| x.as_array()).ok_or("Kök verilmedi")?;
                let (t, u) = (x.first().and_then(num).ok_or("Zaman sayı değil")?, find_name(&s, &name(x.get(1).ok_or("Kök eksik")?))?);
                let s = s.fit(&[t]);
                let g = Graph::new(&s);
                let root = g.seg_at(u, s.tick(t)).ok_or_else(|| format!("\"{}\" düğümü {t} anında mevcut değil", s.names.get(u as usize)))?;
                let tree = paths::foremost_tree(&g, root, s.tick(t));
                let r = paths::reachable(&g, &tree);
                let p = paths::path_tree(&s, &g, root, s.tick(t), st(a, "kind").unwrap_or("foremost"));
                let mut ids: Vec<u32> = r.iter().map(|x| x.0).collect();
                ids.dedup();
                json::obj(|o| {
                    o.arr("cluster", |a| {
                        r.iter().for_each(|x| {
                            a.obj(|o| {
                                o.set("id", s.names.get(x.0 as usize)).set("b", s.time(x.1)).set("e", s.time(x.2));
                            })
                        })
                    });
                    o.obj("tree", |o| to_spec(&p, o));
                    o.set("reached", ids.len()).set("covered", p.times.iter().filter(|x| !x.is_empty()).count()).set("isTree", paths::is_tree(&g, &tree));
                })
            }
            // Uzun hesaplar kaynak aralıkları halinde istenir; parçaları çağıran birleştirir.
            "plan" => {
                let g = self.graph(&key)?;
                json::obj(|o| {
                    o.set("n", s.n()).set("sources", g.segs.len()).set("arcs", g.list.len()).set("full", s.n() <= 400);
                })
            }
            "summary" => {
                let g = self.graph(&key)?;
                let full = s.n() <= 400;
                let r = match (f(a, "from"), f(a, "to")) {
                    (Some(x), Some(y)) => paths::summary(&g, x as usize, (y as usize).min(s.n()), full),
                    _ => paths::summary_all(&g, full),
                };
                let from = f(a, "from").unwrap_or(0.0) as usize;
                json::obj(|o| {
                    o.set("diameter", r.diameter).set("lapse", s.time(r.lapse)).set("floodTime", s.time(r.flood)).set("reached", r.reached).set("hops", r.hops).set("lat", s.dur(r.lat));
                    o.arr("histogram", |a| r.histogram.iter().for_each(|x| { a.push(*x); }));
                    o.arr("reach", |a| r.reach.iter().for_each(|x| { a.push(*x); }));
                    if full {
                        let row = |i: usize, w: &mut W, d: bool| {
                            w.map(|a| {
                                for v in 0..s.n() {
                                    let k = i * s.n() + v;
                                    let x = if d { if r.distance[k] == u32::MAX { f64::INFINITY } else { r.distance[k] as f64 } } else if r.latency[k] == i64::MAX { f64::INFINITY } else { s.time(r.latency[k]) };
                                    a.entry(id(v as u32), |w| x.put(w));
                                }
                            })
                        };
                        for (k, d) in [("distance", true), ("latency", false)] {
                            o.map(k, |a| (0..r.reach.len()).for_each(|i| a.entry(id((from + i) as u32), |w| row(i, w, d))));
                        }
                    }
                })
            }
            "closeness" => {
                let (t, g0) = (f(a, "t").ok_or("Zaman sayı değil")?, f(a, "gamma").unwrap_or(0.0));
                let timed = st(a, "cost") == Some("time");
                let s = s.fit(&[t]);
                let g = if matches!(s, std::borrow::Cow::Borrowed(_)) { self.graph(&key)? } else { Arc::new(Graph::new(&s)) };
                let (from, to) = (f(a, "from").unwrap_or(0.0) as usize, f(a, "to").map_or(s.n(), |x| (x as usize).min(s.n())));
                let c = if timed { Some(g0) } else { None };
                let r = crate::num::map(to - from, |i| paths::closeness(&g, (from + i) as u32, s.tick(t), c, s.scale));
                json::map(|a| r.iter().enumerate().for_each(|(i, x)| a.entry(id((from + i) as u32), |w| x.put(w))))
            }
            "betweenness" | "betweennessAt" | "betweennessOf" => {
                let mut ts = vec![];
                if op == "betweennessAt" {
                    ts.push(f(a, "t").ok_or("Zaman sayı değil")?);
                } else if op == "betweennessOf" {
                    times_in(a.get("X").unwrap_or(&Value::Null), &mut ts);
                }
                let s = s.fit(&ts);
                let g = if matches!(s, std::borrow::Cow::Borrowed(_)) { self.graph(&key)? } else { Arc::new(Graph::new(&s)) };
                let c;
                let what = match op {
                    "betweenness" => What::Nodes,
                    "betweennessAt" => What::At(s.tick(ts[0])),
                    _ => {
                        c = cluster_of(&s, &s.names.index(), a.get("X").unwrap_or(&Value::Null))?;
                        What::Cluster(&c)
                    }
                };
                let p = Plan::new(&s, &g, what);
                let r = match (f(a, "from"), f(a, "to")) {
                    (Some(x), Some(y)) => p.part(x as usize, (y as usize).min(p.sources())).iter().map(|x| x.val()).collect(),
                    _ => p.all(),
                };
                match op {
                    "betweenness" => json::map(|a| r.iter().enumerate().for_each(|(v, x)| a.entry(id(v as u32), |w| x.put(w)))),
                    "betweennessOf" => {
                        let mut w = W::default();
                        r[0].put(&mut w);
                        w.0
                    }
                    _ => {
                        let t = s.tick(ts[0]);
                        json::obj(|o| {
                            o.arr("node", |a| {
                                (0..s.n()).filter(|&v| has(s.times.get(v), t)).for_each(|v| {
                                    a.arr(|a| {
                                        a.push(id(v as u32)).push(r[v]);
                                    })
                                })
                            });
                            o.set("time", r[s.n()]);
                        })
                    }
                }
            }
            "thresholdCurve" => curve(&s),
            "clusters" => {
                let fam = a.get("family").ok_or("Küme ailesi verilmedi")?;
                let mut ts = vec![];
                times_in(fam, &mut ts);
                let s = s.fit(&ts);
                let und = s.undirected();
                let (names, cs) = family_of(&s, fam)?;
                json::obj(|o| {
                    o.obj("each", |o| {
                        for (k, c) in names.iter().zip(&cs) {
                            let i = cluster::induce(&und, c);
                            let bs = basic::basics(&i, |_| {});
                            let m = basic::metrics(&i, &bs);
                            let d = cluster::degrees(&und, c);
                            o.obj(k, |o| {
                                o.set("n", m.n).set("density", if s.bipartite { bip::metrics(&i).map_or(0.0, |b| b.density) } else { m.density });
                                o.set("external", (!s.bipartite).then(|| cluster::family(&und, &[c.clone(), cluster::complement(&und, c)]).1));
                                o.obj("degrees", |o| {
                                    o.set("internal", d.internal).set("external", d.external).set("avg", d.avg);
                                    o.map("nodes", |a| {
                                        d.nodes.iter().for_each(|x| {
                                            a.entry(s.names.get(x.0 as usize), |w| {
                                                w.obj(|o| {
                                                    o.set("int", x.1).set("ext", x.2);
                                                })
                                            })
                                        })
                                    });
                                    o.obj("neighborhood", |o| put_cluster(&s, o, &d.neighborhood));
                                });
                                o.set("clique", cluster::is_clique(&s, c)).set("compact", m.compactness == 1.0);
                            });
                        }
                    });
                    let x = cluster::family(&und, &cs);
                    o.obj("family", |o| {
                        o.set("intra", x.0).set("inter", x.1);
                    });
                })
            }
            "transform" => {
                let r = transform(&s, st(a, "kind").unwrap_or(""), a.get("args").unwrap_or(&null), a.get("other"))?;
                match st(a, "into") {
                    // Büyük sonuç çekirdekte kalır, yalnız özeti döner.
                    Some(k) if r.ltimes.val.len() + r.times.val.len() > f(a, "limit").unwrap_or(f64::INFINITY) as usize => {
                        let x = json::obj(|o| {
                            o.set("info", json::Raw(info(&r)));
                        });
                        self.load(k, r);
                        x
                    }
                    _ => json::obj(|o| to_spec(&r, o)),
                }
            }
            "spec" => json::obj(|o| to_spec(&s, o)),
            "csv" => self.csv(&key, &s, st(a, "table").unwrap_or("nodes"))?,
            _ => return Err(format!("Bilinmeyen işlem: {op}")),
        })
    }

    fn overview(&mut self, key: &str, s: &Stream, cap: usize) -> R<String> {
        let und = s.undirected();
        let base = self.basics(key)?;
        let (bs, cells) = &*base;
        let m = basic::metrics(&und, bs);
        let node: Vec<[f64; 8]> = (0..s.n()).map(|v| basic::node_row(s, bs, v)).collect();
        // Listelenen düğümler: en çok bağlantı süresi olanlar.
        let shown = top(s.n(), cap, |v| node[v][3]);
        let id = |v: usize| s.names.get(v);
        let t = Dd::int(bs.t.max(0));
        let w = s.weighted.then(|| weighted::weighted_all(&und));
        let dir = if s.directed { Some(directed::directed(s)?) } else { None };
        let b2 = if s.bipartite { Some(bip::metrics(&und)?) } else { None };
        let links: Vec<usize> = top(s.m(), cap, |l| measure(s.ltimes.get(l)) as f64);
        let mirror: Option<HashMap<(u32, u32), u32>> = s.directed.then(|| s.link_index());
        Ok(json::obj(|o| {
            o.obj("metrics", |o| put_metrics(o, &m));
            o.map("nodes", |a| shown.iter().for_each(|&v| a.entry(id(v), |w| w.obj(|o| { o.all(&basic::NODE_COLS, &node[v]); mark(s, o, v); }))));
            o.arr("series", |a| {
                bins(s, cells, CELLS.min(cap)).iter().for_each(|(b, e, x)| {
                    a.obj(|o| {
                        o.set("b", *b).set("e", *e).all(&SERIES, x);
                    })
                })
            });
            o.set("cells", cells.len()).set("binned", cells.len() > CELLS.min(cap));
            match &w {
                None => {
                    o.set("weighted", None::<bool>);
                }
                Some(x) => o.obj("weighted", |o| {
                    let q = weighted::weighted_metrics(&und, x);
                    o.obj("m", |o| {
                        o.set("wMin", x.w_min).set("wMax", x.w_max).set("wMean", q.w_mean).set("densityMaxPresent", q.d_present).set("densityMaxPossible", q.d_possible).set("densityCertainty", q.d_certainty);
                        o.obj("tr", |o| {
                            o.all(&weighted::KINDS, &q.tr);
                        });
                        o.set("degreeStrength", q.degree_strength);
                    });
                    o.map("n", |a| {
                        for &v in &shown {
                            let r = weighted::weighted_node(x, &x.node[v]);
                            a.entry(id(v), |w| {
                                w.obj(|o| {
                                    o.set("strength", r[0]).set("ccBarrat", r[1]).set("ccDensity", r[2]);
                                    o.obj("cc", |o| {
                                        o.all(&weighted::KINDS, &r[3..]);
                                    });
                                })
                            });
                        }
                    });
                }),
            }
            if s.node_weighted {
                let q = weighted::node_weight_total(s);
                o.obj("nodeWeight", |o| {
                    o.set("wMin", q.0).set("wMax", q.1).set("wMean", q.2);
                    o.map("node", |a| shown.iter().for_each(|&v| a.entry(id(v), |w| w.obj(|o| { o.all(&["mean", "meanPresent", "wMin", "wMax"], &weighted::node_weight(s, v)); }))));
                });
            } else {
                o.set("nodeWeight", None::<bool>);
            }
            if s.weighted || s.node_weighted {
                let mut x = vec![];
                weighted::weighted_series(&und, |r| x.push(r));
                let x = thin(x, CELLS.min(cap));
                o.arr("weightSeries", |a| x.iter().for_each(|r| a.obj(|o| { o.set("b", r[0]).set("e", r[1]).all(&WSERIES, &r[2..]); })));
            } else {
                o.set("weightSeries", None::<bool>);
            }
            match &b2 {
                None => {
                    o.set("bipartite", None::<bool>);
                }
                Some(x) => o.obj("bipartite", |o| o.obj("m", |o| put_bip(o, x))),
            }
            match &dir {
                None => {
                    o.set("directed", None::<bool>);
                }
                Some(x) => o.obj("directed", |o| {
                    o.obj("m", |o| {
                        o.set("density", x.density).set("loops", x.loops).set("symmetric", x.symmetric).set("trCyclic", x.cyclic).set("trTransitive", x.transitive).set("inOut", x.in_out);
                    });
                    o.map("n", |a| shown.iter().for_each(|&v| a.entry(id(v), |w| w.obj(|o| { o.all(&directed::COLS, &x.node[v]); }))));
                }),
            }
            o.arr("links", |a| {
                for &l in &links {
                    let (u, v) = s.ends[l];
                    let own = s.ltimes.get(l);
                    let both;
                    // Çift ölçüsü yönsüzdür: iki yönün birleşimi.
                    let ts = match mirror.as_ref().and_then(|m| m.get(&(v, u))) {
                        Some(&k) if k as usize != l => {
                            both = unite([own, s.ltimes.get(k as usize)].concat());
                            &both[..]
                        }
                        _ => own,
                    };
                    let ps = s.link_pieces(l);
                    let (lo, hi) = basic::weight_range(&ps);
                    a.obj(|o| {
                        o.set("u", id(u as usize)).set("v", id(v as usize)).set("weight", if bs.t == 0 { basic::weight_integral(&ps).val() / s.scale } else { ddiv(basic::weight_integral(&ps), t) }).set("wMin", lo).set("wMax", hi);
                        o.all(&["presence", "m", "density", "uniformity"], &basic::pair_row(s, ts, u as usize, v as usize));
                    });
                }
            });
            o.set("total", s.m());
        }))
    }

    /// Tam tablolar; satır sınırı yoktur.
    fn csv(&mut self, key: &str, s: &Stream, table: &str) -> R<String> {
        use std::fmt::Write;
        let q = |x: &str| if x.contains([',', '"', ';', '\n']) { format!("\"{}\"", x.replace('"', "\"\"")) } else { x.to_string() };
        let mut o = String::new();
        let line = |o: &mut String, xs: &[f64]| {
            xs.iter().for_each(|x| {
                o.push(',');
                let mut w = W(std::mem::take(o));
                x.put(&mut w);
                *o = w.0;
            });
            o.push('\n');
        };
        match table {
            "nodes" => {
                let base = self.basics(key)?;
                let _ = writeln!(o, "id,{}", basic::NODE_COLS.join(","));
                for v in 0..s.n() {
                    o.push_str(&q(s.names.get(v)));
                    line(&mut o, &basic::node_row(s, &base.0, v));
                }
            }
            "series" => {
                let base = self.basics(key)?;
                let _ = writeln!(o, "start,end,{}", SERIES.join(","));
                for c in &base.1 {
                    let mut w = W(std::mem::take(&mut o));
                    s.time(c.b).put(&mut w);
                    o = w.0;
                    let r = basic::cell_row(s.n(), c);
                    line(&mut o, &[s.time(c.e), r[0], r[1], c.nodes as f64, c.links as f64, r[2], r[3], r[4], r[5], r[6]]);
                }
            }
            "links" => {
                o.push_str("source,target,presence,m,density,uniformity,weight\n");
                for (l, &(u, v)) in s.ends.iter().enumerate() {
                    let _ = write!(o, "{},{}", q(s.names.get(u as usize)), q(s.names.get(v as usize)));
                    let r = basic::pair_row(s, s.ltimes.get(l), u as usize, v as usize);
                    line(&mut o, &[r[0], r[1], r[2], r[3], ddiv(basic::weight_integral(&s.link_pieces(l)), Dd::int(s.span() as i128))]);
                }
            }
            _ => {
                let _ = writeln!(o, "source,target,start,end{}", if s.weighted { ",weight" } else { "" });
                for (l, &(u, v)) in s.ends.iter().enumerate() {
                    for p in s.link_pieces(l) {
                        let _ = write!(o, "{},{}", q(s.names.get(u as usize)), q(s.names.get(v as usize)));
                        let (a, b) = (s.time(p.iv.start()), s.time(p.iv.last(s.discrete)));
                        if s.weighted {
                            line(&mut o, &[a, b, (p.w0 + p.w1) / 2.0]);
                        } else {
                            line(&mut o, &[a, b]);
                        }
                    }
                }
            }
        }
        Ok(o)
    }
}
fn find_name(s: &Stream, x: &str) -> R<u32> {
    (0..s.n()).find(|&v| s.names.get(v) == x).map(|v| v as u32).ok_or_else(|| format!("Bilinmeyen düğüm: \"{x}\""))
}
/// Düğümün tarafı ve etiketi.
fn mark(s: &Stream, o: &mut Obj, v: usize) {
    if s.bipartite {
        o.set("side", if s.side[v] == TOP { "top" } else { "bottom" });
    }
    if let Some(x) = s.label.get(&(v as u32)) {
        o.set("label", x);
    }
}
fn put_box(s: &Stream, a: &mut Arr, nodes: &[u32], iv: Iv) {
    a.obj(|o| {
        o.arr("nodes", |a| nodes.iter().for_each(|&v| { a.push(s.names.get(v as usize)); }));
        put_span(s, o, iv);
    })
}
fn thin(x: Vec<[f64; 6]>, k: usize) -> Vec<[f64; 6]> {
    if x.len() <= k {
        return x;
    }
    // Eşit sayıda hücrelik dilimler; değerler süreyle ağırlıklı ortalamadır.
    let step = x.len().div_ceil(k);
    x.chunks(step)
        .map(|c| {
            let mut r = [c[0][0], c[c.len() - 1][1], 0.0, 0.0, 0.0, 0.0];
            let t: f64 = c.iter().map(|y| y[1] - y[0]).sum();
            for i in 2..6 {
                r[i] = div(c.iter().map(|y| y[i] * (y[1] - y[0])).sum(), t);
            }
            r
        })
        .collect()
}

pub fn info(s: &Stream) -> String {
    json::obj(|o| {
        o.with("T", |w| put_ivs(s, w, &s.t));
        o.set("discrete", s.discrete).set("directed", s.directed).set("bipartite", s.bipartite).set("weighted", s.weighted).set("nodeWeighted", s.node_weighted);
        o.set("nodes", s.n()).set("links", s.m()).set("intervals", s.ltimes.val.len()).set("presences", s.times.val.len()).set("clipped", s.clipped);
        o.set("sizeT", s.dur(s.span() as i128));
    })
}
/// Çizim için küçük alt akış: en uzun bağlantılı düğümler ve aralarındaki bağlantılar.
fn view(s: &Stream, mut n: usize, limit: usize) -> String {
    let mut load = vec![0f64; s.n()];
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        // Anlık bağlantılar da sayılsın diye aralık başına küçük bir pay eklenir.
        let x = measure(s.ltimes.get(l)) as f64 + 1e-9 * s.ltimes.get(l).len() as f64;
        load[u as usize] += x;
        load[v as usize] += x;
    }
    loop {
        let mut keep = vec![false; s.n()];
        top(s.n(), n, |v| load[v]).into_iter().for_each(|v| keep[v] = true);
        let k: usize = s.ends.iter().enumerate().filter(|(_, e)| keep[e.0 as usize] && keep[e.1 as usize]).map(|(l, _)| s.ltimes.get(l).len()).sum();
        if k <= limit || n <= 2 {
            let v = cluster::keep(s, &keep);
            return json::obj(|o| to_spec(&v, o));
        }
        n = n * 3 / 4;
    }
}
/// S_τ'nun ölçüleri τ'ya göre nasıl değişiyor ([2] bölüm 2).
fn curve(s: &Stream) -> String {
    let mut vals: Vec<f64> = s.lpieces.val.iter().flat_map(|p| [p.w0, p.w1]).collect();
    if !s.weighted && s.m() > 0 {
        vals.push(1.0);
    }
    vals.sort_by(f64::total_cmp);
    vals.dedup_by(|b, a| *b - *a <= 1e-12 * b.abs());
    let steps = 24;
    let taus: Vec<f64> = if vals.len() <= steps { vals } else { (0..steps).map(|i| vals[0] + (vals[vals.len() - 1] - vals[0]) * i as f64 / (steps - 1) as f64).collect() };
    let mut s = s.clone();
    if s.lpieces.val.iter().any(|p| p.w0 != p.w1) {
        s.refine();
    }
    let s = &s;
    let rows = crate::num::map(taus.len(), |i| {
        let r = cluster::threshold(s, Some(taus[i]), None);
        let und = r.undirected();
        let m = basic::metrics(&und, &basic::basics(&und, |_| {}));
        let b = if s.bipartite { bip::metrics(&und).ok() } else { None };
        (m.m, b.as_ref().map_or(m.density, |b| b.density), m.d_s, b.as_ref().map_or(m.tr, |b| b.tr), r.m())
    });
    json::arr(|a| {
        for (tau, r) in taus.iter().zip(&rows) {
            a.obj(|o| {
                o.set("tau", *tau).set("m", r.0).set("density", r.1).set("degree", r.2).set("tr", r.3).set("pairs", r.4);
            })
        }
    })
}

fn transform(s: &Stream, kind: &str, a: &Value, other: Option<&Value>) -> R<Stream> {
    let und = || s.undirected();
    Ok(match kind {
        "sub" => {
            let mut ts = vec![];
            times_in(a.get("time").unwrap_or(&Value::Null), &mut ts);
            times_in(a.get("cluster").unwrap_or(&Value::Null), &mut ts);
            let s = s.fit(&ts);
            let time = match a.get("time") {
                Some(x) if x.is_array() => Some(ivs(&s, x)?),
                _ => None,
            };
            let c = match a.get("cluster") {
                Some(x) if x.is_object() => Some(cluster_of(&s, &s.names.index(), x)?),
                _ => None,
            };
            let keep = a.get("nodes").and_then(|x| x.as_array()).map(|x| {
                let want: std::collections::HashSet<String> = x.iter().map(name).collect();
                (0..s.n()).map(|v| want.contains(s.names.get(v))).collect::<Vec<_>>()
            });
            cluster::sub(&s, keep.as_deref(), time, c)
        }
        "delta" => {
            let d = f(a, "delta").filter(|x| *x >= 0.0).ok_or("Δ sıfır ya da büyük olmalı")?;
            let s = s.fit(&[d / 2.0]);
            let h = if s.discrete { (d / 2.0).floor() as i64 + (d / 2.0).ceil() as i64 } else { 2 * s.tick(d / 2.0) };
            cluster::delta(&s, h, b(a, "weighted"))?
        }
        "threshold" => {
            // Doğrusal ağırlığın eşiği kestiği an kesirlidir; ölçek, küçük paydaların hepsini taşıyacak kadar inceltilir.
            let lin = s.lpieces.val.iter().chain(&s.npieces.val).any(|p| p.w0 != p.w1);
            let mut o = s.clone();
            if lin {
                o.refine();
            }
            cluster::threshold(&o, f(a, "tau"), f(a, "nodeTau"))
        }
        "line" => cluster::line(&und()),
        "reach" => structure::reachability(&und(), REACH)?,
        "undirected" => und().into_owned(),
        "top" | "bottom" => {
            let side = if kind == "top" { TOP } else { BOTTOM };
            let kind = match a.get("weighted") {
                Some(Value::Bool(true)) => "count",
                Some(Value::String(x)) if !x.is_empty() => x.as_str(),
                _ => "none",
            };
            bip::projection(&und(), side, kind)?
        }
        "quotient" => {
            let fam = a.get("family").ok_or("Küme ailesi verilmedi")?;
            let mut ts = vec![];
            times_in(fam, &mut ts);
            let s = s.fit(&ts);
            let (names, cs) = family_of(&s, fam)?;
            cluster::quotient(&s.undirected(), &names, &cs)
        }
        "core" | "shell" => {
            let k = f(a, "k").unwrap_or(0.0) as u32;
            let c = structure::core_cluster(&und(), |x| if kind == "core" { x >= k } else { x == k });
            cluster::sub(s, None, None, Some(c))
        }
        "union" | "intersect" => {
            let o = spec(other.ok_or("İkinci akış verilmedi")?)?;
            if kind == "union" {
                cluster::union(s.clone(), o)?
            } else {
                cluster::intersect(s.clone(), o)?
            }
        }
        _ => return Err(format!("Bilinmeyen dönüşüm: {kind}")),
    })
}
