//! [1] bölüm 3-9: boyutlar, yoğunluk, derece, kümelenme. Toplamların tamamı tam sayıdır;
//! yuvarlama yalnız sonucu yazarken yapılır.
use crate::num::*;
use crate::stream::*;
use crate::sweep::*;
use crate::time::*;

#[derive(Clone, Default)]
pub struct NodeAcc {
    pub pres: i128,
    pub deg: i128,
    pub room: i128,
    pub tri: i128,
    pub wedge: i128,
    pub cct: Dd,
}
#[derive(Clone, Copy, Default)]
pub struct Cell {
    pub b: i64,
    pub e: i64,
    pub nodes: i64,
    pub links: i64,
    pub tri: i64,
    pub wedge: i64,
    /// Σ_v cc_v(t), 2^-90 vuruşla
    pub cc: i128,
}
pub struct Basics {
    pub t: i128,
    pub w: i128,
    pub e: i128,
    pub pairs: i128,
    pub tri: i128,
    pub wedge: i128,
    pub kl: i128,
    pub cct: Dd,
    pub ccs: Dd,
    pub node: Vec<NodeAcc>,
}

/// Bütün temel integraller tek süpürmede. Bir bağlantı değişince yalnız iki ucu ve
/// ortak komşuları güncellenir. s yönsüz olmalıdır.
pub fn basics(s: &Stream, mut series: impl FnMut(&Cell)) -> Basics {
    debug_assert!(!s.directed);
    let n = s.n();
    let mut node = vec![NodeAcc::default(); n];
    #[derive(Clone, Copy, Default)]
    struct Now {
        since: i64,
        tri: i64,
        cc: i128,
    }
    let mut now = vec![Now::default(); n];
    let mut adj: Vec<Vec<u32>> = vec![vec![]; n];
    let (mut k, mut l, mut tri, mut wedge, mut cc) = (0i64, 0i64, 0i64, 0i64, 0i128);
    let mut room = vec![0i128; n];
    let mut others = 0i128; // ∫(k-1)dt
    let mut b = Basics { t: s.span() as i128, w: 0, e: 0, pairs: 0, tri: 0, wedge: 0, kl: 0, cct: Dd::ZERO, ccs: Dd::ZERO, node: vec![] };
    let flush = |r: &mut NodeAcc, x: &mut Now, d: i64, t: i64| {
        let dt = (t - x.since) as i128;
        x.since = t;
        if dt == 0 || d == 0 {
            return;
        }
        r.deg += d as i128 * dt;
        if d > 1 {
            let w = d * (d - 1) / 2;
            r.wedge += w as i128 * dt;
            if x.tri > 0 {
                r.tri += x.tri as i128 * dt;
                r.cct += Dd::int(x.tri as i128 * dt).div(Dd::int(w as i128));
            }
        }
    };
    let mut shared = vec![];
    Events::new(s).run(|c| {
        let t = c.cell.b >> 1;
        let mut toggle = |id: u32, on: bool| {
            let (u, v) = s.ends[id as usize];
            let (ui, vi) = (u as usize, v as usize);
            shared.clear();
            common(&adj[ui], &adj[vi], |x, _, _| shared.push(x));
            let g = if on { 1i64 } else { -1 };
            let x = shared.len() as i64 * g;
            for (i, dt, dd) in [(ui, x, 1i64), (vi, x, 1)].into_iter().chain(shared.iter().map(|&w| (w as usize, g, 0))) {
                let d = adj[i].len() as i64;
                flush(&mut node[i], &mut now[i], d, t);
                let r = &mut now[i];
                r.tri += dt;
                let d2 = d + dd * g;
                let (w1, w2) = (d * (d - 1) / 2, d2 * (d2 - 1) / 2);
                wedge += w2 - w1;
                tri += dt;
                let f = frac90(r.tri, w2);
                cc += f - r.cc;
                r.cc = f;
            }
            for (a, z) in [(ui, v), (vi, u)] {
                let a = &mut adj[a];
                if on {
                    let i = if a.last().map_or(true, |&q| q < z) { a.len() } else { a.partition_point(|&q| q < z) };
                    a.insert(i, z);
                } else {
                    let i = a.binary_search(&z).unwrap();
                    a.remove(i);
                }
            }
            l += g;
        };
        c.link_out.iter().for_each(|x| toggle(x.1, false));
        for &(_, v) in c.node_out {
            room[v as usize] += others;
            k -= 1;
        }
        for &(_, v) in c.node_in {
            room[v as usize] -= others;
            k += 1;
        }
        c.link_in.iter().for_each(|x| toggle(x.1, true));
        let m = c.cell.len() as i128;
        if m == 0 || k == 0 {
            return;
        }
        let (kk, ll) = (k as i128, l as i128);
        others += (kk - 1) * m;
        b.w += kk * m;
        b.e += ll * m;
        b.pairs += kk * (kk - 1) / 2 * m;
        b.tri += tri as i128 * m;
        b.wedge += wedge as i128 * m;
        b.kl += kk * ll * m;
        if tri > 0 {
            b.cct += Dd::int(kk * m * tri as i128).div(Dd::int(wedge as i128));
            b.ccs += from90(cc).mul(Dd::int(m));
        }
        series(&Cell { b: c.cell.b >> 1, e: c.cell.e >> 1, nodes: k, links: l, tri, wedge, cc });
    });
    for (v, r) in node.iter_mut().enumerate() {
        r.pres = measure(s.times.get(v)) as i128;
        r.room = room[v];
    }
    b.node = node;
    b
}

pub struct Metrics {
    pub cov: f64,
    pub n: f64,
    pub m: f64,
    pub k: f64,
    pub l: f64,
    pub uniformity: f64,
    pub compactness: f64,
    pub density: f64,
    pub d_v: f64,
    pub d_t: f64,
    pub d_s: f64,
    pub d_exp: f64,
    pub cc_v: f64,
    pub cc_t: f64,
    pub cc_s: f64,
    pub tr: f64,
    pub size_t: f64,
    pub size_v: usize,
    pub size_w: f64,
    pub size_e: f64,
    pub link_stream: bool,
    pub graph: bool,
}

/// S'nin kendi yönlülüğüyle ölçü adları aynı kalsın diye bağlantı süreleri yönsüz görünümden gelir.
pub fn metrics(s: &Stream, b: &Basics) -> Metrics {
    let nv = s.n() as i128;
    let vv = nv * (nv - 1) / 2;
    let (mut dv, mut ccv) = (Dd::ZERO, Dd::ZERO);
    for r in &b.node {
        if r.deg != 0 {
            dv += Dd::int(r.pres).mul(Dd::int(r.deg));
        }
        if r.tri != 0 {
            ccv += Dd::int(r.pres).mul(Dd::int(r.tri)).div(Dd::int(r.wedge));
        }
    }
    let union_all = (nv - 1) * b.w - b.pairs;
    let (mut lo, mut hi, mut alive) = (i64::MAX, i64::MIN, 0i128);
    for r in s.times.iter() {
        if let (Some(a), Some(z)) = (r.first(), r.last()) {
            lo = lo.min(a.b >> 1);
            hi = hi.max(z.e >> 1);
            alive += 1;
        }
    }
    let span = if alive > 0 { (hi - lo) as i128 } else { 0 };
    let link_stream = s.times.iter().all(|x| s.is_t(x));
    let (t, w) = (Dd::int(b.t), Dd::int(b.w));
    Metrics {
        cov: ratio(b.w, b.t * nv),
        n: ratio(b.w, b.t),
        m: ratio(b.e, b.t),
        k: if nv > 0 { Dd::int(b.w).div(Dd::int(nv)).div(Dd::new(s.scale)).val() } else { 0.0 },
        l: if vv > 0 { Dd::int(b.e).div(Dd::int(vv)).div(Dd::new(s.scale)).val() } else { 0.0 },
        uniformity: ratio(b.pairs, union_all),
        compactness: ratio(b.w, span * alive),
        density: ratio(b.e, b.pairs),
        d_v: ddiv(dv, t.mul(w)),
        d_t: ddiv(Dd::int(2 * b.kl), w.mul(Dd::int(nv))),
        d_s: ratio(2 * b.e, b.t * nv),
        d_exp: ratio(2 * b.e, b.w),
        cc_v: ddiv(ccv, w),
        cc_t: ddiv(b.cct, w),
        cc_s: ddiv(b.ccs, t.mul(Dd::int(nv))),
        tr: ratio(b.tri, b.wedge),
        size_t: s.dur(b.t),
        size_v: s.n(),
        size_w: s.dur(b.w),
        size_e: s.dur(b.e),
        link_stream,
        graph: link_stream && s.ltimes.iter().all(|x| s.is_t(x)),
    }
}

/// Düğüm ölçüleri: presence, n, density, degree, expDegree, cc, ccMeanPresent, ccMeanAll.
pub fn node_row(s: &Stream, b: &Basics, v: usize) -> [f64; 8] {
    let r = &b.node[v];
    [s.dur(r.pres), ratio(r.pres, b.t), ratio(r.deg, r.room), ratio(r.deg, b.t), ratio(r.deg, r.pres), ratio(r.tri, r.wedge), ddiv(r.cct, Dd::int(r.pres)), ddiv(r.cct, Dd::int(b.t))]
}
pub const NODE_COLS: [&str; 8] = ["presence", "n", "density", "degree", "expDegree", "cc", "ccMeanPresent", "ccMeanAll"];

/// Anlık ölçüler: k, l, d, dExp, density, cc, ccMean.
pub fn cell_row(nv: usize, c: &Cell) -> [f64; 7] {
    let (nv, k, l) = (nv as i128, c.nodes as i128, c.links as i128);
    [ratio(k, nv), ratio(2 * l, nv * (nv - 1)), ratio(2 * l, nv), ratio(2 * l, k), ratio(2 * l, k * (k - 1)), ratio(c.tri as i128, c.wedge as i128), if c.nodes == 0 { 0.0 } else { from90(c.cc).div(Dd::int(k)).val() }]
}
pub const CELL_COLS: [&str; 7] = ["k", "l", "d", "dExp", "density", "cc", "ccMean"];

/// Bir çiftin ölçüleri: presence, m, density, uniformity.
pub fn pair_row(s: &Stream, times: &[Iv], u: usize, v: usize) -> [f64; 4] {
    let (tu, tv) = (s.times.get(u), s.times.get(v));
    let (p, both) = (measure(times) as i128, meet_len(tu, tv) as i128);
    let any = measure(tu) as i128 + measure(tv) as i128 - both;
    [s.dur(p), ratio(p, s.span() as i128), ratio(p, both), ratio(both, any)]
}

/// ∫ω dt, vuruş cinsinden; ayrık zamanda anlar üzerinden toplam.
pub fn weight_integral(ps: &[Piece]) -> Dd {
    let mut x = Dd::ZERO;
    for p in ps {
        let (s, e) = (p.w0 + p.w1, p.iv.len() as f64);
        x += if p.w0 == p.w1 { Dd::prod(p.w0, e) } else { Dd::prod(s, e).mulf(0.5) };
    }
    x
}
pub fn weight_range(ps: &[Piece]) -> (f64, f64) {
    ps.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |(a, b), p| (a.min(p.w0).min(p.w1), b.max(p.w0).max(p.w1)))
}

/// G_t ve ona bağlı ölçüler.
pub struct Instant {
    pub nodes: Vec<(u32, f64)>,
    pub links: Vec<(u32, u32, f64)>,
    pub cell: Cell,
    /// nodes sırasıyla derece ve cc
    pub deg: Vec<(usize, f64)>,
}
pub fn instant(s0: &Stream, t: i64) -> Instant {
    let mut slot = vec![u32::MAX; s0.n()];
    let mut nodes = vec![];
    let tf = t as f64;
    for v in 0..s0.n() {
        if let Some(i) = find(s0.times.get(v), t) {
            slot[v] = nodes.len() as u32;
            let w = if s0.node_weighted { s0.npieces.get(v).iter().find(|p| p.iv.has(t)).map_or(1.0, |p| p.at(tf, s0.discrete)) } else { 1.0 };
            let _ = i;
            nodes.push((v as u32, w));
        }
    }
    let mut links = vec![];
    let mut adj: Vec<Vec<u32>> = vec![vec![]; nodes.len()];
    for (l, &(u, v)) in s0.ends.iter().enumerate() {
        if !has(s0.ltimes.get(l), t) {
            continue;
        }
        let w = if s0.weighted { s0.lpieces.get(l).iter().find(|p| p.iv.has(t)).map_or(1.0, |p| p.at(tf, s0.discrete)) } else { 1.0 };
        links.push((u, v, w));
        if u != v {
            adj[slot[u as usize] as usize].push(slot[v as usize]);
            adj[slot[v as usize] as usize].push(slot[u as usize]);
        }
    }
    let mut m = 0;
    for a in &mut adj {
        a.sort_unstable();
        a.dedup();
        m += a.len() as i64;
    }
    let mut cell = Cell { b: t, e: t, nodes: nodes.len() as i64, links: m / 2, ..Default::default() };
    let deg = adj
        .iter()
        .map(|a| {
            let d = a.len() as i64;
            let mut x = 0i64;
            for &u in a {
                common(a, &adj[u as usize], |_, _, _| x += 1);
            }
            let (x, w) = (x / 2, d * (d - 1) / 2);
            cell.tri += x;
            cell.wedge += w;
            cell.cc += frac90(x, w);
            (a.len(), ratio(x as i128, w as i128))
        })
        .collect();
    Instant { nodes, links, cell, deg }
}
