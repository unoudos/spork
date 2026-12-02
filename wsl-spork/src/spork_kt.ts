// spork_kt.ts — Target Kotlin para el compilador Spork.
// Maneja DOS modos según el archivo .spk:
//
//   1. GUI   (import "gui" + #@kt)  → genera kt_app/ (proyecto Android WebView)
//   2. Native (#@kt sin import "gui") → emite <name>.kt (Kotlin puro desde AST)
//
// Tres comandos:
//   spork build   kt  <archivo.spk>  → genera el proyecto/archivo (sin compilar)
//   spork run     kt  <archivo.spk>  → GUI: instala en dispositivo | Native: kotlinc + java
//   spork compile kt  <archivo.spk>  → GUI: APK debug | Native: .kt + instrucciones
//
// Requisitos (modo GUI):
//   - JDK 17+ (detectado desde Android Studio igual que en capacitor)
//   - Android SDK con build-tools (detectado desde ANDROID_SDK_ROOT / Android Studio)
//   - ADB en PATH (para `spork run kt`)
//   - Gradle descargado automáticamente por el wrapper al primer build
//
// Requisitos (modo Native):
//   - kotlinc en PATH (o KOTLIN_HOME/bin/kotlinc)
//   - java en PATH para ejecutar el .jar resultante

import { compileKtNative, hasKtHeader, ktMode, hasKotlinBlock } from './emitter_kt';
import { buildKtGui, KtGuiMode } from './emitter_gui_kt';
// emitter_compose.ts (Compose nativo) aún no está en el proyecto: hasta entonces se avisa y no se genera nada.
const buildKtComposeNative = (_spkFile: string, _cwd: string): { appDir: string } | null => {
  err('Compose nativo (#@kt jetpack): falta emitter_compose.ts');
  return null;
};
import * as path from 'node:path';
import * as fs   from 'node:fs';

// ── Colores CLI ───────────────────────────────────────────────────────────────

const C = {
  reset: '\x1b[0m', bright: '\x1b[1m',
  green: '\x1b[32m', red: '\x1b[31m',
  yellow: '\x1b[33m', cyan: '\x1b[36m',
};
const ok   = (m: string) => process.stdout.write(`${C.green}✔${C.reset} ${m}\n`);
const err  = (m: string) => process.stdout.write(`${C.red}✘${C.reset} ${m}\n`);
const warn = (m: string) => process.stdout.write(`${C.yellow}⚠${C.reset} ${m}\n`);
const info = (m: string) => process.stdout.write(`${C.cyan}ℹ${C.reset} ${m}\n`);

// ── Helper: ejecutar comando ──────────────────────────────────────────────────

/** Cita un argumento para una línea de .bat si contiene espacios o
 *  comillas. Esto NO es el citado de argv de Bun/Windows que falló dos
 *  veces antes — es el citado de una línea de SCRIPT .bat normal y
 *  corriente, el mismo que usaría cualquiera escribiendo el .bat a
 *  mano, y que cmd.exe interpreta con su analizador de scripts (bien
 *  definido, nada que ver con cómo Bun construye argv para
 *  CreateProcess). */
function winQuoteForBatLine(a: string): string {
  return /[\s"]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a;
}

function run(cmd: string[], cwd: string): number {
  // En Windows, lanzar un .bat/.cmd (el kotlinc.bat embebido en Android
  // Studio, casi siempre bajo "C:\Program Files\Android\Android
  // Studio\...", con espacios en la ruta; o un gradlew.bat en un
  // proyecto cuya carpeta tenga espacios, como esta misma) no es un
  // ejecutable nativo — Windows tiene que lanzarlo por debajo vía
  // cmd.exe. Dos intentos anteriores fallaron tratando de pasarle a
  // Bun.spawnSync la ruta-con-espacios como un elemento del array (con
  // comillas propias, sin ellas, repartida en varios elementos...) —
  // cada variante dio un síntoma distinto según cómo Bun decidiera (o
  // no) citar ese elemento al construir la línea de comandos real para
  // CreateProcess, y no hay forma de verificar ese comportamiento sin
  // un Windows real a mano.
  //
  // Así que se evita el problema por completo: en vez de pasarle a
  // Bun.spawnSync ningún argumento que tenga un espacio, se escribe un
  // .bat TEMPORAL (de nombre corto, sin espacios) con la línea de
  // comandos real ya citada dentro — y se invoca ESE archivo por su
  // nombre suelto. Ningún elemento del array que llega a Bun.spawnSync
  // tiene ya un espacio, así que da igual cómo cite (o no) cada
  // elemento: no hay nada ahí que citar mal. Dentro del .bat, cmd.exe
  // parsea sus propias comillas línea a línea con su analizador de
  // scripts normal — el mismo mecanismo que usa para cualquier .bat
  // que alguien escriba a mano, totalmente aparte del problema de
  // argv→línea-de-comandos de arriba.
  let finalCmd = cmd;
  let tempBatAbs: string | null = null;
  if (process.platform === 'win32' && /\.(bat|cmd)$/i.test(cmd[0])) {
    const line = cmd.map(winQuoteForBatLine).join(' ');
    const batName = `__spork_run_${process.pid}_${Date.now()}.bat`;
    tempBatAbs = path.join(cwd, batName);
    fs.writeFileSync(tempBatAbs, `@echo off\r\n${line}\r\n`);
    finalCmd = [process.env.ComSpec ?? 'cmd.exe', '/d', '/s', '/c', batName];
  }
  try {
    const proc = Bun.spawnSync(finalCmd, {
      stdin: 'inherit', stdout: 'inherit', stderr: 'inherit', cwd,
    });
    return proc.exitCode ?? 1;
  } catch (e: any) {
    err(`No se pudo ejecutar "${cmd[0]}": ${e?.message ?? e}`);
    return 1;
  } finally {
    if (tempBatAbs) { try { fs.unlinkSync(tempBatAbs); } catch {} }
  }
}

/** True si el comando resuelve a un ejecutable real (ruta absoluta existente,
 *  o resoluble en PATH). Evita dejar que Bun.spawnSync lance una excepción
 *  cruda cuando el binario no está instalado. */
function commandAvailable(cmd: string): boolean {
  if (path.isAbsolute(cmd)) return fs.existsSync(cmd);
  try { return !!Bun.which(cmd); } catch { return false; }
}

// ── Detectar JDK de Android Studio ───────────────────────────────────────────

function findAndroidJdk(): string | null {
  const roots: string[] = [];
  if (process.env.ANDROID_SDK_ROOT) roots.push(path.dirname(process.env.ANDROID_SDK_ROOT));
  if (process.env.LOCALAPPDATA)  roots.push(path.join(process.env.LOCALAPPDATA, 'Android'));
  if (process.env.HOME)          roots.push(path.join(process.env.HOME, 'Library', 'Android'));
  roots.push(
    'C:\\Program Files\\Android',
    '/opt/android-studio',
    '/usr/local/android-studio',
  );
  const candidates = [
    'Android Studio/jbr',
    'Android/Android Studio/jbr',
    'Android/openjdk',
  ];
  for (const root of roots) {
    for (const rel of candidates) {
      const jdk = path.join(root, rel);
      if (fs.existsSync(jdk)) return jdk;
    }
  }
  return null;
}

function findAndroidSdk(): string | null {
  if (process.env.ANDROID_SDK_ROOT && fs.existsSync(process.env.ANDROID_SDK_ROOT))
    return process.env.ANDROID_SDK_ROOT;
  if (process.env.ANDROID_HOME && fs.existsSync(process.env.ANDROID_HOME))
    return process.env.ANDROID_HOME;
  const candidates = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
    process.env.HOME && path.join(process.env.HOME, 'Library', 'Android', 'sdk'),
    process.env.HOME && path.join(process.env.HOME, 'Android', 'Sdk'),
  ].filter(Boolean) as string[];
  return candidates.find(p => fs.existsSync(p)) ?? null;
}

// ── Detectar kotlinc ──────────────────────────────────────────────────────────

/** Android Studio incluye su propio kotlinc dentro del plugin de Kotlin —
 *  no hace falta instalar nada aparte si ya está instalado Android Studio. */
function findAndroidStudioKotlinc(): string | null {
  const roots: string[] = [];
  if (process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, 'Android'));
  if (process.env.HOME)         roots.push(path.join(process.env.HOME, 'Library'));
  if (process.env.HOME)         roots.push(process.env.HOME);
  roots.push(
    'C:\\Program Files\\Android',
    '/opt/android-studio',
    '/usr/local/android-studio',
  );
  const candidates = [
    'Android Studio/plugins/Kotlin/kotlinc/bin/kotlinc.bat',
    'Android Studio/plugins/Kotlin/kotlinc/bin/kotlinc',
    'Android/Android Studio/plugins/Kotlin/kotlinc/bin/kotlinc',
    'Application Support/Google/AndroidStudio*/plugins/Kotlin/kotlinc/bin/kotlinc',
    'android-studio/plugins/Kotlin/kotlinc/bin/kotlinc',
  ];
  for (const root of roots) {
    for (const rel of candidates) {
      if (rel.includes('*')) continue; // patrón con comodín, no resoluble directo
      const p = path.join(root, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  // macOS: Android Studio.app con nombre de versión variable
  if (process.env.HOME) {
    const macBase = path.join(process.env.HOME, 'Library', 'Application Support', 'Google');
    if (fs.existsSync(macBase)) {
      for (const dir of fs.readdirSync(macBase)) {
        const p = path.join(macBase, dir, 'plugins', 'Kotlin', 'kotlinc', 'bin', 'kotlinc');
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return null;
}

function findKotlinc(): string {
  // 1. KOTLIN_HOME env
  if (process.env.KOTLIN_HOME) {
    const p = path.join(process.env.KOTLIN_HOME, 'bin', 'kotlinc');
    if (fs.existsSync(p)) return p;
    const pw = p + '.bat';
    if (fs.existsSync(pw)) return pw;
  }
  // 2. kotlinc embebido en Android Studio (lo más probable si ya usas el target kt)
  const studioKotlinc = findAndroidStudioKotlinc();
  if (studioKotlinc) return studioKotlinc;
  // 3. Rutas comunes de instalación standalone
  const common = [
    '/usr/local/bin/kotlinc',
    '/usr/bin/kotlinc',
    '/opt/kotlinc/bin/kotlinc',
    'C:\\kotlinc\\bin\\kotlinc.bat',
  ];
  for (const c of common) {
    if (fs.existsSync(c)) return c;
  }
  // 4. Confiar en PATH
  return process.platform === 'win32' ? 'kotlinc.bat' : 'kotlinc';
}

// ── Helpers de Gradle (modo GUI) ──────────────────────────────────────────────

function ensureGradleProperties(appDir: string): void {
  const jdk = findAndroidJdk();
  const propsPath = path.join(appDir, 'gradle.properties');
  let props = fs.existsSync(propsPath) ? fs.readFileSync(propsPath, 'utf8') : '';
  if (jdk && !/org\.gradle\.java\.home/.test(props)) {
    const jdkForProps = jdk.replace(/\\/g, '\\\\');
    props += `\norg.gradle.java.home=${jdkForProps}\n`;
    fs.writeFileSync(propsPath, props, 'utf8');
    info(`gradle.properties: org.gradle.java.home → ${C.cyan}${jdk}${C.reset}`);
  }
}

function ensureLocalProperties(appDir: string): void {
  const sdk = findAndroidSdk();
  const localPath = path.join(appDir, 'local.properties');
  if (sdk && !fs.existsSync(localPath)) {
    const sdkForProps = sdk.replace(/\\/g, '\\\\');
    fs.writeFileSync(localPath, `sdk.dir=${sdkForProps}\n`, 'utf8');
    info(`local.properties: sdk.dir → ${C.cyan}${sdk}${C.reset}`);
  }
}

function exportApk(appDir: string, spkFile: string, cwd: string, t0: number): boolean {
  const outputsDir = path.join(appDir, 'app', 'build', 'outputs', 'apk', 'debug');
  const apkSrc = path.join(outputsDir, 'app-debug.apk');
  if (!fs.existsSync(apkSrc)) {
    warn('No se encontró app-debug.apk — revisa el log de Gradle.');
    return false;
  }
  const baseName = path.basename(spkFile, path.extname(spkFile));
  const destDir  = path.dirname(path.resolve(cwd, spkFile));
  const destApk  = path.join(destDir, `${baseName}.apk`);
  fs.copyFileSync(apkSrc, destApk);
  ok(`APK: ${C.bright}${path.basename(destApk)}${C.reset} (${Math.round((Date.now() - t0) / 100) / 10}s)`);
  const size = (fs.statSync(destApk).size / 1024 / 1024).toFixed(2);
  info(`Tamaño: ${size} MB`);
  return true;
}

function gradlew(): string {
  return process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
}

// ── Emulador Android ──────────────────────────────────────────────────────────

/** Busca el binario 'emulator' dentro del SDK de Android. */
function findEmulatorBin(): string | null {
  const sdk = findAndroidSdk();
  if (sdk) {
    const candidates = [
      path.join(sdk, 'emulator', 'emulator'),
      path.join(sdk, 'emulator', 'emulator.exe'),
    ];
    for (const c of candidates) if (fs.existsSync(c)) return c;
  }
  // Fallback: confiar en PATH
  try { return Bun.which('emulator') ?? null; } catch { return null; }
}

/** Ejecuta un comando y devuelve su stdout como string (sin lanzar excepciones). */
function runCapture(cmd: string[]): string {
  try {
    const proc = Bun.spawnSync(cmd, { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' });
    return (proc.stdout?.toString() ?? '').trim();
  } catch { return ''; }
}

/**
 * Espera hasta que el dispositivo ADB esté completamente arrancado.
 * Hace polling de sys.boot_completed cada 3 segundos, hasta maxWaitMs.
 */
async function waitForBoot(serial: string, maxWaitMs = 120_000): Promise<boolean> {
  const t0 = Date.now();
  info(`Esperando arranque del emulador ${C.cyan}${serial}${C.reset}...`);
  while (Date.now() - t0 < maxWaitMs) {
    const booted = runCapture(['adb', '-s', serial, 'shell', 'getprop', 'sys.boot_completed']);
    if (booted === '1') return true;
    await new Promise(r => setTimeout(r, 3000));
    process.stdout.write('.');
  }
  process.stdout.write('\n');
  return false;
}

/**
 * Asegura que haya un dispositivo/emulador disponible para ADB.
 *  1. Si ya hay un emulador corriendo → lo usa.
 *  2. Si hay un AVD disponible → lo arranca y espera el boot.
 *  3. Si no hay emulador ni AVD → avisa al usuario.
 * Devuelve el serial ADB del dispositivo listo, o null si no hay ninguno.
 */
async function ensureEmulatorRunning(): Promise<string | null> {
  // 1. Listar dispositivos ADB activos
  const devicesOut = runCapture(['adb', 'devices']);
  const lines = devicesOut.split('\n').slice(1);  // quitar encabezado
  const devices = lines
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('*') && l.includes('\t'))
    .map(l => ({ serial: l.split('\t')[0].trim(), state: l.split('\t')[1]?.trim() }));

  // Preferir emulador ya corriendo (serial empieza con "emulator-")
  const runningEmulator = devices.find(d => d.state === 'device' && d.serial.startsWith('emulator-'));
  if (runningEmulator) {
    ok(`Emulador activo: ${C.cyan}${runningEmulator.serial}${C.reset}`);
    return runningEmulator.serial;
  }

  // Cualquier dispositivo listo (físico o emulador)
  const anyDevice = devices.find(d => d.state === 'device');
  if (anyDevice) {
    ok(`Dispositivo activo: ${C.cyan}${anyDevice.serial}${C.reset}`);
    return anyDevice.serial;
  }

  // Emulador(es) en estado "offline"/"unauthorized" (sesión adb
  // huérfana de un run anterior, típicamente tras cerrar el proceso de
  // Bun sin cerrar el emulador) — ANTES de pasar a lanzar un AVD nuevo,
  // porque lanzar una segunda instancia del MISMO AVD mientras la
  // offline sigue viva choca con el lock de archivos del AVD: la
  // instancia nueva nunca llega a reportarse como "device" y
  // waitForBoot() se queda esperando un arranque que no va a pasar.
  // Bug real: adb devices mostraba "emulator-5554  offline" y spork
  // lanzaba igual un segundo "Medium_Phone", que terminó en
  // emulator-5554 (el mismo serial que el offline) sin arrancar nunca.
  const offlineEmulators = devices.filter(d => d.serial.startsWith('emulator-') && d.state !== 'device');
  if (offlineEmulators.length) {
    for (const d of offlineEmulators) {
      warn(`Emulador ${C.cyan}${d.serial}${C.reset} está "${d.state}" — reconectando adb...`);
    }
    // Reiniciar el servidor adb suele resucitar una conexión offline
    // huérfana sin tocar el proceso del emulador en sí.
    runCapture(['adb', 'kill-server']);
    await new Promise(r => setTimeout(r, 1500));
    runCapture(['adb', 'start-server']);
    await new Promise(r => setTimeout(r, 1500));

    const retryOut = runCapture(['adb', 'devices']);
    const retryDevices = retryOut.split('\n').slice(1)
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('*') && l.includes('\t'))
      .map(l => ({ serial: l.split('\t')[0].trim(), state: l.split('\t')[1]?.trim() }));
    const recovered = retryDevices.find(d => d.state === 'device' && d.serial.startsWith('emulator-'));
    if (recovered) {
      ok(`Emulador recuperado: ${C.cyan}${recovered.serial}${C.reset}`);
      return recovered.serial;
    }

    // Sigue sin recuperarse: NO lanzar un AVD nuevo — colisionaría con
    // el lock de la instancia offline y se quedaría esperando un boot
    // que nunca llega (igual que el bug original). Mejor avisar y
    // dejar que el usuario cierre esa ventana atascada a mano.
    err(`${offlineEmulators.map(d => d.serial).join(', ')} sigue "offline" tras reiniciar adb.`);
    info(`Cierra esa ventana del emulador (o mátala desde Android Studio → Device Manager) y vuelve a intentarlo.`);
    info(`Lanzar un AVD nuevo ahora se quedaría esperando un arranque que nunca llega — el AVD sigue bloqueado por la instancia offline.`);
    return null;
  }

  // 2. Buscar AVDs disponibles
  const emulatorBin = findEmulatorBin();
  if (!emulatorBin) {
    warn('No se encontró el binario "emulator" del SDK de Android.');
    info('Instala un AVD en Android Studio (Tools → AVD Manager) o conecta un dispositivo físico.');
    return null;
  }

  const avdsOut = runCapture([emulatorBin, '-list-avds']);
  const avds = avdsOut.split('\n').map(l => l.trim()).filter(Boolean);

  if (avds.length === 0) {
    warn('No hay AVDs configurados.');
    info('Crea un emulador en Android Studio: Tools → AVD Manager → Create Virtual Device.');
    return null;
  }

  const avd = avds[0];
  info(`Arrancando emulador: ${C.cyan}${avd}${C.reset} (puede tardar 30-60 segundos)...`);

  // Lanzar en background — Bun.spawn (no spawnSync) para no bloquear
  const emulatorProc = Bun.spawn([emulatorBin, '-avd', avd, '-no-snapshot-save'], {
    stdin: 'ignore', stdout: 'ignore', stderr: 'ignore',
  });

  // Esperar a que ADB lo detecte (hasta 30s)
  let serial: string | null = null;
  const detectDeadline = Date.now() + 30_000;
  while (Date.now() < detectDeadline) {
    await new Promise(r => setTimeout(r, 2000));
    const out2 = runCapture(['adb', 'devices']);
    const newLines = out2.split('\n').slice(1);
    const found = newLines
      .map(l => l.trim())
      .filter(l => l.includes('\t'))
      .map(l => ({ serial: l.split('\t')[0].trim(), state: l.split('\t')[1]?.trim() }))
      .find(d => d.serial.startsWith('emulator-'));
    if (found) { serial = found.serial; break; }
    process.stdout.write('.');
  }
  process.stdout.write('\n');

  if (!serial) {
    warn('El emulador tardó demasiado en detectarse por ADB.');
    return null;
  }

  // Esperar boot completo
  const booted = await waitForBoot(serial);
  if (!booted) {
    warn(`El emulador ${serial} no terminó de arrancar en 2 minutos.`);
    return null;
  }

  ok(`Emulador listo: ${C.cyan}${serial}${C.reset}`);
  return serial;
}

/**
 * Instala el APK de debug en el dispositivo ADB y lanza la actividad principal.
 */
async function installAndLaunchApk(appDir: string, serial: string, appId: string, cwd: string): Promise<void> {
  const apkPath = path.join(appDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  if (!fs.existsSync(apkPath)) {
    warn('No se encontró app-debug.apk — revisa el log de Gradle.');
    return;
  }

  info(`Instalando APK en ${C.cyan}${serial}${C.reset}...`);
  const installCode = run(['adb', '-s', serial, 'install', '-r', apkPath], cwd);
  if (installCode !== 0) {
    err(`adb install falló (código ${installCode})`);
    return;
  }

  const activity = `${appId}/.MainActivity`;
  info(`Lanzando ${C.cyan}${activity}${C.reset}...`);
  run(['adb', '-s', serial, 'shell', 'am', 'start', '-n', activity], cwd);
  ok(`App lanzada en el emulador.`);
}

// ── Modo GUI: genera proyecto + compila APK ───────────────────────────────────

async function buildKtGuiMode(spkFile: string, cwd: string, installAndRun = false): Promise<void> {
  const t0 = Date.now();
  const result = await buildKtGui(spkFile, cwd);
  if (!result) return;

  const { appDir } = result;

  ensureGradleProperties(appDir);
  ensureLocalProperties(appDir);

  if (installAndRun) {
    // Asegurar emulador activo antes de compilar (ahorra recompilar si falla)
    const serial = await ensureEmulatorRunning();
    if (!serial) {
      warn('No hay dispositivo disponible. Generando solo el proyecto (sin instalar).');
      const codeA = run([gradlew(), 'assembleDebug', '--stacktrace'], appDir);
      if (codeA !== 0) { err(`Gradle terminó con código ${codeA}`); return; }
      exportApk(appDir, spkFile, cwd, t0);
      return;
    }
    info(`Compilando APK (./gradlew assembleDebug)...`);
    const codeI = run([gradlew(), 'assembleDebug', '--stacktrace'], appDir);
    if (codeI !== 0) { err(`Gradle terminó con código ${codeI}`); return; }
    const buildGradle = path.join(appDir, 'app', 'build.gradle');
    const appIdMatch  = fs.readFileSync(buildGradle, 'utf8').match(/applicationId\s*=?\s*["']([^"']+)["']/);
    const appId = appIdMatch?.[1] ?? '';
    await installAndLaunchApk(appDir, serial, appId, cwd);
    exportApk(appDir, spkFile, cwd, t0);
  } else {
    info(`Compilando APK (./gradlew assembleDebug)...`);
    const codeA = run([gradlew(), 'assembleDebug', '--stacktrace'], appDir);
    if (codeA !== 0) { err(`Gradle terminó con código ${codeA}`); return; }
    exportApk(appDir, spkFile, cwd, t0);
  }
}

// ── Modo Native: compila .kt y ejecuta con kotlinc ───────────────────────────

async function buildKtNativeMode(spkFile: string, cwd: string, runAfter = false, force = false): Promise<void> {
  const t0 = Date.now();
  const result = compileKtNative(spkFile, cwd, force);
  if (!result) return;

  const { outFile: ktFile, errors } = result;

  // compileKtNative ya imprimió sus propios errors/warnings (ctx.errors/
  // ctx.warnings) antes de devolver el resultado — volver a recorrerlos
  // aquí los duplicaba en la terminal. Solo necesitamos el `return` si
  // hubo errores, no re-imprimirlos.
  if (errors.length) return;

  ok(`Generado: ${C.bright}${path.basename(ktFile)}${C.reset} (${Math.round((Date.now() - t0) / 100) / 10}s)`);

  if (!runAfter) {
    info(`Para compilar y ejecutar:`);
    info(`  kotlinc ${path.basename(ktFile)} -include-runtime -d out.jar`);
    info(`  java -jar out.jar`);
    return;
  }

  // Compilar con kotlinc
  const kotlinc = findKotlinc();
  if (!commandAvailable(kotlinc)) {
    err(`kotlinc no encontrado (${kotlinc}).`);
    info(`Instala el compilador de Kotlin o define KOTLIN_HOME → bin/kotlinc.`);
    info(`Archivo .kt generado: ${ktFile}`);
    return;
  }
  const baseName = path.basename(ktFile, '.kt');
  const jarFile  = path.join(path.dirname(ktFile), `${baseName}.jar`);

  info(`Compilando con kotlinc...`);
  const compileCode = run([kotlinc, ktFile, '-include-runtime', '-d', jarFile], path.dirname(ktFile));
  if (compileCode !== 0) {
    err(`kotlinc terminó con código ${compileCode}`);
    info(`Archivo .kt generado: ${ktFile}`);
    return;
  }
  ok(`JAR: ${C.bright}${path.basename(jarFile)}${C.reset}`);

  // Ejecutar con java
  info(`Ejecutando...`);
  info(`─────────────────────────────────────`);
  run(['java', '-jar', jarFile], path.dirname(ktFile));
  info(`─────────────────────────────────────`);
  ok(`Ejecución completada (${Math.round((Date.now() - t0) / 100) / 10}s)`);
}

// ── Dispatch: detecta modo y llama al handler correcto ────────────────────────

function checkKtFile(spkFile: string, cwd: string, force = false): boolean {
  const abs = path.resolve(cwd, spkFile);
  if (!fs.existsSync(abs)) {
    err(`No se encontró: ${spkFile}`);
    return false;
  }
  const source = fs.readFileSync(abs, 'utf8');
  if (!force && !hasKtHeader(source) && !hasKotlinBlock(source)) {
    err(`El archivo no tiene directiva #@kt ni un bloque kotlin{}: ${spkFile}`);
    info(`Añade "#@kt" en la primera línea del archivo, o usa un bloque kotlin{}.`);
    return false;
  }
  return true;
}

// ── Exports públicos ──────────────────────────────────────────────────────────

/** spork build kt <archivo.spk>
 *  GUI    → genera kt_app/ (sin compilar Gradle)
 *  Native → emite <name>.kt (sin compilar kotlinc)
 */
export async function buildKtTarget(spkFile: string, cwd: string, guiMode: KtGuiMode = 'webview'): Promise<void> {
  if (!checkKtFile(spkFile, cwd)) return;

  const abs    = path.resolve(cwd, spkFile);
  const source = fs.readFileSync(abs, 'utf8');
  const mode   = ktMode(source, path.dirname(abs));
  if (mode === 'compose') guiMode = 'compose-native';   // #@kt jetpack → Compose nativo

  if (guiMode === 'compose-native') {
    info(`Modo: ${C.cyan}GUI (Compose Native — widgets nativos)${C.reset}`);
    const result = buildKtComposeNative(spkFile, cwd);
    if (result) ok(`Proyecto generado: ${C.bright}${result.appDir}${C.reset}`);
  } else if (mode === 'gui') {
    const modeLabel = 'WebView Android';
    info(`Modo: ${C.cyan}GUI (${modeLabel})${C.reset}`);
    const result = await buildKtGui(spkFile, cwd);
    if (result) ok(`Proyecto generado: ${C.bright}${result.appDir}${C.reset}`);
  } else {
    info(`Modo: ${C.cyan}Native (Kotlin puro)${C.reset}`);
    const result = compileKtNative(spkFile, cwd);
    if (result && !result.errors.length) {
      ok(`Generado: ${C.bright}${result.outFile}${C.reset}`);
    }
  }
}

/** spork run kt <archivo.spk>
 *  GUI    → genera + ./gradlew installDebug + adb start
 *  Native → genera + kotlinc + java -jar
 */
export async function runKtTarget(spkFile: string, cwd: string, force = false, guiMode: KtGuiMode = 'webview'): Promise<void> {
  if (!checkKtFile(spkFile, cwd, force)) return;

  const abs    = path.resolve(cwd, spkFile);
  const source = fs.readFileSync(abs, 'utf8');
  const mode   = ktMode(source, path.dirname(abs));
  if (mode === 'compose') guiMode = 'compose-native';   // #@kt jetpack → Compose nativo

  if (guiMode === 'compose-native') {
    info(`Modo: ${C.cyan}GUI (Compose Native — widgets nativos)${C.reset}`);
    const resultCN = buildKtComposeNative(spkFile, cwd);
    if (resultCN) {
      const { appDir } = resultCN;
      ensureGradleProperties(appDir);
      ensureLocalProperties(appDir);
      const serial = await ensureEmulatorRunning();
      if (!serial) {
        warn('No hay dispositivo disponible. Compilando solo el APK (sin instalar).');
      }
      info(`Compilando APK (./gradlew assembleDebug)...`);
      const t0cn = Date.now();
      const codeCN = run([gradlew(), 'assembleDebug', '--stacktrace'], appDir);
      if (codeCN !== 0) { err(`Gradle terminó con código ${codeCN}`); return; }
      if (serial) {
        const buildGradle = path.join(appDir, 'app', 'build.gradle');
        const appIdMatch  = fs.readFileSync(buildGradle, 'utf8').match(/applicationId\s*=?\s*["']([^"']+)["']/);
        const appId = appIdMatch?.[1] ?? '';
        await installAndLaunchApk(appDir, serial, appId, cwd);
      }
      exportApk(appDir, spkFile, cwd, t0cn);
    }
  } else if (mode === 'gui') {
    const modeLabel = 'WebView Android';
    info(`Modo: ${C.cyan}GUI (${modeLabel})${C.reset}`);
    await buildKtGuiMode(spkFile, cwd, /* installAndRun */ true);
  } else {
    info(`Modo: ${C.cyan}Native (Kotlin puro)${C.reset}`);
    await buildKtNativeMode(spkFile, cwd, /* runAfter */ true, force);
  }
}

/** spork compile kt <archivo.spk>
 *  GUI    → genera + ./gradlew assembleDebug (APK sin instalar)
 *  Native → genera + kotlinc (JAR sin ejecutar)
 */
export async function compileKtTarget(spkFile: string, cwd: string, guiMode: KtGuiMode = 'webview'): Promise<void> {
  if (!checkKtFile(spkFile, cwd)) return;

  const abs    = path.resolve(cwd, spkFile);
  const source = fs.readFileSync(abs, 'utf8');
  const mode   = ktMode(source, path.dirname(abs));
  if (mode === 'compose') guiMode = 'compose-native';   // #@kt jetpack → Compose nativo

  if (guiMode === 'compose-native') {
    info(`Modo: ${C.cyan}GUI (Compose Native — widgets nativos)${C.reset}`);
    const result = buildKtComposeNative(spkFile, cwd);
    if (result) {
      const { appDir } = result;
      ensureGradleProperties(appDir);
      ensureLocalProperties(appDir);
      info(`Compilando APK (./gradlew assembleDebug)...`);
      const t0n = Date.now();
      const code = run([gradlew(), 'assembleDebug', '--stacktrace'], appDir);
      if (code !== 0) { err(`Gradle terminó con código ${code}`); return; }
      exportApk(appDir, spkFile, cwd, t0n);
    }
  } else if (mode === 'gui') {
    const modeLabel = 'WebView Android';
    info(`Modo: ${C.cyan}GUI (${modeLabel})${C.reset}`);
    await buildKtGuiMode(spkFile, cwd, /* installAndRun */ false);
  } else {
    info(`Modo: ${C.cyan}Native (Kotlin puro)${C.reset}`);
    // Para compile native: generar .kt + invocar kotlinc pero no ejecutar
    const t0 = Date.now();
    const result = compileKtNative(spkFile, cwd);
    if (!result) return;
    const { outFile: ktFile, errors } = result;
    // Mismo caso que en buildKtNativeMode: compileKtNative ya imprimió
    // errors/warnings por su cuenta — no volver a hacerlo aquí.
    if (errors.length) return;
    ok(`Generado: ${C.bright}${path.basename(ktFile)}${C.reset}`);

    const kotlinc  = findKotlinc();
    if (!commandAvailable(kotlinc)) {
      err(`kotlinc no encontrado (${kotlinc}).`);
      info(`Instala el compilador de Kotlin o define KOTLIN_HOME → bin/kotlinc.`);
      return;
    }
    const baseName = path.basename(ktFile, '.kt');
    const jarFile  = path.join(path.dirname(ktFile), `${baseName}.jar`);
    info(`Compilando JAR (kotlinc)...`);
    const code = run([kotlinc, ktFile, '-include-runtime', '-d', jarFile], path.dirname(ktFile));
    if (code !== 0) {
      err(`kotlinc terminó con código ${code}`);
      return;
    }
    ok(`JAR: ${C.bright}${path.basename(jarFile)}${C.reset} (${Math.round((Date.now() - t0) / 100) / 10}s)`);
    const size = (fs.statSync(jarFile).size / 1024).toFixed(0);
    info(`Tamaño: ${size} KB`);
  }
}
