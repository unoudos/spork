// Generado por Spork (target kt) desde target_blocks.spk
// No editar a mano — se regenera en cada compilación con: spork build kt target_blocks.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

var x = 10

// @if target == "bun" — ignorado en kt

// @if target == "browser" — ignorado en kt

// @if target == "bun" — ignorado en kt


fun main() {
println(x)
}