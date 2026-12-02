// Generado por Spork (target kt) desde concurso.spk
// No editar a mano — se regenera en cada compilación con: spork build kt concurso.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}


fun main() {
var sc = 0.0
var nc = 0.0
for (i in (0 until 1000000)) {
    val premio = (Math.random() * 3).toInt()
    val elec = (Math.random() * 3).toInt()
    if (premio == elec) {
        nc = nc + 1
    } else {
        sc = sc + 1
    }
}
var total: Double = sc + nc
var asc = 100 * sc / total
var anc = 100 * nc / total
println("La probabilidad de ganar cambiando es aprox. un ${asc} %, y sin cambiar ${anc} %.")
println("La probabilidad de ganar cambiando es aprox. un ${Math.round(asc.toDouble()).toInt()} %, y sin cambiar ${Math.round(anc.toDouble()).toInt()} %.")
}