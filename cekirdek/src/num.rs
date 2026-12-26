//! Yuvarlama hatasını sonucun son basamağının altında tutan toplama araçları.
//! Tam sayılar i128'de kesin toplanır; ağırlıklı toplamlar 106 bitlik çift-çift aritmetiktedir.

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Dd {
    pub hi: f64,
    pub lo: f64,
}

#[inline]
fn two_sum(a: f64, b: f64) -> (f64, f64) {
    let s = a + b;
    let t = s - a;
    (s, (a - (s - t)) + (b - t))
}
#[inline]
fn quick(a: f64, b: f64) -> Dd {
    let s = a + b;
    Dd { hi: s, lo: b - (s - a) }
}
#[inline]
fn split(a: f64) -> (f64, f64) {
    let t = 134217729.0 * a;
    let h = t - (t - a);
    (h, a - h)
}
#[inline]
fn two_prod(a: f64, b: f64) -> (f64, f64) {
    let p = a * b;
    if !p.is_finite() {
        return (p, 0.0);
    }
    let (ah, al) = split(a);
    let (bh, bl) = split(b);
    (p, ((ah * bh - p) + ah * bl + al * bh) + al * bl)
}

impl Dd {
    pub const ZERO: Dd = Dd { hi: 0.0, lo: 0.0 };
    #[inline]
    pub fn new(a: f64) -> Dd {
        Dd { hi: a, lo: 0.0 }
    }
    pub fn int(a: i128) -> Dd {
        let hi = a as f64;
        // 2^127'ye yuvarlanan değer dışında i128'e geri dönüş kesindir.
        let lo = if hi.abs() < 1.7e38 { (a - hi as i128) as f64 } else { 0.0 };
        quick(hi, lo)
    }
    #[inline]
    pub fn prod(a: f64, b: f64) -> Dd {
        let (hi, lo) = two_prod(a, b);
        Dd { hi, lo }
    }
    #[inline]
    pub fn add(self, o: Dd) -> Dd {
        let (s, e) = two_sum(self.hi, o.hi);
        let (t, f) = two_sum(self.lo, o.lo);
        let r = quick(s, e + t);
        quick(r.hi, r.lo + f)
    }
    #[inline]
    pub fn neg(self) -> Dd {
        Dd { hi: -self.hi, lo: -self.lo }
    }
    #[inline]
    pub fn sub(self, o: Dd) -> Dd {
        self.add(o.neg())
    }
    #[inline]
    pub fn mul(self, o: Dd) -> Dd {
        let (p, e) = two_prod(self.hi, o.hi);
        quick(p, e + (self.hi * o.lo + self.lo * o.hi))
    }
    #[inline]
    pub fn mulf(self, b: f64) -> Dd {
        let (p, e) = two_prod(self.hi, b);
        quick(p, e + self.lo * b)
    }
    pub fn div(self, o: Dd) -> Dd {
        let a = self.hi / o.hi;
        if !a.is_finite() {
            return Dd::new(a);
        }
        let r = self.sub(o.mulf(a));
        let b = r.hi / o.hi;
        let r = r.sub(o.mulf(b));
        quick(a, b).add(Dd::new(r.hi / o.hi))
    }
    #[inline]
    pub fn val(self) -> f64 {
        self.hi + self.lo
    }
    #[inline]
    pub fn zero(self) -> bool {
        self.hi == 0.0 && self.lo == 0.0
    }
}
impl std::ops::AddAssign for Dd {
    #[inline]
    fn add_assign(&mut self, o: Dd) {
        *self = self.add(o);
    }
}
impl std::ops::SubAssign for Dd {
    #[inline]
    fn sub_assign(&mut self, o: Dd) {
        *self = self.sub(o);
    }
}

/// a/b; b = 0 ise 0 (ölçü tanımlarındaki uzlaşım).
pub fn ratio(a: i128, b: i128) -> f64 {
    const M: i128 = 1 << 53;
    if b == 0 {
        0.0
    } else if a.abs() <= M && b.abs() <= M {
        a as f64 / b as f64
    } else {
        Dd::int(a).div(Dd::int(b)).val()
    }
}
pub fn div(a: f64, b: f64) -> f64 {
    if b == 0.0 {
        0.0
    } else {
        a / b
    }
}
pub fn ddiv(a: Dd, b: Dd) -> f64 {
    if b.zero() {
        0.0
    } else {
        a.div(b).val()
    }
}

/// a/w kesri, 2^-90 çözünürlüklü tam sayı olarak. Eklenen her değer aynı biçimde
/// çıkarıldığı için uzun süpürmelerde hata birikmez.
#[inline]
pub fn frac90(a: i64, w: i64) -> i128 {
    if w == 0 {
        0
    } else {
        ((a as i128) << 90) / w as i128
    }
}
pub fn from90(x: i128) -> Dd {
    let d = Dd::int(x);
    let k = 2f64.powi(-90);
    Dd { hi: d.hi * k, lo: d.lo * k }
}

/// Pearson ilintisi; değişkenlerden biri sabitse tanımsız.
pub fn correlation(xs: &[f64], ys: &[f64]) -> Option<f64> {
    let n = xs.len() as f64;
    let mean = |v: &[f64]| {
        let mut s = Dd::ZERO;
        for &x in v {
            s += Dd::new(x);
        }
        s.div(Dd::new(n))
    };
    let (mx, my) = (mean(xs), mean(ys));
    let (mut a, mut b, mut c) = (Dd::ZERO, Dd::ZERO, Dd::ZERO);
    for (&x, &y) in xs.iter().zip(ys) {
        let (p, q) = (Dd::new(x).sub(mx), Dd::new(y).sub(my));
        a += p.mul(q);
        b += p.mul(p);
        c += q.mul(q);
    }
    let bc = b.val() * c.val();
    (bc > 1e-24).then(|| a.val() / (b.val().sqrt() * c.val().sqrt()))
}

/// Tam sayı anahtarlar için hızlı karma.
#[derive(Default, Clone, Copy)]
pub struct Fx(u64);
impl std::hash::Hasher for Fx {
    fn finish(&self) -> u64 {
        self.0 ^ (self.0 >> 29)
    }
    fn write(&mut self, b: &[u8]) {
        for &x in b {
            self.write_u64(x as u64);
        }
    }
    fn write_u32(&mut self, x: u32) {
        self.write_u64(x as u64);
    }
    fn write_u64(&mut self, x: u64) {
        self.0 = (self.0.rotate_left(5) ^ x).wrapping_mul(0x517c_c1b7_2722_0a95);
    }
}
pub type FxMap<K, V> = std::collections::HashMap<K, V, std::hash::BuildHasherDefault<Fx>>;
/// Sırasız düğüm çifti anahtarı.
#[inline]
pub fn pair(a: u32, b: u32) -> u64 {
    if a < b {
        (a as u64) << 32 | b as u64
    } else {
        (b as u64) << 32 | a as u64
    }
}
#[inline]
pub fn unpair(k: u64) -> (u32, u32) {
    ((k >> 32) as u32, k as u32)
}

/// 0..n üzerinde f; paralel derlemede bütün işlemci çekirdeklerinde, sıra korunarak.
#[cfg(feature = "paralel")]
pub fn map<R: Send>(n: usize, f: impl Fn(usize) -> R + Sync + Send) -> Vec<R> {
    use rayon::prelude::*;
    let stop = crate::stopper();
    (0..n)
        .into_par_iter()
        .map(|i| {
            if stop.as_ref().is_some_and(|x| x.load(std::sync::atomic::Ordering::Relaxed)) {
                std::panic::resume_unwind(Box::new("durduruldu"));
            }
            f(i)
        })
        .collect()
}
#[cfg(not(feature = "paralel"))]
pub fn map<R>(n: usize, f: impl Fn(usize) -> R) -> Vec<R> {
    (0..n).map(f).collect()
}
