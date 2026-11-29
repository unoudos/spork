// emitter_service_kt.ts — `#@kt service`: un .spk sin ventana que corre en segundo plano en Android.
//
// El programa se compila con compileKtNative (Kotlin puro, igual que en el PC) y se mete en un
// proyecto Android con:
//   SporkService.kt  — foreground service (notificación fija) que ejecuta el main() del .spk en un
//                      hilo; si el programa lanza una excepción, reintenta con backoff 2,4,8…60 s
//                      (igual que `spork run --daemon` en el PC). Wake lock parcial para que el
//                      sleep() no se duerma con la pantalla apagada.
//   BootReceiver.kt  — BOOT_COMPLETED → arranca el servicio al encender el móvil.
//   MainActivity.kt  — pantalla mínima: Iniciar / Detener / estado. Al abrirla arranca el servicio.
//
// Adaptaciones sobre el .kt generado (Android no tiene variables de entorno ni cwd escribible):
//   System.getenv("X")        → SporkEnv.get("X")   (lee assets/env.properties; sale de <nombre>.env)
//   java.io.File("ruta")      → SporkFile("ruta")   (rutas relativas → filesDir de la app)
//   fun main()                → fun sporkMain()
//
// Secretos: ponlos en <nombre>.env junto al .spk (CLAVE=valor por línea), NO en el código.
// OJO: el .env se empaqueta dentro del APK (en claro). Vale para uso personal, no para publicar.

import * as path from 'node:path';
import * as fs   from 'node:fs';
import { compileKtNative } from './emitter_kt';
import { writeGradleFiles, writeGradleWrapper } from './emitter_gui_kt';

const C = { reset: '\x1b[0m', cyan: '\x1b[36m', bright: '\x1b[1m', green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m' };
const info = (m: string) => console.log(`${C.cyan}ℹ${C.reset} ${m}`);
const ok   = (m: string) => console.log(`${C.green}✔${C.reset} ${m}`);
const warn = (m: string) => console.log(`${C.yellow}⚠${C.reset} ${m}`);
const err  = (m: string) => console.log(`${C.red}✘${C.reset} ${m}`);

export interface KtServiceResult { appDir: string; appId: string }

/** Inserta `package X` tras los comentarios y las anotaciones `@file:` del principio. */
export function insertPackage(code: string, pkg: string): string {
  const lines = code.split('\n');
  let i = 0;
  while (i < lines.length && (/^\s*$/.test(lines[i]) || /^\s*\/\//.test(lines[i]) || /^\s*@file:/.test(lines[i]))) i++;
  lines.splice(i, 0, `package ${pkg}`, '');
  return lines.join('\n');
}

/** Adapta el Kotlin nativo generado para correr dentro del servicio. */
export function adaptForService(code: string): { code: string; hasMain: boolean } {
  const hasMain = /^fun main\(\)/m.test(code);
  let out = code.replace(/^fun main\(\)/m, 'fun sporkMain()');
  out = out.replace(/System\.getenv\(/g, 'SporkEnv.get(');
  out = out.replace(/java\.io\.File\(/g, 'SporkFile(');
  return { code: out, hasMain };
}

function writeFileSafe(p: string, content: string) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
}

export function buildKtService(spkFile: string, cwd: string): KtServiceResult | null {
  const abs = path.resolve(cwd, spkFile);
  if (!fs.existsSync(abs)) { err(`No encontrado: ${abs}`); return null; }
  const base = path.basename(abs).replace(/\.spk$/i, '');

  const native = compileKtNative(spkFile, cwd);
  if (!native || native.errors.length) return null;

  const safe  = base.toLowerCase().replace(/[^a-z0-9]/g, '') || 'monitor';
  const appId = `dev.spork.svc.${/^[a-z]/.test(safe) ? safe : 'm' + safe}`;
  const appName = base;
  const appDir = path.join(path.dirname(abs), `${base}_service`);

  const { code, hasMain } = adaptForService(native.code);
  if (!hasMain) { err('El programa no genera main() (¿vacío?); nada que ejecutar en el servicio.'); return null; }

  // El .kt suelto que deja compileKtNative junto al fuente no hace falta (vive en el proyecto).
  try { if (native.outFile && fs.existsSync(native.outFile)) fs.unlinkSync(native.outFile); } catch {}

  const main = path.join(appDir, 'app', 'src', 'main');
  const kdir = path.join(main, 'java', ...appId.split('.'));
  fs.mkdirSync(kdir, { recursive: true });

  writeGradleFiles(appDir, appId, appName, []);
  writeGradleWrapper(appDir);

  writeFileSafe(path.join(kdir, 'SporkProgram.kt'), insertPackage(code, appId));
  writeFileSafe(path.join(kdir, 'SporkService.kt'), serviceKt(appId, appName));
  writeFileSafe(path.join(kdir, 'BootReceiver.kt'), bootKt(appId));
  writeFileSafe(path.join(kdir, 'MainActivity.kt'), activityKt(appId, appName));
  writeFileSafe(path.join(kdir, 'SporkRuntime.kt'), runtimeKt(appId));
  writeFileSafe(path.join(main, 'AndroidManifest.xml'), manifest(appId, appName, /http:\/\//.test(fs.readFileSync(abs, 'utf8'))));

  // Variables de entorno: <nombre>.env junto al .spk → assets/env.properties
  const envSrc = path.join(path.dirname(abs), `${base}.env`);
  const assets = path.join(main, 'assets');
  fs.mkdirSync(assets, { recursive: true });
  if (fs.existsSync(envSrc)) {
    fs.copyFileSync(envSrc, path.join(assets, 'env.properties'));
    info(`Variables de entorno: ${path.basename(envSrc)} → assets/env.properties (queda dentro del APK)`);
  } else {
    fs.writeFileSync(path.join(assets, 'env.properties'), '# CLAVE=valor — crea ' + base + '.env junto al .spk\n', 'utf8');
    if (/SporkEnv\.get\(/.test(code)) warn(`El programa usa env() pero no existe ${base}.env — créalo con las claves (p. ej. TELEGRAM_TOKEN=…) y recompila.`);
  }

  ok(`Servicio Android generado → ${C.cyan}${path.relative(cwd, appDir)}${C.reset}`);
  info(`Siguiente paso: cd ${path.relative(cwd, appDir)} && ./gradlew assembleDebug   (APK en app/build/outputs/apk/debug/)`);
  return { appDir, appId };
}

// ── Plantillas ────────────────────────────────────────────────────────────────

function manifest(appId: string, appName: string, cleartext: boolean): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET"/>
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC"/>
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
  <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED"/>
  <uses-permission android:name="android.permission.WAKE_LOCK"/>
  <application
    android:allowBackup="false"
    android:label="${appName.replace(/"/g, '')}"
    android:theme="@android:style/Theme.DeviceDefault.Light"${cleartext ? '\n    android:usesCleartextTraffic="true"' : ''}>
    <activity android:name=".MainActivity" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
    </activity>
    <service android:name=".SporkService" android:exported="false" android:foregroundServiceType="dataSync"/>
    <receiver android:name=".BootReceiver" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED"/>
      </intent-filter>
    </receiver>
  </application>
</manifest>
`;
}

function runtimeKt(pkg: string): string {
  return `package ${pkg}

import android.content.Context
import java.io.File
import java.util.Properties

/** Sustituye a System.getenv: lee assets/env.properties (y, si no está, el entorno real). */
object SporkEnv {
    @Volatile private var props = Properties()
    fun init(ctx: Context) {
        val p = Properties()
        try { ctx.assets.open("env.properties").use { p.load(it.reader(Charsets.UTF_8)) } } catch (_: Exception) {}
        props = p
    }
    fun get(key: String): String? = props.getProperty(key) ?: System.getenv(key)
}

/** Carpeta de datos: las rutas relativas del programa (f_read/f_write…) caen aquí. */
object SporkPaths { @Volatile var base: File = File(".") }

fun SporkFile(p: String): File { val f = File(p); return if (f.isAbsolute) f else File(SporkPaths.base, p) }
fun SporkFile(parent: String, child: String): File = SporkFile(parent).let { File(it, child) }
`;
}

function serviceKt(pkg: string, appName: string): string {
  const name = appName.replace(/["\\$]/g, '');
  return `package ${pkg}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log

/** Ejecuta el programa Spork (sporkMain) en un hilo, como foreground service. */
class SporkService : Service() {
    companion object {
        const val CHANNEL = "spork_service"
        const val ACTION_STOP = "${pkg}.STOP"
        @Volatile var running = false

        fun start(ctx: Context) {
            val i = Intent(ctx, SporkService::class.java)
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
        }
        fun stop(ctx: Context) { ctx.stopService(Intent(ctx, SporkService::class.java)) }
    }

    private var thread: Thread? = null
    @Volatile private var stopping = false
    private var wake: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        SporkEnv.init(applicationContext)
        SporkPaths.base = filesDir
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { stopSelf(); return START_NOT_STICKY }
        goForeground()
        if (thread?.isAlive != true) {
            stopping = false
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "${pkg}:spork").apply { setReferenceCounted(false); acquire() }
            thread = Thread({ supervise() }, "spork-main").also { it.isDaemon = true; it.start() }
            running = true
        }
        return START_STICKY
    }

    /** Igual que el supervisor del PC: reintenta con 2,4,8…60 s; si main() termina sin error, acaba. */
    private fun supervise() {
        var delay = 1L
        while (!stopping) {
            val t0 = System.currentTimeMillis()
            try {
                sporkMain()
                Log.i("spork", "el programa terminó")
                break
            } catch (e: InterruptedException) {
                break
            } catch (e: Throwable) {
                Log.e("spork", "el programa falló: $e", e)
            }
            if (System.currentTimeMillis() - t0 >= 60_000) delay = 1L
            delay = minOf(delay * 2, 60L)
            try { Thread.sleep(delay * 1000) } catch (_: InterruptedException) { break }
        }
        running = false
        stopSelf()
    }

    private fun goForeground() {
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel(CHANNEL, "${name}", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, SporkService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
        val n = b.setContentTitle("${name}").setContentText("Monitor en ejecución")
            .setSmallIcon(android.R.drawable.stat_notify_sync).setOngoing(true).setContentIntent(open)
            .addAction(Notification.Action.Builder(null, "Detener", stop).build()).build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(1, n)
    }

    override fun onDestroy() {
        stopping = true
        thread?.interrupt()
        try { wake?.release() } catch (_: Exception) {}
        running = false
        super.onDestroy()
    }
}
`;
}

function bootKt(pkg: string): string {
  return `package ${pkg}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Al encender el móvil: arranca el servicio. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            try { SporkService.start(ctx) } catch (_: Exception) { /* Android 12+ puede negarlo en segundo plano */ }
        }
    }
}
`;
}

function activityKt(pkg: string, appName: string): string {
  const name = appName.replace(/["\\$]/g, '');
  return `package ${pkg}

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Pantalla mínima: estado + Iniciar/Detener. Al abrirla arranca el servicio. */
class MainActivity : Activity() {
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 1)
        val p = (24 * resources.displayMetrics.density).toInt()
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL; setPadding(p, p * 2, p, p) }
        root.addView(TextView(this).apply { text = "${name}"; textSize = 26f })
        status = TextView(this).apply { textSize = 16f; setPadding(0, p / 2, 0, p) }
        root.addView(status)
        root.addView(Button(this).apply { text = "Iniciar"; setOnClickListener { SporkService.start(this@MainActivity); refresh() } })
        root.addView(Button(this).apply { text = "Detener"; setOnClickListener { SporkService.stop(this@MainActivity); refresh() } })
        setContentView(root)
        SporkService.start(this)
    }

    override fun onResume() { super.onResume(); refresh() }

    private fun refresh() { status.postDelayed({ status.text = if (SporkService.running) "En ejecución en segundo plano" else "Detenido" }, 300) }
}
`;
}
