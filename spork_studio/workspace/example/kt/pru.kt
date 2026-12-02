// Generado por Spork (target kt) desde pru.spk
// No editar a mano — se regenera en cada compilación con: spork build kt pru.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

var n = 5

var resultado = 1.0

var r = 1.0


fun main() {
    for (i in 2..n.toInt()) r *= i
    resultado = r
println("factorial(${n}) = ${resultado}")
}