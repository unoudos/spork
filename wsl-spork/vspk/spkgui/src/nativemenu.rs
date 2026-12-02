// nativemenu.rs — barra de menú nativa del sistema para vspk (crate `muda`)
//
// Protocolo (sin cambios en las librerías de cliente):
//   1. vspk inyecta `window.__vspk_native_menu_ok = true` en cada página.
//   2. El HTML de menú de las librerías (MenuBar/Menu/MenuItem) se detecta ese flag y envía por IPC
//        { cmd: "setMenu", menu: [ { label, items: [ { id, label, accel } | { sep: true } ] } ] }
//   3. vspk construye el menú con muda y lo engancha a la ventana; después llama a
//        window.__vspk_menu_ok()   → la página oculta su barra HTML y desactiva sus atajos.
//   4. Al elegir un elemento, vspk llama a window.__vspk_menu_click("<id>") y la página hace
//      `.click()` sobre el botón original: se ejecuta el mismo callback que en la barra HTML.
//   Si algo falla (sin flag, .exe antiguo, error al crear el menú) la barra HTML sigue funcionando.

use muda::{accelerator::Accelerator, Menu, MenuId, MenuItem, PredefinedMenuItem, Submenu};
use serde_json::Value;

/// Las etiquetas de Windows tratan '&' como marca de atajo de teclado: se escapa.
fn label_of(s: &str) -> String {
    s.replace('&', "&&")
}

/// Construye el menú a partir del JSON enviado por la página.
pub fn build(spec: &Value) -> Option<Menu> {
    let top = spec.as_array()?;
    if top.is_empty() {
        return None;
    }
    let menu = Menu::new();

    // macOS: el primer submenú es el de la aplicación.
    #[cfg(target_os = "macos")]
    {
        let app = Submenu::new("vspk", true);
        let _ = app.append(&PredefinedMenuItem::about(None, None));
        let _ = app.append(&PredefinedMenuItem::separator());
        let _ = app.append(&PredefinedMenuItem::quit(None));
        let _ = menu.append(&app);
    }

    for m in top {
        let sub = Submenu::new(label_of(m["label"].as_str().unwrap_or("")), true);
        if let Some(items) = m["items"].as_array() {
            for it in items {
                if it["sep"].as_bool() == Some(true) {
                    let _ = sub.append(&PredefinedMenuItem::separator());
                    continue;
                }
                let id = it["id"].as_str().unwrap_or("");
                let accel = it["accel"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .and_then(|s| s.parse::<Accelerator>().ok());
                let item = MenuItem::with_id(MenuId::new(id), label_of(it["label"].as_str().unwrap_or("")), true, accel);
                let _ = sub.append(&item);
            }
        }
        let _ = menu.append(&sub);
    }
    Some(menu)
}

/// Engancha el menú a la ventana. Devuelve true si se pudo.
pub fn attach(menu: &Menu, window: &tao::window::Window) -> bool {
    #[cfg(target_os = "windows")]
    {
        use tao::platform::windows::WindowExtWindows;
        return unsafe { menu.init_for_hwnd(window.hwnd() as isize).is_ok() };
    }
    #[cfg(target_os = "macos")]
    {
        let _ = window;
        menu.init_for_nsapp();
        return true;
    }
    #[cfg(target_os = "linux")]
    {
        use tao::platform::unix::WindowExtUnix;
        return menu
            .init_for_gtk_window(window.gtk_window(), window.default_vbox())
            .is_ok();
    }
    #[allow(unreachable_code)]
    {
        let _ = (menu, window);
        false
    }
}
