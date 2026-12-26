//! Zamanı, anlık çizge G_t'nin sabit kaldığı hücrelere böler. Örnekleme ya da dilimleme yoktur:
//! her kesimde yalnız değişen düğüm ve bağlantılar bildirilir.
use crate::stream::*;
use crate::time::*;

/// Olay dizileri kesim sırasındadır: (kesim, öğe).
pub struct Events {
    pub t: Vec<i64>,
    pub node_in: Vec<(i64, u32)>,
    pub node_out: Vec<(i64, u32)>,
    pub link_in: Vec<(i64, u32)>,
    pub link_out: Vec<(i64, u32)>,
}
fn events<T: Copy>(rows: &Rows<T>, iv: impl Fn(&T) -> Iv) -> (Vec<(i64, u32)>, Vec<(i64, u32)>) {
    let (mut a, mut b) = (Vec::with_capacity(rows.val.len()), Vec::with_capacity(rows.val.len()));
    for (i, r) in rows.iter().enumerate() {
        for x in r {
            let x = iv(x);
            a.push((x.b, i as u32));
            b.push((x.e, i as u32));
        }
    }
    sort(&mut a);
    sort(&mut b);
    (a, b)
}
pub fn sort<T: Ord + Send>(v: &mut [T]) {
    #[cfg(feature = "paralel")]
    {
        use rayon::prelude::*;
        v.par_sort_unstable();
    }
    #[cfg(not(feature = "paralel"))]
    v.sort_unstable();
}

/// Bir kesimdeki değişiklikler ve ardından gelen hücre [key, next).
pub struct Step<'a> {
    pub link_out: &'a [(i64, u32)],
    pub node_out: &'a [(i64, u32)],
    pub node_in: &'a [(i64, u32)],
    pub link_in: &'a [(i64, u32)],
    pub cell: Iv,
}

impl Events {
    pub fn new(s: &Stream) -> Events {
        let (node_in, node_out) = events(&s.times, |x| *x);
        let (link_in, link_out) = events(&s.ltimes, |x| *x);
        Events { t: s.t.iter().flat_map(|x| [x.b, x.e]).collect(), node_in, node_out, link_in, link_out }
    }
    /// Son kesimde hücre boştur (b = e).
    pub fn run(&self, mut f: impl FnMut(Step)) {
        let mut at = [0usize; 5];
        fn take<'a>(v: &'a [(i64, u32)], i: &mut usize, k: i64) -> &'a [(i64, u32)] {
            let a = *i;
            while *i < v.len() && v[*i].0 == k {
                *i += 1;
            }
            &v[a..*i]
        }
        let next = |at: &[usize; 5]| -> Option<i64> {
            let p = |v: &Vec<(i64, u32)>, i: usize| v.get(i).map(|x| x.0);
            [self.t.get(at[4]).copied(), p(&self.link_out, at[0]), p(&self.node_out, at[1]), p(&self.node_in, at[2]), p(&self.link_in, at[3])].into_iter().flatten().min()
        };
        let mut key = match next(&at) {
            Some(k) => k,
            None => return,
        };
        loop {
            let link_out = take(&self.link_out, &mut at[0], key);
            let node_out = take(&self.node_out, &mut at[1], key);
            let node_in = take(&self.node_in, &mut at[2], key);
            let link_in = take(&self.link_in, &mut at[3], key);
            while at[4] < self.t.len() && self.t[at[4]] == key {
                at[4] += 1;
            }
            let to = next(&at);
            f(Step { link_out, node_out, node_in, link_in, cell: Iv::new(key, to.unwrap_or(key)) });
            match to {
                Some(k) => key = k,
                None => return,
            }
        }
    }
}

/// Düğüm başına sıralı komşu listesi; val, bağlantı numarası ya da kullanıcının değeridir.
#[derive(Clone, Default)]
pub struct Adj {
    pub ids: Vec<Vec<u32>>,
    pub val: Vec<Vec<u32>>,
}
impl Adj {
    pub fn new(n: usize) -> Adj {
        Adj { ids: vec![vec![]; n], val: vec![vec![]; n] }
    }
    #[inline]
    pub fn add(&mut self, u: u32, v: u32, x: u32) {
        let a = &mut self.ids[u as usize];
        let i = if a.last().map_or(true, |&l| l < v) { a.len() } else { a.partition_point(|&w| w < v) };
        a.insert(i, v);
        self.val[u as usize].insert(i, x);
    }
    #[inline]
    pub fn del(&mut self, u: u32, v: u32) {
        if let Ok(i) = self.ids[u as usize].binary_search(&v) {
            self.ids[u as usize].remove(i);
            self.val[u as usize].remove(i);
        }
    }
    #[inline]
    pub fn deg(&self, u: u32) -> usize {
        self.ids[u as usize].len()
    }
    #[inline]
    pub fn has(&self, u: u32, v: u32) -> bool {
        self.ids[u as usize].binary_search(&v).is_ok()
    }
    #[inline]
    pub fn get(&self, u: u32, v: u32) -> Option<u32> {
        self.ids[u as usize].binary_search(&v).ok().map(|i| self.val[u as usize][i])
    }
}

/// Sıralı iki listenin ortak öğeleri; f(öğe, a'daki yeri, b'deki yeri).
#[inline]
pub fn common(a: &[u32], b: &[u32], mut f: impl FnMut(u32, usize, usize)) {
    // Biri çok kısaysa onun öğeleri ötekinde ikili aramayla bulunur.
    let swap = b.len() > 24 * a.len();
    if swap || a.len() > 24 * b.len() {
        let (long, short) = if swap { (b, a) } else { (a, b) };
        let mut lo = 0;
        for (j, x) in short.iter().enumerate() {
            match long[lo..].binary_search(x) {
                Ok(i) => {
                    let i = lo + i;
                    if swap {
                        f(*x, j, i)
                    } else {
                        f(*x, i, j)
                    }
                    lo = i + 1
                }
                Err(i) => lo += i,
            }
        }
        return;
    }
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        let (x, y) = (a[i], b[j]);
        if x == y {
            f(x, i, j);
        }
        i += (x <= y) as usize;
        j += (y <= x) as usize;
    }
}

/// Yönsüz hücre süpürmesi: her hücrede hazır komşuluk. f(hücre, mevcut düğümler, komşuluk, dokunulan düğümler).
pub fn cells(s: &Stream, mut f: impl FnMut(Iv, &Present, &Adj, &[u32])) {
    let ev = Events::new(s);
    let mut adj = Adj::new(s.n());
    let mut here = Present::new(s.n());
    let mut touched = vec![];
    ev.run(|c| {
        for &(_, l) in c.link_out {
            let (u, v) = s.ends[l as usize];
            adj.del(u, v);
            adj.del(v, u);
            touched.extend([u, v]);
        }
        for &(_, v) in c.node_out {
            here.del(v);
            touched.push(v);
        }
        for &(_, v) in c.node_in {
            here.add(v);
            touched.push(v);
        }
        for &(_, l) in c.link_in {
            let (u, v) = s.ends[l as usize];
            adj.add(u, v, l);
            adj.add(v, u, l);
            touched.extend([u, v]);
        }
        if !c.cell.empty() {
            touched.sort_unstable();
            touched.dedup();
            f(c.cell, &here, &adj, &touched);
            touched.clear();
        }
    });
}

/// O anda mevcut düğümler; ekleme, çıkarma ve sorgu sabit zamanlı.
pub struct Present {
    pub list: Vec<u32>,
    at: Vec<u32>,
}
impl Present {
    pub fn new(n: usize) -> Present {
        Present { list: vec![], at: vec![u32::MAX; n] }
    }
    pub fn add(&mut self, v: u32) {
        self.at[v as usize] = self.list.len() as u32;
        self.list.push(v);
    }
    pub fn del(&mut self, v: u32) {
        let i = self.at[v as usize] as usize;
        self.list.swap_remove(i);
        if i < self.list.len() {
            self.at[self.list[i] as usize] = i as u32;
        }
        self.at[v as usize] = u32::MAX;
    }
    #[inline]
    pub fn has(&self, v: u32) -> bool {
        self.at[v as usize] != u32::MAX
    }
}

/// Düğüm başına, yalnız değiştiğinde ilerletilen integraller.
pub struct Lazy<const K: usize> {
    pub sum: Vec<[i128; K]>,
    now: Vec<[i64; K]>,
    since: Vec<i64>,
}
impl<const K: usize> Lazy<K> {
    pub fn new(n: usize) -> Self {
        Lazy { sum: vec![[0; K]; n], now: vec![[0; K]; n], since: vec![0; n] }
    }
    #[inline]
    pub fn flush(&mut self, v: usize, t: i64) {
        let dt = (t - self.since[v]) as i128;
        self.since[v] = t;
        if dt != 0 {
            for k in 0..K {
                self.sum[v][k] += self.now[v][k] as i128 * dt;
            }
        }
    }
    #[inline]
    pub fn set(&mut self, v: usize, t: i64, x: [i64; K]) {
        self.flush(v, t);
        self.now[v] = x;
    }
    #[inline]
    pub fn add(&mut self, v: usize, t: i64, k: usize, x: i64) {
        self.flush(v, t);
        self.now[v][k] += x;
    }
    /// Son andan sonra bütün değerleri kapatır.
    pub fn close(mut self, t: i64) -> Vec<[i128; K]> {
        for v in 0..self.sum.len() {
            self.flush(v, t);
        }
        self.sum
    }
}
