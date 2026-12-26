//! Arasındalık ([1] bölüm 13): B(X) = Σ_{u,w} ∫∫ σ((i,u),(j,w),X)/σ((i,u),(j,w)) di dj.
//!
//! En kısa en hızlı yollar sürekli zamanda sonsuz çokluktadır; "sayıları" boyutlu bir hacimdir.
//! Her nicelik (boyut, katsayı) çifti olarak taşınır, toplamda yalnız en yüksek boyut kalır.
//! Her kaynak durak için zaman bir kez süpürülür; X'ten geçen yolların hacmi aynı süpürmede,
//! anahtar başına (düğüm ya da küme) ayrıca biriktirilir.
use crate::cluster::Cluster;
use crate::num::*;
use crate::paths::*;
use crate::stream::*;
use crate::sweep::{Adj, Present};
use crate::time::*;

/// Hangi (durak, hücre) çiftlerinin hangi X anahtarına ait olduğu.
pub enum What<'a> {
    /// X_v = T_v×{v}, her düğüm için; anahtar düğümdür.
    Nodes,
    /// X = {(t,v)} her v için ve X = {t}×V_t; son anahtar (n) bütün an içindir.
    At(i64),
    /// Tek küme; anahtar 0.
    Cluster(&'a Cluster),
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Vol {
    dim: u32,
    x: f64,
}
impl Vol {
    fn plus(&mut self, o: Vol) {
        if o.dim > self.dim || self.x == 0.0 {
            *self = o;
        } else if o.dim == self.dim {
            self.x += o.x;
        }
    }
    fn times(self, c: Vol) -> Vol {
        Vol { dim: self.dim + c.dim, x: self.x * c.x }
    }
}
/// Yol ailesinin hacmi ve X anahtarlarından geçen kısımları (anahtar sırasında).
#[derive(Clone, Debug, PartialEq)]
struct Fam {
    all: Vol,
    via: Vec<(u32, Vol)>,
}
impl Fam {
    const NONE: Fam = Fam { all: Vol { dim: 0, x: 0.0 }, via: vec![] };
    fn none(&self) -> bool {
        self.all.x == 0.0
    }
    fn plus(&mut self, o: &Fam) {
        self.all.plus(o.all);
        if o.via.is_empty() {
            return;
        }
        if self.via.is_empty() {
            self.via = o.via.clone();
            return;
        }
        let a = std::mem::take(&mut self.via);
        let (mut i, mut j) = (0, 0);
        while i < a.len() || j < o.via.len() {
            if j == o.via.len() || (i < a.len() && a[i].0 < o.via[j].0) {
                self.via.push(a[i]);
                i += 1;
            } else if i == a.len() || o.via[j].0 < a[i].0 {
                self.via.push(o.via[j]);
                j += 1;
            } else {
                let mut x = a[i];
                x.1.plus(o.via[j].1);
                self.via.push(x);
                i += 1;
                j += 1;
            }
        }
    }
    fn times(&self, c: Vol) -> Fam {
        Fam { all: self.all.times(c), via: self.via.iter().map(|x| (x.0, x.1.times(c))).collect() }
    }
    /// Ailenin bütün yolları k anahtarındadır.
    fn mark(&mut self, k: u32) {
        match self.via.binary_search_by_key(&k, |x| x.0) {
            Ok(i) => self.via[i].1 = self.all,
            Err(i) => self.via.insert(i, (k, self.all)),
        }
    }
}

/// Zaman hücreleri: sürekli zamanda {t} noktaları ve aralarındaki açık aralıklar; ayrık zamanda
/// uçları tek başına duran tam sayı kümeleri.
#[derive(Clone, Copy)]
struct Cell {
    b: i64,
    e: i64,
    /// uzunluk, zaman biriminde (ayrıkta an sayısı)
    len: f64,
    point: bool,
}
pub struct Plan<'a> {
    g: &'a Graph,
    cells: Vec<Cell>,
    cum: Vec<f64>,
    seg: Vec<(u32, u32)>,
    /// hücreye girerken eklenen, hücreden çıkarken kalkan geçişler
    open: Vec<Vec<u32>>,
    close: Vec<Vec<u32>>,
    range: Vec<(u32, u32)>,
    what: What<'a>,
    inside: Vec<Vec<Iv>>,
}

impl<'a> Plan<'a> {
    pub fn new(s: &Stream, g: &'a Graph, what: What<'a>) -> Plan<'a> {
        let d = g.discrete;
        let inside = if let What::Cluster(c) = what { on_segs(g, c) } else { vec![] };
        let mut cs: Vec<i64> = vec![];
        let mut mark = |b: i64, e: i64| if d { cs.extend([b, b + 1, e, e + 1]) } else { cs.extend([b, e]) };
        g.segs.iter().for_each(|x| mark(x.b, x.e));
        g.list.iter().for_each(|x| mark(x.0, x.1));
        inside.iter().flatten().for_each(|x| mark(x.start(), x.last(d)));
        if let What::At(t) = what {
            mark(t, t);
        }
        cs.sort_unstable();
        cs.dedup();
        let mut cells = vec![];
        for (i, &t) in cs.iter().enumerate() {
            let next = cs.get(i + 1);
            if d {
                if let Some(&x) = next {
                    cells.push(Cell { b: t, e: x - 1, len: (x - t) as f64, point: x - t == 1 });
                }
            } else {
                cells.push(Cell { b: t, e: t, len: 0.0, point: true });
                if let Some(&x) = next {
                    cells.push(Cell { b: t, e: x, len: (x - t) as f64 / s.scale, point: false });
                }
            }
        }
        let mut cum = vec![0.0];
        cells.iter().for_each(|c| cum.push(cum[cum.len() - 1] + c.len));
        let at = |t: i64| cs.partition_point(|&x| x < t);
        let range = |b: i64, e: i64| -> (u32, u32) {
            if d {
                (at(b) as u32, at(e + 1) as u32 - 1)
            } else {
                (2 * at(b) as u32, 2 * at(e) as u32)
            }
        };
        let seg = g.segs.iter().map(|x| range(x.b, x.e)).collect();
        let arcs: Vec<(u32, u32)> = g.list.iter().map(|x| range(x.0, x.1)).collect();
        let (mut open, mut close) = (vec![vec![]; cells.len()], vec![vec![]; cells.len()]);
        for (i, r) in arcs.iter().enumerate() {
            open[r.0 as usize].push(i as u32);
            close[r.1 as usize].push(i as u32);
        }
        Plan { g, cells, cum, seg, open, close, range: arcs, what, inside }
    }
    pub fn sources(&self) -> usize {
        self.g.segs.len()
    }
    pub fn keys(&self) -> usize {
        match self.what {
            What::Nodes => self.g.n,
            What::At(_) => self.g.n + 1,
            What::Cluster(_) => 1,
        }
    }
    /// Durağa bu hücrede varan ya da orada bekleyen ailelerin anahtarları.
    fn mark(&self, f: &mut Fam, s: u32, c: usize, arrives: bool) {
        match self.what {
            What::Nodes => {
                if arrives {
                    f.mark(self.g.segs[s as usize].node)
                }
            }
            What::At(t) => {
                if self.cells[c].b == t && self.cells[c].point {
                    f.mark(self.g.segs[s as usize].node);
                    f.mark(self.g.n as u32);
                }
            }
            What::Cluster(_) => {
                let x = self.cells[c];
                let k = Iv::new(2 * x.b, 2 * x.b + 1);
                // Açık aralık (b,e): kesimleri 2b+1..2e; ayrıkta hücre ya bütünüyle içeridedir ya dışarıda.
                let k = if self.g.discrete || x.point { k } else { Iv::new(2 * x.b + 1, 2 * x.e) };
                if self.inside[s as usize].iter().any(|i| i.b <= k.b && k.e <= i.e) {
                    f.mark(0)
                }
            }
        }
    }
    /// Bir hücre içinde art arda r atlamanın ölçüsü.
    fn chain(&self, c: usize, r: usize) -> Vol {
        let x = &self.cells[c];
        let mut v = 1.0;
        if self.g.discrete {
            for i in 0..r {
                v = v * (x.len + (r - 1 - i) as f64) / (i + 1) as f64;
            }
            return Vol { dim: 0, x: v };
        }
        if x.point {
            return Vol { dim: 0, x: 1.0 };
        }
        for i in 1..=r {
            v *= x.len / i as f64;
        }
        Vol { dim: r as u32, x: v }
    }

    /// s durağından çıkan yolların X paylarını out'a ekler.
    pub fn source(&self, s: u32, out: &mut [Dd]) {
        let ns = self.g.segs.len();
        let (lo, hi) = self.seg[s as usize];
        let mut st = State { dep: vec![0; ns], h: vec![0; ns], val: vec![Fam::NONE; ns], live: vec![false; ns], at: vec![NONE; ns] };
        let mut run: Vec<Run> = vec![]; // canlı duraklar, kaynaktan uzaklık sırasında
        let mut adj = Adj::new(ns); // val: üst üste gelen geçiş sayısı
        let mut out_d: Vec<Target> = (0..ns).map(|_| Target::default()).collect();
        let mut slot = vec![NONE; ns];
        // Kaynak başlamadan önce açılmış ve sürmekte olan geçişler.
        let add = |adj: &mut Adj, i: u32| {
            let (_, _, u, v) = self.g.list[i as usize];
            match adj.ids[u as usize].binary_search(&v) {
                Ok(k) => adj.val[u as usize][k] += 1,
                Err(_) => adj.add(u, v, 1),
            }
        };
        for (i, r) in self.range.iter().enumerate() {
            if r.0 < lo && r.1 >= lo {
                add(&mut adj, i as u32);
            }
        }
        let mut stale = true;
        let (mut q, mut busy) = (vec![], Present::new(ns)); // busy: çıkışı olan duraklar
        (0..ns).filter(|&u| !adj.ids[u].is_empty()).for_each(|u| busy.add(u as u32));
        for c in lo as usize..self.cells.len() {
            let alive = c <= hi as usize;
            for &i in &self.open[c] {
                add(&mut adj, i);
                let (_, _, u, _) = self.g.list[i as usize];
                if !busy.has(u) {
                    busy.add(u);
                }
                stale |= st.live[u as usize] || u == s;
            }
            if alive && stale {
                self.relive(s, c, &adj, &mut st, &mut run, &mut slot, &mut out_d);
            } else if !alive && !run.is_empty() {
                self.freeze(c, &mut st, &mut run, &mut slot, &mut out_d);
            }
            // İzlenen an ya da küme hücreden hücreye değişir; düğüm kipinde canlı küme aynen sürer.
            stale = !matches!(self.what, What::Nodes);
            self.advance(s, c, &adj, &mut st, &busy.list, &mut q, &mut out_d);
            for &i in &self.close[c] {
                let (_, _, u, v) = self.g.list[i as usize];
                let k = adj.ids[u as usize].binary_search(&v).unwrap();
                adj.val[u as usize][k] -= 1;
                if adj.val[u as usize][k] == 0 {
                    adj.del(u, v);
                    stale |= st.live[u as usize];
                    if adj.ids[u as usize].is_empty() {
                        busy.del(u);
                    }
                }
            }
        }
        self.freeze(self.cells.len(), &mut st, &mut run, &mut slot, &mut out_d);
        for t in (0..ns).filter(|&t| t != s as usize) {
            self.integrate((lo as usize, hi as usize), t, &out_d[t], out);
        }
    }

    /// Canlı küme: s'ye bu hücrede bağlı duraklar, aynı andaki en kısa yolların uzunluğu ve sayısı.
    #[allow(clippy::too_many_arguments)]
    fn relive(&self, s: u32, c: usize, adj: &Adj, st: &mut State, run: &mut Vec<Run>, slot: &mut [u32], out: &mut [Target]) {
        let mut first = Fam { all: Vol { dim: 0, x: 1.0 }, via: vec![] };
        self.mark(&mut first, s, c, true);
        let mut new = vec![Run { seg: s, h: 0, val: first, from: c }];
        let mut at = std::mem::take(&mut st.at);
        at[s as usize] = 0;
        let mut k = 0;
        while k < new.len() {
            let u = new[k].seg;
            // Bu durağın sayısı artık tamdır: aynı uzaklıktaki öncekiler işlendi.
            if k > 0 {
                let mut f = std::mem::replace(&mut new[k].val, Fam::NONE);
                self.mark(&mut f, u, c, true);
                new[k].val = f;
            }
            for &v in &adj.ids[u as usize] {
                let j = at[v as usize];
                let h = new[k].h + 1;
                if j == NONE {
                    at[v as usize] = new.len() as u32;
                    let val = new[k].val.clone();
                    new.push(Run { seg: v, h, val, from: c });
                } else if new[j as usize].h == h {
                    let val = new[k].val.clone();
                    new[j as usize].val.plus(&val);
                }
            }
            k += 1;
        }
        // Değişmeyenler önceki başlangıcını korur.
        for x in &mut new {
            let j = slot[x.seg as usize];
            if j != NONE {
                let o = &run[j as usize];
                // At kipinde anahtarlar yalnız t'de vardır; karşılaştırma onları da içerir.
                if o.h == x.h && o.val == x.val {
                    x.from = o.from;
                }
            }
        }
        for o in run.iter() {
            slot[o.seg as usize] = NONE;
            let j = at[o.seg as usize];
            if j == NONE || new[j as usize].from != o.from || (new[j as usize].from == c && o.from == c) {
                self.close_run(o, c, out);
            }
            if j == NONE {
                st.live[o.seg as usize] = false;
                if o.seg != s {
                    // Bağ, kalkışın son anında (önceki hücrede) koptu.
                    (st.dep[o.seg as usize], st.h[o.seg as usize]) = (c, o.h);
                    st.val[o.seg as usize] = o.val.clone();
                }
            }
        }
        for (j, x) in new.iter().enumerate() {
            slot[x.seg as usize] = j as u32;
            st.live[x.seg as usize] = true;
        }
        new.iter().for_each(|x| at[x.seg as usize] = NONE);
        st.at = at;
        *run = new;
    }
    fn close_run(&self, o: &Run, c: usize, out: &mut [Target]) {
        if o.from < c && o.h > 0 {
            out[o.seg as usize].zero.push(Zero { from: o.from as u32, to: c as u32, h: o.h, val: o.val.clone() });
        }
    }
    fn freeze(&self, c: usize, st: &mut State, run: &mut Vec<Run>, slot: &mut [u32], out: &mut [Target]) {
        for o in run.drain(..) {
            self.close_run(&o, c, out);
            slot[o.seg as usize] = NONE;
            st.live[o.seg as usize] = false;
            if o.h > 0 {
                (st.dep[o.seg as usize], st.h[o.seg as usize]) = (c, o.h);
                st.val[o.seg as usize] = o.val;
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    /// Donmuş ailelerin bir hücre boyunca ilerlemesi. dep: kalkış hücresi + 1 (0: henüz yok).
    fn advance(&self, s: u32, c: usize, adj: &Adj, st: &mut State, busy: &[u32], q: &mut Vec<u32>, out: &mut [Target]) {
        // Belirli bir anı ya da kümeyi izlerken, bekleyen aileler de işaretlenir.
        if !matches!(self.what, What::Nodes) {
            let any = match self.what {
                What::At(t) => self.cells[c].b == t && self.cells[c].point,
                _ => true,
            };
            if any {
                for v in 0..st.dep.len() as u32 {
                    let (a, b) = self.seg[v as usize];
                    if st.dep[v as usize] > 0 && !st.live[v as usize] && a as usize <= c && c <= b as usize {
                        let mut f = std::mem::replace(&mut st.val[v as usize], Fam::NONE);
                        self.mark(&mut f, v, c, false);
                        st.val[v as usize] = f;
                    }
                }
            }
        }
        q.clear();
        q.extend(busy.iter().copied().filter(|&u| st.dep[u as usize] > 0 && !st.live[u as usize]));
        if q.is_empty() {
            return;
        }
        // Önce (kalkış, atlama) sözlük sırasında yerleşir.
        let seeds = q.len();
        let mut grown: Vec<(u32, usize, u32)> = vec![];
        let mut k = 0;
        let mut layered = false;
        while k < q.len() {
            let u = q[k] as usize;
            k += 1;
            for &v in &adj.ids[u] {
                let v = v as usize;
                if v as u32 == s || st.live[v] {
                    continue;
                }
                let h = st.h[u] + 1;
                if st.dep[u] > st.dep[v] || (st.dep[u] == st.dep[v] && h < st.h[v]) {
                    grown.push((v as u32, st.dep[v], st.h[v]));
                    (st.dep[v], st.h[v]) = (st.dep[u], h);
                    q.push(v as u32);
                    layered = true;
                } else if st.dep[u] == st.dep[v] && h == st.h[v] {
                    layered = true;
                }
            }
        }
        if !layered {
            return;
        }
        grown.sort_unstable_by_key(|x| (x.0, x.1, std::cmp::Reverse(x.2)));
        grown.dedup_by_key(|x| x.0);
        grown.iter().for_each(|x| st.val[x.0 as usize] = Fam::NONE);
        // f: bu hücrede tam r atlama yapmış aileler (hücre içi ölçü çarpılmadan).
        q.truncate(seeds);
        let mut f: Vec<(u32, Fam)> = q.iter().filter(|&&u| !st.val[u as usize].none()).map(|&u| (u, st.val[u as usize].clone())).collect();
        let mut r = 0;
        let mut at: FxMap<u32, usize> = Default::default();
        while !f.is_empty() {
            r += 1;
            let mut g: Vec<(u32, Fam)> = vec![];
            at.clear();
            for (u, x) in &f {
                for &v in &adj.ids[*u as usize] {
                    if v == s || st.live[v as usize] || st.dep[v as usize] != st.dep[*u as usize] || st.h[v as usize] != st.h[*u as usize] + 1 {
                        continue;
                    }
                    let i = *at.entry(v).or_insert_with(|| {
                        g.push((v, Fam::NONE));
                        g.len() - 1
                    });
                    g[i].1.plus(x);
                }
            }
            let m = self.chain(c, r);
            for (v, x) in &mut g {
                self.mark(x, *v, c, true);
                st.val[*v as usize].plus(&x.times(m));
            }
            f = g;
        }
        for (v, dep, _) in grown {
            let v = v as usize;
            if st.dep[v] > dep {
                out[v].pairs.push(Pair { from: st.dep[v] - 1, c, h: st.h[v], val: st.val[v].clone(), lat: self.cells[c].b - self.cells[st.dep[v] - 1].b });
            }
        }
    }

    /// Bir (kaynak durak, hedef durak) çiftinin bütün (i, j) anları üzerinden integrali.
    fn integrate(&self, (i0, i1): (usize, usize), t: usize, x: &Target, out: &mut [Dd]) {
        if x.pairs.is_empty() && x.zero.is_empty() {
            return;
        }
        let d = self.g.discrete;
        let (j0, j1) = (self.seg[t].0 as usize, self.seg[t].1 as usize);
        // Payın değişmediği komşu hücreler tek blokta toplanır.
        let mut cut = vec![i0, i1 + 1, j0, j1 + 1];
        x.pairs.iter().for_each(|p| cut.extend([p.from + 1, p.c]));
        x.zero.iter().for_each(|z| cut.extend([z.from as usize, z.to as usize]));
        let (lo, hi) = (i0.min(j0), i1.max(j1) + 1);
        cut.retain(|&c| c >= lo && c <= hi);
        cut.sort_unstable();
        cut.dedup();
        struct Block<'z> {
            from: usize,
            len: f64,
            z: Option<&'z Zero>,
        }
        let mut k = 0;
        let blocks: Vec<Block> = cut
            .windows(2)
            .map(|w| {
                while k < x.zero.len() && x.zero[k].to as usize <= w[0] {
                    k += 1;
                }
                let z = x.zero.get(k).filter(|z| z.from as usize <= w[0]);
                Block { from: w[0], len: self.cum[w[1]] - self.cum[w[0]], z }
            })
            .collect();
        let mut pairs: Vec<&Pair> = x.pairs.iter().collect();
        pairs.sort_by_key(|p| p.c);
        let put = |k: u32, x: f64, out: &mut [Dd]| out[k as usize] += Dd::new(x);
        for a in 0..blocks.len() {
            let i = &blocks[a];
            if i.len == 0.0 || i.from < i0 || i.from > i1 {
                continue;
            }
            // Aradaki aynı an yolları: h, tek anlık sayım (pn) ve süreli sayım (n).
            let (mut h, mut n, mut pn) = (u32::MAX, 0.0, 0.0);
            let (mut vn, mut vp): (Vec<(u32, f64)>, Vec<(u32, f64)>) = (vec![], vec![]);
            // j arttıkça büyüyen aday aileler.
            let (mut p, mut best, mut fam) = (0, (i64::MAX, u32::MAX), Fam::NONE);
            for b in a..blocks.len() {
                let j = &blocks[b];
                if j.from > j1 {
                    break;
                }
                if a == b {
                    if let Some(z) = i.z.filter(|_| j.from >= j0) {
                        let area = if d { i.len * (i.len + 1.0) / 2.0 } else { i.len * i.len / 2.0 };
                        z.val.via.iter().for_each(|v| put(v.0, v.1.x / z.val.all.x * area, out));
                    }
                    continue;
                }
                if j.len > 0.0 && j.from >= j0 {
                    let hz = |z: Option<&Zero>| z.map_or(u32::MAX, |z| z.h);
                    let least = h.min(hz(i.z)).min(hz(j.z));
                    if least < u32::MAX {
                        let (zi, zj) = (i.z.filter(|z| z.h == least), j.z.filter(|z| z.h == least));
                        let base = if h == least { n } else { 0.0 };
                        let (ni, nj) = (zi.map_or(0.0, |z| z.val.all.x), zj.map_or(0.0, |z| z.val.all.x));
                        if base + ni + nj > 0.0 {
                            let f = Fraction::new(base, ni, nj, i.len, j.len, d);
                            if h == least {
                                vn.iter().for_each(|v| put(v.0, v.1 * f.one, out));
                            }
                            if let Some(z) = zi {
                                z.val.via.iter().for_each(|v| put(v.0, v.1.x * f.x, out));
                            }
                            if let Some(z) = zj {
                                z.val.via.iter().for_each(|v| put(v.0, v.1.x * f.y, out));
                            }
                        } else {
                            vp.iter().for_each(|v| put(v.0, v.1 / pn * i.len * j.len, out));
                        }
                    } else {
                        while p < pairs.len() && pairs[p].c <= j.from {
                            let q = pairs[p];
                            p += 1;
                            if q.from < i.from || (q.lat, q.h) > best {
                                continue;
                            }
                            if (q.lat, q.h) < best {
                                best = (q.lat, q.h);
                                fam = Fam::NONE;
                            }
                            fam.plus(&q.val);
                        }
                        if !fam.none() {
                            fam.via.iter().filter(|v| v.1.dim == fam.all.dim).for_each(|v| put(v.0, v.1.x / fam.all.x * i.len * j.len, out));
                        }
                    }
                }
                if let Some(z) = j.z.filter(|z| z.h <= h) {
                    if z.h < h {
                        (h, n, pn) = (z.h, 0.0, 0.0);
                        vn.clear();
                        vp.clear();
                    }
                    let (to, w) = if j.len > 0.0 {
                        n += z.val.all.x * j.len;
                        (&mut vn, j.len)
                    } else {
                        pn += z.val.all.x;
                        (&mut vp, 1.0)
                    };
                    for v in &z.val.via {
                        match to.binary_search_by_key(&v.0, |x| x.0) {
                            Ok(i) => to[i].1 += v.1.x * w,
                            Err(i) => to.insert(i, (v.0, v.1.x * w)),
                        }
                    }
                }
            }
        }
    }

    /// from..to kaynakları: anahtar başına B, zaman birimi karesiyle.
    pub fn all(&self, from: usize, to: usize) -> Vec<f64> {
        let size = ((to - from) / 64).clamp(1, 4);
        let parts = map((to - from).div_ceil(size), |i| self.part(from + i * size, (from + i * size + size).min(to)));
        total(&parts, self.keys())
    }
    pub fn part(&self, from: usize, to: usize) -> Vec<Dd> {
        let mut out = vec![Dd::ZERO; self.keys()];
        (from..to).for_each(|s| self.source(s as u32, &mut out));
        out
    }
}
pub fn total(parts: &[Vec<Dd>], keys: usize) -> Vec<f64> {
    let mut out = vec![Dd::ZERO; keys];
    for p in parts {
        out.iter_mut().zip(p).for_each(|(a, &b)| *a += b);
    }
    out.iter().map(|x| x.val()).collect()
}

struct State {
    /// kalkış hücresi + 1
    dep: Vec<usize>,
    h: Vec<u32>,
    val: Vec<Fam>,
    live: Vec<bool>,
    /// relive'ın geçici yer tablosu
    at: Vec<u32>,
}
struct Run {
    seg: u32,
    h: u32,
    val: Fam,
    from: usize,
}
/// [from, to) hücrelerinde aynı an yolları: uzunluk h, sayı ve paylar.
struct Zero {
    from: u32,
    to: u32,
    h: u32,
    val: Fam,
}
/// Baskın (kalkış, varış) çifti.
struct Pair {
    from: usize,
    c: usize,
    h: u32,
    val: Fam,
    lat: i64,
}
#[derive(Default)]
struct Target {
    pairs: Vec<Pair>,
    zero: Vec<Zero>,
}

/// ∫₀^X∫₀^Y {1, x, y}/(N0+Ni·x+Nj·y) dy dx; ayrık zamanda x = 1..X, y = 1..Y toplamı.
struct Fraction {
    one: f64,
    x: f64,
    y: f64,
}
impl Fraction {
    fn new(n0: f64, ni: f64, nj: f64, x: f64, y: f64, discrete: bool) -> Fraction {
        if ni == 0.0 && nj == 0.0 {
            let k = discrete as i32 as f64;
            return Fraction { one: x * y / n0, x: x * (x + k) / 2.0 * y / n0, y: y * (y + k) / 2.0 * x / n0 };
        }
        if discrete {
            if y < x {
                let f = Fraction::new(n0, nj, ni, y, x, true);
                return Fraction { one: f.one, x: f.y, y: f.x };
            }
            let mut s = [Dd::ZERO; 3];
            for i in 1..=x as u64 {
                let c = n0 + ni * i as f64;
                let (a, b) = harmonic(c, nj, y);
                s[0] += Dd::new(a);
                s[1] += Dd::new(a * i as f64);
                s[2] += Dd::new(b);
            }
            return Fraction { one: s[0].val(), x: s[1].val(), y: s[2].val() };
        }
        let w = ni * x + nj * y;
        if n0 * 4.0 >= w {
            // Payda dikdörtgen üzerinde en çok 5 kat değişir: 24×24 noktalı Gauss-Legendre makine duyarlığındadır.
            let mut s = [0.0; 3];
            for (p, u) in GAUSS.with(|g| g.clone()).iter() {
                for (q, v) in GAUSS.with(|g| g.clone()).iter() {
                    let f = u * v / (n0 + ni * x * p + nj * y * q);
                    s[0] += f;
                    s[1] += f * p;
                    s[2] += f * q;
                }
            }
            return Fraction { one: s[0] * x * y, x: s[1] * x * x * y, y: s[2] * x * y * y };
        }
        let f = |a: [f64; 3]| closed(n0, ni, nj, a[0], a[1], a[2], x, y);
        Fraction { one: f([1.0, 0.0, 0.0]), x: f([0.0, 1.0, 0.0]), y: f([0.0, 0.0, 1.0]) }
    }
}
/// Σ_{y=1}^{Y} 1/(c+k·y) ve Σ y/(c+k·y)
fn harmonic(c: f64, k: f64, y: f64) -> (f64, f64) {
    if k == 0.0 {
        return (y / c, y * (y + 1.0) / 2.0 / c);
    }
    let (n, a) = (y.min(48.0) as u64, c / k);
    let (mut s, mut t) = (0.0, 0.0);
    for i in 1..=n {
        let i = i as f64;
        s += 1.0 / (a + i);
        t += i / (a + i);
    }
    if y > 48.0 {
        // Euler-Maclaurin, orta nokta biçimi
        let (p, q) = (a + 48.5, a + y + 0.5);
        let e = |m: i32| q.powi(-m) - p.powi(-m);
        let r = ((y - 48.0) / p).ln_1p() + e(2) / 24.0 - 7.0 * e(4) / 960.0 + 31.0 * e(6) / 8064.0;
        s += r;
        t += (y - 48.0) - a * r;
    }
    (s / k, t / k)
}
#[allow(clippy::too_many_arguments)]
fn closed(n0: f64, ni: f64, nj: f64, a0: f64, ai: f64, aj: f64, x: f64, y: f64) -> f64 {
    if nj == 0.0 {
        return closed(n0, nj, ni, a0, aj, ai, y, x);
    }
    let (al, be) = ((a0 - aj * n0 / nj) / nj, (ai - aj * ni / nj) / nj);
    aj * x * y / nj + log_int(al, be, n0 + nj * y, ni, x) - log_int(al, be, n0, ni, x)
}
/// ∫₀^X (a + b·x)·ln(c + k·x) dx
fn log_int(a: f64, b: f64, c: f64, k: f64, x: f64) -> f64 {
    if a == 0.0 && b == 0.0 {
        return 0.0;
    }
    if k == 0.0 {
        return if c > 0.0 { c.ln() * (a * x + b * x * x / 2.0) } else { 0.0 };
    }
    let f = |z: f64| if z > 0.0 { (a - b * c / k) * (z * z.ln() - z) + b / k * (z * z * z.ln() / 2.0 - z * z / 4.0) } else { 0.0 };
    (f(c + k * x) - f(c)) / k
}
thread_local! {
    static GAUSS: std::rc::Rc<Vec<(f64, f64)>> = std::rc::Rc::new(gauss(24));
}
/// [0,1] üzerinde n noktalı Gauss-Legendre.
fn gauss(n: usize) -> Vec<(f64, f64)> {
    (0..n)
        .map(|i| {
            let mut x = (std::f64::consts::PI * (i as f64 + 0.75) / (n as f64 + 0.5)).cos();
            let mut d = 0.0;
            for _ in 0..100 {
                let (mut p, mut q) = (1.0, 0.0);
                for k in 0..n {
                    let k = k as f64;
                    (p, q) = (((2.0 * k + 1.0) * x * p - k * q) / (k + 1.0), p);
                }
                d = n as f64 * (x * p - q) / (x * x - 1.0);
                let s = p / d;
                x -= s;
                if s.abs() < 1e-16 {
                    break;
                }
            }
            ((x + 1.0) / 2.0, 1.0 / ((1.0 - x * x) * d * d))
        })
        .collect()
}

/// Tek küme için B(X).
pub fn of(s: &Stream, g: &Graph, c: &Cluster) -> f64 {
    let p = Plan::new(s, g, What::Cluster(c));
    p.all(0, p.sources())[0]
}
