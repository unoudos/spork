# serial() — hablar con un Arduino desde Spork

`serial(puerto, baudios)` abre un puerto serie dentro de spkui (PC y Android) y habla por líneas, igual que `proc()`:

- `s.send("texto")` escribe una línea · `s.write("texto")` escribe sin salto de línea
- `s.on_message(fn(linea){ … })` por cada línea recibida (JSON si lo es)
- `s.on_close(fn(){ … })` · `s.close()`
- `serial_ports()` lista `{port, tipo, desc}`

Puertos: `COM3` en Windows (USB y Bluetooth SPP emparejado; Windows lo expone como COM). En Android: `usb:<nombre>` (cable OTG) o `bt:<MAC>` (módulo SPP emparejado en los ajustes de Android). Bluetooth LE no está soportado todavía.

Prueba rápida con un sketch que haga `Serial.begin(9600)` y `Serial.println(...)`.
