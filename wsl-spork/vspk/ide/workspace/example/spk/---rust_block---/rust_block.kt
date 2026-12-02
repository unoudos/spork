// Generado por Spork (target kt) desde rust_block.spk
// No editar a mano — se regenera en cada compilación con: spork build kt rust_block.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

var n = 5

var resultado = 0


fun main() {
/* RawRust */
println("factorial($n) = $resultado")
}