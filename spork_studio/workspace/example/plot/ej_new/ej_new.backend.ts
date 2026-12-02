// backend generado por spork (bun{} / python{})

// Stub bun — plot es browser-only
const __noop = (..._: any[]) => {};
const __plot: Record<string, any> = new Proxy({}, {
  get(_: any, prop: string) {
    if (prop === 'then') return undefined;
    return (...args: any[]) => {
      if (prop === 'show' || prop === 'savefig' || prop === 'animation')
        console.warn(`[plot] '${prop}' ignorado: usa spork run gui.`);
      if (prop === 'subplots') return [{}, [[]]];
    };
  }
});
const plt            = __plot;
const plot_line      = __noop; const plot_scatter  = __noop;
const plot_bar       = __noop; const plot_barh     = __noop;
const plot_hist      = __noop; const plot_pie      = __noop;
const plot_fill      = __noop; const plot_hline    = __noop;
const plot_vline     = __noop; const plot_imshow   = __noop;
const plot_title     = __noop; const plot_suptitle = __noop;
const plot_xlabel    = __noop; const plot_ylabel   = __noop;
const plot_legend    = __noop; const plot_grid     = __noop;
const plot_xlim      = __noop; const plot_ylim     = __noop;
const plot_xticks    = __noop; const plot_yticks   = __noop;
const plot_text      = __noop; const plot_annotate = __noop;
const plot_style     = __noop; const plot_clf      = __noop;
const plot_close     = __noop; const plot_figure   = __noop;
const plot_subplots  = (..._: any[]) => [{}, [[]]];
const plot_subplot   = __noop;
const plot_animation = (..._: any[]) => ({ stop:()=>{}, start:()=>{}, seek:()=>{}, pause:()=>{} });
const plot_tight_layout = __noop;
const plot_boxplot      = __noop;
const plot_violinplot   = __noop;
const plot_stackplot    = __noop;
const plot_twinx        = __noop;
const plot_contourf     = __noop;
const plot_contour      = __noop;
const plot_quiver       = __noop;
const plot_xscale       = __noop;
const plot_yscale       = __noop;
const plot_colorbar     = __noop;
const plot_show      = (..._: any[]) => console.warn('[plot] plot_show ignorado: usa spork run gui.');
const plot_savefig   = (..._: any[]) => console.warn('[plot] plot_savefig ignorado: usa spork run gui.');
const title          = __noop;
const scatter_canvas = __noop;


const __fns: Record<string, Function> = { plot_subplots, plot_animation, plot_show, plot_savefig };
const __okOrigin = (o: string | null) => { if (!o || o === 'null') return true; try { const h = new URL(o).hostname; return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.localhost'); } catch { return false; } };
const __srv = Bun.serve({
  hostname: '127.0.0.1', port: Number(Bun.env.SPORK_WS_PORT ?? 0),
  fetch(req, server) {
    if (!__okOrigin(req.headers.get('origin'))) return new Response('forbidden', { status: 403 });
    return server.upgrade(req) ? undefined : new Response('WS only', { status: 400 });
  },
  websocket: { async message(ws, msg) {
    (globalThis as any).__ws = ws;
    const { id, fn, args } = JSON.parse(String(msg));
    try { ws.send(JSON.stringify({ id, result: (await __fns[fn]?.(...(args ?? []))) ?? null })); }
    catch (e: any) { ws.send(JSON.stringify({ id, error: String(e?.message ?? e) })); }
  } },
});
(globalThis as any).__sporkWsPort = __srv.port;
Bun.write(Bun.stderr, 'WS_PORT=' + __srv.port + '\n');
