//! [2] bölüm 4: yönlü akış.
use crate::basic::weight_integral;
use crate::num::*;
use crate::stream::*;
use crate::sweep::*;
use crate::time::*;

pub struct Directed {
    pub density: f64,
    pub loops: f64,
    pub symmetric: f64,
    pub cyclic: f64,
    pub transitive: f64,
    pub in_out: Option<f64>,
    /// dOut, dIn, sOut, sIn, ccOut, ccIn, ccCyclic, ccTransitive
    pub node: Vec<[f64; 8]>,
}
pub const COLS: [&str; 8] = ["dOut", "dIn", "sOut", "sIn", "ccOut", "ccIn", "ccCyclic", "ccTransitive"];

pub fn directed(s: &Stream) -> R<Directed> {
    if !s.directed {
        return Err("Bu işlem yönlü akış ister".into());
    }
    let n = s.n();
    let (mut dout, mut din, mut sout, mut sin) = (vec![0i128; n], vec![0i128; n], vec![Dd::ZERO; n], vec![Dd::ZERO; n]);
    let (mut e, mut loops, mut sym) = (0i128, 0i128, 0i128);
    let at = s.link_index();
    for (l, &(u, v)) in s.ends.iter().enumerate() {
        let x = measure(s.ltimes.get(l)) as i128;
        e += x;
        dout[u as usize] += x;
        din[v as usize] += x;
        let w = weight_integral(&s.link_pieces(l));
        sout[u as usize] += w;
        sin[v as usize] += w;
        if u == v {
            loops += x;
        }
        if let Some(&k) = at.get(&(v, u)) {
            sym += meet_len(s.ltimes.get(l), s.ltimes.get(k as usize)) as i128;
        }
    }
    // Düğüm başına: çıkan (kapalı, bütün), giren (kapalı, bütün), döngüsel, geçişli, bütün.
    let mut acc = Lazy::<7>::new(n);
    let (mut out, mut inn) = (Adj::new(n), Adj::new(n));
    let (mut k, mut w, mut room, mut end) = (0i128, 0i128, 0i128, 0);
    let mut mark = vec![false; n];
    let mut dirty: Vec<u32> = vec![];
    Events::new(s).run(|c| {
        let t = c.cell.b >> 1;
        end = t;
        for &(_, l) in c.link_out {
            let (u, v) = s.ends[l as usize];
            out.del(u, v);
            inn.del(v, u);
        }
        for &(_, l) in c.link_in {
            let (u, v) = s.ends[l as usize];
            out.add(u, v, l);
            inn.add(v, u, l);
        }
        k += c.node_in.len() as i128 - c.node_out.len() as i128;
        let mut see = |v: u32| {
            if !mark[v as usize] {
                mark[v as usize] = true;
                dirty.push(v);
            }
        };
        for &(_, l) in c.link_out.iter().chain(c.link_in) {
            let (u, v) = s.ends[l as usize];
            see(u);
            see(v);
            for a in [&out, &inn] {
                for b in [&out, &inn] {
                    common(&a.ids[u as usize], &b.ids[v as usize], |x, _, _| see(x));
                }
            }
        }
        for v in dirty.drain(..) {
            let i = v as usize;
            mark[i] = false;
            let (o, n) = (&out.ids[i], &inn.ids[i]);
            let mut x = [0i64; 7];
            for (a, k) in [(o, 0), (n, 2)] {
                x[k + 1] = (a.len() * a.len()) as i64;
                for &u in a {
                    common(&out.ids[u as usize], a, |_, _, _| x[k] += 1);
                }
            }
            // u → v → w; döngüsel: w → u, geçişli: u → w
            for &z in o.iter().filter(|&&z| z != v) {
                common(&out.ids[z as usize], n, |y, _, _| x[4] += (y != v && y != z) as i64);
            }
            for &z in n.iter().filter(|&&z| z != v) {
                common(&out.ids[z as usize], o, |y, _, _| x[5] += (y != v && y != z) as i64);
            }
            let own = o.binary_search(&v).is_ok() as i64;
            let mut both = 0i64;
            common(o, n, |y, _, _| both += (y != v) as i64);
            x[6] = (o.len() as i64 - own) * (n.len() as i64 - own) - both;
            acc.set(i, t, x);
        }
        let m = c.cell.len() as i128;
        w += k * m;
        room += k * k * m;
    });
    let r = acc.close(end);
    let t = s.span() as i128;
    let (mut cyc, mut tra, mut den) = (0, 0, 0);
    let node = (0..n)
        .map(|v| {
            let x = &r[v];
            cyc += x[4];
            tra += x[5];
            den += x[6];
            [ratio(dout[v], t), ratio(din[v], t), ddiv(sout[v], Dd::int(t)), ddiv(sin[v], Dd::int(t)), ratio(x[0], x[1]), ratio(x[2], x[3]), ratio(x[4], x[6]), ratio(x[5], x[6])]
        })
        .collect();
    let f = |x: &[i128]| x.iter().map(|&a| s.dur(a)).collect::<Vec<_>>();
    Ok(Directed { density: ratio(e, room), loops: ratio(loops, w), symmetric: ratio(sym, e), cyclic: ratio(cyc, den), transitive: ratio(tra, den), in_out: correlation(&f(&din), &f(&dout)), node })
}
