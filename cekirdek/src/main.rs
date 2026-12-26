//! Komut satırı: her satırı bir JSON istek olan akış okur, her istek için bir JSON satırı yazar.
use akis_cekirdek::ops::Engine;
use std::io::{BufRead, Read, Write};

fn main() {
    let (stdin, mut out) = (std::io::stdin(), std::io::BufWriter::new(std::io::stdout()));
    let mut e = Engine::default();
    for line in stdin.lock().lines().map_while(Result::ok).filter(|l| !l.trim().is_empty()) {
        let r = match file(&mut e, &line) {
            Some(r) => r,
            None => e.call(&line),
        };
        let r = r.unwrap_or_else(|x| akis_cekirdek::json::obj(|o| { o.set("$error", x); }));
        if writeln!(out, "{r}").and_then(|_| out.flush()).is_err() {
            return;
        }
    }
}
/// {"op":"file","path":…}: açık tabloya dosyayı akıtır.
fn file(e: &mut Engine, line: &str) -> Option<Result<String, String>> {
    let v: serde_json::Value = serde_json::from_str(line).ok()?;
    if v.get("op")?.as_str()? != "file" {
        return None;
    }
    let mut run = || -> Result<String, String> {
        let l = e.loader.as_mut().ok_or("Tablo açılmadı")?;
        let mut f = std::fs::File::open(v["path"].as_str().unwrap_or("")).map_err(|x| x.to_string())?;
        let mut buf = vec![0u8; 4 << 20];
        loop {
            match f.read(&mut buf).map_err(|x| x.to_string())? {
                0 => return Ok("null".into()),
                n => l.feed(&buf[..n]),
            }
        }
    };
    Some(run())
}
