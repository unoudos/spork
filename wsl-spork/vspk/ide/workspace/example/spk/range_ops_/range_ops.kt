// Generado por Spork (target kt) desde range_ops.spk
// No editar a mano — se regenera en cada compilación con: spork build kt range_ops.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

// ── Runtime dinámico — operandos sin tipo estático conocido ─────────────────
// Generado porque este archivo mezcla aritmética con parámetros o retornos
// sin tipo declarado en el .spk. Equivalente ligero del SporkValue +
// spork_add/sub/mul/div del target Rust: solo entra en juego para los
// valores dinámicos — todo lo demás sigue siendo Kotlin nativo normal.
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
// Coacciona cualquier valor dinámico a BigInteger SIN pasar por Double
// — a diferencia de __sporkNum, que trunca cualquier BigInteger a
// Double (y con él, toda la precisión de un entero de más de 15-17
// dígitos). Usado por sporkAdd/Sub/Mul/Div/Mod cuando detectan que
// alguno de los dos lados YA es BigInteger: ahí hay que mantener el
// otro lado también como BigInteger de punta a punta, en vez de volver
// a Double para la operación y perder justo la precisión por la que se
// usó BigInteger/i128/u128 en primer lugar. Bug real (sum.spk):
// "n + 1n" con "n" un BigInteger de 70 dígitos pasado vía bigint() —
// antes de este fix, sporkAdd solo miraba Int/String y caía al
// else -> __sporkNum(a) + __sporkNum(b), que convertía el BigInteger a
// Double y devolvía un resultado truncado/aproximado.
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
private fun sporkMod(a: Any?, b: Any?): Any? = when {
    a is java.math.BigInteger || b is java.math.BigInteger -> __sporkBig(a) % __sporkBig(b)
    a is Int && b is Int -> a % b
    else -> __sporkNum(a) % __sporkNum(b)
}
// '<'/'>'/'<='/'>=' sobre Any? no compilan en Kotlin (Any? no implementa
// Comparable) — a diferencia de sporkAdd, aquí no hace falta el caso
// especial de String porque, igual que en sporkSub/Mul/Div/Mod, solo se
// usan cuando al menos un lado es dinámico de origen numérico (contador
// de bucle, resultado de int()/parse_int, etc.); si algún día hace falta
// comparar Strings dinámicos habrá que añadir ese caso aquí también.
// Igual que arriba, con BigInteger de por medio se compara vía
// __sporkBig (no __sporkNum) para no perder precisión en la propia
// comparación.
private fun sporkLt(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) < __sporkBig(b) else __sporkNum(a) < __sporkNum(b)
private fun sporkGt(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) > __sporkBig(b) else __sporkNum(a) > __sporkNum(b)
private fun sporkLte(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) <= __sporkBig(b) else __sporkNum(a) <= __sporkNum(b)
private fun sporkGte(a: Any?, b: Any?): Boolean =
    if (a is java.math.BigInteger || b is java.math.BigInteger) __sporkBig(a) >= __sporkBig(b) else __sporkNum(a) >= __sporkNum(b)

var r = (1 until 11)

var pares = (r).filter({ x -> (sporkMod(x, 2) == 0) }).toMutableList()

var cuadrados = ((1 until 6)).map({ x -> sporkMul(x, x) }).toMutableList()


fun main() {
println(run { val __o: Any? = (r); when (__o) { is String -> __o.length; is Collection<*> -> __o.size; is Iterable<*> -> __o.count(); else -> 0 } })
println((r).first())
println((r).last())
println(pares)
println(cuadrados)
println((cuadrados as Iterable<Any?>).fold(0 as Any?) { __acc, __x -> sporkAdd(__acc, __x) })
}