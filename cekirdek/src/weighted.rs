//! [2] bölüm 2: ağırlıklı akış.
use crate::basic::*;
use crate::num::*;
use crate::stream::*;
use crate::sweep::*;
use crate::time::*;

/// Üçlünün değeri: çarpım, aritmetik ve geometrik ortalama, en büyük, en küçük.
pub const KINDS: [&str; 5] = ["product", "mean", "geometric", "max", "min"];

#[inline]
fn values(a: f64, b: f64) -> [Dd; 5] {
    [Dd::prod(a, b), Dd::new(a).add(Dd::new(b)).mulf(0.5), Dd::new((a * b).sqrt()), Dd::new(a.max(b)), Dd::new(a.min(b))]
}

#[derive(Clone, Copy)]
pub struct WNode {
    pub s: Dd,
    pub d: i128,
    pub barrat: Dd,
    pub near: Dd,
    pub room: i128,
    pub closed: [Dd; 5],
    pub all: [Dd; 5],
}
const W0: WNode = WNode { s: Dd::ZERO, d: 0, barrat: Dd::ZERO, near: Dd::ZERO, room: 0, closed: [Dd::ZERO; 5], all: [Dd::ZERO; 5] };

pub struct Weighted {
    pub t: i128,
    pub node: Vec<WNode>,
    pub w_min: f64,
    pub w_max: f64,
    pub sum: Dd,
    pub e: i128,
}
pub fn linear(s: &Stream) -> bool {
    s.weighted && s.lpieces.val.iter().any(|p| p.w0 != p.w1)
}

/// Parçalara göre olaylar: ağırlık değişimi bağlantının çıkıp yeniden girmesidir.
fn piece_stream(s: &Stream) -> (Stream, Vec<Piece>) {
    // Her parça ayrı "bağlantı satırı" gibi süpürülür.
    let mut p = Stream { times: s.times.clone(), names: s.names.clone(), side: s.side.clone(), ..s.like() };
    p.weighted = false;
    let mut ps = vec![];
    for l in 0..s.m() {
        for x in s.link_pieces(l) {
            p.push_link(s.ends[l].0, s.ends[l].1, &[x.iv], &[]);
            ps.push(x);
        }
    }
    (p, ps)
}

/// s yönsüz olmalıdır.
pub fn weighted_all(s: &Stream) -> Weighted {
    let (w_min, w_max) = if s.m() == 0 {
        (0.0, 0.0)
    } else if s.weighted {
        weight_range(&s.lpieces.val)
    } else {
        (1.0, 1.0)
    };
    let (mut sum, mut e) = (Dd::ZERO, 0i128);
    let mut node = if linear(s) { slow(s) } else { fast(s) };
    for l in 0..s.m() {
        let m = measure(s.ltimes.get(l)) as i128;
        let x = weight_integral(&s.link_pieces(l));
        sum += x;
        e += m;
        for v in [s.ends[l].0, s.ends[l].1] {
            node[v as usize].s += x;
            node[v as usize].d += m;
        }
    }
    Weighted { t: s.span() as i128, node, w_min, w_max, sum, e }
}

/// Parça parça sabit ağırlık: değişen bağlantının katıldığı üçlüler eklenir ya da çıkarılır.
fn fast(s: &Stream) -> Vec<WNode> {
    let n = s.n();
    let (p, ps) = piece_stream(s);
    let mut acc = vec![W0; n];
    let mut now = vec![W0; n];
    let mut tri = vec![0i64; n];
    let mut since = vec![0i64; n];
    let mut adj: Vec<(Vec<u32>, Vec<f64>)> = vec![Default::default(); n];
    let mut com = vec![];
    Events::new(&p).run(|c| {
        let t = c.cell.b >> 1;
        let flush = |v: usize, acc: &mut WNode, x: &WNode, since: &mut i64, tri: i64, d: usize| {
            let _ = v;
            let dt = t - *since;
            *since = t;
            if dt == 0 || d < 2 {
                return;
            }
            let f = dt as f64;
            acc.room += (d * (d - 1) / 2) as i128 * dt as i128;
            for k in 0..5 {
                acc.all[k] += x.all[k].mulf(f);
            }
            if tri > 0 {
                acc.near += x.near.mulf(f);
                acc.barrat += x.barrat.mulf(f);
                for k in 0..5 {
                    acc.closed[k] += x.closed[k].mulf(f);
                }
            }
        };
        let mut toggle = |id: u32, on: bool| {
            let (u, v) = p.ends[id as usize];
            let w = ps[id as usize].w0;
            let g = if on { 1.0 } else { -1.0 };
            let (ui, vi) = (u as usize, v as usize);
            com.clear();
            {
                let (a, b) = (&adj[ui], &adj[vi]);
                common(&a.0, &b.0, |x, i, j| com.push((x as usize, a.1[i], b.1[j])));
            }
            for &(x, _, _) in &com {
                flush(x, &mut acc[x], &now[x], &mut since[x], tri[x], adj[x].0.len());
            }
            for (a, z) in [(ui, v), (vi, u)] {
                flush(a, &mut acc[a], &now[a], &mut since[a], tri[a], adj[a].0.len());
                let near = &mut adj[a];
                if !on {
                    let i = near.0.binary_search(&z).unwrap();
                    near.0.remove(i);
                    near.1.remove(i);
                }
                let mut add = [Dd::ZERO; 5];
                for &x in &near.1 {
                    let q = values(w, x);
                    for k in 0..5 {
                        add[k] += q[k];
                    }
                }
                let r = &mut now[a];
                for k in 0..5 {
                    r.all[k] += add[k].mulf(g);
                }
                if near.0.len() + (on as usize) < 2 {
                    r.all = [Dd::ZERO; 5];
                }
                if on {
                    let i = near.0.partition_point(|&q| q < z);
                    near.0.insert(i, z);
                    near.1.insert(i, w);
                }
            }
            for &(x, a, b) in &com {
                // a = ω(ux), b = ω(vx), w = ω(uv)
                for (v, p, q, o) in [(ui, w, a, b), (vi, w, b, a), (x, a, b, w)] {
                    let r = &mut now[v];
                    r.near += Dd::new(g * o);
                    r.barrat += Dd::new(p).add(Dd::new(q)).mulf(2.0 * g);
                    let mut f = values(p, q);
                    f[0] = f[0].mulf(o);
                    for k in 0..5 {
                        r.closed[k] += f[k].mulf(g);
                    }
                    tri[v] += g as i64;
                    if tri[v] == 0 {
                        (r.near, r.barrat, r.closed) = (Dd::ZERO, Dd::ZERO, [Dd::ZERO; 5]);
                    }
                }
            }
        };
        c.link_out.iter().for_each(|x| toggle(x.1, false));
        c.link_in.iter().for_each(|x| toggle(x.1, true));
    });
    acc
}

pub const GL: [(f64, f64); 5] = [(0.0, 0.5688888888888889), (0.5384693101056831, 0.47862867049936647), (-0.5384693101056831, 0.47862867049936647), (0.906179845938664, 0.23692688505618908), (-0.906179845938664, 0.23692688505618908)];
/// ∫f dt için düğüm noktaları: ayrık zamanda her an, sürekli zamanda 5 noktalı Gauss-Legendre
/// (9. dereceye dek tam).
pub fn nodes_of(c: Iv, discrete: bool, f: &mut dyn FnMut(f64, f64)) {
    if discrete {
        for t in c.start()..c.e >> 1 {
            f(t as f64, 1.0);
        }
        return;
    }
    let (b, e) = (c.start() as f64, (c.e >> 1) as f64);
    let (h, m) = ((e - b) / 2.0, (e + b) / 2.0);
    for (x, w) in GL {
        f(m + h * x, h * w);
    }
}

/// Doğrusal değişen ağırlık: her hücrede sayısal integral.
fn slow(s: &Stream) -> Vec<WNode> {
    let (p, ps) = piece_stream(s);
    let mut acc = vec![W0; s.n()];
    let mut ws: Vec<Vec<f64>> = vec![vec![]; s.n()];
    cells(&p, |c, here, adj, _| {
        if c.len() == 0 {
            return;
        }
        nodes_of(c, s.discrete, &mut |t, q| {
            for &v in &here.list {
                let w = &mut ws[v as usize];
                w.clear();
                w.extend(adj.val[v as usize].iter().map(|&x| ps[x as usize].at(t, s.discrete)));
            }
            for &v in &here.list {
                let (ids, w) = (&adj.ids[v as usize], &ws[v as usize]);
                if ids.len() < 2 {
                    continue;
                }
                let r = &mut acc[v as usize];
                for i in 0..ids.len() {
                    for j in i + 1..ids.len() {
                        let f = values(w[i], w[j]);
                        for k in 0..5 {
                            r.all[k] += f[k].mulf(q);
                        }
                    }
                    let u = ids[i] as usize;
                    common(&ids[i + 1..], &adj.ids[u], |_, j, y| {
                        let (a, b, o) = (w[i], w[i + 1 + j], ws[u][y]);
                        r.near += Dd::prod(o, q);
                        r.barrat += Dd::prod(2.0 * (a + b), q);
                        let mut f = values(a, b);
                        f[0] = f[0].mulf(o);
                        for k in 0..5 {
                            r.closed[k] += f[k].mulf(q);
                        }
                    });
                }
            }
        });
        for &v in &here.list {
            let d = adj.deg(v) as i128;
            acc[v as usize].room += d * (d - 1) / 2 * c.len() as i128;
        }
    });
    acc
}

pub struct WMetrics {
    pub w_mean: f64,
    pub d_present: f64,
    pub d_possible: f64,
    pub d_certainty: f64,
    pub tr: [f64; 5],
    pub degree_strength: Option<f64>,
}
pub fn weighted_metrics(s: &Stream, a: &Weighted) -> WMetrics {
    let n = s.n() as i128;
    let tvv = Dd::int(a.t).mul(Dd::int(n * (n - 1) / 2));
    let mut tr = [0.0; 5];
    for k in 0..5 {
        let (mut x, mut y) = (Dd::ZERO, Dd::ZERO);
        for r in &a.node {
            x += r.closed[k];
            y += r.all[k];
        }
        tr[k] = ddiv(x, y);
    }
    let d: Vec<f64> = a.node.iter().map(|r| Dd::int(r.d).val() / s.scale).collect();
    let g: Vec<f64> = a.node.iter().map(|r| r.s.val() / s.scale).collect();
    WMetrics { w_mean: ddiv(a.sum, Dd::int(a.e)), d_present: ddiv(a.sum, Dd::int(a.e).mulf(a.w_max)), d_possible: ddiv(a.sum, tvv.mulf(a.w_max)), d_certainty: ddiv(a.sum, tvv), tr, degree_strength: correlation(&d, &g) }
}
/// strength, ccBarrat, ccDensity ve beş kümelenme.
pub fn weighted_node(a: &Weighted, r: &WNode) -> [f64; 8] {
    let t = Dd::int(a.t);
    // 2·s·(d-1); s ve d, |T|'ye bölünmüş
    let (s, d) = (r.s.div(t), Dd::int(r.d).div(t));
    let den = s.mulf(2.0).mul(d.sub(Dd::new(1.0)));
    let any = a.t != 0;
    let mut o = [if any { s.val() } else { 0.0 }, if any && den.val() > 0.0 { r.barrat.div(t).div(den).val() } else { 0.0 }, ddiv(r.near, Dd::int(r.room).mulf(a.w_max)), 0.0, 0.0, 0.0, 0.0, 0.0];
    for k in 0..5 {
        o[3 + k] = ddiv(r.closed[k], r.all[k]);
    }
    o
}

/// Düğüm ağırlığı: mean, meanPresent, wMin, wMax.
pub fn node_weight(s: &Stream, v: usize) -> [f64; 4] {
    let ps = s.npieces.get(v);
    if ps.is_empty() {
        return [0.0; 4];
    }
    let (x, (lo, hi)) = (weight_integral(ps), weight_range(ps));
    [ddiv(x, Dd::int(s.span() as i128)), ddiv(x, Dd::int(measure(s.times.get(v)) as i128)), lo, hi]
}
pub fn node_weight_total(s: &Stream) -> (f64, f64, f64) {
    if s.npieces.val.is_empty() {
        return (0.0, 0.0, 0.0);
    }
    let (lo, hi) = weight_range(&s.npieces.val);
    (lo, hi, ddiv(weight_integral(&s.npieces.val), Dd::int(measure(&s.times.val) as i128)))
}

/// G_t'nin ağırlıklı ölçüleri: (b, e, strength, weight, tr, nodeWeight).
/// Doğrusal değişen ağırlıkta değer hücrenin ortasındadır.
pub fn weighted_series(s: &Stream, mut out: impl FnMut([f64; 6])) {
    let (mut p, ps) = piece_stream(s);
    // Düğüm ağırlığı değişimleri de hücre sınırıdır.
    if s.node_weighted {
        p.times = Rows::new();
        for v in 0..s.n() {
            p.times.push(&s.npieces.get(v).iter().map(|x| x.iv).collect::<Vec<_>>());
        }
    }
    let ev = Events::new(&p);
    let lin = linear(s) || s.npieces.val.iter().any(|x| x.w0 != x.w1);
    let mut adj = Adj::new(s.n());
    let mut here = Present::new(s.n());
    let (mut links, mut sum, mut all, mut closed, mut tri, mut wedges, mut nw) = (0i64, Dd::ZERO, Dd::ZERO, Dd::ZERO, 0i64, 0i64, Dd::ZERO);
    let at_node = |v: u32, t: f64| -> f64 {
        let r = s.npieces.get(v as usize);
        let i = r.partition_point(|x| ((x.iv.e >> 1) as f64) < t || (x.iv.last(s.discrete) as f64) < t);
        r.get(i.min(r.len() - 1)).map_or(1.0, |x| x.at(t, s.discrete))
    };
    ev.run(|c| {
        let mut toggle = |id: u32, on: bool| {
            let (u, v) = p.ends[id as usize];
            let w = ps[id as usize].w0;
            if !on {
                adj.del(u, v);
                adj.del(v, u);
            }
            if !lin {
                let g = if on { 1.0 } else { -1.0 };
                sum += Dd::new(2.0 * w * g);
                for x in [u, v] {
                    for &q in &adj.val[x as usize] {
                        all += Dd::prod(w, ps[q as usize].w0).mulf(g);
                        wedges += g as i64;
                    }
                }
                let (a, b) = (u as usize, v as usize);
                common(&adj.ids[a], &adj.ids[b], |_, i, j| {
                    let (x, y) = (ps[adj.val[a][i] as usize].w0, ps[adj.val[b][j] as usize].w0);
                    closed += Dd::prod(x, y).mulf(3.0 * w * g);
                    tri += g as i64;
                });
            }
            if on {
                adj.add(u, v, id);
                adj.add(v, u, id);
                links += 1;
            } else {
                links -= 1;
            }
        };
        c.link_out.iter().for_each(|x| toggle(x.1, false));
        for &(k, v) in c.node_out {
            here.del(v);
            if !lin && s.node_weighted {
                let r = s.npieces.get(v as usize);
                nw -= Dd::new(r[r.partition_point(|x| x.iv.e < k)].w0);
            }
        }
        for &(k, v) in c.node_in {
            here.add(v);
            if !lin && s.node_weighted {
                let r = s.npieces.get(v as usize);
                nw += Dd::new(r[r.partition_point(|x| x.iv.b < k)].w0);
            }
        }
        c.link_in.iter().for_each(|x| toggle(x.1, true));
        if links == 0 {
            sum = Dd::ZERO;
        }
        if wedges == 0 {
            all = Dd::ZERO;
        }
        if tri == 0 {
            closed = Dd::ZERO;
        }
        if c.cell.len() == 0 || here.list.is_empty() {
            return;
        }
        let k = Dd::int(here.list.len() as i128);
        let (b, e) = (c.cell.b >> 1, c.cell.e >> 1);
        if lin {
            let t = (b as f64 + c.cell.last(s.discrete) as f64) / 2.0;
            (sum, all, closed, nw) = (Dd::ZERO, Dd::ZERO, Dd::ZERO, Dd::ZERO);
            for &v in &here.list {
                if s.node_weighted {
                    nw += Dd::new(at_node(v, t));
                }
                let (ids, val) = (&adj.ids[v as usize], &adj.val[v as usize]);
                let w = |x: u32| ps[x as usize].at(t, s.discrete);
                for i in 0..ids.len() {
                    let a = w(val[i]);
                    sum += Dd::new(a);
                    for j in i + 1..ids.len() {
                        all += Dd::prod(a, w(val[j]));
                    }
                    let u = ids[i] as usize;
                    common(&ids[i + 1..], &adj.ids[u], |_, j, y| closed += Dd::prod(a, w(val[i + 1 + j])).mulf(w(adj.val[u][y])));
                }
            }
        }
        out([s.time(b), s.time(e), ddiv(sum, k), ddiv(sum, Dd::int(2 * links as i128)), ddiv(closed, all), if s.node_weighted { ddiv(nw, k) } else { 1.0 }]);
    });
}
