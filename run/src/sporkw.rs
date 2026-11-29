// sporkw.exe — igual que spork.exe pero SIN ventana de consola (subsistema «windows»).
// Para asociar archivos (.spk/.js/.ts → «Abrir con») y lanzar apps visuales sin ventana negra detrás.
// En una terminal no se ve su salida: para eso usa spork.exe.
#![cfg_attr(windows, windows_subsystem = "windows")]

#[path = "main.rs"]
mod real;

fn main() { real::main() }
