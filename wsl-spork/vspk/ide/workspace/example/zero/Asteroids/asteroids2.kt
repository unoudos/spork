// Generado por Spork (target kt) desde asteroids2.spk
// No editar a mano — se regenera en cada compilación con: spork build kt asteroids2.spk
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
private fun sporkAdd(a: Any?, b: Any?): Any? = when {
    a is String || b is String -> "${a}${b}"
    a is Int && b is Int       -> a + b
    else                        -> __sporkNum(a) + __sporkNum(b)
}
private fun sporkSub(a: Any?, b: Any?): Any? =
    if (a is Int && b is Int) a - b else __sporkNum(a) - __sporkNum(b)
private fun sporkMul(a: Any?, b: Any?): Any? =
    if (a is Int && b is Int) a * b else __sporkNum(a) * __sporkNum(b)
private fun sporkDiv(a: Any?, b: Any?): Any? =
    if (a is Int && b is Int && b != 0 && a % b == 0) a / b else __sporkNum(a) / __sporkNum(b)
private fun sporkMod(a: Any?, b: Any?): Any? =
    if (a is Int && b is Int) a % b else __sporkNum(a) % __sporkNum(b)
// '<'/'>'/'<='/'>=' sobre Any? no compilan en Kotlin (Any? no implementa
// Comparable) — a diferencia de sporkAdd, aquí no hace falta el caso
// especial de String porque, igual que en sporkSub/Mul/Div/Mod, solo se
// usan cuando al menos un lado es dinámico de origen numérico (contador
// de bucle, resultado de int()/parse_int, etc.); si algún día hace falta
// comparar Strings dinámicos habrá que añadir ese caso aquí también.
private fun sporkLt(a: Any?, b: Any?): Boolean = __sporkNum(a) < __sporkNum(b)
private fun sporkGt(a: Any?, b: Any?): Boolean = __sporkNum(a) > __sporkNum(b)
private fun sporkLte(a: Any?, b: Any?): Boolean = __sporkNum(a) <= __sporkNum(b)
private fun sporkGte(a: Any?, b: Any?): Boolean = __sporkNum(a) >= __sporkNum(b)

// import "zero" — funciones disponibles via mapeo Spork→Kotlin

fun wrap(v: Any?, maxv: Any?): Any? {
    if (sporkLt(v, 0)) {
        return sporkAdd(v, maxv)
    }
    if (sporkGte(v, maxv)) {
        return sporkSub(v, maxv)
    }
    return v
}

fun dist2(ax: Double, ay: Double, bx: Any?, `by`: Any?): Any? {
    var dx = sporkSub(ax, bx)
    var dy = sporkSub(ay, `by`)
    return sporkAdd(sporkMul(dx, dx), sporkMul(dy, dy))
}

fun rand_rango(a: Any?, b: Any?): Any? {
    return sporkAdd(a, sporkMul(Math.random(), sporkSub(b, a)))
}

fun angulo_random_seguro(nx: Any?, ny: Any?, margen: Any?): Any? {
    var ang = (Math.random() * 6.2832)
    var dx = Math.cos(ang.toDouble())
    var dy = Math.sin(ang.toDouble())
    var px = sporkAdd(nx, sporkMul(Math.cos(ang.toDouble()), margen))
    var py = sporkAdd(ny, sporkMul(Math.sin(ang.toDouble()), margen))
    if (sporkLt(dist2(px, py, nave_x, nave_y), sporkMul(margen, margen))) {
        ang = (ang + 3.14159)
    }
    return ang
}

fun crear_asteroide(x: Double, y: Double, radio: Any?, vel_base: Double): Any? {
    var ang = (Math.random() * 6.2832)
    var vel = rand_rango((vel_base * 0.6), (vel_base * 1.4))
    var rot = rand_rango(-1.8, 1.8)
    var puntos_forma = mutableListOf()
    var i = 0
    while ((i < 8)) {
        var a = (i * 0.7854)
        var r = sporkMul(radio, rand_rango(0.72, 1.28))
        puntos_forma = (puntos_forma + mutableListOf(mutableMapOf("a" to a, "r" to r)))
        i += 1
    }
    return mutableMapOf("x" to x, "y" to y, "vx" to sporkMul(Math.cos(ang.toDouble()), vel), "vy" to sporkMul(Math.sin(ang.toDouble()), vel), "radio" to radio, "rot" to 0.0, "rot_vel" to rot, "forma" to puntos_forma, "vivo" to true)
}

fun audio_init() {
    if ((audio_ctx != null)) {
        return null
    }
    var audio_ctx = window._spkAudioInit()
}

fun snd_disparo(): Any? {
    if ((audio_ctx == null)) {
        return null
    }
    var t = audio_ctx.currentTime
    var buf = audio_ctx.createBuffer(1, ((audio_ctx.sampleRate * 0.08)).toInt(), audio_ctx.sampleRate)
    var dat = buf.getChannelData(0)
    var bi = 0
    var bsz = ((audio_ctx.sampleRate * 0.08)).toInt()
    while ((bi < bsz)) {
        dat[bi] = ((Math.random() * 2.0) - 1.0)
        bi += 1
    }
    var src = audio_ctx.createBufferSource()
    src.buffer = buf
    var flt = audio_ctx.createBiquadFilter()
    flt.type = "bandpass"
    flt.frequency.setValueAtTime(1200, t)
    flt.frequency.exponentialRampToValueAtTime(400, (t + 0.08))
    flt.Q.value = 0.8
    var gn = audio_ctx.createGain()
    gn.gain.setValueAtTime(0.6, t)
    gn.gain.exponentialRampToValueAtTime(0.001, (t + 0.08))
    src.connect(flt)
    flt.connect(gn)
    gn.connect(audio_ctx.destination)
    return src.start(t)
}

fun snd_explosion(tamano: Any?): Any? {
    if ((audio_ctx == null)) {
        return null
    }
    var t = audio_ctx.currentTime
    var dur = sporkAdd(0.1, sporkMul(tamano, 0.006))
    var bsz = (sporkMul(audio_ctx.sampleRate, dur)).toInt()
    var buf = audio_ctx.createBuffer(1, bsz, audio_ctx.sampleRate)
    var dat = buf.getChannelData(0)
    var bi = 0
    while ((bi < bsz)) {
        var fade = (1.0 - (bi / bsz))
        dat[bi] = (((Math.random() * 2.0) - 1.0) * fade)
        bi += 1
    }
    var src = audio_ctx.createBufferSource()
    src.buffer = buf
    var flt = audio_ctx.createBiquadFilter()
    flt.type = "lowpass"
    var freq_base = sporkAdd(80, sporkMul(tamano, 4))
    flt.frequency.setValueAtTime(sporkMul(freq_base, 3), t)
    flt.frequency.exponentialRampToValueAtTime(freq_base, sporkAdd(t, dur))
    var gn = audio_ctx.createGain()
    var vol = sporkAdd(0.3, sporkMul(tamano, 0.02))
    gn.gain.setValueAtTime(vol, t)
    gn.gain.exponentialRampToValueAtTime(0.001, sporkAdd(t, dur))
    src.connect(flt)
    flt.connect(gn)
    gn.connect(audio_ctx.destination)
    return src.start(t)
}

fun snd_nave_destruida(): Any? {
    if ((audio_ctx == null)) {
        return null
    }
    var t = audio_ctx.currentTime
    var bsz = ((audio_ctx.sampleRate * 0.5)).toInt()
    var buf = audio_ctx.createBuffer(1, bsz, audio_ctx.sampleRate)
    var dat = buf.getChannelData(0)
    var bi = 0
    while ((bi < bsz)) {
        var fade = (1.0 - (bi / bsz))
        dat[bi] = (((Math.random() * 2.0) - 1.0) * fade)
        bi += 1
    }
    var src = audio_ctx.createBufferSource()
    src.buffer = buf
    var flt = audio_ctx.createBiquadFilter()
    flt.type = "lowpass"
    flt.frequency.setValueAtTime(600, t)
    flt.frequency.exponentialRampToValueAtTime(40, (t + 0.5))
    var gn = audio_ctx.createGain()
    gn.gain.setValueAtTime(1.2, t)
    gn.gain.exponentialRampToValueAtTime(0.001, (t + 0.5))
    src.connect(flt)
    flt.connect(gn)
    gn.connect(audio_ctx.destination)
    src.start(t)
    var osc = audio_ctx.createOscillator()
    osc.type = "sawtooth"
    osc.frequency.setValueAtTime(180, t)
    osc.frequency.exponentialRampToValueAtTime(30, (t + 0.5))
    var gn2 = audio_ctx.createGain()
    gn2.gain.setValueAtTime(0.3, t)
    gn2.gain.exponentialRampToValueAtTime(0.001, (t + 0.5))
    osc.connect(gn2)
    gn2.connect(audio_ctx.destination)
    osc.start(t)
    return osc.stop((t + 0.5))
}

fun snd_nivel_superado() {
    if ((audio_ctx == null)) {
        return null
    }
    var t = audio_ctx.currentTime
    var freqs = mutableListOf(440, 550, 660, 880)
    var fi = 0
    while ((fi < 4)) {
        var osc = audio_ctx.createOscillator()
        osc.type = "square"
        osc.frequency.value = freqs[fi]
        var gn = audio_ctx.createGain()
        gn.gain.setValueAtTime(0.0, (t + (fi * 0.1)))
        gn.gain.linearRampToValueAtTime(0.18, ((t + (fi * 0.1)) + 0.04))
        gn.gain.exponentialRampToValueAtTime(0.001, ((t + (fi * 0.1)) + 0.18))
        osc.connect(gn)
        gn.connect(audio_ctx.destination)
        osc.start((t + (fi * 0.1)))
        osc.stop(((t + (fi * 0.1)) + 0.2))
        fi += 1
    }
}

fun snd_game_over() {
    if ((audio_ctx == null)) {
        return null
    }
    var t = audio_ctx.currentTime
    var freqs = mutableListOf(220, 196, 165, 147)
    var fi = 0
    while ((fi < 4)) {
        var osc = audio_ctx.createOscillator()
        osc.type = "sawtooth"
        osc.frequency.setValueAtTime(freqs[fi], (t + (fi * 0.22)))
        osc.frequency.exponentialRampToValueAtTime((freqs[fi] * 0.5), ((t + (fi * 0.22)) + 0.4))
        var gn = audio_ctx.createGain()
        gn.gain.setValueAtTime(0.25, (t + (fi * 0.22)))
        gn.gain.exponentialRampToValueAtTime(0.001, ((t + (fi * 0.22)) + 0.4))
        osc.connect(gn)
        gn.connect(audio_ctx.destination)
        osc.start((t + (fi * 0.22)))
        osc.stop(((t + (fi * 0.22)) + 0.4))
        fi += 1
    }
}

fun snd_thruster(): Any? {
    if ((audio_ctx == null)) {
        return null
    }
    var t = audio_ctx.currentTime
    var bsz = ((audio_ctx.sampleRate * 0.06)).toInt()
    var buf = audio_ctx.createBuffer(1, bsz, audio_ctx.sampleRate)
    var dat = buf.getChannelData(0)
    var bi = 0
    while ((bi < bsz)) {
        dat[bi] = ((Math.random() * 2.0) - 1.0)
        bi += 1
    }
    var src = audio_ctx.createBufferSource()
    src.buffer = buf
    var flt = audio_ctx.createBiquadFilter()
    flt.type = "lowpass"
    flt.frequency.value = 180
    var gn = audio_ctx.createGain()
    gn.gain.setValueAtTime(0.12, t)
    gn.gain.exponentialRampToValueAtTime(0.001, (t + 0.06))
    src.connect(flt)
    flt.connect(gn)
    gn.connect(audio_ctx.destination)
    return src.start(t)
}

fun init_nivel() {
    var ax: Any? = null
    var ay: Any? = null
    var asteroides = mutableListOf()
    var balas = mutableListOf()
    var particulas = mutableListOf()
    var num = (3 + nivel)
    var i = 0
    while ((i < num)) {
        var lado = Math.floor((Math.random() * 4).toDouble()).toInt()
        ax = 0.0
        ay = 0.0
        if ((lado == 0)) {
            ax = rand_rango(0, WIDTH)
            ay = 0.0
        } else {
            if ((lado == 1)) {
                ax = WIDTH
                ay = rand_rango(0, HEIGHT)
            } else {
                if ((lado == 2)) {
                    ax = rand_rango(0, WIDTH)
                    ay = HEIGHT
                } else {
                    ax = 0.0
                    ay = rand_rango(0, HEIGHT)
                }
            }
        }
        if (sporkLt(dist2(ax, ay, nave_x, nave_y), (150 * 150))) {
            ax = wrap(sporkAdd(ax, (WIDTH / 2)), WIDTH)
            ay = wrap(sporkAdd(ay, (HEIGHT / 2)), HEIGHT)
        }
        asteroides = (asteroides + mutableListOf(crear_asteroide(ax, ay, AST_GRANDE, (55.0 + (nivel * 8)))))
        i += 1
    }
}

fun explotar(x: Double, y: Double, num_part: Int, vel_max: Double, color: String) {
    var i = 0
    while ((i < num_part)) {
        var ang = (Math.random() * 6.2832)
        var vel = rand_rango(20.0, vel_max)
        var particulas = (particulas + mutableListOf(mutableMapOf("x" to x, "y" to y, "vx" to sporkMul(Math.cos(ang.toDouble()), vel), "vy" to sporkMul(Math.sin(ang.toDouble()), vel), "vida" to rand_rango(0.3, 0.9), "max_vida" to 0.9, "color" to color, "r" to rand_rango(1.5, 3.5))))
        i += 1
    }
}

fun respawn_nave() {
    var nave_x = 400.0
    var nave_y = 300.0
    var nave_vx = 0.0
    var nave_vy = 0.0
    var nave_ang = 0.0
    var muerto = false
    var invul_timer = INVUL_TIME
}

fun update(dt: Any?) {
    var vidas: Any? = null
    var puntos: Any? = null
    var nivel: Any? = null
    var muerto: Any? = null
    var invul_timer: Any? = null
    var shoot_timer: Any? = null
    var nave_vx: Any? = null
    var nave_vy: Any? = null
    var nave_ang: Any? = null
    var game_over: Any? = null
    var p: Any? = null
    var snd_shoot_cd: Any? = null
    var a: Any? = null
    var golpeo: Any? = null
    var esta: Any? = null
    var respawn_timer: Any? = null
    parpadeo += sporkMul(dt, 6.0)
    if (game_over) {
        if ((keyboard.space || keyboard.enter)) {
            vidas = 3
            puntos = 0
            nivel = 1
            muerto = false
            invul_timer = INVUL_TIME
            shoot_timer = 0.0
            var nave_x = 400.0
            var nave_y = 300.0
            nave_vx = 0.0
            nave_vy = 0.0
            nave_ang = 0.0
            game_over = false
            init_nivel()
        }
        return null
    }
    if (muerto) {
        respawn_timer -= dt
        if (sporkLte(respawn_timer, 0)) {
            if (sporkGt(vidas, 0)) {
                respawn_nave()
            } else {
                game_over = true
                snd_game_over()
            }
        }
        var i = 0
        var nuevas = mutableListOf()
        while ((i < run { val __o: Any? = (particulas); if (__o is String) __o.length else (__o as Collection<*>).size })) {
            p = particulas[i]
            p.x = sporkAdd(p.x, sporkMul(p.vx, dt))
            p.y = sporkAdd(p.y, sporkMul(p.vy, dt))
            p.vida = sporkSub(p.vida, dt)
            p.x = wrap(p.x, WIDTH)
            p.y = wrap(p.y, HEIGHT)
            if ((p.vida > 0)) {
                nuevas = (nuevas + mutableListOf(p))
            }
            i += 1
        }
        var particulas = nuevas
        return null
    }
    if (sporkGt(invul_timer, 0)) {
        invul_timer -= dt
    }
    if (keyboard.left) {
        nave_ang -= sporkMul(ROT_VEL, dt)
    }
    if (keyboard.right) {
        nave_ang += sporkMul(ROT_VEL, dt)
    }
    if (keyboard.up) {
        nave_vx += sporkMul((Math.cos(nave_ang.toDouble()) * THRUST), dt)
        nave_vy += sporkMul((Math.sin(nave_ang.toDouble()) * THRUST), dt)
        snd_shoot_cd -= dt
        if (sporkLte(snd_shoot_cd, 0.0)) {
            snd_thruster()
            snd_shoot_cd = 0.07
        }
    }
    nave_vx *= Math.pow(FRICTION.toDouble(), sporkMul(dt, 60).toDouble())
    nave_vy *= Math.pow(FRICTION.toDouble(), sporkMul(dt, 60).toDouble())
    var spd = Math.sqrt(sporkAdd(sporkMul(nave_vx, nave_vx), sporkMul(nave_vy, nave_vy)).toDouble())
    if ((spd > 380.0)) {
        nave_vx = sporkMul(sporkDiv(nave_vx, spd), 380.0)
        nave_vy = sporkMul(sporkDiv(nave_vy, spd), 380.0)
    }
    nave_x = wrap(sporkAdd(nave_x, sporkMul(nave_vx, dt)), WIDTH)
    nave_y = wrap(sporkAdd(nave_y, sporkMul(nave_vy, dt)), HEIGHT)
    shoot_timer -= dt
    if ((((keyboard.space || keyboard.up) && sporkLte(shoot_timer, 0)) && (run { val __o: Any? = (balas); if (__o is String) __o.length else (__o as Collection<*>).size } < MAX_BULLETS))) {
        shoot_timer = SHOOT_COOLDOWN
        snd_disparo()
        var balas = (balas + mutableListOf(mutableMapOf("x" to sporkAdd(nave_x, (Math.cos(nave_ang.toDouble()) * 14)), "y" to sporkAdd(nave_y, (Math.sin(nave_ang.toDouble()) * 14)), "vx" to sporkAdd(nave_vx, (Math.cos(nave_ang.toDouble()) * BULLET_VEL)), "vy" to sporkAdd(nave_vy, (Math.sin(nave_ang.toDouble()) * BULLET_VEL)), "vida" to BULLET_LIFE)))
    }
    i = 0
    var balas_vivas = mutableListOf()
    while ((i < run { val __o: Any? = (balas); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        var b = balas[i]
        b.x = wrap(sporkAdd(b.x, sporkMul(b.vx, dt)), WIDTH)
        b.y = wrap(sporkAdd(b.y, sporkMul(b.vy, dt)), HEIGHT)
        b.vida = sporkSub(b.vida, dt)
        if ((b.vida > 0)) {
            balas_vivas = (balas_vivas + mutableListOf(b))
        }
        i += 1
    }
    balas = balas_vivas
    i = 0
    while ((i < run { val __o: Any? = (asteroides); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        a = asteroides[i]
        a.x = wrap(sporkAdd(a.x, sporkMul(a.vx, dt)), WIDTH)
        a.y = wrap(sporkAdd(a.y, sporkMul(a.vy, dt)), HEIGHT)
        a.rot = sporkAdd(a.rot, sporkMul(a.rot_vel, dt))
        i += 1
    }
    i = 0
    nuevas = mutableListOf()
    while ((i < run { val __o: Any? = (particulas); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        p = particulas[i]
        p.x = wrap(sporkAdd(p.x, sporkMul(p.vx, dt)), WIDTH)
        p.y = wrap(sporkAdd(p.y, sporkMul(p.vy, dt)), HEIGHT)
        p.vida = sporkSub(p.vida, dt)
        if ((p.vida > 0)) {
            nuevas = (nuevas + mutableListOf(p))
        }
        i += 1
    }
    particulas = nuevas
    var nuevas_balas = mutableListOf()
    var nuevos_asts = mutableListOf()
    var hits_balas = mutableListOf()
    var bi = 0
    while ((bi < run { val __o: Any? = (balas); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        golpeo = false
        var ai = 0
        while ((ai < run { val __o: Any? = (asteroides); if (__o is String) __o.length else (__o as Collection<*>).size })) {
            a = asteroides[ai]
            if (sporkLt(dist2(balas[bi].x, balas[bi].y, a.x, a.y), (a.radio * a.radio))) {
                golpeo = true
                explotar(a.x, a.y, 8, 120.0, "#ff8800")
                snd_explosion(a.radio)
                if ((a.radio >= AST_GRANDE)) {
                    puntos = sporkAdd(puntos, 20)
                    nuevos_asts = (nuevos_asts + mutableListOf(crear_asteroide(a.x, a.y, AST_MEDIO, sporkAdd(80.0, sporkMul(nivel, 6)))))
                    nuevos_asts = (nuevos_asts + mutableListOf(crear_asteroide(a.x, a.y, AST_MEDIO, sporkAdd(80.0, sporkMul(nivel, 6)))))
                } else {
                    if ((a.radio >= AST_MEDIO)) {
                        puntos = sporkAdd(puntos, 50)
                        nuevos_asts = (nuevos_asts + mutableListOf(crear_asteroide(a.x, a.y, AST_PEQUENO, sporkAdd(110.0, sporkMul(nivel, 8)))))
                        nuevos_asts = (nuevos_asts + mutableListOf(crear_asteroide(a.x, a.y, AST_PEQUENO, sporkAdd(110.0, sporkMul(nivel, 8)))))
                    } else {
                        puntos = sporkAdd(puntos, 100)
                    }
                }
                hits_balas = (hits_balas + mutableListOf(ai))
            }
            ai += 1
        }
        if (!golpeo) {
            nuevas_balas = (nuevas_balas + mutableListOf(balas[bi]))
        }
        bi += 1
    }
    balas = nuevas_balas
    ai = 0
    var asts_finales = mutableListOf()
    while ((ai < run { val __o: Any? = (asteroides); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        esta = false
        var hi = 0
        while ((hi < run { val __o: Any? = (hits_balas); if (__o is String) __o.length else (__o as Collection<*>).size })) {
            if ((hits_balas[hi] == ai)) {
                esta = true
            }
            hi += 1
        }
        if (!esta) {
            asts_finales = (asts_finales + mutableListOf(asteroides[ai]))
        }
        ai += 1
    }
    var asteroides = (asts_finales + nuevos_asts)
    if ((run { val __o: Any? = (asteroides); if (__o is String) __o.length else (__o as Collection<*>).size } == 0)) {
        nivel += 1
        explotar(nave_x, nave_y, 20, 80.0, "#00ffff")
        snd_nivel_superado()
        init_nivel()
    }
    if (sporkLte(invul_timer, 0)) {
        ai = 0
        while ((ai < run { val __o: Any? = (asteroides); if (__o is String) __o.length else (__o as Collection<*>).size })) {
            a = asteroides[ai]
            if (sporkLt(dist2(nave_x, nave_y, a.x, a.y), ((a.radio + 11) * (a.radio + 11)))) {
                muerto = true
                respawn_timer = RESPAWN_TIME
                vidas -= 1
                snd_nave_destruida()
                explotar(nave_x, nave_y, 18, 200.0, "#ffffff")
                explotar(nave_x, nave_y, 10, 100.0, "#ff4400")
            }
            ai += 1
        }
    }
}

fun dibujar_nave(): Any? {
    if (((invul_timer > 0) && ((Math.floor(parpadeo.toDouble()).toInt() % 2) == 0))) {
        return null
    }
    var px = (nave_x + (Math.cos(nave_ang.toDouble()) * 14))
    var py = (nave_y + (Math.sin(nave_ang.toDouble()) * 14))
    var lx = (nave_x + (Math.cos((nave_ang + 2.45).toDouble()) * 11))
    var ly = (nave_y + (Math.sin((nave_ang + 2.45).toDouble()) * 11))
    var rx = (nave_x + (Math.cos((nave_ang - 2.45).toDouble()) * 11))
    var ry = (nave_y + (Math.sin((nave_ang - 2.45).toDouble()) * 11))
    var cx = (nave_x + (Math.cos((nave_ang + 3.14159).toDouble()) * 5))
    var cy = (nave_y + (Math.sin((nave_ang + 3.14159).toDouble()) * 5))
    fill_poly(mutableListOf(px, lx, cx, rx), mutableListOf(py, ly, cy, ry), mutableMapOf("color" to "#00ddff"))
    if (keyboard.up) {
        var fx1 = sporkAdd(cx, sporkMul(Math.cos((nave_ang + 3.14159).toDouble()), rand_rango(6, 16)))
        var fy1 = sporkAdd(cy, sporkMul(Math.sin((nave_ang + 3.14159).toDouble()), rand_rango(6, 16)))
        var fx2 = (nave_x + (Math.cos((nave_ang + 2.8).toDouble()) * 6))
        var fy2 = (nave_y + (Math.sin((nave_ang + 2.8).toDouble()) * 6))
        var fx3 = (nave_x + (Math.cos((nave_ang - 2.8).toDouble()) * 6))
        var fy3 = (nave_y + (Math.sin((nave_ang - 2.8).toDouble()) * 6))
        return fill_poly(mutableListOf(fx2, fx1, fx3), mutableListOf(fy2, fy1, fy3), mutableMapOf("color" to "#ff6600"))
    }
}

fun dibujar_asteroide(a: Any?): Any? {
    if (!en_pantalla(a.x, a.y, (a.radio + 10))) {
        return null
    }
    var xs = mutableListOf()
    var ys = mutableListOf()
    var i = 0
    while ((i < run { val __o: Any? = (a.forma); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        var p = a.forma[i]
        var ang = (p.a + a.rot)
        xs = (xs + mutableListOf((a.x + (Math.cos(ang.toDouble()) * p.r))))
        ys = (ys + mutableListOf((a.y + (Math.sin(ang.toDouble()) * p.r))))
        i += 1
    }
    return stroke_poly(xs, ys, mutableMapOf("color" to "#aaddff", "width" to 1.5))
}

fun en_pantalla(x: Any?, y: Any?, margen: Any?): Any? {
    return (((sporkGt(sporkAdd(x, margen), 0) && sporkLt(sporkSub(x, margen), WIDTH)) && sporkGt(sporkAdd(y, margen), 0)) && sporkLt(sporkSub(y, margen), HEIGHT))
}

fun draw(): Any? {
    text(("PUNTOS: " + puntos), mutableMapOf("x" to 10, "y" to 10, "size" to 16, "color" to "#00ffff"))
    text(("NIVEL: " + nivel), mutableMapOf("x" to 10, "y" to 32, "size" to 14, "color" to "#aaaaff"))
    var i = 0
    while ((i < vidas)) {
        var vx = ((WIDTH - 30) - (i * 26))
        var vy = 18
        fill_poly(mutableListOf(vx, (vx - 8), (vx + 8)), mutableListOf((vy - 10), (vy + 6), (vy + 6)), mutableMapOf("color" to "#00ddff"))
        i += 1
    }
    i = 0
    while ((i < run { val __o: Any? = (particulas); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        var p = particulas[i]
        var alp = (p.vida / p.max_vida)
        fill_circle(p.x, p.y, ((p.r * alp) + 0.5), mutableMapOf("color" to p.color, "alpha" to alp))
        i += 1
    }
    i = 0
    while ((i < run { val __o: Any? = (asteroides); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        dibujar_asteroide(asteroides[i])
        i += 1
    }
    i = 0
    while ((i < run { val __o: Any? = (balas); if (__o is String) __o.length else (__o as Collection<*>).size })) {
        var b = balas[i]
        fill_circle(b.x, b.y, 2.5, mutableMapOf("color" to "#ffff44"))
        i += 1
    }
    if (!muerto) {
        dibujar_nave()
    }
    if (game_over) {
        text("GAME OVER", mutableMapOf("x" to (WIDTH / 2), "y" to ((HEIGHT / 2) - 30), "size" to 42, "color" to "#ff2200", "align" to "center"))
        text(("PUNTOS: " + puntos), mutableMapOf("x" to (WIDTH / 2), "y" to ((HEIGHT / 2) + 20), "size" to 22, "color" to "#ffffff", "align" to "center"))
        return text("ESPACIO para reiniciar", mutableMapOf("x" to (WIDTH / 2), "y" to ((HEIGHT / 2) + 56), "size" to 16, "color" to "#aaaaaa", "align" to "center"))
    }
}

fun on_key_down(key: Any?) {
    var shoot_timer: Any? = null
    var balas: Any? = null
    audio_init()
    if ((((key == "KeyZ") && !muerto) && !game_over)) {
        if ((sporkLte(shoot_timer, 0) && (run { val __o: Any? = (balas); if (__o is String) __o.length else (__o as Collection<*>).size } < MAX_BULLETS))) {
            shoot_timer = SHOOT_COOLDOWN
            snd_disparo()
            balas = sporkAdd(balas, mutableListOf(mutableMapOf("x" to (nave_x + (Math.cos(nave_ang.toDouble()) * 14)), "y" to (nave_y + (Math.sin(nave_ang.toDouble()) * 14)), "vx" to (nave_vx + (Math.cos(nave_ang.toDouble()) * BULLET_VEL)), "vy" to (nave_vy + (Math.sin(nave_ang.toDouble()) * BULLET_VEL)), "vida" to BULLET_LIFE)))
        }
    }
}


fun main() {
var WIDTH = 800
var HEIGHT = 600
var TARGET_FPS = 60
var TITLE = "Asteroids"
var BG = "#000010"
var ROT_VEL = 3.5
var THRUST = 220.0
var FRICTION = 0.985
var BULLET_VEL = 520.0
var BULLET_LIFE = 1.1
var MAX_BULLETS = 6
var SHOOT_COOLDOWN = 0.18
var INVUL_TIME = 2.5
var RESPAWN_TIME = 1.8
var AST_GRANDE = 42
var AST_MEDIO = 24
var AST_PEQUENO = 13
var nave_x = 400.0
var nave_y = 300.0
var nave_vx = 0.0
var nave_vy = 0.0
var nave_ang = 0.0
var vidas = 3
var puntos = 0
var nivel = 1
var muerto = false
var respawn_timer = 0.0
var invul_timer = 0.0
var shoot_timer = 0.0
var parpadeo = 0.0
var game_over = false
var balas = mutableListOf()
var asteroides = mutableListOf()
var particulas = mutableListOf()
var audio_ctx = null
var snd_shoot_cd = 0.0
init_nivel()
}