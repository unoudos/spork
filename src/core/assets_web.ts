// assets_web.ts — navegador / WebView: esbuild importa estos ficheros como texto (loader .js/.css = text)
import SPORK_JS from '../libs/assets/spork.js';
import SPORK_CSS from '../libs/assets/spork.css';
import UI_JS from '../libs/assets/ui.js';
import { setAssets } from './assets';
setAssets({ sporkJs: SPORK_JS as unknown as string, sporkCss: SPORK_CSS as unknown as string, uiJs: UI_JS as unknown as string });
