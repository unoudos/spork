// spork_proc.js — habla con un proceso hijo (Python, .exe, ...) desde una página de spkui.
//
//   const py = SporkProc('assets/mi_script', {
//     onMessage: (m)    => { ... },   // una línea de stdout (objeto si es JSON, si no texto)
//     onError:   (txt)  => { ... },   // stderr, fallo al lanzar, o el proceso terminó
//     onExit:    (code) => { ... },   // opcional
//     onReady:   ()     => { ... },   // opcional: ya está lanzado
//     modo: 'una'                     // 'una' (por defecto): el script contesta UNA línea por petición; mientras espera,
//   });                               //        solo se guarda la ÚLTIMA petición nueva (ideal para sliders)
//                                     // 'flujo': el script puede contestar 0..n líneas; se envía todo en cuanto se pide
//   py.send({ a: 1 });                // objeto → JSON en una línea; texto → tal cual
//   py.close();
//
// El script lee stdin línea a línea y escribe una línea por respuesta con flush (Python: print(..., flush=True)).
(function (g) {
  function SporkProc(ruta, o) {
    o = o || {};
    var spkui = g.__spkui, modo = o.modo || 'una';
    var pid = 0, ocupado = false, pendiente = null, cerrado = false;
    var api = { send: send, close: close, get listo() { return !!pid; } };
    function fallo(t) { if (o.onError) o.onError(t); }

    if (!(spkui && spkui.invoke)) { fallo('Esta página necesita spkui (spork run pagina.htv): lanza el proceso con proc().'); return api; }

    function tx(linea) { spkui.invoke('procSend', { id: pid, line: linea }); }
    function send(x) {
      var linea = typeof x === 'string' ? x : JSON.stringify(x);
      if (cerrado) return;
      if (!pid) { pendiente = linea; return; }                       // aún arrancando: se manda al estar listo
      if (modo === 'una') { if (ocupado) { pendiente = linea; return; } ocupado = true; }
      tx(linea);
    }
    function siguiente() { if (pendiente !== null && pid) { var l = pendiente; pendiente = null; send(l); } }
    function close() { cerrado = true; if (pid) spkui.invoke('procClose', { id: pid }); }

    g.addEventListener('message', function (e) {
      var d = e.data; if (!d || !d.__spkui_proc || d.__spkui_proc !== pid) return;
      if (d.k === 'out') {
        ocupado = false;
        var m = d.line; try { m = JSON.parse(m); } catch (_) {}
        if (o.onMessage) o.onMessage(m);
        siguiente();
      } else if (d.k === 'err') fallo(d.line);
      else if (d.k === 'exit') {
        pid = 0; ocupado = false;
        if (o.onExit) o.onExit(d.code);
        if (!cerrado) fallo('El proceso terminó (código ' + d.code + '). ¿Está instalado y en el PATH?');
      }
    });

    spkui.invoke('procOpen', { path: ruta }).then(function (id) { pid = id; if (o.onReady) o.onReady(); siguiente(); },
      function (e) { fallo(String((e && e.message) || e)); });
    return api;
  }
  g.SporkProc = SporkProc;
})(window);
