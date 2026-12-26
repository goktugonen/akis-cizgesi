//! Zaman cebiri. Zamanlar tam sayı vuruşlardır. Kesim k = 2t + s: s = 0 t'nin hemen öncesi,
//! s = 1 hemen sonrası. [b,e] = (2b, 2e+1), [b,e[ = (2b, 2e), ]b,e] = (2b+1, 2e+1).
//! Ayrık zamanda [b,e] ⊂ ℕ, (2b, 2(e+1)) olarak tutulur; ölçü iki durumda da uç farkıdır.

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Iv {
    pub b: i64,
    pub e: i64,
}
impl Iv {
    #[inline]
    pub fn new(b: i64, e: i64) -> Iv {
        Iv { b, e }
    }
    #[inline]
    pub fn empty(self) -> bool {
        self.b >= self.e
    }
    #[inline]
    pub fn len(self) -> i64 {
        (self.e >> 1) - (self.b >> 1)
    }
    #[inline]
    pub fn cut(self, o: Iv) -> Iv {
        Iv { b: self.b.max(o.b), e: self.e.min(o.e) }
    }
    #[inline]
    pub fn has(self, t: i64) -> bool {
        self.b <= 2 * t && 2 * t < self.e
    }
    #[inline]
    pub fn start(self) -> i64 {
        self.b >> 1
    }
    /// Aralığın son anı.
    #[inline]
    pub fn last(self, discrete: bool) -> i64 {
        (self.e >> 1) - discrete as i64
    }
}

/// Aralık boyunca doğrusal w0→w1 ağırlık.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Piece {
    pub iv: Iv,
    pub w0: f64,
    pub w1: f64,
}

pub fn measure(x: &[Iv]) -> i64 {
    x.iter().map(|v| v.len()).sum()
}

/// Birleşim: sıralı, ayrık, bitişikleri birleştirilmiş.
pub fn unite(mut v: Vec<Iv>) -> Vec<Iv> {
    v.retain(|x| !x.empty());
    if v.windows(2).any(|w| w[0] > w[1]) {
        v.sort_unstable();
    }
    let mut out: Vec<Iv> = Vec::with_capacity(v.len());
    for x in v {
        match out.last_mut() {
            Some(p) if x.b <= p.e => p.e = p.e.max(x.e),
            _ => out.push(x),
        }
    }
    out
}

pub fn meet(a: &[Iv], b: &[Iv]) -> Vec<Iv> {
    let mut out = Vec::new();
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        let c = a[i].cut(b[j]);
        if !c.empty() {
            out.push(c);
        }
        if a[i].e < b[j].e {
            i += 1
        } else {
            j += 1
        }
    }
    out
}
pub fn meet_len(a: &[Iv], b: &[Iv]) -> i64 {
    let (mut i, mut j, mut s) = (0, 0, 0);
    while i < a.len() && j < b.len() {
        let c = a[i].cut(b[j]);
        if !c.empty() {
            s += c.len();
        }
        if a[i].e < b[j].e {
            i += 1
        } else {
            j += 1
        }
    }
    s
}
pub fn minus(a: &[Iv], b: &[Iv]) -> Vec<Iv> {
    let mut out = Vec::new();
    for x in a {
        let mut k = x.b;
        for y in b {
            if y.e <= k {
                continue;
            }
            if y.b >= x.e {
                break;
            }
            if k < y.b {
                out.push(Iv::new(k, y.b));
            }
            k = y.e;
        }
        if k < x.e {
            out.push(Iv::new(k, x.e));
        }
    }
    out
}
#[inline]
pub fn find(v: &[Iv], t: i64) -> Option<usize> {
    let i = v.partition_point(|x| x.e <= 2 * t);
    (i < v.len() && v[i].b <= 2 * t).then_some(i)
}
pub fn has(v: &[Iv], t: i64) -> bool {
    find(v, t).is_some()
}

impl Piece {
    pub fn flat(iv: Iv, w: f64) -> Piece {
        Piece { iv, w0: w, w1: w }
    }
    pub fn at(&self, t: f64, discrete: bool) -> f64 {
        if self.w0 == self.w1 {
            return self.w0;
        }
        let (b, e) = (self.iv.start() as f64, self.iv.last(discrete) as f64);
        if e == b {
            self.w0
        } else if t == e {
            self.w1
        } else {
            self.w0 + (self.w1 - self.w0) * (t - b) / (e - b)
        }
    }
    pub fn clip(&self, iv: Iv, discrete: bool) -> Option<Piece> {
        let c = self.iv.cut(iv);
        (!c.empty()).then(|| Piece { iv: c, w0: self.at(c.start() as f64, discrete), w1: self.at(c.last(discrete) as f64, discrete) })
    }
}
/// İki liste de sıralıdır.
pub fn clip_pieces(ps: &[Piece], ivs: &[Iv], discrete: bool) -> Vec<Piece> {
    let mut out = Vec::with_capacity(ps.len());
    let (mut i, mut j) = (0, 0);
    while i < ps.len() && j < ivs.len() {
        if let Some(c) = ps[i].clip(ivs[j], discrete) {
            out.push(c);
        }
        if ps[i].iv.e < ivs[j].e {
            i += 1
        } else {
            j += 1
        }
    }
    out
}

/// Üst üste binen parçaların ağırlıklarını toplar. exact: uçta değen kapalı aralıklar
/// o anda gerçekten iki kez sayılır (komşu sayımı).
pub fn sum_pieces(mut ps: Vec<Piece>, discrete: bool, exact: bool) -> Vec<Piece> {
    ps.retain(|p| !p.iv.empty());
    ps.sort_by_key(|p| p.iv);
    if ps.len() < 2 {
        return ps;
    }
    if !discrete && !exact {
        for i in 0..ps.len() - 1 {
            let c = ps[i + 1].iv;
            let a = &mut ps[i].iv;
            if a.e & 1 == 1 && c.b & 1 == 0 && a.e >> 1 == c.b >> 1 && a.len() > 0 && c.len() > 0 {
                a.e -= 1;
            }
        }
    }
    if ps.windows(2).all(|w| w[0].iv.e <= w[1].iv.b) {
        return join(ps);
    }
    let mut cuts: Vec<i64> = ps.iter().flat_map(|p| [p.iv.b, p.iv.e]).collect();
    cuts.sort_unstable();
    cuts.dedup();
    let (mut out, mut active, mut k) = (Vec::new(), Vec::<usize>::new(), 0);
    for w in cuts.windows(2) {
        let iv = Iv::new(w[0], w[1]);
        while k < ps.len() && ps[k].iv.b <= iv.b {
            active.push(k);
            k += 1;
        }
        active.retain(|&i| ps[i].iv.e > iv.b);
        if active.is_empty() {
            continue;
        }
        let (a, z) = (iv.start() as f64, iv.last(discrete) as f64);
        let (mut w0, mut w1) = (0.0, 0.0);
        for &i in &active {
            w0 += ps[i].at(a, discrete);
            w1 += ps[i].at(z, discrete);
        }
        out.push(Piece { iv, w0, w1 });
    }
    join(out)
}
fn join(ps: Vec<Piece>) -> Vec<Piece> {
    let mut out: Vec<Piece> = Vec::with_capacity(ps.len());
    for q in ps {
        match out.last_mut() {
            Some(p) if p.iv.e == q.iv.b && p.w0 == p.w1 && q.w0 == q.w1 && p.w0 == q.w0 => p.iv.e = q.iv.e,
            _ => out.push(q),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cebir() {
        let c = |b: i64, e: i64| Iv::new(2 * b, 2 * e + 1);
        assert_eq!(unite(vec![c(3, 5), c(1, 3), Iv::new(12, 13)]), vec![c(1, 5), Iv::new(12, 13)]);
        assert_eq!(unite(vec![Iv::new(2, 6), Iv::new(7, 9)]).len(), 2); // [1,3[ ile ]3,4] arasında 3 yok
        assert_eq!(meet(&[c(1, 5)], &[c(5, 9)]), vec![c(5, 5)]);
        assert_eq!(minus(&[c(1, 5)], &[c(2, 3)]), vec![Iv::new(2, 4), Iv::new(7, 11)]);
        assert_eq!(measure(&minus(&[c(1, 5)], &[c(2, 3)])), 3);
        let s = sum_pieces(vec![Piece::flat(c(0, 4), 1.0), Piece::flat(c(2, 6), 2.0)], false, false);
        assert_eq!(s.iter().map(|p| p.w0).collect::<Vec<_>>(), vec![1.0, 3.0, 2.0]);
    }
}
