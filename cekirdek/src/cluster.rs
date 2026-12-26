//! Kümeler C ⊆ W, alt akışlar ve akıştan akış üreten işlemler ([1] bölüm 4-6, 14).
use crate::num::*;
use crate::stream::*;
use crate::time::*;
use std::collections::HashMap;

/// Düğüm başına zaman; boş satır, düğümün kümede olmadığını gösterir.
pub type Cluster = Rows<Iv>;

pub fn cluster(s: &Stream, items: Vec<(u32, Vec<Iv>)>) -> Cluster {
    let mut own: Vec<Vec<Iv>> = vec![vec![]; s.n()];
    for (v, x) in items {
        own[v as usize].extend(x);
    }
    let mut c = Rows::new();
    for (v, x) in own.into_iter().enumerate() {
        c.push(&meet(&unite(x), s.times.get(v)));
    }
    c
}
pub fn whole(s: &Stream) -> Cluster {
    s.times.clone()
}
pub fn complement(s: &Stream, c: &Cluster) -> Cluster {
    let mut o = Rows::new();
    for v in 0..s.n() {
        o.push(&minus(s.times.get(v), c.get(v)));
    }
    o
}

/// S(C): V ve T değişmez.
pub fn induce(s: &Stream, c: &Cluster) -> Stream {
    let mut o = s.same_nodes(c.clone());
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let (a, b) = (c.get(u as usize), c.get(v as usize));
        if a.is_empty() || b.is_empty() {
            continue;
        }
        let ts = meet(s.ltimes.get(l), &meet(a, b));
        let ps = if s.weighted { clip_pieces(s.lpieces.get(l), &ts, s.discrete) } else { vec![] };
        o.push_link(u, v, &ts, &ps);
    }
    o
}

/// Yalnız tutulan düğümler, yeni sıra numaralarıyla.
pub fn keep(s: &Stream, keep: &[bool]) -> Stream {
    let mut o = s.like();
    let mut id = vec![u32::MAX; s.n()];
    for v in (0..s.n()).filter(|&v| keep[v]) {
        let i = o.names.len() as u32;
        id[v] = i;
        o.names.push(s.names.get(v));
        o.side.push(s.side[v]);
        o.times.push(s.times.get(v));
        if s.node_weighted {
            o.npieces.push(s.npieces.get(v));
        }
        if let Some(x) = s.label.get(&(v as u32)) {
            o.label.insert(i, x.clone());
        }
        if let Some(x) = s.group.get(&(v as u32)) {
            o.group.insert(i, x.clone());
        }
    }
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let (a, b) = (id[u as usize], id[v as usize]);
        if a != u32::MAX && b != u32::MAX {
            o.push_link(a, b, s.ltimes.get(l), if s.weighted { s.lpieces.get(l) } else { &[] });
        }
    }
    o
}

pub fn sub(s: &Stream, nodes: Option<&[bool]>, time: Option<Vec<Iv>>, c: Option<Cluster>) -> Stream {
    let given = c.is_some();
    let mut c = c.unwrap_or_else(|| whole(s));
    let mut t = s.t.clone();
    if let Some(x) = time {
        t = meet(&t, &unite(x));
        let mut o = Rows::new();
        c.iter().for_each(|r| o.push(&meet(r, &t)));
        c = o;
    }
    let mut o = if given || t != s.t { induce(s, &c) } else { s.clone() };
    o.t = t;
    match nodes {
        Some(k) => keep(&o, k),
        None => o,
    }
}

pub struct Degrees {
    pub internal: f64,
    pub external: f64,
    pub avg: f64,
    /// (düğüm, küme içi, küme dışı derece)
    pub nodes: Vec<(u32, f64, f64)>,
    pub neighborhood: Vec<(u32, Vec<Iv>)>,
}
pub fn degrees(s: &Stream, c: &Cluster) -> Degrees {
    let t = s.span() as i128;
    let mut own = vec![(0i128, 0i128); s.n()];
    let mut near: HashMap<u32, Vec<Iv>> = HashMap::new();
    for (l, &(a, b)) in s.ends.iter().enumerate() {
        for (v, u) in [(a, b), (b, a)] {
            if c.get(v as usize).is_empty() {
                continue;
            }
            let reach = meet(s.ltimes.get(l), c.get(v as usize));
            let i = meet_len(&reach, c.get(u as usize)) as i128;
            own[v as usize].0 += i;
            own[v as usize].1 += measure(&reach) as i128 - i;
            near.entry(u).or_default().extend(reach);
        }
    }
    let (mut int, mut ext) = (0i128, 0i128);
    let mut neighborhood: Vec<(u32, Vec<Iv>)> = near.into_iter().map(|(u, x)| (u, unite(x))).collect();
    neighborhood.sort_by_key(|x| x.0);
    for (u, ts) in &neighborhood {
        let i = meet_len(ts, c.get(*u as usize)) as i128;
        int += i;
        ext += measure(ts) as i128 - i;
    }
    let (mut w, mut avg) = (0i128, Dd::ZERO);
    let mut nodes = vec![];
    for v in 0..s.n() {
        let x = c.get(v);
        if !x.is_empty() {
            let m = measure(x) as i128;
            w += m;
            avg += Dd::int(m).mul(Dd::int(own[v].0));
            nodes.push((v as u32, ratio(own[v].0, t), ratio(own[v].1, t)));
        }
    }
    Degrees { internal: ratio(int, t), external: ratio(ext, t), avg: ddiv(avg, Dd::int(w).mul(Dd::int(t))), nodes, neighborhood }
}

/// Küme içi ve kümeler arası yoğunluk; aile üyeleri çakışabilir.
pub fn family(s: &Stream, f: &[Cluster]) -> (f64, f64) {
    let (mut ia, mut ib, mut ea, mut eb) = (0i128, 0i128, 0i128, 0i128);
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let ts = s.ltimes.get(l);
        for (x, y) in [(u as usize, v as usize), (v as usize, u as usize)] {
            let a: Vec<Vec<Iv>> = f.iter().map(|c| if c.get(x).is_empty() { vec![] } else { meet(ts, c.get(x)) }).collect();
            for (i, a) in a.iter().enumerate() {
                if a.is_empty() {
                    continue;
                }
                for (j, c) in f.iter().enumerate() {
                    let m = meet_len(a, c.get(y)) as i128;
                    if i == j {
                        ia += m
                    } else {
                        ea += m
                    }
                }
            }
        }
    }
    // Σ_{x≠y} |A_x ∩ B_y| = ∫|A_t||B_t|dt - Σ_x |A_x ∩ B_x|
    for (i, a) in f.iter().enumerate() {
        for (j, b) in f.iter().enumerate() {
            let m = product(a, b) - (0..s.n()).map(|x| meet_len(a.get(x), b.get(x)) as i128).sum::<i128>();
            if i == j {
                ib += m
            } else {
                eb += m
            }
        }
    }
    (ratio(ia, ib), ratio(ea, eb))
}
/// ∫|A_t|·|B_t| dt
fn product(a: &Cluster, b: &Cluster) -> i128 {
    let mut ev: Vec<(i64, i64, i64)> = vec![];
    for (c, k) in [(a, 0), (b, 1)] {
        for x in &c.val {
            ev.push((x.b >> 1, 1 - k, k));
            ev.push((x.e >> 1, k - 1, -k));
        }
    }
    ev.sort_unstable();
    let (mut x, mut y, mut at, mut s) = (0i128, 0i128, 0, 0i128);
    for (t, p, q) in ev {
        s += x * y * (t - at) as i128;
        (x, y, at) = (x + p as i128, y + q as i128, t);
    }
    s
}

/// ikisi birden kümede olan her çift o anda bağlı mı (iki parçalı akışta üst-alt çiftleri).
pub fn is_clique(s0: &Stream, c: &Cluster) -> bool {
    let und = if s0.bipartite { s0.undirected() } else { s0.mutual() };
    let s = induce(&und, c);
    let (mut k, mut l, mut ok) = ([0i64; 2], 0i64, true);
    let side = |v: u32| (s.bipartite && s.side[v as usize] == BOTTOM) as usize;
    crate::sweep::Events::new(&s).run(|x| {
        x.node_out.iter().for_each(|v| k[side(v.1)] -= 1);
        x.node_in.iter().for_each(|v| k[side(v.1)] += 1);
        l += x.link_in.len() as i64 - x.link_out.len() as i64;
        ok &= x.cell.empty() || l == if s.bipartite { k[0] * k[1] } else { k[0] * (k[0] - 1) / 2 };
    });
    ok
}

pub fn quotient(s: &Stream, names: &[String], f: &[Cluster]) -> Stream {
    let mut o = s.like();
    (o.weighted, o.node_weighted, o.bipartite) = (false, false, false);
    for (k, c) in names.iter().zip(f) {
        o.names.push(k);
        o.side.push(0);
        o.times.push(&unite(c.val.clone()));
    }
    let mut at: HashMap<(u32, u32), Vec<Iv>> = HashMap::new();
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        for (x, y) in [(u as usize, v as usize), (v as usize, u as usize)] {
            for i in 0..f.len() {
                if f[i].get(x).is_empty() {
                    continue;
                }
                let a = meet(s.ltimes.get(l), f[i].get(x));
                for j in i + 1..f.len() {
                    let ts = meet(&a, f[j].get(y));
                    if !ts.is_empty() {
                        at.entry((i as u32, j as u32)).or_default().extend(ts);
                    }
                }
            }
        }
    }
    let mut rows: Vec<_> = at.into_iter().collect();
    rows.sort_by_key(|x| x.0);
    for ((i, j), ts) in rows {
        o.push_link(i, j, &unite(ts), &[]);
    }
    o
}

/// Çizgi akışı. Ağırlıklı akışta düğüm ağırlığı, karşılık geldiği bağlantının ağırlığıdır.
pub fn line(s: &Stream) -> Stream {
    let mut o = s.like();
    (o.weighted, o.node_weighted, o.bipartite) = (false, s.weighted, false);
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        o.names.push(&format!("{}–{}", s.names.get(u as usize), s.names.get(v as usize)));
        o.side.push(0);
        o.times.push(s.ltimes.get(l));
        if s.weighted {
            o.npieces.push(s.lpieces.get(l));
        }
    }
    // Farklı iki bağlantı en çok bir uçta buluşur, bu yüzden çift bir kez görülür.
    for r in s.incident().iter() {
        for (i, &(_, a)) in r.iter().enumerate() {
            for &(_, b) in &r[i + 1..] {
                o.push_link(a, b, &meet(s.ltimes.get(a as usize), s.ltimes.get(b as usize)), &[]);
            }
        }
    }
    o
}

/// Δ çözümlemesi: her öğe Δ/2 kadar iki yana genişler; weighted ise ağırlık, penceredeki süredir.
pub fn delta(s: &Stream, d: i64, weighted: bool) -> R<Stream> {
    if d < 0 {
        return Err("Δ sıfır ya da büyük olmalı".into());
    }
    if s.t.len() != 1 {
        return Err("Δ çözümlemesi T tek aralık olduğunda tanımlıdır".into());
    }
    let (disc, h) = (s.discrete, d / 2);
    let t0 = s.t[0];
    let (lo, hi) = (t0.start() + (d + 1) / 2, t0.last(disc) - (d + 1) / 2);
    if hi < lo || (hi == lo && !disc) {
        return Err("Δ, akışın süresinden küçük olmalı".into());
    }
    let mk = |b: i64, e: i64| if disc { Iv::new(2 * b, 2 * e + 2) } else { Iv::new(2 * b, 2 * e + 1) };
    let t = vec![mk(lo, hi)];
    let grow = |ts: &[Iv]| meet(&unite(ts.iter().map(|x| Iv::new(x.b - 2 * h, x.e + 2 * h)).collect()), &t);
    let trap = |ts: &[Iv]| {
        let mut ps = vec![];
        for x in ts {
            let (b, e, one) = (x.start(), x.last(disc), disc as i64);
            let f = |t: i64| ((t + h).min(e) - (t - h).max(b) + one).max(0) as f64 / s.scale;
            let mut p = [b - h, b + h, e - h, e + h];
            p.sort_unstable();
            let mut q: Vec<i64> = p.to_vec();
            q.dedup();
            if q.len() == 1 {
                ps.push(Piece { iv: mk(q[0], q[0]), w0: f(q[0]), w1: f(q[0]) });
            }
            for i in 0..q.len() - 1 {
                let end = if disc && i + 2 != q.len() { q[i + 1] - 1 } else { q[i + 1] };
                ps.push(Piece { iv: mk(q[i], end), w0: f(q[i]), w1: f(end) });
            }
        }
        clip_pieces(&sum_pieces(ps, disc, false), &t, disc)
    };
    let mut times = Rows::new();
    s.times.iter().for_each(|x| times.push(&grow(x)));
    let mut base = s.clone();
    base.node_weighted = false;
    let mut o = base.same_nodes(times);
    o.t = t.clone();
    (o.weighted, o.node_weighted) = (weighted, weighted);
    if weighted {
        for v in 0..s.n() {
            o.npieces.push(&clip_pieces(&trap(s.times.get(v)), o.times.get(v), disc));
        }
    }
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let x = s.ltimes.get(l);
        o.push_link(u, v, &grow(x), &if weighted { trap(x) } else { vec![] });
    }
    Ok(o)
}

/// Parçanın ağırlığı τ ve üstü olan kısmı.
fn cut_at(p: &Piece, tau: f64, d: bool) -> Option<Iv> {
    if p.w0 >= tau && p.w1 >= tau {
        return Some(p.iv);
    }
    if p.w0 < tau && p.w1 < tau {
        return None;
    }
    let (b, e) = (p.iv.start(), p.iv.last(d));
    let x = Dd::new(tau).sub(Dd::new(p.w0)).div(Dd::new(p.w1).sub(Dd::new(p.w0))).mul(Dd::int((e - b) as i128)).val();
    let up = p.w0 < tau;
    let iv = match (d, up) {
        (true, true) => Iv::new(2 * (b + (x - 1e-9).ceil() as i64), p.iv.e),
        (true, false) => Iv::new(p.iv.b, 2 * (b + (x + 1e-9).floor() as i64 + 1)),
        (false, true) => Iv::new(2 * (b + x.round() as i64), p.iv.e),
        (false, false) => Iv::new(p.iv.b, 2 * (b + x.round() as i64) + 1),
    };
    (!iv.empty()).then_some(iv)
}
/// S_τ: ağırlığı τ ve üstü olan bağlantı anları; node_tau verilirse düğümler de süzülür.
pub fn threshold(s: &Stream, tau: Option<f64>, node_tau: Option<f64>) -> Stream {
    let above = |ps: &[Piece], x: f64| unite(ps.iter().filter_map(|p| cut_at(p, x, s.discrete)).collect());
    let times = match node_tau {
        None => s.times.clone(),
        Some(x) => {
            let mut r = Rows::new();
            (0..s.n()).for_each(|v| r.push(&above(&s.node_pieces(v), x)));
            r
        }
    };
    let mut base = s.like();
    (base.weighted, base.node_weighted) = (false, false);
    let mut o = Stream { names: s.names.clone(), side: s.side.clone(), label: s.label.clone(), group: s.group.clone(), times, ..base };
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let mut ts = match tau {
            Some(x) if s.weighted => above(s.lpieces.get(l), x),
            Some(x) if x > 1.0 => vec![],
            _ => s.ltimes.get(l).to_vec(),
        };
        if node_tau.is_some() {
            ts = meet(&ts, &meet(o.times.get(u as usize), o.times.get(v as usize)));
        }
        o.push_link(u, v, &ts, &[]);
    }
    o
}

/// İki akışı ortak ölçeğe taşır; düğüm adlarını eşler: b'deki sıra → a'daki sıra.
fn align(a: &mut Stream, b: &mut Stream) -> R<Vec<Option<u32>>> {
    if a.discrete != b.discrete || a.directed != b.directed {
        return Err("İki akışın zaman türü ve yönlülüğü aynı olmalı".into());
    }
    let (x, y) = (a.scale, b.scale);
    if x != y {
        // Ortak kat; ikili ölçeklerde büyük olan, ondalıklarda en küçük ortak kat.
        let g = |mut p: f64, mut q: f64| {
            while q > 0.5 {
                (p, q) = (q, p % q);
            }
            p
        };
        let l = x / g(x, y) * y;
        a.rescale((l / x).round() as i64);
        b.rescale((l / y).round() as i64);
    }
    let at = a.names.index();
    Ok((0..b.n()).map(|v| at.get(b.names.get(v)).copied()).collect())
}
pub fn intersect(mut a: Stream, mut b: Stream) -> R<Stream> {
    let to = align(&mut a, &mut b)?;
    let mut from = vec![None; a.n()];
    to.iter().enumerate().for_each(|(i, x)| if let Some(v) = x { from[*v as usize] = Some(i) });
    let mut times = Rows::new();
    for v in 0..a.n() {
        times.push(&from[v].map_or(vec![], |w| meet(a.times.get(v), b.times.get(w))));
    }
    let mut o = a.same_nodes(times);
    o.t = meet(&a.t, &b.t);
    let at: HashMap<(u32, u32), u32> = b.ends.iter().enumerate().filter_map(|(i, &(u, v))| Some(((to[u as usize]?, to[v as usize]?), i as u32))).collect();
    for (l, &(u, v)) in a.ends.iter().enumerate() {
        let k = at.get(&(u, v)).or_else(|| if a.directed { None } else { at.get(&(v, u)) });
        if let Some(&k) = k {
            let ts = meet(a.ltimes.get(l), b.ltimes.get(k as usize));
            let ps = if a.weighted { clip_pieces(a.lpieces.get(l), &ts, a.discrete) } else { vec![] };
            o.push_link(u, v, &ts, &ps);
        }
    }
    let k: Vec<bool> = from.iter().map(|x| x.is_some()).collect();
    Ok(keep(&o, &k))
}
pub fn union(mut a: Stream, mut b: Stream) -> R<Stream> {
    let to = align(&mut a, &mut b)?;
    let d = a.discrete;
    let mut o = a.like();
    (o.weighted, o.node_weighted) = (a.weighted || b.weighted, a.node_weighted || b.node_weighted);
    o.t = unite([&a.t[..], &b.t[..]].concat());
    (o.names, o.side, o.label, o.group) = (a.names.clone(), a.side.clone(), a.label.clone(), a.group.clone());
    let mut from = vec![None; a.n()];
    let mut id = vec![];
    for (i, x) in to.iter().enumerate() {
        let v = x.unwrap_or_else(|| {
            o.names.push(b.names.get(i));
            o.side.push(b.side[i]);
            from.push(None);
            o.names.len() as u32 - 1
        });
        from[v as usize] = Some(i);
        id.push(v);
        if o.side[v as usize] == 0 {
            o.side[v as usize] = b.side[i];
        }
        for (p, q) in [(&b.label, &mut o.label), (&b.group, &mut o.group)] {
            if let Some(x) = p.get(&(i as u32)) {
                q.entry(v).or_insert_with(|| x.clone());
            }
        }
    }
    for v in 0..o.n() {
        let x = if v < a.n() { a.times.get(v) } else { &[] };
        let y = from[v].map_or(&[][..], |w| b.times.get(w));
        o.times.push(&unite([x, y].concat()));
        if o.node_weighted {
            let mut ps = if v < a.n() { a.node_pieces(v) } else { vec![] };
            ps.extend(from[v].map_or(vec![], |w| b.node_pieces(w)));
            let ps = clip_pieces(&sum_pieces(ps, d, false), o.times.get(v), d);
            o.npieces.push(&ps);
        }
    }
    let at = a.link_index();
    let mut mate: Vec<Option<usize>> = vec![None; a.m()];
    let mut rest = vec![];
    for (i, &(u, v)) in b.ends.iter().enumerate() {
        let (u, v) = (id[u as usize], id[v as usize]);
        match at.get(&(u, v)).or_else(|| if a.directed { None } else { at.get(&(v, u)) }) {
            Some(&l) => mate[l as usize] = Some(i),
            None => rest.push((u, v, i)),
        }
    }
    for (l, &(u, v)) in a.ends.iter().enumerate() {
        match mate[l] {
            None => o.push_link(u, v, a.ltimes.get(l), &a.link_pieces(l)),
            Some(k) => {
                let ts = unite([a.ltimes.get(l), b.ltimes.get(k)].concat());
                let ps = if o.weighted { sum_pieces([a.link_pieces(l), b.link_pieces(k)].concat(), d, false) } else { vec![] };
                o.push_link(u, v, &ts, &ps);
            }
        }
    }
    for (u, v, i) in rest {
        o.push_link(u, v, b.ltimes.get(i), &b.link_pieces(i));
    }
    Ok(o)
}
