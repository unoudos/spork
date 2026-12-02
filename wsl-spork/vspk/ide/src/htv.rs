// htv.rs — lee el frontmatter de configuración de ventana de un .htv
//
// El .htv es un .spk con import "gui" — Bun lo compila a HTML.
// vspk solo necesita leer el frontmatter para configurar la ventana.
//
// Frontmatter (líneas al inicio del .htv antes del código Spork):
//   title: Mi App
//   width: 1200
//   height: 800
//   frameless: true
//   always_on_top: false
//   devtools: false
//   ...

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
}

impl Default for HtvConfig {
    fn default() -> Self {
        HtvConfig {
            title:         "vspk".into(),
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
        }
    }
}

/// Lee el frontmatter de un .htv — líneas `clave: valor` al inicio del archivo
/// antes de que empiece el código Spork.
pub fn parse_htv_config(src: &str) -> HtvConfig {
    let mut cfg = HtvConfig::default();

    for line in src.lines() {
        let line = line.trim();

        // Parar cuando empieza el código Spork real
        if line.starts_with("import ")
            || line.starts_with("def ")
            || line.starts_with("app ")
            || line.starts_with("page ")
            || line.starts_with("html ")
            || line.starts_with("component ")
            || (!line.is_empty() && !line.starts_with('#') && !line.contains(':'))
        {
            break;
        }

        // Saltar comentarios y líneas vacías
        if line.is_empty() || line.starts_with('#') { continue; }

        // Parsear clave: valor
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
            _ => {}
        }
    }

    cfg
}
