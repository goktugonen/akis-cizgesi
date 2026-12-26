//! Akış Çizgesi Analizi, masaüstü. Pencere tarayıcı sürümüyle aynı arayüzü gösterir; hesapları
//! WebAssembly yerine yerel çekirdek, bütün işlemci çekirdeklerinde ve bütün bellekle yapar.
//! Arayüz çekirdekle pencerenin içindeki `akis:` adresinden konuşur; ağ bağlantısı açılmaz.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod cekirdek;

use cekirdek::Pool;
use std::borrow::Cow;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Icon, WindowBuilder};
use wry::http::{header::CONTENT_TYPE, Response};
use wry::{WebContext, WebViewBuilder};

const PAGE: &str = include_str!("../sayfa.html");
const TRIAL: &str = include_str!("../sina.js");
const ICON: &[u8] = include_bytes!("../simge.rgba");

pub fn reply(status: u16, kind: &str, body: impl Into<Cow<'static, [u8]>>) -> Response<Cow<'static, [u8]>> {
    Response::builder().status(status).header(CONTENT_TYPE, kind).header("Cache-Control", "no-store").body(body.into()).unwrap()
}

fn main() {
    // `--sina dosya`: arayüzü kendi kendine dener, sonucu dosyaya yazıp kapanır.
    let args: Vec<String> = std::env::args().collect();
    let trial = args.iter().position(|x| x == "--sina").and_then(|i| args.get(i + 1).cloned());
    if let Err(e) = run(trial.clone()) {
        let text = format!("Pencere açılamadı: {e}\n\nWindows'ta Microsoft Edge WebView2 gerekir: https://developer.microsoft.com/microsoft-edge/webview2/");
        match trial {
            Some(f) => std::fs::write(f, &text).unwrap(),
            None => complain(&text),
        }
        std::process::exit(1);
    }
}

fn run(trial: Option<String>) -> Result<(), Box<dyn std::error::Error>> {
    let events = EventLoopBuilder::<i32>::with_user_event().build();
    let window = WindowBuilder::new()
        .with_title("Akış Çizgesi Analizi")
        .with_inner_size(LogicalSize::new(1280.0, 860.0))
        .with_min_inner_size(LogicalSize::new(380.0, 480.0))
        .with_window_icon(Icon::from_rgba(ICON.to_vec(), 64, 64).ok())
        .build(&events)?;
    let home = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from).unwrap_or_else(std::env::temp_dir).join("AkisCizgesi");
    let mut context = WebContext::new(Some(home));
    let (pool, exit) = (Pool::default(), events.create_proxy());
    let mut view = WebViewBuilder::new_with_web_context(&mut context);
    if trial.is_some() {
        view = view.with_initialization_script(TRIAL);
    }
    let view = view
        .with_asynchronous_custom_protocol("akis".into(), move |_, request, answer| {
            let path = request.uri().path().to_owned();
            let mut path = path.trim_matches('/').splitn(2, '/');
            match (path.next().unwrap_or(""), path.next()) {
                ("", _) => answer.respond(reply(200, "text/html; charset=utf-8", PAGE.as_bytes())),
                ("sina", _) if trial.is_some() => {
                    let text = request.into_body();
                    let _ = std::fs::write(trial.as_ref().unwrap(), &text);
                    answer.respond(reply(200, "text/plain", &b""[..]));
                    let _ = exit.send_event(if text.starts_with(b"tamam") { 0 } else { 1 });
                }
                (what, Some(id)) => pool.take(what, id, request.into_body(), answer),
                _ => answer.respond(reply(404, "text/plain", &b""[..])),
            }
        })
        // Pencere yalnız kendi sayfasını gösterir; dış bağlantılar varsayılan tarayıcıda açılır.
        .with_navigation_handler(|to| to.starts_with("akis:") || to.starts_with("http://akis.") || to.starts_with("blob:") || to.starts_with("about:"))
        .with_url("akis://localhost/");
    #[cfg(not(target_os = "linux"))]
    let _view = view.build(&window)?;
    #[cfg(target_os = "linux")]
    let _view = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        view.build_gtk(window.default_vbox().ok_or("pencere kutusu yok")?)?
    };
    events.run(move |event, _, flow| {
        *flow = match event {
            Event::UserEvent(code) => ControlFlow::ExitWithCode(code),
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => ControlFlow::Exit,
            _ => ControlFlow::Wait,
        }
    })
}

#[cfg(windows)]
fn complain(text: &str) {
    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(window: *mut std::ffi::c_void, text: *const u16, title: *const u16, kind: u32) -> i32;
    }
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (text, title) = (wide(text), wide("Akış Çizgesi Analizi"));
    // Güvenli: iki metin de sıfırla biter ve çağrı bitene kadar yaşar.
    unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), 0x10) };
}
#[cfg(not(windows))]
fn complain(text: &str) {
    eprintln!("{text}");
}
