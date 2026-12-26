//! Büyük tabloların akıtılarak okunması. Dosya parça parça gelir; satırlar metin olarak tutulmaz.
//! Sütun rollerini çağıran belirler (tarayıcıda src/core/io.js, komut satırında --roles).
use crate::json;
use crate::num::Fx;
use crate::stream::*;
use crate::time::*;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::hash::Hasher;

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Links,
    Nodes,
    Time,
}
#[derive(Clone, Copy)]
struct Roles {
    u: usize,
    v: usize,
    b: usize,
    e: usize,
    t: usize,
    w: usize,
    side: usize,
    group: usize,
    label: usize,
}
const NO: usize = usize::MAX;
struct Table {
    kind: Kind,
    delim: u8,
    r: Roles,
    /// Okunacak en büyük sütun.
    last: usize,
    skip: bool,
    row: usize,
    header: bool,
    size: usize,
    read: usize,
    rest: Vec<u8>,
}

/// Ad → sıra; açık adresli tablo.
#[derive(Default)]
struct Intern {
    names: Names,
    slot: Vec<u32>,
}
impl Intern {
    fn hash(s: &[u8]) -> usize {
        let mut h = Fx::default();
        h.write(s);
        let x = h.finish();
        (x ^ (x >> 32)) as usize
    }
    fn find(&self, s: &[u8]) -> (usize, Option<u32>) {
        let mask = self.slot.len() - 1;
        let mut i = Self::hash(s) & mask;
        loop {
            match self.slot[i] {
                u32::MAX => return (i, None),
                x if self.names.get(x as usize).as_bytes() == s => return (i, Some(x)),
                _ => i = (i + 1) & mask,
            }
        }
    }
    fn id(&mut self, s: &[u8]) -> u32 {
        if (self.names.len() + 1) * 2 > self.slot.len() {
            self.slot = vec![u32::MAX; (self.slot.len() * 2).max(1024)];
            for i in 0..self.names.len() {
                let (k, _) = self.find(self.names.get(i).as_bytes());
                self.slot[k] = i as u32;
            }
        }
        let text = std::str::from_utf8(s);
        let fixed;
        let s = match text {
            Ok(x) => x,
            Err(_) => {
                fixed = String::from_utf8_lossy(s).into_owned();
                &fixed
            }
        };
        let (k, x) = self.find(s.as_bytes());
        x.unwrap_or_else(|| {
            self.names.push(s);
            self.slot[k] = self.names.len() as u32 - 1;
            self.slot[k]
        })
    }
}
#[derive(Default, Clone)]
struct NodeRow {
    side: u8,
    group: Option<String>,
    label: Option<String>,
    times: Vec<[f64; 3]>,
    timed: bool,
}

pub struct Loader {
    bipartite: bool,
    directed: bool,
    discrete: bool,
    t: Option<[f64; 2]>,
    duration: f64,
    table: Option<Table>,
    ids: Intern,
    nodes: HashMap<u32, NodeRow>,
    node_weighted: bool,
    ends: Vec<(u32, u32)>,
    b: Vec<f64>,
    /// Hiçbir satırın süresi yoksa boş kalır (e = b).
    e: Vec<f64>,
    w: Vec<f64>,
    weighted: bool,
    periods: HashMap<Vec<u8>, (f64, f64)>,
    windows: Vec<(f64, f64)>,
    has_time: bool,
    points: bool,
    lo: f64,
    hi: f64,
    dates: bool,
    numbers: bool,
    bad: usize,
    /// Raporda önce bağlantı tablosunun sorunu yazılır: (sıra, metin).
    first_bad: Option<(u8, String)>,
    rows: usize,
}

fn blank(s: &[u8]) -> bool {
    s.is_empty() || (s.len() <= 4 && matches!(s.to_ascii_lowercase().as_slice(), b"na" | b"nan" | b"null" | b"-" | b"...")) || s == "…".as_bytes()
}
fn number(s: &[u8]) -> Option<f64> {
    let neg = s.first() == Some(&b'-');
    let d = if neg || s.first() == Some(&b'+') { &s[1..] } else { s };
    if !d.is_empty() && d.len() <= 15 && d.iter().all(u8::is_ascii_digit) {
        let x = d.iter().fold(0u64, |a, c| a * 10 + (c - b'0') as u64) as f64;
        return Some(if neg { -x } else { x });
    }
    if !d.first()?.is_ascii_digit() || !d.iter().all(|c| matches!(c, b'0'..=b'9' | b'.' | b',' | b'e' | b'E' | b'+' | b'-')) {
        return None;
    }
    let mut buf = [0u8; 64];
    let n = s.len();
    if n > 64 {
        return None;
    }
    buf[..n].copy_from_slice(s);
    buf[..n].iter_mut().for_each(|c| {
        if *c == b',' {
            *c = b'.'
        }
    });
    std::str::from_utf8(&buf[..n]).ok()?.parse().ok()
}
fn days(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468
}
fn day(y: i64, m: i64, d: i64) -> Option<f64> {
    let last = match m {
        4 | 6 | 9 | 11 => 30,
        2 if y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) => 29,
        2 => 28,
        1..=12 => 31,
        _ => return None,
    };
    (d >= 1 && d <= last).then(|| days(y, m, d) as f64)
}
/// 2020-01-31, 2020/1, 2020-01-31 12:30[:15[.25]][Z] ve 31.01.2020 → 1970'ten beri gün.
fn date(s: &[u8]) -> Option<f64> {
    struct P<'a>(&'a [u8]);
    impl P<'_> {
        fn int(&mut self, lo: usize, hi: usize) -> Option<i64> {
            let k = self.0.iter().take(hi).take_while(|c| c.is_ascii_digit()).count();
            let x = self.0[..k].iter().fold(0, |x, c| x * 10 + (c - b'0') as i64);
            self.0 = &self.0[k..];
            (k >= lo).then_some(x)
        }
        fn eat(&mut self, set: &[u8]) -> bool {
            let hit = self.0.first().is_some_and(|c| set.contains(c));
            if hit {
                self.0 = &self.0[1..];
            }
            hit
        }
    }
    const SEP: &[u8] = b"-/.";
    let year = s.len() > 4 && s[..4].iter().all(u8::is_ascii_digit);
    let mut p = P(s);
    if !year {
        let d = p.int(1, 2)?;
        let m = p.eat(SEP).then(|| p.int(1, 2))??;
        let y = p.eat(SEP).then(|| p.int(4, 4))??;
        return p.0.is_empty().then(|| day(y, m, d))?;
    }
    let y = p.int(4, 4)?;
    let m = p.eat(SEP).then(|| p.int(1, 2))??;
    let d = if p.eat(SEP) { p.int(1, 2)? } else { 1 };
    let mut ms = 0.0;
    if p.eat(b"T ") {
        let h = p.int(1, 2)?;
        let mi = p.eat(b":").then(|| p.int(2, 2))??;
        if h > 24 || mi > 59 {
            return None;
        }
        ms = (h * 3_600_000 + mi * 60_000) as f64;
        if p.eat(b":") {
            let rest = p.0.strip_suffix(b"Z").unwrap_or(p.0);
            if !rest.first()?.is_ascii_digit() {
                return None;
            }
            ms += std::str::from_utf8(rest).ok()?.parse::<f64>().ok()? * 1000.0;
            p.0 = b"";
        }
        p.eat(b"Z");
    }
    p.0.is_empty().then(|| day(y, m, d))?.map(|x| (x * 86400e3 + ms) / 86400e3)
}
fn text(s: &[u8]) -> String {
    String::from_utf8_lossy(s).into_owned()
}
/// JavaScript'in Math.round'u: yarımlar yukarı.
fn round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Bir satırın hücreleri; tırnaklı hücrede "" bir tırnaktır.
struct Row<'a> {
    cell: Vec<&'a [u8]>,
    quoted: Vec<(usize, Vec<u8>)>,
}
impl Row<'_> {
    fn get(&self, i: usize) -> &[u8] {
        if !self.quoted.is_empty() {
            if let Some(x) = self.quoted.iter().find(|x| x.0 == i) {
                return &x.1;
            }
        }
        if i < self.cell.len() {
            self.cell[i]
        } else {
            b""
        }
    }
}
/// Satır sonu tırnaklı hücrenin içinde değilse satır tamamdır. Hücrenin ortasındaki tırnak sıradan bir harftir.
fn whole(x: &[u8], delim: u8) -> bool {
    if x.last() != Some(&b'\n') {
        return false;
    }
    if delim == b' ' || !x.contains(&b'"') {
        return true;
    }
    let (mut inside, mut start) = (false, true);
    for &c in x {
        if inside {
            // "" önce kapatır; ardından gelen tırnak yeniden açar.
            inside = c != b'"';
            start = c == b'"';
        } else if c == b'"' && start {
            inside = true;
        } else {
            start = c == delim || (start && c == b' ');
        }
    }
    !inside
}
fn split<'a>(line: &'a [u8], delim: u8, last: usize, row: &mut Row<'a>) {
    row.cell.clear();
    row.quoted.clear();
    if delim == b' ' {
        row.cell.extend(line.split(|c| c.is_ascii_whitespace()).filter(|x| !x.is_empty()).take(last + 1));
        return;
    }
    let mut p = 0;
    while row.cell.len() <= last {
        let from = p;
        while p < line.len() && line[p] == b' ' {
            p += 1;
        }
        if line.get(p) == Some(&b'"') {
            let mut x = vec![];
            p += 1;
            while p < line.len() {
                if line[p] == b'"' {
                    if line.get(p + 1) != Some(&b'"') {
                        p += 1;
                        break;
                    }
                    p += 1;
                }
                x.push(line[p]);
                p += 1;
            }
            while p < line.len() && line[p] != delim {
                x.push(line[p]);
                p += 1;
            }
            row.quoted.push((row.cell.len(), x.trim_ascii().to_vec()));
            row.cell.push(b"");
        } else {
            while p < line.len() && line[p] != delim {
                p += 1;
            }
            row.cell.push(line[from..p].trim_ascii());
        }
        if p >= line.len() {
            break;
        }
        p += 1;
    }
}

impl Loader {
    pub fn new(a: &Value) -> R<Loader> {
        let on = |k: &str| a.get(k).and_then(|x| x.as_bool()).unwrap_or(false);
        let t = match a.get("T").and_then(|x| x.as_array()) {
            Some(x) if x.len() == 2 => {
                let one = |v: &Value| v.as_f64().or_else(|| v.as_str().and_then(|s| number(s.trim().as_bytes()).or_else(|| date(s.trim().as_bytes())))).ok_or("Zaman okunamadı");
                Some([one(&x[0])?, one(&x[1])?])
            }
            _ => None,
        };
        Ok(Loader {
            bipartite: on("bipartite"),
            directed: on("directed"),
            discrete: on("discrete"),
            weighted: on("weighted"),
            t,
            duration: a.get("duration").and_then(|x| x.as_f64()).unwrap_or(0.0),
            table: None,
            ids: Intern::default(),
            nodes: HashMap::new(),
            node_weighted: false,
            ends: vec![],
            b: vec![],
            e: vec![],
            w: vec![],
            periods: HashMap::new(),
            windows: vec![],
            has_time: false,
            points: false,
            lo: f64::INFINITY,
            hi: f64::NEG_INFINITY,
            dates: false,
            numbers: false,
            bad: 0,
            first_bad: None,
            rows: 0,
        })
    }
    /// Sıradaki tablo: { kind, roles, delim, header, size }. Zaman tablosu, varsa, ilk gelmelidir.
    pub fn next(&mut self, a: &Value) -> R<()> {
        self.end_table();
        let kind = match a.get("kind").and_then(|x| x.as_str()) {
            Some("links") => Kind::Links,
            Some("nodes") => Kind::Nodes,
            Some("time") => Kind::Time,
            _ => return Err("Bu tablo türü büyük veri kipinde okunamıyor".into()),
        };
        let g = |k: &str| a.get("roles").and_then(|r| r.get(k)).and_then(|x| x.as_u64()).map_or(NO, |x| x as usize);
        let r = Roles { u: if kind == Kind::Links { g("u") } else { g("id") }, v: g("v"), b: g("b"), e: g("e"), t: g("t"), w: g("w"), side: g("side"), group: g("group"), label: g("label") };
        match kind {
            Kind::Links if r.u == NO => return Err("\"Birinci düğüm\" sütunu seçilmedi".into()),
            Kind::Links if r.v == NO => return Err("\"İkinci düğüm\" sütunu seçilmedi".into()),
            Kind::Nodes if r.u == NO => return Err("Düğüm adı sütunu seçilmedi".into()),
            Kind::Time if r.b == NO && r.t == NO => return Err("Zaman sütunu seçilmedi".into()),
            _ => {}
        }
        if kind == Kind::Links && r.w != NO && !self.weighted {
            self.weighted = true;
        }
        if kind == Kind::Links && r.w != NO && self.w.len() < self.ends.len() {
            self.w.resize(self.ends.len(), 1.0);
        }
        self.node_weighted |= kind == Kind::Nodes && r.w != NO;
        self.points |= kind == Kind::Time && r.b == NO;
        self.has_time |= kind == Kind::Time;
        let last = [r.u, r.v, r.b, r.e, r.t, r.w, r.side, r.group, r.label].into_iter().filter(|&x| x != NO).max().unwrap();
        let delim = a.get("delim").and_then(|x| x.as_str()).and_then(|x| x.bytes().next()).unwrap_or(b' ');
        self.table = Some(Table { kind, delim, r, last, skip: false, row: 0, header: a.get("header").and_then(|x| x.as_bool()).unwrap_or(false), size: a.get("size").and_then(|x| x.as_f64()).unwrap_or(0.0) as usize, read: 0, rest: vec![] });
        Ok(())
    }
    pub fn feed(&mut self, chunk: &[u8]) {
        let Some(mut t) = self.table.take() else { return };
        let first = t.read == 0;
        t.read += chunk.len();
        let mut data = chunk;
        if first {
            data = data.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(data);
            if t.kind == Kind::Links && t.size > chunk.len() {
                // Bellek ilk parçadaki satır yoğunluğuna göre bir kez ayrılır.
                let n = chunk.iter().filter(|&&c| c == b'\n').count();
                let k = (n as f64 / chunk.len() as f64 * t.size as f64 * 1.03) as usize;
                let _ = self.ends.try_reserve_exact(k);
                if t.r.b != NO || t.r.t != NO {
                    let _ = self.b.try_reserve_exact(k);
                }
                if t.r.e != NO {
                    let _ = self.e.try_reserve_exact(k);
                }
                if t.r.w != NO {
                    let _ = self.w.try_reserve_exact(k);
                }
            }
        }
        let mut row = Row { cell: vec![], quoted: vec![] };
        if !t.rest.is_empty() {
            // Önceki parçada yarım kalan satır.
            let mut rest = std::mem::take(&mut t.rest);
            while !data.is_empty() {
                let k = data.iter().position(|&c| c == b'\n').map_or(data.len(), |k| k + 1);
                rest.extend_from_slice(&data[..k]);
                data = &data[k..];
                if whole(&rest, t.delim) {
                    break;
                }
            }
            if !whole(&rest, t.delim) {
                t.rest = rest;
                self.table = Some(t);
                return;
            }
            self.line(&mut t, &rest, &mut Row { cell: vec![], quoted: vec![] });
        }
        let mut p = 0;
        while p < data.len() {
            let mut from = p;
            let end = loop {
                match data[from..].iter().position(|&c| c == b'\n') {
                    None => break None,
                    Some(k) => {
                        from += k + 1;
                        if whole(&data[p..from], t.delim) {
                            break Some(from);
                        }
                    }
                }
            };
            match end {
                None => {
                    t.rest = data[p..].to_vec();
                    break;
                }
                Some(e) => {
                    self.line(&mut t, &data[p..e], &mut row);
                    p = e;
                }
            }
        }
        self.table = Some(t);
    }
    fn end_table(&mut self) {
        if let Some(mut t) = self.table.take() {
            let rest = std::mem::take(&mut t.rest);
            if !rest.is_empty() {
                self.line(&mut t, &rest, &mut Row { cell: vec![], quoted: vec![] });
            }
        }
    }
    fn line<'a>(&mut self, t: &mut Table, line: &'a [u8], row: &mut Row<'a>) {
        let line = line.trim_ascii_end();
        match line.iter().find(|c| !c.is_ascii_whitespace()) {
            None | Some(b'#' | b'%') => return,
            _ => {}
        }
        t.row += 1;
        if t.header && !t.skip {
            t.skip = true;
            return;
        }
        split(line, t.delim, t.last, row);
        if let Err(x) = self.take(t, row) {
            self.bad += 1;
            let (rank, name) = match t.kind {
                Kind::Time => (0, "zaman tablosu: "),
                Kind::Links => (1, ""),
                Kind::Nodes => (2, "düğüm tablosu: "),
            };
            if self.first_bad.as_ref().is_none_or(|x| x.0 > rank) {
                self.first_bad = Some((rank, format!("satır {}, {name}{x}", t.row)));
            }
        }
    }
    fn time(&mut self, s: &[u8]) -> R<f64> {
        if blank(s) {
            return Ok(f64::NAN);
        }
        let x = match number(s) {
            Some(x) => {
                self.numbers = true;
                x
            }
            None => {
                let x = date(s).ok_or_else(|| format!("Zaman okunamadı: \"{}\"", text(s)))?;
                self.dates = true;
                x
            }
        };
        self.see(x);
        Ok(x)
    }
    fn see(&mut self, x: f64) {
        self.lo = self.lo.min(x);
        self.hi = self.hi.max(x);
    }
    /// Satırın [b, e] aralığı; verilmeyen uç NaN'dır.
    fn span(&mut self, r: &Roles, row: &Row) -> R<(f64, f64)> {
        let period = |me: &mut Self, i: usize| -> Option<(f64, f64)> {
            if me.periods.is_empty() {
                return None;
            }
            let p = *me.periods.get(row.get(i))?;
            me.see(p.0);
            me.see(p.1);
            Some(p)
        };
        let (mut b, mut e) = (f64::NAN, f64::NAN);
        if r.b != NO || r.e != NO {
            let p = if r.b == NO { None } else { period(self, r.b) };
            if r.b != NO {
                b = match p {
                    Some(p) => p.0,
                    None => self.time(row.get(r.b))?,
                };
            }
            e = if r.e == NO {
                p.map_or(b, |p| p.1)
            } else {
                match period(self, r.e) {
                    Some(p) => p.1,
                    None => self.time(row.get(r.e))?,
                }
            };
        } else if r.t != NO {
            if let Some(p) = period(self, r.t) {
                return Ok(p);
            }
            b = self.time(row.get(r.t))?;
            if b.is_nan() {
                return Err("zaman boş".into());
            }
            e = b + self.duration;
            self.see(e);
        }
        if e < b {
            return Err("bitiş başlangıçtan önce".into());
        }
        Ok((b, e))
    }
    fn weight(r: &Roles, row: &Row) -> R<f64> {
        if r.w == NO || blank(row.get(r.w)) {
            return Ok(1.0);
        }
        number(row.get(r.w)).ok_or_else(|| "ağırlık sayı değil".into())
    }
    fn take(&mut self, t: &Table, row: &Row) -> R<()> {
        let r = &t.r;
        match t.kind {
            Kind::Time => {
                let b = self.time(row.get(if r.b != NO { r.b } else { r.t }))?;
                let e = if r.e == NO { b } else { self.time(row.get(r.e))? };
                if b.is_nan() || e.is_nan() {
                    return Err("zaman boş".into());
                }
                if e < b {
                    return Err("bitiş başlangıçtan önce".into());
                }
                self.windows.push((b, e));
                if r.u != NO && !row.get(r.u).is_empty() {
                    self.periods.insert(row.get(r.u).to_vec(), (b, e));
                }
            }
            Kind::Links => {
                let (u, v) = (row.get(r.u), row.get(r.v));
                if u.is_empty() || v.is_empty() {
                    return Err("düğüm adı boş".into());
                }
                let (b, e) = self.span(r, row)?;
                let w = Self::weight(r, row)?;
                let (u, v) = (self.ids.id(u), self.ids.id(v));
                let n = self.ends.len();
                if n >= u32::MAX as usize {
                    return Err("satır sayısı 4 milyarı aşıyor".into());
                }
                // Hiç zaman görülmediyse sütun açılmaz; açılınca önceki satırlar "bütün T" sayılır.
                if !(b.is_nan() && e.is_nan()) && self.b.len() < n {
                    self.b.resize(n, f64::NAN);
                    if !self.e.is_empty() {
                        self.e.resize(n, f64::NAN);
                    }
                }
                if self.b.len() == n && (n > 0 || !b.is_nan() || !e.is_nan()) {
                    if self.e.is_empty() && b.to_bits() != e.to_bits() && !(b.is_nan() && e.is_nan()) {
                        self.e.reserve_exact(self.b.capacity());
                        self.e.extend_from_slice(&self.b);
                    }
                    let has = self.e.len() == n && (n > 0 || b != e);
                    self.b.push(b);
                    if has {
                        self.e.push(e);
                    }
                }
                if self.weighted && self.w.len() == n && r.w != NO {
                    self.w.push(w);
                } else if self.w.len() == n && n > 0 {
                    self.w.push(1.0);
                }
                self.ends.push((u, v));
                self.rows += 1;
            }
            Kind::Nodes => {
                let id = row.get(r.u);
                if id.is_empty() {
                    return Ok(());
                }
                let id = self.ids.id(id);
                let n = self.nodes.entry(id).or_default();
                let s = text(row.get(r.side)).trim().to_lowercase();
                if r.side != NO && !s.is_empty() {
                    n.side = if matches!(s.as_str(), "top" | "ust" | "üst" | "t" | "1" | "u" | "ü" | "⊤") { TOP } else { BOTTOM };
                }
                if r.group != NO && !row.get(r.group).is_empty() {
                    n.group = Some(text(row.get(r.group)));
                }
                if r.label != NO && !row.get(r.label).is_empty() {
                    n.label = Some(text(row.get(r.label)));
                }
                if [r.b, r.e, r.t, r.w].iter().any(|&x| x != NO) {
                    let ((b, e), w) = (self.span(r, row)?, Self::weight(r, row)?);
                    let n = self.nodes.get_mut(&id).unwrap();
                    n.timed = true;
                    n.times.push([b, e, w]);
                }
            }
        }
        Ok(())
    }

    /// Akışı kurar; ikinci değer okuma raporudur (JSON).
    pub fn finish(mut self) -> R<(Stream, String)> {
        self.end_table();
        if self.ends.is_empty() {
            return Err(match &self.first_bad {
                Some(x) => format!("Okunabilen satır yok. İlk sorun: {}", x.1),
                None => "Okunabilen satır yok".into(),
            });
        }
        if self.has_time && self.windows.is_empty() {
            return Err("Zaman tablosunda okunabilen satır yok".into());
        }
        let d = self.discrete;
        let is_static = self.lo > self.hi && self.t.is_none();
        let mut ts: Vec<(f64, f64)> = if let Some([a, b]) = self.t {
            vec![(a, b)]
        } else if self.has_time {
            if !self.periods.is_empty() || self.points {
                vec![(self.windows.iter().map(|x| x.0).fold(f64::INFINITY, f64::min), self.windows.iter().map(|x| x.1).fold(f64::NEG_INFINITY, f64::max))]
            } else {
                std::mem::take(&mut self.windows)
            }
        } else if is_static {
            vec![(0.0, if d { 0.0 } else { 1.0 })]
        } else {
            vec![(self.lo, self.hi)]
        };
        if d {
            ts.iter_mut().for_each(|x| *x = (x.0.floor(), x.1.ceil()));
        }
        let (from, to) = (ts.iter().map(|x| x.0).fold(f64::INFINITY, f64::min), ts.iter().map(|x| x.1).fold(f64::NEG_INFINITY, f64::max));
        let scale = if d {
            1.0
        } else {
            let own = self.nodes.values().flat_map(|n| n.times.iter().flat_map(|x| [x[0], x[1]]));
            pick_scale(self.b.iter().chain(&self.e).copied().chain(own).chain(ts.iter().flat_map(|x| [x.0, x.1])).filter(|x| !x.is_nan()))
        };
        let t = unite(ts.iter().map(|x| interval(x.0, x.1, (false, false), scale, d)).collect::<R<_>>()?);
        if t.is_empty() {
            return Err("Gözlem aralığı T boş".into());
        }
        let fix = |b: f64, e: f64| -> Iv {
            let (b, e) = (if b.is_nan() { from } else { b }, if e.is_nan() { to } else { e });
            let (b, e) = if d { (round(b), round(e)) } else { (b, e) };
            interval(b, e, (false, false), scale, d).unwrap_or(Iv::new(0, 0))
        };
        // T'ye değmeyen satırlar ve yönsüz akıştaki döngüler atlanır.
        let whole = t.len() == 1;
        let touches = |x: Iv| if whole { !x.empty() && x.b < t[0].e && t[0].b < x.e } else { !x.empty() && !meet(&[x], &t).is_empty() };
        let at = |b: &[f64], e: &[f64], i: usize| {
            if b.is_empty() {
                fix(f64::NAN, f64::NAN)
            } else {
                let x = *b.get(i).unwrap_or(&f64::NAN);
                fix(x, if e.is_empty() { x } else { *e.get(i).unwrap_or(&f64::NAN) })
            }
        };
        let (mut outside, mut selfs, mut k) = (0usize, 0usize, 0usize);
        let mut used = vec![false; self.ids.names.len()];
        self.nodes.keys().for_each(|&v| used[v as usize] = true);
        for i in 0..self.ends.len() {
            let (u, v) = self.ends[i];
            if !touches(at(&self.b, &self.e, i)) {
                outside += 1;
                continue;
            }
            if u == v && !self.directed {
                selfs += 1;
                continue;
            }
            used[u as usize] = true;
            used[v as usize] = true;
            self.ends[k] = (u, v);
            for x in [&mut self.b, &mut self.e, &mut self.w] {
                if i < x.len() {
                    x[k] = x[i];
                }
            }
            k += 1;
        }
        for x in [&mut self.b, &mut self.e, &mut self.w] {
            if !x.is_empty() {
                x.truncate(k);
            }
        }
        self.ends.truncate(k);
        let mut names = std::mem::take(&mut self.ids.names);
        self.ids.slot = vec![];
        if used.iter().any(|x| !x) {
            let mut to = vec![0u32; used.len()];
            let mut kept = Names::default();
            for (i, _) in used.iter().enumerate().filter(|x| *x.1) {
                to[i] = kept.len() as u32;
                kept.push(names.get(i));
            }
            names = kept;
            self.ends.iter_mut().for_each(|e| *e = (to[e.0 as usize], to[e.1 as usize]));
            self.nodes = std::mem::take(&mut self.nodes).into_iter().map(|(v, x)| (to[v as usize], x)).collect();
        }
        let n = names.len();
        let mut warn: Vec<String> = vec![];
        if self.dates && self.numbers {
            warn.push("Zaman sütununda tarih ile düz sayı karışık; düz sayılar gün sayısı olarak okundu.".into());
        }
        let mut side = vec![0u8; if self.bipartite { n } else { 0 }];
        if self.bipartite {
            self.sides(&names, &mut side, &mut warn)?;
        } else {
            side = vec![0; n];
            self.nodes.iter().for_each(|(&v, x)| side[v as usize] = x.side);
        }
        let mut s = Stream { discrete: d, directed: self.directed, bipartite: self.bipartite, weighted: self.weighted, node_weighted: self.node_weighted, scale, t, names, side, ..Default::default() };
        for v in 0..n as u32 {
            let x = self.nodes.get_mut(&v);
            let own = x.as_ref().is_some_and(|x| x.timed);
            if let Some(x) = x {
                if let Some(l) = x.label.take() {
                    s.label.insert(v, l);
                }
                if let Some(g) = x.group.take() {
                    s.group.insert(v, g);
                }
                if own {
                    let ps: Vec<Piece> = x.times.iter().map(|y| Piece::flat(fix(y[0], y[1]), y[2])).filter(|p| !p.iv.empty()).collect();
                    let ts = meet(&unite(ps.iter().map(|p| p.iv).collect()), &s.t);
                    s.times.push(&ts);
                    if s.node_weighted {
                        s.npieces.push(&clip_pieces(&sum_pieces(ps, d, false), &ts, d));
                    }
                }
            }
            if !own {
                s.times.val.extend_from_slice(&s.t);
                s.times.off.push(s.times.val.len());
                if s.node_weighted {
                    s.npieces.push(&s.t.iter().map(|&x| Piece::flat(x, 1.0)).collect::<Vec<_>>());
                }
            }
        }
        self.nodes.clear();
        let (ends, b, e, w) = (std::mem::take(&mut self.ends), std::mem::take(&mut self.b), std::mem::take(&mut self.e), std::mem::take(&mut self.w));
        s.fill_links(ends.len(), |i| (ends[i].0, ends[i].1, Piece::flat(at(&b, &e, i), *w.get(i).unwrap_or(&1.0))), false)?;
        if let Some(&(u, v)) = s.ends.iter().filter(|_| s.bipartite).find(|e| s.side[e.0 as usize] == s.side[e.1 as usize]) {
            return Err(format!("İki parçalı akışta \"{}\" ile \"{}\" aynı tarafta", s.names.get(u as usize), s.names.get(v as usize)));
        }
        if outside > 0 {
            warn.push(format!("{outside} satır seçilen zaman aralığının dışında kaldı."));
        }
        if selfs > 0 {
            warn.push(format!("{selfs} satırda düğüm kendisine bağlı; yönsüz akışta atlandı."));
        }
        if let Some(x) = &self.first_bad {
            warn.push(format!("{} satır atlandı. İlki: {}.", self.bad, x.1));
        }
        let note = json::obj(|o| {
            o.set("rows", self.rows).set("skipped", self.bad).set("isStatic", is_static).set("timeFormat", if self.dates { "date" } else { "number" });
            o.arr("warnings", |a| warn.iter().for_each(|x| { a.push(x); }));
        });
        Ok((s, note))
    }

    /// Taraflar: önce tablo, sonra bağlantı sütunları; oklar iki yöne de gidiyorsa iki renge boyama.
    fn sides(&self, names: &Names, side: &mut [u8], warn: &mut Vec<String>) -> R<()> {
        self.nodes.iter().for_each(|(&v, x)| side[v as usize] = x.side);
        let given: Vec<bool> = side.iter().map(|&x| x != 0).collect();
        let mut clash = None;
        for &(u, v) in &self.ends {
            for (x, s) in [(u as usize, TOP), (v as usize, BOTTOM)] {
                if side[x] == 0 {
                    side[x] = s;
                } else if side[x] != s && !given[x] {
                    clash = clash.or(Some(x));
                }
            }
        }
        if let Some(x) = clash {
            let err = || format!("\"{}\" iki sütunda da geçiyor; bu veri iki parçalı değil", names.get(x));
            if !self.directed {
                return Err(err());
            }
            let near = Rows::group(side.len(), self.ends.iter().flat_map(|&(u, v)| [(u as usize, v), (v as usize, u)]), 0u32);
            let own = side.to_vec();
            side.iter_mut().zip(&given).for_each(|(s, &g)| if !g { *s = 0 });
            let order = (0..side.len()).filter(|&v| given[v]).chain((0..side.len()).filter(|&v| !given[v]));
            let mut done = vec![false; side.len()];
            for v in order {
                if done[v] || near.get(v).is_empty() {
                    continue;
                }
                if side[v] == 0 {
                    side[v] = own[v];
                }
                done[v] = true;
                let mut q = vec![v];
                while let Some(x) = q.pop() {
                    for &y in near.get(x) {
                        let y = y as usize;
                        if side[y] == 0 {
                            side[y] = 3 - side[x];
                        } else if side[y] == side[x] {
                            return Err(err());
                        }
                        if !done[y] {
                            done[y] = true;
                            q.push(y);
                        }
                    }
                }
            }
        }
        // Bağlantısı da tarafı da olmayan düğüm: aynı gruptakiler tek taraftaysa oradan.
        if side.contains(&0) {
            let mut by: HashMap<&str, HashSet<u8>> = HashMap::new();
            for (&v, x) in &self.nodes {
                if let (Some(g), s @ 1..) = (&x.group, side[v as usize]) {
                    by.entry(g).or_default().insert(s);
                }
            }
            let (mut k, mut first) = (0, None);
            for v in 0..side.len() {
                if side[v] != 0 {
                    continue;
                }
                let g = self.nodes.get(&(v as u32)).and_then(|x| x.group.as_deref()).and_then(|g| by.get(g)).filter(|x| x.len() == 1);
                side[v] = match g {
                    Some(x) => *x.iter().next().unwrap(),
                    None => {
                        k += 1;
                        first = first.or(Some(v));
                        BOTTOM
                    }
                };
            }
            if let Some(v) = first {
                warn.push(format!("{k} düğümün bağlantısı da tarafı da yok; alt düğüm sayıldı. İlki: {}. Düğüm tablosuna \"taraf\" sütunu ekleyin.", names.get(v)));
            }
        }
        Ok(())
    }
}
