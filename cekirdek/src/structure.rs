//! Klikler, çekirdekler, bağlı bileşenler ([1] bölüm 7, 15 ve 11).
use crate::num::*;
use crate::stream::*;
use crate::sweep::*;
use crate::time::*;

// ── En büyük kompakt klikler ──────────────────────────────────────────────

pub struct Clique {
    pub nodes: Vec<u32>,
    pub iv: Iv,
}
/// Bir bağlantının başladığı anda onunla başlayabilecek kliklerin arandığı yerel çizge.
struct Job {
    u: u32,
    v: u32,
    iv: Iv,
    ys: Vec<u32>,
    /// u ve v'ye bağların ikisinin de sürdüğü son kesim
    f: Vec<i64>,
    /// uv, f[i] kesiminde biten bir yardımcı olmayan ya da yardımcı bağ: sıkılık için uç değerler
    fu: Vec<i64>,
    fv: Vec<i64>,
    /// ys çiftlerinin bitişi (yoksa i64::MIN)
    end: Vec<i64>,
    /// aynı kesimde daha önce işlenen bağlantı mı: ys-u, ys-v ve ys çiftleri
    eu: Vec<bool>,
    ev: Vec<bool>,
    early: Vec<bool>,
}

/// En büyük kompakt klikler [b,e]×X, |X| ≥ 2. Her klik, içindeki bir bağlantının başladığı anda
/// başlar ve bir bağlantının bittiği anda biter. İki parçalı akışta aynı taraftaki düğümler, birlikte
/// mevcut oldukları sürece bağlı sayılır; başlangıcı yine gerçek bir bağ verir.
pub fn cliques(s: &Stream, limit: usize, min: usize, mut progress: impl FnMut(f64)) -> Vec<Clique> {
    let mut l: Vec<(Iv, u32)> = Vec::with_capacity(s.ltimes.val.len());
    for (i, r) in s.ltimes.iter().enumerate() {
        l.extend(r.iter().map(|&iv| (iv, i as u32)));
    }
    l.sort_by_key(|x| (x.0.b, x.1));
    let mut close: Vec<(i64, u32)> = l.iter().map(|x| (x.0.e, x.1)).collect();
    sort(&mut close);
    // val: canlı bağlantının l'deki sırası
    let mut adj = Adj::new(s.n());
    let (mut out, mut jobs, mut load, mut c) = (vec![], Vec::<Job>::new(), 0usize, 0);
    let bip = s.bipartite;
    let run = |jobs: &mut Vec<Job>, out: &mut Vec<Clique>| {
        let found = map(jobs.len(), |i| jobs[i].solve(limit, min));
        jobs.clear();
        out.extend(found.into_iter().flatten().take(limit - out.len()));
        out.len() < limit
    };
    let mut i = 0;
    while i < l.len() {
        let b = l[i].0.b;
        while c < close.len() && close[c].0 <= b {
            let (u, v) = s.ends[close[c].1 as usize];
            adj.del(u, v);
            adj.del(v, u);
            c += 1;
        }
        let mut j = i;
        while j < l.len() && l[j].0.b == b {
            let (u, v) = s.ends[l[j].1 as usize];
            adj.add(u, v, j as u32);
            adj.add(v, u, j as u32);
            j += 1;
        }
        let until = |v: u32| {
            let t = s.times.get(v as usize);
            t[t.partition_point(|x| x.e <= b)].e
        };
        for q in i..j {
            let iv = l[q].0;
            let (u, v) = s.ends[l[q].1 as usize];
            let early = |r: u32| (r as usize) >= i && (r as usize) < q;
            let mut k = Job { u, v, iv, ys: vec![], f: vec![], fu: vec![], fv: vec![], end: vec![], eu: vec![], ev: vec![], early: vec![] };
            let mut put = |y: u32, a: i64, ea: bool, b: i64, eb: bool| {
                k.ys.push(y);
                k.f.push(a.min(b));
                k.fu.push(a);
                k.fv.push(b);
                k.eu.push(ea);
                k.ev.push(eb);
            };
            let (au, av) = (&adj.ids[u as usize], &adj.ids[v as usize]);
            let ends = if bip { [until(u), until(v)] } else { [0, 0] };
            if bip {
                for (x, &y) in av.iter().enumerate().filter(|x| *x.1 != u) {
                    let r = adj.val[v as usize][x];
                    put(y, ends[0].min(until(y)), false, l[r as usize].0.e, early(r));
                }
                for (x, &y) in au.iter().enumerate().filter(|x| *x.1 != v) {
                    let r = adj.val[u as usize][x];
                    put(y, l[r as usize].0.e, early(r), ends[1].min(until(y)), false);
                }
            } else {
                common(au, av, |y, x, z| {
                    let (p, r) = (adj.val[u as usize][x], adj.val[v as usize][z]);
                    put(y, l[p as usize].0.e, early(p), l[r as usize].0.e, early(r));
                });
            }
            let n = k.ys.len();
            k.end = vec![i64::MIN; n * n];
            k.early = vec![false; n * n];
            for x in 0..n {
                for y in x + 1..n {
                    let (p, r) = (k.ys[x], k.ys[y]);
                    let (e, o) = if bip && s.side[p as usize] == s.side[r as usize] {
                        (until(p).min(until(r)), false)
                    } else if let Some(z) = adj.get(p, r) {
                        (l[z as usize].0.e, early(z))
                    } else {
                        continue;
                    };
                    (k.end[x * n + y], k.end[y * n + x]) = (e, e);
                    (k.early[x * n + y], k.early[y * n + x]) = (o, o);
                }
            }
            load += 1 + n * n;
            jobs.push(k);
            if load > 1 << 20 || jobs.len() > 1 << 15 {
                load = 0;
                if !run(&mut jobs, &mut out) {
                    return out;
                }
                progress(q as f64 / l.len() as f64);
            }
        }
        i = j;
    }
    run(&mut jobs, &mut out);
    out
}

type Bits = Vec<u64>;
impl Job {
    fn solve(&self, limit: usize, min: usize) -> Vec<Clique> {
        let n = self.ys.len();
        let e0 = self.iv.e;
        let mut ends: Vec<i64> = vec![e0];
        for i in 0..n {
            ends.push(self.f[i]);
            for j in i + 1..n {
                ends.push(self.end[i * n + j]);
            }
        }
        ends.retain(|&e| e != i64::MIN && e <= e0);
        ends.sort_unstable();
        ends.dedup();
        let mut out = vec![];
        for x in ends.into_iter().rev() {
            let words = n.div_ceil(64);
            let mut p: Bits = vec![0; words];
            let mut nb: Vec<Bits> = vec![vec![0; words]; n];
            for i in 0..n {
                if self.f[i] < x {
                    continue;
                }
                p[i / 64] |= 1 << (i % 64);
                for j in 0..n {
                    if j != i && self.f[j] >= x && self.end[i * n + j] >= x {
                        nb[i][j / 64] |= 1 << (j % 64);
                    }
                }
            }
            let mut r = vec![];
            self.rec(&nb, x, &mut r, p, vec![0; words], e0 == x, limit, min, &mut out);
            if out.len() >= limit {
                break;
            }
        }
        out
    }
    /// Pivotlu Bron-Kerbosch. tight: klikteki bir bağ tam x'te bitiyor.
    #[allow(clippy::too_many_arguments)]
    fn rec(&self, nb: &[Bits], x: i64, r: &mut Vec<usize>, mut p: Bits, mut ex: Bits, tight: bool, limit: usize, min: usize, out: &mut Vec<Clique>) {
        let n = self.ys.len();
        if p.iter().chain(&ex).all(|&w| w == 0) {
            if tight && r.len() + 2 >= min {
                let mut nodes: Vec<u32> = r.iter().map(|&i| self.ys[i]).chain([self.u, self.v]).collect();
                nodes.sort_unstable();
                out.push(Clique { nodes, iv: Iv::new(self.iv.b, x) });
            }
            return;
        }
        let mut best = (-1i64, 0usize);
        for (k, (&a, &b)) in p.iter().zip(&ex).enumerate() {
            let mut w = a | b;
            while w != 0 {
                let y = k * 64 + w.trailing_zeros() as usize;
                w &= w - 1;
                let c = nb[y].iter().zip(&p).map(|(a, b)| (a & b).count_ones() as i64).sum();
                if c > best.0 {
                    best = (c, y);
                }
            }
        }
        let todo: Bits = p.iter().zip(&nb[best.1]).map(|(a, b)| a & !b).collect();
        for (k, &w) in todo.iter().enumerate() {
            let mut w = w;
            while w != 0 {
                let y = k * 64 + w.trailing_zeros() as usize;
                w &= w - 1;
                // Aynı anda başlayan daha önceki bir bağı içeren klik, o bağdan zaten bulunur.
                let dup = self.eu[y] || self.ev[y] || r.iter().any(|&z| self.early[y * n + z]);
                if !dup {
                    let t = tight || self.fu[y] == x || self.fv[y] == x || r.iter().any(|&z| self.end[y * n + z] == x);
                    let and = |s: &Bits| s.iter().zip(&nb[y]).map(|(a, b)| a & b).collect::<Bits>();
                    let (p2, x2) = (and(&p), and(&ex));
                    r.push(y);
                    self.rec(nb, x, r, p2, x2, t, limit, min, out);
                    r.pop();
                    if out.len() >= limit {
                        return;
                    }
                }
                p[y / 64] &= !(1 << (y % 64));
                ex[y / 64] |= 1 << (y % 64);
            }
        }
    }
}

// ── Çekirdekler ───────────────────────────────────────────────────────────

/// Düğüm başına (çekirdek sayısı, aralık); ardışık eş değerler birleşiktir.
/// Bir bağlantı değişikliği yalnız K = min(çekirdek) düzeyindeki komşuluğu etkiler.
pub fn cores(s: &Stream) -> Rows<(u32, Iv)> {
    let n = s.n();
    const OFF: u32 = u32::MAX;
    let mut adj = Adj::new(n);
    let (mut core, mut was, mut since) = (vec![0u32; n], vec![OFF; n], vec![0i64; n]);
    let mut here = vec![false; n];
    let (mut mark, mut cd) = (vec![0u32; n], vec![0i64; n]);
    let mut stamp = 0u32;
    let mut dirty: Vec<u32> = vec![];
    let mut out: Vec<(usize, (u32, Iv))> = vec![];
    Events::new(s).run(|c| {
        for &(_, l) in c.link_out {
            let (u, v) = s.ends[l as usize];
            adj.del(u, v);
            adj.del(v, u);
            let k = core[u as usize].min(core[v as usize]);
            let mut q: Vec<u32> = [u, v].into_iter().filter(|&x| core[x as usize] == k).collect();
            while let Some(x) = q.pop() {
                if core[x as usize] != k {
                    continue;
                }
                let d = adj.ids[x as usize].iter().filter(|&&y| core[y as usize] >= k).count() as u32;
                if d < k {
                    core[x as usize] = k - 1;
                    dirty.push(x);
                    q.extend(adj.ids[x as usize].iter().filter(|&&y| core[y as usize] == k));
                }
            }
        }
        for &(_, v) in c.node_out {
            here[v as usize] = false;
            core[v as usize] = 0;
            dirty.push(v);
        }
        for &(_, v) in c.node_in {
            here[v as usize] = true;
            dirty.push(v);
        }
        for &(_, l) in c.link_in {
            let (u, v) = s.ends[l as usize];
            adj.add(u, v, l);
            adj.add(v, u, l);
            let root = if core[u as usize] <= core[v as usize] { u } else { v };
            let k = core[root as usize];
            // k+1'e çıkabilecek düğümler: kökten, k düzeyinde ve yeterli komşusu olanlar üzerinden erişilenler.
            stamp += 1;
            let mut sub = vec![root];
            mark[root as usize] = stamp;
            let mut i = 0;
            while i < sub.len() {
                let x = sub[i] as usize;
                i += 1;
                cd[x] = adj.ids[x].iter().filter(|&&y| core[y as usize] >= k).count() as i64;
                if cd[x] <= k as i64 {
                    continue;
                }
                for &y in &adj.ids[x] {
                    if core[y as usize] == k && mark[y as usize] != stamp {
                        mark[y as usize] = stamp;
                        sub.push(y);
                    }
                }
            }
            let mut q: Vec<u32> = sub.iter().copied().filter(|&x| cd[x as usize] <= k as i64).collect();
            q.iter().for_each(|&x| mark[x as usize] = 0);
            while let Some(x) = q.pop() {
                for &y in &adj.ids[x as usize] {
                    if mark[y as usize] == stamp {
                        cd[y as usize] -= 1;
                        if cd[y as usize] <= k as i64 {
                            mark[y as usize] = 0;
                            q.push(y);
                        }
                    }
                }
            }
            for x in sub {
                if mark[x as usize] == stamp {
                    core[x as usize] = k + 1;
                    dirty.push(x);
                }
            }
        }
        let t = c.cell.b;
        for v in dirty.drain(..) {
            let v = v as usize;
            let x = if here[v] { core[v] } else { OFF };
            if x != was[v] {
                if was[v] != OFF {
                    out.push((v, (was[v], Iv::new(since[v], t))));
                }
                (was[v], since[v]) = (x, t);
            }
        }
    });
    // Aynı düğümün parçaları zaman sırasında üretilir.
    let mut r = Rows::group(n, out.iter().copied(), (0, Iv::new(0, 0)));
    join_rows(&mut r);
    r
}
/// Bir düğümün iki mevcudiyeti hiç boşluksuz ardışıksa ve değer aynıysa birleştirir.
fn join_rows(r: &mut Rows<(u32, Iv)>) {
    let mut o = Rows::new();
    for x in r.iter() {
        let mut row: Vec<(u32, Iv)> = Vec::with_capacity(x.len());
        for &(k, iv) in x {
            match row.last_mut() {
                Some(p) if p.0 == k && p.1.e == iv.b => p.1.e = iv.e,
                _ => row.push((k, iv)),
            }
        }
        o.push(&row);
    }
    *r = o;
}
pub fn core_cluster(s: &Stream, keep: impl Fn(u32) -> bool) -> Rows<Iv> {
    let mut o = Rows::new();
    for r in cores(s).iter() {
        o.push(&unite(r.iter().filter(|x| keep(x.0)).map(|x| x.1).collect()));
    }
    o
}

// ── Bağlılık ──────────────────────────────────────────────────────────────

/// Zayıf bağlı bileşenler: (düğüm, aralık) listeleri, büyükten küçüğe.
pub fn weak(s: &Stream) -> Vec<Vec<(u32, Iv)>> {
    let mut p: Vec<u32> = (0..s.times.val.len() as u32).collect();
    fn root(p: &mut [u32], mut i: u32) -> u32 {
        while p[i as usize] != i {
            p[i as usize] = p[p[i as usize] as usize];
            i = p[i as usize];
        }
        i
    }
    let seg = |v: u32, iv: Iv| {
        let t = s.times.get(v as usize);
        (s.times.off[v as usize] + t.partition_point(|x| x.e <= iv.b)) as u32
    };
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        for &iv in s.ltimes.get(l) {
            let (a, b) = (root(&mut p, seg(u, iv)), root(&mut p, seg(v, iv)));
            // Küçük numara kök kalır: sıra ilk görünüşe göre olur.
            p[a.max(b) as usize] = a.min(b);
        }
    }
    let mut at = vec![u32::MAX; p.len()];
    let mut out: Vec<Vec<(u32, Iv)>> = vec![];
    for v in 0..s.n() {
        for i in s.times.off[v]..s.times.off[v + 1] {
            let r = root(&mut p, i as u32) as usize;
            if at[r] == u32::MAX {
                at[r] = out.len() as u32;
                out.push(vec![]);
            }
            out[at[r] as usize].push((v as u32, s.times.val[i]));
        }
    }
    let size = |c: &Vec<(u32, Iv)>| c.windows(2).filter(|w| w[0].0 != w[1].0).count();
    out.sort_by_cached_key(|c| std::cmp::Reverse(size(c)));
    out
}

/// Bağlı bileşenler: V_C'nin her t ∈ T_C için G_t'nin bağlı bileşeni olduğu en büyük T_C×V_C.
/// f(düğümler, aralık) kapanış sırasında çağrılır; düğümler sıralıdır.
pub fn strong(s: &Stream, mut f: impl FnMut(&[u32], Iv)) {
    let n = s.n();
    const OFF: u32 = u32::MAX;
    struct Comp {
        nodes: Vec<u32>,
        since: i64,
        snap: Option<Vec<u32>>,
        fresh: bool,
    }
    let mut comps: Vec<Comp> = vec![];
    let mut free: Vec<u32> = vec![];
    let mut of = vec![OFF; n];
    let mut slot = vec![0u32; n];
    let mut adj = Adj::new(n);
    let mut seen = vec![0u32; n];
    let mut stamp = 0u32;
    let mut dirty: Vec<u32> = vec![];
    fn touch(comps: &mut [Comp], dirty: &mut Vec<u32>, c: u32) {
        let x = &mut comps[c as usize];
        if x.snap.is_none() && !x.fresh {
            x.snap = Some(x.nodes.clone());
            dirty.push(c);
        }
    }
    let make = |comps: &mut Vec<Comp>, free: &mut Vec<u32>, dirty: &mut Vec<u32>, nodes: Vec<u32>| -> u32 {
        let c = Comp { nodes, since: 0, snap: None, fresh: true };
        let i = match free.pop() {
            Some(i) => {
                comps[i as usize] = c;
                i
            }
            None => {
                comps.push(c);
                comps.len() as u32 - 1
            }
        };
        dirty.push(i);
        i
    };
    let mut old: Vec<(Vec<u32>, i64)> = vec![];
    Events::new(s).run(|c| {
        for &(_, l) in c.link_out {
            let (u, v) = s.ends[l as usize];
            adj.del(u, v);
            adj.del(v, u);
            // İki uçtan dönüşümlü arama: buluşurlarsa bileşen değişmez, biri biterse kopan parça odur.
            if stamp > u32::MAX - 4 {
                seen.fill(0);
                stamp = 0;
            }
            stamp += 2;
            let mut q = [vec![u], vec![v]];
            let mut at = [0usize; 2];
            (seen[u as usize], seen[v as usize]) = (stamp, stamp + 1);
            let part = 'go: loop {
                for k in 0..2 {
                    if at[k] == q[k].len() {
                        break 'go Some(k);
                    }
                    let x = q[k][at[k]];
                    at[k] += 1;
                    for &y in &adj.ids[x as usize] {
                        let m = seen[y as usize];
                        if m == stamp + 1 - k as u32 {
                            break 'go None;
                        }
                        if m != stamp + k as u32 {
                            seen[y as usize] = stamp + k as u32;
                            q[k].push(y);
                        }
                    }
                }
            };
            if let Some(k) = part {
                let part = std::mem::take(&mut q[k]);
                let from = of[u as usize];
                touch(&mut comps, &mut dirty, from);
                for &x in &part {
                    let (a, i) = (&mut comps[from as usize].nodes, slot[x as usize] as usize);
                    a.swap_remove(i);
                    if i < a.len() {
                        slot[a[i] as usize] = i as u32;
                    }
                }
                let to = make(&mut comps, &mut free, &mut dirty, vec![]);
                for (i, &x) in part.iter().enumerate() {
                    (of[x as usize], slot[x as usize]) = (to, i as u32);
                }
                comps[to as usize].nodes = part;
            }
        }
        for &(_, v) in c.node_out {
            let k = of[v as usize];
            touch(&mut comps, &mut dirty, k);
            comps[k as usize].nodes.clear();
            of[v as usize] = OFF;
        }
        for &(_, v) in c.node_in {
            of[v as usize] = make(&mut comps, &mut free, &mut dirty, vec![v]);
            slot[v as usize] = 0;
        }
        for &(_, l) in c.link_in {
            let (u, v) = s.ends[l as usize];
            adj.add(u, v, l);
            adj.add(v, u, l);
            let (mut a, mut b) = (of[u as usize], of[v as usize]);
            if a == b {
                continue;
            }
            if comps[a as usize].nodes.len() < comps[b as usize].nodes.len() {
                (a, b) = (b, a);
            }
            touch(&mut comps, &mut dirty, a);
            touch(&mut comps, &mut dirty, b);
            let part = std::mem::take(&mut comps[b as usize].nodes);
            for &x in &part {
                of[x as usize] = a;
                slot[x as usize] = comps[a as usize].nodes.len() as u32;
                comps[a as usize].nodes.push(x);
            }
        }
        let t = c.cell.b;
        for &k in &dirty {
            let x = &mut comps[k as usize];
            if let Some(o) = x.snap.take() {
                old.push((o, x.since));
            }
            x.since = t;
            x.fresh = false;
        }
        for (mut o, since) in old.drain(..) {
            // Aynı kesimde bozulup yeniden kurulan bileşen kesintisiz sürer.
            let k = of[o[0] as usize];
            if k != OFF && comps[k as usize].nodes.len() == o.len() && o.iter().all(|&x| of[x as usize] == k) {
                comps[k as usize].since = since;
                continue;
            }
            o.sort_unstable();
            f(&o, Iv::new(since, t));
        }
        for k in dirty.drain(..) {
            if comps[k as usize].nodes.is_empty() {
                free.push(k);
            }
        }
    });
}

/// R: aynı anda birbirine erişebilen düğümler bağlıdır. Çift sayısı limit'i aşarsa hata.
pub fn reachability(s: &Stream, limit: usize) -> R<Stream> {
    let mut rows: Vec<(u64, Iv)> = vec![];
    let mut total = 0usize;
    strong(s, |c, iv| {
        total += c.len() * (c.len() - 1) / 2;
        if total > limit {
            return;
        }
        for (i, &u) in c.iter().enumerate() {
            rows.extend(c[i + 1..].iter().map(|&v| (pair(u, v), iv)));
        }
    });
    if total > limit {
        return Err(format!("Erişilebilirlik akışı {total} düğüm çifti aralığı içeriyor; bu boyutta kurulamaz (sınır {limit})"));
    }
    sort(&mut rows);
    let mut o = s.same_nodes(s.times.clone());
    (o.weighted, o.bipartite) = (false, false);
    let mut i = 0;
    while i < rows.len() {
        let k = rows[i].0;
        let mut j = i;
        while j < rows.len() && rows[j].0 == k {
            j += 1;
        }
        let (u, v) = unpair(k);
        o.push_link(u, v, &unite(rows[i..j].iter().map(|x| x.1).collect()), &[]);
        i = j;
    }
    Ok(o)
}
