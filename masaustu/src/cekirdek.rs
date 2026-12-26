//! Arayüzün her bağlantısı için bir çekirdek ve onu çalıştıran bir iş parçacığı.
use akis_cekirdek::{json, on_progress, ops::Engine, stop_with};
use std::collections::HashMap;
use std::panic::{catch_unwind, resume_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::{mpsc, Arc, Mutex};
use wry::RequestAsyncResponder as Answer;

use crate::reply;

enum Job {
    Call(Vec<u8>, Answer),
    Feed(Vec<u8>, Answer),
}
struct Line {
    jobs: mpsc::Sender<Job>,
    stop: Arc<AtomicBool>,
    done: Arc<AtomicU64>,
}
#[derive(Default)]
pub struct Pool(Mutex<HashMap<String, Line>>);

impl Pool {
    pub fn take(&self, what: &str, id: &str, body: Vec<u8>, answer: Answer) {
        let mut all = self.0.lock().unwrap_or_else(|x| x.into_inner());
        match what {
            // Süren hesap bir sonraki denetimde kesilir, çekirdek belleğiyle birlikte bırakılır.
            "kapat" => {
                if let Some(x) = all.remove(id) {
                    x.stop.store(true, Relaxed);
                }
                answer.respond(reply(200, "text/plain", &b""[..]));
            }
            "ilerleme" => {
                let x = all.get(id).map_or(0.0, |x| f64::from_bits(x.done.load(Relaxed)));
                answer.respond(reply(200, "text/plain", x.to_string().into_bytes()));
            }
            "cagri" | "besle" => {
                let x = all.entry(id.to_owned()).or_insert_with(start);
                let job = if what == "besle" { Job::Feed(body, answer) } else { Job::Call(body, answer) };
                if let Err(mpsc::SendError(Job::Call(_, a) | Job::Feed(_, a))) = x.jobs.send(job) {
                    a.respond(reply(500, "text/plain", "Çekirdek kapandı".as_bytes()));
                }
            }
            _ => answer.respond(reply(404, "text/plain", &b""[..])),
        }
    }
}

fn start() -> Line {
    let (jobs, inbox) = mpsc::channel();
    let (stop, done) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicU64::new(0)));
    let line = Line { jobs, stop: stop.clone(), done: done.clone() };
    std::thread::Builder::new().name("cekirdek".into()).stack_size(64 << 20).spawn(move || work(inbox, stop, done)).expect("iş parçacığı açılamadı");
    line
}

fn work(inbox: mpsc::Receiver<Job>, stop: Arc<AtomicBool>, done: Arc<AtomicU64>) {
    stop_with(stop.clone());
    let (halt, seen) = (stop.clone(), done.clone());
    on_progress(Some(Box::new(move |x| {
        if halt.load(Relaxed) {
            resume_unwind(Box::new("durduruldu"));
        }
        seen.store(x.to_bits(), Relaxed);
    })));
    let mut engine = Engine::default();
    for job in inbox {
        if stop.load(Relaxed) {
            return;
        }
        done.store(0, Relaxed);
        let (out, answer) = match job {
            Job::Feed(data, a) => (
                catch_unwind(AssertUnwindSafe(|| {
                    if let Some(l) = engine.loader.as_mut() {
                        l.feed(&data)
                    }
                    String::new()
                })),
                a,
            ),
            Job::Call(req, a) => (catch_unwind(AssertUnwindSafe(|| call(&mut engine, &req))), a),
        };
        match out {
            Ok(x) => answer.respond(reply(200, "application/json; charset=utf-8", x.into_bytes())),
            // Yarıda kalan çekirdeğe güvenilmez: arayüz yeni bağlantı açar.
            Err(e) => {
                let why = e.downcast_ref::<String>().cloned().or_else(|| e.downcast_ref::<&str>().map(|x| x.to_string())).unwrap_or_default();
                answer.respond(reply(500, "text/plain; charset=utf-8", format!("Çekirdek hatası: {why}").into_bytes()));
                return;
            }
        }
    }
}
fn call(engine: &mut Engine, req: &[u8]) -> String {
    std::str::from_utf8(req).map_err(|x| x.to_string()).and_then(|x| engine.call(x)).unwrap_or_else(|x| {
        json::obj(|o| {
            o.set("$error", x);
        })
    })
}
