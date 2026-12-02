// Generado por Spork (target kt) desde fib2.spk
// No editar a mano — se regenera en cada compilación con: spork build kt fib2.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

private fun fib__memoImpl(n: java.math.BigInteger): java.math.BigInteger {
    if ((n < (3).toBigInteger())) {
        return (1).toBigInteger()
    } else {
        return (fib((n - (1).toBigInteger())) + fib((n - (2).toBigInteger())))
    }
}

private val fib__memoCache = HashMap<List<Any?>, Any?>()
fun fib(n: java.math.BigInteger): java.math.BigInteger {
    val __k = listOf<Any?>(n)
    fib__memoCache[__k]?.let { return it as java.math.BigInteger }
    val __r = fib__memoImpl(n)
    fib__memoCache[__k] = __r
    return __r
}


fun main() {
println(fib((64).toBigInteger()))
}