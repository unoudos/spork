// assets_bun.ts — textos que el núcleo incrusta; con Bun se importan como texto (también dentro de `bun build --compile`).
// @ts-ignore
import SPORK_JS from './libs/assets/spork.js' with { type: 'text' };
// @ts-ignore
import SPORK_CSS from './libs/assets/spork.css' with { type: 'text' };
// @ts-ignore
import UI_JS from './libs/assets/ui.js' with { type: 'text' };   // ui.js: lo incrusta el bloque `window` (core/window.ts)
// @ts-ignore
import CHART_LIB from './libs/assets/chart.umd.min.js' with { type: 'text' };   // Chart.js 4 (MIT): solo apps kt gui sin red
import { setAssets } from './core/assets';
setAssets({ sporkJs: SPORK_JS as unknown as string, sporkCss: SPORK_CSS as unknown as string, uiJs: UI_JS as unknown as string, chart: CHART_LIB as unknown as string });
