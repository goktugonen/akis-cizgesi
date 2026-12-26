//! Akış çizgesi hesap çekirdeği.
pub mod basic;
pub mod between;
pub mod bip;
pub mod cluster;
pub mod directed;
pub mod json;
pub mod num;
pub mod ops;
pub mod paths;
pub mod stream;
pub mod structure;
pub mod sweep;
pub mod table;
pub mod time;
pub mod weighted;

use std::cell::RefCell;
type Hook = Box<dyn FnMut(f64)>;
thread_local! {
    static PROGRESS: RefCell<Option<Hook>> = const { RefCell::new(None) };
}
/// Uzun hesapların 0..1 ilerlemesi.
pub fn progress(x: f64) {
    PROGRESS.with(|p| {
        if let Some(f) = p.borrow_mut().as_mut() {
            f(x)
        }
    });
}
pub fn on_progress(f: Option<Hook>) {
    PROGRESS.with(|p| *p.borrow_mut() = f);
}

/// Masaüstünde bir hesabı yarıda kesen bayrak: kurulduğu iş parçacığının başlattığı hesaplar ona bakar.
#[cfg(feature = "paralel")]
mod stop {
    use std::sync::{atomic::AtomicBool, Arc};
    thread_local! {
        static STOP: std::cell::RefCell<Option<Arc<AtomicBool>>> = const { std::cell::RefCell::new(None) };
    }
    pub fn stop_with(x: Arc<AtomicBool>) {
        STOP.with(|s| *s.borrow_mut() = Some(x));
    }
    pub fn stopper() -> Option<Arc<AtomicBool>> {
        STOP.with(|s| s.borrow().clone())
    }
}
#[cfg(feature = "paralel")]
pub use stop::{stop_with, stopper};

/// Tarayıcı işçisinin çağırdığı ince C arabirimi. Metinler UTF-8, dönüş (uzunluk << 32 | adres).
#[cfg(target_arch = "wasm32")]
mod wasm {
    use crate::ops::Engine;
    use std::cell::RefCell;
    #[link(wasm_import_module = "env")]
    extern "C" {
        fn progress(x: f64);
        fn failed(p: *const u8, n: usize);
    }
    thread_local! {
        static ENGINE: RefCell<Engine> = RefCell::new(Engine::default());
        static OUT: RefCell<String> = const { RefCell::new(String::new()) };
    }
    #[no_mangle]
    pub extern "C" fn start() {
        std::panic::set_hook(Box::new(|e| {
            let x = e.to_string();
            unsafe { failed(x.as_ptr(), x.len()) }
        }));
        crate::on_progress(Some(Box::new(|x| unsafe { progress(x) })));
    }
    #[no_mangle]
    pub extern "C" fn alloc(n: usize) -> *mut u8 {
        let mut v = Vec::<u8>::with_capacity(n);
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }
    /// # Safety
    /// p, alloc(n) ile alınmış ve n baytı doldurulmuş olmalı.
    #[no_mangle]
    pub unsafe extern "C" fn feed(p: *mut u8, n: usize) {
        let v = Vec::from_raw_parts(p, n, n);
        ENGINE.with(|e| {
            if let Some(l) = e.borrow_mut().loader.as_mut() {
                l.feed(&v)
            }
        });
    }
    /// # Safety
    /// p, alloc(n) ile alınmış ve n baytı doldurulmuş olmalı.
    #[no_mangle]
    pub unsafe extern "C" fn call(p: *mut u8, n: usize) -> u64 {
        let req = String::from_utf8_unchecked(Vec::from_raw_parts(p, n, n));
        let out = ENGINE.with(|e| e.borrow_mut().call(&req)).unwrap_or_else(|x| crate::json::obj(|o| {
            o.set("$error", x);
        }));
        OUT.with(|o| {
            *o.borrow_mut() = out;
            let o = o.borrow();
            (o.len() as u64) << 32 | o.as_ptr() as u64
        })
    }
    #[no_mangle]
    pub extern "C" fn done() {
        OUT.with(|o| *o.borrow_mut() = String::new());
    }
}
