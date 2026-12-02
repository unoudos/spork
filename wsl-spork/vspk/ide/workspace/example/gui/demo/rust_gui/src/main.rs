// Generado por emitter_gui_rs.ts — Spork visual → Rust/wry
#![windows_subsystem = "windows"]


use tao::{
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::WindowBuilder,
    dpi::LogicalSize,
};
use wry::WebViewBuilder;

// En Linux (X11 y Wayland/WSLg) wry no puede usar el handle de tao: el WebView se monta
// sobre el contenedor GTK de la ventana (build_gtk). En Windows/macOS se usa build().
trait BuildAny {
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView>;
}
impl BuildAny for WebViewBuilder<'_> {
    #[cfg(target_os = "linux")]
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView> {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window.default_vbox().expect("la ventana tao no tiene contenedor GTK");
        self.build_gtk(vbox)
    }
    #[cfg(not(target_os = "linux"))]
    fn build_any(self, window: &tao::window::Window) -> wry::Result<wry::WebView> {
        self.build(window)
    }
}
use wry::http::{header::CONTENT_TYPE, Response};






fn main() {
    if let Err(e) = run_app() {
        let msg = format!("Spork GUI error: {:?}\n", e);
        let _ = std::fs::write(
            std::env::temp_dir().join("spork_gui_error.txt"),
            msg.as_bytes(),
        );
        std::process::exit(1);
    }
}

fn run_app() -> wry::Result<()> {
    let html: String = r##"<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#6200ee">
<title>Demo Visual Spork</title>
<!--HEAD-->
<style>*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}:root{--sz-bg:#f6f8fa;--sz-surface:#ffffff;--sz-on-surface:#1c1b1f;--sz-primary:#6750A4;--sz-on-primary:#ffffff;--sz-error:#b3261e;--sz-font:system-ui,-apple-system,sans-serif;--sz-font-size:16px}[data-theme="dark"]{--sz-bg:#121212;--sz-surface:#1e1e1e;--sz-on-surface:#e3e3e3;--sz-primary:#d0bcff;--sz-on-primary:#381e72;--sz-error:#f2b8b5;color:var(--sz-on-surface)}[data-theme="dark"]:not(html):not(body){background:var(--sz-bg)}html,body{width:100%;min-height:100%;font-family:var(--sz-font);font-size:var(--sz-font-size);background:var(--sz-bg);color:var(--sz-on-surface);-webkit-font-smoothing:antialiased;transition:background-color .2s,color .2s}#app{width:100%;min-height:100vh}img,svg{display:block;max-width:100%}button,input,select,textarea{font:inherit}.sz-page{width:100%;padding:16px 12px;display:flex;flex-direction:column;gap:12px;align-items:center}@media(min-width:480px){.sz-page{padding:20px 16px;gap:14px}}@media(min-width:768px){.sz-page{padding:28px 24px;gap:16px;max-width:800px;margin:0 auto}}@media(min-width:1280px){.sz-page{padding:36px 32px;gap:20px;max-width:1100px}}.sz-col{display:flex;flex-direction:column;gap:12px;width:100%}@media(min-width:480px){.sz-col{gap:14px}}@media(min-width:768px){.sz-col{gap:16px}}.sz-row{display:flex;flex-direction:row;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;width:100%}@media(min-width:480px){.sz-row{gap:12px}}@media(min-width:768px){.sz-row{gap:16px}}.sz-card{color:var(--sz-on-surface);background:var(--sz-surface);border-radius:16px;padding:16px;box-shadow:0 4px 20px rgba(0,0,0,.08);border:1px solid color-mix(in srgb,var(--sz-primary) 12%,transparent);width:100%;display:flex;flex-direction:column;gap:12px}@media(min-width:480px){.sz-card{border-radius:20px;padding:18px;gap:14px}}@media(min-width:768px){.sz-card{border-radius:24px;padding:24px;gap:16px}}@media(min-width:1280px){.sz-card{padding:28px;gap:18px}}.sz-h1{font-size:clamp(1.4rem,5vw,2.5rem);font-weight:700;line-height:1.2;letter-spacing:-.02em;text-align:center}.sz-h2{font-size:clamp(1.05rem,3vw,1.5rem);font-weight:600;line-height:1.3}.sz-label{font-size:.875rem;font-weight:500;line-height:1.4;display:block}.sz-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 20px;border:none;border-radius:99px;font-size:.875rem;font-weight:600;cursor:pointer;transition:opacity .15s,transform .1s;user-select:none;-webkit-tap-highlight-color:transparent;white-space:nowrap;width:100%}@media(min-width:480px){.sz-btn{width:auto;padding:11px 24px;font-size:.9rem}}@media(min-width:768px){.sz-btn{padding:12px 28px}}.sz-btn:active{transform:scale(.97)}.sz-btn:disabled{opacity:.4;cursor:not-allowed;transform:none}.sz-btn-filled{background:var(--sz-primary);color:var(--sz-on-primary);box-shadow:0 4px 12px color-mix(in srgb,var(--sz-primary) 35%,transparent)}.sz-btn-filled:hover:not(:disabled){opacity:.9}.sz-input{width:100%;padding:10px 14px;border:2px solid color-mix(in srgb,var(--sz-on-surface) 13%,transparent);border-radius:12px;font-size:1rem;background:var(--sz-surface);color:var(--sz-on-surface);outline:none;transition:border-color .15s,box-shadow .15s}@media(min-width:480px){.sz-input{padding:11px 16px;border-radius:14px}}.sz-input:focus{border-color:var(--sz-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--sz-primary) 13%,transparent)}.sz-input::placeholder{opacity:.4}.sz-input:disabled{opacity:.5;cursor:not-allowed}[data-ripple]{position:relative;overflow:hidden}[data-ripple]::after{content:'';position:absolute;inset:0;background:currentColor;opacity:0;transition:opacity 200ms;pointer-events:none;border-radius:inherit}[data-ripple]:hover::after{opacity:.08}[data-ripple]:active::after{opacity:.12}::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:#cac4d0;border-radius:4px}.sz-field{display:flex;flex-direction:column;gap:6px;width:100%}.sz-contents{display:contents}[data-theme="light"]{--sz-bg:#f6f8fa;--sz-surface:#ffffff;--sz-on-surface:#1c1b1f;--sz-primary:#6750A4;--sz-on-primary:#ffffff;--sz-error:#b3261e;background:var(--sz-bg);color:var(--sz-on-surface)}html,body,.sz-card,.sz-input{transition:background-color .25s ease,color .25s ease,border-color .25s ease}kbd{display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--sz-on-surface) 8%,transparent);border:1px solid color-mix(in srgb,var(--sz-on-surface) 18%,transparent);border-bottom-width:2px;border-radius:5px;padding:1px 6px;font-family:ui-monospace,monospace;font-size:.75rem;line-height:1.6;white-space:nowrap}:root{--sz-success:#2e7d32;--sz-warning:#f57c00;--sz-on-success:#ffffff;--sz-on-warning:#ffffff}[data-theme="dark"]{--sz-success:#66bb6a;--sz-warning:#ffa726}[draggable="true"]{cursor:grab;transition:opacity .15s,box-shadow .15s,transform .15s}[draggable="true"]:active{cursor:grabbing}:root{--sz-z-overlay:1000;--sz-z-modal:1001;--sz-z-toast:1100}:where(button,a,input,select,textarea,[tabindex]):focus-visible{outline:3px solid color-mix(in srgb,var(--sz-primary) 48%,transparent);outline-offset:2px}:where(button,a,input,select,textarea,[tabindex]):focus:not(:focus-visible){outline:none}button:disabled,[aria-disabled="true"]{cursor:not-allowed}[aria-busy="true"]{cursor:progress}@supports not (color:color-mix(in srgb,red,blue)){.sz-card{border-color:rgba(103,80,164,.12)}.sz-btn-filled{box-shadow:0 4px 12px rgba(103,80,164,.35)}.sz-input{border-color:rgba(28,27,31,.20)}}@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms !important;animation-iteration-count:1 !important;transition-duration:.01ms !important;scroll-behavior:auto !important}}.border{border-width:1px}.focus\:border-violet-500:focus{border-color:#8b5cf6}.focus\:ring-1:focus{box-shadow:0 0 0 1px #8b5cf6}.focus\:ring-violet-500:focus{--tw-ring:#8b5cf6}</style>
<style>:root{--sz-primary:#6200ee;--sz-bg:#f6f8fa;--sz-surface:#ffffff;--sz-on-surface:#1c1b1f}</style>
</head>
<body>
<div id="app"><div class="sz-page">

<div class="sz-col"><h1 class="sz-h1">Visual Spork ⚡</h1><div class="sz-card" style="background:#ffffff;border-radius:16px;border:1px solid #e5e5ea"><h2 class="sz-h2">Contador</h2><span data-spork-text="count"></span><div class="sz-row"><button id="mas" class="sz-btn sz-btn-filled" data-spork-on="click:__h1($event)" style="background:#6200ee;border-radius:99px">＋</button><button id="menos" class="sz-btn sz-btn-filled" data-spork-on="click:__h2($event)">－</button><button id="reset" class="sz-btn sz-btn-filled" data-spork-on="click:__h3($event)" style="background:#999">Reset</button></div></div><div class="sz-card" style="background:#ffffff;border-radius:16px;border:1px solid #e5e5ea"><h2 class="sz-h2">Saludo</h2><label class="sz-field"><span class="sz-label">Tu nombre</span><input id="nom" data-spork-bind="nombre" class="sz-input"></label><div class="sz-contents" data-spork-if="(nombre !== &quot;&quot;)"><span data-spork-text="saludar(nombre)"></span></div></div></div>


</div></div>
<script>(function(v){var j=["**=","===","!==","...","&&=","||=","??=","=>","==","!=","<=",">=","&&","||","??","?.","++","--","+=","-=","*=","/=","%=","**","+","-","*","/","%","<",">","=","!","?",":",".",",",";","(",")","[","]","{","}"],ge={"=":1,"+=":1,"-=":1,"*=":1,"/=":1,"%=":1,"**=":1,"&&=":1,"||=":1,"??=":1},re={"??":1,"||":2,"&&":3,"==":4,"!=":4,"===":4,"!==":4,"<":5,">":5,"<=":5,">=":5,in:5,instanceof:5,"+":6,"-":6,"*":7,"/":7,"%":7,"**":8},ne={constructor:1,__proto__:1,prototype:1,eval:1,Function:1,__defineGetter__:1,__defineSetter__:1,__lookupGetter__:1,__lookupSetter__:1},Ee={push:1,pop:1,shift:1,unshift:1,splice:1,sort:1,reverse:1,fill:1,copyWithin:1,add:1,delete:1,set:1,clear:1,assign:1},Se=/^(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/,_e=/^[A-Za-z_$À-￿][\w$À-￿]*/;function m(e,t){var r=Error("Spork: "+e+" en «"+t+"»");r.sporkSyntax=!0;return r}function Pe(e){var t=[],r=0,n=e.length,i;while(r<n){var s=e[r];if(s===" "||s==="\t"||s===`
`||s==="\r"){r++;continue}if(s==="'"||s==='"'){var u=s,l="";r++;while(r<n&&e[r]!==u){if(e[r]==="\\"){r++;var o=e[r];l+=o==="n"?`
`:o==="t"?"\t":o==="r"?"\r":o==="u"?function(){var S=e.substr(r+1,4);r+=4;return String.fromCharCode(parseInt(S,16))}():o}else l+=e[r];r++}if(r>=n)throw m("cadena sin cerrar",e);r++;t.push({t:"str",v:l});continue}if(s==="`"){var p=[],f="";r++;while(r<n&&e[r]!=="`"){if(e[r]==="\\"){r++;f+=e[r]==="n"?`
`:e[r];r++;continue}if(e[r]==="$"&&e[r+1]==="{"){var h=1,y=r+2;while(y<n&&h){if(e[y]==="{")h++;else if(e[y]==="}")h--;y++}p.push(f);p.push(e.slice(r+2,y-1));f="";r=y;continue}f+=e[r++]}if(r>=n)throw m("plantilla sin cerrar",e);r++;p.push(f);t.push({t:"tpl",v:p});continue}if(s>="0"&&s<="9"||s==="."&&e[r+1]>="0"&&e[r+1]<="9"){i=Se.exec(e.slice(r));t.push({t:"num",v:Number(i[0])});r+=i[0].length;continue}i=_e.exec(e.slice(r));if(i){t.push({t:"id",v:i[0]});r+=i[0].length;continue}var w=null;for(var g=0;g<j.length;g++)if(e.substr(r,j[g].length)===j[g]){w=j[g];break}if(!w)throw m("carácter inesperado «"+s+"»",e);if(w==="?."&&e[r+2]>="0"&&e[r+2]<="9")w="?";t.push({t:"p",v:w});r+=w.length}t.push({t:"eof"});return t}function N(e){this.src=e;this.toks=Pe(e);this.i=0}var d=N.prototype;d.peek=function(e){return this.toks[Math.min(this.i+(e||0),this.toks.length-1)]};d.next=function(){return this.toks[this.i++]};d.isP=function(e,t){var r=this.peek(t);return r.t==="p"&&r.v===e};d.isId=function(e){var t=this.peek();return t.t==="id"&&t.v===e};d.eatP=function(e){if(this.isP(e)){this.i++;return!0}return!1};d.expectP=function(e){if(!this.eatP(e))throw m("se esperaba «"+e+"»",this.src)};d.expectEOF=function(){if(this.peek().t!=="eof")throw m("token inesperado",this.src)};d.parseStatements=function(e){var t=[];while(this.peek().t!=="eof"&&!(e&&this.isP(e))){if(this.eatP(";"))continue;t.push(this.parseStatement());this.eatP(";")}return{type:"Seq",body:t}};d.parseStatement=function(){if(this.isId("if")){this.next();this.expectP("(");var e=this.parseExpression();this.expectP(")");var t=this.parseStatement(),r=null;if(this.isP(";")&&this.peek(1).t==="id"&&this.peek(1).v==="else")this.next();if(this.isId("else")){this.next();r=this.parseStatement()}return{type:"If",test:e,cons:t,alt:r}}if(this.isP("{")){this.next();var n=this.parseStatements("}");this.expectP("}");return n}if(this.isId("return")){this.next();var i=this.isP(";")||this.isP("}")||this.peek().t==="eof"?null:this.parseExpression();return{type:"Return",arg:i}}return this.parseExpression()};d.parseExpression=function(){return this.parseAssignment()};d.isArrowParen=function(){var e=0,t=this.i;for(;t<this.toks.length;t++){var r=this.toks[t];if(r.t==="p"&&r.v==="(")e++;else if(r.t==="p"&&r.v===")"){e--;if(!e)break}else if(r.t==="eof")return!1}var n=this.toks[t+1];return!!n&&n.t==="p"&&n.v==="=>"};d.parseArrowBody=function(e){this.expectP("=>");if(this.isP("{")){this.next();var t=this.parseStatements("}");this.expectP("}");return{type:"Arrow",params:e,body:t,block:!0}}return{type:"Arrow",params:e,body:this.parseAssignment(),block:!1}};d.parseAssignment=function(){var e=this.peek();if(e.t==="id"&&this.isP("=>",1)&&!re[e.v]){this.next();return this.parseArrowBody([e.v])}if(e.t==="p"&&e.v==="("&&this.isArrowParen()){this.next();var t=[];while(!this.isP(")")){var r=this.next();if(r.t!=="id")throw m("parámetro inválido",this.src);t.push(r.v);if(!this.eatP(","))break}this.expectP(")");return this.parseArrowBody(t)}var n=this.parseTernary(),i=this.peek();if(i.t==="p"&&ge[i.v]){if(n.type!=="Ident"&&n.type!=="Member")throw m("asignación inválida",this.src);this.next();return{type:"Assign",op:i.v,target:n,value:this.parseAssignment()}}return n};d.parseTernary=function(){var e=this.parseBinary(1);if(this.eatP("?")){var t=this.parseAssignment();this.expectP(":");var r=this.parseAssignment();return{type:"Cond",test:e,a:t,b:r}}return e};d.parseBinary=function(e){var t=this.parseUnary();for(;;){var r=this.peek(),n=r.t==="p"||r.t==="id"&&(r.v==="in"||r.v==="instanceof")?r.v:null,i=n&&re[n];if(!i||i<e)break;this.next();var s=this.parseBinary(n==="**"?i:i+1);t=n==="&&"||n==="||"||n==="??"?{type:"Logical",op:n,l:t,r:s}:{type:"Binary",op:n,l:t,r:s}}return t};d.parseUnary=function(){var e=this.peek();if(e.t==="p"&&(e.v==="!"||e.v==="-"||e.v==="+")){this.next();return{type:"Unary",op:e.v,arg:this.parseUnary()}}if(e.t==="id"&&(e.v==="typeof"||e.v==="void")){this.next();return{type:"Unary",op:e.v,arg:this.parseUnary()}}if(e.t==="p"&&(e.v==="++"||e.v==="--")){this.next();var t=this.parseUnary();if(t.type!=="Ident"&&t.type!=="Member")throw m("operando inválido",this.src);return{type:"Update",op:e.v,prefix:!0,target:t}}var r=this.parseCallMember(),n=this.peek();if(n.t==="p"&&(n.v==="++"||n.v==="--")&&(r.type==="Ident"||r.type==="Member")){this.next();return{type:"Update",op:n.v,prefix:!1,target:r}}return r};d.parseArgs=function(){var e=[];this.expectP("(");while(!this.isP(")")){if(this.eatP("..."))e.push({type:"Spread",arg:this.parseAssignment()});else e.push(this.parseAssignment());if(!this.eatP(","))break}this.expectP(")");return e};d.parseCallMember=function(){var e=this.parsePrimary(),t=!1;for(;;)if(this.eatP(".")){var r=this.next();if(r.t!=="id")throw m("propiedad inválida",this.src);e={type:"Member",obj:e,prop:{type:"Lit",v:r.v},opt:!1}}else if(this.eatP("?.")){t=!0;if(this.isP("("))e={type:"Call",callee:e,args:this.parseArgs(),opt:!0};else if(this.eatP("[")){var n=this.parseExpression();this.expectP("]");e={type:"Member",obj:e,prop:n,opt:!0}}else{var i=this.next();if(i.t!=="id")throw m("propiedad inválida",this.src);e={type:"Member",obj:e,prop:{type:"Lit",v:i.v},opt:!0}}}else if(this.eatP("[")){var s=this.parseExpression();this.expectP("]");e={type:"Member",obj:e,prop:s,opt:!1}}else if(this.isP("("))e={type:"Call",callee:e,args:this.parseArgs(),opt:!1};else break;return t?{type:"Chain",expr:e}:e};d.parsePrimary=function(){var e=this.next();if(e.t==="num"||e.t==="str")return{type:"Lit",v:e.v};if(e.t==="tpl"){var t=e.v.map(function(o,p){return p%2?be(o):{type:"Lit",v:o}});return{type:"Tpl",parts:t}}if(e.t==="id"){if(e.v==="true")return{type:"Lit",v:!0};if(e.v==="false")return{type:"Lit",v:!1};if(e.v==="null")return{type:"Lit",v:null};if(e.v==="undefined")return{type:"Lit",v:void 0};return{type:"Ident",name:e.v}}if(e.t==="p"){if(e.v==="("){var r=this.parseExpression();this.expectP(")");return r}if(e.v==="["){var n=[];while(!this.isP("]")){if(this.eatP("..."))n.push({type:"Spread",arg:this.parseAssignment()});else n.push(this.parseAssignment());if(!this.eatP(","))break}this.expectP("]");return{type:"Arr",els:n}}if(e.v==="{"){var i=[];while(!this.isP("}")){if(this.eatP("..."))i.push({spread:this.parseAssignment()});else{var s=this.next(),u,l=null;if(s.t==="id"||s.t==="str"||s.t==="num")u=String(s.v);else if(s.t==="p"&&s.v==="["){l=this.parseExpression();this.expectP("]")}else throw m("clave de objeto inválida",this.src);if(this.eatP(":"))i.push({key:u,computed:l,value:this.parseAssignment()});else if(s.t==="id")i.push({key:u,value:{type:"Ident",name:u}});else throw m("se esperaba «:»",this.src)}if(!this.eatP(","))break}this.expectP("}");return{type:"Obj",props:i}}}throw m("token inesperado",this.src)};var G=new Map;function be(e){var t=new N(e),r=t.parseExpression();t.expectEOF();return r}function Ae(e,t){var r=(t?"S:":"E:")+e,n=G.get(r);if(n){if(n.err)throw n.err;return n.ast}try{var i=new N(e),s;if(t){s=i.parseStatements();i.expectEOF()}else{s=i.parseExpression();i.expectEOF()}G.set(r,{ast:s});return s}catch(u){G.set(r,{err:u});throw u}}var U={};function H(e){this.v=e}var M=null,I=!1;function x(e){if(typeof e==="string"&&ne[e])throw Error("Spork: acceso bloqueado a «"+e+"»");return e}var ie=new WeakMap;function se(){var e=b(),t=ie.get(e);if(!t){t=new Proxy(e,{get:function(r,n,i){if(M&&typeof n==="string")M.add(n);return Reflect.get(r,n,i)},set:function(r,n,i){R(n,i);return!0}});ie.set(e,t)}return t}function V(e,t){if(ne[e])throw Error("Spork: acceso bloqueado a «"+e+"»");for(var r=0;r<t.frames.length;r++)if(e in t.frames[r])return{v:t.frames[r][e],th:void 0};if(t.extras&&e in t.extras)return{v:t.extras[e],th:void 0};if(t.row&&e in t.row)return{v:t.row[e],th:void 0};if(e in b()){var n=se();return{v:n[e],th:n}}if(e in v)return{v:v[e],th:void 0};return{v:void 0,th:void 0,missing:!0}}function xe(e,t,r){x(e);for(var n=0;n<r.frames.length;n++)if(e in r.frames[n]){r.frames[n][e]=t;return}if(r.row&&e in r.row){r.row[e]=t;I=!0;return}if(e in b()||!(e in v)){R(e,t);return}v[e]=t}function ae(e,t,r){switch(e){case"+":return t+r;case"-":return t-r;case"*":return t*r;case"/":return t/r;case"%":return t%r;case"**":return Math.pow(t,r);case"==":return t==r;case"!=":return t!=r;case"===":return t===r;case"!==":return t!==r;case"<":return t<r;case">":return t>r;case"<=":return t<=r;case">=":return t>=r;case"in":return t in r;case"instanceof":return t instanceof r}throw Error("Spork: operador «"+e+"» no soportado")}function a(e,t){switch(e.type){case"Lit":return e.v;case"Ident":return V(e.name,t).v;case"Tpl":return e.parts.map(function(c){return c.type==="Lit"?c.v:String(a(c,t))}).join("");case"Arr":{var r=[];e.els.forEach(function(c){if(c.type==="Spread")r.push.apply(r,Array.from(a(c.arg,t)));else r.push(a(c,t))});return r}case"Obj":{var n={};e.props.forEach(function(c){if(c.spread){Object.assign(n,a(c.spread,t));return}var te=c.computed?x(String(a(c.computed,t))):x(c.key);n[te]=a(c.value,t)});return n}case"Seq":{var i;for(var s=0;s<e.body.length;s++)i=a(e.body[s],t);return i}case"If":return a(e.test,t)?a(e.cons,t):e.alt?a(e.alt,t):void 0;case"Return":throw new H(e.arg?a(e.arg,t):void 0);case"Cond":return a(e.test,t)?a(e.a,t):a(e.b,t);case"Logical":{var u=a(e.l,t);if(e.op==="&&")return u?a(e.r,t):u;if(e.op==="||")return u?u:a(e.r,t);return u!=null?u:a(e.r,t)}case"Binary":return ae(e.op,a(e.l,t),a(e.r,t));case"Unary":{if(e.op==="typeof"&&e.arg.type==="Ident"){var l=V(e.arg.name,t);return l.missing?"undefined":typeof l.v}var o=a(e.arg,t);switch(e.op){case"!":return!o;case"-":return-o;case"+":return+o;case"typeof":return typeof o;case"void":return}break}case"Chain":try{return a(e.expr,t)}catch(c){if(c===U)return;throw c}case"Member":{var p=a(e.obj,t);if(p==null){if(e.opt)throw U;throw TypeError("Spork: no se puede leer una propiedad de "+p)}return p[x(a(e.prop,t))]}case"Call":{var f,h,y;if(e.callee.type==="Member"){h=a(e.callee.obj,t);if(h==null){if(e.callee.opt)throw U;throw TypeError("Spork: no se puede llamar sobre "+h)}y=x(a(e.callee.prop,t));f=h[y]}else if(e.callee.type==="Ident"){var w=V(e.callee.name,t);f=w.v;h=w.th}else f=a(e.callee,t);if(f==null&&e.opt)throw U;if(typeof f!=="function")throw TypeError("Spork: «"+(e.callee.name||"expresión")+"» no es una función");var g=[];e.args.forEach(function(c){if(c.type==="Spread")g.push.apply(g,Array.from(a(c.arg,t)));else g.push(a(c,t))});if(y&&Ee[y])I=!0;return f.apply(h,g)}case"Arrow":return function(){var c={},te=arguments;e.params.forEach(function(q,Ve){c[q]=te[Ve]});var ke={frames:[c].concat(t.frames),extras:t.extras,row:t.row};if(!e.block)return a(e.body,ke);try{a(e.body,ke)}catch(q){if(q instanceof H)return q.v;throw q}return};case"Assign":{var S;if(e.op==="=")S=a(e.value,t);else{var A=a(e.target,t),D=e.op.slice(0,-1);if(D==="&&"){if(!A)return A;S=a(e.value,t)}else if(D==="||"){if(A)return A;S=a(e.value,t)}else if(D==="??"){if(A!=null)return A;S=a(e.value,t)}else S=ae(D,A,a(e.value,t))}return oe(e.target,S,t)}case"Update":{var ee=Number(a(e.target,t)),me=e.op==="++"?ee+1:ee-1;oe(e.target,me,t);return e.prefix?me:ee}case"Spread":throw Error("Spork: spread no permitido aquí")}throw Error("Spork: nodo «"+e.type+"» no soportado")}function oe(e,t,r){if(e.type==="Ident"){xe(e.name,t,r);return t}var n=a(e.obj,r);if(n==null)throw TypeError("Spork: no se puede asignar sobre "+n);var i=x(a(e.prop,r));if(n===se())R(i,t);else{n[i]=t;I=!0}return t}function k(e,t){t=t||{};var r={frames:[],extras:t.extras||null,row:t.row||null};I=!1;try{return a(Ae(e,!!t.stmt),r)}catch(n){if(n instanceof H)return n.v;Oe(n,e);return}finally{if(t.stmt){if(I)P=!0;L()}}}var ue=v.__state||{},O=new Map,_=Q(),C=new Set,P=!1,T=!1,B=0,F=!1,W=!!v.SPORK_DEBUG,K=!0,J=!1,E=[],z={evals:0,renders:0};function Q(){return{text:[],html:[],if_:[],style:[],attrs:[],class_:[],bind:[],for_:[],refs:[]}}function b(){return v.__state||ue}function Oe(e,t){if(W&&v.console)console.warn("[Spork]",t,e)}function R(e,t){var r=b(),n=r[e];if(Object.is(n,t))return t;r[e]=t;C.add(e);var i=O.get(e)||[];i.slice().forEach(function(s){s(t,n)});L();return t}function L(){if(B){F=!0;return}if(T)return;T=!0;queueMicrotask(function(){T=!1;Y()})}function Ce(e){if(K===!1)return e;if(typeof K==="function")return K(e);var t=document.createElement("template");t.innerHTML=e;t.content.querySelectorAll("script,iframe,object,embed,link,meta,base,style,form").forEach(function(r){r.remove()});t.content.querySelectorAll("*").forEach(function(r){Array.from(r.attributes).forEach(function(n){var i=n.name.toLowerCase(),s=n.value.replace(/[\s\u0000-\u001f]/g,"").toLowerCase();if(i.indexOf("on")===0||i==="srcdoc"||(i==="href"||i==="src"||i==="xlink:href"||i==="action"||i==="formaction")&&(s.indexOf("javascript:")===0||s.indexOf("data:text/html")===0||s.indexOf("vbscript:")===0))r.removeAttribute(n.name)})});return t.innerHTML}function Le(e){if(e.type==="checkbox")return e.checked;if(e.type==="radio")return e.checked?e.value:void 0;if(e.multiple)return Array.from(e.selectedOptions).map(function(t){return t.value});if(e.type==="number"||e.type==="range")return e.value===""?null:Number(e.value);return e.value}function Me(e,t){if(t==null)return;if(e.type==="checkbox")e.checked=!!t;else if(e.type==="radio")e.checked=String(e.value)===String(t);else if(e.multiple&&Array.isArray(t))Array.from(e.options).forEach(function(r){r.selected=t.includes(r.value)});else if(String(e.value)!==String(t))e.value=t}function X(e){var t=e&&e.closest?e.closest("[data-spork-row-managed]"):null;return t&&t.__sporkRow?t.__sporkRow:null}function fe(e,t){try{var r=JSON.parse(e),n={};Object.keys(r).forEach(function(s){n[s]=typeof r[s]==="string"?k(r[s],{row:t}):r[s]});return n}catch(s){var i=k("("+e+")",{row:t});return i&&typeof i==="object"?i:{}}}function Ie(){if(J)return;J=!0;function e(s){var u=s.target.closest?s.target.closest("[data-spork-bind]"):null;if(!u)return;var l=Le(u);if(l===void 0)return;k(u.dataset.sporkBind+" = __v",{extras:{__v:l},row:X(u),stmt:!0})}document.addEventListener("input",e);document.addEventListener("change",e);E.push(function(){document.removeEventListener("input",e);document.removeEventListener("change",e)});var t=new Set;function r(s){if(t.has(s))return;t.add(s);var u=function(l){var o=l.target;while(o&&o!==document){if(o.dataset){var p=o.dataset.sporkOn;if(p)p.split(";").forEach(function(f){var h=f.indexOf(":");if(h===-1)return;if(f.slice(0,h).trim()===s)k(f.slice(h+1).trim(),{extras:{$event:l,$element:o},row:X(o),stmt:!0})});if(s==="click"&&o.dataset.sporkOnClick)k(o.dataset.sporkOnClick,{extras:{$event:l,$element:o},row:X(o),stmt:!0})}o=o.parentElement}};document.addEventListener(s,u);E.push(function(){document.removeEventListener(s,u)})}function n(s){s.querySelectorAll("[data-spork-on]").forEach(function(u){(u.dataset.sporkOn||"").split(";").forEach(function(l){var o=l.split(":")[0].trim();if(o&&l.indexOf(":")!==-1)r(o)})});if(s.querySelector("[data-spork-on-click]"))r("click")}function i(){n(document);document.querySelectorAll("template").forEach(function(s){n(s.content)})}i();E._indexEvents=i}function Re(e,t){return{el:e,expr:t,deps:null}}function qe(e){return!e.closest("[data-spork-row-managed]")}function pe(){_=Q();function e(r,n,i){document.querySelectorAll(r).forEach(function(s){if(qe(s))_[n].push(Re(s,s.getAttribute(i)))})}e("[data-spork-text]","text","data-spork-text");e("[data-spork-html]","html","data-spork-html");e("[data-spork-if]","if_","data-spork-if");e("[data-spork-style]","style","data-spork-style");e("[data-spork-attrs]","attrs","data-spork-attrs");e("[data-spork-class]","class_","data-spork-class");e("[data-spork-bind]","bind","data-spork-bind");document.querySelectorAll("[data-spork-for-src]").forEach(function(r){_.for_.push({el:r,id:r.id,deps:null})});var t={};document.querySelectorAll("[data-spork-ref]").forEach(function(r){t[r.dataset.sporkRef]=r;_.refs.push([r,r.dataset.sporkRef])});b().$refs=t;Ie();if(E._indexEvents)E._indexEvents()}function je(e,t,r){var n=k(t,{row:r});e.textContent=n==null?"":String(n)}function Ue(e,t,r){var n=k(t,{row:r});e.innerHTML=n==null?"":Ce(String(n))}function Te(e,t,r){e.style.display=k(t,{row:r})?"":"none"}function Be(e,t,r){var n=k("("+t+")",{row:r});if(n&&typeof n==="object")Object.keys(n).forEach(function(i){e.style[i]=n[i]==null?"":String(n[i])})}function Fe(e,t,r){var n=fe(t,r);Object.keys(n).forEach(function(i){var s=n[i];if(s==null||s===!1)e.removeAttribute(i);else e.setAttribute(i,s===!0?"":String(s))})}function Ke(e,t,r){var n=fe(t,r);Object.keys(n).forEach(function(i){e.classList.toggle(i,!!n[i])})}function $e(e,t,r){var n=k(t,{row:r});Me(e,n)}var ce=[["text","data-spork-text",je],["html","data-spork-html",Ue],["if_","data-spork-if",Te],["style","data-spork-style",Be],["attrs","data-spork-attrs",Fe],["class_","data-spork-class",Ke],["bind","data-spork-bind",$e]];function ze(e,t){var r=Array.from(e.querySelectorAll(t));if(e.matches&&e.matches(t))r.unshift(e);return r}function Z(e,t){ce.forEach(function(r){ze(e,"["+r[1]+"]").forEach(function(n){z.evals++;r[2](n,n.getAttribute(r[1]),t)})})}function De(e){var t=e.el,r=document.querySelector('template[data-spork-for-template="'+e.id+'"]');if(!r)return;var n=k(t.dataset.sporkForSrc);if(!Array.isArray(n))n=[];var i=t.dataset.sporkForVar||"item",s=t.dataset.sporkForKey,u=document.createDocumentFragment();function l(p){var f={};f[i]=p;return f}if(s){var o=new Map;Array.from(t.children).forEach(function(p){if(p.dataset.sporkKey!=null)o.set(p.dataset.sporkKey,p)});n.forEach(function(p){var f=l(p),h=String(k(s,{row:f})),y=o.get(h);if(y){o.delete(h);y.__sporkRow=f;Z(y,f);u.appendChild(y)}else Array.from(r.content.cloneNode(!0).children).forEach(function(w){w.dataset.sporkRowManaged="";w.dataset.sporkKey=h;w.__sporkRow=f;Z(w,f);u.appendChild(w)})});o.forEach(function(p){p.remove()});t.appendChild(u)}else{n.forEach(function(p){var f=l(p);Array.from(r.content.cloneNode(!0).children).forEach(function(h){h.dataset.sporkRowManaged="";h.__sporkRow=f;Z(h,f);u.appendChild(h)})});t.replaceChildren(u)}}function he(e,t){var r=M,n=new Set;M=n;try{t()}finally{M=r}e.deps=n;z.evals++}function le(e,t,r){if(r||!e.deps)return!0;for(var n of t)if(e.deps.has(n))return!0;return!1}function Y(){F=!1;var e=C,t=P;C=new Set;P=!1;if(!e.size&&!t)return;z.renders++;try{_.for_.forEach(function(r){if(le(r,e,t)){he(r,function(){De(r)});if(E._indexEvents)E._indexEvents()}});ce.forEach(function(r){_[r[0]].forEach(function(n){if(le(n,e,t))he(n,function(){r[2](n.el,n.expr,null)})})})}catch(r){if(W&&v.console)console.error("[Spork] Error en render:",r)}}function de(e){B++;try{e()}finally{B--;if(!B&&F)L()}}function ve(e,t){var r=O.get(e)||[];r.push(t);O.set(e,r);return function(){O.set(e,(O.get(e)||[]).filter(function(n){return n!==t}))}}function ye(e){Object.keys(e||{}).forEach(function(t){b()[t]=e[t];C.add(t)});L()}function we(e){ye(e);return new Proxy(e||{},{get:function(t,r){return b()[r]},set:function(t,r,n){R(r,n);return!0}})}function Ne(){P=!0;L()}function Ge(e){C.add(e);L()}function He(){E.forEach(function(e){if(typeof e==="function")e()});E.length=0;J=!1;O.clear();_=Q();C=new Set;P=!1;T=!1;F=!1}v.Spork={version:"4.0",set:R,init:ye,state:we,batch:de,watch:ve,touch:Ge,refresh:Ne,destroy:He,rebuild:function(){pe();P=!0;Y()},_eval:function(e,t){return k(e,t)},_stats:z,configure:function(e){e=e||{};if("debug"in e)W=!!e.debug;if("sanitize"in e)K=e.sanitize}};v.state=we;v.batch=de;v.watch=ve;v.addEventListener("DOMContentLoaded",function(){if(v.__state)ue=v.__state;pe();P=!0;Y()})})(window);</script>
<script>
window.__state = {};
Object.defineProperty(window, "count", { configurable: true, enumerable: true, get: () => __state["count"], set: v => { Spork.set("count", v); } });
Object.defineProperty(window, "nombre", { configurable: true, enumerable: true, get: () => __state["nombre"], set: v => { Spork.set("nombre", v); } });
function saludar(nombre) {
  return (("Hola, " + nombre) + "!");
}

function __h1(event) {
  if (event && event.type === 'submit') event.preventDefault();
  let __r; try { __r = (() => { count = (count + 1); })(); } catch (__e) { console.error('[handler]', __e); throw __e; } finally { Spork.refresh(); }
  if (__r && __r.then) __r.then(Spork.refresh, Spork.refresh);
  return __r;
}
function __h2(event) {
  if (event && event.type === 'submit') event.preventDefault();
  let __r; try { __r = (() => { count = (count - 1); })(); } catch (__e) { console.error('[handler]', __e); throw __e; } finally { Spork.refresh(); }
  if (__r && __r.then) __r.then(Spork.refresh, Spork.refresh);
  return __r;
}
function __h3(event) {
  if (event && event.type === 'submit') event.preventDefault();
  let __r; try { __r = (() => { count = 0; })(); } catch (__e) { console.error('[handler]', __e); throw __e; } finally { Spork.refresh(); }
  if (__r && __r.then) __r.then(Spork.refresh, Spork.refresh);
  return __r;
}

Spork.init({ "count": (0) });
Spork.init({ "nombre": ("") });





</script>
</body>
</html>
"##.to_string();   // solo es mut si load_server{} o el backend lo reescriben
    
    let event_loop = EventLoopBuilder::<()>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new()
        .with_title("Demo Visual Spork")
        .with_inner_size(LogicalSize::new(400u32, 700u32))
        .with_resizable(true)
        .build(&event_loop).map_err(|e| wry::Error::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;

    let (fs_tx, fs_rx) = std::sync::mpsc::channel::<i8>(); // 1=toggle, -1=exit

    let exe_dir = std::env::current_exe().ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_default();
    
    
    let mut web_ctx = wry::WebContext::new(Some(exe_dir.join("webview_data")));
    let webview = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_asynchronous_custom_protocol("spork".into(), move |_id, req, responder| {
            let url_path = req.uri().path().trim_start_matches('/');
            
            if !url_path.is_empty() && url_path != "index" {
                let file_path = exe_dir.join(url_path);
                if let Ok(bytes) = std::fs::read(&file_path) {
                    let ext = file_path.extension()
                        .and_then(|e| e.to_str()).unwrap_or("");
                    let mime = match ext {
                        "wasm" => "application/wasm",
                        "js"   => "application/javascript",
                        "json" => "application/json",
                        "css"  => "text/css",
                        "png"  => "image/png",
                        "jpg" | "jpeg" => "image/jpeg",
                        _      => "application/octet-stream",
                    };
                    responder.respond(Response::builder()
                        .header(CONTENT_TYPE, mime)
                        .header("Access-Control-Allow-Origin", "*")
                        .body(std::borrow::Cow::Owned(bytes))
                        .unwrap());
                    return;
                }
            }
            responder.respond(Response::builder()
                .header(CONTENT_TYPE, "text/html; charset=utf-8")
                .header("Access-Control-Allow-Origin", "*")
                .body(std::borrow::Cow::Owned(html.as_bytes().to_vec()))
                .unwrap());
        })
        .with_initialization_script(r#"
window.__spkProxy = true;   // la página usa /proxy?url= (ver prelude_web.ts)
document.addEventListener('keydown', function(e) {
  if (e.key === 'F11') {
    e.preventDefault();
    if (window.ipc) window.ipc.postMessage(JSON.stringify({fn:'__fullscreen__',args:[],id:0}));
  }
}, true);
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    if (window.ipc) window.ipc.postMessage(JSON.stringify({fn:'__exitfullscreen__',args:[],id:0}));
  }
}, true);
"#)
        .with_permission_handler(|kind| {
            use wry::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        })
        .with_background_color((246, 248, 250, 255))
        .with_ipc_handler(move |msg| {
            let body = msg.body().to_string();
            let Ok(val) = serde_json::from_str::<serde_json::Value>(&body) else { return; };
            match val["fn"].as_str().unwrap_or("") {
                "__fullscreen__" => { let _ = fs_tx.send(1); let _ = proxy.send_event(()); }
                "__exitfullscreen__" => { let _ = fs_tx.send(-1); let _ = proxy.send_event(()); }
                
                _ => {}
            }
        })
        .with_url("spork://index/")
        .build_any(&window)?;

    let _webview = webview; // mantiene el WebView vivo

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(()) | _ => {
                use tao::window::Fullscreen;
                while let Ok(cmd) = fs_rx.try_recv() {
                    match cmd {
                        1 => {
                            if window.fullscreen().is_some() {
                                window.set_fullscreen(None);
                            } else {
                                window.set_fullscreen(Some(Fullscreen::Borderless(None)));
                            }
                        }
                        _ => { window.set_fullscreen(None); }
                    }
                }
            }
        }
    });
}
