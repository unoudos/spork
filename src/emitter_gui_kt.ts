// emitter_gui_kt.ts — Compila Spork GUI a un proyecto Android nativo
// (WebView puro, sin Capacitor ni ninguna capa de framework).
//
// Arquitectura:
//   MainActivity.kt levanta un WebView que carga el HTML generado por Spork
//   desde assets/index.html. Las funciones que necesitan acceso nativo se
//   exponen via addJavascriptInterface():
//
//   - SporkBridge: expone http_get(url) síncronamente al JS del WebView.
//     El JS del prelude de Spork ya define http_get() como fetch() — aquí
//     se sobreescribe con una llamada al bridge nativo que hace OkHttp
//     en un thread separado y devuelve el resultado al JS.
//
//   - Cada bloque kotlin{} del .spk se compila a una clase Kotlin con
//     métodos @JavascriptInterface, registrada como interfaz adicional.
//
// Activa este modo cuando el .spk tiene import "gui" (con o sin #@kt), o
// #@kt con import "gui" — ver hasKtHeader()/ktMode() en './emitter_kt'.
// Para .spk con #@kt SIN import "gui" (Kotlin puro, sin WebView), ver
// compileKtNative() en './emitter_kt'.
//
// Ventajas vs Capacitor:
//   - Sin dependencias npm (ni @capacitor/*, ni bun install de 400 paquetes).
//   - Sin timing issues del bridge Capacitor — addJavascriptInterface está
//     listo antes de que el WebView cargue la primera línea de JS.
//   - Build Gradle más simple y rápido (solo el SDK de Android, OkHttp, y
//     el propio código Kotlin del proyecto).
//   - Sin overhead de Cordova plugins, sin capacitor-assets, sin cap sync.
//
// Limitaciones vs Capacitor:
//   - Sin plugins de Capacitor (cámara, GPS, etc.) — para esos casos el
//     usuario debe escribir kotlin{} directamente.
//   - Sin soporte iOS — este target es solo Android. Para iOS sigue siendo
//     necesario Capacitor (o un target Swift futuro).
//
// Uso en spork_kt.ts:
//   import { buildKtGui } from './emitter_gui_kt';
//   import { compileKtNative, hasKtHeader, isKtSpk } from './emitter_kt';
// ─────────────────────────────────────────────────────────────────────────────

import { isVisual, parseMeta, chartOffline } from './core/emitter_web';
import { compileVisual, ensureWasmPkg, copyWasmPkgTo } from './spork';

// bun{} / python{} detectados en el .spk (el target kt no los soporta)
type Runtime = 'bun' | 'python';
interface BackendFunc { name: string; runtime: Runtime }
import { hasKtHeader } from './emitter_kt';
import { tokenize } from './core/lexer';
import * as path from 'node:path';
import * as fs   from 'node:fs';
import { KT_PLUGINS } from './kt_plugins';
import { iconosAndroid } from './png_icon';

/** Copia a assets/ (junto a index.html) los ficheros que el código menciona con ruta relativa — "world.png", "img/a.gif", "sonido.mp3"…
 *  (se busca junto al .spk y en su assets/) y el contenido de la carpeta assets/ del proyecto, por si las rutas se construyen al ejecutar. Devuelve cuántos copió. */
function copyProjectAssets(spkDir: string, text: string, assetsDir: string): number {
  const MEDIA = /\.(png|jpe?g|gif|webp|svg|ico|bmp|avif|mp3|wav|ogg|m4a|mp4|webm|json|txt|csv|ttf|otf|woff2?|glb|gltf|obj|wasm)$/i;
  const root = path.resolve(spkDir) + path.sep;
  const done = new Set<string>();
  const put = (src: string, rel: string) => {
    const dst = path.join(assetsDir, rel);
    if (done.has(rel) || fs.existsSync(dst)) return;                      // no pisa index.html ni los scripts ya escritos
    fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); done.add(rel);
  };
  for (const m of text.matchAll(/["'`]([^"'`\s\\]+\.[A-Za-z0-9]{2,5})["'`]/g)) {
    const rel = m[1].replace(/^\.\//, '');
    if (!MEDIA.test(rel) || /^([a-z][a-z0-9+.-]*:|\/\/|\/|[A-Za-z]:)/i.test(rel) || rel.split(/[\\/]/).includes('..')) continue;
    for (const base of [spkDir, path.join(spkDir, 'assets')]) {
      const p = path.resolve(base, rel);
      if (p.startsWith(root) && fs.existsSync(p) && fs.statSync(p).isFile()) { put(p, rel); break; }
    }
  }
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      if (e.isDirectory()) walk(path.join(dir, e.name), path.posix.join(rel, e.name));
      else if (e.isFile()) put(path.join(dir, e.name), path.posix.join(rel, e.name));
    }
  };
  const ad = path.join(spkDir, 'assets');
  if (fs.existsSync(ad) && fs.statSync(ad).isDirectory()) walk(ad, '');
  return done.size;
}

/** icono de la app: @icon, archivo.png/.ico, icon.png/.ico, favicon.png/.ico (junto al .spk) */
function findIcon(spkFile: string, cwd: string, metaIcon: string): string | null {
  const abs = path.resolve(cwd, spkFile), dir = path.dirname(abs), base = path.basename(abs).replace(/\.spk$/, '');
  for (const n of [metaIcon, `${base}.png`, `${base}.ico`, 'icon.png', 'icon.ico', 'favicon.png', 'favicon.ico'].filter(Boolean)) {
    const p = path.resolve(dir, n); if (fs.existsSync(p)) return p;
  }
  return null;
}

// ── Colores CLI ───────────────────────────────────────────────────────────────

const C = {
  reset: '\x1b[0m', bright: '\x1b[1m',
  green: '\x1b[32m', red: '\x1b[31m',
  yellow: '\x1b[33m', cyan: '\x1b[36m', gray: '\x1b[90m',
};
const ok   = (m: string) => process.stdout.write(`${C.green}✔${C.reset} ${m}\n`);
const err  = (m: string) => process.stdout.write(`${C.red}✘${C.reset} ${m}\n`);
const warn = (m: string) => process.stdout.write(`${C.yellow}⚠${C.reset} ${m}\n`);
const info = (m: string) => process.stdout.write(`${C.cyan}ℹ${C.reset} ${m}\n`);

export type KtGuiMode = 'webview' | 'compose-native';

export interface MobileCompatResult {
  compatible: boolean;
  reason?:    string;
}

export function checkMobileCompat(funcs: BackendFunc[]): MobileCompatResult {
  if (funcs.length === 0) return { compatible: true };
  const runtimes = [...new Set(funcs.map(f => f.runtime))] as Runtime[];
  const summary  = funcs.map(f => `${f.name}(${f.runtime})`).join(', ');
  return {
    compatible: false,
    reason:
      `El target kt no soporta bloques ${runtimes.join('/')}{}. ` +
      `Funciones detectadas: ${summary}. Usa kotlin{} para código nativo.`,
  };
}

// ── KotlinBridgeBlock — bloque kotlin{} como JavascriptInterface ──────────────

export interface KotlinBridgeBlock {
  name:    string;
  code:    string;
  imports: string[];
  /** permisos de manifest pedidos con "// @permission android.permission.X" dentro del bloque */
  permissions?: string[];
  /** XML extra dentro de <application> (providers, receivers…) */
  manifestApp?: string;
  /** ficheros de recursos: ruta relativa a app/src/main/res → contenido */
  resFiles?: Record<string, string>;
  /** clases Kotlin adicionales (fichero completo; usar __PKG__ como nombre del paquete) */
  extraKt?: { name: string; code: string }[];
}

// ── Plugins integrados: API de Capacitor sobre Kotlin nativo ──────────────────
// import "spk.haptics" (o el alias "capacitor.haptics"): aquí se genera la clase Kotlin
// (JavascriptInterface), el permiso del manifest y un shim JS que define window.spk.<plugin>
// con la misma API que Capacitor (impact, notification, vibrate...).

interface BuiltinPlugin { bridge: KotlinBridgeBlock; shim: string }

const HAPTICS_KT = [
  '@JavascriptInterface',
  'fun impact(style: String): String = when (style) {',
  '  "LIGHT" -> buzz(15L, 60)',
  '  "MEDIUM" -> buzz(30L, 120)',
  '  else -> buzz(50L, 255)',
  '}',
  '',
  '@JavascriptInterface',
  'fun notification(type: String): String = when (type) {',
  '  "SUCCESS" -> wave(longArrayOf(0, 20, 60, 30))',
  '  "WARNING" -> wave(longArrayOf(0, 30, 80, 30, 80, 30))',
  '  else -> wave(longArrayOf(0, 50, 50, 50, 50, 80))',
  '}',
  '',
  '@JavascriptInterface',
  'fun vibrate(ms: String): String = buzz(ms.toLongOrNull() ?: 300L, VibrationEffect.DEFAULT_AMPLITUDE)',
  '',
  '@JavascriptInterface',
  'fun selectionChanged(): String = buzz(10L, 80)',
  '',
  'private fun vib(): Vibrator =',
  '  if (Build.VERSION.SDK_INT >= 31)',
  '    (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator',
  '  else',
  '    @Suppress("DEPRECATION") (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)',
  '',
  'private fun buzz(ms: Long, amp: Int): String {',
  '  return try {',
  '    vib().vibrate(VibrationEffect.createOneShot(ms, amp))',
  '    "ok"',
  '  } catch (e: Exception) {',
  '    "__ERR__:" + e.message',
  '  }',
  '}',
  '',
  'private fun wave(pattern: LongArray): String {',
  '  return try {',
  '    vib().vibrate(VibrationEffect.createWaveform(pattern, -1))',
  '    "ok"',
  '  } catch (e: Exception) {',
  '    "__ERR__:" + e.message',
  '  }',
  '}',
].join('\n');

const HAPTICS_SHIM = `(function(){
  function call(fn, arg) {
    return new Promise(function(resolve, reject) {
      try {
        var r = window.SporkHaptics[fn](arg === undefined ? '' : String(arg));
        if (typeof r === 'string' && r.indexOf('__ERR__:') === 0) reject(new Error(r.substring(8))); else resolve();
      } catch (e) { reject(e); }
    });
  }
  // El compilador traduce capacitor.haptics.x(...) a Capacitor.Plugins.Haptics.x(...)
  var Cap = window.Capacitor = window.Capacitor || {};
  Cap.Plugins = Cap.Plugins || {};
  Cap.Plugins.Haptics = {
    impact:           function(o) { return call('impact', String((o && o.style) || 'MEDIUM').toUpperCase()); },
    notification:     function(o) { return call('notification', String((o && o.type) || 'SUCCESS').toUpperCase()); },
    vibrate:          function(o) { return call('vibrate', (o && o.duration) || 300); },
    selectionStart:   function() { return Promise.resolve(); },
    selectionChanged: function() { return call('selectionChanged'); },
    selectionEnd:     function() { return Promise.resolve(); }
  };
  (window.capacitor = window.capacitor || {}).haptics = Cap.Plugins.Haptics;
  (window.spk = window.spk || {}).haptics = Cap.Plugins.Haptics;
})();`;

const HAPTICS_PLUGIN: BuiltinPlugin = {
  bridge: {
    name: 'SporkHaptics',
    code: HAPTICS_KT,
    imports: ['import android.os.Build', 'import android.os.VibrationEffect', 'import android.os.Vibrator', 'import android.os.VibratorManager'],
    permissions: ['android.permission.VIBRATE'],
  },
  shim: HAPTICS_SHIM,
};

// spk.* es el nombre propio del target kt; capacitor.* se mantiene como alias por compatibilidad.
const BUILTIN_PLUGINS: Record<string, BuiltinPlugin> = {
  'spk.haptics':       HAPTICS_PLUGIN,
  'capacitor.haptics': HAPTICS_PLUGIN,
};
// Resto de plugins (device, share, clipboard, preferences, network, browser, toast, dialog,
// app, keyboard, statusbar, filesystem): ver kt_plugins.ts
for (const [key, pl] of Object.entries(KT_PLUGINS)) {
  BUILTIN_PLUGINS['spk.' + key] = pl;
  BUILTIN_PLUGINS['capacitor.' + key] = pl;
}

/** imports spk.* / capacitor.* del .spk → bridges Kotlin + shims JS. Los que no existen aquí avisan. */
function builtinPluginsFor(source: string): { bridges: KotlinBridgeBlock[]; shims: string[]; unknown: string[] } {
  const bridges: KotlinBridgeBlock[] = [], shims: string[] = [], unknown: string[] = [];
  const re = /^\s*import\s+["']((?:spk|capacitor)\.[\w.]+)["']/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const pl = BUILTIN_PLUGINS[m[1]];
    if (pl) { bridges.push(pl.bridge); shims.push(pl.shim); } else unknown.push(m[1]);
  }
  return { bridges, shims, unknown };
}

export function extractKotlinBridges(source: string, errors: string[]): KotlinBridgeBlock[] {
  const toks = tokenize(source);
  const bridges: KotlinBridgeBlock[] = [];
  for (const tok of toks) {
    if (tok.type !== 'RAW_KOTLIN') continue;
    const raw   = (tok.value ?? '');
    const lines = raw.split('\n');
    let name = '';
    let bodyStart = 0;
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed === '') continue;
      const m = trimmed.match(/^\/\/\s*@plugin\s+([A-Za-z_][\w]*)/);
      if (m) { name = m[1]; bodyStart = i + 1; }
      break;
    }
    if (!name) {
      errors.push(
        `kotlin{} en línea ${tok.line}: falta "// @plugin NombrePlugin" — ` +
        `sin nombre no se puede generar la clase ni registrarla como JavascriptInterface.`
      );
      continue;
    }
    // Hoist: separar import lines del body del bridge
    const permRe = /^\s*\/\/\s*@permission\s+([\w.]+)/;
    const bridgePerms = lines.slice(bodyStart).map(l => l.match(permRe)?.[1]).filter(Boolean) as string[];
    const bridgeLines = lines.slice(bodyStart).filter(l => !permRe.test(l));
    const bridgeImports = bridgeLines.filter(l => /^\s*import\s+/.test(l)).map(l => l.trim());
    const bridgeBody = bridgeLines.filter(l => !/^\s*import\s+/.test(l)).join('\n').trim();
    bridges.push({ name, code: bridgeBody, imports: bridgeImports, permissions: bridgePerms });
  }
  return bridges;
}

function setupKtProject(spkFile: string, cwd: string): {
  appDir: string; assetsDir: string; javaBaseDir: string;
} {
  const spkDir    = path.dirname(path.resolve(cwd, spkFile));
  const appDir    = path.join(spkDir, 'kt_app');
  const assetsDir = path.join(appDir, 'app', 'src', 'main', 'assets');
  const javaBaseDir = path.join(appDir, 'app', 'src', 'main', 'java');
  // Limpia los fuentes de un .spk anterior en esta misma carpeta (otro paquete): si no, Gradle los compila también.
  fs.rmSync(javaBaseDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(javaBaseDir, { recursive: true });
  return { appDir, assetsDir, javaBaseDir };
}

export function writeGradleWrapper(appDir: string): void {
  const wrapperDir = path.join(appDir, 'gradle', 'wrapper');
  fs.mkdirSync(wrapperDir, { recursive: true });

  fs.writeFileSync(path.join(wrapperDir, 'gradle-wrapper.properties'), [
    'distributionBase=GRADLE_USER_HOME',
    'distributionPath=wrapper/dists',
    'distributionUrl=https\\://services.gradle.org/distributions/gradle-8.7-bin.zip',
    'networkTimeout=10000',
    'validateDistributionUrl=true',
    'zipStoreBase=GRADLE_USER_HOME',
    'zipStorePath=wrapper/dists',
  ].join('\n') + '\n', 'utf8');

  fs.writeFileSync(path.join(appDir, 'gradlew'), `#!/bin/sh\nexec gradle "$@"\n`, 'utf8');
  try { fs.chmodSync(path.join(appDir, 'gradlew'), 0o755); } catch {}
  fs.writeFileSync(path.join(appDir, 'gradlew.bat'), `@rem Spork-generated Gradle wrapper\n@gradle %*\n`, 'utf8');
}

export function writeGradleFiles(appDir: string, appId: string, appName: string, extraDeps: string[] = []): void {
  fs.writeFileSync(path.join(appDir, 'gradle.properties'), [
    'android.useAndroidX = true',
    'org.gradle.jvmargs = -Xmx2048M -Dfile.encoding=UTF-8',
  ].join('\n') + '\n', 'utf8');

  fs.writeFileSync(path.join(appDir, 'settings.gradle'), `
pluginManagement {
  repositories {
    google()
    mavenCentral()
    gradlePluginPortal()
  }
}
dependencyResolutionManagement {
  repositories {
    google()
    mavenCentral()
  }
}
rootProject.name = "${(appName.replace(/"/g, '').replace(/^\.+|\.+$/g, '') || 'app')}"
include ':app'
`.trimStart(), 'utf8');

  // AGP 9: Kotlin viene integrado (sin plugin org.jetbrains.kotlin.android ni classpath de KGP).
  fs.writeFileSync(path.join(appDir, 'build.gradle'), `
buildscript {
  repositories { google(); mavenCentral() }
  dependencies {
    classpath("com.android.tools.build:gradle:9.4.0")
  }
}
`.trimStart(), 'utf8');

  const pkgPath = appId.replace(/[^a-zA-Z0-9_.]/g, '').toLowerCase();
  fs.writeFileSync(path.join(appDir, 'app', 'build.gradle'), `
plugins {
  id("com.android.application")
}

android {
  namespace = "${pkgPath}"
  compileSdk = 36
  defaultConfig {
    applicationId = "${pkgPath}"
    minSdk = 24
    targetSdk = 34
    versionCode = 1
    versionName = "1.0"
  }
  buildTypes {
    release {
      minifyEnabled = false
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
}

dependencies {
  implementation("androidx.appcompat:appcompat:1.6.1")
  implementation("androidx.webkit:webkit:1.12.0")
  implementation("com.squareup.okhttp3:okhttp:4.12.0")
${extraDeps.length ? extraDeps.map(d => `  implementation("${d}")`).join('\n') + '\n' : ''}
}
`.trimStart(), 'utf8');

  const proguardDir = path.join(appDir, 'app');
  fs.mkdirSync(proguardDir, { recursive: true });
  if (!fs.existsSync(path.join(proguardDir, 'proguard-rules.pro'))) {
    fs.writeFileSync(path.join(proguardDir, 'proguard-rules.pro'), '# Spork kt target\n', 'utf8');
  }
}

function writeManifest(
  appDir: string,
  appId: string,
  appName: string,
  usesCleartextTraffic: boolean,
  extraPermissions: string[] = [],
  appXml: string = '',
  hasIcon: boolean = false,
): void {
  const pkgPath = appId.replace(/[^a-zA-Z0-9_.]/g, '').toLowerCase();
  const permLines = [...new Set(extraPermissions)].map(p => `\n  <uses-permission android:name="${p}"/>`).join('');
  const dir = path.join(appDir, 'app', 'src', 'main');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'AndroidManifest.xml'), `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET"/>${permLines}
  <application
    android:allowBackup="true"${hasIcon ? '\n    android:icon="@mipmap/ic_launcher"\n    android:roundIcon="@mipmap/ic_launcher"' : ''}
    android:label="${appName.replace(/"/g, '')}"
    android:theme="@style/Theme.AppCompat.NoActionBar"${usesCleartextTraffic ? '\n    android:usesCleartextTraffic="true"' : ''}>
    <activity
      android:name=".MainActivity"
      android:exported="true"
      android:hardwareAccelerated="true"
      android:configChanges="orientation|screenSize|keyboard|keyboardHidden">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
    </activity>${appXml ? '\n' + appXml : ''}
  </application>
</manifest>
`, 'utf8');
}

function writeResources(appDir: string): void {
  const valDir = path.join(appDir, 'app', 'src', 'main', 'res', 'values');
  fs.mkdirSync(valDir, { recursive: true });
  fs.writeFileSync(path.join(valDir, 'styles.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <style name="AppTheme" parent="Theme.AppCompat.NoActionBar"/>
</resources>
`, 'utf8');
}

/** Cámara/micrófono/GPS que necesita la página: se deduce de `getUserMedia({ video / audio })` o `navigator.geolocation` en el HTML final, o se pide con `# @permission camera|microphone|location|android.permission.X`. */
function detectWebMedia(source: string, html: string): { camera: boolean; mic: boolean; geo: boolean; extra: string[] } {
  let camera = false, mic = false, geo = false;
  const extra: string[] = [];
  for (const m of source.matchAll(/^[ \t]*#[ \t]*@permission[ \t]+(\S+)/gm)) {
    const raw = m[1].replace(/^["']|["']$/g, '');
    const low = raw.toLowerCase();
    if (low === 'camera') camera = true;
    else if (low === 'microphone' || low === 'mic') mic = true;
    else if (low === 'location' || low === 'gps' || low === 'geolocation') geo = true;
    else if (/^android\.permission\.[A-Za-z_]+$/.test(raw)) extra.push(raw);
  }
  if (/getUserMedia\s*\(/.test(html)) {
    const wantsAudio = /\baudio\s*:\s*(true|\{)/.test(html);
    const wantsVideo = /\bvideo\s*:\s*(true|\{)/.test(html);
    if (wantsVideo || !wantsAudio) camera = true;
    if (wantsAudio) mic = true;
  }
  if (/navigator\s*\.\s*geolocation/.test(html)) geo = true;   // navigator.geolocation.getCurrentPosition / watchPosition
  return { camera, mic, geo, extra };
}

function writeMainActivity(
  javaDir: string,
  pkgPath: string,
  bridgeNames: string[],
  media: { camera: boolean; mic: boolean; geo: boolean } = { camera: false, mic: false, geo: false },
): void {
  fs.mkdirSync(javaDir, { recursive: true });
  const wantsMedia = media.camera || media.mic;     // getUserMedia
  const wantsChrome = wantsMedia || media.geo;      // hace falta un WebChromeClient
  const bridgeRegistrations = bridgeNames
    .map(name => `        webView.addJavascriptInterface(${name}(this), "${name}")`)
    .join('\n');

  fs.writeFileSync(path.join(javaDir, 'MainActivity.kt'), `package ${pkgPath}

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebChromeClient
import android.webkit.PermissionRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebSettings
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewAssetLoader.AssetsPathHandler

// Generado por Spork (target kt) — no editar a mano.
class MainActivity : AppCompatActivity() {

  private lateinit var webView: WebView

  // Proxy HTTP sin CORS (igual que el /proxy?url= de spkui): la página pide https://appassets.androidplatform.net/proxy?url=<URL codificada>
  // y aquí se descarga con OkHttp. shouldInterceptRequest corre en hilos del WebView, así que varias peticiones salen en paralelo.
  private val proxyClient = okhttp3.OkHttpClient()
${wantsChrome ? '  private var mediaReq = 0\n' : ''}
  private fun proxyResponse(request: WebResourceRequest): WebResourceResponse? {
    val u = request.url
    if (u.host != "appassets.androidplatform.net" || u.path != "/proxy") return null
    val cors = "Access-Control-Allow-Origin"
    fun fail(code: Int, reason: String, msg: String) = WebResourceResponse(
      "text/plain", "utf-8", code, reason, mapOf(cors to "*"), java.io.ByteArrayInputStream(msg.toByteArray())
    )
    val target = u.getQueryParameter("url") ?: return fail(400, "Bad Request", "missing url")
    return try {
      val resp = proxyClient.newCall(
        okhttp3.Request.Builder().url(target).header("User-Agent", "spork/1.0").build()
      ).execute()
      val ct = resp.header("Content-Type") ?: "application/octet-stream"
      val mime = ct.substringBefore(';').trim()
      val charset = Regex("charset=([^;]+)", RegexOption.IGNORE_CASE).find(ct)?.groupValues?.get(1)?.trim()?.trim('"')
      val code = if (resp.code in 200..299 || resp.code in 400..599) resp.code else 502
      WebResourceResponse(
        mime, charset, code, resp.message.ifBlank { "OK" },
        mapOf("Content-Type" to ct, cors to "*"),
        resp.body?.byteStream() ?: java.io.ByteArrayInputStream(ByteArray(0))
      )
    } catch (e: Exception) {
      fail(502, "Bad Gateway", "proxy error: \${e.message}")
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    webView = WebView(this)
    setContentView(webView)

    webView.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      cacheMode = WebSettings.LOAD_NO_CACHE
      mediaPlaybackRequiresUserGesture = false   // audio/vídeo con autoplay sin tocar la pantalla antes
    }

    val assetLoader = WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", AssetsPathHandler(this))
      .build()

    webView.addJavascriptInterface(SporkBridge(this), "SporkBridge")
${wantsChrome ? `
    // Permisos que pide la página (getUserMedia / navigator.geolocation): el WebView avisa a la app; aquí se pide el permiso de Android y se concede a la página.
    webView.webChromeClient = object : WebChromeClient() {
${wantsMedia ? `      override fun onPermissionRequest(request: PermissionRequest) {
        runOnUiThread {
          if (request.origin.host != "appassets.androidplatform.net") { request.deny(); return@runOnUiThread }
          val wanted = request.resources.filter {
            it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
          }.toTypedArray()
          if (wanted.isEmpty()) { request.deny(); return@runOnUiThread }
          val needed = ArrayList<String>()
          for (r in wanted) {
            if (r == PermissionRequest.RESOURCE_VIDEO_CAPTURE) needed.add(android.Manifest.permission.CAMERA)
            if (r == PermissionRequest.RESOURCE_AUDIO_CAPTURE) needed.add(android.Manifest.permission.RECORD_AUDIO)
          }
          val missing = needed.filter {
            androidx.core.content.ContextCompat.checkSelfPermission(this@MainActivity, it) != android.content.pm.PackageManager.PERMISSION_GRANTED
          }
          if (missing.isEmpty()) { request.grant(wanted); return@runOnUiThread }
          val code = 7401 + (mediaReq++ % 50)
          SporkHost.permCallbacks[code] = { ok -> if (ok) { request.grant(wanted) } else { request.deny() } }
          androidx.core.app.ActivityCompat.requestPermissions(this@MainActivity, missing.toTypedArray(), code)
        }
      }
` : ''}${media.geo ? `      override fun onGeolocationPermissionsShowPrompt(origin: String, callback: android.webkit.GeolocationPermissions.Callback) {
        runOnUiThread {
          if (!origin.contains("appassets.androidplatform.net")) { callback.invoke(origin, false, false); return@runOnUiThread }
          fun located(): Boolean =
            androidx.core.content.ContextCompat.checkSelfPermission(this@MainActivity, android.Manifest.permission.ACCESS_FINE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED ||
            androidx.core.content.ContextCompat.checkSelfPermission(this@MainActivity, android.Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED
          if (located()) { callback.invoke(origin, true, false); return@runOnUiThread }
          val code = 7401 + (mediaReq++ % 50)
          // Android 12+: el usuario puede dar solo la ubicación aproximada; basta con cualquiera de las dos.
          SporkHost.permCallbacks[code] = { _ -> callback.invoke(origin, located(), false) }
          androidx.core.app.ActivityCompat.requestPermissions(this@MainActivity,
            arrayOf(android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION), code)
        }
      }
` : ''}    }
` : ''}
${bridgeRegistrations}

    webView.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(
        view: WebView,
        request: WebResourceRequest
      ): WebResourceResponse? {
        return proxyResponse(request) ?: assetLoader.shouldInterceptRequest(request.url)
      }

      override fun onPageFinished(view: WebView, url: String) {
        webView.evaluateJavascript("""
          (function() {
            window.http_get = function(url) {
              return new Promise(function(resolve, reject) {
                try {
                  var result = window.SporkBridge.httpGet(url);
                  if (result.startsWith('__ERR__:')) {
                    reject(new Error(result.substring(8)));
                  } else {
                    resolve(result);
                  }
                } catch(e) {
                  reject(e);
                }
              });
            };
            window.http_post = function(url, body, contentType) {
              return new Promise(function(resolve, reject) {
                try {
                  var ct = contentType || 'application/json';
                  var result = window.SporkBridge.httpPost(url, body || '', ct);
                  if (result.startsWith('__ERR__:')) {
                    reject(new Error(result.substring(8)));
                  } else {
                    resolve(result);
                  }
                } catch(e) {
                  reject(e);
                }
              });
            };
          })();
        """.trimIndent(), null)
      }
    }

    webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")
  }

  override fun onBackPressed() {
    if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
  }

  // Los plugins nativos (spk.camera, spk.geolocation…) registran aquí sus callbacks.
  @Deprecated("Deprecated in Java")
  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    SporkHost.permCallbacks.remove(requestCode)?.invoke(grantResults.isNotEmpty() && grantResults.all { it == android.content.pm.PackageManager.PERMISSION_GRANTED })
  }

  @Deprecated("Deprecated in Java")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: android.content.Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    SporkHost.resultCallbacks.remove(requestCode)?.invoke(resultCode, data)
  }
}
`, 'utf8');
}


function writeSporkHost(javaDir: string, pkgPath: string): void {
  fs.writeFileSync(path.join(javaDir, 'SporkHost.kt'), `package ${pkgPath}

import android.app.Activity
import android.content.Context
import android.webkit.WebView
import org.json.JSONObject

// Generado por Spork (target kt) — utilidades compartidas por los plugins nativos spk.*
object SporkHost {
  val permCallbacks = HashMap<Int, (Boolean) -> Unit>()
  val resultCallbacks = HashMap<Int, (Int, android.content.Intent?) -> Unit>()

  fun web(context: Context): WebView? {
    val act = context as? Activity ?: return null
    val root = act.findViewById<android.view.ViewGroup>(android.R.id.content)
    return root.getChildAt(0) as? WebView
  }

  /** Resuelve la promesa pendiente id en el JS (window.__spkResolve). */
  fun resolve(context: Context, id: String, json: String) {
    val w = web(context) ?: return
    w.post {
      w.evaluateJavascript("window.__spkResolve(" + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")", null)
    }
  }

  /** Envía un evento continuo al JS (window.__spkEmit): sensores, posición… */
  fun emit(context: Context, id: String, json: String) {
    val w = web(context) ?: return
    w.post {
      w.evaluateJavascript("window.__spkEmit(" + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")", null)
    }
  }
}
`, 'utf8');
}

function writeSporkBridge(javaDir: string, pkgPath: string): void {
  fs.writeFileSync(path.join(javaDir, 'SporkBridge.kt'), `package ${pkgPath}

import android.content.Context
import android.webkit.JavascriptInterface
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class SporkBridge(private val context: Context) {

  private val client = OkHttpClient()

  @JavascriptInterface
  fun httpGet(url: String): String {
    return try {
      val request = Request.Builder().url(url).build()
      val response = client.newCall(request).execute()
      val body = response.body?.string() ?: ""
      if (!response.isSuccessful) "__ERR__:HTTP \${response.code}: \$url"
      else body
    } catch (e: Exception) {
      "__ERR__:\${e.message}"
    }
  }

  @JavascriptInterface
  fun httpPost(url: String, body: String, contentType: String): String {
    return try {
      val mediaType = contentType.toMediaType()
      val requestBody = body.toRequestBody(mediaType)
      val request = Request.Builder().url(url).post(requestBody).build()
      val response = client.newCall(request).execute()
      val respBody = response.body?.string() ?: ""
      if (!response.isSuccessful) "__ERR__:HTTP \${response.code}: \$url"
      else respBody
    } catch (e: Exception) {
      "__ERR__:\${e.message}"
    }
  }
}
`, 'utf8');
}

function writeKotlinBridgeClass(
  javaDir: string,
  pkgPath: string,
  bridge: KotlinBridgeBlock,
): void {
  const extraImports = bridge.imports.length ? '\n' + bridge.imports.join('\n') : '';
  const kt = `package ${pkgPath}

import android.content.Context
import android.webkit.JavascriptInterface
${extraImports}
class ${bridge.name}(private val context: Context) {
${bridge.code.split('\n').map(l => l ? '  ' + l : l).join('\n')}
}
`;
  fs.writeFileSync(path.join(javaDir, `${bridge.name}.kt`), kt, 'utf8');
}

export interface CompileKtResult {
  appDir:     string;
  indexHtml?: string;
  ktFile?:    string;
  hasIcon:    boolean;
  errors:     string[];
  warnings:   string[];
}

export async function buildKtGui(
  spkFile: string,
  cwd:     string,
): Promise<CompileKtResult | null> {
  const absSpk = path.resolve(cwd, spkFile);
  if (!fs.existsSync(absSpk)) { err(`No encontrado: ${absSpk}`); return null; }

  const source = fs.readFileSync(absSpk, 'utf8');
  if (!isVisual(source) && !hasKtHeader(source)) {
    err(`'${path.basename(spkFile)}' no es una app visual (app / page) ni tiene #@kt`);
    return null;
  }

  const modeLabel = 'WebView + OkHttp';
  info(`Compilando ${C.bright}${path.basename(spkFile)}${C.reset} → Android kt (${modeLabel})...`);
  const t0 = Date.now();

  const meta        = parseMeta(source, path.basename(absSpk, path.extname(absSpk)));
  const funcs: BackendFunc[] = [...new Set([...source.replace(/^\s*#.*$/gm, '').matchAll(/\b(bun|python)\s*(?:\([^)]*\))?\s*\{/g)].map(m => m[1] as Runtime))]
    .map(runtime => ({ name: runtime + '{}', runtime }));
  const spkDir      = path.dirname(absSpk);

  const compat = checkMobileCompat(funcs);
  if (!compat.compatible) { err(compat.reason!); return null; }

  const bridgeErrors: string[] = [];
  const bridges = extractKotlinBridges(source, bridgeErrors);
  if (bridgeErrors.length) { bridgeErrors.forEach(e => err(e)); return null; }
  const builtin = builtinPluginsFor(source);
  for (const b of builtin.bridges) if (!bridges.some(x => x.name === b.name)) bridges.push(b);
  builtin.unknown.forEach(u => warn(`import "${u}": no hay versión nativa en el target kt (disponibles: ${Object.keys(BUILTIN_PLUGINS).filter(k => k.startsWith('spk.')).join(', ')}) — escribe un bloque kotlin{} con "// @plugin" o usa el target capacitor.`));
  if (bridges.length) {
    info(`Plugins Kotlin: ${C.cyan}${bridges.map(b => b.name).join(', ')}${C.reset}`);
    for (const b of bridges) {
      if (b.code && !b.code.includes('@JavascriptInterface')) {
        warn(`kotlin{} ${b.name}: ningún método tiene @JavascriptInterface — el JS no podrá llamarlos.`);
      }
    }
  }

  // wasm{} propio: compilar con wasm-pack si hace falta (el pkg se copia a assets/ del APK más abajo)
  if (!await ensureWasmPkg(absSpk, source)) return null;
  const htmlResult = await compileVisual(absSpk, source, { assetsPrefix: '' });

  htmlResult.errors.forEach(e => err(e));
  // aviso del emisor web que en el target kt no aplica (aquí kotlin{} SÍ se compila)
  htmlResult.warnings.filter(w => !/kotlin\{\} solo tiene efecto/.test(w)).forEach(w => warn(w));
  if (htmlResult.errors.length) return null;

  let finalHtml = htmlResult.html;
  const media = detectWebMedia(source, htmlResult.html);
  const mediaPerms = [...(media.camera ? ['android.permission.CAMERA'] : []), ...(media.mic ? ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS'] : []),
    ...(media.geo ? ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION'] : []), ...media.extra];
  if (media.camera || media.mic || media.geo) info(`Cámara/micrófono/GPS en la página: permisos ${mediaPerms.map(p => p.replace('android.permission.', '')).join(', ')} + WebChromeClient`);

  if (bridges.length) {
    const wrappers = bridges.map(b =>
      `// ${b.name} disponible como window.${b.name} via JavascriptInterface`
    ).join('\n');
    finalHtml = finalHtml.replace('</head>', `<script>\n${wrappers}\n</script>\n</head>`);
  }
  if (builtin.shims.length) {
    finalHtml = finalHtml.replace('</head>', `<script>\n${builtin.shims.join('\n')}\n</script>\n</head>`);
  }

  const { appDir, assetsDir, javaBaseDir } = setupKtProject(spkFile, cwd);
  const appId   = `com.spork.${path.basename(absSpk, path.extname(absSpk)).replace(/[^a-zA-Z0-9_]/g, '').toLowerCase()}`;
  const pkgPath = appId.replace(/[^a-zA-Z0-9_.]/g, '').toLowerCase();
  const javaDir = path.join(javaBaseDir, ...pkgPath.split('.'));
  fs.mkdirSync(javaDir, { recursive: true });
  fs.mkdirSync(path.join(appDir, 'app'), { recursive: true });

  const chartOff = chartOffline(finalHtml);                       // Chart.js incluido en la app: funciona sin red
  finalHtml = chartOff.html;
  for (const [name, text] of Object.entries(chartOff.assets)) fs.writeFileSync(path.join(assetsDir, name), text, 'utf8');
  fs.writeFileSync(path.join(assetsDir, 'index.html'), finalHtml, 'utf8');
  for (const [name, text] of Object.entries(htmlResult.assets ?? {})) fs.writeFileSync(path.join(assetsDir, name), text, 'utf8');   // spork.min.js/css junto a index.html (AssetLoader los sirve en /assets/)

  if (copyWasmPkgTo(absSpk, source, assetsDir)) info('wasm: pkg copiado a assets/ del APK');

  // Recursos del proyecto (imágenes, sonidos, fuentes…) a assets/: los que el código nombra con una ruta relativa + la carpeta assets/ del proyecto
  const nRes = copyProjectAssets(path.dirname(absSpk), `${finalHtml}\n${source}`, assetsDir);
  if (nRes) info(`${nRes} recurso(s) del proyecto copiados a assets/`);

  const iconSrc = findIcon(spkFile, cwd, meta.icon);
  let hasIcon = false;
  if (iconSrc) {
    const ext = path.extname(iconSrc).toLowerCase();
    if (ext === '.ico') {
      warn(`Icono .ico no soportado — usa .png (mín. 512×512px).`);
    } else {
      // icono del lanzador: Android lo toma de res/mipmap-*/ic_launcher.png; se generan las 5 densidades (48…192 px)
      const resDir = path.join(appDir, 'app', 'src', 'main', 'res');
      const iconos = iconosAndroid(fs.readFileSync(iconSrc));
      if (iconos) {
        for (const ic of iconos) {
          const md = path.join(resDir, `mipmap-${ic.densidad}`);
          fs.mkdirSync(md, { recursive: true });
          fs.writeFileSync(path.join(md, 'ic_launcher.png'), ic.png);
        }
        info(`Icono: ${path.basename(iconSrc)} → lanzador (${iconos.map(i => i.densidad).join(', ')})`);
      } else {
        const md = path.join(resDir, 'mipmap-xxxhdpi');
        fs.mkdirSync(md, { recursive: true });
        fs.copyFileSync(iconSrc, path.join(md, 'ic_launcher.png'));
        warn(`Icono: PNG no reconocido para redimensionar (¿entrelazado o de 16 bits?); se usa tal cual en xxxhdpi.`);
      }
      hasIcon = true;
    }
  }

  const ktDeps: string[] = [];
  const ktDepRe = /@ktDependency\s+["']([^"']+)["']/g;
  let ktDepM: RegExpExecArray | null;
  while ((ktDepM = ktDepRe.exec(source)) !== null) ktDeps.push(ktDepM[1]);
  if (ktDeps.length) info(`@ktDependency: ${ktDeps.join(', ')}`);

  writeGradleFiles(appDir, appId, meta.title, ktDeps);
  writeGradleWrapper(appDir);

  const usesCleartext = /http:\/\//.test(source);
  if (usesCleartext) info(`el .spk usa http:// — usesCleartextTraffic="true" en manifest.`);
  writeManifest(appDir, appId, meta.title, usesCleartext, [...bridges.flatMap(b => b.permissions ?? []), ...mediaPerms],
    [...new Set(bridges.map(b => (b.manifestApp ?? '').replace(/__APPID__/g, pkgPath)).filter(Boolean))].join('\n'), hasIcon);
  writeResources(appDir);

  writeSporkBridge(javaDir, pkgPath);
  writeSporkHost(javaDir, pkgPath);
  writeMainActivity(javaDir, pkgPath, bridges.map(b => b.name), media);
  for (const bridge of bridges) {
    writeKotlinBridgeClass(javaDir, pkgPath, bridge);
    info(`Plugin Kotlin: ${C.cyan}${bridge.name}.kt${C.reset}`);
    for (const x of bridge.extraKt ?? []) {
      fs.writeFileSync(path.join(javaDir, `${x.name}.kt`), x.code.replace(/__PKG__/g, pkgPath), 'utf8');
    }
    for (const [rel, content] of Object.entries(bridge.resFiles ?? {})) {
      const fp = path.join(appDir, 'app', 'src', 'main', 'res', rel);
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      fs.writeFileSync(fp, content, 'utf8');
    }
  }

  ok(`Generado en ${Date.now() - t0}ms → ${C.cyan}${path.relative(cwd, appDir)}${C.reset} [webview]`);
  info(`Siguiente paso: cd ${path.relative(cwd, appDir)} && ./gradlew assembleDebug`);
  info(`APK → app/build/outputs/apk/debug/app-debug.apk`);

  return {
    appDir, indexHtml: finalHtml, hasIcon,
    errors: htmlResult.errors, warnings: htmlResult.warnings,
  };
}