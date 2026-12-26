//! Zaman içinde yollar ([1] bölüm 10-13, 16; [2] bölüm 4 ve 5).
//!
//! İndirgeme: bir düğümün her kesintisiz mevcudiyeti ("oturum") ayrı bir duraktır. Her bağlantı
//! aralığı iki durağı birleştirir; durakta beklemek serbesttir. Aralıklar kapalı kabul edilir.
use crate::cluster::Cluster;
use crate::num::*;
use crate::stream::*;
use crate::sweep::*;
use crate::time::*;
use std::collections::BTreeSet;

#[derive(Clone, Copy)]
pub struct Seg {
    pub node: u32,
    pub b: i64,
    pub e: i64,
    pub iv: Iv,
}
#[derive(Clone, Copy, Default, Debug)]
pub struct Arc {
    pub to: u32,
    pub b: i64,
    pub e: i64,
}
pub struct Graph {
    pub discrete: bool,
    pub n: usize,
    pub segs: Vec<Seg>,
    /// Düğümün ilk durağı; i..i+1 arası.
    pub of: Vec<usize>,
    pub arcs: Rows<Arc>,
    /// Yönlü geçişler zaman sırasında: (başlangıç, bitiş, nereden, nereye)
    pub list: Vec<(i64, i64, u32, u32)>,
    pub ends: Vec<i64>,
}
impl Graph {
    pub fn new(s: &Stream) -> Graph {
        let d = s.discrete;
        let mut segs = vec![];
        for v in 0..s.n() {
            segs.extend(s.times.get(v).iter().map(|&iv| Seg { node: v as u32, b: iv.start(), e: iv.last(d), iv }));
        }
        let at = |v: u32, iv: Iv| {
            let t = s.times.get(v as usize);
            (s.times.off[v as usize] + t.partition_point(|x| x.e <= iv.b)) as u32
        };
        let (mut list, mut ends) = (vec![], vec![]);
        for (l, &(u, v)) in s.ends.iter().enumerate() {
            for &iv in s.ltimes.get(l) {
                let (a, b, e) = (at(u, iv), at(v, iv), iv.last(d));
                ends.push(e);
                if a == b {
                    continue;
                }
                list.push((iv.start(), e, a, b));
                if !s.directed {
                    list.push((iv.start(), e, b, a));
                }
            }
        }
        sort(&mut list);
        sort(&mut ends);
        ends.dedup();
        let arcs = Rows::group(segs.len(), list.iter().map(|&(b, e, a, z)| (a as usize, Arc { to: z, b, e })), Arc::default());
        Graph { discrete: d, n: s.n(), of: s.times.off.clone(), segs, arcs, list, ends }
    }
    pub fn seg_at(&self, v: u32, t: i64) -> Option<u32> {
        (self.of[v as usize]..self.of[v as usize + 1]).find(|&i| self.segs[i].b <= t && t <= self.segs[i].e).map(|i| i as u32)
    }
    /// Kaynaktan bütün duraklara ulaşan her atlama sayısında en erken varış. Her durak için (h, varış)
    /// listesi: h artarken varış kesin azalır.
    pub fn layers(&self, src: u32, alpha: i64, gamma: i64, delay: i64) -> Layers {
        let mut l = Layers { rec: vec![Rec { h: 0, arr: alpha, seg: src, prev: NONE, t: alpha, older: NONE }], last: vec![NONE; self.segs.len()] };
        l.last[src as usize] = 0;
        let (mut from, mut h) = (0, 0);
        let mut at: Vec<u32> = vec![];
        let mut now = vec![NONE; self.segs.len()];
        while from < l.rec.len() {
            let to = l.rec.len();
            h += 1;
            for i in from..to {
                let r = l.rec[i];
                let ready = r.arr + if h > 1 { delay } else { 0 };
                for a in self.arcs.get(r.seg as usize) {
                    let dep = ready.max(a.b);
                    if dep + gamma > a.e {
                        continue;
                    }
                    let (arr, z) = (dep + gamma, a.to as usize);
                    if l.last[z] != NONE && l.rec[l.last[z] as usize].arr <= arr {
                        continue;
                    }
                    let new = Rec { h, arr, seg: a.to, prev: i as u32, t: dep, older: l.last[z] };
                    if now[z] == NONE {
                        now[z] = l.rec.len() as u32;
                        at.push(a.to);
                        l.rec.push(new);
                    } else if arr < l.rec[now[z] as usize].arr {
                        l.rec[now[z] as usize] = new;
                    }
                }
            }
            for z in at.drain(..) {
                l.last[z as usize] = now[z as usize];
                now[z as usize] = NONE;
            }
            from = to;
        }
        l
    }
}
pub const NONE: u32 = u32::MAX;
#[derive(Clone, Copy, Debug)]
pub struct Rec {
    pub h: u32,
    pub arr: i64,
    pub seg: u32,
    pub prev: u32,
    /// son atlamanın anı
    pub t: i64,
    /// aynı durağın daha az atlamalı, daha geç varan kaydı
    pub older: u32,
}
pub struct Layers {
    pub rec: Vec<Rec>,
    /// en erken varan kayıt
    pub last: Vec<u32>,
}
impl Layers {
    pub fn end(&self, d: u32) -> Option<&Rec> {
        let i = self.last[d as usize];
        (i != NONE).then(|| &self.rec[i as usize])
    }
    /// Çok atlamalıdan aza doğru.
    pub fn all(&self, d: u32) -> impl Iterator<Item = (u32, &Rec)> {
        let mut i = self.last[d as usize];
        std::iter::from_fn(move || {
            (i != NONE).then(|| {
                let k = i;
                i = self.rec[i as usize].older;
                (k, &self.rec[k as usize])
            })
        })
    }
    pub fn least(&self, d: u32) -> Option<u32> {
        self.all(d).last().map(|x| x.0)
    }
}

pub struct Path {
    pub hops: Vec<(i64, u32, u32)>,
    pub start: i64,
    pub arrival: i64,
}
fn to_path(g: &Graph, l: &Layers, mut i: u32, alpha: i64, gamma: i64) -> Path {
    let mut hops = vec![];
    while l.rec[i as usize].prev != NONE {
        let r = l.rec[i as usize];
        hops.push((r.t, g.segs[l.rec[r.prev as usize].seg as usize].node, g.segs[r.seg as usize].node));
        i = r.prev;
    }
    hops.reverse();
    match (hops.first(), hops.last()) {
        (Some(&a), Some(&z)) => Path { start: a.0, arrival: z.0 + gamma, hops },
        _ => Path { hops, start: alpha, arrival: alpha },
    }
}

/// En iyi yollar: öncü, en kısa, en kısa en hızlı, en hızlı en kısa.
pub fn best_paths(s: &Stream, g: &Graph, from: (i64, u32), to: (i64, u32), gamma: i64, delay: i64) -> R<[Option<Path>; 4]> {
    let missing = |(t, v): (i64, u32)| format!("\"{}\" düğümü {} anında mevcut değil", s.names.get(v as usize), s.time(t));
    let a = g.seg_at(from.1, from.0).ok_or_else(|| missing(from))?;
    let d = g.seg_at(to.1, to.0).ok_or_else(|| missing(to))?;
    let (alpha, omega) = (from.0, to.0);
    if omega < alpha {
        return Ok([None, None, None, None]);
    }
    let l = g.layers(a, alpha, gamma, delay);
    let foremost = (l.last[d as usize] != NONE && l.end(d).unwrap().arr <= omega).then(|| to_path(g, &l, l.last[d as usize], alpha, gamma));
    let shortest = l.all(d).filter(|x| x.1.arr <= omega).last().map(|x| to_path(g, &l, x.0, alpha, gamma));
    let (Some(first), Some(least)) = (&foremost, &shortest) else {
        return Ok([None, None, None, None]);
    };
    let took = |p: &Path| if p.hops.is_empty() { 0 } else { p.arrival - p.start };
    let few = least.hops.len() as u32;
    let find = |hops: u32, bound: i64| fastest(g, (a, alpha), (d, omega), (gamma, delay), hops, bound);
    let (fast, short) = (find(u32::MAX, took(first).min(took(least))), find(few, took(least)));
    let make = |(_, h, x): (i64, u32, i64)| {
        let l = g.layers(a, x, gamma, delay);
        let k = l.all(d).find(|x| x.1.h == h).unwrap().0;
        to_path(g, &l, k, x, gamma)
    };
    Ok([foremost, shortest, fast.map(make), short.map(make)])
}

/// a'dan d'ye en çok `hops` atlamalı yolların en iyisi: (süre, atlama, kalkış). `bound`, bilinen bir yolun süresi.
///
/// En iyi kalkış ertelenemeyen kalkıştır: bir bağlantı sonundan (ya da ω'dan) geriye sıkı zincirle
/// belirlenir ve o anda a'dan çıkan bir geçiş vardır. Her kalkışta yalnız eldeki en iyi süre kadar ileri bakılır.
fn fastest(g: &Graph, (a, alpha): (u32, i64), (d, omega): (u32, i64), (gamma, delay): (i64, i64), hops: u32, bound: i64) -> Option<(i64, u32, i64)> {
    use std::sync::atomic::{AtomicI64, Ordering::Relaxed};
    if a == d {
        return Some((0, 0, alpha));
    }
    let hi = omega.min(g.segs[a as usize].e);
    let leave = unite(g.arcs.get(a as usize).iter().filter(|x| x.e - gamma >= x.b).map(|x| Iv::new(2 * x.b, 2 * (x.e - gamma) + 1)).collect());
    let step = gamma + delay;
    let chain = if step > 0 { (bound / step + 1).min(hops as i64).min(g.segs.len() as i64) } else { 1 };
    let mut starts = vec![alpha];
    for &e in g.ends.iter().chain([&omega]) {
        let mut x = e.min(omega) - gamma;
        for _ in 0..chain {
            if x < alpha {
                break;
            }
            if x <= hi && has(&leave, x) {
                starts.push(x);
            }
            x -= step;
        }
    }
    starts.sort_unstable();
    starts.dedup();
    let best = AtomicI64::new(bound);
    let size = starts.len().div_ceil(64).max(16);
    let found = map(starts.len().div_ceil(size), |i| {
        let mut w = Near { rec: vec![], best: vec![NONE; g.segs.len()] };
        let mut out: Option<(i64, u32, i64)> = None;
        for &x in starts[i * size..(i * size + size).min(starts.len())].iter().rev() {
            if let Some((l, h)) = w.look(g, a, d, x, gamma, delay, omega.min(x + best.load(Relaxed)), hops) {
                best.fetch_min(l, Relaxed);
                out = out.into_iter().chain([(l, h, x)]).min();
            }
        }
        out
    });
    found.into_iter().flatten().min()
}
/// Yakın çevre araması: `Graph::layers` ile aynı katmanlar, varış ve atlama sınırıyla; bellek yeniden kullanılır.
struct Near {
    /// (durak, varış)
    rec: Vec<(u32, i64)>,
    best: Vec<u32>,
}
impl Near {
    /// En erken varışın süresi ve o varıştaki en az atlama.
    #[allow(clippy::too_many_arguments)]
    fn look(&mut self, g: &Graph, a: u32, d: u32, x: i64, gamma: i64, delay: i64, mut until: i64, hops: u32) -> Option<(i64, u32)> {
        self.rec.push((a, x));
        self.best[a as usize] = 0;
        let (mut from, mut h, mut hit) = (0, 0, None);
        while from < self.rec.len() && h < hops {
            let to = self.rec.len();
            h += 1;
            for i in from..to {
                let (u, arr) = self.rec[i];
                let ready = arr + if h > 1 { delay } else { 0 };
                for y in g.arcs.get(u as usize) {
                    if y.b + gamma > until {
                        break;
                    }
                    let t = ready.max(y.b) + gamma;
                    if t > y.e || t > until {
                        continue;
                    }
                    let k = self.best[y.to as usize];
                    if k != NONE && self.rec[k as usize].1 <= t {
                        continue;
                    }
                    if k != NONE && k as usize >= to {
                        self.rec[k as usize].1 = t;
                    } else {
                        self.best[y.to as usize] = self.rec.len() as u32;
                        self.rec.push((y.to, t));
                    }
                    if y.to == d {
                        until = t;
                        hit = Some((t - x, h));
                    }
                }
            }
            from = to;
        }
        for (u, _) in self.rec.drain(..) {
            self.best[u as usize] = NONE;
        }
        hit
    }
}

// ── Bütün çiftler ─────────────────────────────────────────────────────────

const LIVE: i64 = i64::MAX;
const NEVER: i64 = i64::MIN;
#[derive(Default, Clone)]
pub struct Summary {
    pub diameter: u32,
    pub lapse: i64,
    pub flood: i64,
    /// istenirse: kaynak × hedef; u32::MAX ve i64::MAX erişilemez
    pub distance: Vec<u32>,
    pub latency: Vec<i64>,
    /// erişilen (kaynak ≠ hedef) çiftler, uzaklık toplamı ve gecikme toplamı
    pub reached: u64,
    pub hops: u64,
    pub lat: i128,
    /// uzaklık ve kaynak başına erişilen düğüm sayıları
    pub histogram: Vec<u64>,
    pub reach: Vec<u32>,
}
impl Summary {
    pub fn merge(&mut self, o: Summary) {
        self.diameter = self.diameter.max(o.diameter);
        self.lapse = self.lapse.max(o.lapse);
        self.flood = self.flood.max(o.flood);
        self.distance.extend(o.distance);
        self.latency.extend(o.latency);
        self.reached += o.reached;
        self.hops += o.hops;
        self.lat += o.lat;
        if self.histogram.len() < o.histogram.len() {
            self.histogram.resize(o.histogram.len(), 0);
        }
        o.histogram.iter().enumerate().for_each(|(i, x)| self.histogram[i] += x);
        self.reach.extend(o.reach);
    }
}

/// Bir kaynak durağın süpürme durumu: her durak için (en geç kalkış, o kalkışla en az atlama).
struct Source {
    src: u32,
    dep: Vec<i64>,
    h: Vec<u32>,
    live: Vec<u32>,
    /// Uzayan canlı uzaklıklar bir sonraki anda ölçülecek (ayrık zaman).
    check: bool,
}
struct Local {
    diameter: u32,
    lapse: i64,
    flood: i64,
}

/// u..z düğümlerinden çıkan yolların özeti. full: tam uzaklık ve gecikme satırları da döner.
///
/// Zaman bir kez süpürülür. Kaynağa o anda bağlı duraklar "canlı"dır (kalkış = şimdi); bağ koptuğunda
/// en geç kalkış o anda donar ve donmuş değerler sonraki bağlantılarla sözlük sırasında yayılır.
pub fn summary(g: &Graph, from: usize, to: usize, full: bool) -> Summary {
    let ns = g.segs.len();
    let mut lat = vec![LIVE; g.n * (to - from)];
    let srcs: Vec<u32> = (g.of[from] as u32..g.of[to] as u32).collect();
    let mut st: Vec<Source> = srcs.iter().map(|&s| Source { src: s, dep: vec![NEVER; ns], h: vec![0; ns], live: vec![], check: false }).collect();
    let mut loc = Local { diameter: 0, lapse: 0, flood: 0 };
    let (mut out, mut inn) = (Adj::new(ns), Adj::new(ns));
    // Olaylar: geçiş başlangıçları (list sırası), bitişleri, kaynak başlangıç ve bitişleri.
    let mut close: Vec<(i64, u32)> = g.list.iter().enumerate().map(|(i, x)| (x.1, i as u32)).collect();
    close.sort_unstable();
    let mut starts: Vec<(i64, usize)> = srcs.iter().enumerate().map(|(i, &s)| (g.segs[s as usize].b, i)).collect();
    let mut stops: Vec<(i64, usize)> = srcs.iter().enumerate().map(|(i, &s)| (g.segs[s as usize].e, i)).collect();
    starts.sort_unstable();
    stops.sort_unstable();
    let (mut a, mut z, mut b, mut e) = (0, 0, 0, 0);
    let mut q: Vec<u32> = vec![];
    let mut moved: Vec<(u32, i64)> = vec![];
    let mut mark = vec![false; ns];
    loop {
        let t = [g.list.get(a).map(|x| x.0), close.get(z).map(|x| x.0), starts.get(b).map(|x| x.0), stops.get(e).map(|x| x.0)].into_iter().flatten().min();
        let Some(t) = t else { break };
        let a0 = a;
        while a < g.list.len() && g.list[a].0 == t {
            let x = g.list[a];
            // Aynı duraklar arasında uçta değen iki geçiş üst üste gelebilir: val sayaçtır.
            for (m, u, v) in [(&mut out, x.2, x.3), (&mut inn, x.3, x.2)] {
                match m.ids[u as usize].binary_search(&v) {
                    Ok(i) => m.val[u as usize][i] += 1,
                    Err(_) => m.add(u, v, 1),
                }
            }
            a += 1;
        }
        let b0 = b;
        while b < starts.len() && starts[b].0 == t {
            b += 1;
        }
        let begun = |s: &Source| starts[b0..b].iter().any(|x| srcs[x.1] == s.src);
        let any_begun = b > b0;
        for (i, s) in st.iter_mut().enumerate() {
            q.clear();
            moved.clear();
            if any_begun && begun(s) {
                s.dep[s.src as usize] = LIVE;
                s.live.push(s.src);
                q.push(s.src);
            }
            for x in &g.list[a0..a] {
                if better(s, x.2, x.3) {
                    q.push(x.2);
                }
            }
            let mut k = 0;
            while k < q.len() {
                let u = q[k] as usize;
                k += 1;
                mark[u] = false;
                for &v in &out.ids[u] {
                    if v != s.src && better(s, u as u32, v) {
                        let v = v as usize;
                        if s.dep[v] != s.dep[u] {
                            moved.push((v as u32, s.dep[v]));
                            if s.dep[u] == LIVE {
                                s.live.push(v as u32);
                            }
                        }
                        (s.dep[v], s.h[v]) = (s.dep[u], s.h[u] + 1);
                        if !mark[v] {
                            mark[v] = true;
                            q.push(v as u32);
                        }
                    }
                }
            }
            if std::mem::take(&mut s.check) {
                loc.diameter = s.live.iter().fold(loc.diameter, |m, &v| m.max(s.h[v as usize]));
            }
            // Bir durak birden çok kez iyileşebilir; ilk kayıt önceki değeri taşır.
            let row = i_row(g, srcs[i], from);
            let first = g.segs[s.src as usize].b;
            moved.sort_by_key(|x| (x.0, x.1));
            moved.dedup_by_key(|x| x.0);
            for &(v, old) in &moved {
                let d = s.dep[v as usize];
                let l = if d == LIVE { 0 } else { t - d };
                let x = &mut lat[row * g.n + g.segs[v as usize].node as usize];
                *x = (*x).min(l);
                loc.lapse = loc.lapse.max(l);
                let x = if old == NEVER { first } else { old + g.discrete as i64 };
                loc.flood = loc.flood.max(t - x);
                loc.diameter = loc.diameter.max(s.h[v as usize]);
            }
        }
        // t'den hemen sonra: t'de biten geçişler kalkar.
        let z0 = z;
        while z < close.len() && close[z].0 == t {
            let x = g.list[close[z].1 as usize];
            for (m, u, v) in [(&mut out, x.2, x.3), (&mut inn, x.3, x.2)] {
                let i = m.ids[u as usize].binary_search(&v).unwrap();
                m.val[u as usize][i] -= 1;
                if m.val[u as usize][i] == 0 {
                    m.del(u, v);
                }
            }
            z += 1;
        }
        let e0 = e;
        while e < stops.len() && stops[e].0 == t {
            e += 1;
        }
        let next = [g.list.get(a).map(|x| x.0), close.get(z).map(|x| x.0)].into_iter().flatten().min();
        // Ayrık zamanda t ile t+1 arasında an yoktur.
        let open = !(g.discrete && next == Some(t + 1));
        for s in st.iter_mut() {
            if s.dep[s.src as usize] != LIVE {
                continue;
            }
            if e > e0 && stops[e0..e].iter().any(|x| srcs[x.1] == s.src) {
                for v in s.live.drain(..) {
                    s.dep[v as usize] = t;
                }
                s.dep[s.src as usize] = NEVER;
                continue;
            }
            let lost = close[z0..z].iter().any(|x| {
                let (_, _, u, v) = g.list[x.1 as usize];
                let (u, v) = (u as usize, v as usize);
                v as u32 != s.src && s.dep[u] == LIVE && s.dep[v] == LIVE && s.h[v] == s.h[u] + 1 && !inn.ids[v].iter().any(|&w| s.dep[w as usize] == LIVE && s.h[w as usize] + 1 == s.h[v])
            });
            if !lost {
                continue;
            }
            // Canlı kümeyi yeniden kur; kopanlar t'de, o andaki uzaklıklarıyla donar.
            let old = std::mem::take(&mut s.live);
            q.clear();
            q.push(s.src);
            mark[s.src as usize] = true;
            let mut dist: Vec<u32> = vec![0];
            let mut k = 0;
            while k < q.len() {
                for &v in &out.ids[q[k] as usize] {
                    if !mark[v as usize] {
                        mark[v as usize] = true;
                        q.push(v);
                        dist.push(dist[k] + 1);
                    }
                }
                k += 1;
            }
            for &v in &old {
                if !mark[v as usize] {
                    s.dep[v as usize] = t;
                }
            }
            for (&v, &d) in q.iter().zip(&dist) {
                mark[v as usize] = false;
                s.h[v as usize] = d;
                if open {
                    loc.diameter = loc.diameter.max(d);
                }
            }
            s.live = q.clone();
            s.check = !open;
        }
    }
    // ∂(u,v): oturumun başından atlama sayısına göre katmanlı en erken varış.
    let mut sum = Summary { diameter: loc.diameter, lapse: loc.lapse, flood: loc.flood, ..Default::default() };
    for u in from..to {
        let mut dist = vec![u32::MAX; g.n];
        for s in g.of[u]..g.of[u + 1] {
            let l = g.layers(s as u32, g.segs[s].b, 0, 0);
            for r in &l.rec {
                let x = &mut dist[g.segs[r.seg as usize].node as usize];
                *x = (*x).min(r.h);
            }
        }
        dist[u] = 0;
        let row = &mut lat[(u - from) * g.n..(u - from + 1) * g.n];
        row[u] = 0;
        let mut k = 0;
        for v in (0..g.n).filter(|&v| v != u && dist[v] != u32::MAX) {
            k += 1;
            sum.hops += dist[v] as u64;
            sum.lat += row[v] as i128;
            if sum.histogram.len() <= dist[v] as usize {
                sum.histogram.resize(dist[v] as usize + 1, 0);
            }
            sum.histogram[dist[v] as usize] += 1;
        }
        sum.reached += k as u64;
        sum.reach.push(k);
        if full {
            sum.distance.extend(dist);
        }
    }
    if full {
        sum.latency = lat;
    }
    sum
}
fn i_row(g: &Graph, src: u32, from: usize) -> usize {
    g.segs[src as usize].node as usize - from
}
#[inline]
fn better(s: &Source, u: u32, v: u32) -> bool {
    let (u, v) = (u as usize, v as usize);
    s.dep[u] > s.dep[v] || (s.dep[u] == s.dep[v] && s.dep[u] != NEVER && s.h[u] + 1 < s.h[v])
}

/// from..to düğümleri; paralel derlemede bütün işlemci çekirdeklerinde.
pub fn summary_all(g: &Graph, from: usize, to: usize, full: bool) -> Summary {
    let size = ((to - from) / 64).clamp(1, 16);
    let mut r = Summary::default();
    for p in map((to - from).div_ceil(size), |i| summary(g, from + i * size, (from + i * size + size).min(to), full)) {
        r.merge(p);
    }
    r
}

/// Güçlü bağlılık: α ≤ ω olan her (α,u), (ω,v) ∈ W için yol var mı. Bunun için G_t her an
/// (yönlü akışta güçlü) bağlı olmalı ve ardışık anlar ortak bir durakla bağlanmalıdır.
pub fn strongly_connected(g: &Graph) -> bool {
    let d = g.discrete;
    let iv = |b: i64, e: i64| if d { Iv::new(2 * b, 2 * e + 2) } else { Iv::new(2 * b, 2 * e + 1) };
    let ns = g.segs.len();
    let mut ev: Vec<(i64, u8, u32, u32)> = vec![];
    for (i, s) in g.segs.iter().enumerate() {
        let x = iv(s.b, s.e);
        ev.push((x.b, 1, i as u32, 0));
        ev.push((x.e, 0, i as u32, 0));
    }
    for &(b, e, u, v) in &g.list {
        let x = iv(b, e);
        ev.push((x.b, 3, u, v));
        ev.push((x.e, 2, u, v));
    }
    ev.sort_unstable();
    let (mut out, mut inn, mut here) = (Adj::new(ns), Adj::new(ns), Present::new(ns));
    let mut seen = vec![false; ns];
    let mut i = 0;
    while i < ev.len() {
        let (k, before) = (ev[i].0, here.list.len());
        let mut left = 0;
        while i < ev.len() && ev[i].0 == k {
            let (_, what, u, v) = ev[i];
            match what {
                0 => {
                    here.del(u);
                    left += 1;
                }
                1 => here.add(u),
                w => {
                    for (m, u, v) in [(&mut out, u, v), (&mut inn, v, u)] {
                        let at = m.ids[u as usize].binary_search(&v);
                        match (w, at) {
                            (3, Ok(i)) => m.val[u as usize][i] += 1,
                            (3, Err(_)) => m.add(u, v, 1),
                            (_, at) => {
                                let i = at.unwrap();
                                m.val[u as usize][i] -= 1;
                                if m.val[u as usize][i] == 0 {
                                    m.del(u, v);
                                }
                            }
                        }
                    }
                }
            }
            i += 1;
        }
        if i == ev.len() {
            break;
        }
        // Önceki hücrenin bütün durakları birlikte bittiyse geleceğe hiçbir yol kalmaz.
        if before > 0 && left == before {
            return false;
        }
        if here.list.is_empty() {
            return false;
        }
        for a in [&out, &inn] {
            let mut q = vec![here.list[0]];
            seen[q[0] as usize] = true;
            let mut k = 0;
            while k < q.len() {
                for &v in &a.ids[q[k] as usize] {
                    if !seen[v as usize] {
                        seen[v as usize] = true;
                        q.push(v);
                    }
                }
                k += 1;
            }
            q.iter().for_each(|&v| seen[v as usize] = false);
            if q.len() != here.list.len() {
                return false;
            }
        }
    }
    true
}

/// C_t(v) = Σ_u ∫ ds / c_t(v,(s,u)). γ = None: maliyet en kısa öncü yolun uzunluğu; Some(γ): erişme süresi + γ·uzunluk (γ zaman biriminde).
pub fn closeness(g: &Graph, v: u32, t: i64, gamma: Option<f64>, scale: f64) -> f64 {
    let Some(s) = g.seg_at(v, t) else { return 0.0 };
    let l = g.layers(s, t, 0, 0);
    let mut sum = Dd::ZERO;
    for d in 0..g.segs.len() as u32 {
        if d == s {
            continue;
        }
        if let Some(r) = l.end(d) {
            let left = Dd::int((g.segs[d as usize].e - r.arr + g.discrete as i64) as i128);
            match gamma {
                None => sum += left.div(Dd::int(r.h as i128)),
                Some(c) => {
                    let c = Dd::int((r.arr - t) as i128).add(Dd::prod(c, scale).mulf(r.h as f64));
                    if c.val() > 0.0 {
                        sum += left.div(c).mulf(scale);
                    }
                }
            }
        }
    }
    sum.div(Dd::new(scale)).val()
}

// ── Erişilebilirlik ve yol ağaçları ───────────────────────────────────────

/// Öncü yollar ağacı: her durağa en erken varış ve o varışı veren tek önceki durak.
pub struct Tree {
    pub root: u32,
    pub arr: Vec<i64>,
    pub prev: Vec<u32>,
}
pub fn foremost_tree(g: &Graph, s: u32, alpha: i64) -> Tree {
    use std::cmp::Reverse;
    let n = g.segs.len();
    let mut t = Tree { root: s, arr: vec![i64::MAX; n], prev: vec![NONE; n] };
    let (mut hop, mut done) = (vec![u32::MAX; n], vec![false; n]);
    t.arr[s as usize] = alpha;
    let mut heap = std::collections::BinaryHeap::from([Reverse((alpha, 0u32, s))]);
    while let Some(Reverse((x, h, i))) = heap.pop() {
        if std::mem::replace(&mut done[i as usize], true) {
            continue;
        }
        for a in g.arcs.get(i as usize) {
            let (at, z) = (x.max(a.b), a.to as usize);
            if at > a.e || done[z] {
                continue;
            }
            if (at, h + 1) < (t.arr[z], hop[z]) {
                (t.arr[z], hop[z], t.prev[z]) = (at, h + 1, i);
                heap.push(Reverse((at, h + 1, a.to)));
            }
        }
    }
    t
}
/// Ağacın durak parçaları.
#[derive(Clone, Copy)]
struct Part {
    seg: u32,
    b: i64,
    e: i64,
    from: u32,
}
/// Ağacın düğüm parçaları → alt akış; her bağlantı tek anlıktır (t = b).
fn tree_stream(s: &Stream, g: &Graph, parts: &[Part]) -> Stream {
    let d = g.discrete;
    let iv = |b: i64, e: i64| if d { Iv::new(2 * b, 2 * e + 2) } else { Iv::new(2 * b, 2 * e + 1) };
    let mut times: Vec<Vec<Iv>> = vec![vec![]; g.n];
    let mut at: std::collections::HashMap<(u32, u32), usize> = Default::default();
    let mut links: Vec<((u32, u32), Vec<Iv>)> = vec![];
    for p in parts {
        let x = g.segs[p.seg as usize];
        times[x.node as usize].push(if p.e == x.e { Iv::new(2 * p.b, x.iv.e) } else { iv(p.b, p.e) });
        if p.from == NONE {
            continue;
        }
        let u = g.segs[p.from as usize].node;
        let k = if !s.directed && at.contains_key(&(x.node, u)) { (x.node, u) } else { (u, x.node) };
        let i = *at.entry(k).or_insert_with(|| {
            links.push((k, vec![]));
            links.len() - 1
        });
        links[i].1.push(iv(p.b, p.b));
    }
    let mut rows = Rows::new();
    times.into_iter().for_each(|x| rows.push(&unite(x)));
    let mut o = s.same_nodes(rows);
    o.weighted = false;
    for ((u, v), ts) in links {
        o.push_link(u, v, &unite(ts), &[]);
    }
    o
}

/// R(r): r'den erişilebilen (t,v) kümesi: (düğüm, başlangıç, bitiş).
pub fn reachable(g: &Graph, t: &Tree) -> Vec<(u32, i64, i64)> {
    g.segs.iter().zip(&t.arr).filter(|x| *x.1 < i64::MAX).map(|(x, &a)| (x.node, a, x.e)).collect()
}

/// Kök r'nin yol ağacı: r'den her öğeye tek yol vardır ve bu yol S'de de en iyisidir.
/// kind: foremost (çağlayan), shortest, fastest. En hızlı yolların hepsini tek ağaçta tutmak her
/// akışta olanaklı değildir; sığmayan düğümler dışarıda kalır.
pub fn path_tree(s: &Stream, g: &Graph, root: u32, alpha: i64, kind: &str) -> Stream {
    match kind {
        "shortest" => shortest_tree(s, g, root, alpha),
        "fastest" => fastest_tree(s, g, root, alpha),
        _ => {
            let t = foremost_tree(g, root, alpha);
            let parts: Vec<Part> = (0..g.segs.len()).filter(|&i| t.arr[i] < i64::MAX).map(|i| Part { seg: i as u32, b: t.arr[i], e: g.segs[i].e, from: t.prev[i] }).collect();
            tree_stream(s, g, &parts)
        }
    }
}
/// İki parça arasında beklenerek geçilemez mi?
fn apart(g: &Graph, x: (i64, i64), y: (i64, i64)) -> bool {
    let (x, y) = if x.0 > y.0 { (y, x) } else { (x, y) };
    y.0 - x.1 > g.discrete as i64
}

fn shortest_tree(s: &Stream, g: &Graph, root: u32, alpha: i64) -> Stream {
    let l = g.layers(root, alpha, 0, 0);
    // Her durağın en az atlamalı kaydı sonuna kadar, ara kayıtlar yalnız gereken son kalkışa kadar tutulur.
    let mut need: Vec<i64> = vec![i64::MIN; l.rec.len()];
    let least: Vec<u32> = (0..g.segs.len() as u32).filter_map(|d| l.least(d)).collect();
    least.iter().for_each(|&i| need[i as usize] = g.segs[l.rec[i as usize].seg as usize].e);
    for &i in &least {
        let mut r = l.rec[i as usize];
        while r.prev != NONE {
            let p = r.prev as usize;
            need[p] = need[p].max(r.t);
            r = l.rec[p];
        }
    }
    let mut order: Vec<usize> = (0..l.rec.len()).filter(|&i| need[i] != i64::MIN).collect();
    order.sort_by_key(|&i| (l.rec[i].h, l.rec[i].arr, i));
    let mut kept: Vec<Vec<(i64, i64)>> = vec![vec![]; g.segs.len()];
    let mut inside = vec![false; l.rec.len()];
    let mut parts = vec![];
    // Ayrık zamanda bitişik iki parça tek mevcudiyet sayılır ve ikinci bir yol doğurur; sonraki parça bırakılır.
    for i in order {
        let r = l.rec[i];
        let me = (r.arr, need[i]);
        if (r.prev != NONE && !inside[r.prev as usize]) || kept[r.seg as usize].iter().any(|&q| !apart(g, me, q)) {
            continue;
        }
        inside[i] = true;
        kept[r.seg as usize].push(me);
        parts.push(Part { seg: r.seg, b: me.0, e: me.1, from: if r.prev == NONE { NONE } else { l.rec[r.prev as usize].seg } });
    }
    tree_stream(s, g, &parts)
}

fn fastest_tree(st: &Stream, g: &Graph, s: u32, alpha: i64) -> Stream {
    let end = g.segs[s as usize].e;
    let mut starts = BTreeSet::from([alpha]);
    let inside = |c: &i64| *c > alpha && *c <= end;
    starts.extend(g.segs.iter().flat_map(|x| [x.b, x.e]).chain(g.list.iter().flat_map(|x| [x.0, x.1])).chain(g.ends.iter().copied()).filter(inside));
    // Kaynağın bağlantısız olduğu anda yola çıkmak, sonraki bağlantısını beklemekten hep yavaştır.
    let leave = unite(g.arcs.get(s as usize).iter().map(|x| Iv::new(2 * x.b, 2 * x.e + 1)).collect());
    let starts: Vec<i64> = starts.into_iter().filter(|&x| has(&leave, x)).collect();
    let runs = map(starts.len(), |i| g.layers(s, starts[i], 0, 0));
    /// a: bu parçaya gelen yolun kalkışı
    #[derive(Clone, Copy)]
    struct Q {
        b: i64,
        e: i64,
        a: i64,
        from: u32,
    }
    let latency = |seg: u32, t: i64| -> i64 {
        if seg == s {
            return 0;
        }
        starts.iter().zip(&runs).filter_map(|(a, l)| l.end(seg).filter(|r| r.arr <= t).map(|r| r.arr - a)).min().unwrap_or(i64::MAX)
    };
    let mut placed: Vec<Vec<Q>> = vec![vec![]; g.segs.len()];
    placed[s as usize].push(Q { b: alpha, e: end, a: i64::MIN, from: NONE });
    let mut goals = vec![];
    for i in 0..g.segs.len() as u32 {
        let lat = latency(i, g.segs[i as usize].e);
        if i == s || lat == i64::MAX {
            continue;
        }
        let mut ways: Vec<(u32, i64, usize)> = (0..runs.len()).filter_map(|k| runs[k].end(i).filter(|r| r.arr - starts[k] == lat).map(|r| (r.h, r.arr, k))).collect();
        ways.sort();
        goals.push((ways[0].0, lat, i, ways));
    }
    goals.sort_by_key(|x| (x.0, x.1, x.2));
    // Yolu ağaca ekler; ağacı ya da en hızlı olma koşulunu bozuyorsa hiçbir şeyi değiştirmez.
    let mut graft = |i: u32, k: usize| -> bool {
        let (a, l) = (starts[k], &runs[k]);
        let mut r = *l.end(i).unwrap();
        let mut need = (i, r.arr, r.arr);
        let mut add: Vec<(u32, Q)> = vec![];
        let mut grow: Option<(u32, usize, i64)> = None;
        let mut rooted = false;
        while r.prev != NONE {
            let prev = l.rec[r.prev as usize];
            let ps = &placed[need.0 as usize];
            let hit: Vec<usize> = (0..ps.len()).filter(|&j| !apart(g, (need.1, need.2), (ps[j].b, ps[j].e))).collect();
            if let Some(&j) = hit.first() {
                let q = ps[j];
                if hit.len() > 1 || q.a != a || q.b > need.1 {
                    return false;
                }
                grow = Some((need.0, j, q.e.max(need.2)));
                rooted = true;
                break;
            }
            if latency(need.0, need.2) != need.1 - a {
                return false;
            }
            add.push((need.0, Q { b: need.1, e: need.2, a, from: prev.seg }));
            need = (prev.seg, prev.arr, r.t);
            if prev.seg == s {
                rooted = true;
                break;
            }
            r = prev;
        }
        if !rooted {
            return false;
        }
        if let Some((seg, j, e)) = grow {
            let ps = &placed[seg as usize];
            let q = ps[j];
            if ps.iter().enumerate().any(|(o, x)| o != j && !apart(g, (q.b, e), (x.b, x.e))) || latency(seg, e) != q.b - q.a {
                return false;
            }
            placed[seg as usize][j].e = e;
        }
        for (seg, q) in add {
            placed[seg as usize].push(q);
        }
        true
    };
    for (_, _, i, ways) in &goals {
        let _ = ways.iter().any(|w| graft(*i, w.2));
    }
    // Yollar yerleştikten sonra her durağın son parçası, yolu hâlâ en hızlıysa durağın sonuna uzar.
    let mut parts = vec![];
    for (i, ps) in placed.iter_mut().enumerate() {
        ps.sort_by_key(|x| x.b);
        let e = g.segs[i].e;
        if let Some(q) = ps.last_mut() {
            if i as u32 != s && latency(i as u32, e) == q.b - q.a {
                q.e = e;
            }
        }
        parts.extend(ps.iter().map(|q| Part { seg: i as u32, b: q.b, e: q.e, from: q.from }));
    }
    tree_stream(st, g, &parts)
}

/// S, kökünden bir ağaç mı: W'nin her öğesine kökten tek basit yol var mı.
pub fn is_tree(g: &Graph, t: &Tree) -> bool {
    if g.segs.iter().zip(&t.arr).any(|(x, &a)| a != x.b) {
        return false;
    }
    let above = |x: u32, y: u32| {
        let mut i = x;
        while i != NONE {
            if i == y {
                return true;
            }
            i = t.prev[i as usize];
        }
        false
    };
    // Ağaçtaki tek anlık giriş ya da ataya dönüş dışındaki her geçiş ikinci bir basit yol verir.
    g.list.iter().all(|&(b, e, i, to)| above(i, to) || (t.prev[to as usize] == i && b == e && b == g.segs[to as usize].b))
}

/// Kümenin durak düzeyindeki karşılığı: her durak için aralıklar. Yollar durakların kapanışında
/// tanımlıdır; kümenin, durağın açık ucuna dayanan parçası o ucu da içerir.
pub fn on_segs(g: &Graph, c: &Cluster) -> Vec<Vec<Iv>> {
    g.segs
        .iter()
        .map(|x| {
            let mut v = meet(c.get(x.node as usize), &[x.iv]);
            if let (Some(a), false) = (v.first_mut(), g.discrete) {
                a.b -= (a.b == x.iv.b && a.b & 1 == 1) as i64;
            }
            if let (Some(z), false) = (v.last_mut(), g.discrete) {
                z.e += (z.e == x.iv.e && z.e & 1 == 0) as i64;
            }
            v
        })
        .collect()
}
