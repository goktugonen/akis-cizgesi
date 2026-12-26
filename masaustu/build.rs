fn main() {
    println!("cargo:rerun-if-changed=simge.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut r = winresource::WindowsResource::new();
        r.set_icon("simge.ico").set("ProductName", "Akış Çizgesi Analizi").set("FileDescription", "Akış Çizgesi Analizi");
        r.compile().expect("simge eklenemedi");
    }
}
