// Generado por Spork (target kt) desde sstv_kt.spk
// No editar a mano — se regenera en cada compilación con: spork build kt sstv_kt.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD", "UNNECESSARY_NOT_NULL_ASSERTION")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

private fun __sporkNum(v: Any?): Double = when (v) {
    is Int -> v.toDouble()
    is Long -> v.toDouble()
    is Double -> v
    is Float -> v.toDouble()
    is java.math.BigInteger -> v.toDouble()
    is String -> v.toDoubleOrNull() ?: 0.0
    is Boolean -> if (v) 1.0 else 0.0
    else -> 0.0
}
@Suppress("EXTENSION_SHADOWED_BY_MEMBER")
private operator fun <T> List<T>.get(i: Any?): T = this[__sporkNum(i).toInt()]
private operator fun <T> MutableList<T>.set(i: Any?, v: T) { this[__sporkNum(i).toInt()] = v }
private fun __sporkBig(v: Any?): java.math.BigInteger = when (v) {
    is java.math.BigInteger -> v
    is Int -> java.math.BigInteger.valueOf(v.toLong())
    is Long -> java.math.BigInteger.valueOf(v)
    is Double -> v.toBigDecimal().toBigInteger()
    is Float -> v.toDouble().toBigDecimal().toBigInteger()
    is String -> v.toBigIntegerOrNull() ?: java.math.BigInteger.ZERO
    is Boolean -> if (v) java.math.BigInteger.ONE else java.math.BigInteger.ZERO
    else -> java.math.BigInteger.ZERO
}
private fun sporkAdd(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) + __sporkBig(b)
    a is String || b is String -> "${a}${b}"
    a is Int && b is Int       -> a + b
    else                        -> __sporkNum(a) + __sporkNum(b)
}
private fun sporkSub(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) - __sporkBig(b)
    a is Int && b is Int -> a - b
    else -> __sporkNum(a) - __sporkNum(b)
}
private fun sporkMul(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) * __sporkBig(b)
    a is Int && b is Int -> a * b
    else -> __sporkNum(a) * __sporkNum(b)
}
private fun sporkDiv(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> {
        val bb = __sporkBig(b)
        if (bb == java.math.BigInteger.ZERO) 0.0 else __sporkBig(a) / bb
    }
    a is Int && b is Int && b != 0 && a % b == 0 -> a / b
    else -> __sporkNum(a) / __sporkNum(b)
}
private fun sporkLt(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) < __sporkBig(b) else __sporkNum(a) < __sporkNum(b)
private fun sporkGt(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) > __sporkBig(b) else __sporkNum(a) > __sporkNum(b)
private fun sporkLte(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) <= __sporkBig(b) else __sporkNum(a) <= __sporkNum(b)
private fun sporkGte(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) >= __sporkBig(b) else __sporkNum(a) >= __sporkNum(b)

// ── Runtime JSON — sin dependencias externas (Gson no está disponible) ──────
private fun __sporkJsonEscape(s: String): String {
    val sb = StringBuilder()
    for (c in s) {
        when (c) {
            '"' -> sb.append("\\\"")
            '\\' -> sb.append("\\\\")
            '\n' -> sb.append("\\n")
            '\r' -> sb.append("\\r")
            '\t' -> sb.append("\\t")
            else -> sb.append(c)
        }
    }
    return sb.toString()
}
private fun __sporkToJson(v: Any?): String = when (v) {
    null -> "null"
    is String -> "\"" + __sporkJsonEscape(v) + "\""
    is Boolean -> v.toString()
    is Int, is Long, is Double, is Float, is java.math.BigInteger -> v.toString()
    is Map<*, *> -> "{" + v.entries.joinToString(",") { (k, vv) -> "\"" + __sporkJsonEscape(k.toString()) + "\":" + __sporkToJson(vv) } + "}"
    is List<*> -> "[" + v.joinToString(",") { __sporkToJson(it) } + "]"
    else -> "\"" + __sporkJsonEscape(v.toString()) + "\""
}
private class __SporkJsonParser(val s: String) {
    var i = 0
    fun parse(): Any? { skipWs(); return parseValue() }
    private fun skipWs() { while (i < s.length && s[i].isWhitespace()) i++ }
    private fun parseValue(): Any? {
        skipWs()
        return when {
            i >= s.length -> null
            s[i] == '{' -> parseObject()
            s[i] == '[' -> parseArray()
            s[i] == '"' -> parseString()
            s.startsWith("true", i) -> { i += 4; true }
            s.startsWith("false", i) -> { i += 5; false }
            s.startsWith("null", i) -> { i += 4; null }
            else -> parseNumber()
        }
    }
    private fun parseObject(): MutableMap<String, Any?> {
        val m = mutableMapOf<String, Any?>()
        i++
        skipWs()
        if (i < s.length && s[i] == '}') { i++; return m }
        while (true) {
            skipWs()
            val k = parseString()
            skipWs(); i++
            m[k] = parseValue()
            skipWs()
            if (i < s.length && s[i] == ',') { i++; continue }
            break
        }
        skipWs(); i++
        return m
    }
    private fun parseArray(): MutableList<Any?> {
        val l = mutableListOf<Any?>()
        i++
        skipWs()
        if (i < s.length && s[i] == ']') { i++; return l }
        while (true) {
            l.add(parseValue())
            skipWs()
            if (i < s.length && s[i] == ',') { i++; continue }
            break
        }
        skipWs(); i++
        return l
    }
    private fun parseString(): String {
        i++
        val sb = StringBuilder()
        while (i < s.length && s[i] != '"') {
            if (s[i] == '\\' && i + 1 < s.length) {
                i++
                when (s[i]) {
                    'n' -> sb.append('\n')
                    't' -> sb.append('\t')
                    'r' -> sb.append('\r')
                    else -> sb.append(s[i])
                }
            } else sb.append(s[i])
            i++
        }
        i++
        return sb.toString()
    }
    private fun parseNumber(): Any {
        val start = i
        if (i < s.length && (s[i] == '-' || s[i] == '+')) i++
        while (i < s.length && (s[i].isDigit() || s[i] == '.' || s[i] == 'e' || s[i] == 'E' || s[i] == '+' || s[i] == '-')) i++
        val numStr = s.substring(start, i)
        return if (numStr.contains('.') || numStr.contains('e') || numStr.contains('E')) numStr.toDouble()
               else (numStr.toIntOrNull() ?: numStr.toLong())
    }
}
private fun __sporkFromJson(s: String): Any? = __SporkJsonParser(s).parse()

// ── Arrays tipados (Float32Array, Float64Array, Uint8ClampedArray, Int32Array) ──
class SporkTyped(val kind: Int, n: Int) {
    val d = DoubleArray(n)
    val size: Int get() = d.size
    val length: Int get() = d.size
    fun st(x: Double): Double = when (kind) {
        0 -> x.toFloat().toDouble()
        2 -> if (x.isNaN() || x <= 0.0) 0.0 else if (x >= 255.0) 255.0 else Math.rint(x)
        3 -> if (x.isNaN() || x.isInfinite()) 0.0 else x.toLong().toInt().toDouble()
        else -> x
    }
    operator fun get(i: Int): Double = if (i >= 0 && i < d.size) d[i] else Double.NaN
    operator fun set(i: Int, v: Double) { if (i >= 0 && i < d.size) d[i] = st(v) }
    operator fun get(i: Any?): Any? { val k = __sporkNum(i).toInt(); return if (k >= 0 && k < d.size) d[k] else null }
    operator fun set(i: Any?, v: Any?) { val k = __sporkNum(i).toInt(); if (k >= 0 && k < d.size) d[k] = st(__sporkNum(v)) }
    override fun toString(): String = d.joinToString(",")
}
private fun __sporkTypedNew(kind: Int, a: Any?): SporkTyped {
    if (a is SporkTyped) { val t = SporkTyped(kind, a.d.size); for (i in a.d.indices) t.d[i] = t.st(a.d[i]); return t }
    if (a is List<*>) { val t = SporkTyped(kind, a.size); for (i in a.indices) t.d[i] = t.st(__sporkNum(a[i])); return t }
    return SporkTyped(kind, __sporkNum(a).toInt())
}
fun Float32Array(a: Any? = 0): SporkTyped = __sporkTypedNew(0, a)
fun Float64Array(a: Any? = 0): SporkTyped = __sporkTypedNew(1, a)
fun Uint8ClampedArray(a: Any? = 0): SporkTyped = __sporkTypedNew(2, a)
fun Int32Array(a: Any? = 0): SporkTyped = __sporkTypedNew(3, a)
// índice relativo estilo JS (negativo cuenta desde el final; se recorta a [0, len])
private fun __sporkRel(v: Any?, len: Int, def: Int): Int {
    if (v == null) return def
    val x = __sporkNum(v)
    return (if (x.isNaN()) 0.0 else if (x < 0) maxOf(0.0, len + x) else minOf(x, len.toDouble())).toInt()
}
@Suppress("UNCHECKED_CAST")
private fun __sporkSliceAny(v: Any?, a: Any? = null, b: Any? = null): Any? = when (v) {
    is String -> { val s = __sporkRel(a, v.length, 0); val e = __sporkRel(b, v.length, v.length); if (s < e) v.substring(s, e) else "" }
    is SporkTyped -> { val s = __sporkRel(a, v.d.size, 0); val e = maxOf(s, __sporkRel(b, v.d.size, v.d.size)); val t = SporkTyped(v.kind, e - s); for (i in 0 until e - s) t.d[i] = v.d[s + i]; t }
    is List<*> -> { val s = __sporkRel(a, v.size, 0); val e = __sporkRel(b, v.size, v.size); if (s < e) (v as List<Any?>).subList(s, e).toMutableList() else mutableListOf<Any?>() }
    else -> v
}
private fun __sporkTypedProp(o: SporkTyped, prop: String): Any? = when (prop) {
    "length", "size" -> o.d.size
    "set" -> ({ a: Array<Any?> ->
        val src = a[0]; val off = if (a.size > 1) __sporkNum(a[1]).toInt() else 0
        val n = if (src is SporkTyped) src.d.size else (src as List<*>).size
        for (i in 0 until n) { val k = off + i; if (k >= 0 && k < o.d.size) o.d[k] = o.st(if (src is SporkTyped) src.d[i] else __sporkNum((src as List<*>)[i])) }
        null } as (Array<Any?>) -> Any?)
    "fill" -> ({ a: Array<Any?> ->
        val v = o.st(__sporkNum(a[0])); val s = __sporkRel(a.getOrNull(1), o.d.size, 0); val e = __sporkRel(a.getOrNull(2), o.d.size, o.d.size)
        for (i in s until e) o.d[i] = v
        o } as (Array<Any?>) -> Any?)
    "copyWithin" -> ({ a: Array<Any?> ->
        val t = __sporkRel(a[0], o.d.size, 0); val s = __sporkRel(a.getOrNull(1), o.d.size, 0); val e = __sporkRel(a.getOrNull(2), o.d.size, o.d.size)
        if (s < e) System.arraycopy(o.d, s, o.d, t, minOf(e - s, o.d.size - t))
        o } as (Array<Any?>) -> Any?)
    "subarray", "slice" -> ({ a: Array<Any?> -> __sporkSliceAny(o, a.getOrNull(0), a.getOrNull(1)) } as (Array<Any?>) -> Any?)
    else -> null
}

// ── Acceso a propiedad dinámico — obj.campo sobre hash o struct ────────────
private fun __sporkHtmlEscape(s: Any?): String = s.toString().replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"'.toString(), "&quot;").replace("'", "&#39;")
@Suppress("UNCHECKED_CAST")
fun __sporkProp(obj: Any?, prop: String): Any? {
    if (obj == null) return null
    if (obj is SporkTyped) return __sporkTypedProp(obj, prop)
    if (obj is Map<*, *>) return when (prop) {
        // Métodos de mapa que Spork llama como obj.method()
        "entries" -> ({ -> obj.entries.map { listOf(it.key, it.value) } } as () -> Any?)
        "keys"    -> ({ -> obj.keys.toList() } as () -> Any?)
        "values"  -> ({ -> obj.values.toList() } as () -> Any?)
        "has"     -> ({ k: Any? -> obj.containsKey(k) } as (Any?) -> Any?)
        "size", "length" -> obj.size
        else      -> obj[prop]
    }
    if (obj is List<*>) return when (prop) {
        "size", "length" -> obj.size
        "join"    -> ({ sep: Any? -> obj.joinToString(sep?.toString() ?: "") } as (Any?) -> Any?)
        "push"    -> ({ v: Any? -> (obj as MutableList<Any?>).add(v) } as (Any?) -> Any?)
        "includes", "contains" -> ({ v: Any? -> obj.contains(v) } as (Any?) -> Any?)
        "reverse" -> ({ -> (obj as MutableList<Any?>).reversed() } as () -> Any?)
        "first"   -> obj.firstOrNull()
        "last"    -> obj.lastOrNull()
        else      -> null
    }
    if (obj is String) return when (prop) {
        "length", "size" -> obj.length
        else -> null
    }
    return try {
        val field = obj.javaClass.getDeclaredField(prop)
        field.isAccessible = true
        field.get(obj)
    } catch (_: Exception) {
        // Sin campo: ¿método con ese nombre? (p. ej. proc.exited(), proc.wait_exit()) → se devuelve como función
        val m = obj.javaClass.declaredMethods.firstOrNull { it.name == prop && !it.isSynthetic }
        if (m == null) null else {
            m.isAccessible = true
            when (m.parameterCount) {
                0 -> ({ -> m.invoke(obj) } as () -> Any?)
                1 -> ({ a: Any? -> m.invoke(obj, a) } as (Any?) -> Any?)
                else -> ({ a: Any?, b: Any? -> m.invoke(obj, a, b) } as (Any?, Any?) -> Any?)
            }
        }
    }
}

// ── Indexación dinámica — obj[idx] sobre un valor sin tipo conocido ────────
private fun __sporkIndex(obj: Any?, idx: Any?): Any? = try {
    when (obj) {
        is SporkTyped -> obj[idx]
        is List<*>   -> obj[__sporkNum(idx).toInt()]
        is Map<*, *>  -> obj[idx]
        is String    -> obj[__sporkNum(idx).toInt()].toString()
        else          -> null
    }
} catch (e: Exception) { null }
@Suppress("UNCHECKED_CAST")
private fun __sporkSetIndex(obj: Any?, idx: Any?, v: Any?) {
    when (obj) {
        is SporkTyped -> obj[idx] = v
        is MutableList<*> -> (obj as MutableList<Any?>)[__sporkNum(idx).toInt()] = v
        is MutableMap<*, *> -> (obj as MutableMap<Any?, Any?>)[idx] = v
        else -> {}
    }
}

// ── Invocación dinámica de un callee arbitrario — hola()(), arr[0](), etc. ─
private fun __sporkCall(fn: Any?, args: List<Any?>): Any? {
    if (fn == null) return null
    return try {
        when (args.size) {
            0 -> (fn as Function0<Any?>)()
            1 -> (fn as Function1<Any?, Any?>)(args[0])
            2 -> (fn as Function2<Any?, Any?, Any?>)(args[0], args[1])
            3 -> (fn as Function3<Any?, Any?, Any?, Any?>)(args[0], args[1], args[2])
            4 -> (fn as Function4<Any?, Any?, Any?, Any?, Any?>)(args[0], args[1], args[2], args[3])
            else -> throw SporkError("__sporkCall: aridad no soportada (${args.size} argumentos)")
        }
    } catch (e: ClassCastException) {
        // Función vararg (::add, ::spawn…): en JVM la referencia tiene firma
        // Function1<Array<Any?>, Any?> — pasar todos los args como array.
        @Suppress("UNCHECKED_CAST")
        (fn as Function1<Any?, Any?>)(args.toTypedArray())
    }
}
// Truthiness estilo Spork/Ruby: nil y false son falsy, todo lo demás truthy.
// Usado en condiciones de if/while cuando el test es un valor dinámico (Any?).
fun __sporkTruthy(v: Any?): Boolean = v != null && v != false
// Itera un resultado dinámico como Iterable<Any?> (p.ej. el retorno de __sporkCall).
@Suppress("UNCHECKED_CAST")
fun __sporkIter(v: Any?): Iterable<Any?> = v as Iterable<Any?>
// for a in x..y step s: acumula a += s como el JS generado; Int si inicio y paso son enteros, Double si no.
fun __sporkRangeStep(from: Any?, to: Any?, excl: Boolean, step: Any?): Iterable<Any?> {
    val f = __sporkNum(from); val t = __sporkNum(to); val st = Math.abs(__sporkNum(step))
    if (st == 0.0) throw IllegalArgumentException("step 0")
    val asInt = f == Math.floor(f) && st == Math.floor(st)
    val out = ArrayList<Any?>()
    var a = f
    if (f <= t) { while (if (excl) a < t else a <= t) { out.add(if (asInt) a.toInt() else a); a += st } }
    else { while (if (excl) a > t else a >= t) { out.add(if (asInt) a.toInt() else a); a -= st } }
    return out
}
// Operadores de bits sobre valores dinámicos (semántica de 32 bits como JS).
fun __sporkBit(op: String, a: Any?, b: Any?): Any? {
    val x = __sporkNum(a).toLong().toInt()
    val y = if (b == null) 0 else __sporkNum(b).toLong().toInt()
    return when (op) { "and" -> x and y; "or" -> x or y; "xor" -> x xor y; "not" -> x.inv(); "shl" -> x shl (y and 31); "shr" -> x shr (y and 31); "ushr" -> x ushr (y and 31); else -> 0 }
}

private fun platform(): String = System.getProperty("os.name")?.lowercase()?.let {
    when { it.contains("win") -> "win32"; it.contains("mac") -> "darwin"; else -> "linux" }
} ?: "linux"
private fun f_exists_q(path: Any?): Boolean = java.io.File(path.toString()).exists()
private fun which(exe: Any?): String {
    val name = exe.toString()
    val paths = System.getenv("PATH")?.split(java.io.File.pathSeparator) ?: emptyList()
    for (dir in paths) {
        val f = java.io.File(dir, name)
        if (f.canExecute()) return f.absolutePath
    }
    return ""
}
private fun temp_file(prefix: Any?, suffix: Any?): String =
    java.io.File.createTempFile(prefix.toString(), suffix.toString()).absolutePath
private fun f_delete(path: Any?) { java.io.File(path.toString()).delete() }
private class SporkProc(private val proc: Process?, private val th: Thread? = null) {
    fun exited(): Boolean = if (th != null) !th.isAlive else !proc!!.isAlive
    fun wait_exit(): Int { if (th != null) { th.join(); return 0 }; return proc!!.waitFor() }
}
@Volatile private var __spkuiDllThread: Thread? = null
private fun __spkuiDllFind(exe: String): java.io.File? {
    val cands = ArrayList<java.io.File>()
    for (ev in listOf("SPKUI_DLL", "VSPK_DLL")) System.getenv(ev)?.let { if (it.isNotEmpty()) cands.add(java.io.File(it)) }
    val exts = if (platform() == "win32") listOf("spkui.dll", "vspk.dll") else if (platform() == "darwin") listOf("libspkui.dylib", "libvspk.dylib") else listOf("libspkui.so", "libvspk.so")
    for (ext in exts) {
        java.io.File(exe).absoluteFile.parentFile?.let { cands.add(java.io.File(it, ext)) }
        for (v in listOf("SPORK_DIR", "SPKUI_DIR", "SPKUI_DIR")) System.getenv(v)?.let { if (it.isNotEmpty()) cands.add(java.io.File(it, ext)) }
        try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile?.let { cands.add(java.io.File(it, ext)) } } catch (_: Exception) {}
        if (platform() == "win32") { cands.add(java.io.File("C:/spork/" + ext)); cands.add(java.io.File("C:/spork_studio/" + ext)) }
        cands.add(java.io.File(which(exe).let { if (it.isEmpty()) "." else it }).absoluteFile.parentFile?.let { java.io.File(it, ext) } ?: java.io.File(ext))
    }
    return cands.firstOrNull { it.isFile }
}
private fun __spkuiJnaLoader(): ClassLoader? {
    val sys = Thread.currentThread().contextClassLoader ?: ClassLoader.getSystemClassLoader()
    try { Class.forName("com.sun.jna.NativeLibrary", false, sys); return sys } catch (_: Throwable) {}
    val jarDir = try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile } catch (_: Throwable) { null }
    val home = System.getProperty("user.home")
    val tmp = System.getProperty("java.io.tmpdir")
    val cands = listOfNotNull(System.getenv("JNA_JAR")?.let { java.io.File(it) }, jarDir?.let { java.io.File(it, "jna.jar") },
        java.io.File(home, ".spork/jars/jna-5.14.0.jar"), java.io.File(tmp, "spork-jars/jna-5.14.0.jar"))
    val f = cands.firstOrNull { it.isFile } ?: return null
    return java.net.URLClassLoader(arrayOf(f.toURI().toURL()), sys)
}
private fun __spkuiLog(m: String) {
    System.err.println("[spkui] " + m)
    try { java.io.File(System.getProperty("java.io.tmpdir"), "spkui-jar.log").appendText(java.time.LocalTime.now().toString() + " " + m + "\n") } catch (_: Throwable) {}
}
private fun __spkuiDllSpawn(cmd: List<String>): SporkProc? {
    if (System.getenv("SPKUI_NO_DLL") == "1" || System.getenv("SPKUI_NO_DLL") == "1" || cmd.size != 2 || !cmd[1].endsWith(".htv")) return null
    val base = java.io.File(cmd[0]).name.lowercase()
    if (base != "spkui" && base != "spkui.exe" && base != "vspk" && base != "vspk.exe") return null
    val dll = __spkuiDllFind(cmd[0]) ?: run { __spkuiLog("no encuentro spkui.dll/spkui.dll (cmd0=" + cmd[0] + "): se usa spkui.exe"); return null }
    val fn: Any; val mth: java.lang.reflect.Method
    try {
        System.setProperty("jna.encoding", "UTF-8")
        val nlc = Class.forName("com.sun.jna.NativeLibrary", true, __spkuiJnaLoader() ?: throw ClassNotFoundException("com.sun.jna.NativeLibrary (sin jna.jar en el classpath ni en ~/.spork/jars)"))
        val nl = nlc.getMethod("getInstance", String::class.java).invoke(null, dll.absolutePath)
        fn = nl.javaClass.getMethod("getFunction", String::class.java).invoke(nl, "spkui_open")
        mth = fn.javaClass.getMethod("invokeInt", Array<Any>::class.java)
    } catch (e: Throwable) { __spkuiLog("sin dll/JNA (" + (e.cause ?: e) + "): se usa spkui.exe"); return null }
    __spkuiLog("abriendo " + cmd[1] + " con " + dll.absolutePath + " (" + dll.length() + " bytes, " + java.util.Date(dll.lastModified()) + ")")
    val t = Thread {
        val rc = try { mth.invoke(fn, arrayOf<Any?>(cmd[1], 0)) as Int } catch (e: Throwable) { __spkuiLog("excepcion " + (e.cause ?: e)); -9 }
        __spkuiLog("spkui_open devolvio " + rc)
        if (rc != 0) { __spkuiLog("se usa spkui.exe"); try { ProcessBuilder(cmd).inheritIO().start().waitFor() } catch (e: Exception) { __spkuiLog("spkui.exe tampoco: " + e) } }
    }
    t.name = "spkui-dll"; t.isDaemon = false; __spkuiDllThread = t; t.start()
    return SporkProc(null, t)
}
@Suppress("UNCHECKED_CAST")
private fun spawn(args: Any?): SporkProc {
    val cmd = (args as List<Any?>).map { it.toString() }
    __spkuiDllSpawn(cmd)?.let { return it }
    try { return SporkProc(ProcessBuilder(cmd).inheritIO().start()) }
    catch (e: java.io.IOException) { throw e }
}

private val __spkui_sse_queues  = java.util.concurrent.CopyOnWriteArrayList<java.util.concurrent.LinkedBlockingQueue<String>>()
private val __spkui_msg_queue   = java.util.concurrent.LinkedBlockingQueue<Map<String, Any?>>()
private val __spkui_state_cache = java.util.concurrent.ConcurrentHashMap<String, String>()
private var __spkui_started     = false
private fun spkui_bridge_start(port: Any?) {
    val p = __sporkNum(port).toInt()
    val srv = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", p), 0)
    srv.createContext("/events") { ex ->
        ex.responseHeaders.add("Content-Type",                "text/event-stream")
        ex.responseHeaders.add("Cache-Control",               "no-cache")
        ex.responseHeaders.add("Access-Control-Allow-Origin", "*")
        ex.sendResponseHeaders(200, 0)
        val q   = java.util.concurrent.LinkedBlockingQueue<String>()
        val out = ex.responseBody.bufferedWriter(Charsets.UTF_8)
        __spkui_sse_queues.add(q)
        for ((_, cached) in __spkui_state_cache) q.offer(cached)
        try {
            while (true) {
                val msg = q.poll(30, java.util.concurrent.TimeUnit.SECONDS)
                if (msg != null) { out.write(msg); out.flush() }
            }
        } catch (_: Exception) {}
        __spkui_sse_queues.remove(q)
    }
    srv.createContext("/cb/") { ex ->
        ex.responseHeaders.add("Access-Control-Allow-Origin",  "*")
        ex.responseHeaders.add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        if (ex.requestMethod == "OPTIONS") {
            ex.sendResponseHeaders(204, -1)
            return@createContext
        }
        val id = ex.requestURI.path.removePrefix("/cb/")
        val ok = "OK".toByteArray()
        ex.sendResponseHeaders(200, ok.size.toLong())
        ex.responseBody.use { it.write(ok) }
        __spkui_msg_queue.offer(mapOf("kind" to "cb", "id" to id))
    }
    srv.createContext("/event/") { ex ->
        ex.responseHeaders.add("Access-Control-Allow-Origin",  "*")
        ex.responseHeaders.add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        ex.responseHeaders.add("Access-Control-Allow-Headers", "*")
        if (ex.requestMethod == "OPTIONS") {
            ex.sendResponseHeaders(204, -1)
            return@createContext
        }
        val name = ex.requestURI.path.removePrefix("/event/")
        val body = ex.requestBody.readBytes().toString(Charsets.UTF_8)
        val ok = "OK".toByteArray()
        ex.sendResponseHeaders(200, ok.size.toLong())
        ex.responseBody.use { it.write(ok) }
        __spkui_msg_queue.offer(mapOf("kind" to "event", "name" to name, "body" to body))
    }
    srv.createContext("/favicon.ico") { ex ->
        ex.responseHeaders.add("Access-Control-Allow-Origin", "*")
        ex.sendResponseHeaders(204, -1)
        ex.close()
    }
    srv.executor = java.util.concurrent.Executors.newCachedThreadPool()
    srv.start()
    __spkui_started = true
}
private fun spkui_bridge_push_sse(data: Any?) {
    if (!__spkui_started) return
    val msg = "$data"
    if (msg.startsWith("event: state\n")) {
        try {
            val dataLine = msg.lineSequence().firstOrNull { it.startsWith("data:") }
            if (dataLine != null) {
                val nameMatch = Regex(""""name"\s*:\s*"([^"]+)"""").find(dataLine)
                if (nameMatch != null) __spkui_state_cache[nameMatch.groupValues[1]] = msg
            }
        } catch (_: Exception) {}
    }
    for (q in __spkui_sse_queues) q.offer(msg)
}
private fun spkui_bridge_poll(): Any? = __spkui_msg_queue.poll()
private fun spkui_bridge_icon_dir(): String = try {
    java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parent ?: ""
} catch (_: Exception) { "" }

// ── import "spkui.spk" ──────────────────────────────────────────────
val SPORK_CSS = "spork.css"
val SPORK_JS = "spork.js"
val SPORK_CSS_CDN = "https://cdn.jsdelivr.net/gh/unoudos/spork-ui@main/spork.css"
val SPORK_JS_CDN = "https://cdn.jsdelivr.net/gh/unoudos/spork-ui@main/spork.js"
val _states = mutableMapOf<String, Any?>()
val _widgets = mutableListOf<Any?>()
val _callbacks = mutableMapOf<String, Any?>()
val _events = mutableMapOf<String, Any?>()
var _cb_count = 0
var _port = 0
var _title = ""
var _width = 1024
var _height = 768
var _theme = "light"
var _accent = ""
var _token = ""
var _key_on = false
var _close_on = false
var _running = false
var _icon_line = ""
val _timers = mutableListOf<Any?>()
val _cv_ids = mutableListOf<Any?>()
val _wins = mutableListOf<Any?>()
var _win_count = 0
val _cv_logs = mutableMapOf<String, Any?>()
val _cv_prev = mutableMapOf<String, Any?>()
val _cv_n = mutableMapOf<String, Any?>()
var _cv_mouse_js = ""
fun find_spkui(): String {
    val from_env = System.getenv("SPKUI_EXE") ?: ""
    if (from_env != "" && f_exists_q(from_env)) {
        return from_env
    }
    val from_env2 = System.getenv("VSPK_EXE") ?: ""
    if (from_env2 != "" && f_exists_q(from_env2)) {
        return from_env2
    }
    for (name in mutableListOf("spkui", "vspk")) {
        val exe = if (__sporkTruthy((platform() == "win32"))) (name + ".exe") else name
        val beside_script = java.io.File(((java.io.File(((try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile?.absolutePath ?: System.getProperty("user.dir") } catch (_: Exception) { System.getProperty("user.dir") })).toString()).parent ?: "")).toString(), (exe).toString()).path
        if (f_exists_q(beside_script)) {
            return beside_script
        }
        val beside_lib = java.io.File(((try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile?.absolutePath ?: System.getProperty("user.dir") } catch (_: Exception) { System.getProperty("user.dir") })).toString(), (exe).toString()).path
        if (f_exists_q(beside_lib)) {
            return beside_lib
        }
        val in_path = which(exe)
        if (in_path != "") {
            return in_path
        }
    }
    if (platform() == "win32") {
        return "spkui.exe"
    } else {
        return "spkui"
    }
}
fun tag(t: Any?, css_class: Any?, attrs: Any?, vararg kids: Any?): Any? {
    val kids = kids.toList()
    val cls_attr = if ((css_class != "")) " class=\"${css_class}\"" else ""
    val attrs_str = ((__sporkCall(__sporkProp(attrs, "entries"), listOf<Any?>()) as Iterable<Any?>).map { __e -> ({ kv: Any? -> val k = __sporkIndex(kv, 0); val v = __sporkIndex(kv, 1); if (k == "onclick" || k == "oninput" || k == "onchange") {
        " ${k}=\"${(v).toString().replace("\"", "&quot;")}\""
    } else {
        " ${k}=\"${__sporkHtmlEscape(v)}\""
    } } as (Any?) -> Any?)(__e) }.toMutableList()).joinToString("")
    val inner_ = ((kids as Iterable<Any?>).map { __e -> ({ c: Any? -> if (((when (val __tv = (c)) { null -> "null"; is Map<*, *> -> "hash"; is MutableList<*>, is List<*> -> "array"; is String -> "string"; is Boolean -> "bool"; is Int, is Long, is Double, is Float -> "number"; else -> (__tv::class.simpleName ?: "object") }) == "hash" || (when (val __tv = (c)) { null -> "null"; is Map<*, *> -> "hash"; is MutableList<*>, is List<*> -> "array"; is String -> "string"; is Boolean -> "bool"; is Int, is Long, is Double, is Float -> "number"; else -> (__tv::class.simpleName ?: "object") }) == "object") && __sporkTruthy(__sporkProp(c, "to_html"))) {
        __sporkCall(__sporkProp(c, "to_html"), listOf<Any?>())
    } else {
        "${c}"
    } } as (Any?) -> Any?)(__e) }.toMutableList()).joinToString("\n")
    val void = t == "input" || t == "hr" || t == "br"
    if (void) {
        return "<${t}${cls_attr}${attrs_str}>"
    } else {
        if (inner_ == "") {
            return "<${t}${cls_attr}${attrs_str}></${t}>"
        } else {
            return "<${t}${cls_attr}${attrs_str}>\n${inner_}\n</${t}>"
        }
    }
    return null
}
fun Card(vararg kids: Any?): Any? {
    val kids = kids.toList()
    return tag("div", "sz-card", mutableMapOf<String, Any?>(), *kids.toTypedArray())
}
fun H1(c: Any?): Any? {
    return tag("h1", "sz-h1", mutableMapOf<String, Any?>(), c)
}
fun P(c: Any?): Any? {
    return tag("p", "sz-p", mutableMapOf<String, Any?>(), c)
}
fun Button(text: Any?, js: Any? = "", variant: Any? = "filled", size: Any? = ""): Any? {
    val css_class = "sz-btn sz-btn-${variant}${if ((size != "")) " sz-btn-${size}" else ""}"
    val attrs = if ((js != "")) mutableMapOf<String, Any?>("data-ripple" to "", "onclick" to js) else mutableMapOf<String, String>("data-ripple" to "")
    return tag("button", css_class, attrs, text)
}
fun _push_sse(event: Any?, data_: Any?): Any? {
    return spkui_bridge_push_sse("event: ${event}\ndata: ${__sporkToJson(data_)}\n\n")
}
fun _push_state(name: Any?, value_: Any?): Any? {
    _states[(name as String)] = value_
    return _push_sse("state", mutableMapOf<String, Any?>("name" to name, "value" to value_))
}
class SporkObj_state(private val m: MutableMap<String, Any?>) : MutableMap<String, Any?> by m {
    override fun toString(): String = m.toString()
    override fun equals(other: Any?): Boolean = m == other
    override fun hashCode(): Int = m.hashCode()
    fun to_html(): Any? = (m["to_html"] as () -> Any?)()
    fun js_get(): Any? = (m["js_get"] as () -> Any?)()
    fun js_set(val_: Any?): Any? = (m["js_set"] as (Any?) -> Any?)(val_)
    fun js_inc(by_: Any? = 1): Any? = (m["js_inc"] as (Any?) -> Any?)(arrayOf<Any?>(by_))
    fun js_dec(by_: Any? = 1): Any? = (m["js_dec"] as (Any?) -> Any?)(arrayOf<Any?>(by_))
    fun get_(): Any? = (m["get"] as () -> Any?)()
    fun set_(val_: Any?): Any? = (m["set"] as (Any?) -> Any?)(val_)
    fun inc(by_: Any? = 1): Any? = (m["inc"] as (Any?) -> Any?)(arrayOf<Any?>(by_))
    fun dec(by_: Any? = 1): Any? = (m["dec"] as (Any?) -> Any?)(arrayOf<Any?>(by_))
}

fun state(name: Any?, initial: Any?): SporkObj_state {
    _states[(name as String)] = initial
    fun to_html(): Any? {
        return "<span data-spork-text=\"${name}\"></span>"
    }
    fun js_get(): Any? {
        return "window.__state.${name}"
    }
    fun js_set(val_: Any?): Any? {
        return "window.__set('${name}',${__sporkToJson(val_)})"
    }
    fun js_inc(by_: Any? = 1): Any? {
        return "window.__set('${name}',window.__state.${name}+${by_})"
    }
    fun js_dec(by_: Any? = 1): Any? {
        return "window.__set('${name}',window.__state.${name}-${by_})"
    }
    fun get_(): Any? {
        return _states[name]!!
    }
    fun set_(val_: Any?): Any? {
        return _push_state(name, val_)
    }
    fun inc(by_: Any? = 1): Any? {
        return set_(sporkAdd(get_(), by_))
    }
    fun dec(by_: Any? = 1): Any? {
        return set_(sporkSub(get_(), by_))
    }
    return SporkObj_state(mutableMapOf<String, Any?>("name" to name, "to_html" to ::to_html, "js_get" to ::js_get, "js_set" to ::js_set, "js_inc" to { __a: Any? -> if (__a is Array<*>) { when (__a.size) { 0 -> js_inc(); 1 -> js_inc(__a[0]); else -> throw IllegalArgumentException("js_inc: número de argumentos no válido") } } else js_inc(__a) }, "js_dec" to { __a: Any? -> if (__a is Array<*>) { when (__a.size) { 0 -> js_dec(); 1 -> js_dec(__a[0]); else -> throw IllegalArgumentException("js_dec: número de argumentos no válido") } } else js_dec(__a) }, "get" to ::get_, "set" to ::set_, "inc" to { __a: Any? -> if (__a is Array<*>) { when (__a.size) { 0 -> inc(); 1 -> inc(__a[0]); else -> throw IllegalArgumentException("inc: número de argumentos no válido") } } else inc(__a) }, "dec" to { __a: Any? -> if (__a is Array<*>) { when (__a.size) { 0 -> dec(); 1 -> dec(__a[0]); else -> throw IllegalArgumentException("dec: número de argumentos no válido") } } else dec(__a) }, "__str__" to { to_html() }))
}
fun on_click(fn_cb: Any?): Any? {
    _cb_count = _cb_count + 1
    val id = "cb_${_token}_${_cb_count}"
    _callbacks[id] = fn_cb
    return "fetch('http://127.0.0.1:${_port}/cb/${id}',{mode:'no-cors'})"
}
fun on_event(name: Any?, fn_cb: Any?) {
    _events[(name as String)] = fn_cb
}
fun _ev(name: Any?): String {
    return "__${name}_${_token}"
}
fun _post_js(name: Any?, body_expr: Any?): String {
    return "fetch('http://127.0.0.1:${_port}/event/${name}',{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain'},body:${body_expr}})"
}
fun on_key(fn_cb: Any?): Any? {
    _key_on = true
    return on_event(_ev("k"), fn_cb)
}
fun _safe_true(f: Any?): Any? {
    return run { try {     _call0(f) } catch (_ex: Exception) {     true } }
}
fun _call0(f: Any?): Any? {
    val h = mutableMapOf<String, Any?>("f" to f)
    return __sporkCall(h["f"]!!, listOf<Any?>())
}
fun _call1(f: Any?, a: Any?): Any? {
    val h = mutableMapOf<String, Any?>("f" to f)
    return __sporkCall(h["f"]!!, listOf<Any?>(a))
}
fun on_close(fn_cb: Any?): Any? {
    _close_on = true
    return on_event(_ev("c"), { d: Any? -> val r = _safe_true(fn_cb); if (r == false) {
        eval_js("__spkui.cancelClose()")
    }; if (r != false) {
        eval_js("__spkui.confirmClose()")
    } })
}
fun _dialog(kind: Any?, title: Any?, fn_cb: Any?): Any? {
    _cb_count = _cb_count + 1
    val name = _ev("d${_cb_count}")
    on_event(name, { d: Any? -> _call1(fn_cb, __sporkIndex(d, "path")) })
    return eval_js("__spkui.dialog({kind:'${kind}',title:${__sporkToJson(title)}}).then(function(p){${_post_js(name, "JSON.stringify({path:p})")}})")
}
fun pick_file(title: Any?, fn_cb: Any?): Any? {
    return _dialog("open", title, fn_cb)
}
fun save_file(title: Any?, fn_cb: Any?): Any? {
    return _dialog("save", title, fn_cb)
}
fun pick_folder(title: Any?, fn_cb: Any?): Any? {
    return _dialog("folder", title, fn_cb)
}
val _on_error: Any? = null
fun call(expr: Any?, fn_cb: Any?): Any? {
    _cb_count = _cb_count + 1
    val name = _ev("r${_cb_count}")
    on_event(name, { d: Any? -> if (d != null && __sporkIndex(d, "ok") == true) {
        if (fn_cb != null) {
            _call1(fn_cb, __sporkIndex(d, "r"))
        }
    } else {
        val msg = if ((d != null)) "${__sporkIndex(d, "e")}" else "sin respuesta"
        if (_on_error != null) {
            _call1(_on_error, msg)
        } else {
            println("[spkui] error: ${msg}")
        }
    } })
    return eval_js("Promise.resolve(${expr}).then(function(r){${_post_js(name, "JSON.stringify({ok:true,r:r})")}}).catch(function(e){${_post_js(name, "JSON.stringify({ok:false,e:String(e&&e.message||e)})")}})")
}
fun _modal(call: Any?, kind: Any?, fn_cb: Any?): Any? {
    _cb_count = _cb_count + 1
    val name = _ev("m${_cb_count}")
    on_event(name, { d: Any? -> if (fn_cb != null) {
        if (kind == "message") {
            _call0(fn_cb)
        }
        if (kind == "confirm") {
            _call1(fn_cb, (__sporkIndex(d, "v") == true))
        }
        if (kind == "prompt") {
            _call1(fn_cb, __sporkIndex(d, "v"))
        }
    } })
    return eval_js("Promise.resolve(${call}).then(function(v){${_post_js(name, "JSON.stringify({v:v})")}})")
}
fun message(text: Any?, fn_cb: Any?): Any? {
    return _modal("alert(${__sporkToJson(text)})", "message", fn_cb)
}
fun confirm(text: Any?, fn_cb: Any?): Any? {
    return _modal("confirm(${__sporkToJson(text)})", "confirm", fn_cb)
}
fun prompt(text: Any?, fn_cb: Any?, default_value: Any?): Any? {
    return _modal("prompt(${__sporkToJson(text)},${__sporkToJson(default_value)})", "prompt", fn_cb)
}
fun table_set_js(el_id: Any?, rows: Any?, cols: Any? = null): Any? {
    val c = if ((cols == null)) "null" else __sporkToJson(cols)
    return "window.__spkui_table_set(${__sporkToJson(el_id)},${c},${__sporkToJson(rows)})"
}
fun table_select_js(el_id: Any?, index: Any?): Any? {
    return "window.__spkui_table_select(${__sporkToJson(el_id)},${index})"
}
fun table_sort_js(el_id: Any?, col: Any?, dir: Any? = 1): Any? {
    return "window.__spkui_table_sort(${__sporkToJson(el_id)},${col},${dir})"
}
fun tree_set_js(el_id: Any?, nodes: Any?): Any? {
    return "window.__spkui_tree_set(${__sporkToJson(el_id)},${__sporkToJson(nodes)})"
}
fun table_set(el_id: Any?, rows: Any?): Any? {
    return eval_js(table_set_js(el_id, rows, null))
}
fun table_set_cols(el_id: Any?, rows: Any?, cols: Any?): Any? {
    return eval_js(table_set_js(el_id, rows, cols))
}
fun table_select(el_id: Any?, index: Any?): Any? {
    return eval_js(table_select_js(el_id, index))
}
fun table_sort(el_id: Any?, col: Any?, dir: Any?): Any? {
    return eval_js(table_sort_js(el_id, col, dir))
}
fun tree_set(el_id: Any?, nodes: Any?): Any? {
    return eval_js(tree_set_js(el_id, nodes))
}
fun _timer(js_fn: Any?, ms: Any?, fn_cb: Any?): Any? {
    _cb_count = _cb_count + 1
    val name = _ev("t${_cb_count}")
    on_event(name, { d: Any? -> _call0(fn_cb) })
    val js = "${js_fn}(function(){${_post_js(name, "'{}'")}},${ms})"
    (_timers as MutableList<Any?>).add("${js}")
    if (_running) {
        eval_js(js)
    }
    return true
}
fun run_every(ms: Any?, fn_cb: Any?): Any? {
    return _timer("setInterval", ms, fn_cb)
}
fun run_after(ms: Any?, fn_cb: Any?): Any? {
    return _timer("setTimeout", ms, fn_cb)
}
fun set_title(t: Any?): Any? {
    return eval_js("__spkui.setTitle(${__sporkToJson(t)})")
}
fun notify(title: Any?, body: Any? = ""): Any? {
    return eval_js("__spkui.notify(${__sporkToJson(title)},${__sporkToJson(body)})")
}
fun copy_text(text: Any?): Any? {
    return eval_js("__spkui.clipboard.write(${__sporkToJson(text)})")
}
fun quit(): Any? {
    return eval_js("__spkui.close()")
}
fun _cv_do(id: Any?, op: Any?, args: Any?): Any? {
    val js = "__cv(${__sporkToJson(id)},${__sporkToJson(op)},${__sporkToJson(args)})"
    if (op == "clear") {
        _cv_logs[(id as String)] = ""
        _cv_prev[(id as String)] = ""
        _cv_n[(id as String)] = 0
    }
    _cv_logs[(id as String)] = "${_cv_logs[id]!!}${js};"
    _cv_n[(id as String)] = sporkAdd(_cv_n[id]!!, 1)
    if (sporkGt(_cv_n[id]!!, 10000)) {
        _cv_prev[(id as String)] = _cv_logs[id]!!
        _cv_logs[(id as String)] = ""
        _cv_n[(id as String)] = 0
    }
    if (_running) {
        _push_sse("all", js)
    }
    return true
}
fun _cv_on_mouse(id: Any?, fn_cb: Any?): Any? {
    _cb_count = _cb_count + 1
    val name = _ev("m${_cb_count}")
    on_event(name, fn_cb)
    val js = "(function(){var c=document.getElementById('${id}');if(!c)return;function p(t,e){if(t==='move'){var n=Date.now();if(n-(c.__lm||0)<30)return;c.__lm=n;}var r=c.getBoundingClientRect();${_post_js(name, "JSON.stringify({type:t,x:Math.round((e.clientX-r.left)*c.width/r.width),y:Math.round((e.clientY-r.top)*c.height/r.height),button:e.button})")}}['down','up','move','click'].forEach(function(t){c.addEventListener(t==='down'?'mousedown':t==='up'?'mouseup':t==='move'?'mousemove':'click',function(e){p(t,e)})})})();"
    _cv_mouse_js = _cv_mouse_js + js
    if (_running) {
        _push_sse("all", js)
    }
    return true
}
class SporkObj_canvas(private val m: MutableMap<String, Any?>) : MutableMap<String, Any?> by m {
    override fun toString(): String = m.toString()
    override fun equals(other: Any?): Boolean = m == other
    override fun hashCode(): Int = m.hashCode()
    fun to_html(): Any? = (m["to_html"] as () -> Any?)()
    fun color(c: Any?): Any? = (m["color"] as (Any?) -> Any?)(c)
    fun line_width(n: Any?): Any? = (m["line_width"] as (Any?) -> Any?)(n)
    fun font(size: Any?): Any? = (m["font"] as (Any?) -> Any?)(size)
    fun line(x1: Any?, y1: Any?, x2: Any?, y2: Any?): Any? = (m["line"] as (Any?, Any?, Any?, Any?) -> Any?)(x1, y1, x2, y2)
    fun rect(x: Any?, y: Any?, rw: Any?, rh: Any?): Any? = (m["rect"] as (Any?, Any?, Any?, Any?) -> Any?)(x, y, rw, rh)
    fun frame(x: Any?, y: Any?, rw: Any?, rh: Any?): Any? = (m["frame"] as (Any?, Any?, Any?, Any?) -> Any?)(x, y, rw, rh)
    fun circle(x: Any?, y: Any?, r: Any?): Any? = (m["circle"] as (Any?, Any?, Any?) -> Any?)(x, y, r)
    fun ring(x: Any?, y: Any?, r: Any?): Any? = (m["ring"] as (Any?, Any?, Any?) -> Any?)(x, y, r)
    fun text(x: Any?, y: Any?, s: Any?): Any? = (m["text"] as (Any?, Any?, Any?) -> Any?)(x, y, s)
    fun poly(points: Any?): Any? = (m["poly"] as (Any?) -> Any?)(points)
    fun erase(): Any? = (m["erase"] as () -> Any?)()
    fun draw(js: Any?): Any? = (m["draw"] as (Any?) -> Any?)(js)
    fun on_mouse(fn_cb: Any?): Any? = (m["on_mouse"] as (Any?) -> Any?)(fn_cb)
}

fun canvas(id: Any?, w: Any?, h: Any?): SporkObj_canvas {
    _cv_logs[(id as String)] = ""
    _cv_prev[(id as String)] = ""
    _cv_n[(id as String)] = 0
    (_cv_ids as MutableList<Any?>).add(id)
    fun to_html(): Any? {
        return "<canvas id=\"${id}\" width=\"${w}\" height=\"${h}\" style=\"width:${w}px;max-width:100%;height:auto;border:1px solid rgba(128,128,128,.4);border-radius:8px;touch-action:none\"></canvas>"
    }
    fun _color(c: Any?): Any? {
        return _cv_do(id, "color", mutableListOf(c))
    }
    fun _line_width(n: Any?): Any? {
        return _cv_do(id, "lw", mutableListOf(n))
    }
    fun _font(size: Any?): Any? {
        return _cv_do(id, "font", mutableListOf(size))
    }
    fun _line(x1: Any?, y1: Any?, x2: Any?, y2: Any?): Any? {
        return _cv_do(id, "line", mutableListOf(x1, y1, x2, y2))
    }
    fun _rect(x: Any?, y: Any?, rw: Any?, rh: Any?): Any? {
        return _cv_do(id, "rect", mutableListOf(x, y, rw, rh))
    }
    fun _frame(x: Any?, y: Any?, rw: Any?, rh: Any?): Any? {
        return _cv_do(id, "frame", mutableListOf(x, y, rw, rh))
    }
    fun _circle(x: Any?, y: Any?, r: Any?): Any? {
        return _cv_do(id, "circle", mutableListOf(x, y, r))
    }
    fun _ring(x: Any?, y: Any?, r: Any?): Any? {
        return _cv_do(id, "ring", mutableListOf(x, y, r))
    }
    fun _text(x: Any?, y: Any?, s: Any?): Any? {
        return _cv_do(id, "text", mutableListOf(x, y, s))
    }
    fun _poly(points: Any?): Any? {
        return _cv_do(id, "poly", mutableListOf(points))
    }
    fun _clear(): Any? {
        return _cv_do(id, "clear", mutableListOf<Any?>())
    }
    fun _draw(js: Any?): Any? {
        return _cv_do(id, "draw", mutableListOf(js))
    }
    fun _on_mouse(fn_cb: Any?): Any? {
        return _cv_on_mouse(id, fn_cb)
    }
    return SporkObj_canvas(mutableMapOf<String, Any?>("to_html" to ::to_html, "color" to ::_color, "line_width" to ::_line_width, "font" to ::_font, "line" to ::_line, "rect" to ::_rect, "frame" to ::_frame, "circle" to ::_circle, "ring" to ::_ring, "text" to ::_text, "poly" to ::_poly, "erase" to ::_clear, "draw" to ::_draw, "on_mouse" to ::_on_mouse, "__str__" to { to_html() }))
}
fun _win_open(info: Any?): Any? {
    val p = __sporkIndex(info, "proc")
    if (p != false) {
        if (!__sporkTruthy(__sporkCall(__sporkProp(p, "exited"), listOf<Any?>()))) {
            return true
        }
    }
    val page = _page_html(__sporkIndex(info, "title"), (__sporkIter(__sporkIndex(info, "widgets"))).joinToString("\n"), "eval_${__sporkIndex(info, "id")}", false, __sporkIndex(info, "close_js"))
    val close_line = if (__sporkTruthy(__sporkIndex(info, "close_on"))) "on_close: confirm\n" else ""
    val htv_path = temp_file("spkui_", ".htv")
    (java.io.File(htv_path).writeText("title: ${__sporkIndex(info, "title")}\nwidth: ${__sporkIndex(info, "w")}\nheight: ${__sporkIndex(info, "h")}\ndevtools: true\n${_icon_line}${close_line}\n${page}"))
    __sporkSetIndex(info, "htv", htv_path)
    __sporkSetIndex(info, "proc", spawn(mutableListOf(find_spkui(), htv_path)))
    return true
}
fun _win_eval(info: Any?, js: Any?): Any? {
    return _push_sse("eval_${__sporkIndex(info, "id")}", js)
}
fun _win_show(info: Any?): Any? {
    if (_running) {
        _win_open(info)
    }
    if (!_running) {
        __sporkSetIndex(info, "want", true)
    }
    return true
}
fun _win_on_close(info: Any?, fn_cb: Any?): Any? {
    val ev = _ev("c${__sporkIndex(info, "id")}")
    __sporkSetIndex(info, "close_on", true)
    __sporkSetIndex(info, "close_js", "window.addEventListener('spkui:closeRequested',function(){${_post_js(ev, "'{}'")}});")
    on_event(ev, { d: Any? -> val r = _safe_true(fn_cb); if (r == false) {
        _win_eval(info, "__spkui.cancelClose()")
    }; if (r != false) {
        _win_eval(info, "__spkui.confirmClose()")
    } })
    return true
}
fun _win_add(info: Any?, w1: Any?, w2: Any?, w3: Any?, w4: Any?): Any? {
    for (w in mutableListOf(w1, w2, w3, w4)) {
        if (w != "") {
            (__sporkIndex(info, "widgets") as MutableList<Any?>).add("${w}")
        }
    }
    return true
}
class SporkObj_window(private val m: MutableMap<String, Any?>) : MutableMap<String, Any?> by m {
    override fun toString(): String = m.toString()
    override fun equals(other: Any?): Boolean = m == other
    override fun hashCode(): Int = m.hashCode()
    fun add(a: Any? = "", b: Any? = "", c: Any? = "", d: Any? = ""): Any? = (m["add"] as (Any?) -> Any?)(arrayOf<Any?>(a, b, c, d))
    fun show(): Any? = (m["show"] as () -> Any?)()
    fun close(): Any? = (m["close"] as () -> Any?)()
    fun set_title(t: Any?): Any? = (m["set_title"] as (Any?) -> Any?)(t)
    fun eval_js(js: Any?): Any? = (m["eval_js"] as (Any?) -> Any?)(js)
    fun on_close(fn_cb: Any?): Any? = (m["on_close"] as (Any?) -> Any?)(fn_cb)
    fun is_open(): Any? = (m["is_open"] as () -> Any?)()
}

fun window(title: Any?, width: Any? = 480, height: Any? = 360): SporkObj_window {
    _win_count = _win_count + 1
    val info = mutableMapOf<String, Any?>("id" to "w${_win_count}", "title" to title, "w" to width, "h" to height, "widgets" to mutableListOf<Any?>(), "proc" to false, "htv" to "", "want" to false, "close_on" to false, "close_js" to "")
    (_wins as MutableList<Any?>).add(info)
    fun _add(a: Any? = "", b: Any? = "", c: Any? = "", d: Any? = ""): Any? {
        return _win_add(info, a, b, c, d)
    }
    fun _show(): Any? {
        return _win_show(info)
    }
    fun _close(): Any? {
        return _win_eval(info, "__spkui.close()")
    }
    fun _set_title(t: Any?): Any? {
        return _win_eval(info, "__spkui.setTitle(${__sporkToJson(t)})")
    }
    fun _eval_js(js: Any?): Any? {
        return _win_eval(info, js)
    }
    fun _on_close(fn_cb: Any?): Any? {
        return _win_on_close(info, fn_cb)
    }
    fun _is_open(): Any? {
        return _win_is_open(info)
    }
    return SporkObj_window(mutableMapOf<String, Any?>("add" to { __a: Any? -> if (__a is Array<*>) { when (__a.size) { 0 -> _add(); 1 -> _add(__a[0]); 2 -> _add(__a[0], __a[1]); 3 -> _add(__a[0], __a[1], __a[2]); 4 -> _add(__a[0], __a[1], __a[2], __a[3]); else -> throw IllegalArgumentException("_add: número de argumentos no válido") } } else _add(__a) }, "show" to ::_show, "close" to ::_close, "set_title" to ::_set_title, "eval_js" to ::_eval_js, "on_close" to ::_on_close, "is_open" to ::_is_open))
}
fun _win_is_open(info: Any?): Any? {
    val p = __sporkIndex(info, "proc")
    if (p == false) {
        return false
    }
    return !__sporkTruthy(__sporkCall(__sporkProp(p, "exited"), listOf<Any?>()))
}
fun add(vararg ws: Any?) {
    val ws = ws.toList()
    for (w in (ws as Iterable<Any?>)) {
        (_widgets as MutableList<Any?>).add("${w}")
    }
}
fun eval_js(js: Any?): Any? {
    return _push_sse("eval", js)
}
fun _build_html(): Any? {
    return _page_html(_title, _widgets.joinToString("\n"), "eval", true, "")
}
fun _page_html(title: Any?, body_html: Any?, eval_ev: Any?, is_main: Any?, child_close_js: Any?): Any? {
    val state_json = __sporkToJson(_states)
    val key_js = if (__sporkTruthy((_key_on && __sporkTruthy(is_main)))) "document.addEventListener('keydown',function(e){${_post_js(_ev("k"), "JSON.stringify({key:e.key,code:e.code,ctrl:e.ctrlKey,shift:e.shiftKey,alt:e.altKey,meta:e.metaKey})")}});" else ""
    val main_close_js = if (__sporkTruthy((_close_on && __sporkTruthy(is_main)))) "window.addEventListener('spkui:closeRequested',function(){${_post_js(_ev("c"), "'{}'")}});" else ""
    val close_js = sporkAdd(main_close_js, child_close_js)
    val timers_js = if (__sporkTruthy(is_main)) (_timers.joinToString(";") + ";") else ""
    val cv_js = "${(_cv_ids.map({ i: Any? -> sporkAdd(_cv_prev[i]!!, _cv_logs[i]!!) }).toMutableList()).joinToString("")}${_cv_mouse_js}"
    val accent_style = if ((_accent != "")) "<style>:root{--sz-accent:${_accent};} .sz-btn-filled{background:${_accent};border-color:${_accent};}</style>" else ""
    return "<!DOCTYPE html>\n<html data-theme=\"${_theme}\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>${__sporkHtmlEscape(title)}</title>\n  <link rel=\"icon\" href=\"data:,\">\n  <link rel=\"stylesheet\" href=\"${SPORK_CSS}\" onerror=\"this.onerror=null;this.href='${SPORK_CSS_CDN}'\">\n  ${accent_style}\n</head>\n<body class=\"sz-body\">\n\n<div id=\"__app\" class=\"sz-page\">\n${body_html}\n</div>\n\n<script>\nwindow.__state = ${state_json};\nwindow.__win = '${eval_ev}';\n\nwindow.__set = function(name, value) {\n  window.__state[name] = value;\n  document.querySelectorAll('[data-spork-text=\"' + CSS.escape(name) + '\"]').forEach(function(el) {\n    el.textContent = value;\n  });\n  document.querySelectorAll('[data-spork-bind=\"' + CSS.escape(name) + '\"]').forEach(function(el) {\n    if (el.type === 'checkbox') el.checked = value;\n    else el.value = value;\n  });\n  document.querySelectorAll('[data-spork-style]').forEach(function(el) {\n    try { Object.assign(el.style, new Function('return (' + el.dataset.sporkStyle + ')')()) } catch(_){}\n  });\n  document.querySelectorAll('[data-spork-if]').forEach(function(el) {\n    try { el.style.display = new Function('return !!(' + el.dataset.sporkIf + ')')() ? '' : 'none' } catch(_){}\n  });\n  document.querySelectorAll('[data-spork-checked=\"' + name + '\"]').forEach(function(el) {\n    el.checked = !!value;\n  });\n};\n\n// Envía a Spork el valor que el usuario escribe/elige, para que state.get() lo vea\n// (los widgets enlazados solo actualizaban la página). POST simple (text/plain, no-cors).\nwindow.__sync = function(n, v) {\n  try {\n    fetch('http://127.0.0.1:${_port}/event/${_ev("v")}', {method: 'POST', mode: 'no-cors', keepalive: true, headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({n: n, v: v, w: window.__win})});\n  } catch(_) {}\n};\n\nwindow.__cv = function(id, op, a) {\n  var c = document.getElementById(id); if (!c) return;\n  var x = c.getContext('2d');\n  if (op === 'clear') { x.clearRect(0, 0, c.width, c.height); }\n  else if (op === 'color') { x.fillStyle = a[0]; x.strokeStyle = a[0]; }\n  else if (op === 'lw') { x.lineWidth = a[0]; }\n  else if (op === 'font') { x.font = a[0] + 'px sans-serif'; }\n  else if (op === 'line') { x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(a[2], a[3]); x.stroke(); }\n  else if (op === 'rect') { x.fillRect(a[0], a[1], a[2], a[3]); }\n  else if (op === 'frame') { x.strokeRect(a[0], a[1], a[2], a[3]); }\n  else if (op === 'circle') { x.beginPath(); x.arc(a[0], a[1], a[2], 0, 6.283185307); x.fill(); }\n  else if (op === 'ring') { x.beginPath(); x.arc(a[0], a[1], a[2], 0, 6.283185307); x.stroke(); }\n  else if (op === 'text') { x.fillText(a[2], a[0], a[1]); }\n  else if (op === 'poly') { var p = a[0]; x.beginPath(); x.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) x.lineTo(p[i][0], p[i][1]); x.closePath(); x.fill(); }\n  else if (op === 'draw') { new Function('ctx', 'canvas', a[0])(x, c); }\n};\nObject.keys(window.__state).forEach(function(k) { window.__set(k, window.__state[k]); });\n${key_js}\n${close_js}\n${timers_js}\n${cv_js}\n\n(function connectSSE() {\n  var es = new EventSource('http://127.0.0.1:${_port}/events');\n  es.addEventListener('state', function(e) {\n    var d = JSON.parse(e.data);\n    if (d.src && d.src === window.__win) return;\n    window.__set(d.name, d.value);\n  });\n  ['${eval_ev}', 'all'].forEach(function(n) {\n    es.addEventListener(n, function(e) {\n      try { eval(JSON.parse(e.data)); } catch(err) { console.error(err); }\n    });\n  });\n  es.onerror = function() {\n    es.close();\n    setTimeout(connectSSE, 1000);\n  };\n})();\n</script>\n<script src=\"${SPORK_JS}\" onerror=\"var s=document.createElement('script');s.src='${SPORK_JS_CDN}';document.body.appendChild(s)\"></script>\n</body>\n</html>"
}
class SporkObj_App(private val m: MutableMap<String, Any?>) : MutableMap<String, Any?> by m {
    override fun toString(): String = m.toString()
    override fun equals(other: Any?): Boolean = m == other
    override fun hashCode(): Int = m.hashCode()
    fun state(name: Any?, initial: Any?): SporkObj_state = (m["state"] as (Any?, Any?) -> Any?)(name, initial) as SporkObj_state
    fun canvas(id: Any?, w: Any?, h: Any?): SporkObj_canvas = (m["canvas"] as (Any?, Any?, Any?) -> Any?)(id, w, h) as SporkObj_canvas
    fun window(title: Any?, width: Any? = 480, height: Any? = 360): SporkObj_window = (m["window"] as (Any?, Any?, Any?) -> Any?)(title, width, height) as SporkObj_window
    fun on_click(fn_cb: Any?): Any? = (m["on_click"] as (Any?) -> Any?)(fn_cb)
    fun on_event(name: Any?, fn_cb: Any?): Any? = (m["on_event"] as (Any?, Any?) -> Any?)(name, fn_cb)
    fun eval_js(js: Any?): Any? = (m["eval_js"] as (Any?) -> Any?)(js)
    fun run_(): Any? = (m["run"] as () -> Any?)()
    fun on_key(fn_cb: Any?): Any? = (m["on_key"] as (Any?) -> Any?)(fn_cb)
    fun on_close(fn_cb: Any?): Any? = (m["on_close"] as (Any?) -> Any?)(fn_cb)
    fun pick_file(title: Any?, fn_cb: Any?): Any? = (m["pick_file"] as (Any?, Any?) -> Any?)(title, fn_cb)
    fun save_file(title: Any?, fn_cb: Any?): Any? = (m["save_file"] as (Any?, Any?) -> Any?)(title, fn_cb)
    fun pick_folder(title: Any?, fn_cb: Any?): Any? = (m["pick_folder"] as (Any?, Any?) -> Any?)(title, fn_cb)
    fun run_every(ms: Any?, fn_cb: Any?): Any? = (m["run_every"] as (Any?, Any?) -> Any?)(ms, fn_cb)
    fun run_after(ms: Any?, fn_cb: Any?): Any? = (m["run_after"] as (Any?, Any?) -> Any?)(ms, fn_cb)
    fun set_title(t: Any?): Any? = (m["set_title"] as (Any?) -> Any?)(t)
    fun notify(title: Any?, body: Any? = ""): Any? = (m["notify"] as (Any?, Any?) -> Any?)(title, body)
    fun copy_text(text: Any?): Any? = (m["copy_text"] as (Any?) -> Any?)(text)
    fun quit(): Any? = (m["quit"] as () -> Any?)()
    fun message(text: Any?, fn_cb: Any?): Any? = (m["message"] as (Any?, Any?) -> Any?)(text, fn_cb)
    fun confirm(text: Any?, fn_cb: Any?): Any? = (m["confirm"] as (Any?, Any?) -> Any?)(text, fn_cb)
    fun prompt(text: Any?, fn_cb: Any?, default_value: Any?): Any? = (m["prompt"] as (Any?, Any?, Any?) -> Any?)(text, fn_cb, default_value)
    fun table_set(el_id: Any?, rows: Any?): Any? = (m["table_set"] as (Any?, Any?) -> Any?)(el_id, rows)
    fun table_set_cols(el_id: Any?, rows: Any?, cols: Any?): Any? = (m["table_set_cols"] as (Any?, Any?, Any?) -> Any?)(el_id, rows, cols)
    fun table_select(el_id: Any?, index: Any?): Any? = (m["table_select"] as (Any?, Any?) -> Any?)(el_id, index)
    fun table_sort(el_id: Any?, col: Any?, dir: Any?): Any? = (m["table_sort"] as (Any?, Any?, Any?) -> Any?)(el_id, col, dir)
    fun tree_set(el_id: Any?, nodes: Any?): Any? = (m["tree_set"] as (Any?, Any?) -> Any?)(el_id, nodes)
}

fun App(title: Any?, width: Any? = 1024, height: Any? = 768, theme: Any? = "light", accent: Any? = ""): SporkObj_App {
    _title = (title as String)
    _width = (width as Int)
    _height = (height as Int)
    _theme = (theme as String)
    _accent = (accent as String)
    _port = Math.floor((Math.random() * 10000).toDouble()).toInt() + 20000
    _token = (((Math.random() * 1000000000)).toInt()).toString() + (((Math.random() * 1000000000)).toInt()).toString() + (((Math.random() * 1000000000)).toInt()).toString()
    return SporkObj_App(mutableMapOf<String, Any?>("state" to ::state, "canvas" to ::canvas, "window" to ::window, "add" to ::add, "on_click" to ::on_click, "on_event" to ::on_event, "eval_js" to ::eval_js, "run" to ::run_, "on_key" to ::on_key, "on_close" to ::on_close, "pick_file" to ::pick_file, "save_file" to ::save_file, "pick_folder" to ::pick_folder, "run_every" to ::run_every, "run_after" to ::run_after, "set_title" to ::set_title, "notify" to ::notify, "copy_text" to ::copy_text, "quit" to ::quit, "message" to ::message, "confirm" to ::confirm, "prompt" to ::prompt, "table_set" to ::table_set, "table_set_cols" to ::table_set_cols, "table_select" to ::table_select, "table_sort" to ::table_sort, "tree_set" to ::tree_set))
}
fun run_(): Any? {
    var dir: Any? = null
    var candidate: Any? = null
    var info: Any? = null
    var src: Any? = null
    val _spkui_exe = find_spkui()
    spkui_bridge_start(_port)
    val html = _build_html()
    val icon_dirs = mutableListOf((System.getenv("SPORK_SCRIPT_DIR") ?: ""), (try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile?.absolutePath ?: System.getProperty("user.dir") } catch (_: Exception) { System.getProperty("user.dir") }))
    var icon_names = mutableListOf("icon.ico", "icon.png", "favicon.ico", "favicon.png")
    val script_name = System.getenv("SPORK_SCRIPT") ?: ""
    if (script_name != "") {
        icon_names = mutableListOf((script_name + ".ico"), (script_name + ".png"), "icon.ico", "icon.png", "favicon.ico", "favicon.png")
    }
    var icon_path = ""
    for (__dir in icon_dirs) {
        dir = __dir
        for (name in icon_names) {
            if (icon_path == "" && dir != "") {
                val candidate = java.io.File((dir).toString(), (name).toString()).path
                if (f_exists_q(candidate)) {
                    icon_path = candidate
                }
            }
        }
    }
    if (icon_path == "") {
        val from_env = System.getenv("SPKUI_DEFAULT_ICON") ?: ""
        if (from_env != "" && f_exists_q(from_env)) {
            icon_path = from_env
        }
    }
    if (icon_path == "") {
        var dir = try { java.io.File(object {}::class.java.protectionDomain.codeSource.location.toURI()).parentFile?.absolutePath ?: System.getProperty("user.dir") } catch (_: Exception) { System.getProperty("user.dir") }
        for (i in mutableListOf(0, 1, 2, 3, 4, 5, 6, 7)) {
            if (icon_path == "") {
                val candidate = java.io.File((dir).toString(), ("spkui_default.ico").toString()).path
                if (f_exists_q(candidate)) {
                    icon_path = candidate
                }
                dir = java.io.File((dir).toString()).parent ?: ""
            }
        }
    }
    val icon_line = if ((icon_path != "")) "icon: ${icon_path}\n" else ""
    if ((System.getenv("SPKUI_DEBUG") ?: "") != "") {
        val shown = if ((icon_path != "")) icon_path else "(ninguno: icono interno de spkui.exe)"
        println("[spkui] icono elegido: ${shown}")
        println("[spkui] buscado en: ${__pdIdx(icon_dirs, 0)} | ${__pdIdx(icon_dirs, 1)}")
    }
    val close_line = if (__sporkTruthy(_close_on)) "on_close: confirm\n" else ""
    val htv_content = "title: ${_title}\nwidth: ${_width}\nheight: ${_height}\ndevtools: true\n${icon_line}${close_line}\n${html}"
    _icon_line = "${icon_line}"
    val htv_path = temp_file("spkui_", ".htv")
    (java.io.File(htv_path).writeText(htv_content))
    val proc = spawn(mutableListOf(_spkui_exe, htv_path))
    _running = true
    for (__info in _wins) {
        info = __info
        if (__sporkTruthy(__sporkIndex(info, "want"))) {
            _win_open(info)
        }
    }
    while (!__sporkTruthy(__sporkCall(__sporkProp(proc, "exited"), listOf<Any?>()))) {
        val msg = spkui_bridge_poll()
        if (msg != null) {
            if (__sporkProp(msg, "kind") == "cb") {
                if ((_callbacks).containsKey(__sporkProp(msg, "id"))) {
                    try {
                        __sporkCall(_callbacks[__sporkProp(msg, "id")]!!, listOf<Any?>())
                    } catch (e: Exception) {

                    }
                }
            } else {
                if (__sporkProp(msg, "kind") == "event") {
                    val data_ = run { try {                     (__sporkFromJson(__sporkProp(msg, "body").toString()) as MutableMap<String, Any?>) } catch (_ex: Exception) {                     null } }
                    val is_value = __sporkProp(msg, "name") == _ev("v")
                    if (is_value && data_ != null) {
                        val key = (data_["n"]).toString()
                        _states[key] = data_["v"]
                        if (run { val __o: Any? = (_wins); when (__o) { is String -> __o.length; is Collection<*> -> __o.size; is Iterable<*> -> __o.count(); else -> 0 } } > 0) {
                            var src = ""
                            if ((data_).containsKey("w")) {
                                src = "${__pdIdx(data_, "w")}"
                            }
                            _push_sse("state", mutableMapOf<String, Any?>("name" to key, "value" to data_["v"], "src" to src))
                        }
                    }
                    if (!is_value && __sporkTruthy((_events).containsKey(__sporkProp(msg, "name")))) {
                        try {
                            __sporkCall(_events[__sporkProp(msg, "name")]!!, listOf<Any?>(data_))
                        } catch (e: Exception) {

                        }
                    }
                }
            }
        }
        Thread.sleep((15).toLong())
    }
    for (__info in _wins) {
        info = __info
        if (_win_is_open(info) == true) {
            _win_eval(info, "__spkui.close()")
        }
    }
    Thread.sleep((300).toLong())
    for (__info in _wins) {
        info = __info
        val hp = "${__sporkIndex(info, "htv")}"
        if (hp != "") {
            (java.io.File(hp).delete())
        }
    }
    return java.io.File(htv_path).delete()
}
// ── fin import "spkui.spk" ─

// ── import "./dsp" ──────────────────────────────────────────────
var fm_fs: Any? = null
var fm_D: Any? = null
var fm_fsd: Any? = null
var fm_L: Any? = null
var fm_cr: Any? = null
var fm_ci: Any? = null
var fm_pr: Any? = null
var fm_pi: Any? = null
var fm_b1r: Any? = null
var fm_b1i: Any? = null
var fm_b2r: Any? = null
var fm_b2i: Any? = null
var fm_k: Any? = null
var fm_s1r: Any? = null
var fm_s1i: Any? = null
var fm_s2r: Any? = null
var fm_s2i: Any? = null
var fm_zr0: Any? = null
var fm_zi0: Any? = null
var fm_ar: Any? = null
var fm_ai: Any? = null
var fm_ac: Any? = null
var fm_cap: Any? = null
var fm_len: Any? = null
var fm_base: Any? = null
var fm_re: Any? = null
var fm_im: Any? = null
var fm_zr: Any? = null
var fm_zi: Any? = null
var dec_estado: Any? = null
var dec_forzado: Any? = null
var dec_scanT: Any? = null
var dec_modo: Any? = null
var dec_esperado: Any? = null
var dec_fila: Any? = null
var dec_fallos: Any? = null
var dec_tol: Any? = null
var dec_r36y: Any? = null
var dec_r36cr: Any? = null
var dec_pulsos: Any? = null
var dec_rIni: Any? = null
var dec_rFin: Any? = null
var dec_pulsoT: Any? = null
var dec_ultDiag: Any? = null
var dec_ultTexto: Any? = null
var dec_ultAviso: Any? = null
var st_level: Any? = null
var st_f: Any? = null
var st_diag: Any? = null
var st_fila: Any? = null
var st_estado: Any? = null
var enc_out: Any? = null
var enc_fs: Any? = null
var enc_t: Any? = null
var enc_n: Any? = null
var enc_ph: Any? = null
var DOS_PI = sporkMul(2.0, Math.PI)
var WP = 0.004
var TOLP = 0.005
var MODOS = mutableListOf<Any?>()
fun modo_rgb(nombre: Any?, vis: Any?, T: Any?, scott: Any?): Any? {
    var sync = if (__sporkTruthy(scott)) 0.009 else 0.004862
    var pre = if (__sporkTruthy(scott)) 0.0015 else 0.000572
    var sep = pre
    var g = sync + pre
    var b = sporkAdd(sporkAdd(g, T), sep)
    val r = sporkAdd(sporkAdd(b, T), sep)
    var off = if (__sporkTruthy(scott)) mutableListOf((sync + pre), sporkMul(-1, sporkAdd(sporkMul(2, T), sep)), sporkMul(-1, T)) else mutableListOf(r, g, b)
    var linea = if (__sporkTruthy(scott)) sporkAdd(sporkAdd((sync + pre), sporkMul(3, T)), (2 * sep)) else sporkAdd(sporkAdd((sync + pre), sporkMul(3, T)), (3 * sep))
    return (MODOS as MutableList<Any?>).add(mutableMapOf<String, Any?>("nombre" to nombre, "vis" to vis, "w" to 320, "h" to 256, "tipo" to "rgb", "sync" to sync, "scan" to T, "linea" to linea, "rows" to 1, "off" to off, "first" to (if (__sporkTruthy(scott)) sporkAdd(sporkMul(2, T), (2 * sep)) else 0), "fin" to sporkAdd(maxOf(__sporkNum(off[0]), __sporkNum(off[1]), __sporkNum(off[2])), T), "ini" to minOf(0.toDouble(), __sporkNum(off[0]), __sporkNum(off[1]), __sporkNum(off[2])), "pre" to pre, "sep" to sep, "scott" to scott))
}
fun modo_pd(nombre: Any?, vis: Any?, w: Any?, h: Any?, T: Any?): Any? {
    var sync = 0.02
    var pre = 0.00208
    var off = mutableListOf((sync + pre), sporkAdd((sync + pre), T), sporkAdd((sync + pre), sporkMul(2, T)), sporkAdd((sync + pre), sporkMul(3, T)))
    return (MODOS as MutableList<Any?>).add(mutableMapOf<String, Any?>("nombre" to nombre, "vis" to vis, "w" to w, "h" to h, "tipo" to "pd", "sync" to sync, "scan" to T, "linea" to sporkAdd((sync + pre), sporkMul(4, T)), "rows" to 2, "off" to off, "first" to 0, "fin" to sporkAdd(off[3], T), "ini" to 0, "pre" to pre))
}
private val __imp_1: Unit = run {
    modo_rgb("Martin M1", 44, 0.146432, false)
    modo_rgb("Martin M2", 40, 0.073216, false)
    modo_rgb("Scottie S1", 60, 0.13824, true)
    modo_rgb("Scottie S2", 56, 0.088064, true)
    modo_rgb("Scottie DX", 76, 0.3456, true)
    (MODOS as MutableList<Any?>).add(mutableMapOf<String, Any?>("nombre" to "Robot 36", "vis" to 8, "w" to 320, "h" to 240, "tipo" to "r36", "sync" to 0.009, "scan" to 0.088, "linea" to 0.15, "rows" to 1, "off" to mutableListOf(0.012), "first" to 0, "fin" to 0.15, "ini" to 0, "pre" to 0.003))
    modo_pd("PD 50", 93, 320, 256, 0.09152)
    modo_pd("PD 90", 99, 320, 256, 0.17024)
    modo_pd("PD 120", 95, 640, 496, 0.1216)
    modo_pd("PD 160", 98, 512, 400, 0.195584)
    modo_pd("PD 180", 96, 640, 496, 0.18304)
    modo_pd("PD 240", 97, 640, 496, 0.24448)
    modo_pd("PD 290", 94, 800, 616, 0.2288)
}
var ORDENADOS = run { val __cmp: (Any?, Any?) -> Any? = { a: Any?, b: Any? -> sporkSub(__sporkProp(a, "linea"), __sporkProp(b, "linea")) }; (__sporkSliceAny(MODOS) as MutableList<Any?>).sortWith { __x, __y -> __sporkNum(__cmp(__x, __y)).let { if (it < 0) -1 else if (it > 0) 1 else 0 } }; __sporkSliceAny(MODOS) }
fun modo_por_vis(v: Any?): Any? {
    for (m in MODOS) {
        if (__sporkProp(m, "vis") == v) {
            return m
        }
    }
    return null
}
fun fm_init(fs: Any?) {
    fm_fs = fs
    fm_D = maxOf(1, Math.round(__sporkNum(sporkDiv(fs, 24000))).toInt())
    fm_fsd = sporkDiv(fs, fm_D)
    fm_L = maxOf(3, Math.round(__sporkNum(sporkDiv(fs, 3200))).toInt())
    var w0 = sporkDiv(sporkMul(sporkMul(2, Math.PI), 1900), fs)
    fm_cr = Math.cos(__sporkNum(w0))
    fm_ci = -Math.sin(__sporkNum(w0))
    fm_pr = 1.0
    fm_pi = 0.0
    fm_b1r = Float64Array(fm_L)
    fm_b1i = Float64Array(fm_L)
    fm_b2r = Float64Array(fm_L)
    fm_b2i = Float64Array(fm_L)
    fm_k = 0
    fm_s1r = 0.0
    fm_s1i = 0.0
    fm_s2r = 0.0
    fm_s2i = 0.0
    fm_zr0 = 0.0
    fm_zi0 = 0.0
    fm_ar = 0.0
    fm_ai = 0.0
    fm_ac = 0
    fm_cap = 262144
    fm_len = 0
    fm_base = 0
    fm_re = Float32Array(fm_cap)
    fm_im = Float32Array(fm_cap)
    fm_zr = Float32Array(fm_cap)
    fm_zi = Float32Array(fm_cap)
}
fun fm_crece() {
    var nc = sporkMul(fm_cap, 2)
    var r2 = Float32Array(nc)
    var i2 = Float32Array(nc)
    var r3 = Float32Array(nc)
    var i3 = Float32Array(nc)
    __sporkCall(__sporkProp(r2, "set"), listOf<Any?>(fm_re))
    __sporkCall(__sporkProp(i2, "set"), listOf<Any?>(fm_im))
    __sporkCall(__sporkProp(r3, "set"), listOf<Any?>(fm_zr))
    __sporkCall(__sporkProp(i3, "set"), listOf<Any?>(fm_zi))
    fm_re = r2
    fm_im = i2
    fm_zr = r3
    fm_zi = i3
    fm_cap = nc
}
fun fm_push(x: Any?) {
    var xs: SporkTyped = (x as SporkTyped)
    var n: Int = __sporkNum(__sporkProp(x, "length")).toInt()
    var pr: Double = __sporkNum(fm_pr)
    var pi: Double = __sporkNum(fm_pi)
    var cr: Double = __sporkNum(fm_cr)
    var ci: Double = __sporkNum(fm_ci)
    var s1r: Double = __sporkNum(fm_s1r)
    var s1i: Double = __sporkNum(fm_s1i)
    var s2r: Double = __sporkNum(fm_s2r)
    var s2i: Double = __sporkNum(fm_s2i)
    var zr0: Double = __sporkNum(fm_zr0)
    var zi0: Double = __sporkNum(fm_zi0)
    var ar: Double = __sporkNum(fm_ar)
    var ai: Double = __sporkNum(fm_ai)
    var k: Int = __sporkNum(fm_k).toInt()
    var ac: Int = __sporkNum(fm_ac).toInt()
    var D: Int = __sporkNum(fm_D).toInt()
    var L: Int = __sporkNum(fm_L).toInt()
    var ln: Int = __sporkNum(fm_len).toInt()
    var cap: Int = __sporkNum(fm_cap).toInt()
    var b1r: SporkTyped = (fm_b1r as SporkTyped)
    var b1i: SporkTyped = (fm_b1i as SporkTyped)
    var b2r: SporkTyped = (fm_b2r as SporkTyped)
    var b2i: SporkTyped = (fm_b2i as SporkTyped)
    var re: SporkTyped = (fm_re as SporkTyped)
    var im: SporkTyped = (fm_im as SporkTyped)
    var zr: SporkTyped = (fm_zr as SporkTyped)
    var zi: SporkTyped = (fm_zi as SporkTyped)
    for (i in (if (0 <= n) (0 until n) else (0 downTo (n + 1)))) {
        var v: Double = xs[i]
        var mr: Double = v * pr
        var mi: Double = v * pi
        var nr: Double = pr * cr - pi * ci
        pi = pr * ci + pi * cr
        pr = nr
        s1r += (mr - b1r[k])
        b1r[k] = mr
        s1i += (mi - b1i[k])
        b1i[k] = mi
        s2r += (s1r - b2r[k])
        b2r[k] = s1r
        s2i += (s1i - b2i[k])
        b2i[k] = s1i
        k += 1
        if (k == L) {
            k = 0
        }
        ar += (s2r * zr0 + s2i * zi0)
        ai += (s2i * zr0 - s2r * zi0)
        zr0 = s2r
        zi0 = s2i
        ac += 1
        if (ac == D) {
            if (ln == cap) {
                fm_len = ln
                fm_crece()
                cap = __sporkNum(fm_cap).toInt()
                re = (fm_re as SporkTyped)
                im = (fm_im as SporkTyped)
                zr = (fm_zr as SporkTyped)
                zi = (fm_zi as SporkTyped)
            }
            __sporkSetIndex(re, ln, ar)
            __sporkSetIndex(im, ln, ai)
            __sporkSetIndex(zr, ln, s2r)
            __sporkSetIndex(zi, ln, s2i)
            ln += 1
            ar = 0.0
            ai = 0.0
            ac = 0
        }
    }
    var m: Double = Math.sqrt((pr * pr + pi * pi).toDouble())
    fm_pr = pr / m
    fm_pi = pi / m
    fm_s1r = s1r
    fm_s1i = s1i
    fm_s2r = s2r
    fm_s2i = s2i
    fm_zr0 = zr0
    fm_zi0 = zi0
    fm_ar = ar
    fm_ai = ai
    fm_k = k
    fm_ac = ac
    fm_len = ln
}
fun fm_drop_before(idx: Any?) {
    var d = sporkSub(Math.floor(__sporkNum(idx)).toInt(), fm_base)
    if (sporkLt(d, 60000)) {
        return
    }
    if (sporkGt(d, fm_len)) {
        d = fm_len
    }
    __sporkCall(__sporkProp(fm_re, "copyWithin"), listOf<Any?>(0, d, fm_len))
    __sporkCall(__sporkProp(fm_im, "copyWithin"), listOf<Any?>(0, d, fm_len))
    __sporkCall(__sporkProp(fm_zr, "copyWithin"), listOf<Any?>(0, d, fm_len))
    __sporkCall(__sporkProp(fm_zi, "copyWithin"), listOf<Any?>(0, d, fm_len))
    fm_len = sporkSub(fm_len, d)
    fm_base = sporkAdd(fm_base, d)
}
fun fm_now(): Any? {
    return sporkDiv(sporkAdd(fm_base, fm_len), fm_fsd)
}
fun fm_freq(i0: Any?, i1: Any?): Any? {
    var a: Int = __sporkNum(sporkSub(Math.round(__sporkNum(i0)).toInt(), fm_base)).toInt()
    var b: Int = __sporkNum(sporkSub(Math.round(__sporkNum(i1)).toInt(), fm_base)).toInt()
    var ln: Int = __sporkNum(fm_len).toInt()
    if (b <= a) {
        b = a + 1
    }
    if (a < 0 || b > ln) {
        return Double.NaN
    }
    var re: SporkTyped = (fm_re as SporkTyped)
    var im: SporkTyped = (fm_im as SporkTyped)
    var sr: Double = 0.0
    var si: Double = 0.0
    for (i in (if (a <= b) (a until b) else (a downTo (b + 1)))) {
        sr += re[i]
        si += im[i]
    }
    if (sr == 0.0 && si == 0.0) {
        return Double.NaN
    }
    return sporkAdd(1900, sporkDiv(sporkMul(Math.atan2(si.toDouble(), sr.toDouble()), fm_fs), DOS_PI))
}
fun fm_rho(i0: Any?, i1: Any?): Any? {
    var base: Int = __sporkNum(fm_base).toInt()
    var a: Int = Math.round(__sporkNum(i0)).toInt() - base
    var b: Int = Math.round(__sporkNum(i1)).toInt() - base
    var ln: Int = __sporkNum(fm_len).toInt()
    if (b <= a) {
        b = a + 1
    }
    if (a < 0 || b > ln) {
        return Double.NaN
    }
    var kk: Double = __sporkNum(sporkDiv(sporkMul(sporkMul(2, Math.PI), 700), fm_fsd))
    var zr: SporkTyped = (fm_zr as SporkTyped)
    var zi: SporkTyped = (fm_zi as SporkTyped)
    var sr: Double = 0.0
    var si: Double = 0.0
    var pw: Double = 0.0
    for (i in (if (a <= b) (a until b) else (a downTo (b + 1)))) {
        var th: Double = kk * (base + i)
        val c: Double = Math.cos(th.toDouble())
        var sn: Double = Math.sin(th.toDouble())
        var xr: Double = zr[i]
        var xi: Double = zi[i]
        sr += (xr * c - xi * sn)
        si += (xr * sn + xi * c)
        pw += (xr * xr + xi * xi)
    }
    if (pw == 0.0) {
        return Double.NaN
    }
    return (sr * sr + si * si) / ((b - a) * pw)
}
fun dec_init(fs: Any?) {
    fm_init(fs)
    dec_estado = "buscar"
    dec_forzado = null
    dec_scanT = 0.0
    dec_modo = null
    dec_esperado = 0.0
    dec_fila = 0
    dec_fallos = 0
    dec_tol = 0.02
    dec_r36y = null
    dec_r36cr = null
    dec_pulsos = mutableListOf<Any?>()
    dec_rIni = -1.0
    dec_rFin = -1.0
    dec_pulsoT = 0.0
    dec_ultDiag = 0.0
    dec_ultTexto = ""
    dec_ultAviso = -10.0
    st_level = 0.0
    st_f = Double.NaN
    st_diag = ""
    st_fila = 0
    st_estado = "buscar"
}
fun F(t0: Any?, t1: Any?): Any? {
    return fm_freq(sporkMul(t0, fm_fsd), sporkMul(t1, fm_fsd))
}
fun R(t0: Any?, t1: Any?): Any? {
    return fm_rho(sporkMul(t0, fm_fsd), sporkMul(t1, fm_fsd))
}
fun val_(f: Any?): Any? {
    return if (f != f) 0.0 else maxOf(0.toDouble(), minOf(255.toDouble(), __sporkNum(sporkMul(sporkDiv(sporkSub(f, 1500), 800), 255))).toDouble())
}
fun ventana_sync(syncT: Any?): Any? {
    return maxOf(0.0024, minOf(0.008, __sporkNum(sporkMul(0.5, syncT))).toDouble())
}
fun canal(t0: Any?, T: Any?, w: Any?): Any? {
    var out_ = Float32Array(w)
    for (j in (if (__sporkNum(0).toInt() <= __sporkNum(w).toInt()) (__sporkNum(0).toInt() until __sporkNum(w).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(w).toInt() + 1)))) {
        out_[j] = val_(F(sporkAdd(t0, sporkDiv(sporkMul(j, T), w)), sporkAdd(t0, sporkDiv(sporkMul((j + 1), T), w))))
    }
    return out_
}
fun ycc(y: Any?, cr: Any?, cb2: Any?, w: Any?): Any? {
    var px = Uint8ClampedArray(sporkMul(w, 4))
    for (x in (if (__sporkNum(0).toInt() <= __sporkNum(w).toInt()) (__sporkNum(0).toInt() until __sporkNum(w).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(w).toInt() + 1)))) {
        var c1 = if (cr != null) sporkSub(__sporkIndex(cr, minOf(__sporkNum(sporkSub(__sporkProp(cr, "length"), 1)), Math.floor(__sporkNum(sporkDiv(sporkMul(x, __sporkProp(cr, "length")), w))).toInt().toDouble())), 128) else 0.0
        var c2 = if (cb2 != null) sporkSub(__sporkIndex(cb2, minOf(__sporkNum(sporkSub(__sporkProp(cb2, "length"), 1)), Math.floor(__sporkNum(sporkDiv(sporkMul(x, __sporkProp(cb2, "length")), w))).toInt().toDouble())), 128) else 0.0
        px[(x * 4)] = sporkAdd(__sporkIndex(y, x), sporkMul(1.402, c1))
        px[(x * 4 + 1)] = sporkSub(sporkSub(__sporkIndex(y, x), sporkMul(0.344136, c2)), sporkMul(0.714136, c1))
        px[(x * 4 + 2)] = sporkAdd(__sporkIndex(y, x), sporkMul(1.772, c2))
        px[(x * 4 + 3)] = 255
    }
    return px
}
fun emite(y: Any?, px: Any?): Any? {
    if (sporkGte(y, 0) && __sporkTruthy(sporkLt(y, __sporkProp(dec_modo, "h")))) {
        return ev_fila(y, px)
    }
    return null
}
fun busca_sync(esp: Any?, tol: Any?, syncT: Any?, estricto: Any?): Any? {
    var ws = ventana_sync(syncT)
    var ini = -1.0
    var fin = -1.0
    var mIni = -1.0
    var mFin = -1.0
    var mLen = -1.0
    var a = sporkSub(sporkSub(esp, tol), sporkMul(0.3, ws))
    var a1 = sporkSub(sporkAdd(sporkAdd(esp, tol), syncT), sporkMul(0.7, ws))
    while (sporkLte(a, a1)) {
        if (sporkGt(R(a, sporkAdd(a, ws)), 0.25)) {
            if (ini < 0) {
                ini = __sporkNum(a)
            }
            fin = __sporkNum(a)
        } else {
            if (sporkGte(ini, 0) && sporkGt(sporkSub(fin, ini), mLen)) {
                mLen = __sporkNum(sporkSub(fin, ini))
                mIni = __sporkNum(ini)
                mFin = __sporkNum(fin)
            }
            ini = -1.0
        }
        a = sporkAdd(a, 0.0002)
    }
    if (sporkGte(ini, 0) && sporkGt(sporkSub(fin, ini), mLen)) {
        mLen = __sporkNum(sporkSub(fin, ini))
        mIni = __sporkNum(ini)
        mFin = __sporkNum(fin)
    }
    if (sporkLt(mIni, 0) || sporkLt(mLen, sporkMul(0.55, syncT))) {
        return Double.NaN
    }
    if (__sporkTruthy(estricto) && sporkGt(Math.abs(__sporkNum(sporkSub(mLen, syncT))), sporkMul(0.3, syncT))) {
        return Double.NaN
    }
    return sporkSub(sporkAdd(mFin, sporkMul(0.5, ws)), syncT)
}
fun dec_empieza(m: Any?, t0: Any?, tol: Any?): Any? {
    dec_modo = m
    dec_esperado = t0
    dec_fila = 0
    dec_fallos = 0
    dec_tol = tol
    dec_r36y = null
    dec_r36cr = null
    dec_pulsos = mutableListOf<Any?>()
    dec_rIni = -1.0
    dec_estado = "imagen"
    return ev_modo(m)
}
fun rastrea_pulsos() {
    var now = fm_now()
    if (sporkLt(dec_pulsoT, sporkSub(now, 6))) {
        dec_pulsoT = sporkSub(now, 6)
    }
    var a = dec_pulsoT
    while (sporkLte(sporkAdd(a, WP), sporkSub(now, 0.03))) {
        if (sporkGt(R(a, sporkAdd(a, WP)), 0.25)) {
            if (sporkLt(dec_rIni, 0)) {
                dec_rIni = a
            }
            dec_rFin = a
        } else {
            if (sporkGte(dec_rIni, 0)) {
                var ancho = sporkSub(dec_rFin, dec_rIni)
                if (sporkGte(ancho, 0.0035) && sporkLte(ancho, 0.03)) {
                    (dec_pulsos as MutableList<Any?>).add(mutableListOf(sporkAdd(dec_rFin, (0.5 * WP)), ancho))
                }
                dec_rIni = -1.0
            }
        }
        a = sporkAdd(a, 0.0005)
    }
    dec_pulsoT = a
    while (sporkGt(__sporkProp(dec_pulsos, "length"), 80)) {
        __sporkCall(__sporkProp(dec_pulsos, "shift"), listOf<Any?>())
    }
}
fun busca_pulso(t: Any?, sT: Any?): Any? {
    var i = sporkSub(__sporkProp(dec_pulsos, "length"), 1)
    while (sporkGte(i, 0)) {
        var p = __sporkIndex(dec_pulsos, i)
        if (sporkLt(__sporkIndex(p, 0), sporkSub(t, TOLP))) {
            break
        }
        if (Math.abs(__sporkNum(sporkSub(__sporkIndex(p, 0), t))) <= TOLP && sporkLte(Math.abs(__sporkNum(sporkSub(__sporkIndex(p, 1), sT))), sporkAdd(sporkMul(0.35, sT), 0.0006))) {
            return p
        }
        i = sporkSub(i, 1)
    }
    return null
}
fun cadencia_pulsos(): Boolean {
    var n = __sporkProp(dec_pulsos, "length")
    var i = sporkSub(n, 1)
    while (sporkGte(i, 3) && sporkGte(i, sporkSub(n, 12))) {
        var p3 = __sporkIndex(dec_pulsos, i)
        for (m in (ORDENADOS as Iterable<Any?>)) {
            if (sporkGt(Math.abs(__sporkNum(sporkSub(__sporkIndex(p3, 1), __sporkProp(m, "sync")))), sporkAdd(sporkMul(0.35, __sporkProp(m, "sync")), 0.0006))) {
                continue
            }
            var p2 = busca_pulso(sporkSub(__sporkIndex(p3, 0), __sporkProp(m, "linea")), __sporkProp(m, "sync"))
            if (p2 == null) {
                continue
            }
            var p1 = busca_pulso(sporkSub(__sporkIndex(p2, 0), __sporkProp(m, "linea")), __sporkProp(m, "sync"))
            if (p1 == null) {
                continue
            }
            var p0 = busca_pulso(sporkSub(__sporkIndex(p1, 0), __sporkProp(m, "linea")), __sporkProp(m, "sync"))
            if (p0 == null) {
                continue
            }
            ev_log(sporkAdd(sporkAdd("modo ", __sporkProp(m, "nombre")), " reconocido por la cadencia de sync (sin VIS)"))
            dec_scanT = sporkAdd(sporkSub(__sporkIndex(p0, 0), __sporkProp(m, "sync")), 0.01)
            dec_empieza(m, sporkSub(__sporkIndex(p0, 0), __sporkProp(m, "sync")), 0.004)
            return true
        }
        i = sporkSub(i, 1)
    }
    return false
}
fun mediana(v: Any?): Any? {
    var b = run { val __cmp: (Any?, Any?) -> Any? = { x: Any?, y: Any? -> sporkSub(x, y) }; (__sporkSliceAny(v) as MutableList<Any?>).sortWith { __x, __y -> __sporkNum(__cmp(__x, __y)).let { if (it < 0) -1 else if (it > 0) 1 else 0 } }; __sporkSliceAny(v) }
    return __sporkIndex(b, Math.floor(__sporkNum(sporkDiv(__sporkProp(b, "length"), 2))).toInt())
}
fun diagnostico(): Any? {
    var cerca: Any? = null
    var now = fm_now()
    if (sporkLt(sporkSub(now, dec_ultDiag), 3)) {
        return null
    }
    dec_ultDiag = now
    var rec = (__sporkIter(dec_pulsos)).filter({ p: Any? -> sporkGt(__sporkIndex(p, 0), sporkSub(now, 8)) }).toMutableList()
    var txt = sporkAdd(__sporkProp(rec, "length"), " pulsos de 1200 Hz en 8 s")
    if (sporkGte(__sporkProp(rec, "length"), 2)) {
        var iv = mutableListOf<Any?>()
        var an = rec.map({ p: Any? -> __sporkIndex(p, 1) }).toMutableList()
        for (i in (if (__sporkNum(1).toInt() <= __sporkNum(__sporkProp(rec, "length")).toInt()) (__sporkNum(1).toInt() until __sporkNum(__sporkProp(rec, "length")).toInt()) else (__sporkNum(1).toInt() downTo (__sporkNum(__sporkProp(rec, "length")).toInt() + 1)))) {
            (iv as MutableList<Any?>).add(sporkSub(__sporkIndex(rec[i], 0), __sporkIndex(rec[i - 1], 0)))
        }
        var mi = mediana(iv)
        cerca = ""
        for (m in (ORDENADOS as Iterable<Any?>)) {
            if (sporkLt(sporkDiv(Math.abs(__sporkNum(sporkSub(__sporkProp(m, "linea"), mi))), __sporkProp(m, "linea")), 0.05)) {
                cerca = __sporkProp(m, "nombre")
            }
        }
        txt = sporkAdd(sporkAdd(sporkAdd(sporkAdd(sporkAdd(sporkAdd(__sporkProp(rec, "length"), " pulsos de sync · cada "), Math.round(__sporkNum(sporkMul(mi, 1000))).toInt()), " ms · ancho "), __sporkCall(__sporkProp(sporkMul(mediana(an), 1000), "toFixed"), listOf<Any?>(1))), " ms"), (if (cerca != "") sporkAdd(" → parece ", cerca) else ""))
    }
    st_diag = txt
    if (txt != dec_ultTexto) {
        dec_ultTexto = txt
        return ev_log(sporkAdd("sync: ", txt))
    }
    return null
}
fun paso_buscar(): Boolean {
    var s: Any? = null
    var ok: Any? = null
    var bits: Any? = null
    rastrea_pulsos()
    while (sporkLte(sporkAdd(dec_scanT, 0.32), fm_now())) {
        var p = dec_scanT
        dec_scanT = sporkAdd(dec_scanT, 0.004)
        if (!sporkGt(R(sporkAdd(p, 0.010), sporkAdd(p, 0.020)), 0.35)) {
            continue
        }
        var fl = F(sporkSub(p, 0.15), sporkSub(p, 0.012))
        if (!(sporkGt(fl, 1830) && sporkLt(fl, 1970))) {
            continue
        }
        s = p
        for (a in __sporkRangeStep(sporkSub(p, 0.02), sporkAdd(p, 0.03), false, 0.0005)) {
            if (sporkGt(R(a, sporkAdd(a, 0.004)), 0.25)) {
                s = sporkAdd(a, 0.002)
                break
            }
        }
        bits = 0
        var unos = 0
        ok = true
        for (k in (0 until 8)) {
            var fb = F(sporkAdd(sporkAdd(s, (0.03 * (k + 1))), 0.006), sporkSub(sporkAdd(s, (0.03 * (k + 2))), 0.006))
            if (fb != fb || sporkLt(fb, 1020) || sporkGt(fb, 1380)) {
                ok = false
                break
            }
            var bit = if (sporkLt(fb, 1200)) 1 else 0
            if (k < 7) {
                bits = (__sporkBit("or", bits, (bit shl k)) as Int)
            }
            unos += bit
        }
        if (!__sporkTruthy(ok) || (unos).and(1) != 0) {
            if (sporkGt(sporkSub(s, dec_ultAviso), 1)) {
                dec_ultAviso = s
                ev_log("posible VIS descartado (bits o paridad no válidos): señal con ruido o distorsionada")
            }
            continue
        }
        if (!sporkGt(R(sporkAdd(s, 0.276), sporkAdd(s, 0.294)), 0.35)) {
            continue
        }
        var m = modo_por_vis(bits)
        if (m == null) {
            ev_log(sporkAdd(sporkAdd("VIS ", bits), ": modo no soportado"))
            dec_scanT = sporkAdd(s, 0.3)
            continue
        }
        ev_log(sporkAdd(sporkAdd(sporkAdd("VIS ", bits), " → "), __sporkProp(m, "nombre")))
        dec_scanT = sporkAdd(s, 0.3)
        dec_empieza(m, sporkAdd(sporkAdd(s, 0.3), __sporkProp(m, "first")), 0.03)
        return true
    }
    if (cadencia_pulsos()) {
        return true
    }
    diagnostico()
    fm_drop_before(sporkMul((minOf(__sporkNum(dec_scanT), __sporkNum(fm_now())) - 4.0), fm_fsd))
    return false
}
fun paso_bloqueo(): Boolean {
    var m = dec_forzado
    while (sporkLte(sporkAdd(sporkAdd(dec_scanT, sporkMul(2, __sporkProp(m, "linea"))), 0.03), fm_now())) {
        var p = dec_scanT
        dec_scanT = sporkAdd(dec_scanT, 0.003)
        val t0 = busca_sync(p, 0.0015, __sporkProp(m, "sync"), true)
        if (t0 != t0) {
            continue
        }
        val t1 = busca_sync(sporkAdd(t0, __sporkProp(m, "linea")), 0.004, __sporkProp(m, "sync"), true)
        if (t1 != t1) {
            continue
        }
        val t2 = busca_sync(sporkAdd(t1, __sporkProp(m, "linea")), 0.004, __sporkProp(m, "sync"), true)
        if (t2 != t2) {
            continue
        }
        dec_scanT = sporkAdd(t0, 0.01)
        ev_log("sync encontrado sin VIS")
        dec_empieza(m, t0, 0.004)
        return true
    }
    fm_drop_before(sporkMul(sporkSub(dec_scanT, 1.0), fm_fsd))
    return false
}
fun termina_imagen(fin: Any?): Any? {
    dec_estado = if (dec_forzado != null) "bloqueo" else "buscar"
    dec_scanT = maxOf(__sporkNum(dec_scanT), __sporkNum(dec_esperado))
    dec_pulsoT = maxOf(__sporkNum(dec_pulsoT), __sporkNum(dec_esperado))
    dec_rIni = -1.0
    return if (__sporkTruthy(fin)) ev_fin() else ev_aborta()
}
fun decodifica(t_s: Any?) {
    var m = dec_modo
    var w = __sporkProp(m, "w")
    if (__sporkProp(m, "tipo") == "rgb") {
        val r = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 0)), __sporkProp(m, "scan"), w)
        var g = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 1)), __sporkProp(m, "scan"), w)
        var b = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 2)), __sporkProp(m, "scan"), w)
        var px = Uint8ClampedArray(sporkMul(w, 4))
        for (x in (if (__sporkNum(0).toInt() <= __sporkNum(w).toInt()) (__sporkNum(0).toInt() until __sporkNum(w).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(w).toInt() + 1)))) {
            px[(x * 4)] = __sporkIndex(r, x)
            px[(x * 4 + 1)] = __sporkIndex(g, x)
            px[(x * 4 + 2)] = __sporkIndex(b, x)
            px[(x * 4 + 3)] = 255
        }
        emite(dec_fila, px)
        dec_fila = sporkAdd(dec_fila, 1)
    } else {
        if (__sporkProp(m, "tipo") == "pd") {
            var ye = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 0)), __sporkProp(m, "scan"), w)
            var ry = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 1)), __sporkProp(m, "scan"), w)
            var by_ = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 2)), __sporkProp(m, "scan"), w)
            var yo = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 3)), __sporkProp(m, "scan"), w)
            emite(dec_fila, ycc(ye, ry, by_, w))
            emite(sporkAdd(dec_fila, 1), ycc(yo, ry, by_, w))
            dec_fila = sporkAdd(dec_fila, 2)
        } else {
            var y = canal(sporkAdd(t_s, 0.012), 0.088, 320)
            var fsep = F(sporkAdd(t_s, 0.1007), sporkAdd(t_s, 0.1038))
            val c = canal(sporkAdd(t_s, 0.106), 0.044, 160)
            var par = if (fsep == fsep) sporkLt(fsep, 1900) else (__sporkBit("and", dec_fila, 1) == 0)
            if (par) {
                dec_r36y = y
                dec_r36cr = c
                emite(dec_fila, ycc(y, c, null, 320))
            } else {
                if (dec_r36y != null && dec_r36cr != null) {
                    emite(sporkSub(dec_fila, 1), ycc(dec_r36y, dec_r36cr, c, 320))
                }
                emite(dec_fila, ycc(y, dec_r36cr, c, 320))
            }
            dec_fila = sporkAdd(dec_fila, 1)
        }
    }
    st_fila = dec_fila
}
fun paso_imagen(): Boolean {
    var m = dec_modo
    if (sporkLt(fm_now(), sporkAdd(sporkAdd(sporkAdd(dec_esperado, dec_tol), __sporkProp(m, "fin")), 0.003))) {
        return false
    }
    var t_s = busca_sync(dec_esperado, dec_tol, __sporkProp(m, "sync"), false)
    if (t_s != t_s) {
        dec_fallos = sporkAdd(dec_fallos, 1)
        t_s = dec_esperado
    } else {
        dec_fallos = 0
    }
    if (sporkGt(dec_fallos, 10)) {
        ev_log(sporkAdd("se perdió la señal en la línea ", dec_fila))
        termina_imagen(false)
        return true
    }
    decodifica(t_s)
    dec_esperado = sporkAdd(t_s, __sporkProp(m, "linea"))
    dec_tol = 0.006
    if (sporkGte(dec_fila, __sporkProp(m, "h"))) {
        termina_imagen(true)
        return true
    }
    fm_drop_before(sporkMul(sporkSub(sporkAdd(dec_esperado, __sporkProp(m, "ini")), 0.03), fm_fsd))
    return true
}
fun dec_avanza() {
    for (guard in (0 until 100000)) {
        var seguir = if (dec_estado == "imagen") paso_imagen() else (if (dec_estado == "bloqueo") paso_bloqueo() else paso_buscar())
        if (!seguir) {
            break
        }
    }
}
fun dec_process(x: Any?) {
    var xs: SporkTyped = (x as SporkTyped)
    var n: Int = __sporkNum(__sporkProp(x, "length")).toInt()
    var s2: Double = 0.0
    for (i in (if (0 <= n) (0 until n) else (0 downTo (n + 1)))) {
        s2 += (xs[i] * xs[i])
    }
    st_level = Math.sqrt((s2 / maxOf(1, n)).toDouble())
    fm_push(x)
    dec_avanza()
    st_estado = dec_estado
    var now = fm_now()
    st_f = if (sporkGt(st_level, 0.003)) F(sporkSub(now, 0.03), now) else Double.NaN
}
fun enc_tono(f: Any?, d: Any?) {
    enc_t = sporkAdd(enc_t, d)
    var out_: SporkTyped = (enc_out as SporkTyped)
    var n: Int = __sporkNum(enc_n).toInt()
    var ph: Double = __sporkNum(enc_ph)
    var fs: Double = __sporkNum(enc_fs)
    var fin: Int = Math.round(__sporkNum(sporkMul(enc_t, fs))).toInt()
    var nout: Int = __sporkNum(__sporkProp(out_, "length")).toInt()
    if (fin > nout) {
        fin = nout
    }
    var wd: Double = __sporkNum(sporkDiv(sporkMul(DOS_PI, f), fs))
    while (n < fin) {
        ph += wd
        if (sporkGt(ph, DOS_PI)) {
            ph = __sporkNum(sporkSub(ph, DOS_PI))
        }
        out_[n] = (0.8 * Math.sin(ph.toDouble()))
        n += 1
    }
    enc_n = n
    enc_ph = ph
}
fun enc_barrido(vals: Any?, T: Any?) {
    var d = sporkDiv(T, __sporkProp(vals, "length"))
    for (i in (if (__sporkNum(0).toInt() <= __sporkNum(__sporkProp(vals, "length")).toInt()) (__sporkNum(0).toInt() until __sporkNum(__sporkProp(vals, "length")).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(__sporkProp(vals, "length")).toInt() + 1)))) {
        enc_tono((1500 + 800 * maxOf(0.toDouble(), minOf(255.toDouble(), __sporkNum(__sporkIndex(vals, i))).toDouble()) / 255), d)
    }
}
fun enc_plano(img: Any?, w: Any?, y: Any?, c: Any?): Any? {
    var a = Float32Array(w)
    for (x in (if (__sporkNum(0).toInt() <= __sporkNum(w).toInt()) (__sporkNum(0).toInt() until __sporkNum(w).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(w).toInt() + 1)))) {
        a[x] = __sporkIndex(img, sporkAdd(sporkMul(sporkAdd(sporkMul(y, w), x), 4), c))
    }
    return a
}
fun enc_ycc_fila(img: Any?, w: Any?, y: Any?): Any? {
    var yy = Float32Array(w)
    var cb = Float32Array(w)
    var cr = Float32Array(w)
    for (x in (if (__sporkNum(0).toInt() <= __sporkNum(w).toInt()) (__sporkNum(0).toInt() until __sporkNum(w).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(w).toInt() + 1)))) {
        var i = sporkMul(sporkAdd(sporkMul(y, w), x), 4)
        val r = __sporkIndex(img, i)
        var g = __sporkIndex(img, sporkAdd(i, 1))
        var b = __sporkIndex(img, sporkAdd(i, 2))
        yy[x] = sporkAdd(sporkAdd(sporkMul(0.299, r), sporkMul(0.587, g)), sporkMul(0.114, b))
        cb[x] = sporkAdd(sporkSub(sporkSub(128, sporkMul(0.168736, r)), sporkMul(0.331264, g)), sporkMul(0.5, b))
        cr[x] = sporkSub(sporkSub(sporkAdd(128, sporkMul(0.5, r)), sporkMul(0.418688, g)), sporkMul(0.081312, b))
    }
    return mutableMapOf<String, Any?>("Y" to yy, "Cb" to cb, "Cr" to cr)
}
fun sstv_codifica(m: Any?, img: Any?, fs: Any?): Any? {
    var b: Any? = null
    var y: Any? = null
    var c: Any? = null
    var a: Any? = null
    var w = __sporkProp(m, "w")
    var h = __sporkProp(m, "h")
    enc_out = Float32Array(Math.ceil(__sporkNum(sporkMul(sporkAdd(sporkAdd(1.2, sporkMul(sporkDiv(h, __sporkProp(m, "rows")), __sporkProp(m, "linea"))), 1.5), fs))).toInt())
    enc_fs = fs
    enc_t = 0.0
    enc_n = 0
    enc_ph = 0.0
    enc_tono(1900, 0.3)
    enc_tono(1200, 0.01)
    enc_tono(1900, 0.3)
    enc_tono(1200, 0.03)
    var par = 0
    for (k in (0 until 7)) {
        b = __sporkBit("and", __sporkBit("shr", __sporkProp(m, "vis"), k), 1)
        par = (__sporkBit("xor", par, b) as Int)
        enc_tono((if (b == 1) 1100 else 1300), 0.03)
    }
    enc_tono((if (par == 1) 1100 else 1300), 0.03)
    enc_tono(1200, 0.03)
    if (__sporkProp(m, "tipo") == "rgb") {
        for (__y in (if (__sporkNum(0).toInt() <= __sporkNum(h).toInt()) (__sporkNum(0).toInt() until __sporkNum(h).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(h).toInt() + 1)))) {
            y = __y
            if (__sporkTruthy(__sporkProp(m, "scott"))) {
                enc_tono(1500, __sporkProp(m, "sep"))
                enc_barrido(enc_plano(img, w, y, 1), __sporkProp(m, "scan"))
                enc_tono(1500, __sporkProp(m, "sep"))
                enc_barrido(enc_plano(img, w, y, 2), __sporkProp(m, "scan"))
                enc_tono(1200, __sporkProp(m, "sync"))
                enc_tono(1500, __sporkProp(m, "pre"))
                enc_barrido(enc_plano(img, w, y, 0), __sporkProp(m, "scan"))
            } else {
                enc_tono(1200, __sporkProp(m, "sync"))
                enc_tono(1500, __sporkProp(m, "pre"))
                for (__c in mutableListOf(1, 2, 0)) {
                    c = __c
                    enc_barrido(enc_plano(img, w, y, c), __sporkProp(m, "scan"))
                    enc_tono(1500, __sporkProp(m, "sep"))
                }
            }
        }
    } else {
        if (__sporkProp(m, "tipo") == "pd") {
            for (__y in __sporkRangeStep(0, h, true, 2)) {
                y = __y
                a = enc_ycc_fila(img, w, y)
                b = enc_ycc_fila(img, w, sporkAdd(y, 1))
                var cr = Float32Array(w)
                var cb2 = Float32Array(w)
                for (x in (if (__sporkNum(0).toInt() <= __sporkNum(w).toInt()) (__sporkNum(0).toInt() until __sporkNum(w).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(w).toInt() + 1)))) {
                    cr[x] = sporkDiv(sporkAdd(__sporkIndex(__sporkProp(a, "Cr"), x), __sporkIndex(__sporkProp(b, "Cr"), x)), 2)
                    cb2[x] = sporkDiv(sporkAdd(__sporkIndex(__sporkProp(a, "Cb"), x), __sporkIndex(__sporkProp(b, "Cb"), x)), 2)
                }
                enc_tono(1200, __sporkProp(m, "sync"))
                enc_tono(1500, __sporkProp(m, "pre"))
                enc_barrido(__sporkProp(a, "Y"), __sporkProp(m, "scan"))
                enc_barrido(cr, __sporkProp(m, "scan"))
                enc_barrido(cb2, __sporkProp(m, "scan"))
                enc_barrido(__sporkProp(b, "Y"), __sporkProp(m, "scan"))
            }
        } else {
            for (__y in (if (__sporkNum(0).toInt() <= __sporkNum(h).toInt()) (__sporkNum(0).toInt() until __sporkNum(h).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(h).toInt() + 1)))) {
                y = __y
                var y0 = sporkSub(y, __sporkBit("and", y, 1))
                a = enc_ycc_fila(img, w, y0)
                b = enc_ycc_fila(img, w, sporkAdd(y0, 1))
                c = enc_ycc_fila(img, w, y)
                var ch = Float32Array(160)
                for (i in (0 until 160)) {
                    var x0 = 2 * i
                    var x1 = x0 + 1
                    ch[i] = (if (__sporkBit("and", y, 1) == 0) sporkDiv(sporkAdd(sporkAdd(sporkAdd(__sporkIndex(__sporkProp(a, "Cr"), x0), __sporkIndex(__sporkProp(a, "Cr"), x1)), __sporkIndex(__sporkProp(b, "Cr"), x0)), __sporkIndex(__sporkProp(b, "Cr"), x1)), 4) else sporkDiv(sporkAdd(sporkAdd(sporkAdd(__sporkIndex(__sporkProp(a, "Cb"), x0), __sporkIndex(__sporkProp(a, "Cb"), x1)), __sporkIndex(__sporkProp(b, "Cb"), x0)), __sporkIndex(__sporkProp(b, "Cb"), x1)), 4))
                }
                enc_tono(1200, 0.009)
                enc_tono(1500, 0.003)
                enc_barrido(__sporkProp(c, "Y"), 0.088)
                enc_tono((if (__sporkBit("and", y, 1) == 0) 1500 else 2300), 0.0045)
                enc_tono(1900, 0.0015)
                enc_barrido(ch, 0.044)
            }
        }
    }
    return enc_out
}
fun imagen_sintetica(w: Any?, h: Any?): Any? {
    var c: Any? = null
    var px = Uint8ClampedArray(sporkMul(sporkMul(w, h), 4))
    var barras = mutableListOf(mutableListOf(255, 255, 255), mutableListOf(255, 255, 0), mutableListOf(0, 255, 255), mutableListOf(0, 255, 0), mutableListOf(255, 0, 255), mutableListOf(255, 0, 0), mutableListOf(0, 0, 255), mutableListOf(0, 0, 0))
    for (y in (if (__sporkNum(0).toInt() <= __sporkNum(h).toInt()) (__sporkNum(0).toInt() until __sporkNum(h).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(h).toInt() + 1)))) {
        for (x in (if (__sporkNum(0).toInt() <= __sporkNum(w).toInt()) (__sporkNum(0).toInt() until __sporkNum(w).toInt()) else (__sporkNum(0).toInt() downTo (__sporkNum(w).toInt() + 1)))) {
            c = mutableListOf(30, 58, 138)
            if (sporkLt(y, sporkMul(h, 0.25))) {
                c = barras[Math.floor(__sporkNum(sporkDiv((x * 8), w))).toInt()]
            } else {
                if (sporkLt(y, sporkMul(h, 0.37))) {
                    var v = sporkDiv((255 * x), sporkSub(w, 1))
                    c = mutableListOf(v, v, v)
                } else {
                    var dx = sporkSub(x, sporkMul(w, 0.78))
                    var dy = sporkSub(y, sporkMul(h, 0.68))
                    if (sporkLt(sporkAdd(sporkMul(dx, dx), sporkMul(dy, dy)), sporkMul(sporkMul(h, 0.17), sporkMul(h, 0.17)))) {
                        c = mutableListOf(245, 158, 11)
                    }
                }
            }
            var i = sporkMul(sporkAdd(sporkMul(y, w), x), 4)
            px[i] = __sporkIndex(c, 0)
            px[sporkAdd(i, 1)] = __sporkIndex(c, 1)
            px[sporkAdd(i, 2)] = __sporkIndex(c, 2)
            px[sporkAdd(i, 3)] = 255
        }
    }
    return px
}
// ── fin import "./dsp" ─

fun bench(): String {
    var m: Any? = null
    var chk_sum = 0
    var chk_rows = 0
    var chk_modo = ""
    val t0 = System.currentTimeMillis()
    val sigs = mutableListOf<Any?>()
    for (nombre in mutableListOf("Robot 36", "Martin M2", "PD 50", "Scottie S2")) {
        m = null
        for (c in MODOS) {
            if (__sporkProp(c, "nombre") == nombre) {
                m = c
            }
        }
        (sigs as MutableList<Any?>).add(sstv_codifica(m, imagen_sintetica(__sporkProp(m, "w"), __sporkProp(m, "h")), 48000))
    }
    val t1 = System.currentTimeMillis()
    val filas = 0
    for (sig in sigs) {
        dec_init(48000)
        var i = 0
        while (sporkLt(i, __sporkProp(sig, "length"))) {
            dec_process(__sporkSliceAny(sig, i, minOf(__sporkNum(__sporkProp(sig, "length")), (i + 4096).toDouble())))
            i += 4096
        }
    }
    val t2 = System.currentTimeMillis()
    val r = "codificar ${(t1 - t0)} ms · decodificar ${(t2 - t1)} ms · filas ${chk_rows}"
    println(r)
    return r
}

var chk_rows = 0

fun ev_log(t: Any?) {

}

fun ev_modo(m: Any?) {

}

fun ev_aborta() {

}

fun ev_fin() {

}

fun ev_fila(y: Any?, px: Any?) {
    chk_rows += 1
}

fun main() {
    System.setOut(java.io.PrintStream(java.io.FileOutputStream(java.io.FileDescriptor.out), true, "UTF-8"))
    val app = App("SSTV · Kotlin + spkui.dll", 520, 420, "light", "#0284c7")
    val msg = app.state("msg", "Pulsa para medir (codificar + decodificar Robot 36, Martin M2, PD 50, Scottie S2)")
    var chk_sum = 0
    var chk_modo = ""
    __sporkCall(__sporkProp(app, "add"), listOf<Any?>(Card(H1("SSTV en Kotlin nativo"), P(msg), Button("Medir", app.on_click({ msg.set_("midiendo..."); msg.set_(bench()) })))))
    app.run_()
    if (__spkui_started) kotlin.system.exitProcess(0)
}

// ── Prelude (funciones de librería Spork) ──
@Suppress("UNCHECKED_CAST")
fun __pdIdx(x: Any?, i: Any?): Any? = when (x) { is Map<*, *> -> x[i]; is List<*> -> (i as? Number)?.toInt()?.let { n -> if (n < 0) x.getOrNull(x.size + n) else x.getOrNull(n) }; is String -> (i as? Number)?.toInt()?.let { n -> (if (n < 0) x.getOrNull(x.length + n) else x.getOrNull(n))?.toString() }; else -> null }
