// kt_plugins.ts — Plugins nativos del target kt con la API de Capacitor, disponibles como spk.<plugin>
// (y como alias capacitor.<plugin>). Cada plugin = clase Kotlin (@JavascriptInterface) + shim JS.
//
// Convención de los puentes Kotlin:
//   - Todos los métodos reciben UN String con las opciones en JSON y devuelven JSON (o "__ERR__:msg").
//   - Los diálogos son asíncronos: el JS manda un id y Kotlin llama a window.__spkResolve(id, json).
// No usar "${" ni comillas invertidas dentro de los bloques Kotlin (están en String.raw).

export interface KtPluginDef {
  bridge: {
    name: string; code: string; imports: string[]; permissions?: string[];
    manifestApp?: string; resFiles?: Record<string, string>; extraKt?: { name: string; code: string }[];
  };
  shim: string;
}

const PRELUDE = String.raw`(function(){var w=window;
w.__spkPending=w.__spkPending||{};w.__spkSeq=w.__spkSeq||0;w.__spkListeners=w.__spkListeners||{};
w.__spkResolve=w.__spkResolve||function(id,json){var p=w.__spkPending[id];if(p){delete w.__spkPending[id];var v=json?JSON.parse(json):undefined;if(v&&v.__error)p.rej(new Error(v.__error));else p.res(v);}};
w.__spkEmit=w.__spkEmit||function(id,json){var f=w.__spkListeners[id];if(f)f(json?JSON.parse(json):undefined);};
w.__spkCall=w.__spkCall||function(bridge,fn,opts){return new Promise(function(res,rej){try{var r=w[bridge][fn](JSON.stringify(opts||{}));if(typeof r==='string'&&r.indexOf('__ERR__:')===0)rej(new Error(r.substring(8)));else res(r?JSON.parse(r):undefined);}catch(e){rej(e);}});};
w.__spkAsync=w.__spkAsync||function(bridge,fn,opts){opts=opts||{};var id='c'+(++w.__spkSeq);opts.id=id;return new Promise(function(res,rej){w.__spkPending[id]={res:res,rej:rej};try{var r=w[bridge][fn](JSON.stringify(opts));if(typeof r==='string'&&r.indexOf('__ERR__:')===0){delete w.__spkPending[id];rej(new Error(r.substring(8)));}}catch(e){delete w.__spkPending[id];rej(e);}});};
w.__spkListenerApi=w.__spkListenerApi||function(bridge){var ids={};return {
  addListener:function(ev,fn){var id='l'+(++w.__spkSeq);w.__spkListeners[id]=fn;ids[id]=1;
    return w.__spkCall(bridge,'start',{id:id,event:ev}).then(function(){return {remove:function(){delete w.__spkListeners[id];delete ids[id];return w.__spkCall(bridge,'stop',{id:id});}};});},
  removeAllListeners:function(){var ps=Object.keys(ids).map(function(id){delete w.__spkListeners[id];return w.__spkCall(bridge,'stop',{id:id});});ids={};return Promise.all(ps).then(function(){});}};};
w.spk=w.spk||{};w.capacitor=w.capacitor||{};
w.__spkDef=w.__spkDef||function(name,obj){var P={statusbar:'StatusBar',localnotifications:'LocalNotifications',splashscreen:'SplashScreen'};var C=w.Capacitor=w.Capacitor||{};C.Plugins=C.Plugins||{};
  C.Plugins[P[name]||(name.charAt(0).toUpperCase()+name.slice(1))]=obj;w.spk[name]=obj;w.capacitor[name]=obj;};
})();`;

/** Genera el shim: métodos "sync" (kt directo), "async" (callback por id) y JS extra a mano. */
function mkShim(name: string, bridge: string, direct: string[], extra = '', asyncM: string[] = []): string {
  const methods = direct.map(m => `${m}:function(o){return window.__spkCall('${bridge}','${m}',o);}`);
  for (const m of asyncM) methods.push(`${m}:function(o){return window.__spkAsync('${bridge}','${m}',o);}`);
  if (extra) methods.push(extra);
  return `${PRELUDE}\nwindow.__spkDef('${name}',{${methods.join(',')}});`;
}

const KT_HEADER_ERR = String.raw`
private fun fail(e: Exception): String = "__ERR__:" + (e.message ?: e.toString())
`;

// ── device ────────────────────────────────────────────────────────────────────
const DEVICE_KT = KT_HEADER_ERR + String.raw`
@JavascriptInterface
fun getInfo(a: String): String = try {
  val fp = Build.FINGERPRINT
  org.json.JSONObject()
    .put("name", Build.MODEL)
    .put("model", Build.MODEL)
    .put("manufacturer", Build.MANUFACTURER)
    .put("platform", "android")
    .put("operatingSystem", "android")
    .put("osVersion", Build.VERSION.RELEASE)
    .put("isVirtual", fp.startsWith("generic") || fp.contains("emulator") || Build.PRODUCT.contains("sdk"))
    .put("webViewVersion", "")
    .toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun getId(a: String): String = try {
  val id = android.provider.Settings.Secure.getString(context.contentResolver, android.provider.Settings.Secure.ANDROID_ID)
  org.json.JSONObject().put("identifier", id ?: "").toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun getBatteryInfo(a: String): String = try {
  val bm = context.getSystemService(Context.BATTERY_SERVICE) as android.os.BatteryManager
  val level = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY)
  org.json.JSONObject().put("batteryLevel", level / 100.0).put("isCharging", bm.isCharging).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun getLanguageCode(a: String): String = try {
  org.json.JSONObject().put("value", java.util.Locale.getDefault().language).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun getLanguageTag(a: String): String = try {
  org.json.JSONObject().put("value", java.util.Locale.getDefault().toLanguageTag()).toString()
} catch (e: Exception) { fail(e) }
`;

// ── share ─────────────────────────────────────────────────────────────────────
const SHARE_KT = KT_HEADER_ERR + String.raw`
@JavascriptInterface
fun share(a: String): String = try {
  val o = org.json.JSONObject(a)
  val text = listOf(o.optString("text"), o.optString("url")).filter { it.isNotEmpty() }.joinToString("\n")
  val send = android.content.Intent(android.content.Intent.ACTION_SEND)
  send.type = "text/plain"
  if (o.optString("title").isNotEmpty()) send.putExtra(android.content.Intent.EXTRA_SUBJECT, o.optString("title"))
  send.putExtra(android.content.Intent.EXTRA_TEXT, text)
  val chooser = android.content.Intent.createChooser(send, o.optString("dialogTitle", o.optString("title")))
  chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
  context.startActivity(chooser)
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun canShare(a: String): String = "{\"value\":true}"
`;

// ── clipboard ─────────────────────────────────────────────────────────────────
const CLIPBOARD_KT = KT_HEADER_ERR + String.raw`
private fun cm(): android.content.ClipboardManager =
  context.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager

@JavascriptInterface
fun write(a: String): String = try {
  val o = org.json.JSONObject(a)
  val s = if (o.has("string")) o.optString("string") else o.optString("url")
  android.os.Handler(android.os.Looper.getMainLooper()).post {
    cm().setPrimaryClip(android.content.ClipData.newPlainText("spk", s))
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun read(a: String): String = try {
  val clip = cm().primaryClip
  val v = if (clip != null && clip.itemCount > 0) clip.getItemAt(0).coerceToText(context).toString() else ""
  org.json.JSONObject().put("type", "text/plain").put("value", v).toString()
} catch (e: Exception) { fail(e) }
`;

// ── preferences ───────────────────────────────────────────────────────────────
const PREFERENCES_KT = KT_HEADER_ERR + String.raw`
private fun sp(): android.content.SharedPreferences =
  context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE)

@JavascriptInterface
fun get(a: String): String = try {
  val k = org.json.JSONObject(a).getString("key")
  val p = sp()
  val v: Any = if (p.contains(k)) (p.getString(k, "") ?: "") else org.json.JSONObject.NULL
  org.json.JSONObject().put("value", v).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun set(a: String): String = try {
  val o = org.json.JSONObject(a)
  sp().edit().putString(o.getString("key"), o.optString("value")).apply()
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun remove(a: String): String = try {
  sp().edit().remove(org.json.JSONObject(a).getString("key")).apply()
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun clear(a: String): String = try {
  sp().edit().clear().apply()
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun keys(a: String): String = try {
  org.json.JSONObject().put("keys", org.json.JSONArray(sp().all.keys)).toString()
} catch (e: Exception) { fail(e) }
`;

// ── network ───────────────────────────────────────────────────────────────────
const NETWORK_KT = KT_HEADER_ERR + String.raw`
@JavascriptInterface
fun getStatus(a: String): String = try {
  val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
  val net = cm.activeNetwork
  val caps = if (net != null) cm.getNetworkCapabilities(net) else null
  val connected = caps != null && caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET)
  val type = when {
    caps == null -> "none"
    caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
    caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
    else -> if (connected) "unknown" else "none"
  }
  org.json.JSONObject().put("connected", connected).put("connectionType", type).toString()
} catch (e: Exception) { fail(e) }
`;

// ── browser ───────────────────────────────────────────────────────────────────
const BROWSER_KT = KT_HEADER_ERR + String.raw`
@JavascriptInterface
fun open(a: String): String = try {
  val url = org.json.JSONObject(a).getString("url")
  val i = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url))
  i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
  context.startActivity(i)
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun close(a: String): String = "{}"
`;

// ── toast ─────────────────────────────────────────────────────────────────────
const TOAST_KT = KT_HEADER_ERR + String.raw`
@JavascriptInterface
fun show(a: String): String = try {
  val o = org.json.JSONObject(a)
  val text = o.optString("text")
  val len = if (o.optString("duration") == "long") android.widget.Toast.LENGTH_LONG else android.widget.Toast.LENGTH_SHORT
  (context as android.app.Activity).runOnUiThread {
    android.widget.Toast.makeText(context, text, len).show()
  }
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── dialog (asíncrono) ────────────────────────────────────────────────────────
const DIALOG_KT = KT_HEADER_ERR + String.raw`
private fun web(): android.webkit.WebView? {
  val act = context as? android.app.Activity ?: return null
  val root = act.findViewById<android.view.ViewGroup>(android.R.id.content)
  return root.getChildAt(0) as? android.webkit.WebView
}

private fun resolve(id: String, json: String) {
  val w = web() ?: return
  w.post {
    w.evaluateJavascript("window.__spkResolve(" + org.json.JSONObject.quote(id) + "," + org.json.JSONObject.quote(json) + ")", null)
  }
}

@JavascriptInterface
fun show(a: String): String = try {
  val o = org.json.JSONObject(a)
  val id = o.getString("id")
  val kind = o.optString("kind", "alert")
  val act = context as android.app.Activity
  act.runOnUiThread {
    val b = androidx.appcompat.app.AlertDialog.Builder(act)
    if (o.optString("title").isNotEmpty()) b.setTitle(o.optString("title"))
    b.setCancelable(false)
    if (kind == "prompt") {
      val input = android.widget.EditText(act)
      input.setText(o.optString("inputText"))
      input.hint = o.optString("inputPlaceholder")
      val box = android.widget.LinearLayout(act)
      box.orientation = android.widget.LinearLayout.VERTICAL
      box.setPadding(48, 16, 48, 0)
      if (o.optString("message").isNotEmpty()) {
        val msg = android.widget.TextView(act)
        msg.text = o.optString("message")
        box.addView(msg)
      }
      box.addView(input)
      b.setView(box)
      b.setPositiveButton(o.optString("okButtonTitle", "OK")) { _, _ ->
        resolve(id, org.json.JSONObject().put("value", input.text.toString()).put("cancelled", false).toString())
      }
      b.setNegativeButton(o.optString("cancelButtonTitle", "Cancel")) { _, _ ->
        resolve(id, org.json.JSONObject().put("value", "").put("cancelled", true).toString())
      }
    } else if (kind == "confirm") {
      b.setMessage(o.optString("message"))
      b.setPositiveButton(o.optString("okButtonTitle", "OK")) { _, _ ->
        resolve(id, "{\"value\":true}")
      }
      b.setNegativeButton(o.optString("cancelButtonTitle", "Cancel")) { _, _ ->
        resolve(id, "{\"value\":false}")
      }
    } else {
      b.setMessage(o.optString("message"))
      b.setPositiveButton(o.optString("buttonTitle", "OK")) { _, _ -> resolve(id, "{}") }
    }
    b.show()
  }
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── app ───────────────────────────────────────────────────────────────────────
const APP_KT = KT_HEADER_ERR + String.raw`
@JavascriptInterface
fun getInfo(a: String): String = try {
  val pm = context.packageManager
  @Suppress("DEPRECATION")
  val pi = pm.getPackageInfo(context.packageName, 0)
  @Suppress("DEPRECATION")
  val build = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode.toString() else pi.versionCode.toString()
  org.json.JSONObject()
    .put("name", context.applicationInfo.loadLabel(pm).toString())
    .put("id", context.packageName)
    .put("build", build)
    .put("version", pi.versionName ?: "")
    .toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun getState(a: String): String = "{\"isActive\":true}"

@JavascriptInterface
fun exitApp(a: String): String = try {
  val act = context as android.app.Activity
  act.runOnUiThread { act.finishAffinity() }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun minimizeApp(a: String): String = try {
  val act = context as android.app.Activity
  act.runOnUiThread { act.moveTaskToBack(true) }
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── keyboard ──────────────────────────────────────────────────────────────────
const KEYBOARD_KT = KT_HEADER_ERR + String.raw`
private fun web(): android.webkit.WebView? {
  val act = context as? android.app.Activity ?: return null
  val root = act.findViewById<android.view.ViewGroup>(android.R.id.content)
  return root.getChildAt(0) as? android.webkit.WebView
}

private fun imm(): android.view.inputmethod.InputMethodManager =
  context.getSystemService(Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager

@JavascriptInterface
fun show(a: String): String = try {
  (context as android.app.Activity).runOnUiThread {
    val w = web()
    if (w != null) {
      w.requestFocus()
      imm().showSoftInput(w, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT)
    }
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun hide(a: String): String = try {
  val act = context as android.app.Activity
  act.runOnUiThread {
    val v: android.view.View? = act.currentFocus ?: web()
    if (v != null) imm().hideSoftInputFromWindow(v.windowToken, 0)
  }
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── statusbar ─────────────────────────────────────────────────────────────────
const STATUSBAR_KT = KT_HEADER_ERR + String.raw`
@JavascriptInterface
fun setBackgroundColor(a: String): String = try {
  val c = android.graphics.Color.parseColor(org.json.JSONObject(a).getString("color"))
  val act = context as android.app.Activity
  act.runOnUiThread {
    act.window.statusBarColor = c
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun setStyle(a: String): String = try {
  val dark = org.json.JSONObject(a).optString("style", "DARK").uppercase() == "DARK"
  val act = context as android.app.Activity
  act.runOnUiThread {
    androidx.core.view.WindowCompat.getInsetsController(act.window, act.window.decorView).isAppearanceLightStatusBars = !dark
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun hide(a: String): String = try {
  val act = context as android.app.Activity
  act.runOnUiThread {
    androidx.core.view.WindowCompat.getInsetsController(act.window, act.window.decorView).hide(androidx.core.view.WindowInsetsCompat.Type.statusBars())
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun show(a: String): String = try {
  val act = context as android.app.Activity
  act.runOnUiThread {
    androidx.core.view.WindowCompat.getInsetsController(act.window, act.window.decorView).show(androidx.core.view.WindowInsetsCompat.Type.statusBars())
  }
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── filesystem (sandbox de la app: filesDir / cacheDir) ───────────────────────
const FILESYSTEM_KT = KT_HEADER_ERR + String.raw`
private fun baseDir(o: org.json.JSONObject): java.io.File =
  if (o.optString("directory") == "CACHE") context.cacheDir else context.filesDir

private fun fileOf(o: org.json.JSONObject, key: String): java.io.File {
  val b = baseDir(o).canonicalFile
  val f = java.io.File(b, o.optString(key)).canonicalFile
  if (f.path != b.path && !f.path.startsWith(b.path + java.io.File.separator)) {
    throw SecurityException("Ruta fuera del directorio de la app")
  }
  return f
}

private fun bytesOf(o: org.json.JSONObject): ByteArray =
  if (o.optString("encoding").isEmpty()) android.util.Base64.decode(o.optString("data"), android.util.Base64.DEFAULT)
  else o.optString("data").toByteArray(Charsets.UTF_8)

@JavascriptInterface
fun writeFile(a: String): String = try {
  val o = org.json.JSONObject(a)
  val f = fileOf(o, "path")
  if (o.optBoolean("recursive", false)) f.parentFile?.mkdirs()
  if (o.optBoolean("append", false)) f.appendBytes(bytesOf(o)) else f.writeBytes(bytesOf(o))
  org.json.JSONObject().put("uri", f.toURI().toString()).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun appendFile(a: String): String = try {
  val o = org.json.JSONObject(a)
  fileOf(o, "path").appendBytes(bytesOf(o))
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun readFile(a: String): String = try {
  val o = org.json.JSONObject(a)
  val bytes = fileOf(o, "path").readBytes()
  val data = if (o.optString("encoding").isEmpty()) android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
             else String(bytes, Charsets.UTF_8)
  org.json.JSONObject().put("data", data).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun deleteFile(a: String): String = try {
  val o = org.json.JSONObject(a)
  val f = fileOf(o, "path")
  if (!f.isFile || !f.delete()) throw java.io.IOException("No se pudo borrar " + o.optString("path"))
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun mkdir(a: String): String = try {
  val o = org.json.JSONObject(a)
  val f = fileOf(o, "path")
  val done = if (o.optBoolean("recursive", false)) f.mkdirs() else f.mkdir()
  if (!done && !f.isDirectory) throw java.io.IOException("No se pudo crear " + o.optString("path"))
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun rmdir(a: String): String = try {
  val o = org.json.JSONObject(a)
  val f = fileOf(o, "path")
  val done = if (o.optBoolean("recursive", false)) f.deleteRecursively() else f.delete()
  if (!done) throw java.io.IOException("No se pudo borrar " + o.optString("path"))
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun readdir(a: String): String = try {
  val f = fileOf(org.json.JSONObject(a), "path")
  val arr = org.json.JSONArray()
  for (c in (f.listFiles() ?: emptyArray<java.io.File>())) {
    arr.put(org.json.JSONObject()
      .put("name", c.name)
      .put("type", if (c.isDirectory) "directory" else "file")
      .put("size", c.length())
      .put("mtime", c.lastModified()))
  }
  org.json.JSONObject().put("files", arr).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun stat(a: String): String = try {
  val f = fileOf(org.json.JSONObject(a), "path")
  if (!f.exists()) throw java.io.FileNotFoundException("No existe")
  org.json.JSONObject()
    .put("type", if (f.isDirectory) "directory" else "file")
    .put("size", f.length())
    .put("mtime", f.lastModified())
    .put("uri", f.toURI().toString())
    .toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun getUri(a: String): String = try {
  org.json.JSONObject().put("uri", fileOf(org.json.JSONObject(a), "path").toURI().toString()).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun rename(a: String): String = try {
  val o = org.json.JSONObject(a)
  val to = fileOf(o, "to")
  if (!fileOf(o, "from").renameTo(to)) throw java.io.IOException("No se pudo renombrar")
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun copy(a: String): String = try {
  val o = org.json.JSONObject(a)
  fileOf(o, "from").copyTo(fileOf(o, "to"), true)
  "{}"
} catch (e: Exception) { fail(e) }
`;


// ── geolocation ───────────────────────────────────────────────────────────────
const GEOLOCATION_KT = KT_HEADER_ERR + String.raw`
private val watches = HashMap<String, android.location.LocationListener>()

private fun lm(): android.location.LocationManager =
  context.getSystemService(Context.LOCATION_SERVICE) as android.location.LocationManager

private fun hasPerm(): Boolean =
  context.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED

private fun ensurePerm(then: (Boolean) -> Unit) {
  if (hasPerm()) { then(true); return }
  val act = context as android.app.Activity
  SporkHost.permCallbacks[7101] = then
  act.runOnUiThread {
    act.requestPermissions(arrayOf(android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION), 7101)
  }
}

private fun errJson(msg: String): String = org.json.JSONObject().put("__error", msg).toString()

private fun pos(l: android.location.Location): String {
  val c = org.json.JSONObject()
    .put("latitude", l.latitude)
    .put("longitude", l.longitude)
    .put("accuracy", l.accuracy.toDouble())
    .put("altitude", if (l.hasAltitude()) l.altitude else org.json.JSONObject.NULL)
    .put("speed", if (l.hasSpeed()) l.speed.toDouble() else org.json.JSONObject.NULL)
    .put("heading", if (l.hasBearing()) l.bearing.toDouble() else org.json.JSONObject.NULL)
  return org.json.JSONObject().put("timestamp", l.time).put("coords", c).toString()
}

private fun pickProvider(m: android.location.LocationManager): String? = when {
  m.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER) -> android.location.LocationManager.GPS_PROVIDER
  m.isProviderEnabled(android.location.LocationManager.NETWORK_PROVIDER) -> android.location.LocationManager.NETWORK_PROVIDER
  else -> null
}

private abstract class Listener : android.location.LocationListener {
  override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) {}
  override fun onProviderEnabled(provider: String) {}
  override fun onProviderDisabled(provider: String) {}
}

@JavascriptInterface
fun checkPermissions(a: String): String = try {
  val st = if (hasPerm()) "granted" else "prompt"
  org.json.JSONObject().put("location", st).put("coarseLocation", st).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun requestPermissions(a: String): String = try {
  val id = org.json.JSONObject(a).getString("id")
  ensurePerm { ok ->
    val st = if (ok) "granted" else "denied"
    SporkHost.resolve(context, id, org.json.JSONObject().put("location", st).put("coarseLocation", st).toString())
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun getCurrentPosition(a: String): String = try {
  val o = org.json.JSONObject(a)
  val id = o.getString("id")
  val high = o.optBoolean("enableHighAccuracy", false)
  val timeout = o.optLong("timeout", 20000L)
  ensurePerm { ok ->
    if (!ok) {
      SporkHost.resolve(context, id, errJson("Permiso de ubicación denegado"))
    } else {
      val m = lm()
      val provider = pickProvider(m)
      if (provider == null) {
        SporkHost.resolve(context, id, errJson("Ubicación desactivada"))
      } else {
        val last = m.getLastKnownLocation(provider)
        if (!high && last != null && System.currentTimeMillis() - last.time < 60000L) {
          SporkHost.resolve(context, id, pos(last))
        } else {
          val done = java.util.concurrent.atomic.AtomicBoolean(false)
          val handler = android.os.Handler(android.os.Looper.getMainLooper())
          val listener = object : Listener() {
            override fun onLocationChanged(location: android.location.Location) {
              if (done.compareAndSet(false, true)) {
                m.removeUpdates(this)
                SporkHost.resolve(context, id, pos(location))
              }
            }
          }
          handler.post { m.requestLocationUpdates(provider, 0L, 0f, listener, android.os.Looper.getMainLooper()) }
          handler.postDelayed({
            if (done.compareAndSet(false, true)) {
              m.removeUpdates(listener)
              SporkHost.resolve(context, id, errJson("Tiempo de espera agotado"))
            }
          }, timeout)
        }
      }
    }
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun watchPosition(a: String): String = try {
  val o = org.json.JSONObject(a)
  val id = o.getString("id")
  ensurePerm { ok ->
    val m = lm()
    val provider = if (ok) pickProvider(m) else null
    if (provider == null) {
      SporkHost.emit(context, id, errJson(if (ok) "Ubicación desactivada" else "Permiso de ubicación denegado"))
    } else {
      val listener = object : Listener() {
        override fun onLocationChanged(location: android.location.Location) {
          SporkHost.emit(context, id, pos(location))
        }
      }
      watches[id] = listener
      android.os.Handler(android.os.Looper.getMainLooper()).post {
        m.requestLocationUpdates(provider, 1000L, 0f, listener, android.os.Looper.getMainLooper())
      }
    }
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun clearWatch(a: String): String = try {
  val id = org.json.JSONObject(a).getString("id")
  val l = watches.remove(id)
  if (l != null) lm().removeUpdates(l)
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── motion (acelerómetro, giroscopio, orientación) ────────────────────────────
const MOTION_KT = KT_HEADER_ERR + String.raw`
private val active = HashMap<String, android.hardware.SensorEventListener>()

private fun sm(): android.hardware.SensorManager =
  context.getSystemService(Context.SENSOR_SERVICE) as android.hardware.SensorManager

private fun xyz(v: FloatArray): org.json.JSONObject =
  org.json.JSONObject().put("x", v[0].toDouble()).put("y", v[1].toDouble()).put("z", v[2].toDouble())

@JavascriptInterface
fun start(a: String): String = try {
  val o = org.json.JSONObject(a)
  val id = o.getString("id")
  val kind = o.getString("event")
  val m = sm()
  val listener: android.hardware.SensorEventListener
  val sensors = ArrayList<android.hardware.Sensor>()
  if (kind == "orientation") {
    val rot = m.getDefaultSensor(android.hardware.Sensor.TYPE_ROTATION_VECTOR)
      ?: throw IllegalStateException("Este dispositivo no tiene sensor de orientación")
    sensors.add(rot)
    listener = object : android.hardware.SensorEventListener {
      override fun onSensorChanged(e: android.hardware.SensorEvent) {
        val r = FloatArray(9)
        android.hardware.SensorManager.getRotationMatrixFromVector(r, e.values)
        var alpha = Math.toDegrees(Math.atan2(-r[1].toDouble(), r[4].toDouble()))
        if (alpha < 0) alpha += 360.0
        val beta = Math.toDegrees(Math.asin(r[7].toDouble().coerceIn(-1.0, 1.0)))
        val gamma = Math.toDegrees(Math.atan2(-r[6].toDouble(), r[8].toDouble()))
        SporkHost.emit(context, id, org.json.JSONObject().put("alpha", alpha).put("beta", beta).put("gamma", gamma).toString())
      }
      override fun onAccuracyChanged(sensor: android.hardware.Sensor?, accuracy: Int) {}
    }
  } else if (kind == "accel") {
    val acc = m.getDefaultSensor(android.hardware.Sensor.TYPE_ACCELEROMETER)
      ?: throw IllegalStateException("Este dispositivo no tiene acelerómetro")
    sensors.add(acc)
    val lin = m.getDefaultSensor(android.hardware.Sensor.TYPE_LINEAR_ACCELERATION)
    val gyr = m.getDefaultSensor(android.hardware.Sensor.TYPE_GYROSCOPE)
    if (lin != null) sensors.add(lin)
    if (gyr != null) sensors.add(gyr)
    var linV = FloatArray(3)
    var gyrV = FloatArray(3)
    listener = object : android.hardware.SensorEventListener {
      override fun onSensorChanged(e: android.hardware.SensorEvent) {
        when (e.sensor.type) {
          android.hardware.Sensor.TYPE_LINEAR_ACCELERATION -> linV = e.values.clone()
          android.hardware.Sensor.TYPE_GYROSCOPE -> gyrV = e.values.clone()
          android.hardware.Sensor.TYPE_ACCELEROMETER -> {
            val rate = org.json.JSONObject()
              .put("alpha", Math.toDegrees(gyrV[2].toDouble()))
              .put("beta", Math.toDegrees(gyrV[0].toDouble()))
              .put("gamma", Math.toDegrees(gyrV[1].toDouble()))
            val ev = org.json.JSONObject()
              .put("acceleration", xyz(linV))
              .put("accelerationIncludingGravity", xyz(e.values))
              .put("rotationRate", rate)
              .put("interval", 20)
            SporkHost.emit(context, id, ev.toString())
          }
        }
      }
      override fun onAccuracyChanged(sensor: android.hardware.Sensor?, accuracy: Int) {}
    }
  } else {
    throw IllegalArgumentException("Evento no soportado: " + kind + " (usa accel u orientation)")
  }
  stopOne(id)
  active[id] = listener
  for (s in sensors) m.registerListener(listener, s, android.hardware.SensorManager.SENSOR_DELAY_GAME)
  "{}"
} catch (e: Exception) { fail(e) }

private fun stopOne(id: String) {
  val l = active.remove(id)
  if (l != null) sm().unregisterListener(l)
}

@JavascriptInterface
fun stop(a: String): String = try {
  stopOne(org.json.JSONObject(a).getString("id"))
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── camera ────────────────────────────────────────────────────────────────────
const CAMERA_KT = KT_HEADER_ERR + String.raw`
private fun errJson(msg: String): String = org.json.JSONObject().put("__error", msg).toString()

private fun deliver(id: String, o: org.json.JSONObject, raw: ByteArray) {
  Thread {
    try {
      var bmp = android.graphics.BitmapFactory.decodeByteArray(raw, 0, raw.size)
        ?: throw IllegalStateException("Imagen no válida")
      val orient = android.media.ExifInterface(java.io.ByteArrayInputStream(raw))
        .getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, android.media.ExifInterface.ORIENTATION_NORMAL)
      val deg = when (orient) {
        android.media.ExifInterface.ORIENTATION_ROTATE_90 -> 90f
        android.media.ExifInterface.ORIENTATION_ROTATE_180 -> 180f
        android.media.ExifInterface.ORIENTATION_ROTATE_270 -> 270f
        else -> 0f
      }
      if (deg != 0f) {
        val mx = android.graphics.Matrix()
        mx.postRotate(deg)
        bmp = android.graphics.Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, mx, true)
      }
      val maxW = o.optInt("width", 0)
      val maxH = o.optInt("height", 0)
      if ((maxW > 0 && bmp.width > maxW) || (maxH > 0 && bmp.height > maxH)) {
        val sw = if (maxW > 0) maxW.toDouble() / bmp.width else 1.0
        val sh = if (maxH > 0) maxH.toDouble() / bmp.height else 1.0
        val k = Math.min(sw, sh)
        bmp = android.graphics.Bitmap.createScaledBitmap(bmp, Math.max(1, (bmp.width * k).toInt()), Math.max(1, (bmp.height * k).toInt()), true)
      }
      val out = java.io.ByteArrayOutputStream()
      bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, o.optInt("quality", 90), out)
      val bytes = out.toByteArray()
      val b64 = android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
      val res = org.json.JSONObject().put("format", "jpeg").put("saved", false)
      when (o.optString("resultType", "uri")) {
        "base64" -> res.put("base64String", b64)
        "dataUrl" -> res.put("dataUrl", "data:image/jpeg;base64," + b64)
        else -> {
          val f = java.io.File(context.cacheDir, "spk_photo_" + System.currentTimeMillis() + ".jpg")
          f.writeBytes(bytes)
          res.put("path", f.absolutePath)
          res.put("webPath", "data:image/jpeg;base64," + b64)
        }
      }
      SporkHost.resolve(context, id, res.toString())
    } catch (e: Exception) {
      SporkHost.resolve(context, id, errJson(e.message ?: e.toString()))
    }
  }.start()
}

private fun cancelled(id: String) {
  SporkHost.resolve(context, id, errJson("User cancelled photos app"))
}

private fun fromCamera(id: String, o: org.json.JSONObject) {
  val act = context as android.app.Activity
  val file = java.io.File(context.cacheDir, "spk_capture_" + System.currentTimeMillis() + ".jpg")
  val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".sporkfiles", file)
  val i = android.content.Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
  i.putExtra(android.provider.MediaStore.EXTRA_OUTPUT, uri)
  i.addFlags(android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION or android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
  SporkHost.resultCallbacks[7201] = { code, _ ->
    if (code == android.app.Activity.RESULT_OK && file.exists() && file.length() > 0L) {
      deliver(id, o, file.readBytes())
      file.delete()
    } else {
      cancelled(id)
    }
  }
  try {
    act.startActivityForResult(i, 7201)
  } catch (e: Exception) {
    SporkHost.resultCallbacks.remove(7201)
    SporkHost.resolve(context, id, errJson("No hay app de cámara disponible"))
  }
}

private fun fromGallery(id: String, o: org.json.JSONObject) {
  val act = context as android.app.Activity
  val i = android.content.Intent(android.content.Intent.ACTION_GET_CONTENT)
  i.type = "image/*"
  i.addCategory(android.content.Intent.CATEGORY_OPENABLE)
  SporkHost.resultCallbacks[7202] = { code, data ->
    val uri = data?.data
    if (code == android.app.Activity.RESULT_OK && uri != null) {
      Thread {
        try {
          val raw = context.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
          deliver(id, o, raw)
        } catch (e: Exception) {
          SporkHost.resolve(context, id, errJson(e.message ?: e.toString()))
        }
      }.start()
    } else {
      cancelled(id)
    }
  }
  try {
    act.startActivityForResult(i, 7202)
  } catch (e: Exception) {
    SporkHost.resultCallbacks.remove(7202)
    SporkHost.resolve(context, id, errJson("No hay galería disponible"))
  }
}

@JavascriptInterface
fun getPhoto(a: String): String = try {
  val o = org.json.JSONObject(a)
  val id = o.getString("id")
  val act = context as android.app.Activity
  act.runOnUiThread {
    when (o.optString("source", "PROMPT").uppercase()) {
      "CAMERA" -> fromCamera(id, o)
      "PHOTOS" -> fromGallery(id, o)
      else -> {
        val items = arrayOf(o.optString("promptLabelPhoto", "Galería"), o.optString("promptLabelPicture", "Cámara"))
        androidx.appcompat.app.AlertDialog.Builder(act)
          .setTitle(o.optString("promptLabelHeader", "Foto"))
          .setItems(items) { _, which -> if (which == 0) fromGallery(id, o) else fromCamera(id, o) }
          .setOnCancelListener { cancelled(id) }
          .show()
      }
    }
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun checkPermissions(a: String): String = "{\"camera\":\"granted\",\"photos\":\"granted\"}"

@JavascriptInterface
fun requestPermissions(a: String): String = "{\"camera\":\"granted\",\"photos\":\"granted\"}"
`;

// ── localnotifications ────────────────────────────────────────────────────────
const NOTIFY_RECEIVER_KT = String.raw`package __PKG__

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

// Generado por Spork (target kt) — dispara las notificaciones programadas con spk.localnotifications
class SporkNotifyReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    SporkNotify.show(
      context,
      intent.getIntExtra("id", 0),
      intent.getStringExtra("title") ?: "",
      intent.getStringExtra("body") ?: ""
    )
  }
}

object SporkNotify {
  const val CHANNEL = "spork_default"

  fun show(context: Context, id: Int, title: String, body: String) {
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
    if (android.os.Build.VERSION.SDK_INT >= 26) {
      nm.createNotificationChannel(
        android.app.NotificationChannel(CHANNEL, "Notificaciones", android.app.NotificationManager.IMPORTANCE_DEFAULT)
      )
    }
    val icon = if (context.applicationInfo.icon != 0) context.applicationInfo.icon else android.R.drawable.ic_dialog_info
    val b = androidx.core.app.NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(icon)
      .setContentTitle(title)
      .setContentText(body)
      .setAutoCancel(true)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    if (launch != null) {
      b.setContentIntent(
        android.app.PendingIntent.getActivity(
          context, id, launch,
          android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
        )
      )
    }
    nm.notify(id, b.build())
  }
}
`;

const LOCALNOTIF_KT = KT_HEADER_ERR + String.raw`
private fun granted(): Boolean =
  Build.VERSION.SDK_INT < 33 ||
  context.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED

private fun ensurePerm(then: (Boolean) -> Unit) {
  if (granted()) { then(true); return }
  val act = context as android.app.Activity
  SporkHost.permCallbacks[7301] = then
  act.runOnUiThread { act.requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 7301) }
}

private fun alarm(): android.app.AlarmManager =
  context.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager

private fun recvIntent(): android.content.Intent =
  android.content.Intent(context, SporkNotifyReceiver::class.java)

@JavascriptInterface
fun checkPermissions(a: String): String =
  org.json.JSONObject().put("display", if (granted()) "granted" else "prompt").toString()

@JavascriptInterface
fun requestPermissions(a: String): String = try {
  val id = org.json.JSONObject(a).getString("id")
  ensurePerm { ok ->
    SporkHost.resolve(context, id, org.json.JSONObject().put("display", if (ok) "granted" else "denied").toString())
  }
  "{}"
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun schedule(a: String): String = try {
  val arr = org.json.JSONObject(a).getJSONArray("notifications")
  val ids = org.json.JSONArray()
  for (k in 0 until arr.length()) {
    val n = arr.getJSONObject(k)
    val id = n.optInt("id", (System.currentTimeMillis() % 1000000L).toInt() + k)
    val title = n.optString("title")
    val body = n.optString("body")
    val at = n.optJSONObject("schedule")?.optLong("atMs", 0L) ?: 0L
    if (at <= System.currentTimeMillis()) {
      SporkNotify.show(context, id, title, body)
    } else {
      val i = recvIntent().putExtra("id", id).putExtra("title", title).putExtra("body", body)
      val pi = android.app.PendingIntent.getBroadcast(
        context, id, i,
        android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
      )
      alarm().setAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, at, pi)
    }
    ids.put(org.json.JSONObject().put("id", id))
  }
  org.json.JSONObject().put("notifications", ids).toString()
} catch (e: Exception) { fail(e) }

@JavascriptInterface
fun cancel(a: String): String = try {
  val arr = org.json.JSONObject(a).getJSONArray("notifications")
  val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
  for (k in 0 until arr.length()) {
    val id = arr.getJSONObject(k).getInt("id")
    val pi = android.app.PendingIntent.getBroadcast(
      context, id, recvIntent(),
      android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_NO_CREATE
    )
    if (pi != null) alarm().cancel(pi)
    nm.cancel(id)
  }
  "{}"
} catch (e: Exception) { fail(e) }
`;

// ── splashscreen (sin pantalla de arranque propia: show/hide son no-op por compatibilidad) ──
const SPLASH_KT = String.raw`
@JavascriptInterface
fun show(a: String): String = "{}"

@JavascriptInterface
fun hide(a: String): String = "{}"
`;

const IMP_BUILD = ['import android.os.Build'];

export const KT_PLUGINS: Record<string, KtPluginDef> = {
  device: {
    bridge: { name: 'SporkDevice', code: DEVICE_KT, imports: IMP_BUILD },
    shim: mkShim('device', 'SporkDevice', ['getInfo', 'getId', 'getBatteryInfo', 'getLanguageCode', 'getLanguageTag']),
  },
  share: {
    bridge: { name: 'SporkShare', code: SHARE_KT, imports: [] },
    shim: mkShim('share', 'SporkShare', ['share', 'canShare']),
  },
  clipboard: {
    bridge: { name: 'SporkClipboard', code: CLIPBOARD_KT, imports: [] },
    shim: mkShim('clipboard', 'SporkClipboard', ['write', 'read']),
  },
  preferences: {
    bridge: { name: 'SporkPreferences', code: PREFERENCES_KT, imports: [] },
    shim: mkShim('preferences', 'SporkPreferences', ['get', 'set', 'remove', 'clear', 'keys'],
      "configure:function(){return Promise.resolve();}"),
  },
  network: {
    bridge: { name: 'SporkNetwork', code: NETWORK_KT, imports: [], permissions: ['android.permission.ACCESS_NETWORK_STATE'] },
    shim: mkShim('network', 'SporkNetwork', ['getStatus']),
  },
  browser: {
    bridge: { name: 'SporkBrowser', code: BROWSER_KT, imports: [] },
    shim: mkShim('browser', 'SporkBrowser', ['open', 'close']),
  },
  toast: {
    bridge: { name: 'SporkToast', code: TOAST_KT, imports: [] },
    shim: mkShim('toast', 'SporkToast', ['show']),
  },
  dialog: {
    bridge: { name: 'SporkDialog', code: DIALOG_KT, imports: [] },
    shim: mkShim('dialog', 'SporkDialog', [],
      ["alert", "confirm", "prompt"].map(k =>
        `${k}:function(o){o=o||{};o.kind='${k}';return window.__spkAsync('SporkDialog','show',o);}`).join(',')),
  },
  app: {
    bridge: { name: 'SporkApp', code: APP_KT, imports: IMP_BUILD },
    shim: mkShim('app', 'SporkApp', ['getInfo', 'getState', 'exitApp', 'minimizeApp']),
  },
  keyboard: {
    bridge: { name: 'SporkKeyboard', code: KEYBOARD_KT, imports: [] },
    shim: mkShim('keyboard', 'SporkKeyboard', ['show', 'hide']),
  },
  statusbar: {
    bridge: { name: 'SporkStatusBar', code: STATUSBAR_KT, imports: [] },
    shim: mkShim('statusbar', 'SporkStatusBar', ['setBackgroundColor', 'setStyle', 'hide', 'show']),
  },
  filesystem: {
    bridge: { name: 'SporkFilesystem', code: FILESYSTEM_KT, imports: [] },
    shim: mkShim('filesystem', 'SporkFilesystem',
      ['writeFile', 'appendFile', 'readFile', 'deleteFile', 'mkdir', 'rmdir', 'readdir', 'stat', 'getUri', 'rename', 'copy']),
  },

  geolocation: {
    bridge: {
      name: 'SporkGeolocation', code: GEOLOCATION_KT, imports: [],
      permissions: ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION'],
    },
    shim: mkShim('geolocation', 'SporkGeolocation', ['checkPermissions', 'clearWatch'],
      "watchPosition:function(o,cb){o=o||{};var id='g'+(++window.__spkSeq);window.__spkListeners[id]=function(v){if(v&&v.__error)cb(null,new Error(v.__error));else cb(v,undefined);};o.id=id;return window.__spkCall('SporkGeolocation','watchPosition',o).then(function(){return id;});}",
      ['requestPermissions', 'getCurrentPosition']).replace(
        "clearWatch:function(o){return window.__spkCall('SporkGeolocation','clearWatch',o);}",
        "clearWatch:function(o){delete window.__spkListeners[o.id];return window.__spkCall('SporkGeolocation','clearWatch',o);}"),
  },
  motion: {
    bridge: { name: 'SporkMotion', code: MOTION_KT, imports: [] },
    shim: `${PRELUDE}\nwindow.__spkDef('motion',window.__spkListenerApi('SporkMotion'));`,
  },
  camera: {
    bridge: {
      name: 'SporkCamera', code: CAMERA_KT, imports: [],
      manifestApp: [
        '    <provider',
        '      android:name="androidx.core.content.FileProvider"',
        '      android:authorities="__APPID__.sporkfiles"',
        '      android:exported="false"',
        '      android:grantUriPermissions="true">',
        '      <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/spork_file_paths"/>',
        '    </provider>',
      ].join('\n'),
      resFiles: {
        'xml/spork_file_paths.xml':
          '<?xml version="1.0" encoding="utf-8"?>\n<paths>\n  <cache-path name="spk" path="."/>\n</paths>\n',
      },
    },
    shim: mkShim('camera', 'SporkCamera', ['checkPermissions', 'requestPermissions'],
      // takePhoto / chooseFromGallery: API nueva de @capacitor/camera (≥7), sobre el mismo puente que getPhoto
      "takePhoto:function(o){o=o||{};o.source='CAMERA';o.resultType=o.resultType||'uri';return window.__spkAsync('SporkCamera','getPhoto',o).then(function(r){r.type='photo';return r;});}," +
      "chooseFromGallery:function(o){o=o||{};o.source='PHOTOS';o.resultType=o.resultType||'uri';return window.__spkAsync('SporkCamera','getPhoto',o).then(function(r){r.type='photo';return {results:[r]};});}",
      ['getPhoto']),
  },
  localnotifications: {
    bridge: {
      name: 'SporkLocalNotifications', code: LOCALNOTIF_KT, imports: IMP_BUILD,
      permissions: ['android.permission.POST_NOTIFICATIONS'],
      manifestApp: '    <receiver android:name=".SporkNotifyReceiver" android:exported="false"/>',
      extraKt: [{ name: 'SporkNotify', code: NOTIFY_RECEIVER_KT }],
    },
    shim: mkShim('localnotifications', 'SporkLocalNotifications', ['checkPermissions', 'cancel'],
      "schedule:function(o){o=o||{};(o.notifications||[]).forEach(function(n){if(n.schedule&&n.schedule.at!==undefined){n.schedule.atMs=new Date(n.schedule.at).getTime();}});return window.__spkCall('SporkLocalNotifications','schedule',o);}",
      ['requestPermissions']),
  },
  splashscreen: {
    bridge: { name: 'SporkSplashScreen', code: SPLASH_KT, imports: [] },
    shim: mkShim('splashscreen', 'SporkSplashScreen', ['show', 'hide']),
  },
};
