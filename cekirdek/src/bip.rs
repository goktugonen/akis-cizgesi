//! [2] bölüm 3: iki parçalı akış.
use crate::num::*;
use crate::stream::*;
use crate::sweep::*;
use crate::time::*;

pub fn need(s: &Stream) -> R<()> {
    s.bipartite.then_some(()).ok_or_else(|| "Bu işlem iki parçalı akış ister".into())
}

pub struct Bip {
    pub n: [f64; 2],
    pub d: [f64; 2],
    pub density: f64,
    pub tr: f64,
}
/// Üst ve alt düğüm sayıları, ortalama dereceler, yoğunluk ve 4'lü kümelenme.
pub fn metrics(s: &Stream) -> R<Bip> {
    need(s)?;
    let nn = s.n();
    let mut deg = vec![0i128; nn];
    let mut e = 0i128;
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let x = measure(s.ltimes.get(l)) as i128;
        deg[u as usize] += x;
        deg[v as usize] += x;
        e += x;
    }
    let t = s.span() as i128;
    let (mut w, mut a) = ([0i128; 2], [Dd::ZERO; 2]);
    for v in 0..nn {
        let (k, p) = ((s.side[v] == BOTTOM) as usize, measure(s.times.get(v)) as i128);
        w[k] += p;
        a[k] += Dd::int(p).mul(Dd::int(deg[v]));
    }
    // N: a-b-c-d yolları; ⋈: a-d bağı da olanlar. Her 4-döngü 8 sıralı dörtlü verir.
    let (mut room, mut paths, mut cycles) = (0i128, 0i128, 0i128);
    let (mut here, mut p, mut c4) = ([0i64; 2], 0i64, 0i64);
    let mut adj = Adj::new(nn);
    Events::new(s).run(|c| {
        let mut toggle = |l: u32, on: bool| {
            let (u, v) = s.ends[l as usize];
            if !on {
                adj.del(u, v);
                adj.del(v, u);
            }
            // u–v dışındaki dereceler
            let (du, dv) = (adj.deg(u) as i64, adj.deg(v) as i64);
            let near = |x: u32| adj.ids[x as usize].iter().map(|&y| adj.deg(y) as i64 - 1).sum::<i64>();
            let mut cyc = 0i64;
            let (a, b) = if adj.ids[u as usize].iter().map(|&y| adj.deg(y)).sum::<usize>() < adj.ids[v as usize].iter().map(|&y| adj.deg(y)).sum::<usize>() { (u, v) } else { (v, u) };
            for &x in &adj.ids[a as usize] {
                common(&adj.ids[x as usize], &adj.ids[b as usize], |_, _, _| cyc += 1);
            }
            let g = if on { 1 } else { -1 };
            p += g * (near(u) + near(v) + du * dv);
            c4 += g * cyc;
            if on {
                adj.add(u, v, l);
                adj.add(v, u, l);
            }
        };
        c.link_out.iter().for_each(|x| toggle(x.1, false));
        c.node_out.iter().for_each(|x| here[(s.side[x.1 as usize] == BOTTOM) as usize] -= 1);
        c.node_in.iter().for_each(|x| here[(s.side[x.1 as usize] == BOTTOM) as usize] += 1);
        c.link_in.iter().for_each(|x| toggle(x.1, true));
        let m = c.cell.len() as i128;
        room += (here[0] * here[1]) as i128 * m;
        paths += p as i128 * m;
        cycles += c4 as i128 * m;
    });
    let avg = |k: usize| ddiv(a[k], Dd::int(t).mul(Dd::int(w[k])));
    Ok(Bip { n: [ratio(w[0], t), ratio(w[1], t)], d: [avg(0), avg(1)], density: ratio(e, room), tr: ratio(4 * cycles, paths) })
}

/// Düğüm başına toplam bağlantı süresi.
fn loads(s: &Stream) -> Vec<i128> {
    let mut x = vec![0i128; s.n()];
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let m = measure(s.ltimes.get(l)) as i128;
        x[u as usize] += m;
        x[v as usize] += m;
    }
    x
}
/// İki uzaklıktaki düğümler: f(u, ortak süre a = Σ_w |T_uw ∩ T_vw|, kesişim aralıkları).
fn second(s: &Stream, inc: &Rows<(u32, u32)>, v: usize, at: &mut Vec<u32>, want: bool, mut f: impl FnMut(u32, i128, Vec<Iv>)) {
    at.resize(s.n(), u32::MAX);
    let mut found: Vec<(u32, i128, Vec<Iv>)> = vec![];
    for &(x, l) in inc.get(v) {
        let a = s.ltimes.get(l as usize);
        for &(u, k) in inc.get(x as usize) {
            if u as usize == v {
                continue;
            }
            let b = s.ltimes.get(k as usize);
            let (a0, b0) = (Iv::new(a[0].b, a[a.len() - 1].e), Iv::new(b[0].b, b[b.len() - 1].e));
            if a0.cut(b0).empty() {
                continue;
            }
            let i = if at[u as usize] == u32::MAX {
                at[u as usize] = found.len() as u32;
                found.push((u, 0, vec![]));
                found.len() - 1
            } else {
                at[u as usize] as usize
            };
            if want {
                let m = meet(a, b);
                found[i].1 += measure(&m) as i128;
                found[i].2.extend(m);
            } else {
                found[i].1 += meet_len(a, b) as i128;
            }
        }
    }
    for (u, a, ivs) in found {
        at[u as usize] = u32::MAX;
        f(u, a, ivs);
    }
}

pub struct Pair {
    pub u: u32,
    pub v: u32,
    pub jaccard: f64,
    pub common: f64,
}
/// Aynı taraftaki, ortak komşusu olan çiftler (ötekilerin iki değeri de 0'dır).
pub fn jaccard_pairs(s: &Stream, side: u8) -> R<Vec<Pair>> {
    need(s)?;
    let (load, inc, t) = (loads(s), s.incident(), s.span() as i128);
    let vs: Vec<usize> = (0..s.n()).filter(|&v| s.side[v] == side).collect();
    let chunk = 256;
    let out = map(vs.len().div_ceil(chunk), |c| {
        let (mut at, mut out) = (vec![], vec![]);
        for &v in &vs[c * chunk..(c * chunk + chunk).min(vs.len())] {
            let from = out.len();
            second(s, &inc, v, &mut at, false, |u, a, _| {
                if u as usize > v && a > 0 {
                    out.push(Pair { u: v as u32, v: u, jaccard: ratio(a, load[u as usize] + load[v] - a), common: ratio(a, t) });
                }
            });
            out[from..].sort_by_key(|p| p.v);
        }
        out
    });
    Ok(out.into_iter().flatten().collect())
}

/// Jaccard tabanlı kümelenme ve artıklık (redundancy).
pub fn node(s: &Stream) -> R<Vec<[f64; 2]>> {
    need(s)?;
    let n = s.n();
    // Artıklık: v'nin komşu çiftlerinden, v dışında da ortak komşusu olanlar.
    let mut red = Lazy::<2>::new(n);
    let mut adj = Adj::new(n);
    let mut cn: FxMap<u64, (u32, u64)> = Default::default(); // ortak komşu sayısı ve numaraları toplamı
    let mut end = 0;
    Events::new(s).run(|c| {
        let t = c.cell.b >> 1;
        end = t;
        let mut toggle = |l: u32, on: bool| {
            let (u, v) = s.ends[l as usize];
            if !on {
                adj.del(u, v);
                adj.del(v, u);
            }
            for (a, w) in [(u, v), (v, u)] {
                // w'nin öteki komşuları x: (a,x) çiftinin ortak komşusu w eklenir ya da çıkar.
                let mut num = 0;
                for &x in &adj.ids[w as usize] {
                    let r = cn.entry(pair(a, x)).or_insert((0, 0));
                    if on {
                        if r.0 == 1 {
                            red.add(r.1 as usize, t, 0, 1);
                        }
                        r.0 += 1;
                        r.1 += w as u64;
                        num += (r.0 > 1) as i64;
                    } else {
                        num -= (r.0 > 1) as i64;
                        r.0 -= 1;
                        r.1 -= w as u64;
                        if r.0 == 1 {
                            red.add(r.1 as usize, t, 0, -1);
                        } else if r.0 == 0 {
                            cn.remove(&pair(a, x));
                        }
                    }
                }
                red.add(w as usize, t, 0, num);
                let d = adj.deg(w) as i64;
                red.add(w as usize, t, 1, if on { d } else { -d });
            }
            if on {
                adj.add(u, v, l);
                adj.add(v, u, l);
            }
        };
        c.link_out.iter().for_each(|x| toggle(x.1, false));
        c.link_in.iter().for_each(|x| toggle(x.1, true));
    });
    let red = red.close(end);
    let (load, inc) = (loads(s), s.incident());
    let chunk = 256;
    let out = map(n.div_ceil(chunk), |c| {
        let mut at = vec![];
        (c * chunk..(c * chunk + chunk).min(n))
            .map(|v| {
                let (mut size, mut sum) = (0i128, Dd::ZERO);
                second(s, &inc, v, &mut at, true, |u, a, ivs| {
                    if ivs.is_empty() {
                        return;
                    }
                    size += measure(&unite(ivs)) as i128;
                    let both = meet_len(s.times.get(u as usize), s.times.get(v)) as i128;
                    let any = load[u as usize] + load[v] - a;
                    if any != 0 {
                        sum += Dd::int(both).mul(Dd::int(a)).div(Dd::int(any));
                    }
                });
                [ddiv(sum, Dd::int(size)), ratio(red[v][0], red[v][1])]
            })
            .collect::<Vec<_>>()
    });
    Ok(out.into_iter().flatten().collect())
}

/// (a,b,v,c,d) beşlilerinde a ile d'nin başka bir ortak komşusu olanların payı: düğüm başına ve genel.
pub fn fives(s: &Stream) -> R<(Vec<f64>, f64)> {
    need(s)?;
    let n = s.n();
    let mut acc = Lazy::<2>::new(n);
    let mut depth = vec![0u8; n];
    let mut end = 0;
    cells(s, |c, _, adj, touched| {
        let t = c.b >> 1;
        end = end.max(c.e >> 1);
        // Bir bağlantı değişikliği en çok 3 adım ötedeki düğümün beşlilerini etkiler.
        let mut ball: Vec<u32> = touched.to_vec();
        ball.iter().for_each(|&v| depth[v as usize] = 1);
        let mut i = 0;
        while i < ball.len() {
            let v = ball[i];
            i += 1;
            if depth[v as usize] == 4 {
                continue;
            }
            for &u in &adj.ids[v as usize] {
                if depth[u as usize] == 0 {
                    depth[u as usize] = depth[v as usize] + 1;
                    ball.push(u);
                }
            }
        }
        for &v in &ball {
            depth[v as usize] = 0;
            let l = &adj.ids[v as usize];
            let (mut num, mut den) = (0i64, 0i64);
            for (k, &i) in l.iter().enumerate() {
                for &j in &l[k + 1..] {
                    for &a in &adj.ids[i as usize] {
                        for &d in &adj.ids[j as usize] {
                            if a == v || d == v || a == d {
                                continue;
                            }
                            den += 1;
                            num += other(&adj.ids[a as usize], &adj.ids[d as usize], i, j) as i64;
                        }
                    }
                }
            }
            acc.set(v as usize, t, [num, den]);
        }
    });
    let r = acc.close(end);
    let (a, b) = r.iter().fold((0, 0), |x, y| (x.0 + y[0], x.1 + y[1]));
    Ok((r.iter().map(|x| ratio(x[0], x[1])).collect(), ratio(a, b)))
}
/// a ve b'nin i, j dışında ortak öğesi var mı?
fn other(a: &[u32], b: &[u32], i: u32, j: u32) -> bool {
    let (mut p, mut q) = (0, 0);
    while p < a.len() && q < b.len() {
        let (x, y) = (a[p], b[q]);
        if x == y && x != i && x != j {
            return true;
        }
        p += (x <= y) as usize;
        q += (y <= x) as usize;
    }
    false
}

// ── İzdüşüm ───────────────────────────────────────────────────────────────

/// [2]'de yalnız ağırlıksız izdüşüm ve ortak komşu sayısı vardır; jaccard ve global [2]'deki iki
/// Jaccard katsayısının ağırlık olarak kullanılmasıdır; ötekiler ağ yazınındaki ölçülerin G_t'ye uygulanmasıdır.
pub const WEIGHTS: [&str; 15] = ["none", "count", "jaccard", "global", "dice", "cosine", "overlap", "newman", "resource", "adamic", "mean", "product", "min", "max", "weightedCosine"];

/// Parçalı sabit iki işlevin değiştiği her yerde böler: p'nin her parçasında a ve b'nin değerleriyle f.
fn refine(p: &[Piece], a: &[Piece], b: &[Piece], f: impl Fn(f64, f64, f64) -> f64, out: &mut Vec<Piece>) {
    let (mut i, mut j) = (0, 0);
    for x in p {
        let mut k = x.iv.b;
        while k < x.iv.e {
            while a[i].iv.e <= k {
                i += 1;
            }
            while b[j].iv.e <= k {
                j += 1;
            }
            let e = x.iv.e.min(a[i].iv.e).min(b[j].iv.e);
            let w = f(x.w0, a[i].w0, b[j].w0);
            match out.last_mut() {
                Some(l) if l.iv.e == k && l.w0 == w => l.iv.e = e,
                _ => out.push(Piece::flat(Iv::new(k, e), w)),
            }
            k = e;
        }
    }
}

pub fn projection(s: &Stream, side: u8, kind: &str) -> R<Stream> {
    need(s)?;
    if !WEIGHTS.contains(&kind) {
        return Err(format!("Bilinmeyen izdüşüm ağırlığı: \"{kind}\""));
    }
    let uses = matches!(kind, "mean" | "product" | "min" | "max" | "weightedCosine") && s.weighted;
    if uses && kind != "mean" && crate::weighted::linear(s) {
        return Err("Bu izdüşüm ağırlığı, zamanla doğrusal değişen bağlantı ağırlıklarında kullanılamaz; ortalamayı seçin".into());
    }
    let d = s.discrete;
    let mut out = s.like();
    (out.bipartite, out.weighted) = (false, kind != "none");
    let mut id = vec![u32::MAX; s.n()];
    for v in 0..s.n() {
        if s.side[v] != side {
            continue;
        }
        let i = out.names.len() as u32;
        id[v] = i;
        out.names.push(s.names.get(v));
        out.side.push(0);
        out.times.push(s.times.get(v));
        if s.node_weighted {
            out.npieces.push(s.npieces.get(v));
        }
        for (from, to) in [(&s.label, &mut out.label), (&s.group, &mut out.group)] {
            if let Some(x) = from.get(&(v as u32)) {
                to.insert(i, x.clone());
            }
        }
    }
    let inc = s.incident();
    let by_degree = matches!(kind, "newman" | "resource" | "adamic");
    // Her ortak komşu, iki komşusunun birlikte bağlı olduğu süre için bir parça üretir.
    let hubs: Vec<usize> = (0..s.n()).filter(|&w| s.side[w] != side && inc.get(w).len() > 1).collect();
    let rows = map(hubs.len(), |h| {
        let mut ps: Vec<(u32, Piece)> = vec![];
        for &(a, l) in inc.get(hubs[h]) {
            if uses {
                ps.extend(s.lpieces.get(l as usize).iter().map(|&p| (id[a as usize], p)));
            } else {
                ps.extend(s.ltimes.get(l as usize).iter().map(|&iv| (id[a as usize], Piece::flat(iv, 1.0))));
            }
        }
        let mut out: Vec<(u64, Piece)> = vec![];
        if by_degree {
            // Payı komşu sayısı k belirler: k değiştiğinde bütün çiftlerin payı değişir.
            let mut ev: Vec<(i64, bool, u32)> = ps.iter().flat_map(|&(a, p)| [(p.iv.b, true, a), (p.iv.e, false, a)]).collect();
            ev.sort_unstable();
            let (mut live, mut i) = (Vec::<u32>::new(), 0);
            while i < ev.len() {
                let k = ev[i].0;
                while i < ev.len() && ev[i].0 == k {
                    if ev[i].1 {
                        live.push(ev[i].2)
                    } else {
                        let at = live.iter().position(|&x| x == ev[i].2).unwrap();
                        live.swap_remove(at);
                    }
                    i += 1;
                }
                if live.len() < 2 {
                    continue;
                }
                let x = live.len() as f64;
                let w = match kind {
                    "newman" => 1.0 / (x - 1.0),
                    "resource" => 1.0 / x,
                    _ => 1.0 / x.ln(),
                };
                let iv = Iv::new(k, ev[i].0);
                for a in 0..live.len() {
                    for b in a + 1..live.len() {
                        out.push((pair(live[a], live[b]), Piece::flat(iv, w)));
                    }
                }
            }
            return out;
        }
        ps.sort_by_key(|x| (x.1.iv, x.0));
        let mut live: Vec<(u32, Piece)> = vec![];
        for (a, p) in ps {
            live.retain(|x| x.1.iv.e > p.iv.b);
            for (b, q) in &live {
                let iv = p.iv.cut(q.iv);
                let w = |t: i64| {
                    let (x, y) = (p.at(t as f64, d), q.at(t as f64, d));
                    match kind {
                        "mean" => (x + y) / 2.0,
                        "product" | "weightedCosine" => x * y,
                        "min" => x.min(y),
                        "max" => x.max(y),
                        _ => 1.0,
                    }
                };
                out.push((pair(a, *b), Piece { iv, w0: w(iv.start()), w1: w(iv.last(d)) }));
            }
            live.push((a, p));
        }
        out
    });
    let mut rows: Vec<(u64, Piece)> = rows.into_iter().flatten().collect();
    rows.sort_by_key(|x| (x.0, x.1.iv));
    // Benzerlik paydaları: düğümün o andaki derecesi ya da ağırlık kareleri toplamı.
    let scaled = matches!(kind, "jaccard" | "dice" | "cosine" | "overlap" | "weightedCosine");
    let mut size: Vec<Vec<Piece>> = vec![];
    if scaled {
        size.resize(out.n(), vec![]);
        for v in 0..s.n() {
            if id[v] != u32::MAX {
                let mut ps = vec![];
                for &(_, l) in inc.get(v) {
                    if uses {
                        ps.extend(s.lpieces.get(l as usize).iter().map(|p| Piece::flat(p.iv, p.w0 * p.w0)));
                    } else {
                        ps.extend(s.ltimes.get(l as usize).iter().map(|&iv| Piece::flat(iv, 1.0)));
                    }
                }
                size[id[v] as usize] = sum_pieces(ps, d, true);
            }
        }
    }
    let load = if kind == "global" { loads(s) } else { vec![] };
    let mut back = vec![0u32; out.n()];
    id.iter().enumerate().for_each(|(v, &i)| if i != u32::MAX { back[i as usize] = v as u32 });
    let mut i = 0;
    while i < rows.len() {
        let key = rows[i].0;
        let mut j = i;
        while j < rows.len() && rows[j].0 == key {
            j += 1;
        }
        let ps: Vec<Piece> = rows[i..j].iter().map(|x| x.1).collect();
        let (u, v) = unpair(key);
        let ts = unite(ps.iter().map(|p| p.iv).collect());
        let ps = match kind {
            "none" => vec![],
            "global" => {
                let a: i128 = ps.iter().map(|p| p.iv.len() as i128).sum();
                let w = ratio(a, load[back[u as usize] as usize] + load[back[v as usize] as usize] - a);
                ts.iter().map(|&iv| Piece::flat(iv, w)).collect()
            }
            _ => {
                let sum = sum_pieces(ps, d, true);
                if scaled {
                    let mut o = vec![];
                    let f = |x: f64, a: f64, b: f64| match kind {
                        "jaccard" => x / (a + b - x),
                        "dice" => 2.0 * x / (a + b),
                        "overlap" => x / a.min(b),
                        _ => {
                            let q = (a * b).sqrt();
                            x / if q == 0.0 { 1.0 } else { q }
                        }
                    };
                    refine(&sum, &size[u as usize], &size[v as usize], f, &mut o);
                    o
                } else {
                    sum
                }
            }
        };
        out.push_link(u, v, &ts, &ps);
        i = j;
    }
    Ok(out)
}
