<?php

declare(strict_types=1);

namespace Spkui;

use FFI;
use RuntimeException;

/**
 * Spkui — spkui como librería (spkui.dll / libspkui.so) desde PHP con FFI. Sin spkui.exe ni servidor HTTP.
 *
 * Requisitos: PHP >= 7.4 CLI con la extensión ffi activa (php.ini: extension=ffi y ffi.enable=1).
 * Solo desde la línea de comandos (php demo.php), no desde Apache/FPM: abre una ventana de escritorio.
 *
 *   require 'vendor/autoload.php';
 *   use Spkui\Spkui;
 *   Spkui::onMessage(function (string $name, string $data) { echo "$name $data\n"; });
 *   Spkui::run('<h1>Hola</h1>', 'Demo', 400, 300);   // bloquea hasta cerrar la ventana
 *
 * Desde la página:  spkui_emit("clic", {n: 1})  →  callback("clic", '{"n":1}')
 * Desde PHP:        Spkui::eval("document.title = 'x'")   (también dentro del callback)
 */
final class Spkui
{
    public const DEVTOOLS = 1, FRAMELESS = 2, ALWAYS_ON_TOP = 4, NO_DMABUF = 8;   // NO_DMABUF: solo Linux

    public const VERSION = '0.2.0-beta.1';   // versión de la librería nativa que se descarga (tag vX de la release)

    private static ?FFI $ffi = null;
    private static $callback = null;   // el closure tiene que seguir vivo mientras la librería pueda llamarlo

    private static function find(): string
    {
        $names = PHP_OS_FAMILY === 'Windows' ? ['spkui.dll']
               : (PHP_OS_FAMILY === 'Darwin' ? ['libspkui.dylib'] : ['libspkui.so']);
        $cands = [];
        if (($e = getenv('SPKUI_DLL')) !== false && $e !== '') $cands[] = $e;
        foreach ($names as $n) { $cands[] = __DIR__ . '/../bin/' . $n; }
        foreach ($names as $n) { $cands[] = __DIR__ . '/../../target/release/' . $n; }
        if (PHP_OS_FAMILY === 'Windows') { foreach (['C:\\spork', 'C:\\spork_studio'] as $d) foreach ($names as $n) { $cands[] = $d . '\\' . $n; } }   // instalación habitual
        if (($e = getenv('VSPK_DLL')) !== false && $e !== '') $cands[] = $e;   // alias antiguo: el último, por si apunta a una librería vieja
        foreach ($cands as $c) { if (is_file($c)) return $c; }
        return self::download($names[0]);   // última opción: bajarla de la release de GitHub (SPKUI_NO_DOWNLOAD=1 lo desactiva)
    }

    /** Descarga la librería de la release de GitHub de esta versión (verifica SHA256) a la caché del usuario. */
    private static function download(string $libName): string
    {
        if (getenv('SPKUI_NO_DOWNLOAD') !== false) {
            throw new RuntimeException('No encuentro ' . $libName . '; define SPKUI_DLL=ruta (la descarga automática está desactivada)');
        }
        $os = PHP_OS_FAMILY === 'Windows' ? 'windows' : (PHP_OS_FAMILY === 'Darwin' ? 'macos' : 'linux');
        $ext = $os === 'windows' ? 'dll' : ($os === 'macos' ? 'dylib' : 'so');
        $m = strtolower(php_uname('m'));
        $arch = ($m === 'arm64' || $m === 'aarch64') ? 'arm64' : 'x64';
        $asset = "spkui-$os-$arch.$ext";
        $home = getenv('SPKUI_HOME');
        if ($home === false || $home === '') {
            $home = $os === 'windows'
                ? (getenv('LOCALAPPDATA') ?: sys_get_temp_dir()) . '\\spkui'
                : ((getenv('XDG_CACHE_HOME') ?: (getenv('HOME') ?: sys_get_temp_dir()) . '/.cache') . '/spkui');
        }
        $dir = $home . DIRECTORY_SEPARATOR . self::VERSION;
        $dest = $dir . DIRECTORY_SEPARATOR . $libName;
        if (is_file($dest)) return $dest;
        if (!is_dir($dir) && !@mkdir($dir, 0777, true) && !is_dir($dir)) throw new RuntimeException("No puedo crear $dir");
        $url = getenv('SPKUI_RELEASE_URL') ?: 'https://github.com/unoudos/spkui/releases/download/v' . self::VERSION . '/';   // SPKUI_RELEASE_URL: espejo propio
        if (substr($url, -1) !== '/') $url .= '/';
        $ctx = stream_context_create(['http' => ['follow_location' => 1, 'timeout' => 120, 'user_agent' => 'spkui-php']]);
        $sums = @file_get_contents($url . 'SHA256SUMS', false, $ctx);
        if ($sums === false) throw new RuntimeException("No pude descargar {$url}SHA256SUMS; define SPKUI_DLL=ruta para usar una librería local");
        $want = null;
        foreach (preg_split('/\r?\n/', $sums) as $line) {
            $parts = preg_split('/\s+/', trim($line));
            if (count($parts) >= 2 && ltrim($parts[1], '*') === $asset) { $want = strtolower($parts[0]); break; }
        }
        if ($want === null) throw new RuntimeException("SHA256SUMS de la release v" . self::VERSION . " no incluye $asset");
        $data = @file_get_contents($url . $asset, false, $ctx);
        if ($data === false) throw new RuntimeException("No pude descargar $url$asset");
        if (hash('sha256', $data) !== $want) throw new RuntimeException("SHA256 de $asset no coincide: descarga rechazada");
        $tmp = $dest . '.part';
        file_put_contents($tmp, $data);
        rename($tmp, $dest);
        return $dest;
    }

    private static function ffi(): FFI
    {
        if (self::$ffi === null) {
            self::$ffi = FFI::cdef('
                typedef void (*spkui_msg_cb)(const char *name, const char *data, void *user);
                const char *spkui_version(void);
                void spkui_set_message_callback(spkui_msg_cb cb, void *user);
                int spkui_eval(const char *js);
                int spkui_close(void);
                int spkui_run_html(const char *html, const char *title, unsigned int width,
                                  unsigned int height, const char *base_dir, unsigned int flags);
            ', self::find());
        }
        return self::$ffi;
    }

    public static function version(): string
    {
        return (string) self::ffi()->spkui_version();
    }

    /** $fn(string $nombre, string $datos). Se llama en el hilo del bucle, dentro de run(). */
    public static function onMessage(callable $fn): void
    {
        self::$callback = function ($n, $d, $u) use ($fn) {
            $fn((string) $n, (string) $d);
        };
        self::ffi()->spkui_set_message_callback(self::$callback, null);
    }

    public static function eval(string $js): int  { return self::ffi()->spkui_eval($js); }
    public static function close(): int           { return self::ffi()->spkui_close(); }

    /** Abre la ventana y NO vuelve hasta que se cierra. */
    public static function run(string $html, string $title = 'spkui', int $width = 800, int $height = 600,
                               string $baseDir = '.', int $flags = 0): int
    {
        return self::ffi()->spkui_run_html($html, $title, $width, $height, $baseDir, $flags);
    }
}
