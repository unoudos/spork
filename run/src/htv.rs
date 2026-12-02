// htv.rs — configuración de ventana para .htv y .whtv
//
// ── Tipos de archivo ──────────────────────────────────────────────────────────
//
//  .htv  → ventana nativa normal, gestionada por spkui-wm como cualquier ventana
//  .whtv → escritorio del WM: fullscreen + frameless por defecto, siempre al fondo
//
// ── Frontmatter (líneas clave: valor al inicio del archivo) ──────────────────
//
//  title:         Nombre de la ventana         (default: "spkui")
//  width:         Ancho en px                  (default: 1024)
//  height:        Alto en px                   (default: 768)
//  min_width:     Ancho mínimo                 (default: 0)
//  min_height:    Alto mínimo                  (default: 0)
//  x:             Posición X                   (default: centrado)
//  y:             Posición Y                   (default: centrado)
//  fullscreen:    true/false                   (default: false)
//  frameless:     true/false                   (default: false)
//  always_on_top: true/false                   (default: false)
//  transparent:   true/false                   (default: false)
//  devtools:      true/false                   (default: false)
//  on_close:      acción al cerrar             (default: vacío)
//                 vacío      → cerrar normalmente
//                 hide       → ocultar ventana (no cerrar)
//                 minimize   → minimizar (no cerrar)
//                 confirm    → preguntar al JS vía spkui:closeRequested
//                 exec:<cmd> → ejecutar comando y cerrar
//  url:           URL a abrir en WebView       (modo PWA/web app)
//  pwa:           true/false — frameless auto  (default: false)
//  icon:          ruta al icono .png/.ico      (default: vacío)
//
// ── Ejemplos ─────────────────────────────────────────────────────────────────
//
//  # App Spork normal (.htv con código Spork):
//  title: Mi App
//  width: 1200
//  height: 800
//  import "gui"
//  app "Mi App" { ... }
//
//  # PWA / Web app (.htv con url:):
//  title: WhatsApp
//  width: 1400
//  height: 900
//  pwa: true
//  url: https://web.whatsapp.com
//
//  # Escritorio (.whtv — fullscreen+frameless automáticos):
//  title: SporkOS
//  # El resto del archivo es HTML/Spork del escritorio
#![allow(dead_code)]   // parte del código solo se usa en algunas plataformas

pub struct HtvConfig {
    pub title:         String,
    pub width:         u32,
    pub height:        u32,
    pub min_width:     u32,
    pub min_height:    u32,
    pub x:             Option<i32>,
    pub y:             Option<i32>,
    pub fullscreen:    bool,
    pub frameless:     bool,
    pub always_on_top: bool,
    pub transparent:   bool,
    pub devtools:      bool,
    pub on_close:      String,
    pub url:           Option<String>,  // modo URL/PWA — no compila Spork
    pub pwa:           bool,            // frameless automático + sin barra
    pub icon:          Option<String>,  // ruta al icono personalizado
    pub is_whtv:       bool,            // es escritorio del WM
}

impl Default for HtvConfig {
    fn default() -> Self {
        HtvConfig {
            title:         "spkui".into(),
            width:         1024,
            height:        768,
            min_width:     0,
            min_height:    0,
            x:             None,
            y:             None,
            fullscreen:    false,
            frameless:     false,
            always_on_top: false,
            transparent:   false,
            devtools:      false,
            on_close:      String::new(),
            url:           None,
            pwa:           false,
            icon:          None,
            is_whtv:       false,
        }
    }
}

/// Lee el frontmatter de un .htv
pub fn parse_htv_config(src: &str) -> HtvConfig {
    let mut cfg = HtvConfig::default();
    parse_directives(src, &mut cfg);   // `# @title ...` (estilo .spk)
    parse_frontmatter(src, &mut cfg);  // `clave: valor` (si existe, manda)
    cfg
}

/// Directivas estilo .spk: `# @title "X"`, `# @windowW 400`, `# @windowH 700`.
/// Se leen en toda la cabecera (aunque haya `import`/`def` antes), hasta que
/// empieza la estructura real (`app`, `page`, HTML).
fn parse_directives(src: &str, cfg: &mut HtvConfig) {
    for line in src.lines() {
        let line = line.trim();
        let lower = line.to_lowercase();
        if line.starts_with("app ")
            || line.starts_with("page ")
            || lower.starts_with("<!doctype")
            || lower.starts_with("<html")
        {
            break;
        }
        let Some(rest) = line.strip_prefix('#') else { continue; };
        let Some(rest) = rest.trim_start().strip_prefix('@') else { continue; };
        let (key, val) = match rest.split_once(char::is_whitespace) {
            Some((k, v)) => (k.trim(), v.trim().trim_matches('"').trim_matches('\'')),
            None => continue,
        };
        match key {
            "title"   => cfg.title  = val.into(),
            "windowW" => if let Ok(v) = val.parse() { cfg.width  = v },
            "windowH" => if let Ok(v) = val.parse() { cfg.height = v },
            _ => {}
        }
    }
}

/// Lee el frontmatter de un .whtv — fullscreen+frameless por defecto
pub fn parse_whtv_config(src: &str) -> HtvConfig {
    let mut cfg = HtvConfig::default();
    cfg.is_whtv    = true;
    cfg.fullscreen = true;
    cfg.frameless  = true;
    parse_frontmatter(src, &mut cfg);
    cfg
}

fn parse_frontmatter(src: &str, cfg: &mut HtvConfig) {
    for line in src.lines() {
        let line = line.trim();

        // Parar cuando empieza el código Spork/HTML real
        if line.starts_with("import ")
            || line.starts_with("def ")
            || line.starts_with("app ")
            || line.starts_with("page ")
            || line.starts_with("html ")
            || line.starts_with("component ")
            || line.starts_with("<!DOCTYPE")
            || line.starts_with("<html")
            || (!line.is_empty() && !line.starts_with('#') && !line.contains(':'))
        {
            break;
        }

        if line.is_empty() || line.starts_with('#') { continue; }

        let Some(colon) = line.find(':') else { continue; };
        let key = line[..colon].trim();
        let val = line[colon+1..].trim().trim_matches('"').trim_matches('\'');

        match key {
            "title"         => cfg.title         = val.into(),
            "width"         => cfg.width          = val.parse().unwrap_or(1024),
            "height"        => cfg.height         = val.parse().unwrap_or(768),
            "min_width"     => cfg.min_width      = val.parse().unwrap_or(0),
            "min_height"    => cfg.min_height     = val.parse().unwrap_or(0),
            "x"             => cfg.x              = val.parse().ok(),
            "y"             => cfg.y              = val.parse().ok(),
            "fullscreen"    => cfg.fullscreen     = val == "true",
            "frameless"     => cfg.frameless      = val == "true",
            "always_on_top" => cfg.always_on_top  = val == "true",
            "transparent"   => cfg.transparent    = val == "true",
            "devtools"      => cfg.devtools       = val == "true",
            "on_close"      => cfg.on_close       = val.into(),
            "url"           => cfg.url            = Some(val.into()),
            "pwa"           => cfg.pwa            = val == "true",
            "icon"          => cfg.icon           = Some(val.into()),
            _ => {}
        }
    }

    // pwa implica frameless
    if cfg.pwa {
        cfg.frameless = true;
    }
}
