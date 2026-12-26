//! S = (T, V, W, E). Düğümler 0..n sıra numarasıdır; aralıklar tek dizide ardışık durur.
use crate::time::*;
use std::collections::HashMap;

pub type R<T> = Result<T, String>;

/// Satırları değişken uzunlukta tablo: tek değer dizisi ve satır başlangıçları.
#[derive(Clone, Debug)]
pub struct Rows<T> {
    pub off: Vec<usize>,
    pub val: Vec<T>,
}
impl<T: Copy> Rows<T> {
    pub fn new() -> Self {
        Rows { off: vec![0], val: vec![] }
    }
    pub fn len(&self) -> usize {
        self.off.len() - 1
    }
    #[inline]
    pub fn get(&self, i: usize) -> &[T] {
        &self.val[self.off[i]..self.off[i + 1]]
    }
    pub fn push(&mut self, row: &[T]) {
        self.val.extend_from_slice(row);
        self.off.push(self.val.len());
    }
    pub fn iter(&self) -> impl Iterator<Item = &[T]> {
        (0..self.len()).map(|i| self.get(i))
    }
    /// (satır, değer) çiftlerinden; satır içi sıra korunur.
    pub fn group(n: usize, items: impl Iterator<Item = (usize, T)> + Clone, zero: T) -> Self {
        let mut off = vec![0usize; n + 1];
        for (i, _) in items.clone() {
            off[i + 1] += 1;
        }
        for i in 0..n {
            off[i + 1] += off[i];
        }
        let (mut at, mut val) = (off.clone(), vec![zero; off[n]]);
        for (i, x) in items {
            val[at[i]] = x;
            at[i] += 1;
        }
        Rows { off, val }
    }
}
impl<T: Copy> Default for Rows<T> {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Clone, Debug, Default)]
pub struct Names {
    buf: String,
    off: Vec<u32>,
}
impl Names {
    pub fn push(&mut self, s: &str) {
        self.buf.push_str(s);
        self.off.push(self.buf.len() as u32);
    }
    #[inline]
    pub fn get(&self, i: usize) -> &str {
        let a = if i == 0 { 0 } else { self.off[i - 1] as usize };
        &self.buf[a..self.off[i] as usize]
    }
    pub fn len(&self) -> usize {
        self.off.len()
    }
    pub fn index(&self) -> HashMap<&str, u32> {
        (0..self.len()).map(|i| (self.get(i), i as u32)).collect()
    }
    pub fn bytes(&self) -> usize {
        self.buf.len()
    }
}
impl<S: AsRef<str>> FromIterator<S> for Names {
    fn from_iter<I: IntoIterator<Item = S>>(it: I) -> Self {
        let mut n = Names::default();
        for s in it {
            n.push(s.as_ref());
        }
        n
    }
}

pub const TOP: u8 = 1;
pub const BOTTOM: u8 = 2;

#[derive(Clone, Debug, Default)]
pub struct Stream {
    pub discrete: bool,
    pub directed: bool,
    pub bipartite: bool,
    pub weighted: bool,
    pub node_weighted: bool,
    /// Bir zaman birimindeki vuruş sayısı.
    pub scale: f64,
    pub t: Vec<Iv>,
    pub names: Names,
    pub side: Vec<u8>,
    pub label: HashMap<u32, String>,
    pub group: HashMap<u32, String>,
    pub times: Rows<Iv>,
    /// ω(t,v); yalnız node_weighted ise dolu.
    pub npieces: Rows<Piece>,
    pub ends: Vec<(u32, u32)>,
    pub ltimes: Rows<Iv>,
    /// ω(t,uv); yalnız weighted ise dolu.
    pub lpieces: Rows<Piece>,
    pub clipped: usize,
}

impl Stream {
    pub fn n(&self) -> usize {
        self.names.len()
    }
    pub fn m(&self) -> usize {
        self.ends.len()
    }
    pub fn span(&self) -> i64 {
        measure(&self.t)
    }
    pub fn first(&self) -> i64 {
        self.t[0].start()
    }
    pub fn last(&self) -> i64 {
        self.t[self.t.len() - 1].last(self.discrete)
    }
    #[inline]
    pub fn time(&self, tick: i64) -> f64 {
        tick as f64 / self.scale
    }
    pub fn dur(&self, ticks: i128) -> f64 {
        crate::num::Dd::int(ticks).div(crate::num::Dd::new(self.scale)).val()
    }
    /// Verilen zamanların tam sayı vuruşa düştüğü akış; gerekirse ölçeği inceltir.
    pub fn fit(&self, ts: &[f64]) -> std::borrow::Cow<'_, Stream> {
        use std::borrow::Cow;
        if self.discrete {
            return Cow::Borrowed(self);
        }
        let top = ts.iter().copied().chain([self.time(self.first()), self.time(self.last())]).fold(1.0f64, |m, t| m.max(t.abs()));
        let fits = |k: f64| ts.iter().all(|&t| ((t * self.scale * k).round() / (self.scale * k) - t).abs() <= 4.0 * f64::EPSILON * t.abs().max(top * 0.25));
        let mut k = 1.0;
        for x in [1.0, 2.0, 4.0, 5.0, 8.0, 10.0, 16.0, 20.0, 25.0, 50.0, 64.0, 100.0, 1e3, 1024.0, 1e4, 1e5, 1e6, 1048576.0, 1e9] {
            if top * self.scale * x > LIMIT {
                break;
            }
            k = x;
            if fits(x) {
                break;
            }
        }
        if k == 1.0 {
            return Cow::Borrowed(self);
        }
        let mut s = self.clone();
        s.rescale(k as i64);
        Cow::Owned(s)
    }
    /// Kesirli anlar için ölçeği inceltir: küçük paydalar tam, ötekiler f64 duyarlığında tutulur.
    pub fn refine(&mut self) {
        let top = self.first().abs().max(self.last().abs()).max(1) as f64;
        if self.discrete || top * 720720.0 > (1u64 << 60) as f64 {
            return;
        }
        let mut k = 720720i64;
        while top * k as f64 * 2.0 <= (1u64 << 50) as f64 {
            k *= 2;
        }
        self.rescale(k);
    }
    /// Dışarıdan gelen zamanı vuruşa çevirir.
    pub fn tick(&self, t: f64) -> i64 {
        to_tick(t, self.scale)
    }
    pub fn raw(&self, b: f64, e: f64, open: (bool, bool)) -> R<Iv> {
        interval(b, e, open, self.scale, self.discrete)
    }
    pub fn link_pieces(&self, l: usize) -> Vec<Piece> {
        if self.weighted {
            self.lpieces.get(l).to_vec()
        } else {
            self.ltimes.get(l).iter().map(|&iv| Piece::flat(iv, 1.0)).collect()
        }
    }
    pub fn node_pieces(&self, v: usize) -> Vec<Piece> {
        if self.node_weighted {
            self.npieces.get(v).to_vec()
        } else {
            self.times.get(v).iter().map(|&iv| Piece::flat(iv, 1.0)).collect()
        }
    }
    /// Aynı türde, içi boş akış.
    pub fn like(&self) -> Stream {
        Stream { discrete: self.discrete, directed: self.directed, bipartite: self.bipartite, weighted: self.weighted, node_weighted: self.node_weighted, scale: self.scale, t: self.t.clone(), ..Default::default() }
    }
    /// Düğümleri aynı kalan akış; düğüm ağırlıkları yeni zamanlara kırpılır.
    pub fn same_nodes(&self, times: Rows<Iv>) -> Stream {
        let mut s = Stream { names: self.names.clone(), side: self.side.clone(), label: self.label.clone(), group: self.group.clone(), times, ..self.like() };
        if self.node_weighted {
            for v in 0..self.n() {
                s.npieces.push(&clip_pieces(self.npieces.get(v), s.times.get(v), s.discrete));
            }
        }
        s
    }
    /// Bağlantı ekler; boş aralıklı bağlantı atlanır. pieces yalnız ağırlıklı akışta kullanılır.
    pub fn push_link(&mut self, u: u32, v: u32, times: &[Iv], pieces: &[Piece]) {
        if times.is_empty() {
            return;
        }
        self.ends.push((u, v));
        self.ltimes.push(times);
        if self.weighted {
            self.lpieces.push(pieces);
        }
    }
    pub fn link_index(&self) -> HashMap<(u32, u32), u32> {
        self.ends.iter().enumerate().map(|(i, &p)| (p, i as u32)).collect()
    }
    /// Düğüm başına (komşu, bağlantı) listesi. Yönlü akışta iki uca da yazılır.
    pub fn incident(&self) -> Rows<(u32, u32)> {
        let it = self.ends.iter().enumerate().flat_map(|(i, &(u, v))| {
            let a = Some((u as usize, (v, i as u32)));
            let b = (u != v).then_some((v as usize, (u, i as u32)));
            a.into_iter().chain(b)
        });
        Rows::group(self.n(), it, (0, 0))
    }
    pub fn is_t(&self, x: &[Iv]) -> bool {
        x == &self.t[..]
    }

    /// Yönleri atar; döngüler düşer.
    pub fn undirected(&self) -> std::borrow::Cow<'_, Stream> {
        if !self.directed {
            return std::borrow::Cow::Borrowed(self);
        }
        let mut s = self.same_nodes(self.times.clone());
        s.directed = false;
        let at = self.link_index();
        for (i, &(u, v)) in self.ends.iter().enumerate() {
            if u == v {
                continue;
            }
            match at.get(&(v, u)) {
                Some(&j) if (j as usize) < i => continue,
                Some(&j) => {
                    let ts = unite([self.ltimes.get(i), self.ltimes.get(j as usize)].concat());
                    let ps = if s.weighted { sum_pieces([self.lpieces.get(i), self.lpieces.get(j as usize)].concat(), s.discrete, false) } else { vec![] };
                    s.push_link(u, v, &ts, &ps);
                }
                None => s.push_link(u, v, self.ltimes.get(i), if s.weighted { self.lpieces.get(i) } else { &[] }),
            }
        }
        std::borrow::Cow::Owned(s)
    }
    /// Yalnız iki yönü de olan bağlantılar (yönlü klik tanımı).
    pub fn mutual(&self) -> std::borrow::Cow<'_, Stream> {
        if !self.directed {
            return std::borrow::Cow::Borrowed(self);
        }
        let mut s = self.same_nodes(self.times.clone());
        s.directed = false;
        s.weighted = false;
        let at = self.link_index();
        for (i, &(u, v)) in self.ends.iter().enumerate() {
            if u == v {
                continue;
            }
            if let Some(&j) = at.get(&(v, u)) {
                if i < j as usize {
                    s.push_link(u, v, &meet(self.ltimes.get(i), self.ltimes.get(j as usize)), &[]);
                }
            }
        }
        std::borrow::Cow::Owned(s)
    }
}

// ── Ham girdiden kurma ────────────────────────────────────────────────────

/// Ham aralık: uçlar, açık uç işaretleri, uçlardaki ağırlıklar.
#[derive(Clone, Copy, Debug)]
pub struct Raw {
    pub b: f64,
    pub e: f64,
    pub open: (bool, bool),
    pub w0: f64,
    pub w1: f64,
}
#[derive(Default)]
pub struct NodeIn {
    pub id: String,
    pub side: u8,
    pub label: Option<String>,
    pub group: Option<String>,
    pub times: Option<Vec<Raw>>,
    pub weight: Option<f64>,
}
#[derive(Default)]
pub struct Spec {
    pub t: Option<Vec<Raw>>,
    pub discrete: bool,
    pub directed: bool,
    pub bipartite: bool,
    pub weighted: bool,
    pub node_weighted: bool,
    pub strict: bool,
    pub nodes: Vec<NodeIn>,
    /// (u, v, aralıklar); aralık verilmemişse bütün T.
    pub links: Vec<(String, String, Option<Vec<Raw>>, f64)>,
}

const LIMIT: f64 = (1i64 << 60) as f64;
pub fn to_tick(t: f64, scale: f64) -> i64 {
    // En yakın vuruş; ölçek 2'nin kuvveti ya da küçük tam sayı olduğundan çarpımın hatası yarım vuruştan küçüktür.
    (t * scale).round() as i64
}
pub fn interval(b: f64, e: f64, open: (bool, bool), scale: f64, discrete: bool) -> R<Iv> {
    if !b.is_finite() || !e.is_finite() {
        return Err(format!("Geçersiz aralık: [{b}, {e}]"));
    }
    if e < b {
        return Err(format!("Aralığın sonu başından önce: [{b}, {e}]"));
    }
    if discrete {
        if b.fract() != 0.0 || e.fract() != 0.0 {
            return Err(format!("Ayrık zamanda tam sayı gerekir: [{b}, {e}]"));
        }
        return Ok(Iv::new(2 * b as i64, 2 * (e as i64 + 1)));
    }
    Ok(Iv::new(2 * to_tick(b, scale) + open.0 as i64, 2 * to_tick(e, scale) + !open.1 as i64))
}

/// Bütün zamanları tam sayı yapan en küçük ölçek. Ondalık basamaklar, saat, dakika,
/// saniye ve milisaniye denenir; hiçbiri uymazsa f64'ün taşıdığından ince bir ikili ölçek seçilir.
pub fn pick_scale(ts: impl Iterator<Item = f64> + Clone) -> f64 {
    let top = ts.clone().fold(0f64, |m, t| m.max(t.abs()));
    const TRY: [f64; 16] = [1.0, 2.0, 4.0, 8.0, 10.0, 100.0, 1000.0, 1e4, 1e5, 1e6, 24.0, 1440.0, 86400.0, 86400e3, 1e9, 1e12];
    'next: for s in TRY {
        if top * s > LIMIT {
            continue;
        }
        for t in ts.clone() {
            let k = (t * s).round();
            // Aynı ondalık sayının iki f64 yazımı (yuvarlama kırıntısı) tek vuruşa düşer.
            if (k / s - t).abs() > 4.0 * f64::EPSILON * t.abs().max(top * 0.25) {
                continue 'next;
            }
        }
        return s;
    }
    let mut s = 1.0;
    while s * top < LIMIT / 2.0 && s < 2f64.powi(80) {
        s *= 2.0;
    }
    s
}

impl Spec {
    fn raws(&self) -> impl Iterator<Item = &Raw> + Clone {
        self.t.iter().flatten().chain(self.nodes.iter().flat_map(|n| n.times.iter().flatten())).chain(self.links.iter().flat_map(|l| l.2.iter().flatten()))
    }
    pub fn build(self, scale: Option<f64>) -> R<Stream> {
        let scale = if self.discrete { 1.0 } else { scale.unwrap_or_else(|| pick_scale(self.raws().flat_map(|r| [r.b, r.e]))) };
        let d = self.discrete;
        let iv = |r: &Raw| interval(r.b, r.e, r.open, scale, d);
        let piece = |r: &Raw| -> R<Piece> { Ok(Piece { iv: iv(r)?, w0: r.w0, w1: r.w1 }) };
        let t = match &self.t {
            Some(x) => unite(x.iter().map(iv).collect::<R<_>>()?),
            None => {
                let (mut lo, mut hi) = (f64::INFINITY, f64::NEG_INFINITY);
                for r in self.raws() {
                    lo = lo.min(r.b);
                    hi = hi.max(r.e);
                }
                if lo > hi {
                    (lo, hi) = (0.0, 0.0);
                }
                vec![interval(lo, hi, (false, false), scale, d)?]
            }
        };
        if t.is_empty() {
            return Err("Gözlem aralığı T boş".into());
        }
        let hull = Iv::new(t[0].b, t[t.len() - 1].e);
        let mut at: HashMap<String, u32> = HashMap::new();
        let mut names = Names::default();
        let (mut side, mut label, mut group) = (vec![], HashMap::new(), HashMap::new());
        let mut rawn: Vec<Option<Vec<Piece>>> = vec![];
        let mut nw = self.node_weighted;
        let full = |w: f64| -> Vec<Piece> { t.iter().map(|&x| Piece::flat(x, w)).collect() };
        for n in &self.nodes {
            let ps = match &n.times {
                Some(x) => x.iter().map(piece).collect::<R<Vec<_>>>()?,
                None => full(n.weight.unwrap_or(1.0)),
            };
            nw |= ps.iter().any(|p| p.w0 != 1.0 || p.w1 != 1.0);
            let i = *at.entry(n.id.clone()).or_insert_with(|| {
                names.push(&n.id);
                side.push(0);
                rawn.push(None);
                names.len() as u32 - 1
            });
            if n.side != 0 {
                side[i as usize] = n.side;
            }
            if let Some(x) = &n.label {
                label.insert(i, x.clone());
            }
            if let Some(x) = &n.group {
                group.insert(i, x.clone());
            }
            if self.strict {
                let ts = unite(ps.iter().map(|p| p.iv).collect());
                if meet_len(&ts, &t) != measure(&ts) {
                    return Err(format!("\"{}\" düğümü T dışında zaman içeriyor", n.id));
                }
            }
            rawn[i as usize].get_or_insert_with(Vec::new).extend(ps);
        }
        let mut weighted = self.weighted;
        let mut rows: Vec<(u32, u32, Piece)> = vec![];
        for (u, v, ts, w) in &self.links {
            let mut id = |x: &String| {
                *at.entry(x.clone()).or_insert_with(|| {
                    names.push(x);
                    side.push(0);
                    rawn.push(None);
                    names.len() as u32 - 1
                })
            };
            let (a, b) = (id(u), id(v));
            if a == b && !self.directed {
                return Err(format!("\"{u}\" düğümü kendisine bağlı; döngü yalnız yönlü akışta olabilir"));
            }
            match ts {
                Some(ts) => {
                    for r in ts {
                        rows.push((a, b, piece(r)?));
                    }
                }
                None if self.t.is_some() => rows.extend(full(*w).into_iter().map(|p| (a, b, p))),
                None => rows.push((a, b, Piece::flat(hull, *w))),
            }
        }
        weighted |= rows.iter().any(|r| r.2.w0 != 1.0 || r.2.w1 != 1.0);
        let mut s = Stream { discrete: d, directed: self.directed, bipartite: self.bipartite, weighted, node_weighted: nw, scale, t, names, side, label, group, ..Default::default() };
        for r in rawn {
            match r {
                Some(ps) => {
                    let ts = meet(&unite(ps.iter().map(|p| p.iv).collect()), &s.t);
                    s.times.push(&ts);
                    if nw {
                        s.npieces.push(&clip_pieces(&sum_pieces(ps, d, false), &ts, d));
                    }
                }
                None => {
                    s.times.push(&s.t.clone());
                    if nw {
                        s.npieces.push(&s.t.iter().map(|&x| Piece::flat(x, 1.0)).collect::<Vec<_>>());
                    }
                }
            }
        }
        s.fill_links(rows.len(), |i| rows[i], self.strict)?;
        s.sides()?;
        Ok(s)
    }
}

impl Stream {
    /// Satırları düğüm çiftine göre toplar, uçların mevcudiyetine kırpar. Sıra ilk görünüştür.
    pub fn fill_links(&mut self, m: usize, row: impl Fn(usize) -> (u32, u32, Piece), strict: bool) -> R<()> {
        let directed = self.directed;
        let key = |u: u32, v: u32| -> u64 { if directed || u < v { (u as u64) << 32 | v as u64 } else { (v as u64) << 32 | u as u64 } };
        let mut idx: Vec<(u64, u32)> = (0..m)
            .map(|i| {
                let r = row(i);
                (key(r.0, r.1), i as u32)
            })
            .collect();
        crate::sweep::sort(&mut idx);
        // Grupları ilk satırlarına göre sırala.
        let mut groups: Vec<(u32, u32, u32)> = vec![];
        let mut i = 0;
        while i < idx.len() {
            let mut j = i + 1;
            while j < idx.len() && idx[j].0 == idx[i].0 {
                j += 1;
            }
            groups.push((idx[i].1, i as u32, j as u32));
            i = j;
        }
        crate::sweep::sort(&mut groups);
        let d = self.discrete;
        let (mut ivs, mut full) = (vec![], vec![]);
        for (first, a, b) in groups {
            let (u, v, _) = row(first as usize);
            ivs.clear();
            ivs.extend(idx[a as usize..b as usize].iter().map(|x| row(x.1 as usize).2.iv));
            if ivs.len() == 1 && !ivs[0].empty() {
                full.clear();
                full.push(ivs[0]);
            } else {
                full = unite(std::mem::take(&mut ivs));
            }
            let (tu, tv) = (self.times.get(u as usize), self.times.get(v as usize));
            let inside = |x: &Iv, t: &[Iv]| t.len() == 1 && t[0].b <= x.b && x.e <= t[0].e;
            let whole = full.iter().all(|x| inside(x, tu) && inside(x, tv));
            let ts = if whole { full.clone() } else { meet(&full, &meet(tu, tv)) };
            if !whole && (measure(&ts) < measure(&full) || ts.len() < full.len()) {
                if strict {
                    return Err(format!("\"{}\"–\"{}\" bağlantısı uçlarından biri yokken var", self.names.get(u as usize), self.names.get(v as usize)));
                }
                self.clipped += 1;
            }
            if ts.is_empty() {
                continue;
            }
            let ps = if self.weighted { clip_pieces(&sum_pieces(idx[a as usize..b as usize].iter().map(|x| row(x.1 as usize).2).collect(), d, false), &ts, d) } else { vec![] };
            self.push_link(u, v, &ts, &ps);
        }
        Ok(())
    }
    /// Taraf bilgisi eksikse bağlantı yönünden çıkar: u üst, v alt.
    pub fn sides(&mut self) -> R<()> {
        if !self.bipartite {
            return Ok(());
        }
        for &(u, v) in &self.ends {
            let (u, v) = (u as usize, v as usize);
            match (self.side[u], self.side[v]) {
                (0, 0) => (self.side[u], self.side[v]) = (TOP, BOTTOM),
                (0, x) => self.side[u] = 3 - x,
                (x, 0) => self.side[v] = 3 - x,
                _ => {}
            }
            if self.side[u] == self.side[v] {
                return Err(format!("İki parçalı akışta \"{}\" ile \"{}\" aynı tarafta", self.names.get(u), self.names.get(v)));
            }
        }
        for x in &mut self.side {
            if *x == 0 {
                *x = BOTTOM;
            }
        }
        Ok(())
    }
    /// Zamanları daha ince bir ölçeğe taşır (iki akışı ortak ölçekte buluşturmak için).
    pub fn rescale(&mut self, k: i64) {
        if k == 1 {
            return;
        }
        let f = |x: &mut Iv| {
            x.b = (x.b >> 1) * k * 2 + (x.b & 1);
            x.e = (x.e >> 1) * k * 2 + (x.e & 1);
        };
        self.scale *= k as f64;
        self.t.iter_mut().for_each(f);
        self.times.val.iter_mut().for_each(f);
        self.ltimes.val.iter_mut().for_each(f);
        self.npieces.val.iter_mut().for_each(|p| f(&mut p.iv));
        self.lpieces.val.iter_mut().for_each(|p| f(&mut p.iv));
    }
}
