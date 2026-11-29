<?php

declare(strict_types=1);

namespace Vspk;

use FFI;
use RuntimeException;

/**
 * Vspk — vspk como librería (vspk.dll / libvspk.so) desde PHP con FFI. Sin vspk.exe ni servidor HTTP.
 *
 * Requisitos: PHP >= 7.4 CLI con la extensión ffi activa (php.ini: extension=ffi y ffi.enable=1).
 * Solo desde la línea de comandos (php demo.php), no desde Apache/FPM: abre una ventana de escritorio.
 *
 *   require 'vendor/autoload.php';
 *   use Vspk\Vspk;
 *   Vspk::onMessage(function (string $name, string $data) { echo "$name $data\n"; });
 *   Vspk::run('<h1>Hola</h1>', 'Demo', 400, 300);   // bloquea hasta cerrar la ventana
 *
 * Desde la página:  vspk_emit("clic", {n: 1})  →  callback("clic", '{"n":1}')
 * Desde PHP:        Vspk::eval("document.title = 'x'")   (también dentro del callback)
 */
final class Vspk
{
    public const DEVTOOLS = 1, FRAMELESS = 2, ALWAYS_ON_TOP = 4, NO_DMABUF = 8;   // NO_DMABUF: solo Linux

    private static ?FFI $ffi = null;
    private static $callback = null;   // el closure tiene que seguir vivo mientras la librería pueda llamarlo

    private static function find(): string
    {
        $names = PHP_OS_FAMILY === 'Windows' ? ['vspk.dll']
               : (PHP_OS_FAMILY === 'Darwin' ? ['libvspk.dylib'] : ['libvspk.so']);
        $cands = [];
        if (($e = getenv('VSPK_DLL')) !== false && $e !== '') $cands[] = $e;
        foreach ($names as $n) { $cands[] = __DIR__ . '/../bin/' . $n; }
        foreach ($names as $n) { $cands[] = __DIR__ . '/../../target/release/' . $n; }
        foreach (['vspk', 'run'] as $b)
            foreach ($names as $n) { $cands[] = "C:/00/spork/$b/target/release/$n"; }   // donde cargo build deja la DLL
        foreach ($names as $n) { $cands[] = getcwd() . '/' . $n; }
        foreach (explode(PATH_SEPARATOR, (string) getenv('PATH')) as $d)
            if ($d !== '') foreach ($names as $n) { $cands[] = rtrim($d, '/\\') . '/' . $n; }
        foreach ($cands as $c) { if (is_file($c)) return $c; }
        throw new RuntimeException('No encuentro vspk.dll; define VSPK_DLL=ruta o copia la DLL en php/bin/');
    }

    private static function ffi(): FFI
    {
        if (self::$ffi === null) {
            self::$ffi = FFI::cdef('
                typedef void (*vspk_msg_cb)(const char *name, const char *data, void *user);
                const char *vspk_version(void);
                void vspk_set_message_callback(vspk_msg_cb cb, void *user);
                int vspk_eval(const char *js);
                int vspk_close(void);
                int vspk_open(const char *path, unsigned int flags);
                int vspk_run_html(const char *html, const char *title, unsigned int width,
                                  unsigned int height, const char *base_dir, unsigned int flags);
            ', self::find());
        }
        return self::$ffi;
    }

    public static function version(): string
    {
        return (string) self::ffi()->vspk_version();
    }

    /** $fn(string $nombre, string $datos). Se llama en el hilo del bucle, dentro de run(). */
    public static function onMessage(callable $fn): void
    {
        self::$callback = function ($n, $d, $u) use ($fn) {
            $fn((string) $n, (string) $d);
        };
        self::ffi()->vspk_set_message_callback(self::$callback, null);
    }

    public static function eval(string $js): int  { return self::ffi()->vspk_eval($js); }
    public static function close(): int           { return self::ffi()->vspk_close(); }

    /** Abre un .htv / .spk / .wsk (con cabeceras title/width/height) y NO vuelve hasta que se cierra. */
    public static function open(string $path, int $flags = 0): int
    {
        return self::ffi()->vspk_open(realpath($path) ?: $path, $flags);
    }

    /** Abre la ventana y NO vuelve hasta que se cierra. */
    public static function run(string $html, string $title = 'vspk', int $width = 800, int $height = 600,
                               string $baseDir = '.', int $flags = 0): int
    {
        return self::ffi()->vspk_run_html($html, $title, $width, $height, $baseDir, $flags);
    }
}
