// htx_pty.rs — PTY para htx/spk en vspk
//
// Flujo:
//   vspk abre app.htx / app.spk (consola)
//   → llama a launch_htx_pty
//   → lanza `spork run <archivo>` en la PTY nativa
//   → spork.exe decide el runtime internamente (.wasm → wasmtime, .spk → bun, etc.)
//
// Fase 2: launch_htx_pty_embedded — PTY dentro de ventana tao (portable-pty)

use std::path::{Path, PathBuf};

// ── Encontrar spork.exe ───────────────────────────────────────────────────────

fn find_spork() -> PathBuf {
    let exe_name = if cfg!(windows) { "spork.exe" } else { "spork" };
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let local = dir.join(exe_name);
            if local.exists() { return local; }
        }
    }
    PathBuf::from(exe_name)
}

// ── Lanzar HTX/SPK con PTY ───────────────────────────────────────────────────

pub fn launch_htx_pty(file_abs: &Path, title: &str, _width: u32, _height: u32) {
    let spork    = find_spork();
    let spork_str = spork.to_string_lossy().into_owned();
    let file_str  = file_abs.to_string_lossy().into_owned();
    let dir       = file_abs.parent().unwrap_or(Path::new("."));

    eprintln!("\x1b[36m⚡\x1b[0m spork run {}", file_abs.file_name()
        .unwrap_or_default().to_string_lossy());

    launch_cmd(&spork_str, &["run", &file_str], dir, title);
}

// ── Lanzar en terminal del sistema ────────────────────────────────────────────

fn launch_cmd(exe: &str, args: &[&str], cwd: &Path, _title: &str) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Sin consola de fondo: la salida la muestra la ventana de la app.
        // (Para ver errores de arranque, ejecutar `spork run archivo.htx` a mano.)
        let mut cmd = std::process::Command::new(exe);
        for a in args { cmd.arg(a); }
        cmd.current_dir(cwd);
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let _ = cmd.spawn();
    }

    #[cfg(target_os = "macos")]
    {
        let mut parts = vec![exe.to_string()];
        parts.extend(args.iter().map(|a| a.to_string()));
        let full = parts.iter()
            .map(|a| format!("\"{}\"", a))
            .collect::<Vec<_>>()
            .join(" ");
        let script = format!(
            "tell application \"Terminal\" to do script \"cd '{}' && {}\"",
            cwd.to_string_lossy(), full
        );
        let _ = std::process::Command::new("osascript")
            .args(["-e", &script])
            .spawn();
    }

    #[cfg(target_os = "linux")]
    {
        let mut parts = vec![exe.to_string()];
        parts.extend(args.iter().map(|a| a.to_string()));
        let full = parts.iter()
            .map(|a| format!("\"{}\"", a))
            .collect::<Vec<_>>()
            .join(" ");
        let cwd_str = cwd.to_string_lossy();
        let sh_cmd = format!(
            "cd '{cwd_str}' && {full}; read -p 'Presiona Enter para cerrar...' _"
        );
        let _ = std::process::Command::new("sh")
            .args(["-c", &format!(
                "x-terminal-emulator -e 'bash -c \"{sh_cmd}\"' 2>/dev/null || \
                 gnome-terminal -- bash -c '{sh_cmd}' 2>/dev/null || \
                 konsole -e bash -c '{sh_cmd}' 2>/dev/null || \
                 xterm -e bash -c '{sh_cmd}'"
            )])
            .spawn();
    }
}

// ── Fase 2: PTY embebido en ventana tao ──────────────────────────────────────
// Reemplazará launch_cmd cuando tengamos el renderer de texto.
// El PTY vive dentro de la ventana vspk, no abre consola del sistema.

#[allow(dead_code)]
pub fn launch_htx_pty_embedded(file_abs: &Path, cols: u16, rows: u16) -> anyhow::Result<()> {
    use portable_pty::{CommandBuilder, PtySize, native_pty_system};
    use std::io::Read;

    let spork   = find_spork();
    let file_str = file_abs.to_string_lossy().into_owned();
    let dir     = file_abs.parent().unwrap_or(Path::new("."));

    let mut cmd = CommandBuilder::new(&spork);
    cmd.arg("run");
    cmd.arg(&file_str);
    cmd.cwd(dir);

    let pty  = native_pty_system();
    let pair = pty.openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })?;
    let _child = pair.slave.spawn_command(cmd)?;

    let mut reader = pair.master.try_clone_reader()?;
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    use std::io::Write;
                    let _ = std::io::stdout().write_all(&buf[..n]);
                }
            }
        }
    });

    Ok(())
}
