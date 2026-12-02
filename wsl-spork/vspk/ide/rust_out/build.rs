// build.rs — generado por Spork (spork_rs.ts)
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winres::WindowsResource::new();
        res.set_icon("src/icon.ico");
        res.compile().unwrap_or_else(|e| {
            eprintln!("winres: no se pudo incrustar el icono ({}). El .exe compilará sin icono.", e);
        });
    }
}
