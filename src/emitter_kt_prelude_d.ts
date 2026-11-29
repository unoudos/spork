// emitter_kt_prelude_d.ts — funciones de librería de Spork que faltaban en el runtime Kotlin (JVM nativo).
// Cada entrada es código Kotlin autocontenido (sin depender de otros bloques del runtime). El emitter solo incluye
// las que el programa llama y que el .spk/runtime no define ya (ver KT_PRELUDE_D en emitter_kt.ts).
// Todas trabajan con Any? igual que el resto del runtime dinámico.

export const KT_PRELUDE_D: Record<string, string> = {

__pd_core: `
private fun __pd_str(x: Any?): String = when (x) {
    null -> "nil"
    is Double -> if (x == Math.floor(x) && !x.isInfinite() && Math.abs(x) < 1e15) x.toLong().toString() else x.toString()
    is Map<*, *> -> x.entries.joinToString(", ", "{ ", " }") { "\\"" + it.key + "\\": " + __pd_json(it.value) }
    is Iterable<*> -> x.joinToString(", ", "[", "]") { __pd_json(it) }
    else -> x.toString()
}
private fun __pd_json(x: Any?): String = when (x) {
    null -> "null"
    is String -> "\\"" + x.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"").replace("\\n", "\\\\n") + "\\""
    is Map<*, *> -> x.entries.joinToString(", ", "{", "}") { "\\"" + it.key + "\\": " + __pd_json(it.value) }
    is Iterable<*> -> x.joinToString(", ", "[", "]") { __pd_json(it) }
    else -> x.toString()
}
private fun __pd_pretty(x: Any?, ind: Int): String {
    val pad = "  ".repeat(ind + 1); val end = "  ".repeat(ind)
    return when (x) {
        is Map<*, *> -> if (x.isEmpty()) "{}" else x.entries.joinToString(",\\n", "{\\n", "\\n$end}") { pad + "\\"" + it.key + "\\": " + __pd_pretty(it.value, ind + 1) }
        is Iterable<*> -> { val l = x.toList(); if (l.isEmpty()) "[]" else l.joinToString(",\\n", "[\\n", "\\n$end]") { pad + __pd_pretty(it, ind + 1) } }
        else -> __pd_json(x)
    }
}
private fun __pd_num(x: Any?): Double = when (x) { is Number -> x.toDouble(); is String -> x.trim().toDoubleOrNull() ?: 0.0; is Boolean -> if (x) 1.0 else 0.0; else -> 0.0 }
private fun __pd_truthy(x: Any?): Boolean = when (x) { null -> false; is Boolean -> x; is Number -> x.toDouble() != 0.0; is String -> x.isNotEmpty(); is Collection<*> -> x.isNotEmpty(); is Map<*, *> -> x.isNotEmpty(); else -> true }
private fun __pd_call1(f: Any?, a: Any?): Any? = when (f) {
    is Function1<*, *> -> (f as (Any?) -> Any?)(a)
    is Function0<*> -> (f as () -> Any?)()
    else -> null
}
private fun __pd_call2(f: Any?, a: Any?, b: Any?): Any? = when (f) {
    is Function2<*, *, *> -> (f as (Any?, Any?) -> Any?)(a, b)
    is Function1<*, *> -> (f as (Any?) -> Any?)(a)
    else -> null
}
`,

__pdTruthy: `fun __pdTruthy(x: Any?): Boolean = when (x) { null -> false; is Boolean -> x; is Number -> x.toDouble() != 0.0; is String -> x.isNotEmpty(); is Collection<*> -> x.isNotEmpty(); is Map<*, *> -> x.isNotEmpty(); else -> true }`,
defined_q: `fun defined_q(x: Any?): Boolean = x != null`,
empty_q: `fun empty_q(x: Any?): Boolean = when (x) { null -> true; is String -> x.isEmpty(); is Collection<*> -> x.isEmpty(); is Map<*, *> -> x.isEmpty(); else -> false }`,
dig: `fun dig(h: Any?, vararg keys: Any?): Any? { var c: Any? = h; for (k in keys) { c = when (c) { is Map<*, *> -> c[k.toString()] ?: c[k]; is List<*> -> c.getOrNull(__pd_num(k).toInt()); else -> null } }; return c }`,
__sporkDestr: `fun __sporkDestr(x: Any?): List<List<Any?>> = when (x) {
    is Map<*, *> -> x.entries.map { listOf(it.key, it.value) }
    is Iterable<*> -> x.map { e -> if (e is List<*>) (e as List<Any?>) + List(Math.max(0, 2 - e.size)) { null } else if (e is Map.Entry<*, *>) listOf(e.key, e.value) else listOf(e, null) }
    else -> emptyList()
}`,
__sporkDestr1: `fun __sporkDestr1(x: Any?): List<Any?> = when (x) {
    is Pair<*, *> -> listOf(x.first, x.second)
    is Triple<*, *, *> -> listOf(x.first, x.second, x.third)
    is List<*> -> x as List<Any?>
    is Map<*, *> -> x.values.toList()
    else -> listOf(x)
}`,
base64_encode: `fun base64_encode(s: Any?): String = java.util.Base64.getEncoder().encodeToString(s.toString().toByteArray())`,
base64_decode: `fun base64_decode(s: Any?): String = String(java.util.Base64.getDecoder().decode(s.toString()))`,
dns_resolve: `fun dns_resolve(h: Any?): Any? = try { java.net.InetAddress.getByName(h.toString()).hostAddress } catch (_: Exception) { null }`,
__pdIdx: `fun __pdIdx(x: Any?, i: Any?): Any? = when (x) { is Map<*, *> -> x[i]; is List<*> -> (i as? Number)?.toInt()?.let { n -> if (n < 0) x.getOrNull(x.size + n) else x.getOrNull(n) }; is String -> (i as? Number)?.toInt()?.let { n -> (if (n < 0) x.getOrNull(x.length + n) else x.getOrNull(n))?.toString() }; else -> null }`,
__pdContains: `fun __pdContains(x: Any?, y: Any?): Boolean = when (x) { is String -> x.contains(y.toString()); is Map<*, *> -> x.containsKey(y); is Iterable<*> -> x.contains(y); else -> false }`,
__pd_bigclamp: `private fun __pd_big(x: Any?): java.math.BigInteger = when (x) { is java.math.BigInteger -> x; is Number -> java.math.BigInteger.valueOf(x.toLong()); else -> java.math.BigInteger.valueOf(__pd_num(x).toLong()) }\nfun java.math.BigInteger.coerceIn(lo: Any?, hi: Any?): java.math.BigInteger = this.max(__pd_big(lo)).min(__pd_big(hi))`,
__pdRange: `fun __pdRange(a: Any?, b: Any?, step: Any?): IntProgression {
    val s = __pd_num(step).toInt(); val x = __pd_num(a).toInt(); val y = __pd_num(b).toInt()
    return if (s > 0) (x until y step s) else if (s < 0) (x downTo (y + 1) step -s) else (x until y)
}`,
__pdShow: `fun __pdShow(x: Any?): String = if (x is String) x else __pd_ins(x, 0)`,
__pd_ins: `private fun __pd_numstr(d: Double): String =
    if (d.isNaN()) "NaN" else if (d.isInfinite()) (if (d > 0) "Infinity" else "-Infinity")
    else if (d == Math.floor(d) && Math.abs(d) < 1e21) java.math.BigDecimal(d).toBigInteger().toString() else d.toString()
private fun __pd_ins(x: Any?, lv: Int): String {
    val pad = "  ".repeat(lv + 1); val end = "  ".repeat(lv)
    return when (x) {
        null -> "null"
        is String -> "\\"" + x.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"").replace("\\n", "\\\\n") + "\\""
        is Double -> __pd_numstr(x)
        is Float -> __pd_numstr(x.toDouble())
        is Map<*, *> -> if (x.isEmpty()) "{}" else x.entries.joinToString("", "{\\n", end + "}") { e ->
            val k = e.key.toString(); val kk = if (Regex("[A-Za-z_$][A-Za-z0-9_$]*").matches(k)) k else "\\"" + k + "\\""
            pad + kk + ": " + __pd_ins(e.value, lv + 1) + ",\\n" }
        is Iterable<*> -> {
            val items = x.map { __pd_ins(it, lv + 1) }
            if (items.isEmpty()) "[]"
            else {
                val one = "[ " + items.joinToString(", ") + " ]"
                if (items.size <= 6 && one.length <= 72 || items.any { it.contains('\\n') }) one
                else {
                    val sb = StringBuilder("[\\n"); var line = StringBuilder(pad)
                    for ((i, it) in items.withIndex()) {
                        val piece = it + (if (i < items.size - 1) "," else "")
                        if (line.length > pad.length && line.length + 1 + piece.length > 80) { sb.append(line).append("\\n"); line = StringBuilder(pad) }
                        if (line.length > pad.length) line.append(" ")
                        line.append(piece)
                    }
                    sb.append(line).append("\\n").append(end).append("]").toString()
                }
            }
        }
        else -> x.toString()
    }
}`,
__pdNumStr: `fun __pdNumStr(x: Any?): String = if (x is Double) __pd_ins(x, 0) else if (x is Float) __pd_ins(x.toDouble(), 0) else x.toString()`,
pp: `fun pp(x: Any?): Any? { println(__pd_pretty(x, 0)); return null }`,
warn: `fun warn(x: Any?): Any? { System.err.println(__pd_str(x)); return null }`,
sprintf: `fun sprintf(fmt: Any?, vararg args: Any?): String {
    var s = fmt.toString()
    for ((i, a) in args.withIndex()) s = s.replace("{" + i + "}", __pd_str(a))
    return s
}`,
format: `fun format(fmt: Any?, vararg args: Any?): String = sprintf(fmt, *args)`,
repeat_: `fun repeat_(s: Any?, n: Any?): String = s.toString().repeat(__pd_num(n).toInt().coerceAtLeast(0))`,
to_hex: `fun to_hex(n: Any?): String = java.lang.Long.toString(__pd_num(n).toLong(), 16)`,
from_hex: `fun from_hex(s: Any?): Any? { val v = java.lang.Long.parseLong(s.toString().trim().removePrefix("0x"), 16); return if (v in Int.MIN_VALUE..Int.MAX_VALUE) v.toInt() else v }`,
unichr: `fun unichr(n: Any?): String = String(Character.toChars(__pd_num(n).toInt()))`,
chars: `fun chars(s: Any?): MutableList<Any?> = s.toString().map { it.toString() as Any? }.toMutableList()`,
chomp: `fun chomp(s: Any?): String = s.toString().removeSuffix("\\n").removeSuffix("\\r")`,

is_int_q: `fun is_int_q(x: Any?): Boolean = x is Int || x is Long || x is java.math.BigInteger`,
is_float_q: `fun is_float_q(x: Any?): Boolean = x is Double || x is Float`,
is_str_q: `fun is_str_q(x: Any?): Boolean = x is String`,
is_bool_q: `fun is_bool_q(x: Any?): Boolean = x is Boolean`,
is_hash_q: `fun is_hash_q(x: Any?): Boolean = x is Map<*, *>`,
is_array_q: `fun is_array_q(x: Any?): Boolean = x is List<*>`,
nil_q: `fun nil_q(x: Any?): Boolean = x == null`,
not_nil_q: `fun not_nil_q(x: Any?): Boolean = x != null`,
odd_q: `fun odd_q(x: Any?): Boolean = __pd_num(x).toLong() % 2L != 0L`,
even_q: `fun even_q(x: Any?): Boolean = __pd_num(x).toLong() % 2L == 0L`,
int64: `fun int64(x: Any?): Long = __pd_num(x).toLong()`,
type: `fun type(x: Any?): String = when (x) {
    null -> "nil"; is Boolean -> "bool"; is Int, is Long, is java.math.BigInteger -> "int"; is Number -> "float"
    is String -> "str"; is Map<*, *> -> "hash"; is List<*> -> "array"; is Function<*> -> "function"; else -> x.javaClass.simpleName
}`,

shift: `fun shift(a: Any?): Any? { val l = a as MutableList<Any?>; return if (l.isEmpty()) null else l.removeAt(0) }`,
unshift: `fun unshift(a: Any?, x: Any?): Any? { (a as MutableList<Any?>).add(0, x); return a }`,
sample: `fun sample(a: Any?): Any? { val l = a as List<Any?>; return if (l.isEmpty()) null else l[java.util.concurrent.ThreadLocalRandom.current().nextInt(l.size)] }`,
reject: `fun reject(a: Any?, f: ((Any?) -> Any?)? = null): MutableList<Any?> = (a as Iterable<Any?>).filter { !__pd_truthy(if (f == null) it else f(it)) }.toMutableList()`,
pluck: `fun pluck(a: Any?, key: Any?): MutableList<Any?> = (a as Iterable<Any?>).map { (it as? Map<*, *>)?.get(key.toString()) }.toMutableList()`,
transform_keys: `fun transform_keys(h: Any?, f: (Any?) -> Any?): MutableMap<String, Any?> { val r = LinkedHashMap<String, Any?>(); for ((k, v) in (h as Map<*, *>)) r[f(k).toString()] = v; return r }`,
to_a: `fun to_a(h: Any?): MutableList<Any?> = when (h) { is Map<*, *> -> h.entries.map { mutableListOf(it.key, it.value) as Any? }.toMutableList(); is Iterable<*> -> h.toMutableList(); else -> mutableListOf(h) }`,
deep_merge: `fun deep_merge(a: Any?, b: Any?): MutableMap<String, Any?> {
    val r = LinkedHashMap<String, Any?>(); for ((k, v) in (a as Map<*, *>)) r[k.toString()] = v
    for ((k, v) in (b as Map<*, *>)) { val o = r[k.toString()]; r[k.toString()] = if (o is Map<*, *> && v is Map<*, *>) deep_merge(o, v) else v }
    return r
}`,

await_all: `fun await_all(a: Any?): Any? = a`,
await_map: `fun await_map(a: Any?, f: (Any?) -> Any?): MutableList<Any?> = (a as Iterable<Any?>).map { f(it) }.toMutableList()`,
await_filter: `fun await_filter(a: Any?, f: (Any?) -> Any?): MutableList<Any?> = (a as Iterable<Any?>).filter { __pd_truthy(f(it)) }.toMutableList()`,
fetch_json: `fun fetch_json(url: Any?): Any? {
    val txt = java.net.URI.create(url.toString()).toURL().openConnection().apply { setRequestProperty("User-Agent", "Mozilla/5.0"); connectTimeout = 10000; readTimeout = 10000 }.getInputStream().bufferedReader(Charsets.UTF_8).readText()
    return __sporkFromJson(txt)
}`,

sha256: `fun sha256(s: Any?): String = java.security.MessageDigest.getInstance("SHA-256").digest(s.toString().toByteArray()).joinToString("") { "%02x".format(it) }`,
sha1: `fun sha1(s: Any?): String = java.security.MessageDigest.getInstance("SHA-1").digest(s.toString().toByteArray()).joinToString("") { "%02x".format(it) }`,
md5: `fun md5(s: Any?): String = java.security.MessageDigest.getInstance("MD5").digest(s.toString().toByteArray()).joinToString("") { "%02x".format(it) }`,
read_bytes: `fun read_bytes(p: Any?): MutableList<Any?> = java.io.File(p.toString()).readBytes().map { (it.toInt() and 0xff) as Any? }.toMutableList()`,
write_bytes: `fun write_bytes(p: Any?, b: Any?): Any? { java.io.File(p.toString()).writeBytes(ByteArray((b as List<Any?>).size) { i -> __pd_num(b[i]).toInt().toByte() }); return null }`,
zip_create: `fun zip_create(files: Any?, out: Any?): Any? {
    java.util.zip.ZipOutputStream(java.io.FileOutputStream(out.toString())).use { z ->
        for (f in (files as Iterable<Any?>)) { val file = java.io.File(f.toString()); z.putNextEntry(java.util.zip.ZipEntry(file.name)); z.write(file.readBytes()); z.closeEntry() }
    }
    return out
}`,
zip_extract: `fun zip_extract(zip: Any?, dest: Any?): Any? {
    val d = java.io.File(dest.toString()); d.mkdirs()
    java.util.zip.ZipInputStream(java.io.FileInputStream(zip.toString())).use { z ->
        var e = z.nextEntry
        while (e != null) { val f = java.io.File(d, e.name).canonicalFile; if (f.path.startsWith(d.canonicalPath)) { if (e.isDirectory) f.mkdirs() else { f.parentFile?.mkdirs(); f.writeBytes(z.readBytes()) } }; e = z.nextEntry }
    }
    return dest
}`,
zip_list: `fun zip_list(zip: Any?): MutableList<Any?> = java.util.zip.ZipFile(zip.toString()).use { z -> z.entries().toList().map { it.name as Any? }.toMutableList() }`,

f_lines: `fun f_lines(p: Any?): MutableList<Any?> = java.io.File(p.toString()).readLines().map { it as Any? }.toMutableList()`,
f_glob: `fun f_glob(pat: Any?): MutableList<Any?> {
    val p = pat.toString(); val i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\\\'))
    val dir = java.io.File(if (i >= 0) p.substring(0, i) else "."); val g = if (i >= 0) p.substring(i + 1) else p
    val m = java.nio.file.FileSystems.getDefault().getPathMatcher("glob:" + g)
    return (dir.listFiles() ?: arrayOf()).filter { m.matches(java.nio.file.Paths.get(it.name)) }.map { (if (i >= 0) p.substring(0, i + 1) else "") + it.name as Any? }.sortedBy { it.toString() }.toMutableList()
}`,
read_csv: `fun read_csv(p: Any?): MutableList<Any?> {
    val lines = java.io.File(p.toString()).readLines().filter { it.isNotBlank() }
    if (lines.isEmpty()) return mutableListOf()
    val head = lines[0].split(","); val out = mutableListOf<Any?>()
    for (l in lines.drop(1)) { val c = l.split(","); val m = LinkedHashMap<String, Any?>(); for ((i, h) in head.withIndex()) m[h.trim()] = c.getOrNull(i)?.trim(); out.add(m) }
    return out
}`,
write_csv: `fun write_csv(p: Any?, rows: Any?): Any? {
    val l = (rows as List<Any?>).map { it as Map<*, *> }; if (l.isEmpty()) { java.io.File(p.toString()).writeText(""); return null }
    val head = l[0].keys.map { it.toString() }
    java.io.File(p.toString()).writeText((listOf(head.joinToString(",")) + l.map { r -> head.joinToString(",") { (r[it] ?: "").toString() } }).joinToString("\\n") + "\\n")
    return null
}`,

path_extension: `fun path_extension(p: Any?): String { val n = java.io.File(p.toString()).name; val i = n.lastIndexOf('.'); return if (i > 0) n.substring(i) else "" }`,
path_name: `fun path_name(p: Any?): String = java.io.File(p.toString()).nameWithoutExtension`,
path_noextension: `fun path_noextension(p: Any?): String = java.io.File(p.toString()).nameWithoutExtension`,
path_absolute: `fun path_absolute(p: Any?): String = java.io.File(p.toString()).absolutePath`,
path_relative: `fun path_relative(p: Any?, base: Any?): String = java.io.File(base.toString()).toPath().toAbsolutePath().normalize().relativize(java.io.File(p.toString()).toPath().toAbsolutePath().normalize()).toString().replace('\\\\', '/')`,
path_exists_q: `fun path_exists_q(p: Any?): Boolean = java.io.File(p.toString()).exists()`,
path_combine: `fun path_combine(vararg parts: Any?): String = parts.joinToString("/") { it.toString().trim('/', '\\\\') }`,

today: `fun today(): Any? = java.time.LocalDate.now()`,
date_parse: `fun date_parse(s: Any?): Any? = try { java.time.LocalDate.parse(s.toString().take(10)) } catch (_: Exception) { null }`,
date_format: `fun date_format(d: Any?, mode: Any? = "iso"): String {
    val x = d as? java.time.LocalDate ?: java.time.LocalDate.now()
    return when (mode.toString()) {
        "short" -> x.format(java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.SHORT))
        "medium" -> x.format(java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM))
        "long" -> x.format(java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.LONG))
        "iso" -> x.toString()
        else -> try { x.format(java.time.format.DateTimeFormatter.ofPattern(mode.toString())) } catch (_: Exception) { x.toString() }
    }
}`,
date_add: `fun date_add(d: Any?, days: Any?): Any? = ((d as? java.time.LocalDate) ?: java.time.LocalDate.now()).plusDays(__pd_num(days).toLong())`,
date_diff: `fun date_diff(a: Any?, b: Any?): Any? = java.time.temporal.ChronoUnit.DAYS.between((a as? java.time.LocalDate) ?: java.time.LocalDate.now(), (b as? java.time.LocalDate) ?: java.time.LocalDate.now()).toInt()`,
date_before_q: `fun date_before_q(a: Any?, b: Any?): Boolean = ((a as java.time.LocalDate)).isBefore(b as java.time.LocalDate)`,
date_after_q: `fun date_after_q(a: Any?, b: Any?): Boolean = ((a as java.time.LocalDate)).isAfter(b as java.time.LocalDate)`,

whoami: `fun whoami(): String = System.getProperty("user.name") ?: ""`,
hostname: `fun hostname(): String = try { java.net.InetAddress.getLocalHost().hostName } catch (_: Exception) { System.getenv("HOSTNAME") ?: System.getenv("COMPUTERNAME") ?: "localhost" }`,
my_ip: `fun my_ip(): String = try { java.net.InetAddress.getLocalHost().hostAddress } catch (_: Exception) { "127.0.0.1" }`,
exec: `fun exec(cmd: Any?): String {
    val win = System.getProperty("os.name").lowercase().contains("win")
    val p = ProcessBuilder(if (win) listOf("cmd", "/c", cmd.toString()) else listOf("sh", "-c", cmd.toString())).redirectErrorStream(true).start()
    val out = p.inputStream.bufferedReader().readText(); p.waitFor(); return out.trimEnd()
}`,
run_: `fun run_(cmd: Any?, vararg args: Any?): String {
    val p = ProcessBuilder(listOf(cmd.toString()) + args.map { it.toString() }).redirectErrorStream(true).start()
    val out = p.inputStream.bufferedReader().readText(); p.waitFor(); return out.trimEnd()
}`,
run_args: `fun run_args(cmd: Any?, args: Any?): String = run_(cmd, *((args as? List<Any?>) ?: listOf()).toTypedArray())`,
run_lines: `fun run_lines(cmd: Any?, args: Any?): MutableList<Any?> = run_args(cmd, args).lines().map { it as Any? }.toMutableList()`,
port_open_q: `fun port_open_q(host: Any?, port: Any?): Boolean = try { java.net.Socket().use { it.connect(java.net.InetSocketAddress(host.toString(), __pd_num(port).toInt()), 800); true } } catch (_: Exception) { false }`,
ping_q: `fun ping_q(host: Any?): Boolean = try { java.net.InetAddress.getByName(host.toString()).isReachable(1500) } catch (_: Exception) { false }`,
service_q: `fun service_q(name: Any?): Boolean = try { val win = System.getProperty("os.name").lowercase().contains("win")
    val p = ProcessBuilder(if (win) listOf("sc", "query", name.toString()) else listOf("systemctl", "is-active", "--quiet", name.toString())).redirectErrorStream(true).start()
    val o = p.inputStream.bufferedReader().readText(); p.waitFor() == 0 && (!win || o.contains("RUNNING")) } catch (_: Exception) { false }`,
ps_list: `fun ps_list(): MutableList<Any?> = ProcessHandle.allProcesses().map { (it.info().command().orElse("") .substringAfterLast('/').substringAfterLast('\\\\')) as Any? }.filter { it.toString().isNotEmpty() }.toList().toMutableList()`,
ps_exists_q: `fun ps_exists_q(name: Any?): Boolean = ProcessHandle.allProcesses().anyMatch { it.info().command().orElse("").endsWith(name.toString()) }`,
ps_kill: `fun ps_kill(name: Any?): Any? { ProcessHandle.allProcesses().filter { it.info().command().orElse("").endsWith(name.toString()) }.forEach { it.destroy() }; return null }`,
__pd_procs: `private val __pd_procs = HashMap<String, Process>()`,
ps_start: `fun ps_start(cmd: Any?, vararg args: Any?): Any? { val p = ProcessBuilder(listOf(cmd.toString()) + args.map { it.toString() }).redirectErrorStream(true).start(); __pd_procs[cmd.toString()] = p; return p.pid().toInt() }`,
ps_wait: `fun ps_wait(name: Any?): Any? { val p = __pd_procs[name.toString()]; return p?.waitFor() }`,
ps_output: `fun ps_output(name: Any?): String = __pd_procs[name.toString()]?.let { if (it.isAlive) "" else it.inputStream.bufferedReader().readText() } ?: ""`,
};
