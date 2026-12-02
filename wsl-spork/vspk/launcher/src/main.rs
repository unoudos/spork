// vspk-wm — Gestor de ventanas X11 para SporkOS
// main.rs — arranque, estado compartido, event loop

mod ipc;
mod wm;

use std::sync::{Arc, Mutex};
use std::collections::HashMap;
use wm::{WinInfo, WmCmd, WmState};
use x11rb::connection::Connection;
use x11rb::protocol::xproto::*;
use x11rb::protocol::Event;
use x11rb::rust_connection::RustConnection;

fn main() {
    let (conn, screen_num) = RustConnection::connect(None)
        .expect("[vspk-wm] No se pudo conectar a X11");

    let screen = &conn.setup().roots[screen_num];
    let root   = screen.root;
    let sw     = screen.width_in_pixels;
    let sh     = screen.height_in_pixels;

    eprintln!("[vspk-wm] Pantalla {}x{}", sw, sh);

    // Declararse como WM
    conn.change_window_attributes(root, &ChangeWindowAttributesAux::new()
        .event_mask(
            EventMask::SUBSTRUCTURE_REDIRECT
            | EventMask::SUBSTRUCTURE_NOTIFY
            | EventMask::BUTTON_PRESS
            | EventMask::KEY_PRESS
            | EventMask::STRUCTURE_NOTIFY
            | EventMask::PROPERTY_CHANGE
        ))
        .expect("[vspk-wm] Ya hay un WM corriendo");
    conn.flush().unwrap();
    eprintln!("[vspk-wm] Registrado como WM");

    // Grab de teclas globales
    // Alt+Tab, Alt+F4, Super+*, Super+Shift+*
    grab_keys(&conn, root);

    // Estado compartido entre event loop e IPC
    let windows: Arc<Mutex<HashMap<u32, WinInfo>>> = Arc::new(Mutex::new(HashMap::new()));
    let (cmd_tx, cmd_rx) = std::sync::mpsc::channel::<WmCmd>();

    // Arrancar IPC
    ipc::start(cmd_tx.clone(), windows.clone());
    eprintln!("[vspk-wm] IPC en /tmp/vspk-wm.sock");

    // Estado del WM
    let mut state = WmState::new(conn, screen_num, sw, sh, windows.clone(), cmd_rx);

    // Adoptar ventanas existentes
    state.scan_existing(root);

    // Arrancar escritorio
    spawn_desktop();

    eprintln!("[vspk-wm] Listo");

    // Event loop
    loop {
        // Procesar comandos IPC pendientes
        state.drain_cmds(root);

        let event = match state.conn().wait_for_event() {
            Ok(e)  => e,
            Err(e) => { eprintln!("[vspk-wm] Error: {}", e); break; }
        };
        state.handle(event, root);
    }
}

fn grab_keys(conn: &x11rb::rust_connection::RustConnection, root: u32) {
    use x11rb::protocol::xproto::*;

    let mod_alt   = u16::from(ModMask::M1);
    let mod_super = u16::from(ModMask::M4);
    let mod_shift = u16::from(ModMask::SHIFT);

    // (modifier, keycode)
    let grabs: &[(u16, u8)] = &[
        (mod_alt,              23),   // Alt+Tab
        (mod_alt,              70),   // Alt+F4
        (mod_super,           113),   // Super+Left
        (mod_super,           114),   // Super+Right
        (mod_super,           111),   // Super+Up
        (mod_super,           116),   // Super+Down
        (mod_super|mod_shift, 111),   // Super+Shift+Up (maximizar)
        (mod_super,            10),   // Super+1
        (mod_super,            11),   // Super+2
        (mod_super,            12),   // Super+3
        (mod_super,            13),   // Super+4
        (mod_super|mod_shift,  10),   // Super+Shift+1
        (mod_super|mod_shift,  11),   // Super+Shift+2
        (mod_super|mod_shift,  12),   // Super+Shift+3
        (mod_super|mod_shift,  13),   // Super+Shift+4
        (mod_super,            28),   // Super+T (tiling)
        (mod_super,           133),   // Super (panel)
    ];

    for &(mods, keycode) in grabs {
        conn.grab_key(
            false, root,
            mods,
            keycode,
            GrabMode::ASYNC,
            GrabMode::ASYNC,
        ).ok();
        // También con NumLock (Mod2) activo
        conn.grab_key(
            false, root,
            mods | u16::from(ModMask::M2),
            keycode,
            GrabMode::ASYNC,
            GrabMode::ASYNC,
        ).ok();
    }
    conn.flush().ok();
    eprintln!("[vspk-wm] Teclas grabadas");
}

fn spawn_desktop() {
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_default();

    let desktop = exe_dir.join("desktop.whtv");
    let vspk    = exe_dir.join("vspk");

    if desktop.exists() && vspk.exists() {
        eprintln!("[vspk-wm] Lanzando escritorio");
        let _ = std::process::Command::new(&vspk).arg(&desktop).spawn();
    } else {
        eprintln!("[vspk-wm] Sin desktop.whtv — iniciando sin escritorio");
    }
}
