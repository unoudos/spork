// wm.rs — Estado del WM, decoraciones, eventos X11
//
// Completo con:
//  - EWMH básico (_NET_WM_STATE, _NET_ACTIVE_WINDOW, _NET_CLIENT_LIST, etc.)
//  - Multi-monitor via RandR
//  - Snap a mitad de pantalla (Super+Left/Right)
//  - Workspaces (4) con Super+1..4 y _NET_CURRENT_DESKTOP
//  - Tiling simple: Super+T alterna entre floating y tile vertical
//  - Font X11 con fallback a poly_segment si no hay font

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::sync::mpsc::Receiver;

use x11rb::connection::Connection;
use x11rb::protocol::xproto::*;
use x11rb::protocol::randr;
use x11rb::protocol::Event;
use x11rb::rust_connection::RustConnection;

pub const TASKBAR_H: i32 = 46;
pub const DECO_H:    u32 = 28;
pub const DECO_BG:   u32 = 0x0d0d1a;
pub const DECO_ACT:  u32 = 0x6366f1;
pub const DECO_INAC: u32 = 0x2a2a3e;
pub const BORDER:    u32 = 2;
pub const WORKSPACES: usize = 4;

// ── Monitor info ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone)]
pub struct Monitor {
    pub x:  i32,
    pub y:  i32,
    pub w:  u32,
    pub h:  u32,
}

// ── Info de ventana ───────────────────────────────────────────────────────────

#[derive(Debug, Clone, serde::Serialize)]
pub struct WinInfo {
    pub id:        u32,
    pub frame:     u32,
    pub title:     String,
    pub x:         i32,
    pub y:         i32,
    pub w:         u32,
    pub h:         u32,
    pub mapped:    bool,
    pub minimized: bool,
    pub workspace: usize,
    pub maximized: bool,
    // geometría previa al maximizar (para restaurar)
    #[serde(skip)]
    pub pre_max:   Option<(i32, i32, u32, u32)>,
}

// ── Comandos desde IPC ────────────────────────────────────────────────────────

pub enum WmCmd {
    Focus(u32),
    Close(u32),
    Minimize(u32),
    Maximize(u32),
    Restore(u32),
    Move      { id: u32, x: i32, y: i32 },
    Resize    { id: u32, w: u32, h: u32 },
    Spawn(String),
    Workspace(usize),
}

// ── Drag ──────────────────────────────────────────────────────────────────────

enum Drag {
    Move   { win: u32, sx: i16, sy: i16, ox: i32, oy: i32 },
    Resize { win: u32, sx: i16, sy: i16, ow: u32, oh: u32 },
}

// ── Atoms EWMH ───────────────────────────────────────────────────────────────

struct Atoms {
    wm_delete:            u32,
    wm_protocols:         u32,
    wm_state:             u32,
    net_wm_name:          u32,
    wm_name:              u32,
    net_wm_state:         u32,
    net_wm_state_hidden:  u32,
    net_wm_state_max_h:   u32,
    net_wm_state_max_v:   u32,
    net_wm_state_focused: u32,
    net_active_window:    u32,
    net_client_list:      u32,
    net_current_desktop:  u32,
    net_number_desktops:  u32,
    net_wm_desktop:       u32,
    net_supporting_wm:    u32,
    net_supported:        u32,
    net_wm_window_type:   u32,
    net_wm_type_dock:     u32,
    net_wm_type_dialog:   u32,
    net_wm_strut:         u32,
    utf8_string:          u32,
}

impl Atoms {
    fn intern_all(conn: &RustConnection) -> Self {
        let i = |s| intern(conn, s);
        Atoms {
            wm_delete:            i("WM_DELETE_WINDOW"),
            wm_protocols:         i("WM_PROTOCOLS"),
            wm_state:             i("WM_STATE"),
            net_wm_name:          i("_NET_WM_NAME"),
            wm_name:              i("WM_NAME"),
            net_wm_state:         i("_NET_WM_STATE"),
            net_wm_state_hidden:  i("_NET_WM_STATE_HIDDEN"),
            net_wm_state_max_h:   i("_NET_WM_STATE_MAXIMIZED_HORZ"),
            net_wm_state_max_v:   i("_NET_WM_STATE_MAXIMIZED_VERT"),
            net_wm_state_focused: i("_NET_WM_STATE_FOCUSED"),
            net_active_window:    i("_NET_ACTIVE_WINDOW"),
            net_client_list:      i("_NET_CLIENT_LIST"),
            net_current_desktop:  i("_NET_CURRENT_DESKTOP"),
            net_number_desktops:  i("_NET_NUMBER_OF_DESKTOPS"),
            net_wm_desktop:       i("_NET_WM_DESKTOP"),
            net_supporting_wm:    i("_NET_SUPPORTING_WM_CHECK"),
            net_supported:        i("_NET_SUPPORTED"),
            net_wm_window_type:   i("_NET_WM_WINDOW_TYPE"),
            net_wm_type_dock:     i("_NET_WM_WINDOW_TYPE_DOCK"),
            net_wm_type_dialog:   i("_NET_WM_WINDOW_TYPE_DIALOG"),
            net_wm_strut:         i("_NET_WM_STRUT"),
            utf8_string:          i("UTF8_STRING"),
        }
    }
}

// ── Estado principal ──────────────────────────────────────────────────────────

pub struct WmState {
    conn:      RustConnection,
    screen:    usize,
    sw:        u32,
    sh:        u32,
    monitors:  Vec<Monitor>,
    windows:   Arc<Mutex<HashMap<u32, WinInfo>>>,
    frames:    HashMap<u32, u32>,  // frame → client
    focused:   Option<u32>,
    drag:      Option<Drag>,
    alt_tab:   Vec<u32>,
    cmd_rx:    Receiver<WmCmd>,
    atoms:     Atoms,
    workspace: usize,
    // ventana de soporte EWMH
    ewmh_win:  u32,
    // font cargada
    font:      Option<u32>,
    // tile activo
    tiling:    bool,
}

impl WmState {
    pub fn new(
        conn:    RustConnection,
        screen:  usize,
        sw: u16, sh: u16,
        windows: Arc<Mutex<HashMap<u32, WinInfo>>>,
        cmd_rx:  Receiver<WmCmd>,
    ) -> Self {
        let atoms = Atoms::intern_all(&conn);

        // Ventana de soporte EWMH (_NET_SUPPORTING_WM_CHECK)
        let ewmh_win = conn.generate_id().unwrap();
        let root     = conn.setup().roots[screen].root;
        conn.create_window(
            x11rb::COPY_DEPTH_FROM_PARENT,
            ewmh_win, root, -1, -1, 1, 1, 0,
            WindowClass::INPUT_ONLY,
            conn.setup().roots[screen].root_visual,
            &CreateWindowAux::new(),
        ).ok();
        conn.map_window(ewmh_win).ok();

        // Anunciar soporte EWMH en el root
        let supported: Vec<u32> = vec![
            atoms.net_wm_name, atoms.net_wm_state,
            atoms.net_wm_state_hidden, atoms.net_wm_state_max_h,
            atoms.net_wm_state_max_v, atoms.net_wm_state_focused,
            atoms.net_active_window, atoms.net_client_list,
            atoms.net_current_desktop, atoms.net_number_desktops,
            atoms.net_wm_desktop, atoms.net_supporting_wm,
            atoms.net_wm_window_type, atoms.net_wm_type_dock,
            atoms.net_wm_type_dialog, atoms.net_wm_strut,
        ];
        conn.change_property32(
            PropMode::REPLACE, root,
            atoms.net_supported, AtomEnum::ATOM,
            &supported,
        ).ok();
        conn.change_property32(
            PropMode::REPLACE, root,
            atoms.net_supporting_wm, AtomEnum::WINDOW,
            &[ewmh_win],
        ).ok();
        conn.change_property32(
            PropMode::REPLACE, ewmh_win,
            atoms.net_supporting_wm, AtomEnum::WINDOW,
            &[ewmh_win],
        ).ok();
        let wm_name = b"vspk-wm";
        conn.change_property8(
            PropMode::REPLACE, ewmh_win,
            atoms.net_wm_name, atoms.utf8_string,
            wm_name,
        ).ok();

        // Número de workspaces
        conn.change_property32(
            PropMode::REPLACE, root,
            atoms.net_number_desktops, AtomEnum::CARDINAL,
            &[WORKSPACES as u32],
        ).ok();
        conn.change_property32(
            PropMode::REPLACE, root,
            atoms.net_current_desktop, AtomEnum::CARDINAL,
            &[0u32],
        ).ok();

        // Detectar monitores via RandR
        let monitors = detect_monitors(&conn, screen, sw as u32, sh as u32);
        eprintln!("[vspk-wm] {} monitor(es) detectado(s)", monitors.len());
        for (i, m) in monitors.iter().enumerate() {
            eprintln!("  monitor {}: {}x{} en ({},{})", i, m.w, m.h, m.x, m.y);
        }

        // Cargar font para el título
        let font = load_font(&conn);

        conn.flush().ok();

        Self {
            conn, screen,
            sw: sw as u32, sh: sh as u32,
            monitors,
            windows, frames: HashMap::new(),
            focused: None, drag: None, alt_tab: Vec::new(),
            cmd_rx, atoms,
            workspace: 0,
            ewmh_win, font,
            tiling: false,
        }
    }

    pub fn conn(&self) -> &RustConnection { &self.conn }

    // ── Monitor principal (donde están la mayoría de ventanas) ─────────────────

    fn primary_monitor(&self) -> &Monitor {
        &self.monitors[0]
    }

    fn monitor_for(&self, x: i32, y: i32) -> &Monitor {
        for m in &self.monitors {
            if x >= m.x && x < m.x + m.w as i32
            && y >= m.y && y < m.y + m.h as i32 {
                return m;
            }
        }
        &self.monitors[0]
    }

    // ── Adoptar ventanas existentes ───────────────────────────────────────────

    pub fn scan_existing(&mut self, root: u32) {
        if let Ok(tree) = self.conn.query_tree(root).and_then(|r| r.reply()) {
            for win in tree.children {
                if win == self.ewmh_win { continue; }
                if let Ok(attr) = self.conn.get_window_attributes(win)
                    .and_then(|r| r.reply())
                {
                    if attr.map_state == MapState::VIEWABLE && !attr.override_redirect {
                        self.manage(win, root);
                    }
                }
            }
        }
        self.conn.flush().ok();
    }

    // ── Gestionar ventana nueva ───────────────────────────────────────────────

    fn manage(&mut self, client: u32, root: u32) {
        // Ignorar ventanas dock (_NET_WM_WINDOW_TYPE_DOCK)
        if self.is_dock(client) {
            self.conn.map_window(client).ok();
            self.apply_strut(client, root);
            return;
        }

        // Ignorar si ya está gestionada
        if self.windows.lock().unwrap().contains_key(&client) { return; }

        let geo = self.conn.get_geometry(client)
            .ok().and_then(|r| r.reply().ok())
            .map(|g| (g.x as i32, g.y as i32, g.width as u32, g.height as u32))
            .unwrap_or((100, 100, 800, 500));

        let (cx, cy, cw, ch) = geo;

        // Centrar en el monitor si la posición es (0,0) — app recién creada
        let (fx, fy) = if cx == 0 && cy == 0 {
            let m = self.primary_monitor();
            let fx = m.x + (m.w as i32 - cw as i32) / 2;
            let fy = m.y + (m.h as i32 - TASKBAR_H - ch as i32) / 2;
            (fx.max(m.x), fy.max(m.y))
        } else {
            (cx, cy - DECO_H as i32)
        };

        let fw = cw + BORDER * 2;
        let fh = ch + DECO_H + BORDER;

        let screen = &self.conn.setup().roots[self.screen];
        let frame  = self.conn.generate_id().unwrap();

        self.conn.create_window(
            x11rb::COPY_DEPTH_FROM_PARENT,
            frame, root,
            fx as i16, fy as i16,
            fw as u16, fh as u16,
            BORDER as u16,
            WindowClass::INPUT_OUTPUT,
            screen.root_visual,
            &CreateWindowAux::new()
                .background_pixel(DECO_BG)
                .border_pixel(DECO_INAC)
                .event_mask(
                    EventMask::SUBSTRUCTURE_REDIRECT
                    | EventMask::SUBSTRUCTURE_NOTIFY
                    | EventMask::BUTTON_PRESS
                    | EventMask::BUTTON_RELEASE
                    | EventMask::POINTER_MOTION
                    | EventMask::EXPOSURE
                    | EventMask::ENTER_WINDOW
                )
                .override_redirect(false),
        ).ok();

        self.conn.reparent_window(client, frame, BORDER as i16, DECO_H as i16).ok();
        self.conn.change_window_attributes(client, &ChangeWindowAttributesAux::new()
            .event_mask(
                EventMask::PROPERTY_CHANGE
                | EventMask::FOCUS_CHANGE
                | EventMask::STRUCTURE_NOTIFY
            )).ok();

        self.conn.map_window(frame).ok();
        self.conn.map_window(client).ok();

        // WM_STATE = NormalState
        self.set_wm_state(client, 1);

        // _NET_WM_DESKTOP
        self.conn.change_property32(
            PropMode::REPLACE, client,
            self.atoms.net_wm_desktop, AtomEnum::CARDINAL,
            &[self.workspace as u32],
        ).ok();

        let title = self.get_title(client);
        eprintln!("[vspk-wm] manage client={} frame={} title={:?}", client, frame, title);

        let info = WinInfo {
            id: client, frame,
            title: title.clone(),
            x: fx, y: fy, w: fw, h: fh,
            mapped: true, minimized: false,
            workspace: self.workspace,
            maximized: false,
            pre_max: None,
        };

        self.windows.lock().unwrap().insert(client, info);
        self.frames.insert(frame, client);
        self.alt_tab.push(client);

        // Actualizar _NET_CLIENT_LIST
        self.update_client_list(root);

        self.draw_deco(frame, client, &title, false);

        // Si tiling activo, reorganizar
        if self.tiling {
            self.tile_workspace(root);
        } else {
            self.focus_win(client);
        }

        self.conn.flush().ok();
    }

    fn unmanage(&mut self, client: u32) {
        let root = self.conn.setup().roots[self.screen].root;
        let frame = {
            let wins = self.windows.lock().unwrap();
            wins.get(&client).map(|w| w.frame)
        };
        if let Some(f) = frame {
            self.conn.destroy_window(f).ok();
            self.frames.remove(&f);
        }
        self.windows.lock().unwrap().remove(&client);
        self.alt_tab.retain(|&w| w != client);

        if self.focused == Some(client) {
            self.focused = None;
            if let Some(&next) = self.alt_tab.last() {
                self.focus_win(next);
            }
        }

        self.update_client_list(root);

        if self.tiling {
            self.tile_workspace(root);
        }

        self.conn.flush().ok();
    }

    // ── Dock / strut ─────────────────────────────────────────────────────────

    fn is_dock(&self, win: u32) -> bool {
        if let Ok(r) = self.conn.get_property(
            false, win,
            self.atoms.net_wm_window_type, AtomEnum::ATOM,
            0, 8,
        ).and_then(|r| r.reply()) {
            let vals: Vec<u32> = r.value32().map(|i| i.collect()).unwrap_or_default();
            return vals.contains(&self.atoms.net_wm_type_dock);
        }
        false
    }

    fn apply_strut(&mut self, win: u32, _root: u32) {
        // _NET_WM_STRUT: left right top bottom
        if let Ok(r) = self.conn.get_property(
            false, win,
            self.atoms.net_wm_strut, AtomEnum::CARDINAL,
            0, 4,
        ).and_then(|r| r.reply()) {
            let vals: Vec<u32> = r.value32().map(|i| i.collect()).unwrap_or_default();
            if vals.len() >= 4 {
                // Ajustar TASKBAR_H dinámicamente si el strut bottom es mayor
                // (no modificamos la const pero podríamos guardar el valor)
                eprintln!("[vspk-wm] strut: {:?}", vals);
            }
        }
    }

    // ── Decoración ────────────────────────────────────────────────────────────

    fn draw_deco(&self, frame: u32, _client: u32, title: &str, focused: bool) {
        let fw = self.conn.get_geometry(frame)
            .ok().and_then(|r| r.reply().ok())
            .map(|g| g.width as i16)
            .unwrap_or(800);

        let gc = self.conn.generate_id().unwrap();

        let bar_color = if focused { DECO_ACT } else { DECO_INAC };

        // GC base
        self.conn.create_gc(gc, frame, &CreateGCAux::new()
            .foreground(bar_color)
            .background(DECO_BG)
        ).ok();

        // Borde
        self.conn.change_window_attributes(frame, &ChangeWindowAttributesAux::new()
            .border_pixel(if focused { DECO_ACT } else { DECO_INAC })
        ).ok();

        // Fondo barra
        self.conn.poly_fill_rectangle(frame, gc, &[Rectangle {
            x: 0, y: 0,
            width: fw as u16,
            height: DECO_H as u16,
        }]).ok();

        // Botones (círculos) — derecha
        // Cerrar — rojo
        self.conn.change_gc(gc, &ChangeGCAux::new().foreground(0xef4444)).ok();
        self.conn.poly_fill_arc(frame, gc, &[Arc {
            x: fw - 22, y: 6,
            width: 16, height: 16,
            angle1: 0, angle2: 360 * 64,
        }]).ok();

        // Minimizar — amarillo
        self.conn.change_gc(gc, &ChangeGCAux::new().foreground(0xf59e0b)).ok();
        self.conn.poly_fill_arc(frame, gc, &[Arc {
            x: fw - 44, y: 6,
            width: 16, height: 16,
            angle1: 0, angle2: 360 * 64,
        }]).ok();

        // Maximizar — verde
        self.conn.change_gc(gc, &ChangeGCAux::new().foreground(0x22c55e)).ok();
        self.conn.poly_fill_arc(frame, gc, &[Arc {
            x: fw - 66, y: 6,
            width: 16, height: 16,
            angle1: 0, angle2: 360 * 64,
        }]).ok();

        // Título
        let text_color = 0xe0e0f0u32;
        self.conn.change_gc(gc, &ChangeGCAux::new()
            .foreground(text_color)
            .background(bar_color)
        ).ok();

        let title_bytes = title.as_bytes();
        let max_chars   = ((fw - 80).max(0) / 6) as usize;
        let label: &[u8] = if title_bytes.len() > max_chars && max_chars > 0 {
            &title_bytes[..max_chars]
        } else {
            title_bytes
        };

        if !label.is_empty() {
            if self.font.is_some() {
                // Con font cargada: image_text8 (texto real)
                self.conn.image_text8(
                    frame, gc,
                    8, (DECO_H as i16) / 2 + 5,
                    label,
                ).ok();
            } else {
                // Sin font: dibujar línea decorativa como placeholder
                self.conn.poly_fill_rectangle(frame, gc, &[Rectangle {
                    x: 8, y: 10,
                    width: (label.len() as u16 * 5).min(fw as u16 - 80),
                    height: 2,
                }]).ok();
            }
        }

        self.conn.free_gc(gc).ok();
    }

    fn redraw_deco(&self, client: u32) {
        let (frame, title, focused) = {
            let wins = self.windows.lock().unwrap();
            let Some(w) = wins.get(&client) else { return; };
            (w.frame, w.title.clone(), self.focused == Some(client))
        };
        self.draw_deco(frame, client, &title, focused);
    }

    // ── Focus ─────────────────────────────────────────────────────────────────

    fn focus_win(&mut self, client: u32) {
        let root = self.conn.setup().roots[self.screen].root;
        let prev = self.focused;
        self.focused = Some(client);

        // _NET_ACTIVE_WINDOW
        self.conn.change_property32(
            PropMode::REPLACE, root,
            self.atoms.net_active_window, AtomEnum::WINDOW,
            &[client],
        ).ok();

        // Subir al frente
        let frame = self.windows.lock().unwrap()
            .get(&client).map(|w| w.frame);
        if let Some(f) = frame {
            self.conn.configure_window(f, &ConfigureWindowAux::new()
                .stack_mode(StackMode::ABOVE)).ok();
        }

        self.conn.set_input_focus(
            InputFocus::POINTER_ROOT, client, x11rb::CURRENT_TIME
        ).ok();

        // Actualizar _NET_WM_STATE_FOCUSED
        if let Some(p) = prev {
            self.remove_net_state(p, self.atoms.net_wm_state_focused);
            self.redraw_deco(p);
        }
        self.add_net_state(client, self.atoms.net_wm_state_focused);
        self.redraw_deco(client);

        self.alt_tab.retain(|&w| w != client);
        self.alt_tab.push(client);

        self.conn.flush().ok();
    }

    // ── Cerrar ────────────────────────────────────────────────────────────────

    fn close_win(&self, client: u32) {
        // Intentar WM_DELETE_WINDOW primero
        let has_delete = self.supports_delete(client);
        if has_delete {
            let data = [self.atoms.wm_delete, 0, 0, 0, 0];
            self.conn.send_event(false, client, EventMask::NO_EVENT,
                ClientMessageEvent {
                    response_type: CLIENT_MESSAGE_EVENT,
                    format: 32, sequence: 0,
                    window: client,
                    type_: self.atoms.wm_protocols,
                    data: x11rb::protocol::xproto::ClientMessageData::from(data),
                }
            ).ok();
        } else {
            // Fuerza bruta
            self.conn.kill_client(client).ok();
        }
        self.conn.flush().ok();
    }

    fn supports_delete(&self, client: u32) -> bool {
        if let Ok(r) = self.conn.get_property(
            false, client,
            self.atoms.wm_protocols, AtomEnum::ATOM,
            0, 32,
        ).and_then(|r| r.reply()) {
            let vals: Vec<u32> = r.value32().map(|i| i.collect()).unwrap_or_default();
            return vals.contains(&self.atoms.wm_delete);
        }
        false
    }

    // ── Minimizar ─────────────────────────────────────────────────────────────

    fn minimize_win(&mut self, client: u32) {
        let frame = {
            let mut wins = self.windows.lock().unwrap();
            let Some(w) = wins.get_mut(&client) else { return; };
            if w.minimized { return; }
            w.minimized = true;
            w.mapped    = false;
            w.frame
        };
        self.conn.unmap_window(frame).ok();
        self.set_wm_state(client, 3); // IconicState
        self.add_net_state(client, self.atoms.net_wm_state_hidden);

        if self.focused == Some(client) {
            self.focused = None;
            let next = self.alt_tab.iter().rev()
                .find(|&&w| w != client && {
                    let wins = self.windows.lock().unwrap();
                    wins.get(&w).map(|i| !i.minimized && i.workspace == self.workspace)
                        .unwrap_or(false)
                })
                .copied();
            if let Some(n) = next { self.focus_win(n); }
        }
        self.conn.flush().ok();
    }

    // ── Restaurar ─────────────────────────────────────────────────────────────

    fn restore_win(&mut self, client: u32) {
        let frame = {
            let mut wins = self.windows.lock().unwrap();
            let Some(w) = wins.get_mut(&client) else { return; };
            if !w.minimized { return; }
            w.minimized = false;
            w.mapped    = true;
            w.frame
        };
        self.conn.map_window(frame).ok();
        self.set_wm_state(client, 1); // NormalState
        self.remove_net_state(client, self.atoms.net_wm_state_hidden);
        self.focus_win(client);
        self.conn.flush().ok();
    }

    // ── Maximizar / restaurar ─────────────────────────────────────────────────

    fn maximize_win(&mut self, client: u32) {
        let already = {
            let wins = self.windows.lock().unwrap();
            wins.get(&client).map(|w| w.maximized).unwrap_or(false)
        };

        if already {
            // Desmaximizar
            let pre = {
                let wins = self.windows.lock().unwrap();
                wins.get(&client).and_then(|w| w.pre_max)
            };
            if let Some((px, py, pw, ph)) = pre {
                let frame = self.windows.lock().unwrap()
                    .get(&client).map(|w| w.frame);
                if let Some(f) = frame {
                    self.conn.configure_window(f, &ConfigureWindowAux::new()
                        .x(px).y(py).width(pw).height(ph)).ok();
                    let cw = pw.saturating_sub(BORDER * 2);
                    let ch = ph.saturating_sub(DECO_H + BORDER);
                    self.conn.configure_window(client, &ConfigureWindowAux::new()
                        .width(cw).height(ch)).ok();
                    let mut wins = self.windows.lock().unwrap();
                    if let Some(w) = wins.get_mut(&client) {
                        w.x = px; w.y = py; w.w = pw; w.h = ph;
                        w.maximized = false;
                        w.pre_max   = None;
                    }
                }
            }
            self.remove_net_state(client, self.atoms.net_wm_state_max_h);
            self.remove_net_state(client, self.atoms.net_wm_state_max_v);
        } else {
            // Guardar geometría actual
            let (cx, cy, cw, ch) = {
                let wins = self.windows.lock().unwrap();
                wins.get(&client).map(|w| (w.x, w.y, w.w, w.h))
                    .unwrap_or((0, 0, 800, 600))
            };

            let m  = self.monitor_for(cx, cy);
            let fw = m.w;
            let fy = m.y;
            let fh = (m.h as i32 - TASKBAR_H).max(100) as u32;
            let fx = m.x;

            let frame = self.windows.lock().unwrap()
                .get(&client).map(|w| w.frame);
            if let Some(f) = frame {
                self.conn.configure_window(f, &ConfigureWindowAux::new()
                    .x(fx).y(fy).width(fw).height(fh)).ok();
                let ncw = fw.saturating_sub(BORDER * 2);
                let nch = fh.saturating_sub(DECO_H + BORDER);
                self.conn.configure_window(client, &ConfigureWindowAux::new()
                    .width(ncw).height(nch)).ok();
                let mut wins = self.windows.lock().unwrap();
                if let Some(w) = wins.get_mut(&client) {
                    w.pre_max   = Some((cx, cy, cw, ch));
                    w.x = fx; w.y = fy; w.w = fw; w.h = fh;
                    w.maximized = true;
                }
            }
            self.add_net_state(client, self.atoms.net_wm_state_max_h);
            self.add_net_state(client, self.atoms.net_wm_state_max_v);
        }
        self.conn.flush().ok();
    }

    // ── Snap a mitad de pantalla ──────────────────────────────────────────────

    fn snap_win(&mut self, client: u32, side: &str) {
        let (cx, cy) = {
            let wins = self.windows.lock().unwrap();
            wins.get(&client).map(|w| (w.x, w.y)).unwrap_or((0, 0))
        };
        let m   = self.monitor_for(cx, cy);
        let mh  = (m.h as i32 - TASKBAR_H).max(100) as u32;
        let hw  = m.w / 2;

        let (fx, fy, fw, fh) = match side {
            "left"     => (m.x,              m.y, hw,     mh),
            "right"    => (m.x + hw as i32,  m.y, hw,     mh),
            "top"      => (m.x,              m.y, m.w,    mh / 2),
            "bottom"   => (m.x, m.y + (mh/2) as i32, m.w, mh / 2),
            "maximize" => { self.maximize_win(client); return; }
            _          => return,
        };

        let frame = self.windows.lock().unwrap()
            .get(&client).map(|w| w.frame);
        if let Some(f) = frame {
            self.conn.configure_window(f, &ConfigureWindowAux::new()
                .x(fx).y(fy).width(fw).height(fh)).ok();
            let cw = fw.saturating_sub(BORDER * 2);
            let ch = fh.saturating_sub(DECO_H + BORDER);
            self.conn.configure_window(client, &ConfigureWindowAux::new()
                .width(cw).height(ch)).ok();
            let mut wins = self.windows.lock().unwrap();
            if let Some(w) = wins.get_mut(&client) {
                w.x = fx; w.y = fy; w.w = fw; w.h = fh;
            }
        }
        self.conn.flush().ok();
    }

    // ── Workspaces ────────────────────────────────────────────────────────────

    fn switch_workspace(&mut self, target: usize, root: u32) {
        if target == self.workspace || target >= WORKSPACES { return; }

        // Ocultar ventanas del workspace actual
        let clients: Vec<u32> = {
            let wins = self.windows.lock().unwrap();
            wins.values()
                .filter(|w| w.workspace == self.workspace && !w.minimized)
                .map(|w| w.id)
                .collect()
        };
        for c in &clients {
            let frame = self.windows.lock().unwrap().get(c).map(|w| w.frame);
            if let Some(f) = frame { self.conn.unmap_window(f).ok(); }
        }

        // Mostrar ventanas del workspace destino
        self.workspace = target;
        self.conn.change_property32(
            PropMode::REPLACE, root,
            self.atoms.net_current_desktop, AtomEnum::CARDINAL,
            &[target as u32],
        ).ok();

        let to_show: Vec<u32> = {
            let wins = self.windows.lock().unwrap();
            wins.values()
                .filter(|w| w.workspace == target && !w.minimized)
                .map(|w| w.id)
                .collect()
        };
        for c in &to_show {
            let frame = self.windows.lock().unwrap().get(c).map(|w| w.frame);
            if let Some(f) = frame { self.conn.map_window(f).ok(); }
        }

        // Foco en la última ventana del workspace
        if let Some(&last) = self.alt_tab.iter().rev()
            .find(|&&w| {
                let wins = self.windows.lock().unwrap();
                wins.get(&w).map(|i| i.workspace == target && !i.minimized)
                    .unwrap_or(false)
            })
        {
            self.focus_win(last);
        } else {
            self.focused = None;
        }

        self.conn.flush().ok();
    }

    // ── Tiling simple (columnas) ──────────────────────────────────────────────

    fn tile_workspace(&mut self, _root: u32) {
        let m = self.primary_monitor().clone();
        let clients: Vec<u32> = {
            let wins = self.windows.lock().unwrap();
            wins.values()
                .filter(|w| w.workspace == self.workspace && !w.minimized && !w.maximized)
                .map(|w| w.id)
                .collect()
        };
        let n = clients.len();
        if n == 0 { return; }

        let avail_h = (m.h as i32 - TASKBAR_H).max(100) as u32;
        let col_w   = m.w / n as u32;

        for (i, &c) in clients.iter().enumerate() {
            let fx = m.x + (i as u32 * col_w) as i32;
            let fy = m.y;
            let fw = if i == n - 1 { m.w - i as u32 * col_w } else { col_w };
            let fh = avail_h;
            let cw = fw.saturating_sub(BORDER * 2);
            let ch = fh.saturating_sub(DECO_H + BORDER);

            let frame = self.windows.lock().unwrap().get(&c).map(|w| w.frame);
            if let Some(f) = frame {
                self.conn.configure_window(f, &ConfigureWindowAux::new()
                    .x(fx).y(fy).width(fw).height(fh)).ok();
                self.conn.configure_window(c, &ConfigureWindowAux::new()
                    .width(cw).height(ch)).ok();
                let mut wins = self.windows.lock().unwrap();
                if let Some(w) = wins.get_mut(&c) {
                    w.x = fx; w.y = fy; w.w = fw; w.h = fh;
                }
            }
        }
        self.conn.flush().ok();
    }

    // ── Alt+Tab ───────────────────────────────────────────────────────────────

    fn alt_tab_next(&mut self) {
        let visible: Vec<u32> = self.alt_tab.iter().rev()
            .filter(|&&w| {
                let wins = self.windows.lock().unwrap();
                wins.get(&w).map(|i| !i.minimized && i.workspace == self.workspace)
                    .unwrap_or(false)
            })
            .cloned().collect();
        if visible.len() < 2 { return; }
        if let Some(&next) = visible.get(1) {
            self.focus_win(next);
        }
    }

    // ── Spawn ─────────────────────────────────────────────────────────────────

    fn spawn(&self, target: &str) {
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|p| p.to_path_buf()))
            .unwrap_or_default();

        let is_htv = target.ends_with(".htv")
            || target.ends_with(".whtv")
            || target.ends_with(".spk");

        if is_htv {
            let vspk = exe_dir.join("vspk");
            let _ = std::process::Command::new(&vspk).arg(target).spawn();
        } else {
            let _ = std::process::Command::new(target).spawn();
        }
    }

    // ── EWMH helpers ─────────────────────────────────────────────────────────

    fn set_wm_state(&self, win: u32, state: u32) {
        self.conn.change_property32(
            PropMode::REPLACE, win,
            self.atoms.wm_state, self.atoms.wm_state,
            &[state, 0],
        ).ok();
    }

    fn add_net_state(&self, win: u32, atom: u32) {
        let mut current = self.get_net_state(win);
        if !current.contains(&atom) {
            current.push(atom);
            self.set_net_state(win, &current);
        }
    }

    fn remove_net_state(&self, win: u32, atom: u32) {
        let current: Vec<u32> = self.get_net_state(win)
            .into_iter().filter(|&a| a != atom).collect();
        self.set_net_state(win, &current);
    }

    fn get_net_state(&self, win: u32) -> Vec<u32> {
        self.conn.get_property(
            false, win,
            self.atoms.net_wm_state, AtomEnum::ATOM,
            0, 32,
        ).ok().and_then(|r| r.reply().ok())
         .and_then(|r| r.value32().map(|i| i.collect()))
         .unwrap_or_default()
    }

    fn set_net_state(&self, win: u32, atoms: &[u32]) {
        self.conn.change_property32(
            PropMode::REPLACE, win,
            self.atoms.net_wm_state, AtomEnum::ATOM,
            atoms,
        ).ok();
    }

    fn update_client_list(&self, root: u32) {
        let clients: Vec<u32> = {
            let wins = self.windows.lock().unwrap();
            wins.keys().copied().collect()
        };
        self.conn.change_property32(
            PropMode::REPLACE, root,
            self.atoms.net_client_list, AtomEnum::WINDOW,
            &clients,
        ).ok();
    }

    // ── Título ────────────────────────────────────────────────────────────────

    fn get_title(&self, win: u32) -> String {
        // _NET_WM_NAME (UTF-8) primero
        if let Ok(r) = self.conn.get_property(
            false, win,
            self.atoms.net_wm_name, self.atoms.utf8_string,
            0, 1024,
        ).and_then(|r| r.reply()) {
            if !r.value.is_empty() {
                if let Ok(s) = std::str::from_utf8(&r.value) {
                    let s = s.trim_end_matches('\0');
                    if !s.is_empty() { return s.to_string(); }
                }
            }
        }
        // WM_NAME fallback
        if let Ok(r) = self.conn.get_property(
            false, win,
            self.atoms.wm_name, AtomEnum::ANY,
            0, 1024,
        ).and_then(|r| r.reply()) {
            if !r.value.is_empty() {
                if let Ok(s) = std::str::from_utf8(&r.value) {
                    let s = s.trim_end_matches('\0');
                    if !s.is_empty() { return s.to_string(); }
                }
            }
        }
        format!("ventana:{}", win)
    }

    fn client_from_frame(&self, frame: u32) -> Option<u32> {
        self.frames.get(&frame).copied()
    }

    fn frame_width(&self, client: u32) -> i16 {
        self.windows.lock().unwrap()
            .get(&client).map(|w| w.w as i16).unwrap_or(800)
    }

    // ── Procesar comandos IPC ─────────────────────────────────────────────────

    pub fn drain_cmds(&mut self, root: u32) {
        while let Ok(cmd) = self.cmd_rx.try_recv() {
            match cmd {
                WmCmd::Focus(id)            => { self.focus_win(id); }
                WmCmd::Close(id)            => { self.close_win(id); }
                WmCmd::Minimize(id)         => { self.minimize_win(id); }
                WmCmd::Maximize(id)         => { self.maximize_win(id); }
                WmCmd::Restore(id)          => { self.restore_win(id); }
                WmCmd::Workspace(ws)        => { self.switch_workspace(ws, root); }
                WmCmd::Spawn(ref s)         => { self.spawn(s); }
                WmCmd::Move { id, x, y }   => {
                    let frame = self.windows.lock().unwrap()
                        .get(&id).map(|w| w.frame);
                    if let Some(f) = frame {
                        self.conn.configure_window(f, &ConfigureWindowAux::new()
                            .x(x).y(y)).ok();
                        let mut wins = self.windows.lock().unwrap();
                        if let Some(w) = wins.get_mut(&id) { w.x = x; w.y = y; }
                    }
                }
                WmCmd::Resize { id, w, h } => {
                    let frame = self.windows.lock().unwrap()
                        .get(&id).map(|w| w.frame);
                    if let Some(f) = frame {
                        self.conn.configure_window(f, &ConfigureWindowAux::new()
                            .width(w).height(h)).ok();
                        let cw = w.saturating_sub(BORDER * 2);
                        let ch = h.saturating_sub(DECO_H + BORDER);
                        self.conn.configure_window(id, &ConfigureWindowAux::new()
                            .width(cw).height(ch)).ok();
                        let mut wins = self.windows.lock().unwrap();
                        if let Some(wi) = wins.get_mut(&id) { wi.w = w; wi.h = h; }
                    }
                }
            }
            self.conn.flush().ok();
        }
    }

    // ── Event loop ────────────────────────────────────────────────────────────

    pub fn handle(&mut self, event: Event, root: u32) {
        match event {

            Event::MapRequest(e) => {
                if self.windows.lock().unwrap().contains_key(&e.window) { return; }
                if let Ok(attr) = self.conn.get_window_attributes(e.window)
                    .and_then(|r| r.reply())
                {
                    if attr.override_redirect {
                        self.conn.map_window(e.window).ok();
                        return;
                    }
                }
                self.manage(e.window, root);
            }

            Event::DestroyNotify(e) => { self.unmanage(e.window); }

            Event::UnmapNotify(e) => {
                if self.windows.lock().unwrap().contains_key(&e.window) {
                    let minimized = self.windows.lock().unwrap()
                        .get(&e.window).map(|w| w.minimized).unwrap_or(false);
                    if !minimized {
                        self.unmanage(e.window);
                    }
                }
            }

            Event::ButtonPress(e) => {
                let client = self.client_from_frame(e.event)
                    .or_else(|| {
                        if self.windows.lock().unwrap().contains_key(&e.event) {
                            Some(e.event)
                        } else { None }
                    });

                let Some(client) = client else {
                    self.conn.allow_events(Allow::REPLAY_POINTER, x11rb::CURRENT_TIME).ok();
                    return;
                };

                self.focus_win(client);

                let frame = self.windows.lock().unwrap()
                    .get(&client).map(|w| w.frame);
                let Some(frame) = frame else { return; };

                if e.event == frame && (e.event_y as u32) < DECO_H {
                    let fw = self.frame_width(client);
                    let rx = e.event_x;

                    if rx >= fw - 22 {
                        self.close_win(client); return;
                    } else if rx >= fw - 44 {
                        self.minimize_win(client); return;
                    } else if rx >= fw - 66 {
                        self.maximize_win(client); return;
                    }

                    // Doble click en barra → maximizar
                    if e.detail == 1 {
                        let (ox, oy) = self.windows.lock().unwrap()
                            .get(&client).map(|w| (w.x, w.y))
                            .unwrap_or((0, 0));
                        self.drag = Some(Drag::Move {
                            win: client,
                            sx: e.root_x, sy: e.root_y,
                            ox, oy,
                        });
                        self.conn.grab_pointer(
                            false, root,
                            EventMask::BUTTON_RELEASE | EventMask::POINTER_MOTION,
                            GrabMode::ASYNC, GrabMode::ASYNC,
                            x11rb::NONE, x11rb::NONE,
                            x11rb::CURRENT_TIME,
                        ).ok();
                    }
                } else if e.event == frame {
                    // Borde/área cliente → resize
                    let (ow, oh) = self.windows.lock().unwrap()
                        .get(&client).map(|w| (w.w, w.h))
                        .unwrap_or((800, 600));
                    self.drag = Some(Drag::Resize {
                        win: client,
                        sx: e.root_x, sy: e.root_y,
                        ow, oh,
                    });
                    self.conn.grab_pointer(
                        false, root,
                        EventMask::BUTTON_RELEASE | EventMask::POINTER_MOTION,
                        GrabMode::ASYNC, GrabMode::ASYNC,
                        x11rb::NONE, x11rb::NONE,
                        x11rb::CURRENT_TIME,
                    ).ok();
                } else {
                    self.conn.allow_events(Allow::REPLAY_POINTER, x11rb::CURRENT_TIME).ok();
                }
                self.conn.flush().ok();
            }

            Event::MotionNotify(e) => {
                match &self.drag {
                    Some(Drag::Move { win, sx, sy, ox, oy }) => {
                        let (win, sx, sy, ox, oy) = (*win, *sx, *sy, *ox, *oy);
                        let nx = ox + (e.root_x - sx) as i32;
                        let ny = (oy + (e.root_y - sy) as i32).max(0);
                        let frame = self.windows.lock().unwrap()
                            .get(&win).map(|w| w.frame);
                        if let Some(f) = frame {
                            self.conn.configure_window(f, &ConfigureWindowAux::new()
                                .x(nx).y(ny)).ok();
                            let mut wins = self.windows.lock().unwrap();
                            if let Some(w) = wins.get_mut(&win) { w.x = nx; w.y = ny; }
                        }
                    }
                    Some(Drag::Resize { win, sx, sy, ow, oh }) => {
                        let (win, sx, sy, ow, oh) = (*win, *sx, *sy, *ow, *oh);
                        let nw = (ow as i32 + (e.root_x - sx) as i32).max(200) as u32;
                        let nh = (oh as i32 + (e.root_y - sy) as i32).max(100) as u32;
                        let frame = self.windows.lock().unwrap()
                            .get(&win).map(|w| w.frame);
                        if let Some(f) = frame {
                            self.conn.configure_window(f, &ConfigureWindowAux::new()
                                .width(nw).height(nh)).ok();
                            let cw = nw.saturating_sub(BORDER * 2);
                            let ch = nh.saturating_sub(DECO_H + BORDER);
                            self.conn.configure_window(win, &ConfigureWindowAux::new()
                                .width(cw).height(ch)).ok();
                            let mut wins = self.windows.lock().unwrap();
                            if let Some(w) = wins.get_mut(&win) { w.w = nw; w.h = nh; }
                        }
                    }
                    None => {}
                }
                self.conn.flush().ok();
            }

            Event::ButtonRelease(_) => {
                if self.drag.is_some() {
                    self.drag = None;
                    self.conn.ungrab_pointer(x11rb::CURRENT_TIME).ok();
                    self.conn.flush().ok();
                }
            }

            Event::EnterNotify(e) => {
                if self.drag.is_none() {
                    let client = self.client_from_frame(e.event)
                        .or_else(|| {
                            if self.windows.lock().unwrap().contains_key(&e.event) {
                                Some(e.event)
                            } else { None }
                        });
                    if let Some(c) = client {
                        self.focus_win(c);
                    }
                }
            }

            Event::PropertyNotify(e) => {
                if e.atom == self.atoms.net_wm_name || e.atom == self.atoms.wm_name {
                    if self.windows.lock().unwrap().contains_key(&e.window) {
                        let title = self.get_title(e.window);
                        let frame = {
                            let mut wins = self.windows.lock().unwrap();
                            if let Some(w) = wins.get_mut(&e.window) {
                                w.title = title.clone();
                                Some(w.frame)
                            } else { None }
                        };
                        if let Some(f) = frame {
                            let focused = self.focused == Some(e.window);
                            self.draw_deco(f, e.window, &title, focused);
                            self.conn.flush().ok();
                        }
                    }
                }
            }

            Event::ConfigureRequest(e) => {
                let is_managed = self.windows.lock().unwrap().contains_key(&e.window);
                if is_managed {
                    let mut aux = ConfigureWindowAux::new();
                    if e.value_mask & u16::from(ConfigWindow::WIDTH)  != 0 {
                        aux = aux.width(e.width as u32 + BORDER * 2);
                    }
                    if e.value_mask & u16::from(ConfigWindow::HEIGHT) != 0 {
                        aux = aux.height(e.height as u32 + DECO_H + BORDER);
                    }
                    let frame = self.windows.lock().unwrap()
                        .get(&e.window).map(|w| w.frame);
                    if let Some(f) = frame {
                        self.conn.configure_window(f, &aux).ok();
                    }
                    let mut caux = ConfigureWindowAux::new();
                    if e.value_mask & u16::from(ConfigWindow::WIDTH)  != 0 { caux = caux.width(e.width as u32); }
                    if e.value_mask & u16::from(ConfigWindow::HEIGHT) != 0 { caux = caux.height(e.height as u32); }
                    self.conn.configure_window(e.window, &caux).ok();
                } else {
                    let mut aux = ConfigureWindowAux::new();
                    if e.value_mask & u16::from(ConfigWindow::X)      != 0 { aux = aux.x(e.x as i32); }
                    if e.value_mask & u16::from(ConfigWindow::Y)      != 0 { aux = aux.y(e.y as i32); }
                    if e.value_mask & u16::from(ConfigWindow::WIDTH)  != 0 { aux = aux.width(e.width as u32); }
                    if e.value_mask & u16::from(ConfigWindow::HEIGHT) != 0 { aux = aux.height(e.height as u32); }
                    self.conn.configure_window(e.window, &aux).ok();
                }
                self.conn.flush().ok();
            }

            // _NET_WM_STATE ClientMessage (apps que piden maximizar, etc.)
            Event::ClientMessage(e) => {
                if e.type_ == self.atoms.net_wm_state {
                    let data = e.data.as_data32();
                    let action = data[0]; // 0=remove, 1=add, 2=toggle
                    let atom1  = data[1];
                    let atom2  = data[2];
                    for &atom in &[atom1, atom2] {
                        if atom == 0 { continue; }
                        if atom == self.atoms.net_wm_state_max_h
                        || atom == self.atoms.net_wm_state_max_v {
                            match action {
                                0 => { // remove — desmaximizar
                                    let maxed = self.windows.lock().unwrap()
                                        .get(&e.window).map(|w| w.maximized).unwrap_or(false);
                                    if maxed { self.maximize_win(e.window); }
                                }
                                1 | 2 => { self.maximize_win(e.window); }
                                _ => {}
                            }
                        }
                        if atom == self.atoms.net_wm_state_hidden {
                            match action {
                                0 => { self.restore_win(e.window); }
                                1 | 2 => { self.minimize_win(e.window); }
                                _ => {}
                            }
                        }
                    }
                }
                // _NET_ACTIVE_WINDOW — apps que piden focus
                if e.type_ == self.atoms.net_active_window {
                    if self.windows.lock().unwrap().contains_key(&e.window) {
                        self.focus_win(e.window);
                    }
                }
            }

            Event::KeyPress(e) => {
                let mods      = u16::from(e.state);
                let alt       = mods & u16::from(KeyButMask::MOD1) != 0;
                let super_key = mods & u16::from(KeyButMask::MOD4) != 0;
                let shift     = mods & u16::from(KeyButMask::SHIFT) != 0;

                match e.detail {
                    // Alt+F4 → cerrar
                    70 if alt => {
                        if let Some(c) = self.focused { self.close_win(c); }
                    }
                    // Alt+Tab → siguiente ventana
                    23 if alt => { self.alt_tab_next(); }

                    // Super+Left/Right → snap
                    113 if super_key => {
                        if let Some(c) = self.focused { self.snap_win(c, "left"); }
                    }
                    114 if super_key => {
                        if let Some(c) = self.focused { self.snap_win(c, "right"); }
                    }
                    111 if super_key => {
                        if let Some(c) = self.focused { self.snap_win(c, "top"); }
                    }
                    116 if super_key => {
                        if let Some(c) = self.focused { self.snap_win(c, "bottom"); }
                    }

                    // Super+Up → maximizar
                    111 if super_key && shift => {
                        if let Some(c) = self.focused { self.maximize_win(c); }
                    }

                    // Super+1..4 → cambiar workspace
                    10 if super_key => { self.switch_workspace(0, root); }
                    11 if super_key => { self.switch_workspace(1, root); }
                    12 if super_key => { self.switch_workspace(2, root); }
                    13 if super_key => { self.switch_workspace(3, root); }

                    // Super+Shift+1..4 → mover ventana al workspace
                    10 if super_key && shift => {
                        if let Some(c) = self.focused { self.move_to_workspace(c, 0, root); }
                    }
                    11 if super_key && shift => {
                        if let Some(c) = self.focused { self.move_to_workspace(c, 1, root); }
                    }
                    12 if super_key && shift => {
                        if let Some(c) = self.focused { self.move_to_workspace(c, 2, root); }
                    }
                    13 if super_key && shift => {
                        if let Some(c) = self.focused { self.move_to_workspace(c, 3, root); }
                    }

                    // Super+T → alternar tiling
                    28 if super_key => {
                        self.tiling = !self.tiling;
                        eprintln!("[vspk-wm] tiling: {}", self.tiling);
                        if self.tiling { self.tile_workspace(root); }
                    }

                    // Super → señal al desktop
                    133 if super_key => {
                        let _ = std::fs::write("/tmp/vspk-wm-super", "1");
                    }
                    _ => {}
                }
            }

            Event::Expose(e) => {
                if let Some(&client) = self.frames.get(&e.window) {
                    self.redraw_deco(client);
                    self.conn.flush().ok();
                }
            }

            _ => {}
        }
    }

    // ── Mover ventana a otro workspace ────────────────────────────────────────

    fn move_to_workspace(&mut self, client: u32, ws: usize, _root: u32) {
        if ws >= WORKSPACES { return; }
        let frame = {
            let mut wins = self.windows.lock().unwrap();
            let Some(w) = wins.get_mut(&client) else { return; };
            w.workspace = ws;
            w.frame
        };
        self.conn.change_property32(
            PropMode::REPLACE, client,
            self.atoms.net_wm_desktop, AtomEnum::CARDINAL,
            &[ws as u32],
        ).ok();
        // Si no estamos en ese workspace, ocultar
        if ws != self.workspace {
            self.conn.unmap_window(frame).ok();
            self.focused = None;
            let next = self.alt_tab.iter().rev()
                .find(|&&w| w != client && {
                    let wins = self.windows.lock().unwrap();
                    wins.get(&w).map(|i| !i.minimized && i.workspace == self.workspace)
                        .unwrap_or(false)
                })
                .copied();
            if let Some(n) = next { self.focus_win(n); }
        }
        self.conn.flush().ok();
    }
}

// ── Helpers globales ──────────────────────────────────────────────────────────

fn intern(conn: &RustConnection, name: &str) -> u32 {
    conn.intern_atom(false, name.as_bytes())
        .ok().and_then(|r| r.reply().ok())
        .map(|r| r.atom).unwrap_or(0)
}

fn load_font(conn: &RustConnection) -> Option<u32> {
    let fid = conn.generate_id().ok()?;
    // Intentar fonts en orden de preferencia
    let fonts = [
        b"-misc-fixed-medium-r-normal--13-*-*-*-*-*-iso8859-1" as &[u8],
        b"fixed",
        b"*",
    ];
    for font_name in &fonts {
        if conn.open_font(fid, font_name).ok()
            .and_then(|_| conn.flush().ok())
            .is_some()
        {
            return Some(fid);
        }
    }
    None
}

fn detect_monitors(conn: &RustConnection, screen: usize, sw: u32, sh: u32) -> Vec<Monitor> {
    let root = conn.setup().roots[screen].root;

    // Intentar RandR
    if let Ok(r) = randr::get_screen_resources(conn, root)
        .and_then(|r| r.reply())
    {
        let mut monitors = Vec::new();
        for &crtc in &r.crtcs {
            if let Ok(ci) = randr::get_crtc_info(conn, crtc, 0)
                .and_then(|r| r.reply())
            {
                if ci.width > 0 && ci.height > 0 {
                    monitors.push(Monitor {
                        x: ci.x as i32,
                        y: ci.y as i32,
                        w: ci.width as u32,
                        h: ci.height as u32,
                    });
                }
            }
        }
        if !monitors.is_empty() {
            // Ordenar por posición X
            monitors.sort_by_key(|m| m.x);
            return monitors;
        }
    }

    // Fallback — un solo monitor del tamaño del screen
    vec![Monitor { x: 0, y: 0, w: sw, h: sh }]
}
