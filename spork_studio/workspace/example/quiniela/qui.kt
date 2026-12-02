// Generado por Spork (target kt) desde qui.spk
// No editar a mano — se regenera en cada compilación con: spork build kt qui.spk
@file:Suppress("UNCHECKED_CAST", "NAME_SHADOWING", "UNUSED_VARIABLE", "USELESS_CAST", "REDUNDANT_CALL_OF_CONVERSION_METHOD")

class SporkError(message: String) : Exception(message) {
    override fun toString(): String = "Error: $message"
}

private object __SporkNet {
    fun fetch(url: Any?, enc: String?): String {
        var target = url.toString()
        var hops = 0
        while (true) {
            if (++hops > 6) throw RuntimeException("fetch: demasiadas redirecciones → $target")
            val base = java.net.URI.create(target)
            val conn = base.toURL().openConnection() as java.net.HttpURLConnection
            conn.requestMethod = "GET"
            conn.setRequestProperty("User-Agent", "Mozilla/5.0")
            conn.connectTimeout = 15_000
            conn.readTimeout    = 20_000
            conn.instanceFollowRedirects = false
            val code = conn.responseCode
            if (code in 301..303 || code == 307 || code == 308) {
                val loc = conn.getHeaderField("Location") ?: throw RuntimeException("fetch: redireccion $code sin Location")
                conn.disconnect()
                target = base.resolve(loc).toString()
                continue
            }
            try {
                if (code >= 400) throw RuntimeException("fetch($url) → HTTP $code")
                val bytes = conn.inputStream.readBytes()
                val m = Regex("charset=([^;]+)", RegexOption.IGNORE_CASE).find(conn.contentType ?: "")
                val cs = try { java.nio.charset.Charset.forName((m?.groupValues?.get(1)?.trim() ?: enc ?: "UTF-8").trim('"')) } catch (e: Exception) { Charsets.UTF_8 }
                return String(bytes, cs)
            } finally {
                conn.disconnect()
            }
        }
    }
    @Suppress("UNCHECKED_CAST")
    fun many(urls: Any?, enc: String?): List<String> {
        val list = (urls as Iterable<Any?>).toList()
        val pool = java.util.concurrent.Executors.newFixedThreadPool(maxOf(1, list.size))
        try {
            return list.map { u -> pool.submit(java.util.concurrent.Callable<String> { fetch(u, enc) }) }.map { it.get() }
        } finally {
            pool.shutdown()
        }
    }
}
private fun fetch_encoding(url: Any?, enc: Any? = null): String = __SporkNet.fetch(url, enc?.toString())
private fun fetch_auto(url: Any?): String = __SporkNet.fetch(url, null)
private fun fetch_all(urls: Any?): List<String> = __SporkNet.many(urls, null)
private fun fetch_all_encoding(urls: Any?, enc: Any? = null): List<String> = __SporkNet.many(urls, enc?.toString())


fun main() {
println("Descargando 65 jornadas...")
var urls = ((1 until 66)).map({ i: Any? -> "http://www.quinielista.es/xml2/porcentajes.asp?jornada=${i}&temporada=2025" }).toMutableList()
var contents = fetch_all_encoding(urls, "ISO-8859-1")
for (i in (1..65)) {
    println("Jornada ${i}")
    println(contents[(i - 1)])
}
}