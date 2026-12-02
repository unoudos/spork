<?php

declare(strict_types=1);

namespace Spkui;

require_once __DIR__ . '/Spkui.php';

/**
 * Spkui\Ui — ventanas con widgets desde PHP, sin escribir HTML. Misma capa que spkui_ui.h (C), spkui.ui (Python) y spkui/ui (JS/TS).
 *
 *   require 'vendor/autoload.php';       // o: require 'src/Ui.php';
 *   use Spkui\Ui;
 *
 *   Ui::window('Contador', 360, 260);
 *   Ui::h1('Contador');
 *   Ui::bind('n', 'Valor: {}');
 *   Ui::row(function () {
 *       Ui::button('mas', '+1');
 *       Ui::button('reset', 'Reset', ['variant' => 'outlined']);
 *   });
 *   Ui::state('n', 0);
 *
 *   $n = 0;
 *   Ui::on('mas',   function () use (&$n) { Ui::set('n', ++$n); });
 *   Ui::on('reset', function () use (&$n) { Ui::set('n', $n = 0); });
 *   Ui::run();                          // bloquea hasta cerrar la ventana
 *
 * Los nombres de etiquetas y atributos son los de HTML (ver UI.md):
 *   Ui::input(['id' => 'freq', 'type' => 'range', 'min' => 430, 'max' => 440])   ·   Ui::tag('button', ['id' => 'mas'], '+1')
 * Contenedores con función:  Ui::row(function () { … })   ·   Ui::card(['class' => 'x'], function () { … })   (también col, div, box).
 * Eventos: Ui::on('id', fn($v) => …) — $v es el valor (slider, input, select, checkbox); los botones no llevan valor.
 *          Ui::on('*', fn($id, $v) => …) recibe los que no tienen manejador; 'ui:ready' = ventana construida (carga aquí los datos).
 * Un atributo mal escrito se avisa por stderr al abrir la ventana ("[spkui-ui] warn: … ¿Quisiste decir "step"?").
 * Solo desde la línea de comandos (php demo.php): abre una ventana de escritorio. Requiere ext-ffi.
 */
final class Ui
{
    private const MAXDEPTH = 32;

    private static string $title = 'spkui';
    private static int $w = 480, $h = 360, $flags = 0;
    private static string $theme = 'light', $primary = '';
    private static array $root = [];
    private static array $state = [];
    /** pila de rutas hacia la lista donde se añade el siguiente hijo (cada ruta = índices ['c'] anidados) */
    private static array $path = [];
    private static array $handlers = [];

    /** Empieza una ventana nueva (descarta lo anterior; los Ui::on ya registrados se conservan). */
    public static function window(string $title = 'spkui', int $width = 480, int $height = 360, array $opts = []): void
    {
        self::$title = $title; self::$w = $width; self::$h = $height;
        self::$theme = $opts['theme'] ?? 'light'; self::$primary = $opts['primary'] ?? '';
        self::$flags = (int) ($opts['flags'] ?? 0);
        self::$root = []; self::$state = []; self::$path = [];
    }

    public static function theme(string $name = 'light', string $primary = ''): void { self::$theme = $name; self::$primary = $primary; }

    private static function clean(array $a): array
    {
        $out = [];
        foreach ($a as $k0 => $v) {
            $k = (string) $k0;
            if (strlen($k) > 1 && substr($k, -1) === '_') $k = substr($k, 0, -1);
            if ($k === 't' || $k === 'c' || !preg_match('/^[A-Za-z0-9_-]+$/', $k)) {
                fwrite(STDERR, "[spkui-ui] atributo ignorado: nombre no válido \"$k0\"\n"); continue;
            }
            if ($v === null) continue;
            if (is_float($v) && !is_finite($v)) $v = 0;
            $out[$k] = $v;
        }
        return $out;
    }

    /** Referencia a la lista de hijos actual. */
    private static function &current(): array
    {
        $list = &self::$root;
        foreach (self::$path as $i) { $list = &$list[$i]['c']; }
        return $list;
    }

    private static function add(string $tag, array $attrs = [], $text = null, bool $container = false): int
    {
        $node = ['t' => $tag] + self::clean($attrs);
        if ($text !== null) $node['text'] = (string) $text;
        if ($container) $node['c'] = [];
        $list = &self::current();
        $list[] = $node;
        return count($list) - 1;
    }

    /** Contenedor genérico: Ui::box('row', ['class' => 'x'], function () { … }). */
    public static function box(string $tag, $a, $b = null): void
    {
        [$attrs, $fn] = is_callable($a) && $b === null ? [[], $a] : [$a, $b];
        if (count(self::$path) >= self::MAXDEPTH) throw new \RuntimeException('spkui.ui: demasiados contenedores anidados');
        $i = self::add($tag, $attrs, null, true);
        self::$path[] = $i;
        try { $fn(); } finally { array_pop(self::$path); }
    }
    public static function div($a, $b = null): void  { self::box('div', $a, $b); }
    public static function row($a, $b = null): void  { self::box('row', $a, $b); }
    public static function col($a, $b = null): void  { self::box('col', $a, $b); }
    public static function card($a, $b = null): void { self::box('card', $a, $b); }

    /** Forma genérica: cualquier etiqueta de UI.md. */
    public static function tag(string $name, array $attrs = [], $text = null): void { self::add($name, $attrs, $text); }

    // texto
    public static function h1($text, array $a = []): void   { self::add('h1', $a, $text); }
    public static function h2($text, array $a = []): void   { self::add('h2', $a, $text); }
    public static function h3($text, array $a = []): void   { self::add('h3', $a, $text); }
    public static function p($text, array $a = []): void    { self::add('p', $a, $text); }
    public static function span($text, array $a = []): void { self::add('span', $a, $text); }
    public static function hr(array $a = []): void          { self::add('hr', $a); }
    /** Texto que lee el estado $key; en $fmt, {} es el valor. */
    public static function bind(string $key, string $fmt = '{}', ?int $dec = null, array $a = []): void
    {
        self::add('p', $a + ['bind' => $key, 'dec' => $dec], $fmt);
    }

    // controles
    public static function button(string $id, string $text, array $a = []): void { self::add('button', ['id' => $id] + $a, $text); }
    public static function input(array $a): void { self::add('input', $a); }
    public static function slider(string $id, float $min, float $max, ?float $value = null, array $a = []): void
    {
        self::add('input', ['id' => $id, 'type' => 'range', 'min' => $min, 'max' => $max, 'value' => $value ?? $min, 'live' => true] + $a);
    }
    public static function checkbox(string $id, ?string $text = null, bool $checked = false, array $a = []): void
    {
        self::add('input', ['id' => $id, 'type' => 'checkbox', 'checked' => $checked] + $a, $text);
    }
    /** $options: 'a=Uno|b=Dos', ['Uno', 'Dos'] o ['a' => 'Uno', 'b' => 'Dos']. */
    public static function select(string $id, $options, ?string $value = null, array $a = []): void
    {
        if (is_array($options)) {
            $parts = [];
            foreach ($options as $k => $v) { $parts[] = is_int($k) ? (string) $v : "$k=$v"; }
            $options = implode('|', $parts);
        }
        self::add('select', ['id' => $id, 'options' => $options, 'value' => $value] + $a);
    }
    public static function progress(string $bind, float $min = 0, float $max = 100, array $a = []): void
    {
        self::add('progress', ['bind' => $bind, 'min' => $min, 'max' => $max] + $a);
    }
    public static function alert(string $text, ?string $variant = null, array $a = []): void { self::add('alert', ['variant' => $variant] + $a, $text); }
    /** Gráfica de líneas; ymin == ymax → autoescala. */
    public static function plot(string $id, int $height = 160, float $ymin = 0, float $ymax = 0, int $points = 512, array $a = []): void
    {
        self::add('plot', ['id' => $id, 'height' => $height, 'ymin' => $ymin, 'ymax' => $ymax, 'points' => $points] + $a);
    }
    public static function canvas(string $id, int $width = 300, int $height = 150, array $a = []): void
    {
        self::add('canvas', ['id' => $id, 'width' => $width, 'height' => $height] + $a);
    }
    /** Escape: HTML propio, tal cual. */
    public static function html(string $code, array $a = []): void { self::add('html', ['html' => $code] + $a); }
    /** Estado inicial que no es de ningún widget. */
    public static function state(string $key, $value): void { self::$state[$key] = $value; }

    // eventos
    public static function on(string $id, callable $fn): void { self::$handlers[$id] = $fn; }

    private static function dispatch(string $name, string $data): void
    {
        $v = $data !== '' ? json_decode($data, true) : [];
        $hasV = is_array($v) && array_key_exists('v', $v);
        if (strncmp($name, 'ui:', 3) === 0 && $name !== 'ui:ready') {
            $m = is_array($v) && isset($v['v']) ? (string) $v['v'] : $data;
            fwrite(STDERR, '[spkui-ui] ' . substr($name, 3) . ": $m\n");
            return;
        }
        try {
            if (isset(self::$handlers[$name])) {
                $hasV ? (self::$handlers[$name])($v['v']) : (self::$handlers[$name])();
            } elseif (isset(self::$handlers['*'])) {
                (self::$handlers['*'])($name, $hasV ? $v['v'] : null);
            }
        } catch (\Throwable $e) {
            fwrite(STDERR, (string) $e . "\n");
        }
    }

    // ejecución
    private const JSON = JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR;

    private static function json($o): string
    {
        // JSON_HEX_QUOT escapa también las comillas dobles de dentro de las cadenas, válido en JS dentro de <script>
        return str_replace(["\u{2028}", "\u{2029}"], [' ', ' '], json_encode($o, self::JSON));
    }

    /** El HTML de la ventana (para depurar). Necesita ui.js junto a la página o servido por la DLL. */
    public static function page(): string
    {
        $tree = ['theme' => self::$theme, 'primary' => self::$primary,
                 'state' => (object) self::$state, 'c' => self::$root];
        return '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">'
            . '<link rel=stylesheet href="spork.min.css"><body><div id=app></div>'
            . '<script src="spork.min.js"></script><script src="ui.js"></script>'
            . '<script>Ui.build(' . self::json($tree) . ');</script>';
    }

    /** Arma la página y abre la ventana (bloquea hasta cerrarla). $baseDir: por defecto la carpeta del script. */
    public static function run(?string $baseDir = null): int
    {
        if ($baseDir === null) {
            $s = $_SERVER['SCRIPT_FILENAME'] ?? '';
            $baseDir = ($s !== '' && ($r = realpath($s)) !== false) ? dirname($r) : (getcwd() ?: '.');
        }
        Spkui::onMessage(fn(string $n, string $d) => self::dispatch($n, $d));
        return Spkui::run(self::page(), self::$title, self::$w, self::$h, $baseDir, self::$flags);
    }

    // cambios en la ventana abierta (desde un manejador)
    public static function eval(string $js): int { return Spkui::eval($js); }
    public static function close(): int          { return Spkui::close(); }

    private static function num($v) { return is_float($v) && !is_finite($v) ? 0 : $v; }
    public static function set(string $key, $value): int
    {
        return Spkui::eval('Ui.set(' . json_encode($key) . ',' . json_encode(self::num($value)) . ')');
    }
    private static function plotCall(string $fn, string $id, array $data): int
    {
        return Spkui::eval("Ui.$fn(" . json_encode($id) . ',' . json_encode(array_map([self::class, 'num'], array_values($data))) . ')');
    }
    /** Temporizador en la página: cada $ms llega el evento $name (sin datos) a Ui::on($name). */
    public static function every(string $name, int $ms): int { return Spkui::eval('Ui.every(' . json_encode($name) . ',' . $ms . ')'); }
    public static function cancel(string $name): int         { return Spkui::eval('Ui.cancel(' . json_encode($name) . ')'); }
    /** Sustituye los datos de una gráfica. */
    public static function plotData(string $id, array $data): int { return self::plotCall('plot', $id, $data); }
    /** Añade un valor o una lista a una gráfica (se desplaza). */
    public static function push(string $id, $data): int { return self::plotCall('push', $id, is_array($data) ? $data : [$data]); }
}
