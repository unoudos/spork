// Generado por Spork (target kt) desde pascua.spk
// No editar a mano — se regenera en cada compilación con: spork build kt pascua.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD")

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
private fun sporkMod(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) % __sporkBig(b)
    a is Int && b is Int -> a % b
    else -> __sporkNum(a) % __sporkNum(b)
}
private fun sporkLt(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) < __sporkBig(b) else __sporkNum(a) < __sporkNum(b)
fun main() {
    var M: Any? = null
    var N: Any? = null
    var dia: Any? = null
    var mes: Any? = null
    while (true) {
        val s = run { readlnOrNull() ?: "" }
        if (s == "") {
            __spkExit(0)
        }
        val anio = (s).toInt()
        if (anio < 1583 || anio > 2299) {
            println("Error: el algoritmo de Gauss solo vale para 1583-2299")
            continue
        }
        when (anio) {
            in (1583 until 1700) -> {
            M = 22
            N = 2
            }
            in (1700 until 1800) -> {
            M = 23
            N = 3
            }
            in (1800 until 1900) -> {
            M = 23
            N = 4
            }
            in (1900 until 2100) -> {
            M = 24
            N = 5
            }
            in (2100 until 2200) -> {
            M = 24
            N = 6
            }
            else -> {
            M = 25
            N = 0
            }
        }
        val a = anio % 19
        val b = anio % 4
        val c = anio % 7
        val d = sporkMod(sporkAdd((19 * a), M), 30)
        val e = sporkMod(sporkAdd(sporkAdd((2 * b + 4 * c), sporkMul(6, d)), N), 7)
        if (sporkLt(sporkAdd(d, e), 10)) {
            dia = sporkAdd(sporkAdd(d, e), 22)
            mes = "Marzo"
        } else {
            dia = sporkSub(sporkAdd(d, e), 9)
            mes = "Abril"
        }
        if (sporkSub(sporkAdd(d, e), 9) == 25 && mes == "Abril" && d == 28 && e == 6 && a > 10) {
            dia = 18
        }
        if (sporkSub(sporkAdd(d, e), 9) == 26 && mes == "Abril") {
            dia = 19
        }
        println("${dia} de ${mes}")
    }
}

class SporkExit(val code: Int) : RuntimeException("exit")
fun __spkExit(code: Int): Nothing { throw SporkExit(code) }
