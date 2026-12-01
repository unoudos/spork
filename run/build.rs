fn main() {
    #[cfg(windows)]
    embed_icon();
}

#[cfg(windows)]
fn embed_icon() {
    // Icono ⚡ embebido como base64 — no requiere archivo externo
    const ICON_B64: &str = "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";

    let ico_bytes = base64_decode(ICON_B64);
    let ico_path = std::env::var("OUT_DIR").unwrap() + "/spkui.ico";
    std::fs::write(&ico_path, &ico_bytes).expect("no se pudo escribir spkui.ico");

    let mut res = winres::WindowsResource::new();
    res.set_icon(&ico_path);
    if let Err(e) = res.compile() {
        eprintln!("winres error: {e}");
    }
}

fn base64_decode(s: &str) -> Vec<u8> {
    let table: [u8; 128] = {
        let mut t = [255u8; 128];
        for (i, &c) in b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".iter().enumerate() {
            t[c as usize] = i as u8;
        }
        t
    };
    let s = s.as_bytes();
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let mut i = 0;
    while i + 3 < s.len() {
        let a = table[s[i] as usize] as u32;
        let b = table[s[i+1] as usize] as u32;
        let c = table[s[i+2] as usize] as u32;
        let d = table[s[i+3] as usize] as u32;
        let n = (a << 18) | (b << 12) | (c << 6) | d;
        out.push((n >> 16) as u8);
        if s[i+2] != b'=' { out.push((n >> 8) as u8); }
        if s[i+3] != b'=' { out.push(n as u8); }
        i += 4;
    }
    out
}
