// rs_term.ts — consola HTML para programas #@rs de consola (.htx).
//
// El programa se compila a Rust nativo de consola (cálculo 100% nativo, sin wry). Este módulo genera UN host genérico
// (tao + wry, compartido por todos los programas, en ~/.spork/term) que:
//   · abre una ventana con una consola HTML,
//   · lanza el .exe del programa como proceso hijo,
//   · lleva su stdout/stderr a la página y lo que se escribe en la página a su stdin.
// El cálculo corre en el hijo; la ventana solo muestra y recoge datos.
import { homedir } from 'node:os';
import { join, basename } from 'node:path';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { findCargo } from './spork_rs';

const C = { reset: '\x1b[0m', cyan: '\x1b[36m' };
const info = (m: string) => process.stdout.write(`${C.cyan}ℹ${C.reset} ${m}\n`);
const err  = (m: string) => process.stdout.write(`\x1b[31m✘${C.reset} ${m}\n`);

const TERM_VERSION = '1';

const CARGO_TOML = `[package]
name    = "spork_term"
version = "0.1.0"
edition = "2021"

[dependencies]
wry        = "0.56"
tao        = "0.36"
serde_json = "1"

[profile.release]
opt-level = "s"
lto       = true

[[bin]]
name = "spork_term"
path = "src/main.rs"
`;

const MAIN_RS = String.raw`// spork_term (v${TERM_VERSION}) — host de consola HTML para programas Spork #@rs. Generado por rs_term.ts
#![windows_subsystem = "windows"]
use std::io::{Read, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::WindowBuilder,
};
use wry::WebViewBuilder;

trait BuildAny {
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView>;
}
impl BuildAny for WebViewBuilder<'_> {
    #[cfg(target_os = "linux")]
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView> {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window.default_vbox().expect("la ventana tao no tiene contenedor GTK");
        self.build_gtk(vbox)
    }
    #[cfg(not(target_os = "linux"))]
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView> {
        self.build(window)
    }
}

enum Msg { Ready, Out(String), Done(i32) }

fn pump<R: Read + Send + 'static>(mut r: R, tx: EventLoopProxy<Msg>) -> JoinHandle<()> {
    thread::spawn(move || {
        let mut pend: Vec<u8> = Vec::new();
        let mut buf = [0u8; 8192];
        loop {
            let n = match r.read(&mut buf) { Ok(0) | Err(_) => break, Ok(n) => n };
            pend.extend_from_slice(&buf[..n]);
            let out = match std::str::from_utf8(&pend) {
                Ok(s) => { let o = s.to_string(); pend.clear(); o }
                Err(e) => {
                    if e.error_len().is_some() {
                        let o = String::from_utf8_lossy(&pend).into_owned(); pend.clear(); o
                    } else {
                        let v = e.valid_up_to();
                        let o = String::from_utf8_lossy(&pend[..v]).into_owned();
                        pend.drain(..v);
                        o
                    }
                }
            };
            if !out.is_empty() { let _ = tx.send_event(Msg::Out(out)); }
        }
        if !pend.is_empty() { let _ = tx.send_event(Msg::Out(String::from_utf8_lossy(&pend).into_owned())); }
    })
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 { eprintln!("uso: spork_term <programa> [titulo]"); std::process::exit(2); }
    let prog = args[1].clone();
    let title = args.get(2).cloned().unwrap_or_else(|| "Spork".to_string());

    let event_loop = EventLoopBuilder::<Msg>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new()
        .with_title(title.as_str())
        .with_inner_size(LogicalSize::new(820u32, 520u32))
        .build(&event_loop).expect("ventana");

    let stdin_slot: Arc<Mutex<Option<ChildStdin>>> = Arc::new(Mutex::new(None));
    let child_slot: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));

    let ipc_stdin = stdin_slot.clone();
    let ipc_proxy = proxy.clone();
    let webview = WebViewBuilder::new()
        .with_html(HTML)
        .with_ipc_handler(move |msg| {
            let Ok(v) = serde_json::from_str::<serde_json::Value>(msg.body()) else { return; };
            if v.get("ready").is_some() { let _ = ipc_proxy.send_event(Msg::Ready); }
            if let Some(s) = v.get("in").and_then(|x| x.as_str()) {
                if let Some(si) = ipc_stdin.lock().unwrap().as_mut() {
                    let _ = si.write_all(s.as_bytes());
                    let _ = si.flush();
                }
            }
        })
        .build_any(&window).expect("webview");

    let mut started = false;
    event_loop.run(move |event, _, cf| {
        *cf = ControlFlow::Wait;
        match event {
            Event::UserEvent(Msg::Ready) => {
                if started { return; }
                started = true;
                let mut cmd = Command::new(&prog);
                cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
                #[cfg(target_os = "windows")]
                {
                    use std::os::windows::process::CommandExt;
                    cmd.creation_flags(0x08000000);   // sin consola propia
                }
                match cmd.spawn() {
                    Ok(mut ch) => {
                        *stdin_slot.lock().unwrap() = ch.stdin.take();
                        let h1 = pump(ch.stdout.take().unwrap(), proxy.clone());
                        let h2 = pump(ch.stderr.take().unwrap(), proxy.clone());
                        *child_slot.lock().unwrap() = Some(ch);
                        let cs = child_slot.clone();
                        let px = proxy.clone();
                        thread::spawn(move || {
                            let code = loop {
                                {
                                    let mut g = cs.lock().unwrap();
                                    match g.as_mut() {
                                        Some(c) => if let Ok(Some(st)) = c.try_wait() { break st.code().unwrap_or(-1); },
                                        None => break -1,
                                    }
                                }
                                thread::sleep(std::time::Duration::from_millis(30));
                            };
                            let _ = h1.join();
                            let _ = h2.join();
                            let _ = px.send_event(Msg::Done(code));
                        });
                    }
                    Err(e) => {
                        let _ = proxy.send_event(Msg::Out(format!("No se pudo lanzar {}: {}\n", prog, e)));
                        let _ = proxy.send_event(Msg::Done(-1));
                    }
                }
            }
            Event::UserEvent(Msg::Out(s)) => {
                let js = format!("__out({})", serde_json::to_string(&s).unwrap());
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(Msg::Done(c)) => {
                *stdin_slot.lock().unwrap() = None;
                let _ = webview.evaluate_script(&format!("__done({})", c));
            }
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                if let Some(c) = child_slot.lock().unwrap().as_mut() { let _ = c.kill(); }
                *cf = ControlFlow::Exit;
            }
            _ => {}
        }
    });
}

const HTML: &str = r##"<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:#0c0c0c;color:#d8d8d8}
body{font:15px/1.35 Consolas,'Cascadia Mono','DejaVu Sans Mono',monospace;padding:10px 12px;box-sizing:border-box;overflow-y:auto}
#t{white-space:pre-wrap;word-break:break-word}
#i{background:transparent;border:0;outline:0;color:#7CFC9A;font:inherit;width:60%;padding:0;caret-color:#7CFC9A}
.dn{color:#888}
</style></head><body onclick="i.focus()"><div id="t"><span id="o"></span><input id="i" autofocus autocomplete="off" spellcheck="false"></div>
<script>
var o=document.getElementById('o'),i=document.getElementById('i'),dead=false;
function strip(s){return s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g,'').replace(/\r\n/g,'\n').replace(/\r/g,'');}
function scroll(){window.scrollTo(0,document.body.scrollHeight);}
window.__out=function(s){o.appendChild(document.createTextNode(strip(s)));scroll();};
window.__done=function(c){dead=true;i.disabled=true;var d=document.createElement('span');d.className='dn';
  d.textContent='\n[proceso terminado, codigo '+c+']\n';o.appendChild(d);i.style.display='none';scroll();};
i.addEventListener('keydown',function(e){if(e.key==='Enter'&&!dead){var v=i.value;i.value='';
  o.appendChild(document.createTextNode(v+'\n'));window.ipc.postMessage(JSON.stringify({in:v+'\n'}));scroll();}});
window.ipc.postMessage(JSON.stringify({ready:1}));i.focus();
</script></body></html>"##;
`;

function ensureHost(cargo: string): { exe: string; dir: string } | null {
  const dir = join(homedir(), '.spork', 'term');
  const src = join(dir, 'src');
  mkdirSync(src, { recursive: true });
  const verFile = join(dir, '.version');
  const exe = join(dir, 'target', 'release', process.platform === 'win32' ? 'spork_term.exe' : 'spork_term');
  const cur = existsSync(verFile) ? readFileSync(verFile, 'utf8').trim() : '';
  if (cur !== TERM_VERSION || !existsSync(exe)) {
    writeFileSync(join(dir, 'Cargo.toml'), CARGO_TOML, 'utf8');
    writeFileSync(join(src, 'main.rs'), MAIN_RS, 'utf8');
    info('Preparando la consola HTML (solo la primera vez, compila wry/tao)...');
    const r = Bun.spawnSync([cargo, 'build', '--release'], { cwd: dir, stdout: 'inherit', stderr: 'inherit' });
    if (r.exitCode !== 0) { err('No se pudo compilar la consola HTML (spork_term)'); return null; }
    writeFileSync(verFile, TERM_VERSION, 'utf8');
  }
  return { exe, dir };
}

/** Ejecuta el binario de consola `exePath` dentro de la consola HTML. Devuelve false si el host no está disponible. */
export async function runInTerm(exePath: string, title: string, env: Record<string, string | undefined>): Promise<boolean> {
  const cargo = findCargo();
  if (!cargo) { err('cargo no encontrado. Instala Rust desde https://rustup.rs'); return false; }
  const host = ensureHost(cargo);
  if (!host) return false;
  info(`Consola HTML → ${basename(exePath)}`);
  await Bun.spawn([host.exe, exePath, title], { stdin: 'ignore', stdout: 'inherit', stderr: 'inherit', env }).exited;
  return true;
}

/** ¿Este archivo debe correr en la consola HTML? .htx con #@rs (salvo spkui) y sin SPORK_RS_CMD=1. */
export function wantsTerm(abs: string, source: string): boolean {
  if (process.env.SPORK_RS_TERM !== '1') return false;   // opcional: ya no es la ruta por defecto (.htx = web)
  if (!/\.htx$/i.test(abs)) return false;
  if (/^[ \t]*import[ \t]+["'](?:spkui|vspk)(\.spk)?["']/m.test(source)) return false;
  return true;
}
