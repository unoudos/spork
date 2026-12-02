// ping.rs — un ping ICMP con el `ping` del sistema, para el comando IPC `ping` de spkui.
//   Windows: ping -n 1 -w <ms> host      Linux: ping -c 1 -W <s> host      macOS: ping -c 1 -W <ms> host
// Se llama una vez por muestra: el .htx decide cuántas y cada cuánto (así puede dibujar la gráfica en vivo).
// Solo usa std: el parser se prueba sin compilar el resto de spkui.

/// Solo nombres de host / IP (letras, cifras, '.', '-', '_', ':'): el valor va como argumento suelto,
/// pero un host que empiece por '-' sería una opción de ping (p. ej. "-f"), así que se rechaza.
pub fn host_valido(h: &str) -> bool {
    !h.is_empty()
        && h.len() <= 253
        && !h.starts_with('-')
        && h.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_' | b':'))
}

/// Milisegundos de la salida de `ping` (cualquier idioma). None = sin respuesta.
/// Busca "=12.3 ms", "=12ms" o "<1m" (Windows en español: "tiempo<1m"); solo cuenta si hay respuesta (línea con TTL).
pub fn parse_ms(out: &str) -> Option<f64> {
    for line in out.lines() {
        let l = line.to_lowercase();
        if !l.contains("ttl") { continue; }          // "Respuesta desde…", "64 bytes from…": todas llevan TTL
        let b = l.as_bytes();
        let mut i = 0;
        while i < b.len() {
            if b[i] == b'=' || b[i] == b'<' {
                let menor = b[i] == b'<';
                let mut j = i + 1;
                while j < b.len() && b[j] == b' ' { j += 1; }
                let ini = j;
                while j < b.len() && (b[j].is_ascii_digit() || b[j] == b'.' || b[j] == b',') { j += 1; }
                if j > ini {
                    let num = l[ini..j].replace(',', ".");
                    let mut k = j;
                    while k < b.len() && b[k] == b' ' { k += 1; }
                    if k < b.len() && b[k] == b'm' {   // "ms" o "m"
                        if let Ok(v) = num.parse::<f64>() { return Some(if menor { v * 0.5 } else { v }); }
                    }
                }
            }
            i += 1;
        }
    }
    None
}

/// Ok(Some(ms)) = respuesta · Ok(None) = sin respuesta (tiempo agotado / inalcanzable) · Err = no se pudo ejecutar
pub fn ping(host: &str, timeout_ms: u64) -> Result<Option<f64>, String> {
    if !host_valido(host) { return Err("host no válido".into()); }
    let t = timeout_ms.clamp(200, 10_000);
    let mut cmd = std::process::Command::new("ping");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.args(["-n", "1", "-w", &t.to_string(), host]).creation_flags(0x0800_0000);
    }
    #[cfg(target_os = "linux")]
    cmd.args(["-c", "1", "-W", &(((t + 999) / 1000).max(1)).to_string(), host]);
    #[cfg(target_os = "macos")]
    cmd.args(["-c", "1", "-W", &t.to_string(), host]);
    #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
    { let _ = (&mut cmd, t); return Err("ping no está disponible en este sistema".into()); }

    #[cfg(any(windows, target_os = "linux", target_os = "macos"))]
    {
        let o = cmd.output().map_err(|e| format!("no se pudo ejecutar ping: {e}"))?;
        let s = String::from_utf8_lossy(&o.stdout);
        Ok(parse_ms(&s))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hosts() {
        assert!(host_valido("8.8.8.8") && host_valido("google.com") && host_valido("fe80::1") && host_valido("mi-pc_1"));
        assert!(!host_valido("") && !host_valido("-f") && !host_valido("a b") && !host_valido("a;rm") && !host_valido("a&b") && !host_valido("$(x)"));
    }

    #[test]
    fn windows_es_en() {
        assert_eq!(parse_ms("Haciendo ping a 8.8.8.8 con 32 bytes de datos:\nRespuesta desde 8.8.8.8: bytes=32 tiempo=12ms TTL=118\n"), Some(12.0));
        assert_eq!(parse_ms("Respuesta desde 192.168.1.1: bytes=32 tiempo<1m TTL=64\n"), Some(0.5));
        assert_eq!(parse_ms("Reply from 8.8.8.8: bytes=32 time=9ms TTL=118\n"), Some(9.0));
        assert_eq!(parse_ms("Reply from 1.1.1.1: bytes=32 time<1ms TTL=57\n"), Some(0.5));
    }

    #[test]
    fn linux_y_sin_respuesta() {
        assert_eq!(parse_ms("64 bytes from 8.8.8.8: icmp_seq=1 ttl=117 time=12.3 ms\n"), Some(12.3));
        assert_eq!(parse_ms("PING 10.0.0.9 (10.0.0.9) 56(84) bytes of data.\n\n--- 10.0.0.9 ping statistics ---\n1 packets transmitted, 0 received, 100% packet loss, time 0ms\n"), None);
        assert_eq!(parse_ms("Tiempo de espera agotado para esta solicitud.\n"), None);
        assert_eq!(parse_ms("Respuesta desde 192.168.1.5: Host de destino inaccesible.\n"), None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn ping_real_loopback() {
        // solo si el sistema tiene ping: 127.0.0.1 siempre responde
        if std::process::Command::new("ping").arg("-V").output().is_ok() {
            let r = ping("127.0.0.1", 2000).unwrap();
            assert!(r.is_some() && r.unwrap() < 50.0, "{r:?}");
        }
    }
}
