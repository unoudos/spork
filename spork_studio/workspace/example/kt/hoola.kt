// Generado por Spork (target kt) desde hoola.spk
// No editar a mano — se regenera en cada compilación con: spork build kt hoola.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

fun saludar(nombre: String) {
    println("Hola, $nombre")
}


fun main() {
saludar("pepe")
println("inicio")
}