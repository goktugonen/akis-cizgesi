//! Sonuç yazımı. Sayılar en kısa, geri okununca aynı değeri veren biçimdedir; sonsuz 1e999 yazılır.
use std::fmt::Write;

#[derive(Default)]
pub struct W(pub String);
pub trait J {
    fn put(&self, w: &mut W);
}
impl J for f64 {
    fn put(&self, w: &mut W) {
        if self.is_nan() {
            w.0.push_str("null");
        } else if self.is_infinite() {
            w.0.push_str(if *self > 0.0 { "1e999" } else { "-1e999" });
        } else if self.fract() == 0.0 && self.abs() < 1e15 {
            let _ = write!(w.0, "{}", *self as i64);
        } else {
            let _ = write!(w.0, "{self:?}");
        }
    }
}
macro_rules! ints { ($($t:ty)*) => { $(impl J for $t { fn put(&self, w: &mut W) { let _ = write!(w.0, "{self}"); } })* } }
ints!(usize u32 u64 i64 bool);
impl J for str {
    fn put(&self, w: &mut W) {
        w.0.push('"');
        let mut from = 0;
        for (i, b) in self.bytes().enumerate() {
            if b >= 32 && b != b'"' && b != b'\\' {
                continue;
            }
            w.0.push_str(&self[from..i]);
            let _ = match b {
                b'"' | b'\\' => write!(w.0, "\\{}", b as char),
                _ => write!(w.0, "\\u{b:04x}"),
            };
            from = i + 1;
        }
        w.0.push_str(&self[from..]);
        w.0.push('"');
    }
}
impl J for String {
    fn put(&self, w: &mut W) {
        self.as_str().put(w)
    }
}
impl<T: J + ?Sized> J for &T {
    fn put(&self, w: &mut W) {
        (**self).put(w)
    }
}
impl<T: J> J for Option<T> {
    fn put(&self, w: &mut W) {
        match self {
            Some(x) => x.put(w),
            None => w.0.push_str("null"),
        }
    }
}
/// Hazır JSON metni.
pub struct Raw(pub String);
impl J for Raw {
    fn put(&self, w: &mut W) {
        w.0.push_str(&self.0)
    }
}

impl W {
    pub fn obj(&mut self, f: impl FnOnce(&mut Obj)) {
        self.0.push('{');
        f(&mut Obj { w: self, first: true });
        self.0.push('}');
    }
    pub fn arr(&mut self, f: impl FnOnce(&mut Arr)) {
        self.0.push('[');
        f(&mut Arr { w: self, first: true });
        self.0.push(']');
    }
    /// Anahtar sırası korunan eşlem: {"$m":[[anahtar,değer],…]}
    pub fn map(&mut self, f: impl FnOnce(&mut Arr)) {
        self.0.push_str("{\"$m\":");
        self.arr(f);
        self.0.push('}');
    }
}
pub struct Obj<'a> {
    w: &'a mut W,
    first: bool,
}
impl Obj<'_> {
    fn key(&mut self, k: &str) -> &mut W {
        if !std::mem::replace(&mut self.first, false) {
            self.w.0.push(',');
        }
        k.put(self.w);
        self.w.0.push(':');
        self.w
    }
    pub fn set(&mut self, k: &str, v: impl J) -> &mut Self {
        v.put(self.key(k));
        self
    }
    pub fn all(&mut self, ks: &[&str], vs: &[f64]) -> &mut Self {
        ks.iter().zip(vs).for_each(|(k, v)| {
            self.set(k, *v);
        });
        self
    }
    pub fn obj(&mut self, k: &str, f: impl FnOnce(&mut Obj)) {
        self.key(k).obj(f)
    }
    pub fn arr(&mut self, k: &str, f: impl FnOnce(&mut Arr)) {
        self.key(k).arr(f)
    }
    pub fn map(&mut self, k: &str, f: impl FnOnce(&mut Arr)) {
        self.key(k).map(f)
    }
    pub fn with(&mut self, k: &str, f: impl FnOnce(&mut W)) {
        f(self.key(k))
    }
}
pub struct Arr<'a> {
    w: &'a mut W,
    first: bool,
}
impl Arr<'_> {
    fn next(&mut self) -> &mut W {
        if !std::mem::replace(&mut self.first, false) {
            self.w.0.push(',');
        }
        self.w
    }
    pub fn push(&mut self, v: impl J) -> &mut Self {
        v.put(self.next());
        self
    }
    pub fn obj(&mut self, f: impl FnOnce(&mut Obj)) {
        self.next().obj(f)
    }
    pub fn arr(&mut self, f: impl FnOnce(&mut Arr)) {
        self.next().arr(f)
    }
    /// Eşlemin bir satırı.
    pub fn entry(&mut self, k: &str, f: impl FnOnce(&mut W)) {
        let w = self.next();
        w.0.push('[');
        k.put(w);
        w.0.push(',');
        f(w);
        w.0.push(']');
    }
}
pub fn obj(f: impl FnOnce(&mut Obj)) -> String {
    let mut w = W::default();
    w.obj(f);
    w.0
}
pub fn arr(f: impl FnOnce(&mut Arr)) -> String {
    let mut w = W::default();
    w.arr(f);
    w.0
}
pub fn map(f: impl FnOnce(&mut Arr)) -> String {
    let mut w = W::default();
    w.map(f);
    w.0
}
