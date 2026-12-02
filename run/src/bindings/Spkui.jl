"""
    Spkui

Ventanas de escritorio con HTML/CSS/JS desde Julia (WebView nativo). Sin spkui.exe, sin servidor HTTP.

    using Spkui
    on_message((name, data) -> println(name, " ", data))
    run_html("<h1>Hola</h1>"; title = "Demo", width = 400, height = 300)   # bloquea hasta cerrar (hilo principal)

Desde la página:  `spkui_emit("clic", {n: 1})`  →  `on_message` recibe `("clic", "{\\"n\\":1}")`
Desde Julia:      `eval_js("document.title = 'x'")`   (también desde dentro de `on_message`)
"""
module Spkui

using Libdl, Downloads, SHA

export on_message, eval_js, run_html, close_window, version,
       DEVTOOLS, FRAMELESS, ALWAYS_ON_TOP, NO_DMABUF

const DEVTOOLS = 1; const FRAMELESS = 2; const ALWAYS_ON_TOP = 4
const NO_DMABUF = 8   # solo Linux: pantalla en blanco con algunas NVIDIA

const _handle = Ref{Ptr{Cvoid}}(C_NULL)
const _handler = Ref{Any}(nothing)      # función de usuario (nombre, datos)
const _cb = Ref{Ptr{Cvoid}}(C_NULL)     # puntero C del callback; vive mientras viva el módulo

function _libname()
    Sys.iswindows() ? "spkui.dll" : Sys.isapple() ? "libspkui.dylib" : "libspkui.so"
end

function _find()
    name = _libname()
    cands = String[]
    haskey(ENV, "SPKUI_DLL") && push!(cands, ENV["SPKUI_DLL"])
    append!(cands, [joinpath(@__DIR__, "..", "bin", name),
                    joinpath(@__DIR__, "..", "..", "target", "release", name)])   # desarrollo: cargo build
    Sys.iswindows() && append!(cands, [joinpath(d, name) for d in (raw"C:\spork", raw"C:\spork_studio")])   # instalación habitual
    haskey(ENV, "VSPK_DLL") && push!(cands, ENV["VSPK_DLL"])   # alias antiguo: el último, por si apunta a una librería vieja
    for c in cands
        isfile(c) && return abspath(c)
    end
    _download(name)   # última opción: bajarla de la release de GitHub (SPKUI_NO_DOWNLOAD=1 lo desactiva)
end

"Versión de la librería nativa que se descarga (tag vX de la release de GitHub)."
const LIB_VERSION = "0.2.0-beta.1"

# Descarga la librería de la release de GitHub de esta versión (verifica SHA256) a la caché del usuario.
function _download(name::String)
    haskey(ENV, "SPKUI_NO_DOWNLOAD") && error("No encuentro $name; pon SPKUI_DLL=ruta (la descarga automática está desactivada)")
    os = Sys.iswindows() ? "windows" : Sys.isapple() ? "macos" : "linux"
    ext = Sys.iswindows() ? "dll" : Sys.isapple() ? "dylib" : "so"
    arch = Sys.ARCH === :aarch64 ? "arm64" : "x64"
    asset = "spkui-$os-$arch.$ext"
    home = get(ENV, "SPKUI_HOME", Sys.iswindows() ? joinpath(get(ENV, "LOCALAPPDATA", tempdir()), "spkui") :
                                   joinpath(get(ENV, "XDG_CACHE_HOME", joinpath(homedir(), ".cache")), "spkui"))
    dir = joinpath(home, LIB_VERSION); dest = joinpath(dir, name)
    isfile(dest) && return dest
    mkpath(dir)
    base = get(ENV, "SPKUI_RELEASE_URL", "https://github.com/unoudos/spkui/releases/download/v$(LIB_VERSION)/")
    endswith(base, "/") || (base *= "/")
    io = IOBuffer(); Downloads.download(base * "SHA256SUMS", io)
    sums = String(take!(io))
    want = nothing
    for ln in split(sums, '\n')
        f = split(strip(ln))
        if length(f) >= 2 && lstrip(==('*'), f[2]) == asset
            want = lowercase(String(f[1])); break
        end
    end
    want === nothing && error("SHA256SUMS de la release v$(LIB_VERSION) no incluye $asset")
    tmp = dest * ".part"
    Downloads.download(base * asset, tmp)
    bytes2hex(open(sha256, tmp)) == want || (rm(tmp; force=true); error("SHA256 de $asset no coincide: descarga rechazada"))
    mv(tmp, dest; force=true)
    return dest
end

function _lib()
    if _handle[] == C_NULL
        _handle[] = dlopen(_find())
    end
    _handle[]
end

_sym(name::Symbol) = dlsym(_lib(), name)

"Versión de la librería nativa."
version() = unsafe_string(ccall(_sym(:spkui_version), Cstring, ()))

# Se llama desde el hilo de la ventana (el mismo que llamó a run_html): una excepción no puede cruzar a C.
function _dispatch(n::Ptr{UInt8}, d::Ptr{UInt8}, ::Ptr{Cvoid})::Cvoid
    try
        f = _handler[]
        f === nothing || f(unsafe_string(n), unsafe_string(d))
    catch e
        @error "spkui: error en on_message" exception = (e, catch_backtrace())
    end
    return nothing
end

"""
    on_message(f)

Registra `f(nombre::String, datos::String)` para los `spkui_emit(nombre, datos)` de la página (datos = JSON como texto).
"""
function on_message(f)
    _handler[] = f
    _cb[] = @cfunction(_dispatch, Cvoid, (Ptr{UInt8}, Ptr{UInt8}, Ptr{Cvoid}))
    ccall(_sym(:spkui_set_message_callback), Cvoid, (Ptr{Cvoid}, Ptr{Cvoid}), _cb[], C_NULL)
    return nothing
end

"Ejecuta JS en la página. 0 = ok; negativo = no hay ventana abierta."
eval_js(js::AbstractString) = Int(ccall(_sym(:spkui_eval), Cint, (Cstring,), js))

"Pide cerrar la ventana (hace volver a `run_html`)."
close_window() = Int(ccall(_sym(:spkui_close), Cint, ()))

"""
    run_html(html; title="spkui", width=800, height=600, base_dir=".", flags=0)

Abre la ventana y NO vuelve hasta que se cierra. Llamar desde el hilo principal.
"""
function run_html(html::AbstractString; title = "spkui", width = 800, height = 600, base_dir = ".", flags = 0)
    Int(ccall(_sym(:spkui_run_html), Cint,
              (Cstring, Cstring, Cuint, Cuint, Cstring, Cuint),
              html, title, width, height, base_dir, flags))
end

end # module
