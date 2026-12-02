"""
    Ui

Ventanas con widgets desde Julia, sin escribir HTML (misma capa que `spkui_ui.h` de C y `spkui.ui` de Python).

    include(joinpath(@__DIR__, "..", "src", "Ui.jl"))
    using .Ui

    window("Contador", 360, 260)
    h1("Contador")
    bind_text("n", "Valor: {}")
    row() do
        button("mas", "+1")
        button("reset", "Reset"; variant = "outlined")
    end
    state("n", 0)

    n = Ref(0)
    on("mas")   do; n[] += 1; set("n", n[]); end
    on("reset") do; n[] = 0;  set("n", n[]); end

    run_ui()          # bloquea hasta cerrar la ventana

Los nombres de etiquetas y atributos son los de HTML (input type=range, select, progress…); ver UI.md.
Forma genérica:  `tag("input"; id = "freq", type = "range", min = 430, max = 440)`  ·  `tag("button", "+1"; id = "mas")`
Contenedores con bloque `do`:  `row() do … end`  (también `col`, `card`, `box("div"; class_ = "x")`).
Los atributos van como argumentos con nombre; `class_` se escribe `class_` o `class` (el guion bajo final se quita).

Eventos: `on("id") do v … end` para sliders/inputs/selects/checkbox, `on("id") do … end` para botones.
         `on("*") do id, v … end` para los demás; "ui:ready" = ventana construida (carga aquí los datos).
Un atributo mal escrito se avisa por stderr al abrir la ventana (`[spkui-ui] warn: … ¿quisiste decir "step"?`).

Nombres que chocan con Base y por eso son distintos: `bind_text` (bind), `run_ui` (run), `eval_js` (eval), `close_window` (close).
No hay `div`: usa `box("div")`.
"""
module Ui

include(joinpath(@__DIR__, "Spkui.jl"))
using .Spkui: Spkui, DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF

export window, theme, run_ui, on, state, set, every, cancel, plot_data, push, eval_js, close_window,
       row, col, card, box, h1, h2, h3, p, span, hr, bind_text, button, slider, input, checkbox, select,
       progress, alert, plot, canvas, html, tag,
       DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF

const _MAXDEPTH = 32

mutable struct _Ctx
    title::String
    w::Int
    h::Int
    flags::Int
    theme::String
    primary::String
    root::Vector{Any}
    stack::Vector{Vector{Any}}
    state::Dict{String,Any}
    handlers::Dict{String,Any}
end

function _Ctx()
    root = Any[]
    _Ctx("spkui", 480, 360, 0, "light", "", root, [root], Dict{String,Any}(), Dict{String,Any}())
end

const _g = Ref(_Ctx())

"Empieza una ventana nueva (descarta lo anterior; los `on` ya registrados se conservan)."
function window(title = "spkui", width = 480, height = 360; theme = "light", primary = "", flags = 0)
    h = _g[].handlers
    _g[] = _Ctx()
    c = _g[]
    c.handlers = h
    c.title, c.w, c.h, c.flags = String(title), Int(width), Int(height), Int(flags)
    c.theme, c.primary = String(theme), String(primary)
    return nothing
end

"'light' | 'dark' y, opcional, color primario (\"#7c3aed\")."
function theme(name = "light", primary = "")
    _g[].theme, _g[].primary = String(name), String(primary)
    return nothing
end

# ---------------------------------------------------------------- JSON mínimo (sin dependencias)

function _esc(io::IO, s::AbstractString)
    print(io, '"')
    for c in s
        u = UInt32(c)
        if c == '"'
            print(io, "\\\"")
        elseif c == '\\'
            print(io, "\\\\")
        elseif c == '\n'
            print(io, "\\n")
        elseif c == '\r'
            print(io, "\\r")
        elseif c == '\t'
            print(io, "\\t")
        elseif u < 0x20 || u > 0x7e || c == '<' || c == '>' || c == '&'
            if u > 0xffff
                u -= 0x10000
                print(io, "\\u", lpad(string(0xd800 + (u >> 10), base = 16), 4, '0'),
                          "\\u", lpad(string(0xdc00 + (u & 0x3ff), base = 16), 4, '0'))
            else
                print(io, "\\u", lpad(string(u, base = 16), 4, '0'))
            end
        else
            print(io, c)
        end
    end
    print(io, '"')
end

_json(io::IO, ::Nothing) = print(io, "null")
_json(io::IO, b::Bool) = print(io, b ? "true" : "false")
_json(io::IO, s::AbstractString) = _esc(io, s)
_json(io::IO, s::Symbol) = _esc(io, String(s))
_json(io::IO, x::Integer) = print(io, x)
function _json(io::IO, x::AbstractFloat)
    isfinite(x) ? print(io, Float64(x)) : print(io, 0)
end
function _json(io::IO, v::AbstractVector)
    print(io, '[')
    first = true
    for x in v
        first || print(io, ',')
        first = false
        _json(io, x)
    end
    print(io, ']')
end
function _json(io::IO, d::AbstractDict)
    ks = sort!(String[string(k) for k in keys(d)]; by = k -> (k == "t" ? 0 : k == "c" ? 2 : 1, k))
    print(io, '{')
    first = true
    for k in ks
        first || print(io, ',')
        first = false
        _esc(io, k)
        print(io, ':')
        _json(io, d[k])
    end
    print(io, '}')
end
_json(io::IO, x) = _esc(io, string(x))

function _tojson(x)
    io = IOBuffer()
    _json(io, x)
    String(take!(io))
end

# lector de JSON (solo para los datos que manda la página: {"v": …})
function _parse(s::AbstractString)
    i = Ref(firstindex(s))
    v = _pval(s, i)
    return v
end

function _skip(s, i)
    while i[] <= lastindex(s) && isspace(s[i[]])
        i[] = nextind(s, i[])
    end
end

function _pval(s, i)
    _skip(s, i)
    i[] > lastindex(s) && error("json: fin inesperado")
    c = s[i[]]
    if c == '{'
        d = Dict{String,Any}()
        i[] = nextind(s, i[]); _skip(s, i)
        if s[i[]] == '}'
            i[] = nextind(s, i[]); return d
        end
        while true
            _skip(s, i)
            k = _pstr(s, i)
            _skip(s, i)
            s[i[]] == ':' || error("json: se esperaba ':'")
            i[] = nextind(s, i[])
            d[k] = _pval(s, i)
            _skip(s, i)
            c2 = s[i[]]
            i[] = nextind(s, i[])
            c2 == '}' && return d
            c2 == ',' || error("json: se esperaba ',' o '}'")
        end
    elseif c == '['
        a = Any[]
        i[] = nextind(s, i[]); _skip(s, i)
        if s[i[]] == ']'
            i[] = nextind(s, i[]); return a
        end
        while true
            push!(a, _pval(s, i))
            _skip(s, i)
            c2 = s[i[]]
            i[] = nextind(s, i[])
            c2 == ']' && return a
            c2 == ',' || error("json: se esperaba ',' o ']'")
        end
    elseif c == '"'
        return _pstr(s, i)
    elseif startswith(SubString(s, i[]), "true")
        i[] += 4; return true
    elseif startswith(SubString(s, i[]), "false")
        i[] += 5; return false
    elseif startswith(SubString(s, i[]), "null")
        i[] += 4; return nothing
    else
        j = i[]
        while j <= lastindex(s) && (isdigit(s[j]) || s[j] in "+-.eE")
            j = nextind(s, j)
        end
        tok = s[i[]:prevind(s, j)]
        i[] = j
        isempty(tok) && error("json: valor no válido")
        return any(ch -> ch in ".eE", tok) ? parse(Float64, tok) : parse(Int, tok)
    end
end

function _pstr(s, i)
    s[i[]] == '"' || error("json: se esperaba una cadena")
    i[] = nextind(s, i[])
    io = IOBuffer()
    while true
        c = s[i[]]
        i[] = nextind(s, i[])
        c == '"' && break
        if c == '\\'
            e = s[i[]]
            i[] = nextind(s, i[])
            if e == 'n'; print(io, '\n')
            elseif e == 't'; print(io, '\t')
            elseif e == 'r'; print(io, '\r')
            elseif e == 'b'; print(io, '\b')
            elseif e == 'f'; print(io, '\f')
            elseif e == 'u'
                u = parse(UInt32, s[i[]:i[]+3]; base = 16)
                i[] += 4
                if 0xd800 <= u <= 0xdbff && s[i[]] == '\\' && s[i[]+1] == 'u'
                    lo = parse(UInt32, s[i[]+2:i[]+5]; base = 16)
                    i[] += 6
                    u = 0x10000 + ((u - 0xd800) << 10) + (lo - 0xdc00)
                end
                print(io, Char(u))
            else
                print(io, e)
            end
        else
            print(io, c)
        end
    end
    return String(take!(io))
end

# ---------------------------------------------------------------- árbol

function _attrs(kw)
    out = Dict{String,Any}()
    for (k0, v) in pairs(kw)
        k = String(k0)
        endswith(k, "_") && length(k) > 1 && (k = k[1:end-1])
        if k == "t" || k == "c" || isempty(k) || !all(ch -> isletter(ch) || isdigit(ch) || ch == '_' || ch == '-', k)
            println(stderr, "[spkui-ui] atributo ignorado: nombre no válido \"", k, "\"")
            continue
        end
        v === nothing && continue
        out[k] = v
    end
    return out
end

function _add(t::AbstractString, text = nothing; kw...)
    node = _attrs(kw)
    node["t"] = String(t)
    text === nothing || (node["text"] = string(text))
    push!(_g[].stack[end], node)
    return node
end

"Contenedor genérico: `box(\"div\"; class_ = \"x\") do … end`."
function box(f::Function, tag::AbstractString; kw...)
    node = _add(tag; kw...)
    kids = Any[]
    node["c"] = kids
    length(_g[].stack) >= _MAXDEPTH && error("spkui.ui: demasiados contenedores anidados")
    push!(_g[].stack, kids)
    try
        f()
    finally
        pop!(_g[].stack)
    end
    return node
end
function box(tag::AbstractString; kw...)
    node = _add(tag; kw...)
    node["c"] = Any[]
    return node
end

row(f::Function; kw...) = box(f, "row"; kw...)
row(; kw...) = box("row"; kw...)
col(f::Function; kw...) = box(f, "col"; kw...)
col(; kw...) = box("col"; kw...)
card(f::Function; kw...) = box(f, "card"; kw...)
card(; kw...) = box("card"; kw...)

"Forma genérica: cualquier etiqueta de UI.md."
tag(name::AbstractString, text = nothing; kw...) = _add(name, text; kw...)

# texto
h1(text; kw...) = _add("h1", text; kw...)
h2(text; kw...) = _add("h2", text; kw...)
h3(text; kw...) = _add("h3", text; kw...)
p(text; kw...) = _add("p", text; kw...)
span(text; kw...) = _add("span", text; kw...)
hr(; kw...) = _add("hr"; kw...)

"Texto que lee el estado `key`; en `fmt`, `{}` es el valor. `dec` = decimales."
bind_text(key, fmt = "{}"; dec = nothing, kw...) = _add("p", fmt; bind = key, dec = dec, kw...)

# controles
button(id, text; variant = nothing, kw...) = _add("button", text; id = id, variant = variant, kw...)

slider(id, min, max; value = nothing, step = nothing, live = true, kw...) =
    _add("input"; id = id, type = "range", min = min, max = max,
         value = value === nothing ? min : value, step = step, live = live, kw...)

input(id; placeholder = nothing, value = "", type = "text", kw...) =
    _add("input"; id = id, type = type, placeholder = placeholder, value = value, kw...)

checkbox(id, text = nothing; checked = false, kw...) =
    _add("input", text; id = id, type = "checkbox", checked = checked, kw...)

function _opt(o)
    o isa AbstractString && return String(o)
    (o isa Pair || o isa Tuple) && return string(o[1], "=", o[2])
    return string(o)
end

"""
    select(id, options; value=nothing)

`options`: `"a=Uno|b=Dos"`, `["Uno", "Dos"]`, `["a" => "Uno", "b" => "Dos"]` (o un `Dict`, sin orden garantizado).
"""
function select(id, options; value = nothing, kw...)
    opts = options isa AbstractString ? String(options) : join((_opt(o) for o in options), "|")
    return _add("select"; id = id, options = opts, value = value, kw...)
end

progress(bind; min = 0, max = 100, kw...) = _add("progress"; bind = bind, min = min, max = max, kw...)
alert(text; variant = nothing, kw...) = _add("alert", text; variant = variant, kw...)

"Gráfica de líneas; `ymin == ymax` → autoescala."
plot(id; height = 160, ymin = 0, ymax = 0, points = 512, kw...) =
    _add("plot"; id = id, height = height, ymin = ymin, ymax = ymax, points = points, kw...)

canvas(id; width = 300, height = 150, kw...) = _add("canvas"; id = id, width = width, height = height, kw...)

"Escape: HTML propio, tal cual."
html(code; kw...) = _add("html"; html = code, kw...)

"Estado inicial que no es de ningún widget."
function state(key, value)
    _g[].state[string(key)] = value
    return nothing
end

# ---------------------------------------------------------------- eventos

"""
    on(f, id)  ·  on(id, f)

`on("freq") do v … end`. `id = "*"` recibe `(id, v)` de todos los eventos sin manejador propio.
"""
function on(id, f::Function)
    _g[].handlers[string(id)] = f
    return f
end
on(f::Function, id) = on(id, f)

function _call(f, args...)
    try
        f(args...)
    catch e
        println(stderr, "[spkui-ui] error en manejador:")
        showerror(stderr, e, catch_backtrace())
        println(stderr)
    end
end

function _dispatch(name::String, data::String)
    if startswith(name, "ui:") && name != "ui:ready"
        m = try
            d = _parse(data)
            d isa AbstractDict ? get(d, "v", "") : data
        catch
            data
        end
        println(stderr, "[spkui-ui] ", name[4:end], ": ", m)
        return
    end
    v = try
        isempty(data) ? Dict{String,Any}() : _parse(data)
    catch
        Dict{String,Any}()
    end
    has_v = v isa AbstractDict && haskey(v, "v")
    val = has_v ? v["v"] : nothing
    f = get(_g[].handlers, name, nothing)
    if f !== nothing
        if has_v && hasmethod(f, Tuple{Any})
            _call(f, val)
        elseif hasmethod(f, Tuple{})
            _call(f)
        else
            _call(f, val)
        end
    elseif haskey(_g[].handlers, "*")
        _call(_g[].handlers["*"], name, val)
    end
    return
end

# ---------------------------------------------------------------- ejecución

"El HTML de la ventana (para depurar). Necesita ui.js servido por la DLL o junto a la página."
function page()
    c = _g[]
    tree = Dict{String,Any}("theme" => c.theme, "primary" => c.primary, "state" => c.state, "c" => c.root)
    return string("<!doctype html><meta charset=utf-8><meta name=viewport content=\"width=device-width,initial-scale=1\">",
                  "<link rel=stylesheet href=\"spork.min.css\"><body><div id=app></div>",
                  "<script src=\"spork.min.js\"></script><script src=\"ui.js\"></script>",
                  "<script>Ui.build(", _tojson(tree), ");</script>")
end

_script_dir() = isempty(PROGRAM_FILE) ? pwd() : dirname(abspath(PROGRAM_FILE))

"Arma la página y abre la ventana (hilo principal; bloquea hasta cerrarla). Devuelve el código de salida."
function run_ui(; base_dir = _script_dir())
    Spkui.on_message(_dispatch)
    c = _g[]
    return Spkui.run_html(page(); title = c.title, width = c.w, height = c.h, base_dir = base_dir, flags = c.flags)
end

# cambios en la ventana abierta (desde un manejador)
eval_js(js) = Spkui.eval_js(js)
close_window() = Spkui.close_window()

_num(v) = v isa AbstractFloat && !isfinite(v) ? 0 : v

set(key, value) = eval_js(string("Ui.set(", _tojson(string(key)), ",", _tojson(_num(value)), ")"))

"Temporizador en la página: cada `ms` llega el evento `name` (sin datos) a `on(name)`."
every(name, ms) = eval_js(string("Ui.every(", _tojson(string(name)), ",", Int(ms), ")"))
cancel(name) = eval_js(string("Ui.cancel(", _tojson(string(name)), ")"))

"Sustituye los datos de una gráfica."
plot_data(id, data) = eval_js(string("Ui.plot(", _tojson(string(id)), ",", _tojson(collect(data)), ")"))

"Añade un valor o una lista a una gráfica (se desplaza)."
push(id, data::Real) = push(id, [data])
push(id, data) = eval_js(string("Ui.push(", _tojson(string(id)), ",", _tojson(collect(data)), ")"))

end # module
