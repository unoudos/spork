//! studio — Spork Studio en Rust nativo. Abre index.htv con spkui.exe y atiende las llamadas de la página (studio_core).
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
use std::path::{Path, PathBuf};
use studio_core::{host::{find_spkui, Host}, Studio};

/// Carpeta del IDE: SPORK_STUDIO, o la primera con index.htv subiendo desde el exe y desde el directorio actual.
fn find_root() -> Option<String> {
    if let Ok(s) = std::env::var("SPORK_STUDIO") { if Path::new(&s).join("index.htv").is_file() { return Some(s); } }
    let starts = [std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf())), std::env::current_dir().ok()];
    for st in starts.into_iter().flatten() {
        let mut d: PathBuf = st;
        for _ in 0..6 {
            if d.join("index.htv").is_file() { return Some(d.to_string_lossy().into_owned()); }
            if !d.pop() { break; }
        }
    }
    None
}

/// Con subsistema de ventana no hay consola: el error va a un log y a un cuadro de mensaje.
fn fail(msg: &str) -> ! {
    let log = std::env::temp_dir().join("studio_error.log");
    let _ = std::fs::write(&log, msg);
    eprintln!("studio: {msg}");
    #[cfg(windows)]
    {
        let esc = msg.replace('\'', "''");
        let _ = std::process::Command::new("powershell").args(["-NoProfile", "-WindowStyle", "Hidden", "-Command",
            &format!("Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('{esc}', 'Spork Studio')")]).status();
    }
    std::process::exit(1)
}

fn main() {
    let Some(root) = find_root() else { fail("No encuentro index.htv.\nPon studio.exe en la carpeta de Spork Studio (junto a index.htv) o define la variable SPORK_STUDIO con esa carpeta.") };
    let spkui = find_spkui(&root);
    if !Path::new(&spkui).is_file() && studio_core::which(&spkui).is_none() { fail(&format!("No encuentro spkui.exe.\nBusqué en: {root}\nCópialo ahí, ponlo en el PATH o define SPKUI_EXE.")); }
    let mut studio = Studio::new(&root);
    // studio.exe <archivo|carpeta>: «Abrir con» / arrastrar un archivo sobre el exe
    if let Some(a) = std::env::args().nth(1) { studio.set_startup(&a); }
    let host = Host::new(&root);
    let page = studio.index_path();
    if let Err(e) = host.run(&mut studio, &page, "Spork Studio", 1280, 800) { fail(&format!("Error al abrir la ventana: {e}\nRaíz: {root}\nspkui: {spkui}")); }
}
