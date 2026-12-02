// Generado por Spork (target kt) desde bisiesto.spk
// No editar a mano — se regenera en cada compilación con: spork build kt bisiesto.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

fun bisiesto(anno: Int): Any? {
    if (((((anno % 4) == 0) && !((anno % 100) == 0)) || ((anno % 400) == 0))) {
        return println("el año ${anno} es bisiesto")
    } else {
        return println("el año ${anno} es normal")
    }
}


fun main() {
bisiesto(1992)
bisiesto(2015)
}