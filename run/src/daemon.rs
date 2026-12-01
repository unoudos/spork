// daemon.rs — spork como servicio en segundo plano (sin ventana de consola).
//
//   spork run --daemon vigila.spk [--name=N] [--no-restart] [-- args…]   lo lanza oculto y vuelve al prompt
//   spork daemon vigila.spk …                                          (igual que run --daemon)
//   spork ps                                                           lista los que hay
//   spork logs  vigila [-n=40] [-f]                                    últimas líneas del registro (-f: seguir)
//   spork stop  vigila                                                 lo para (y a todo lo que lanzó)
//
// Cómo funciona: `spork run --daemon` se relanza a sí mismo como «supervisor» (subcomando oculto __supervise), desacoplado y sin
// consola. El supervisor ejecuta `bun sporkc.js run <archivo>` con la salida a un fichero de log y, si el programa falla,
// lo relanza con espera creciente (2 s, 4 s … 60 s; vuelve a 2 s si aguantó más de un minuto). Un código de salida 0 se
// entiende como «terminó»: no se relanza. `--no-restart` desactiva los reintentos.
//
// Estado: <carpeta de estado>/spork/daemons/<nombre>.pid y <nombre>.log
//   Windows: %LOCALAPPDATA%   ·   Linux/macOS: $XDG_STATE_HOME o ~/.local/state

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use super::{err, find_bun, get_sporkc, inf, ok, spork_exe_dir};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(unix)]
use std::os::unix::process::CommandExt;

// Windows: el supervisor no tiene consola (DETACHED_PROCESS); el programa que lanza lleva CREATE_NO_WINDOW para que
// Windows no le abra una ventana propia.
#[cfg(windows)] const DETACHED_PROCESS: u32 = 0x0000_0008;
#[cfg(windows)] const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
#[cfg(windows)] const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const LOG_MAX_BYTES: u64 = 5 * 1024 * 1024;

// ── Rutas y utilidades ────────────────────────────────────────────────────────

fn state_dir() -> PathBuf {
    let base = if cfg!(windows) {
        std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
    } else {
        std::env::var_os("XDG_STATE_HOME").map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("state")))
    };
    base.unwrap_or_else(std::env::temp_dir).join("spork").join("daemons")
}

fn pid_path(name: &str) -> PathBuf { state_dir().join(format!("{name}.pid")) }
fn log_path(name: &str) -> PathBuf { state_dir().join(format!("{name}.log")) }

/// Nombre apto para nombre de fichero: letras, cifras, `_`, `-` y `.`.
fn sanitize(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.') { c } else { '_' }).collect();
    if s.is_empty() { "spork".into() } else { s }
}

fn absolutize(p: &str) -> PathBuf {
    let pb = PathBuf::from(p);
    if pb.is_absolute() { pb } else { std::env::current_dir().unwrap_or_default().join(pb) }
}

/// UTC «AAAA-MM-DD HH:MM:SS» sin dependencias (algoritmo de días civiles de H. Hinnant).
fn now_str() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02} {:02}:{:02}:{:02}", rem / 3600, (rem % 3600) / 60, rem % 60)
}

fn log_line(f: &mut File, msg: &str) { let _ = writeln!(f, "[{}] spork: {msg}", now_str()); }

fn read_pid(name: &str) -> Option<u32> {
    fs::read_to_string(pid_path(name)).ok()?.trim().parse().ok()
}

fn is_alive(pid: u32) -> bool {
    if cfg!(windows) {
        let out = Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/NH", "/FO", "CSV"])
            .stdin(Stdio::null()).stderr(Stdio::null()).output();
        match out {
            Ok(o) => String::from_utf8_lossy(&o.stdout).contains(&format!("\"{pid}\"")),
            Err(_) => false,
        }
    } else {
        Command::new("kill").args(["-0", &pid.to_string()])
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
            .status().map(|s| s.success()).unwrap_or(false)
    }
}

/// Mata el proceso y todo lo que colgaba de él (el supervisor + bun + lo que bun lance).
fn kill_tree(pid: u32, force: bool) {
    if cfg!(windows) {
        let _ = Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"])
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    } else {
        // el supervisor es líder de su propio grupo de procesos: `kill -- -PID` alcanza a todo el grupo
        let sig = if force { "-KILL" } else { "-TERM" };
        let _ = Command::new("kill").args([sig, "--", &format!("-{pid}")])
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
}

fn wait_dead(pid: u32, secs: u64) -> bool {
    let t0 = Instant::now();
    while t0.elapsed() < Duration::from_secs(secs) {
        if !is_alive(pid) { return true; }
        std::thread::sleep(Duration::from_millis(150));
    }
    !is_alive(pid)
}

/// Copia temporal de sporkc.js que extrae el supervisor (sporkc_<pid>.js): si lo matan con la señal no llega a borrarla.
fn remove_temp_sporkc(supervisor_pid: u32) {
    let _ = fs::remove_file(std::env::temp_dir().join(format!("sporkc_{supervisor_pid}.js")));
}

/// Si el log pesa más de 5 MB lo aparta a <nombre>.log.1 (una sola copia antigua).
fn rotate_log(name: &str) {
    let p = log_path(name);
    if fs::metadata(&p).map(|m| m.len() > LOG_MAX_BYTES).unwrap_or(false) {
        let old = state_dir().join(format!("{name}.log.1"));
        let _ = fs::remove_file(&old);
        let _ = fs::rename(&p, &old);
    }
}

// ── Argumentos ────────────────────────────────────────────────────────────────

struct StartOpts { name: String, restart: bool, file: PathBuf, extra: Vec<String> }

fn parse_start(args: &[String]) -> Result<StartOpts, String> {
    let mut name: Option<String> = None;
    let mut restart = true;
    let mut file: Option<String> = None;
    let mut extra: Vec<String> = Vec::new();
    let mut it = args.iter();
    while let Some(a) = it.next() {
        match a.as_str() {
            // nuestras opciones valen antes y después del archivo
            "--daemon" => {}
            "--no-restart" => restart = false,
            s if s.starts_with("--name=") => name = Some(s["--name=".len()..].to_string()),
            // `--` = lo que sigue es para el programa, tal cual
            "--" => { extra.extend(it.by_ref().cloned()); break; }
            // antes del archivo, una opción que no es nuestra es un error; después, es un argumento del programa
            s if s.starts_with('-') && file.is_none() => return Err(format!("opción desconocida: {s}")),
            s if file.is_none() => file = Some(s.to_string()),
            s => extra.push(s.to_string()),
        }
    }
    let file = file.ok_or("Uso: spork run --daemon <archivo.spk> [--name=N] [--no-restart] [-- args…]")?;
    let abs = absolutize(&file);
    if !abs.is_file() { return Err(format!("no existe el archivo: {}", abs.display())); }
    let stem = abs.file_stem().and_then(|s| s.to_str()).unwrap_or("spork").to_string();
    Ok(StartOpts { name: sanitize(&name.unwrap_or(stem)), restart, file: abs, extra })
}

// ── spork run --daemon / spork daemon ─────────────────────────────────────────

pub fn cmd_start(args: &[String]) -> ! {
    let o = parse_start(args).unwrap_or_else(|e| { err(&e); std::process::exit(1); });

    if let Some(pid) = read_pid(&o.name) {
        if is_alive(pid) {
            err(&format!("«{}» ya está en marcha (pid {pid}). Páralo con: spork stop {}", o.name, o.name));
            std::process::exit(1);
        }
        let _ = fs::remove_file(pid_path(&o.name));          // pid viejo de una ejecución que murió
    }
    if let Err(e) = find_bun() { err(&e); std::process::exit(1); }   // mejor fallar aquí que en segundo plano, sin que nadie lo vea

    fs::create_dir_all(state_dir()).unwrap_or_else(|e| { err(&format!("no puedo crear {}: {e}", state_dir().display())); std::process::exit(1); });
    rotate_log(&o.name);

    let exe = std::env::current_exe().unwrap_or_else(|e| { err(&format!("no encuentro mi propio ejecutable: {e}")); std::process::exit(1); });
    // la salida del supervisor va al log: los errores de arranque (no hay bun, no se extrae sporkc.js…) quedan anotados
    let sup_log = OpenOptions::new().create(true).append(true).open(log_path(&o.name))
        .unwrap_or_else(|e| { err(&format!("no puedo abrir el log {}: {e}", log_path(&o.name).display())); std::process::exit(1); });
    let sup_err = sup_log.try_clone().unwrap_or_else(|e| { err(&format!("no puedo duplicar el log: {e}")); std::process::exit(1); });
    let mut cmd = Command::new(exe);
    cmd.arg("__supervise").arg(&o.name).arg(if o.restart { "1" } else { "0" }).arg(&o.file).args(&o.extra)
        .stdin(Stdio::null()).stdout(Stdio::from(sup_log)).stderr(Stdio::from(sup_err));
    #[cfg(windows)] cmd.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    #[cfg(unix)] cmd.process_group(0);                      // grupo propio: sobrevive al terminal y se puede matar entero

    let child = cmd.spawn().unwrap_or_else(|e| { err(&format!("no pude lanzar el supervisor: {e}")); std::process::exit(1); });
    let pid = child.id();
    let _ = fs::write(pid_path(&o.name), pid.to_string());

    // confirmar que sigue vivo un instante (si bun no arranca, el supervisor lo anota en el log)
    std::thread::sleep(Duration::from_millis(700));
    if !is_alive(pid) {
        let _ = fs::remove_file(pid_path(&o.name));
        err(&format!("«{}» terminó nada más arrancar. Mira el log: {}", o.name, log_path(&o.name).display()));
        std::process::exit(1);
    }
    ok(&format!("«{}» en marcha en segundo plano (pid {pid})", o.name));
    inf(&format!("log: {}", log_path(&o.name).display()));
    inf(&format!("spork logs {0} -f   ·   spork stop {0}", o.name));
    std::process::exit(0);
}

// ── Supervisor (subcomando oculto) ────────────────────────────────────────────

pub fn cmd_supervise(args: &[String]) -> ! {
    // args: <nombre> <1|0 reintentar> <archivo> [extra…]
    if args.len() < 3 { std::process::exit(2); }
    let name = args[0].clone();
    let restart = args[1] == "1";
    let file = args[2].clone();
    let extra: Vec<String> = args[3..].to_vec();
    let me = std::process::id();

    let _ = fs::create_dir_all(state_dir());
    let mut log = OpenOptions::new().create(true).append(true).open(log_path(&name)).unwrap_or_else(|_| std::process::exit(3));
    log_line(&mut log, &format!("supervisor iniciado (pid {me}) · {file}{}", if restart { "" } else { " · sin reintentos" }));

    let bun = match find_bun() {
        Ok(b) => b,
        Err(e) => { log_line(&mut log, &e); cleanup(&name, me, None); std::process::exit(1); }
    };
    let sporkc = get_sporkc();
    let exe_dir = spork_exe_dir();

    let mut delay: u64 = 1;   // el primer reintento espera 2 s (delay*2), luego 4, 8… hasta 60
    let code = loop {
        let t0 = Instant::now();
        let out = log.try_clone().ok();
        let errf = log.try_clone().ok();
        let mut cmd = Command::new(&bun);
        cmd.arg(&sporkc).arg("run").arg(&file).args(&extra)
            .env("SPKUI_DIR", &exe_dir).env("SPORK_DIR", &exe_dir).env("SPORK_DAEMON", &name)
            .stdin(Stdio::null())
            .stdout(out.map(Stdio::from).unwrap_or_else(Stdio::null))
            .stderr(errf.map(Stdio::from).unwrap_or_else(Stdio::null));
        #[cfg(windows)] cmd.creation_flags(CREATE_NO_WINDOW);

        let status = match cmd.spawn() {
            Ok(mut ch) => {
                log_line(&mut log, &format!("arranca el programa (pid {})", ch.id()));
                ch.wait()
            }
            Err(e) => Err(e),
        };
        let ran = t0.elapsed().as_secs();
        match status {
            Ok(s) if s.success() => { log_line(&mut log, &format!("el programa terminó (código 0) tras {ran} s")); break 0; }
            Ok(s) => log_line(&mut log, &format!("el programa falló (código {}) tras {ran} s", s.code().map(|c| c.to_string()).unwrap_or_else(|| "señal".into()))),
            Err(e) => log_line(&mut log, &format!("no se pudo ejecutar bun: {e}")),
        }
        if !restart { break 1; }
        delay = if ran >= 60 { 2 } else { (delay * 2).min(60) };
        log_line(&mut log, &format!("reintento en {delay} s"));
        std::thread::sleep(Duration::from_secs(delay));
    };
    log_line(&mut log, "supervisor terminado");
    cleanup(&name, me, Some(&sporkc));
    std::process::exit(code);
}

/// Borra el .pid solo si sigue siendo el nuestro (por si ya se lanzó otro con el mismo nombre) y, si el sporkc.js
/// era una copia temporal que extrajimos nosotros (sporkc_<pid>.js en la carpeta temporal), también esa copia.
fn cleanup(name: &str, me: u32, sporkc: Option<&Path>) {
    if read_pid(name) == Some(me) { let _ = fs::remove_file(pid_path(name)); }
    if let Some(p) = sporkc {
        let ours = p.parent() == Some(std::env::temp_dir().as_path())
            && p.file_name().and_then(|f| f.to_str()).map(|f| f.starts_with("sporkc_") && f.ends_with(".js")).unwrap_or(false);
        if ours { let _ = fs::remove_file(p); }
    }
}

// ── spork stop ────────────────────────────────────────────────────────────────

pub fn cmd_stop(args: &[String]) -> ! {
    let name = args.iter().find(|a| !a.starts_with('-')).map(|s| sanitize(s)).unwrap_or_else(|| {
        err("Uso: spork stop <nombre>   (mira los nombres con: spork ps)"); std::process::exit(1);
    });
    let pid = match read_pid(&name) {
        Some(p) => p,
        None => { err(&format!("no hay ningún «{name}» registrado")); std::process::exit(1); }
    };
    if !is_alive(pid) {
        let _ = fs::remove_file(pid_path(&name));
        remove_temp_sporkc(pid);
        inf(&format!("«{name}» ya no estaba en marcha (pid {pid} viejo, limpiado)"));
        std::process::exit(0);
    }
    kill_tree(pid, false);
    if !wait_dead(pid, 3) { kill_tree(pid, true); wait_dead(pid, 3); }
    if is_alive(pid) {
        err(&format!("no he podido parar «{name}» (pid {pid})"));
        std::process::exit(1);
    }
    let _ = fs::remove_file(pid_path(&name));
    remove_temp_sporkc(pid);
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(log_path(&name)) { log_line(&mut f, "detenido con «spork stop»"); }
    ok(&format!("«{name}» parado"));
    std::process::exit(0);
}

// ── spork ps ──────────────────────────────────────────────────────────────────

pub fn cmd_ps() -> ! {
    let dir = state_dir();
    let mut rows: Vec<(String, u32, bool)> = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("pid") { continue; }
            let name = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
            if let Some(pid) = read_pid(&name) { rows.push((name, pid, is_alive(pid))); }
        }
    }
    rows.sort();
    if rows.is_empty() { inf("no hay ningún servicio de spork registrado"); std::process::exit(0); }
    println!("{:<24} {:>8}  {}", "NOMBRE", "PID", "ESTADO");
    for (name, pid, alive) in rows {
        println!("{:<24} {:>8}  {}", name, pid, if alive { "en marcha" } else { "muerto (pid viejo)" });
        if !alive { let _ = fs::remove_file(pid_path(&name)); remove_temp_sporkc(pid); }
    }
    std::process::exit(0);
}

// ── spork logs ────────────────────────────────────────────────────────────────

fn tail_lines(path: &Path, n: usize) -> (String, u64) {
    let mut f = match File::open(path) { Ok(f) => f, Err(_) => return (String::new(), 0) };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let start = len.saturating_sub(256 * 1024);                       // con 256 KB finales sobra para unas cuantas líneas
    let _ = f.seek(SeekFrom::Start(start));
    let mut buf = Vec::new();
    let _ = f.read_to_end(&mut buf);
    let text = String::from_utf8_lossy(&buf).to_string();
    let lines: Vec<&str> = text.lines().collect();
    let from = lines.len().saturating_sub(n);
    let mut out = lines[from..].join("\n");
    if !out.is_empty() { out.push('\n'); }
    (out, len)
}

pub fn cmd_logs(args: &[String]) -> ! {
    let mut name: Option<String> = None;
    let mut n: usize = 40;
    let mut follow = false;
    for a in args {
        match a.as_str() {
            "-f" | "--follow" => follow = true,
            s if s.starts_with("-n=") => n = s[3..].parse().unwrap_or(40),
            s if s.starts_with('-') => { err(&format!("opción desconocida: {s}")); std::process::exit(1); }
            s => name = Some(sanitize(s)),
        }
    }
    let name = name.unwrap_or_else(|| { err("Uso: spork logs <nombre> [-n=40] [-f]"); std::process::exit(1); });
    let path = log_path(&name);
    if !path.exists() { err(&format!("no hay log para «{name}» ({})", path.display())); std::process::exit(1); }

    let (text, mut pos) = tail_lines(&path, n);
    print!("{text}");
    let _ = std::io::stdout().flush();
    if !follow { std::process::exit(0); }

    loop {
        std::thread::sleep(Duration::from_millis(400));
        let len = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        if len < pos { pos = 0; }                                       // el log se rotó o se vació
        if len > pos {
            if let Ok(mut f) = File::open(&path) {
                let _ = f.seek(SeekFrom::Start(pos));
                let mut buf = Vec::new();
                let _ = f.read_to_end(&mut buf);
                print!("{}", String::from_utf8_lossy(&buf));
                let _ = std::io::stdout().flush();
                pos = len;
            }
        }
    }
}
