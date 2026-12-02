const __noop = (..._) => {};
const __plot = new Proxy({}, {
  get(_, prop) {
    if (prop === "then")
      return;
    return (...args) => {
      if (prop === "show" || prop === "savefig" || prop === "animation")
        console.warn(`[plot] '${prop}' ignorado: usa spork run gui.`);
      if (prop === "subplots")
        return [{}, [[]]];
    };
  }
});
const plt = __plot;
const plot_line = __noop;
const plot_scatter = __noop;
const plot_bar = __noop;
const plot_barh = __noop;
const plot_hist = __noop;
const plot_pie = __noop;
const plot_fill = __noop;
const plot_hline = __noop;
const plot_vline = __noop;
const plot_imshow = __noop;
const plot_title = __noop;
const plot_suptitle = __noop;
const plot_xlabel = __noop;
const plot_ylabel = __noop;
const plot_legend = __noop;
const plot_grid = __noop;
const plot_xlim = __noop;
const plot_ylim = __noop;
const plot_xticks = __noop;
const plot_yticks = __noop;
const plot_text = __noop;
const plot_annotate = __noop;
const plot_style = __noop;
const plot_clf = __noop;
const plot_close = __noop;
const plot_figure = __noop;
const plot_subplots = (..._) => [{}, [[]]];
const plot_subplot = __noop;
const plot_animation = (..._) => ({ stop: () => {}, start: () => {}, seek: () => {}, pause: () => {} });
const plot_tight_layout = __noop;
const plot_boxplot = __noop;
const plot_violinplot = __noop;
const plot_stackplot = __noop;
const plot_twinx = __noop;
const plot_contourf = __noop;
const plot_contour = __noop;
const plot_quiver = __noop;
const plot_xscale = __noop;
const plot_yscale = __noop;
const plot_colorbar = __noop;
const plot_show = (..._) => console.warn("[plot] plot_show ignorado: usa spork run gui.");
const plot_savefig = (..._) => console.warn("[plot] plot_savefig ignorado: usa spork run gui.");
const title = __noop;
const scatter_canvas = __noop;

var cuadrados = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((x) => (x * x));

var pares = cuadrados.filter((x) => ((x % 2) === 0)).map((x) => x);

var ventas = [120, 135, 150, 145, 160, 175, 190, 185, 200, 215, 230, 240];

var coste = ventas.map((v) => (v * 0.7));

var beneficio = ((__a, __b) => Array.from(__a, (__v, __i) => [__v, __b[__i]]))(ventas, coste).map(([v, c]) => (v - c));

var meses = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

plt.subplot(2, 1, 1);

plt.plot(meses, cuadrados.slice(0, 12), { label: "Cuadrados", color: "blue", marker: "o" });

plt.plot(meses, coste, { label: "Coste", color: "orange", marker: "s" });

plt.title("List comprehensions — cuadrados y coste");

plt.legend();

plt.grid(true);

plt.show();

plt.subplot(2, 1, 2);

plt.bar(meses, beneficio, { label: "Beneficio", color: "green" });

plt.title("Beneficio (v - c for v, c in zip(...))");

plt.legend();

plt.grid(true);

plt.show();

