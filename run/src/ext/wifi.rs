// wifi.rs — redes Wi-Fi cercanas para el comando IPC `wifiScan` de spkui.
//   Windows: `netsh wlan show networks mode=bssid`   (las etiquetas cambian con el idioma: se lee por posición)
//   Linux:   `nmcli -t -f SSID,BSSID,SIGNAL,CHAN,FREQ,SECURITY dev wifi list`
// Solo usa std: el parser se puede probar sin compilar el resto de spkui.
#![allow(dead_code)]   // parte del código solo se usa en algunas plataformas

#[derive(Debug, Clone, PartialEq)]
pub struct Net {
    pub ssid: String,
    pub bssid: String,
    pub dbm: i32,       // aproximado si el sistema solo da porcentaje: calidad/2 - 100
    pub calidad: u32,   // 0..100
    pub mhz: u32,
    pub canal: u32,
    pub seguridad: String,
}

impl Net {
    pub fn banda(&self) -> &'static str {
        if self.mhz < 3000 { "2.4 GHz" } else if self.mhz < 5900 { "5 GHz" } else { "6 GHz" }
    }
}

fn mhz_de_canal(c: u32) -> u32 {
    match c { 0 => 0, 14 => 2484, 1..=13 => 2407 + 5 * c, _ => 5000 + 5 * c }
}

fn canal_de_mhz(f: u32) -> u32 {
    match f {
        2484 => 14,
        2412..=2472 => (f - 2407) / 5,
        5160..=5885 => (f - 5000) / 5,
        5955..=7115 => (f - 5950) / 5,
        _ => 0,
    }
}

fn norm_seg(v: &str) -> Option<&'static str> {
    let l = v.to_lowercase();
    if l.contains("wpa3") || l.contains("sae") { Some("WPA3") }
    else if l.contains("wpa2") || l.contains("rsn") { Some("WPA2") }
    else if l.contains("wpa") { Some("WPA") }
    else if l.contains("wep") { Some("WEP") }
    else if ["open", "abiert", "offen", "ouvert", "aperta", "aberta"].iter().any(|w| l.contains(w)) { Some("Abierta") }
    else { None }
}

// "clave : valor" (el valor puede estar vacío: "SSID 3 :")
fn split_kv(line: &str) -> Option<(&str, &str)> {
    if let Some((k, v)) = line.split_once(" : ") { return Some((k.trim(), v.trim())); }
    line.strip_suffix(" :").map(|k| (k.trim(), ""))
}

fn is_num_key(k: &str, prefijo: &str) -> bool {
    k.strip_prefix(prefijo).map(|r| { let r = r.trim(); !r.is_empty() && r.bytes().all(|b| b.is_ascii_digit()) }).unwrap_or(false)
}

fn sin_nombre(s: &str) -> String { if s.is_empty() { "(oculta)".to_string() } else { s.to_string() } }

/// Salida de `netsh wlan show networks mode=bssid` (cualquier idioma).
pub fn parse_netsh(out: &str) -> Vec<Net> {
    let mut nets: Vec<Net> = Vec::new();
    let (mut ssid, mut seg) = (String::new(), String::new());
    let mut cur: Option<Net> = None;
    let mut band6 = false;   // "Banda : 6 GHz": los canales de 6 GHz (1..233) se solapan con los de 2.4 y 5 GHz
    let flush = |cur: &mut Option<Net>, nets: &mut Vec<Net>, ssid: &str, seg: &str, band6: bool| {
        if let Some(mut n) = cur.take() {
            n.ssid = sin_nombre(ssid);
            n.seguridad = if seg.is_empty() { "?".into() } else { seg.to_string() };
            n.mhz = if band6 && n.canal > 0 { 5950 + 5 * n.canal } else { mhz_de_canal(n.canal) };
            nets.push(n);
        }
    };
    for raw in out.lines() {
        let line = raw.trim();
        if line.is_empty() { continue; }
        let Some((k, v)) = split_kv(line) else { continue };
        if is_num_key(k, "BSSID") {
            flush(&mut cur, &mut nets, &ssid, &seg, band6);
            band6 = false;
            cur = Some(Net { ssid: String::new(), bssid: v.to_string(), dbm: -100, calidad: 0, mhz: 0, canal: 0, seguridad: String::new() });
        } else if is_num_key(k, "SSID") {
            flush(&mut cur, &mut nets, &ssid, &seg, band6);
            ssid = v.to_string();
            seg.clear();
        } else if let Some(n) = cur.as_mut() {
            if v.to_lowercase().ends_with("ghz") {
                band6 = v.trim_start().starts_with('6');
            } else if let Some(p) = v.strip_suffix('%') {
                if n.calidad == 0 { if let Ok(q) = p.trim().parse::<u32>() { n.calidad = q.min(100); n.dbm = n.calidad as i32 / 2 - 100; } }
            } else if n.canal == 0 && !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit()) {
                n.canal = v.parse().unwrap_or(0);
            }
        } else if seg.is_empty() {
            if let Some(s) = norm_seg(v) { seg = s.to_string(); }
        }
    }
    flush(&mut cur, &mut nets, &ssid, &seg, band6);
    nets.sort_by(|a, b| b.calidad.cmp(&a.calidad));
    nets
}

// campos separados por ':' sin escapar (nmcli escapa ':' y '\' con '\')
fn split_terse(line: &str) -> Vec<String> {
    let (mut out, mut cur, mut esc) = (Vec::new(), String::new(), false);
    for c in line.chars() {
        if esc { cur.push(c); esc = false; }
        else if c == '\\' { esc = true; }
        else if c == ':' { out.push(std::mem::take(&mut cur)); }
        else { cur.push(c); }
    }
    out.push(cur);
    out
}

/// Salida de `nmcli -t -f SSID,BSSID,SIGNAL,CHAN,FREQ,SECURITY dev wifi list`.
pub fn parse_nmcli(out: &str) -> Vec<Net> {
    let mut nets: Vec<Net> = out.lines().filter_map(|l| {
        let f = split_terse(l);
        if f.len() < 6 { return None; }
        let calidad: u32 = f[2].trim().parse().ok()?;
        let mhz: u32 = f[4].trim().split_whitespace().next().and_then(|x| x.parse().ok()).unwrap_or(0);
        let canal: u32 = f[3].trim().parse().unwrap_or_else(|_| canal_de_mhz(mhz));
        Some(Net {
            ssid: sin_nombre(&f[0]), bssid: f[1].clone(),
            dbm: calidad.min(100) as i32 / 2 - 100, calidad: calidad.min(100), mhz, canal,
            seguridad: norm_seg(&f[5]).unwrap_or(if f[5].trim().is_empty() || f[5].trim() == "--" { "Abierta" } else { "?" }).to_string(),
        })
    }).collect();
    nets.sort_by(|a, b| b.calidad.cmp(&a.calidad));
    nets
}

fn texto(bytes: &[u8]) -> String {
    match std::str::from_utf8(bytes) { Ok(s) => s.to_string(), Err(_) => String::from_utf8_lossy(bytes).into_owned() }
}

#[cfg(windows)]
pub fn scan() -> Result<Vec<Net>, String> {
    use std::os::windows::process::CommandExt;
    // chcp 65001: nombres de red con acentos/emoji en UTF-8; CREATE_NO_WINDOW: sin ventana de consola
    let o = std::process::Command::new("cmd")
        .arg("/C").raw_arg("chcp 65001 >nul & netsh wlan show networks mode=bssid")
        .creation_flags(0x0800_0000)
        .output().map_err(|e| format!("no se pudo ejecutar netsh: {e}"))?;
    let s = texto(&o.stdout);
    let nets = parse_netsh(&s);
    if nets.is_empty() {
        let t = s.trim();
        if !o.status.success() || t.to_lowercase().contains("location") || t.to_lowercase().contains("ubicaci") || t.to_lowercase().contains("wlansvc") {
            let t: String = t.chars().take(300).collect();
            return Err(if t.is_empty() { "netsh no devolvió redes (¿hay adaptador Wi-Fi y está activada la ubicación de Windows?)".into() } else { t });
        }
    }
    Ok(nets)
}

#[cfg(target_os = "linux")]
pub fn scan() -> Result<Vec<Net>, String> {
    let o = std::process::Command::new("nmcli")
        .args(["-t", "-f", "SSID,BSSID,SIGNAL,CHAN,FREQ,SECURITY", "dev", "wifi", "list"])
        .output().map_err(|_| "nmcli no está instalado (hace falta NetworkManager)".to_string())?;
    if !o.status.success() { return Err(texto(&o.stderr).trim().chars().take(300).collect()); }
    Ok(parse_nmcli(&texto(&o.stdout)))
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn scan() -> Result<Vec<Net>, String> {
    Err("wifiScan no está disponible en este sistema".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NETSH_ES: &str = "\nInterfaz Wi-Fi: \n\nHay 3 redes visibles actualmente.\n\nSSID 1 : Casa_Víctor\n    Tipo de red            : Infraestructura\n    Autenticación          : WPA2-Personal\n    Cifrado                : CCMP\n    BSSID 1                : aa:bb:cc:dd:ee:01\n         Señal             : 92%\n         Tipo de radio     : 802.11ax\n         Banda             : 5 GHz\n         Canal             : 36\n         Velocidades básicas (Mbps) : 6 12 24\n    BSSID 2                : aa:bb:cc:dd:ee:02\n         Señal             : 60%\n         Tipo de radio     : 802.11n\n         Banda             : 2,4 GHz\n         Canal             : 6\n         Velocidades básicas (Mbps) : 1 2 5.5 11\n\nSSID 2 : \n    Tipo de red            : Infraestructura\n    Autenticación          : WPA3-Personal\n    Cifrado                : CCMP\n    BSSID 1                : 11:22:33:44:55:66\n         Señal             : 41%\n         Tipo de radio     : 802.11ac\n         Canal             : 100\n\nSSID 3 : Cafe\n    Tipo de red            : Infraestructura\n    Autenticación          : Abierta\n    Cifrado                : Ninguna\n    BSSID 1                : de:ad:be:ef:00:01\n         Señal             : 20%\n         Tipo de radio     : 802.11g\n         Canal             : 11\n";

    #[test]
    fn netsh_es() {
        let n = parse_netsh(NETSH_ES);
        assert_eq!(n.len(), 4);
        assert_eq!((n[0].ssid.as_str(), n[0].calidad, n[0].canal, n[0].seguridad.as_str(), n[0].banda()), ("Casa_Víctor", 92, 36, "WPA2", "5 GHz"));
        assert_eq!(n[0].dbm, -54);
        assert_eq!((n[1].canal, n[1].banda()), (6, "2.4 GHz"));
        assert_eq!((n[2].ssid.as_str(), n[2].seguridad.as_str(), n[2].canal, n[2].mhz), ("(oculta)", "WPA3", 100, 5500));
        assert_eq!((n[3].ssid.as_str(), n[3].seguridad.as_str()), ("Cafe", "Abierta"));
    }

    #[test]
    fn netsh_en() {
        let s = "SSID 1 : Home\n    Network type            : Infrastructure\n    Authentication          : WPA2-Personal\n    Encryption              : CCMP\n    BSSID 1                 : 00:11:22:33:44:55\n         Signal             : 70%\n         Radio type         : 802.11ac\n         Channel            : 44\n         Channel utilization: 12 (4 %)\n";
        let n = parse_netsh(s);
        assert_eq!(n.len(), 1);
        assert_eq!((n[0].canal, n[0].calidad, n[0].seguridad.as_str(), n[0].bssid.as_str()), (44, 70, "WPA2", "00:11:22:33:44:55"));
    }

    #[test]
    fn netsh_6ghz() {
        let s = "SSID 1 : Churreria\n    Authentication          : WPA3-Personal\n    BSSID 1                 : 00:11:22:33:44:55\n         Signal             : 90%\n         Radio type         : 802.11ax\n         Band               : 6 GHz\n         Channel            : 85\n";
        let n = parse_netsh(s);
        assert_eq!((n[0].canal, n[0].mhz, n[0].banda()), (85, 6375, "6 GHz"));
    }

    // salida real de Windows 11 con Wi-Fi 7 (802.11be): incluye "Puntos de acceso colocados" con BSSID sin " : "
    #[test]
    fn netsh_real_wifi7() {
        let s = "Nombre de interfaz : Wi-Fi 3\nActualmente hay 1 redes visibles.\n\nSSID 1 : Churreria\n    Tipo de red            : Infraestructura\n    Autenticaci\u{f3}n          : WPA3-Personal\n    Cifrado                : CCMP\n    BSSID 1                : d6:0d:ab:17:c7:d5\n         Se\u{f1}al             : 91%\n         Tipo de radio         : 802.11be\n         Banda              : 6 GHz\n         Canal             : 85\n         Detalles              :  (Compatible con H2E)\nmscs QoS          admitidos: 0\n         Asignaci\u{f3}n de QoS admitida: 0\n         Puntos de acceso colocados:    :3\n            BSSID: d4: 0d: ab: 17: c7: d4, Banda: 5 GHz, Canal: 48\n            BSSID: d4: 0d: ab: 17: c7: d2, Banda: 2,4 GHz, Canal: 11\n  Velocidades b\u{e1}sicas (Mbps): 6 12 24\n    Otras velocidades (Mbps): 9 18 36 48 54\n         MFP requerido       : 1\n";
        let n = parse_netsh(s);
        assert_eq!(n.len(), 1);
        assert_eq!((n[0].ssid.as_str(), n[0].bssid.as_str(), n[0].calidad, n[0].dbm, n[0].canal, n[0].mhz, n[0].banda(), n[0].seguridad.as_str()),
                   ("Churreria", "d6:0d:ab:17:c7:d5", 91, -55, 85, 6375, "6 GHz", "WPA3"));
    }

    #[test]
    fn netsh_sin_redes() {
        assert!(parse_netsh("El servicio Configuración automática de WLAN (wlansvc) no se está ejecutando.\n").is_empty());
    }

    #[test]
    fn nmcli_terse() {
        let s = "Casa\\:5G:AA\\:BB\\:CC\\:DD\\:EE\\:01:88:36:5180 MHz:WPA2\n:11\\:22\\:33\\:44\\:55\\:66:40:1:2412 MHz:WPA2 WPA3\nCafe:DE\\:AD\\:BE\\:EF\\:00\\:01:20:11:2462 MHz:--\n";
        let n = parse_nmcli(s);
        assert_eq!(n.len(), 3);
        assert_eq!((n[0].ssid.as_str(), n[0].bssid.as_str(), n[0].canal, n[0].mhz, n[0].seguridad.as_str()), ("Casa:5G", "AA:BB:CC:DD:EE:01", 36, 5180, "WPA2"));
        assert_eq!((n[1].ssid.as_str(), n[1].seguridad.as_str()), ("(oculta)", "WPA3"));
        assert_eq!((n[2].seguridad.as_str(), n[2].banda()), ("Abierta", "2.4 GHz"));
    }
}
