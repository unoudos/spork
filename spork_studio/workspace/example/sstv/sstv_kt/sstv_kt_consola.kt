// Generado por Spork (target kt) desde sstv_kt_consola.spk
// No editar a mano — se regenera en cada compilación con: spork build kt sstv_kt_consola.spk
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
    var r = sporkAdd(sporkAdd(b, T), sep)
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
        var t0 = busca_sync(p, 0.0015, __sporkProp(m, "sync"), true)
        if (t0 != t0) {
            continue
        }
        var t1 = busca_sync(sporkAdd(t0, __sporkProp(m, "linea")), 0.004, __sporkProp(m, "sync"), true)
        if (t1 != t1) {
            continue
        }
        var t2 = busca_sync(sporkAdd(t1, __sporkProp(m, "linea")), 0.004, __sporkProp(m, "sync"), true)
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
        var r = canal(sporkAdd(t_s, __sporkIndex(__sporkProp(m, "off"), 0)), __sporkProp(m, "scan"), w)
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
        var r = __sporkIndex(img, i)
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

var chk_modo = ""
var chk_sum: Any? = 0
var chk_rows = 0

fun ev_log(t: Any?) {

}

fun ev_modo(m: Any?) {
    chk_modo = (__sporkProp(m, "nombre") as String)
}

fun ev_aborta() {

}

fun ev_fin() {

}

fun ev_fila(y: Any?, px: Any?) {
    var s: Any? = 0
    var i = 0
    while (sporkLt(i, __sporkProp(px, "length"))) {
        s = sporkAdd(s, sporkMul(__sporkIndex(px, i), (i % 7 + 1)))
        i += 1
    }
    chk_sum = sporkAdd(chk_sum, s)
    chk_rows += 1
}

fun probar() {
    var m: Any? = null
    val sigs = mutableListOf<Any?>()
    val t_enc0 = System.currentTimeMillis()
    for (nombre in mutableListOf("Robot 36", "Martin M2", "PD 50", "Scottie S2")) {
        m = null
        for (c in MODOS) {
            if (__sporkProp(c, "nombre") == nombre) {
                m = c
            }
        }
        (sigs as MutableList<Any?>).add(sstv_codifica(m, imagen_sintetica(__sporkProp(m, "w"), __sporkProp(m, "h")), 48000))
    }
    println("codificar: ${(System.currentTimeMillis() - t_enc0)} ms")
    val t_dec0 = System.currentTimeMillis()
    for (sig in sigs) {
        chk_sum = 0
        chk_rows = 0
        dec_init(48000)
        var i = 0
        while (sporkLt(i, __sporkProp(sig, "length"))) {
            dec_process(__sporkSliceAny(sig, i, minOf(__sporkNum(__sporkProp(sig, "length")), (i + 4096).toDouble())))
            i += 4096
        }
        println("${chk_modo} filas=${chk_rows} suma=${chk_sum}")
    }
    println("decodificar: ${(System.currentTimeMillis() - t_dec0)} ms")
}

fun main() {
    System.setOut(java.io.PrintStream(java.io.FileOutputStream(java.io.FileDescriptor.out), true, "UTF-8"))
    probar()
}