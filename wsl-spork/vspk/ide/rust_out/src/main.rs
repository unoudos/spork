#![windows_subsystem = "windows"]
// Generado por emitter_rs.ts — Spork → Rust
// No editar manualmente.
#![allow(unused_variables, unused_mut, dead_code, unused_imports, unreachable_code, unused_assignments, non_snake_case, static_mut_refs)]

mod runtime;
mod prelude;

use runtime::*;
use prelude::*;
use std::rc::Rc;
use std::cell::RefCell;

thread_local! { static __G__STATES: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__CB_COUNT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__TOKEN: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__CALLBACKS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__PORT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__EVENTS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__VT_COUNT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__TIMERS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__RUNNING: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__CV_LOGS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__CV_MOUSE_JS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__CV_IDS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__ICON_LINE: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__WIN_COUNT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__WINS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__WIDGETS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__RAW_PAGE: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__TITLE: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__KEY_ON: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__CLOSE_ON: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__ACCENT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__THEME: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_SPORK_CSS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_SPORK_CSS_CDN: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_SPORK_JS: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_SPORK_JS_CDN: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__RAW_PATH: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__WIDTH: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__HEIGHT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G__HTV_DIR: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_WS_OVERRIDE: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_ROOT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_SHOWN: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_SKIP: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_WS_ONLY: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_BINARY: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_RUN_ON: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_RUN_SCRIPT: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_RUN_P: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_GUI: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }
thread_local! { static __G_PV_WIN: std::cell::RefCell<SporkValue> = std::cell::RefCell::new(SporkValue::Nil); }

fn find_vspk() -> SporkValue {
    let exe = if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        SporkValue::Str("vspk.exe".to_string())
    } else {
        SporkValue::Str("vspk".to_string())
    };
    let from_env = spork_env(&SporkValue::Str("VSPK_EXE".to_string()));
    if spork_truthy(&{ let __l = SporkValue::Bool(!spork_eq(&from_env, &SporkValue::Str("".to_string()))); if spork_truthy(&__l) { spork_f_exists_q(&from_env) } else { __l } }) {
        return from_env;
    }
    let beside_script = spork_path_join(&spork_path_dir(&spork_script_dir()), &exe);
    if spork_truthy(&spork_f_exists_q(&beside_script)) {
        return beside_script;
    }
    let beside_lib = spork_path_join(&spork_script_dir(), &exe);
    if spork_truthy(&spork_f_exists_q(&beside_lib)) {
        return beside_lib;
    }
    let in_path = spork_which(&exe);
    if spork_truthy(&SporkValue::Bool(!spork_eq(&in_path, &SporkValue::Str("".to_string())))) {
        return in_path;
    }
    return exe;
    SporkValue::Nil
}
fn html_escape(s: SporkValue) -> SporkValue {
    return spork_replace(&spork_replace(&spork_replace(&spork_replace(&s, &SporkValue::Str("&".to_string()), &SporkValue::Str("&amp;".to_string())), &SporkValue::Str("<".to_string()), &SporkValue::Str("&lt;".to_string())), &SporkValue::Str(">".to_string()), &SporkValue::Str("&gt;".to_string())), &SporkValue::Str("\"".to_string()), &SporkValue::Str("&quot;".to_string()));
    SporkValue::Nil
}
fn tag(__args: Vec<SporkValue>) -> SporkValue {
    let mut t = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut css_class = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
    let mut attrs = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
    let mut kids = SporkValue::Array(Rc::new(RefCell::new(__args[3..].to_vec())));
    let cls_attr = if spork_truthy(&SporkValue::Bool(!spork_eq(&css_class, &SporkValue::Str("".to_string())))) {
        SporkValue::Str(format!(" class=\"{}\"", spork_to_str(&css_class)))
    } else {
        SporkValue::Str("".to_string())
    };
    let attrs_str = spork_join(&spork_map(&spork_to_a(&attrs), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut kv = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let k = spork_index(&kv, &SporkValue::Num(0_f64));
    let v = spork_index(&kv, &SporkValue::Num(1_f64));
    if spork_truthy(&{ let __l = { let __l = SporkValue::Bool(spork_eq(&k, &SporkValue::Str("onclick".to_string()))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&k, &SporkValue::Str("oninput".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&k, &SporkValue::Str("onchange".to_string()))) } }) {
        return SporkValue::Str(format!(" {}=\"{}\"", spork_to_str(&k), spork_to_str(&spork_replace(&v, &SporkValue::Str("\"".to_string()), &SporkValue::Str("&quot;".to_string())))));
    } else {
        return SporkValue::Str(format!(" {}=\"{}\"", spork_to_str(&k), spork_to_str(&html_escape(v.clone()))));
    }
    SporkValue::Nil
})))), &SporkValue::Str("".to_string()));
    let inner = spork_join(&spork_map(&kids, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut c = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    if spork_truthy(&{ let __l = { let __l = SporkValue::Bool(spork_eq(&spork_type_of(&c), &SporkValue::Str("hash".to_string()))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&spork_type_of(&c), &SporkValue::Str("object".to_string()))) } }; if spork_truthy(&__l) { spork_prop(&c, "to_html").clone() } else { __l } }) {
        return spork_call(&spork_prop(&c, "to_html"), vec![]);
    } else {
        return SporkValue::Str(format!("{}", spork_to_str(&c)));
    }
    SporkValue::Nil
})))), &SporkValue::Str("\n".to_string()));
    let void = { let __l = { let __l = SporkValue::Bool(spork_eq(&t, &SporkValue::Str("input".to_string()))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&t, &SporkValue::Str("hr".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&t, &SporkValue::Str("br".to_string()))) } };
    if spork_truthy(&void) {
        return SporkValue::Str(format!("<{}{}{}>", spork_to_str(&t), spork_to_str(&cls_attr), spork_to_str(&attrs_str)));
    } else {
        if spork_truthy(&SporkValue::Bool(spork_eq(&inner, &SporkValue::Str("".to_string())))) {
            return SporkValue::Str(format!("<{}{}{}></{}>", spork_to_str(&t), spork_to_str(&cls_attr), spork_to_str(&attrs_str), spork_to_str(&t)));
        } else {
            return SporkValue::Str(format!("<{}{}{}>\n{}\n</{}>", spork_to_str(&t), spork_to_str(&cls_attr), spork_to_str(&attrs_str), spork_to_str(&inner), spork_to_str(&t)));
        }
    }
    SporkValue::Nil
}
fn Row(__args: Vec<SporkValue>) -> SporkValue {
    let mut kids = SporkValue::Array(Rc::new(RefCell::new(__args[0..].to_vec())));
    return tag({ let mut __sv: Vec<SporkValue> = Vec::new(); __sv.push(SporkValue::Str("div".to_string())); __sv.push(SporkValue::Str("sz-row".to_string())); __sv.push(SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new())))); __sv.extend(spork_to_vec(&kids)); __sv });
    SporkValue::Nil
}
fn Col(__args: Vec<SporkValue>) -> SporkValue {
    let mut kids = SporkValue::Array(Rc::new(RefCell::new(__args[0..].to_vec())));
    return tag({ let mut __sv: Vec<SporkValue> = Vec::new(); __sv.push(SporkValue::Str("div".to_string())); __sv.push(SporkValue::Str("sz-col sz-center".to_string())); __sv.push(SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new())))); __sv.extend(spork_to_vec(&kids)); __sv });
    SporkValue::Nil
}
fn Card(__args: Vec<SporkValue>) -> SporkValue {
    let mut kids = SporkValue::Array(Rc::new(RefCell::new(__args[0..].to_vec())));
    return tag({ let mut __sv: Vec<SporkValue> = Vec::new(); __sv.push(SporkValue::Str("div".to_string())); __sv.push(SporkValue::Str("sz-card".to_string())); __sv.push(SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new())))); __sv.extend(spork_to_vec(&kids)); __sv });
    SporkValue::Nil
}
fn Grid(__args: Vec<SporkValue>) -> SporkValue {
    let mut kids = SporkValue::Array(Rc::new(RefCell::new(__args[0..].to_vec())));
    return tag({ let mut __sv: Vec<SporkValue> = Vec::new(); __sv.push(SporkValue::Str("div".to_string())); __sv.push(SporkValue::Str("sz-grid".to_string())); __sv.push(SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new())))); __sv.extend(spork_to_vec(&kids)); __sv });
    SporkValue::Nil
}
fn Hr() -> SporkValue {
    return SporkValue::Str("<hr class=\"sz-divider\">".to_string());
    SporkValue::Nil
}
fn Spacer() -> SporkValue {
    return SporkValue::Str("<div class=\"sz-grow\"></div>".to_string());
    SporkValue::Nil
}
fn H1(c: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("h1".to_string()), SporkValue::Str("sz-h1".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn H2(c: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("h2".to_string()), SporkValue::Str("sz-h2".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn H3(c: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("h3".to_string()), SporkValue::Str("sz-h3".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn H4(c: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("h4".to_string()), SporkValue::Str("sz-h4".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn P(c: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("p".to_string()), SporkValue::Str("sz-p".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn Label(c: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("label".to_string()), SporkValue::Str("sz-label".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn Badge(c: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("span".to_string()), SporkValue::Str("sz-badge".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn Chip(__args: Vec<SporkValue>) -> SporkValue {
    let mut text = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut primary = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Bool(false) };
    let css_class = if spork_truthy(&primary) {
        SporkValue::Str("sz-chip sz-chip-primary".to_string())
    } else {
        SporkValue::Str("sz-chip".to_string())
    };
    return tag(vec![SporkValue::Str("span".to_string()), css_class.clone(), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), text.clone()]);
    SporkValue::Nil
}
fn Alert(__args: Vec<SporkValue>) -> SporkValue {
    let mut c = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut variant = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Str("".to_string()) };
    let css_class = if spork_truthy(&SporkValue::Bool(!spork_eq(&variant, &SporkValue::Str("".to_string())))) {
        SporkValue::Str(format!("sz-alert sz-alert-{}", spork_to_str(&variant)))
    } else {
        SporkValue::Str("sz-alert".to_string())
    };
    return tag(vec![SporkValue::Str("div".to_string()), css_class.clone(), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), c.clone()]);
    SporkValue::Nil
}
fn Button(__args: Vec<SporkValue>) -> SporkValue {
    let mut text = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut js = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Str("".to_string()) };
    let mut variant = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Str("filled".to_string()) };
    let mut size = if 3 < __args.len() { __args[3].clone() } else { SporkValue::Str("".to_string()) };
    let css_class = SporkValue::Str(format!("sz-btn sz-btn-{}{}", spork_to_str(&variant), spork_to_str(&if spork_truthy(&SporkValue::Bool(!spork_eq(&size, &SporkValue::Str("".to_string())))) {
        SporkValue::Str(format!(" sz-btn-{}", spork_to_str(&size)))
    } else {
        SporkValue::Str("".to_string())
    })));
    let attrs = if spork_truthy(&SporkValue::Bool(!spork_eq(&js, &SporkValue::Str("".to_string())))) {
        SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("data-ripple".to_string(), SporkValue::Str("".to_string())), ("onclick".to_string(), js.clone())]))))
    } else {
        SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("data-ripple".to_string(), SporkValue::Str("".to_string()))]))))
    };
    return tag(vec![SporkValue::Str("button".to_string()), css_class.clone(), attrs.clone(), text.clone()]);
    SporkValue::Nil
}
fn Input(__args: Vec<SporkValue>) -> SporkValue {
    let mut placeholder = if 0 < __args.len() { __args[0].clone() } else { SporkValue::Str("".to_string()) };
    let mut bind = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Nil };
    let attrs = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("type".to_string(), SporkValue::Str("text".to_string()))]))));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&placeholder, &SporkValue::Str("".to_string())))) {
        spork_index_set(&attrs, &SporkValue::Str("placeholder".to_string()), placeholder.clone());
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&bind, &SporkValue::Nil))) {
        spork_index_set(&attrs, &SporkValue::Str("data-spork-bind".to_string()), spork_prop(&bind, "name").clone());
        spork_index_set(&attrs, &SporkValue::Str("oninput".to_string()), SporkValue::Str(format!("window.__set('{}',this.value);window.__sync('{}',this.value)", spork_to_str(&spork_prop(&bind, "name")), spork_to_str(&spork_prop(&bind, "name")))).clone());
    }
    return tag(vec![SporkValue::Str("input".to_string()), SporkValue::Str("sz-input".to_string()), attrs.clone()]);
    SporkValue::Nil
}
fn Textarea(__args: Vec<SporkValue>) -> SporkValue {
    let mut placeholder = if 0 < __args.len() { __args[0].clone() } else { SporkValue::Str("".to_string()) };
    let mut rows = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Num(4_f64) };
    let mut bind = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Nil };
    let attrs = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("rows".to_string(), SporkValue::Str(format!("{}", spork_to_str(&rows))))]))));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&placeholder, &SporkValue::Str("".to_string())))) {
        spork_index_set(&attrs, &SporkValue::Str("placeholder".to_string()), placeholder.clone());
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&bind, &SporkValue::Nil))) {
        spork_index_set(&attrs, &SporkValue::Str("data-spork-bind".to_string()), spork_prop(&bind, "name").clone());
        spork_index_set(&attrs, &SporkValue::Str("oninput".to_string()), SporkValue::Str(format!("window.__set('{}',this.value);window.__sync('{}',this.value)", spork_to_str(&spork_prop(&bind, "name")), spork_to_str(&spork_prop(&bind, "name")))).clone());
    }
    return tag(vec![SporkValue::Str("textarea".to_string()), SporkValue::Str("sz-textarea".to_string()), attrs.clone()]);
    SporkValue::Nil
}
fn Checkbox(__args: Vec<SporkValue>) -> SporkValue {
    let mut label_text = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut bind = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Nil };
    let attrs = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("type".to_string(), SporkValue::Str("checkbox".to_string()))]))));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&bind, &SporkValue::Nil))) {
        spork_index_set(&attrs, &SporkValue::Str("data-spork-checked".to_string()), spork_prop(&bind, "name").clone());
        spork_index_set(&attrs, &SporkValue::Str("onchange".to_string()), SporkValue::Str(format!("window.__set('{}',this.checked);window.__sync('{}',this.checked)", spork_to_str(&spork_prop(&bind, "name")), spork_to_str(&spork_prop(&bind, "name")))).clone());
    }
    let chk = tag(vec![SporkValue::Str("input".to_string()), SporkValue::Str("".to_string()), attrs.clone()]);
    let track = SporkValue::Str("<span class=\"sz-switch-track\"><span class=\"sz-switch-thumb\"></span></span>".to_string());
    let lbl = SporkValue::Str(format!("<span class=\"sz-switch-label\">{}</span>", spork_to_str(&label_text)));
    return tag(vec![SporkValue::Str("label".to_string()), SporkValue::Str("sz-switch".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))), chk.clone(), track.clone(), lbl.clone()]);
    SporkValue::Nil
}
fn Select(__args: Vec<SporkValue>) -> SporkValue {
    let mut options = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut bind = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Nil };
    let opts = spork_join(&spork_map(&options, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut pair = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let val = spork_index(&pair, &SporkValue::Num(0_f64));
    let lbl = spork_index(&pair, &SporkValue::Num(1_f64));
    return SporkValue::Str(format!("<option value=\"{}\">{}</option>", spork_to_str(&html_escape(val.clone())), spork_to_str(&html_escape(lbl.clone()))));
    SporkValue::Nil
})))), &SporkValue::Str("\n".to_string()));
    let attrs = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new())));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&bind, &SporkValue::Nil))) {
        spork_index_set(&attrs, &SporkValue::Str("data-spork-bind".to_string()), spork_prop(&bind, "name").clone());
        spork_index_set(&attrs, &SporkValue::Str("onchange".to_string()), SporkValue::Str(format!("window.__set('{}',this.value);window.__sync('{}',this.value)", spork_to_str(&spork_prop(&bind, "name")), spork_to_str(&spork_prop(&bind, "name")))).clone());
    }
    return SporkValue::Str(format!("<select class=\"sz-select\"{}>\n{}\n</select>", spork_to_str(&spork_join(&spork_map(&spork_to_a(&attrs), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut kv = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Str(format!(" {}=\"{}\"", spork_to_str(&spork_index(&kv, &SporkValue::Num(0_f64))), spork_to_str(&spork_index(&kv, &SporkValue::Num(1_f64)))));
    SporkValue::Nil
})))), &SporkValue::Str("".to_string()))), spork_to_str(&opts)));
    SporkValue::Nil
}
fn Progress(state: SporkValue) -> SporkValue {
    let style_expr = html_escape(SporkValue::Str(format!("{{\"width\": window.__state.{} + \"%\"}}", spork_to_str(&spork_prop(&state, "name")))));
    return SporkValue::Str(format!("<div class=\"sz-progress\"><div class=\"sz-progress-bar\" data-spork-style=\"{}\"></div></div>", spork_to_str(&style_expr)));
    SporkValue::Nil
}
fn Avatar(__args: Vec<SporkValue>) -> SporkValue {
    let mut src = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut alt = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Str("".to_string()) };
    return SporkValue::Str(format!("<img class=\"sz-avatar\" src=\"{}\" alt=\"{}\">", spork_to_str(&html_escape(src.clone())), spork_to_str(&html_escape(alt.clone()))));
    SporkValue::Nil
}
fn Divider() -> SporkValue {
    return SporkValue::Str("<hr class=\"sz-divider\">".to_string());
    SporkValue::Nil
}
fn _push_sse(event: SporkValue, data: SporkValue) -> SporkValue {
    return spork_vspk_bridge_push_sse(&SporkValue::Str(format!("event: {}\ndata: {}\n\n", spork_to_str(&event), spork_to_str(&spork_to_json(&data)))));
    SporkValue::Nil
}
fn _push_state(name: SporkValue, value: SporkValue) -> SporkValue {
    spork_index_set(&__G__STATES.with(|__g| __g.borrow().clone()), &name, value.clone());
    return _push_sse(SporkValue::Str("state".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("name".to_string(), name.clone()), ("value".to_string(), value.clone())])))));
    SporkValue::Nil
}
fn state(name: SporkValue, initial: SporkValue) -> SporkValue {
    spork_index_set(&__G__STATES.with(|__g| __g.borrow().clone()), &name, initial.clone());
    let to_html = {
        let name = name.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return SporkValue::Str(format!("<span data-spork-text=\"{}\"></span>", spork_to_str(&name)));
        SporkValue::Nil
    })))
    };
    let js_get = {
        let name = name.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return SporkValue::Str(format!("window.__state.{}", spork_to_str(&name)));
        SporkValue::Nil
    })))
    };
    let js_set = {
        let name = name.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut val = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return SporkValue::Str(format!("window.__set('{}',{})", spork_to_str(&name), spork_to_str(&spork_to_json(&val))));
        SporkValue::Nil
    })))
    };
    let js_inc = {
        let name = name.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut by = if 0 < __args.len() { __args[0].clone() } else { SporkValue::Num(1_f64) };
        return SporkValue::Str(format!("window.__set('{}',window.__state.{}+{})", spork_to_str(&name), spork_to_str(&name), spork_to_str(&by)));
        SporkValue::Nil
    })))
    };
    let js_dec = {
        let name = name.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut by = if 0 < __args.len() { __args[0].clone() } else { SporkValue::Num(1_f64) };
        return SporkValue::Str(format!("window.__set('{}',window.__state.{}-{})", spork_to_str(&name), spork_to_str(&name), spork_to_str(&by)));
        SporkValue::Nil
    })))
    };
    let get = {
        let name = name.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return spork_index(&__G__STATES.with(|__g| __g.borrow().clone()), &name);
        SporkValue::Nil
    })))
    };
    let set = {
        let name = name.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut val = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _push_state(name.clone(), val.clone());
        SporkValue::Nil
    })))
    };
    let inc = {
        let set = set.clone();
        let get = get.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut by = if 0 < __args.len() { __args[0].clone() } else { SporkValue::Num(1_f64) };
        return spork_call(&set, vec![spork_add(spork_call(&get, vec![]).clone(), by.clone())]);
        SporkValue::Nil
    })))
    };
    let dec = {
        let set = set.clone();
        let get = get.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut by = if 0 < __args.len() { __args[0].clone() } else { SporkValue::Num(1_f64) };
        return spork_call(&set, vec![spork_sub(&spork_call(&get, vec![]), &by)]);
        SporkValue::Nil
    })))
    };
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("name".to_string(), name.clone()), ("to_html".to_string(), to_html.clone()), ("js_get".to_string(), js_get.clone()), ("js_set".to_string(), js_set.clone()), ("js_inc".to_string(), js_inc.clone()), ("js_dec".to_string(), js_dec.clone()), ("get".to_string(), get.clone()), ("set".to_string(), set.clone()), ("inc".to_string(), inc.clone()), ("dec".to_string(), dec.clone()), ("__str__".to_string(), {
        let to_html = to_html.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |_: Vec<SporkValue>| -> SporkValue { spork_call(&to_html, vec![]) })))
})]))));
    SporkValue::Nil
}
fn on_click(fn_cb: SporkValue) -> SporkValue {
    __G__CB_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__CB_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    let id = SporkValue::Str(format!("cb_{}_{}", spork_to_str(&__G__TOKEN.with(|__g| __g.borrow().clone())), spork_to_str(&__G__CB_COUNT.with(|__g| __g.borrow().clone()))));
    spork_index_set(&__G__CALLBACKS.with(|__g| __g.borrow().clone()), &id, fn_cb.clone());
    return SporkValue::Str(format!("fetch('http://127.0.0.1:{}/cb/{}',{{mode:'no-cors'}})", spork_to_str(&__G__PORT.with(|__g| __g.borrow().clone())), spork_to_str(&id)));
    SporkValue::Nil
}
fn on_event(name: SporkValue, fn_cb: SporkValue) -> SporkValue {
    spork_index_set(&__G__EVENTS.with(|__g| __g.borrow().clone()), &name, fn_cb.clone());
    SporkValue::Nil
}
fn _ev(name: SporkValue) -> SporkValue {
    return SporkValue::Str(format!("__{}_{}", spork_to_str(&name), spork_to_str(&__G__TOKEN.with(|__g| __g.borrow().clone()))));
    SporkValue::Nil
}
fn _post_js(name: SporkValue, body_expr: SporkValue) -> SporkValue {
    return SporkValue::Str(format!("fetch('http://127.0.0.1:{}/event/{}',{{method:'POST',mode:'no-cors',headers:{{'Content-Type':'text/plain'}},body:{}}})", spork_to_str(&__G__PORT.with(|__g| __g.borrow().clone())), spork_to_str(&name), spork_to_str(&body_expr)));
    SporkValue::Nil
}
fn on_key(fn_cb: SporkValue) -> SporkValue {
    __G__KEY_ON.with(|__g| *__g.borrow_mut() = SporkValue::Bool(true));
    return on_event(_ev(SporkValue::Str("k".to_string())), fn_cb.clone());
    SporkValue::Nil
}
fn _safe_true(f: SporkValue) -> SporkValue {
    return {
        let __rescue_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> SporkValue {
            _call0(f.clone())
        }));
        let __try_value = match __rescue_result {
            Ok(__v) => __v,
            Err(__e) => {
                let __err_msg = if let Some(s) = __e.downcast_ref::<String>() { s.clone() }
                               else if let Some(s) = __e.downcast_ref::<&str>() { s.to_string() }
                               else { "error".to_string() };
            SporkValue::Bool(true)
            }
        };
        __try_value
    };
    SporkValue::Nil
}
fn _call0(f: SporkValue) -> SporkValue {
    let h = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("f".to_string(), f.clone())]))));
    return spork_call(&spork_index(&h, &SporkValue::Str("f".to_string())), vec![]);
    SporkValue::Nil
}
fn _call1(f: SporkValue, a: SporkValue) -> SporkValue {
    let h = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("f".to_string(), f.clone())]))));
    return spork_call(&spork_index(&h, &SporkValue::Str("f".to_string())), vec![a.clone()]);
    SporkValue::Nil
}
fn on_close(fn_cb: SporkValue) -> SporkValue {
    __G__CLOSE_ON.with(|__g| *__g.borrow_mut() = SporkValue::Bool(true));
    return on_event(_ev(SporkValue::Str("c".to_string())), {
        let fn_cb = fn_cb.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut d = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let r = _safe_true(fn_cb.clone());
    if spork_truthy(&SporkValue::Bool(spork_eq(&r, &SporkValue::Bool(false)))) {
        let _ = eval_js(SporkValue::Str("__vspk.cancelClose()".to_string()));
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&r, &SporkValue::Bool(false)))) {
        return eval_js(SporkValue::Str("__vspk.confirmClose()".to_string()));
    }
    SporkValue::Nil
})))
});
    SporkValue::Nil
}
fn _dialog(kind: SporkValue, title: SporkValue, fn_cb: SporkValue) -> SporkValue {
    __G__CB_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__CB_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    let name = _ev(SporkValue::Str(format!("d{}", spork_to_str(&__G__CB_COUNT.with(|__g| __g.borrow().clone())))));
    let _ = on_event(name.clone(), {
        let fn_cb = fn_cb.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut d = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return _call1(fn_cb.clone(), spork_index(&d, &SporkValue::Str("path".to_string())));
    SporkValue::Nil
})))
});
    return eval_js(SporkValue::Str(format!("__vspk.dialog({{kind:'{}',title:{}}}).then(function(p){{{}}})", spork_to_str(&kind), spork_to_str(&spork_to_json(&title)), spork_to_str(&_post_js(name.clone(), SporkValue::Str("JSON.stringify({path:p})".to_string()))))));
    SporkValue::Nil
}
fn pick_file(title: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return _dialog(SporkValue::Str("open".to_string()), title.clone(), fn_cb.clone());
    SporkValue::Nil
}
fn save_file(title: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return _dialog(SporkValue::Str("save".to_string()), title.clone(), fn_cb.clone());
    SporkValue::Nil
}
fn pick_folder(title: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return _dialog(SporkValue::Str("folder".to_string()), title.clone(), fn_cb.clone());
    SporkValue::Nil
}
fn _modal(call: SporkValue, kind: SporkValue, fn_cb: SporkValue) -> SporkValue {
    __G__CB_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__CB_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    let name = _ev(SporkValue::Str(format!("m{}", spork_to_str(&__G__CB_COUNT.with(|__g| __g.borrow().clone())))));
    let _ = on_event(name.clone(), {
        let fn_cb = fn_cb.clone();
        let kind = kind.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut d = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    if spork_truthy(&SporkValue::Bool(!spork_eq(&fn_cb, &SporkValue::Nil))) {
        if spork_truthy(&SporkValue::Bool(spork_eq(&kind, &SporkValue::Str("message".to_string())))) {
            let _ = _call0(fn_cb.clone());
        }
        if spork_truthy(&SporkValue::Bool(spork_eq(&kind, &SporkValue::Str("confirm".to_string())))) {
            let _ = _call1(fn_cb.clone(), SporkValue::Bool(spork_eq(&spork_index(&d, &SporkValue::Str("v".to_string())), &SporkValue::Bool(true))));
        }
        if spork_truthy(&SporkValue::Bool(spork_eq(&kind, &SporkValue::Str("prompt".to_string())))) {
            return _call1(fn_cb.clone(), spork_index(&d, &SporkValue::Str("v".to_string())));
        }
    }
    SporkValue::Nil
})))
});
    return eval_js(SporkValue::Str(format!("Promise.resolve({}).then(function(v){{{}}})", spork_to_str(&call), spork_to_str(&_post_js(name.clone(), SporkValue::Str("JSON.stringify({v:v})".to_string()))))));
    SporkValue::Nil
}
fn message(text: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return _modal(SporkValue::Str(format!("alert({})", spork_to_str(&spork_to_json(&text)))), SporkValue::Str("message".to_string()), fn_cb.clone());
    SporkValue::Nil
}
fn confirm(text: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return _modal(SporkValue::Str(format!("confirm({})", spork_to_str(&spork_to_json(&text)))), SporkValue::Str("confirm".to_string()), fn_cb.clone());
    SporkValue::Nil
}
fn prompt(text: SporkValue, fn_cb: SporkValue, default_value: SporkValue) -> SporkValue {
    return _modal(SporkValue::Str(format!("prompt({},{})", spork_to_str(&spork_to_json(&text)), spork_to_str(&spork_to_json(&default_value)))), SporkValue::Str("prompt".to_string()), fn_cb.clone());
    SporkValue::Nil
}
fn _vt_ev(fn_cb: SporkValue) -> SporkValue {
    __G__CB_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__CB_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    let name = _ev(SporkValue::Str(format!("v{}", spork_to_str(&__G__CB_COUNT.with(|__g| __g.borrow().clone())))));
    let _ = on_event(name.clone(), {
        let fn_cb = fn_cb.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut d = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return _call1(fn_cb.clone(), d.clone());
    SporkValue::Nil
})))
});
    return _post_js(name.clone(), SporkValue::Str("JSON.stringify(p)".to_string()));
    SporkValue::Nil
}
fn _vt_attrs(__args: Vec<SporkValue>) -> SporkValue {
    let mut el_id = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut cfg = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
    let mut on_select = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
    let mut on_dblclick = __args.get(3).cloned().unwrap_or(SporkValue::Nil);
    let mut on_sort = __args.get(4).cloned().unwrap_or(SporkValue::Nil);
    let mut style = if 5 < __args.len() { __args[5].clone() } else { SporkValue::Str("".to_string()) };
    let attrs = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("id".to_string(), el_id.clone()), ("data-vt".to_string(), spork_to_json(&cfg))]))));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&style, &SporkValue::Str("".to_string())))) {
        spork_index_set(&attrs, &SporkValue::Str("style".to_string()), style.clone());
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&on_select, &SporkValue::Nil))) {
        spork_index_set(&attrs, &SporkValue::Str("data-on-select".to_string()), _vt_ev(on_select.clone()).clone());
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&on_dblclick, &SporkValue::Nil))) {
        spork_index_set(&attrs, &SporkValue::Str("data-on-dblclick".to_string()), _vt_ev(on_dblclick.clone()).clone());
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&on_sort, &SporkValue::Nil))) {
        spork_index_set(&attrs, &SporkValue::Str("data-on-sort".to_string()), _vt_ev(on_sort.clone()).clone());
    }
    return attrs;
    SporkValue::Nil
}
fn _vt_id(prefix: SporkValue, el_id: SporkValue) -> SporkValue {
    if spork_truthy(&SporkValue::Bool(!spork_eq(&el_id, &SporkValue::Str("".to_string())))) {
        return el_id;
    }
    __G__VT_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__VT_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    return SporkValue::Str(format!("{}{}", spork_to_str(&prefix), spork_to_str(&__G__VT_COUNT.with(|__g| __g.borrow().clone()))));
    SporkValue::Nil
}
fn Table(__args: Vec<SporkValue>) -> SporkValue {
    let mut cols = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut rows = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
    let mut on_select = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Nil };
    let mut on_dblclick = if 3 < __args.len() { __args[3].clone() } else { SporkValue::Nil };
    let mut on_sort = if 4 < __args.len() { __args[4].clone() } else { SporkValue::Nil };
    let mut sortable = if 5 < __args.len() { __args[5].clone() } else { SporkValue::Bool(true) };
    let mut multi = if 6 < __args.len() { __args[6].clone() } else { SporkValue::Bool(false) };
    let mut header = if 7 < __args.len() { __args[7].clone() } else { SporkValue::Bool(true) };
    let mut height = if 8 < __args.len() { __args[8].clone() } else { SporkValue::Str("".to_string()) };
    let mut id = if 9 < __args.len() { __args[9].clone() } else { SporkValue::Str("".to_string()) };
    let el_id = _vt_id(SporkValue::Str("vt".to_string()), id.clone());
    let cfg = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("cols".to_string(), cols.clone()), ("rows".to_string(), rows.clone()), ("sortable".to_string(), sortable.clone()), ("multi".to_string(), multi.clone()), ("striped".to_string(), SporkValue::Bool(true)), ("header".to_string(), header.clone()), ("selected".to_string(), SporkValue::Num(-spork_to_num(&SporkValue::Num(1_f64))))]))));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&height, &SporkValue::Str("".to_string())))) {
        spork_index_set(&cfg, &SporkValue::Str("height".to_string()), height.clone());
    }
    return tag(vec![SporkValue::Str("div".to_string()), SporkValue::Str("vspk-table".to_string()), _vt_attrs(vec![el_id.clone(), cfg.clone(), on_select.clone(), on_dblclick.clone(), on_sort.clone()])]);
    SporkValue::Nil
}
fn Listbox(__args: Vec<SporkValue>) -> SporkValue {
    let mut items = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut on_select = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Nil };
    let mut on_dblclick = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Nil };
    let mut height = if 3 < __args.len() { __args[3].clone() } else { SporkValue::Str("".to_string()) };
    let mut id = if 4 < __args.len() { __args[4].clone() } else { SporkValue::Str("".to_string()) };
    let rows = spork_map(&items, &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut x = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return SporkValue::Array(Rc::new(RefCell::new(vec![x.clone()])));
    SporkValue::Nil
}))));
    let el_id = _vt_id(SporkValue::Str("vt".to_string()), id.clone());
    let cfg = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("cols".to_string(), SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("".to_string())])))), ("rows".to_string(), rows.clone()), ("sortable".to_string(), SporkValue::Bool(false)), ("multi".to_string(), SporkValue::Bool(false)), ("striped".to_string(), SporkValue::Bool(false)), ("header".to_string(), SporkValue::Bool(false)), ("selected".to_string(), SporkValue::Num(-spork_to_num(&SporkValue::Num(1_f64))))]))));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&height, &SporkValue::Str("".to_string())))) {
        spork_index_set(&cfg, &SporkValue::Str("height".to_string()), height.clone());
    }
    return tag(vec![SporkValue::Str("div".to_string()), SporkValue::Str("vspk-table".to_string()), _vt_attrs(vec![el_id.clone(), cfg.clone(), on_select.clone(), on_dblclick.clone(), SporkValue::Nil])]);
    SporkValue::Nil
}
fn Tree(__args: Vec<SporkValue>) -> SporkValue {
    let mut nodes = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut on_select = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Nil };
    let mut on_dblclick = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Nil };
    let mut height = if 3 < __args.len() { __args[3].clone() } else { SporkValue::Str("".to_string()) };
    let mut id = if 4 < __args.len() { __args[4].clone() } else { SporkValue::Str("".to_string()) };
    let el_id = _vt_id(SporkValue::Str("vtree".to_string()), id.clone());
    let st = if spork_truthy(&SporkValue::Bool(!spork_eq(&height, &SporkValue::Str("".to_string())))) {
        SporkValue::Str(format!("max-height:{}", spork_to_str(&height)))
    } else {
        SporkValue::Str("".to_string())
    };
    return tag(vec![SporkValue::Str("div".to_string()), SporkValue::Str("vspk-tree".to_string()), _vt_attrs(vec![el_id.clone(), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("nodes".to_string(), nodes.clone())])))), on_select.clone(), on_dblclick.clone(), SporkValue::Nil, st.clone()])]);
    SporkValue::Nil
}
fn table_set_js(__args: Vec<SporkValue>) -> SporkValue {
    let mut el_id = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut rows = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
    let mut cols = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Nil };
    let c = if spork_truthy(&SporkValue::Bool(spork_eq(&cols, &SporkValue::Nil))) {
        SporkValue::Str("null".to_string())
    } else {
        spork_to_json(&cols)
    };
    return SporkValue::Str(format!("window.__vspk_table_set({},{},{})", spork_to_str(&spork_to_json(&el_id)), spork_to_str(&c), spork_to_str(&spork_to_json(&rows))));
    SporkValue::Nil
}
fn table_select_js(el_id: SporkValue, index: SporkValue) -> SporkValue {
    return SporkValue::Str(format!("window.__vspk_table_select({},{})", spork_to_str(&spork_to_json(&el_id)), spork_to_str(&index)));
    SporkValue::Nil
}
fn table_sort_js(__args: Vec<SporkValue>) -> SporkValue {
    let mut el_id = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut col = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
    let mut dir = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Num(1_f64) };
    return SporkValue::Str(format!("window.__vspk_table_sort({},{},{})", spork_to_str(&spork_to_json(&el_id)), spork_to_str(&col), spork_to_str(&dir)));
    SporkValue::Nil
}
fn tree_set_js(el_id: SporkValue, nodes: SporkValue) -> SporkValue {
    return SporkValue::Str(format!("window.__vspk_tree_set({},{})", spork_to_str(&spork_to_json(&el_id)), spork_to_str(&spork_to_json(&nodes))));
    SporkValue::Nil
}
fn table_set(el_id: SporkValue, rows: SporkValue) -> SporkValue {
    return eval_js(table_set_js(vec![el_id.clone(), rows.clone(), SporkValue::Nil]));
    SporkValue::Nil
}
fn table_set_cols(el_id: SporkValue, rows: SporkValue, cols: SporkValue) -> SporkValue {
    return eval_js(table_set_js(vec![el_id.clone(), rows.clone(), cols.clone()]));
    SporkValue::Nil
}
fn table_select(el_id: SporkValue, index: SporkValue) -> SporkValue {
    return eval_js(table_select_js(el_id.clone(), index.clone()));
    SporkValue::Nil
}
fn table_sort(el_id: SporkValue, col: SporkValue, dir: SporkValue) -> SporkValue {
    return eval_js(table_sort_js(vec![el_id.clone(), col.clone(), dir.clone()]));
    SporkValue::Nil
}
fn tree_set(el_id: SporkValue, nodes: SporkValue) -> SporkValue {
    return eval_js(tree_set_js(el_id.clone(), nodes.clone()));
    SporkValue::Nil
}
fn ColorPicker(bind: SporkValue) -> SporkValue {
    return tag(vec![SporkValue::Str("input".to_string()), SporkValue::Str("sz-input".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("type".to_string(), SporkValue::Str("color".to_string())), ("data-spork-bind".to_string(), spork_prop(&bind, "name")), ("oninput".to_string(), SporkValue::Str(format!("window.__set('{}',this.value);window.__sync('{}',this.value)", spork_to_str(&spork_prop(&bind, "name")), spork_to_str(&spork_prop(&bind, "name")))))]))))]);
    SporkValue::Nil
}
fn DatePicker(__args: Vec<SporkValue>) -> SporkValue {
    let mut bind = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut with_time = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Bool(false) };
    let t = if spork_truthy(&with_time) {
        SporkValue::Str("datetime-local".to_string())
    } else {
        SporkValue::Str("date".to_string())
    };
    return tag(vec![SporkValue::Str("input".to_string()), SporkValue::Str("sz-input".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("type".to_string(), t.clone()), ("data-spork-bind".to_string(), spork_prop(&bind, "name")), ("oninput".to_string(), SporkValue::Str(format!("window.__set('{}',this.value);window.__sync('{}',this.value)", spork_to_str(&spork_prop(&bind, "name")), spork_to_str(&spork_prop(&bind, "name")))))]))))]);
    SporkValue::Nil
}
fn _timer(js_fn: SporkValue, ms: SporkValue, fn_cb: SporkValue) -> SporkValue {
    __G__CB_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__CB_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    let name = _ev(SporkValue::Str(format!("t{}", spork_to_str(&__G__CB_COUNT.with(|__g| __g.borrow().clone())))));
    let _ = on_event(name.clone(), {
        let fn_cb = fn_cb.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut d = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return _call0(fn_cb.clone());
    SporkValue::Nil
})))
});
    let js = SporkValue::Str(format!("{}(function(){{{}}},{})", spork_to_str(&js_fn), spork_to_str(&_post_js(name.clone(), SporkValue::Str("'{}'".to_string()))), spork_to_str(&ms)));
    let _ = spork_push(&__G__TIMERS.with(|__g| __g.borrow().clone()), SporkValue::Str(format!("{}", spork_to_str(&js))).clone());
    if spork_truthy(&__G__RUNNING.with(|__g| __g.borrow().clone())) {
        let _ = eval_js(js.clone());
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn run_every(ms: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return _timer(SporkValue::Str("setInterval".to_string()), ms.clone(), fn_cb.clone());
    SporkValue::Nil
}
fn run_after(ms: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return _timer(SporkValue::Str("setTimeout".to_string()), ms.clone(), fn_cb.clone());
    SporkValue::Nil
}
fn set_title(t: SporkValue) -> SporkValue {
    return eval_js(SporkValue::Str(format!("__vspk.setTitle({})", spork_to_str(&spork_to_json(&t)))));
    SporkValue::Nil
}
fn notify(__args: Vec<SporkValue>) -> SporkValue {
    let mut title = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut body = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Str("".to_string()) };
    return eval_js(SporkValue::Str(format!("__vspk.notify({},{})", spork_to_str(&spork_to_json(&title)), spork_to_str(&spork_to_json(&body)))));
    SporkValue::Nil
}
fn copy_text(text: SporkValue) -> SporkValue {
    return eval_js(SporkValue::Str(format!("__vspk.clipboard.write({})", spork_to_str(&spork_to_json(&text)))));
    SporkValue::Nil
}
fn quit() -> SporkValue {
    return eval_js(SporkValue::Str("__vspk.close()".to_string()));
    SporkValue::Nil
}
fn _cv_do(id: SporkValue, op: SporkValue, args: SporkValue) -> SporkValue {
    let js = SporkValue::Str(format!("__cv({},{},{})", spork_to_str(&spork_to_json(&id)), spork_to_str(&spork_to_json(&op)), spork_to_str(&spork_to_json(&args))));
    if spork_truthy(&SporkValue::Bool(spork_eq(&op, &SporkValue::Str("clear".to_string())))) {
        spork_index_set(&__G__CV_LOGS.with(|__g| __g.borrow().clone()), &id, SporkValue::Str("".to_string()).clone());
    }
    spork_index_set(&__G__CV_LOGS.with(|__g| __g.borrow().clone()), &id, SporkValue::Str(format!("{}{};", spork_to_str(&spork_index(&__G__CV_LOGS.with(|__g| __g.borrow().clone()), &id)), spork_to_str(&js))).clone());
    if spork_truthy(&__G__RUNNING.with(|__g| __g.borrow().clone())) {
        let _ = _push_sse(SporkValue::Str("all".to_string()), js.clone());
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn _cv_on_mouse(id: SporkValue, fn_cb: SporkValue) -> SporkValue {
    __G__CB_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__CB_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    let name = _ev(SporkValue::Str(format!("m{}", spork_to_str(&__G__CB_COUNT.with(|__g| __g.borrow().clone())))));
    let _ = on_event(name.clone(), fn_cb.clone());
    let js = SporkValue::Str(format!("(function(){{var c=document.getElementById('{}');if(!c)return;function p(t,e){{if(t==='move'){{var n=Date.now();if(n-(c.__lm||0)<30)return;c.__lm=n;}}var r=c.getBoundingClientRect();{}}}['down','up','move','click'].forEach(function(t){{c.addEventListener(t==='down'?'mousedown':t==='up'?'mouseup':t==='move'?'mousemove':'click',function(e){{p(t,e)}})}})}})();", spork_to_str(&id), spork_to_str(&_post_js(name.clone(), SporkValue::Str("JSON.stringify({type:t,x:Math.round((e.clientX-r.left)*c.width/r.width),y:Math.round((e.clientY-r.top)*c.height/r.height),button:e.button})".to_string())))));
    __G__CV_MOUSE_JS.with(|__g| *__g.borrow_mut() = spork_add(__G__CV_MOUSE_JS.with(|__g| __g.borrow().clone()).clone(), js.clone()));
    if spork_truthy(&__G__RUNNING.with(|__g| __g.borrow().clone())) {
        let _ = _push_sse(SporkValue::Str("all".to_string()), js.clone());
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn canvas(id: SporkValue, w: SporkValue, h: SporkValue) -> SporkValue {
    spork_index_set(&__G__CV_LOGS.with(|__g| __g.borrow().clone()), &id, SporkValue::Str("".to_string()).clone());
    let _ = spork_push(&__G__CV_IDS.with(|__g| __g.borrow().clone()), id.clone());
    let to_html = {
        let id = id.clone();
        let w = w.clone();
        let h = h.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return SporkValue::Str(format!("<canvas id=\"{}\" width=\"{}\" height=\"{}\" style=\"width:{}px;max-width:100%;height:auto;border:1px solid rgba(128,128,128,.4);border-radius:8px;touch-action:none\"></canvas>", spork_to_str(&id), spork_to_str(&w), spork_to_str(&h), spork_to_str(&w)));
        SporkValue::Nil
    })))
    };
    let _color = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut c = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("color".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![c.clone()]))));
        SporkValue::Nil
    })))
    };
    let _line_width = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut n = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("lw".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![n.clone()]))));
        SporkValue::Nil
    })))
    };
    let _font = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut size = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("font".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![size.clone()]))));
        SporkValue::Nil
    })))
    };
    let _line = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut x1 = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        let mut y1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
        let mut x2 = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
        let mut y2 = __args.get(3).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("line".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![x1.clone(), y1.clone(), x2.clone(), y2.clone()]))));
        SporkValue::Nil
    })))
    };
    let _rect = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut x = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        let mut y = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
        let mut rw = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
        let mut rh = __args.get(3).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("rect".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![x.clone(), y.clone(), rw.clone(), rh.clone()]))));
        SporkValue::Nil
    })))
    };
    let _frame = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut x = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        let mut y = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
        let mut rw = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
        let mut rh = __args.get(3).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("frame".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![x.clone(), y.clone(), rw.clone(), rh.clone()]))));
        SporkValue::Nil
    })))
    };
    let _circle = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut x = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        let mut y = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
        let mut r = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("circle".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![x.clone(), y.clone(), r.clone()]))));
        SporkValue::Nil
    })))
    };
    let _ring = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut x = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        let mut y = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
        let mut r = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("ring".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![x.clone(), y.clone(), r.clone()]))));
        SporkValue::Nil
    })))
    };
    let _text = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut x = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        let mut y = __args.get(1).cloned().unwrap_or(SporkValue::Nil);
        let mut s = __args.get(2).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("text".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![x.clone(), y.clone(), s.clone()]))));
        SporkValue::Nil
    })))
    };
    let _poly = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut points = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("poly".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![points.clone()]))));
        SporkValue::Nil
    })))
    };
    let _clear = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return _cv_do(id.clone(), SporkValue::Str("clear".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![]))));
        SporkValue::Nil
    })))
    };
    let _draw = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut js = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _cv_do(id.clone(), SporkValue::Str("draw".to_string()), SporkValue::Array(Rc::new(RefCell::new(vec![js.clone()]))));
        SporkValue::Nil
    })))
    };
    let _on_mouse = {
        let id = id.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut fn_cb = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _cv_on_mouse(id.clone(), fn_cb.clone());
        SporkValue::Nil
    })))
    };
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("to_html".to_string(), to_html.clone()), ("color".to_string(), _color.clone()), ("line_width".to_string(), _line_width.clone()), ("font".to_string(), _font.clone()), ("line".to_string(), _line.clone()), ("rect".to_string(), _rect.clone()), ("frame".to_string(), _frame.clone()), ("circle".to_string(), _circle.clone()), ("ring".to_string(), _ring.clone()), ("text".to_string(), _text.clone()), ("poly".to_string(), _poly.clone()), ("erase".to_string(), _clear.clone()), ("draw".to_string(), _draw.clone()), ("on_mouse".to_string(), _on_mouse.clone()), ("__str__".to_string(), {
        let to_html = to_html.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |_: Vec<SporkValue>| -> SporkValue { spork_call(&to_html, vec![]) })))
})]))));
    SporkValue::Nil
}
fn _win_open(info: SporkValue) -> SporkValue {
    let p = spork_index(&info, &SporkValue::Str("proc".to_string()));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&p, &SporkValue::Bool(false)))) {
        if spork_truthy(&SporkValue::Bool(!spork_truthy(&spork_call(&spork_prop(&p, "exited"), vec![])))) {
            return SporkValue::Bool(true);
        }
    }
    let page = _page_html(spork_index(&info, &SporkValue::Str("title".to_string())), spork_join(&spork_index(&info, &SporkValue::Str("widgets".to_string())), &SporkValue::Str("\n".to_string())), SporkValue::Str(format!("eval_{}", spork_to_str(&spork_index(&info, &SporkValue::Str("id".to_string()))))), SporkValue::Bool(false), spork_index(&info, &SporkValue::Str("close_js".to_string())));
    let close_line = if spork_truthy(&spork_index(&info, &SporkValue::Str("close_on".to_string()))) {
        SporkValue::Str("on_close: confirm\n".to_string())
    } else {
        SporkValue::Str("".to_string())
    };
    let htv_path = spork_temp_file(&SporkValue::Str("vspk_".to_string()), &SporkValue::Str(".htv".to_string()));
    let _ = spork_f_write(&htv_path, &SporkValue::Str(format!("title: {}\nwidth: {}\nheight: {}\ndevtools: true\n{}{}\n{}", spork_to_str(&spork_index(&info, &SporkValue::Str("title".to_string()))), spork_to_str(&spork_index(&info, &SporkValue::Str("w".to_string()))), spork_to_str(&spork_index(&info, &SporkValue::Str("h".to_string()))), spork_to_str(&__G__ICON_LINE.with(|__g| __g.borrow().clone())), spork_to_str(&close_line), spork_to_str(&page))));
    spork_index_set(&info, &SporkValue::Str("htv".to_string()), htv_path.clone());
    spork_index_set(&info, &SporkValue::Str("proc".to_string()), {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![find_vspk(), htv_path.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
}.clone());
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn _win_eval(info: SporkValue, js: SporkValue) -> SporkValue {
    return _push_sse(SporkValue::Str(format!("eval_{}", spork_to_str(&spork_index(&info, &SporkValue::Str("id".to_string()))))), js.clone());
    SporkValue::Nil
}
fn _win_show(info: SporkValue) -> SporkValue {
    if spork_truthy(&__G__RUNNING.with(|__g| __g.borrow().clone())) {
        let _ = _win_open(info.clone());
    }
    if spork_truthy(&SporkValue::Bool(!spork_truthy(&__G__RUNNING.with(|__g| __g.borrow().clone())))) {
        spork_index_set(&info, &SporkValue::Str("want".to_string()), SporkValue::Bool(true).clone());
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn _win_on_close(info: SporkValue, fn_cb: SporkValue) -> SporkValue {
    let ev = _ev(SporkValue::Str(format!("c{}", spork_to_str(&spork_index(&info, &SporkValue::Str("id".to_string()))))));
    spork_index_set(&info, &SporkValue::Str("close_on".to_string()), SporkValue::Bool(true).clone());
    spork_index_set(&info, &SporkValue::Str("close_js".to_string()), SporkValue::Str(format!("window.addEventListener('vspk:closeRequested',function(){{{}}});", spork_to_str(&_post_js(ev.clone(), SporkValue::Str("'{}'".to_string()))))).clone());
    let _ = on_event(ev.clone(), {
        let fn_cb = fn_cb.clone();
        let info = info.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut d = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let r = _safe_true(fn_cb.clone());
    if spork_truthy(&SporkValue::Bool(spork_eq(&r, &SporkValue::Bool(false)))) {
        let _ = _win_eval(info.clone(), SporkValue::Str("__vspk.cancelClose()".to_string()));
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&r, &SporkValue::Bool(false)))) {
        return _win_eval(info.clone(), SporkValue::Str("__vspk.confirmClose()".to_string()));
    }
    SporkValue::Nil
})))
});
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn _win_add(info: SporkValue, w1: SporkValue, w2: SporkValue, w3: SporkValue, w4: SporkValue) -> SporkValue {
    let mut w: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&SporkValue::Array(Rc::new(RefCell::new(vec![w1.clone(), w2.clone(), w3.clone(), w4.clone()])))) {
        w = __spk_it;
        if spork_truthy(&SporkValue::Bool(!spork_eq(&w, &SporkValue::Str("".to_string())))) {
            let _ = spork_push(&spork_index(&info, &SporkValue::Str("widgets".to_string())), SporkValue::Str(format!("{}", spork_to_str(&w))).clone());
        }
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn window(__args: Vec<SporkValue>) -> SporkValue {
    let mut title = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut width = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Num(480_f64) };
    let mut height = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Num(360_f64) };
    __G__WIN_COUNT.with(|__g| *__g.borrow_mut() = spork_add(__G__WIN_COUNT.with(|__g| __g.borrow().clone()).clone(), SporkValue::Num(1_f64).clone()));
    let info = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("id".to_string(), SporkValue::Str(format!("w{}", spork_to_str(&__G__WIN_COUNT.with(|__g| __g.borrow().clone()))))), ("title".to_string(), title.clone()), ("w".to_string(), width.clone()), ("h".to_string(), height.clone()), ("widgets".to_string(), SporkValue::Array(Rc::new(RefCell::new(vec![])))), ("proc".to_string(), SporkValue::Bool(false)), ("htv".to_string(), SporkValue::Str("".to_string())), ("want".to_string(), SporkValue::Bool(false)), ("close_on".to_string(), SporkValue::Bool(false)), ("close_js".to_string(), SporkValue::Str("".to_string()))]))));
    let _ = spork_push(&__G__WINS.with(|__g| __g.borrow().clone()), info.clone());
    let _add = {
        let info = info.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut a = if 0 < __args.len() { __args[0].clone() } else { SporkValue::Str("".to_string()) };
        let mut b = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Str("".to_string()) };
        let mut c = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Str("".to_string()) };
        let mut d = if 3 < __args.len() { __args[3].clone() } else { SporkValue::Str("".to_string()) };
        return _win_add(info.clone(), a.clone(), b.clone(), c.clone(), d.clone());
        SporkValue::Nil
    })))
    };
    let _show = {
        let info = info.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return _win_show(info.clone());
        SporkValue::Nil
    })))
    };
    let _close = {
        let info = info.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return _win_eval(info.clone(), SporkValue::Str("__vspk.close()".to_string()));
        SporkValue::Nil
    })))
    };
    let _set_title = {
        let info = info.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut t = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _win_eval(info.clone(), SporkValue::Str(format!("__vspk.setTitle({})", spork_to_str(&spork_to_json(&t)))));
        SporkValue::Nil
    })))
    };
    let _eval_js = {
        let info = info.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut js = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _win_eval(info.clone(), js.clone());
        SporkValue::Nil
    })))
    };
    let _on_close = {
        let info = info.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        let mut fn_cb = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
        return _win_on_close(info.clone(), fn_cb.clone());
        SporkValue::Nil
    })))
    };
    let _is_open = {
        let info = info.clone();
        SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
        return _win_is_open(info.clone());
        SporkValue::Nil
    })))
    };
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("add".to_string(), _add.clone()), ("show".to_string(), _show.clone()), ("close".to_string(), _close.clone()), ("set_title".to_string(), _set_title.clone()), ("eval_js".to_string(), _eval_js.clone()), ("on_close".to_string(), _on_close.clone()), ("is_open".to_string(), _is_open.clone())]))));
    SporkValue::Nil
}
fn _win_is_open(info: SporkValue) -> SporkValue {
    let p = spork_index(&info, &SporkValue::Str("proc".to_string()));
    if spork_truthy(&SporkValue::Bool(spork_eq(&p, &SporkValue::Bool(false)))) {
        return SporkValue::Bool(false);
    }
    return SporkValue::Bool(!spork_truthy(&spork_call(&spork_prop(&p, "exited"), vec![])));
    SporkValue::Nil
}
fn MenuItem(__args: Vec<SporkValue>) -> SporkValue {
    let mut label = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut js = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Str("".to_string()) };
    let mut shortcut = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Str("".to_string()) };
    let click = spork_replace(&js, &SporkValue::Str("\"".to_string()), &SporkValue::Str("&quot;".to_string()));
    let kbd = if spork_truthy(&SporkValue::Bool(!spork_eq(&shortcut, &SporkValue::Str("".to_string())))) {
        SporkValue::Str(format!("<kbd>{}</kbd>", spork_to_str(&html_escape(shortcut.clone()))))
    } else {
        SporkValue::Str("".to_string())
    };
    return SporkValue::Str(format!("<button type=\"button\" class=\"sz-menu-item\" onclick=\"{}\" data-accel=\"{}\"><span>{}</span>{}</button>", spork_to_str(&click), spork_to_str(&html_escape(shortcut.clone())), spork_to_str(&html_escape(label.clone())), spork_to_str(&kbd)));
    SporkValue::Nil
}
fn MenuSep() -> SporkValue {
    return SporkValue::Str("<div class=\"sz-menu-sep\"></div>".to_string());
    SporkValue::Nil
}
fn Menu(__args: Vec<SporkValue>) -> SporkValue {
    let mut title = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut items = SporkValue::Array(Rc::new(RefCell::new(__args[1..].to_vec())));
    return SporkValue::Str(format!("<div class=\"sz-menu\"><button type=\"button\" class=\"sz-menu-title\">{}</button><div class=\"sz-menu-list\">{}</div></div>", spork_to_str(&html_escape(title.clone())), spork_to_str(&spork_join(&items, &SporkValue::Str("".to_string())))));
    SporkValue::Nil
}
fn MenuBar(__args: Vec<SporkValue>) -> SporkValue {
    let mut menus = SporkValue::Array(Rc::new(RefCell::new(__args[0..].to_vec())));
    return SporkValue::Str(format!("<style>.sz-menubar{{position:fixed;top:0;left:0;right:0;z-index:1000;display:flex;gap:2px;padding:3px 6px;background:var(--sz-surface,#fff);color:var(--sz-on-surface,#1d1b20);border-bottom:1px solid rgba(128,128,128,.3);font-size:14px}}.sz-menubar-space{{height:38px;width:100%;flex:none}}.sz-menu{{position:relative}}.sz-menu-title{{background:none;border:0;padding:6px 10px;border-radius:6px;color:inherit;font:inherit;cursor:pointer}}.sz-menu-title:hover,.sz-menu.sz-open>.sz-menu-title{{background:rgba(128,128,128,.18)}}.sz-menu-list{{display:none;position:absolute;top:100%;left:0;min-width:210px;padding:4px;background:var(--sz-surface,#fff);color:inherit;border:1px solid rgba(128,128,128,.35);border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.2)}}.sz-menu.sz-open>.sz-menu-list{{display:block}}.sz-menu-item{{display:flex;justify-content:space-between;gap:24px;width:100%;background:none;border:0;padding:6px 10px;border-radius:6px;color:inherit;font:inherit;cursor:pointer;text-align:left}}.sz-menu-item:hover{{background:rgba(128,128,128,.18)}}.sz-menu-item kbd{{opacity:.6;font:inherit;font-size:12px}}.sz-menu-sep{{height:1px;margin:4px 6px;background:rgba(128,128,128,.3)}}.sz-native .sz-menubar,.sz-native .sz-menubar-space{{display:none!important}}</style><div class=\"sz-menubar\">{}</div><div class=\"sz-menubar-space\"></div><script>(function(){{if(window.__menu)return;window.__menu=1;var bar=document.querySelector('.sz-menubar');function menus(){{return bar.querySelectorAll(':scope > .sz-menu')}}window.__vspk_menu_click=function(id){{var p=id.split('.');var m=menus()[+p[0]];if(m)m.querySelector('.sz-menu-list').children[+p[1]].click()}};window.__vspk_menu_ok=function(){{document.documentElement.classList.add('sz-native')}};if(bar&&window.ipc&&window.__vspk_native_menu_ok){{var ms=[];Array.prototype.forEach.call(menus(),function(m,mi){{var items=[];Array.prototype.forEach.call(m.querySelector('.sz-menu-list').children,function(c,ii){{if(c.classList.contains('sz-menu-sep'))items.push({{sep:true}});else items.push({{id:mi+'.'+ii,label:(c.querySelector('span')||c).textContent,accel:c.getAttribute('data-accel')||''}})}});ms.push({{label:m.querySelector('.sz-menu-title').textContent,items:items}})}});window.ipc.postMessage(JSON.stringify({{cmd:'setMenu',menu:ms}}))}}function closeAll(except){{document.querySelectorAll('.sz-menu.sz-open').forEach(function(m){{if(m!==except)m.classList.remove('sz-open')}})}}document.addEventListener('click',function(e){{var t=e.target.closest?e.target.closest('.sz-menu-title'):null;closeAll(t?t.parentNode:null);if(t)t.parentNode.classList.toggle('sz-open');var it=e.target.closest?e.target.closest('.sz-menu-item'):null;if(it)closeAll(null)}});document.addEventListener('mouseover',function(e){{var t=e.target.closest?e.target.closest('.sz-menu-title'):null;var o=document.querySelector('.sz-menu.sz-open');if(t&&o&&o!==t.parentNode){{closeAll(t.parentNode);t.parentNode.classList.add('sz-open')}}}});document.addEventListener('keydown',function(e){{if(e.key==='Escape'){{closeAll(null);return}}if(document.documentElement.classList.contains('sz-native')&&!/Win/.test(navigator.platform))return;var k=(e.ctrlKey?'ctrl+':'')+(e.shiftKey?'shift+':'')+(e.altKey?'alt+':'')+e.key.toLowerCase();var items=document.querySelectorAll('.sz-menu-item[data-accel]');for(var i=0;i<items.length;i++){{var a=items[i].getAttribute('data-accel');if(a&&a.toLowerCase()===k){{e.preventDefault();items[i].click();return}}}}}})}})();</script>", spork_to_str(&spork_join(&menus, &SporkValue::Str("".to_string())))));
    SporkValue::Nil
}
fn add(__args: Vec<SporkValue>) -> SporkValue {
    let mut ws = SporkValue::Array(Rc::new(RefCell::new(__args[0..].to_vec())));
    let mut w: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&ws) {
        w = __spk_it;
        let _ = spork_push(&__G__WIDGETS.with(|__g| __g.borrow().clone()), SporkValue::Str(format!("{}", spork_to_str(&w))).clone());
    }
    SporkValue::Nil
}
fn eval_js(js: SporkValue) -> SporkValue {
    return _push_sse(SporkValue::Str("eval".to_string()), js.clone());
    SporkValue::Nil
}
fn _build_html() -> SporkValue {
    if spork_truthy(&SporkValue::Bool(!spork_eq(&__G__RAW_PAGE.with(|__g| __g.borrow().clone()), &SporkValue::Str("".to_string())))) {
        return _raw_html();
    }
    return _page_html(__G__TITLE.with(|__g| __g.borrow().clone()), spork_join(&__G__WIDGETS.with(|__g| __g.borrow().clone()), &SporkValue::Str("\n".to_string())), SporkValue::Str("eval".to_string()), SporkValue::Bool(true), SporkValue::Str("".to_string()));
    SporkValue::Nil
}
fn page_file(path: SporkValue) -> SporkValue {
    __G__RAW_PATH.with(|__g| *__g.borrow_mut() = path.clone());
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn _raw_html() -> SporkValue {
    let inject = SporkValue::Str(format!("<script>
window.__vspk_emit = function(name, data) {{
  try {{ fetch('http://127.0.0.1:{}/event/__' + name + '_{}', {{method: 'POST', mode: 'no-cors', headers: {{'Content-Type': 'text/plain'}}, body: JSON.stringify(data)}}); }} catch(_) {{}}
}};
(function connectSSE() {{
  var es = new EventSource('http://127.0.0.1:{}/events');
  ['eval', 'all'].forEach(function(n) {{
    es.addEventListener(n, function(e) {{ try {{ (0, eval)(JSON.parse(e.data)); }} catch(err) {{ console.error(err); }} }});
  }});
  es.onerror = function() {{ es.close(); setTimeout(connectSSE, 1000); }};
}})();
</script>", spork_to_str(&__G__PORT.with(|__g| __g.borrow().clone())), spork_to_str(&__G__TOKEN.with(|__g| __g.borrow().clone())), spork_to_str(&__G__PORT.with(|__g| __g.borrow().clone()))));
    let i = spork_index_of(&__G__RAW_PAGE.with(|__g| __g.borrow().clone()), &SporkValue::Str("</head>".to_string()));
    if spork_truthy(&SporkValue::Bool(spork_cmp(&i, &SporkValue::Num(0_f64)) == std::cmp::Ordering::Less)) {
        return spork_add(inject.clone(), __G__RAW_PAGE.with(|__g| __g.borrow().clone()).clone());
    }
    return spork_add(spork_add(spork_substring(&__G__RAW_PAGE.with(|__g| __g.borrow().clone()), &SporkValue::Num(0_f64), Some(&i)).clone(), inject.clone()).clone(), spork_substring(&__G__RAW_PAGE.with(|__g| __g.borrow().clone()), &i, None).clone());
    SporkValue::Nil
}
fn on_app_event(name: SporkValue, fn_cb: SporkValue) -> SporkValue {
    return on_event(_ev(name.clone()), fn_cb.clone());
    SporkValue::Nil
}
fn _page_html(title: SporkValue, body_html: SporkValue, eval_ev: SporkValue, is_main: SporkValue, child_close_js: SporkValue) -> SporkValue {
    let state_json = spork_to_json(&__G__STATES.with(|__g| __g.borrow().clone()));
    let key_js = if spork_truthy(&{ let __l = __G__KEY_ON.with(|__g| __g.borrow().clone()).clone(); if spork_truthy(&__l) { is_main.clone() } else { __l } }) {
        SporkValue::Str(format!("document.addEventListener('keydown',function(e){{{}}});", spork_to_str(&_post_js(_ev(SporkValue::Str("k".to_string())), SporkValue::Str("JSON.stringify({key:e.key,code:e.code,ctrl:e.ctrlKey,shift:e.shiftKey,alt:e.altKey,meta:e.metaKey})".to_string())))))
    } else {
        SporkValue::Str("".to_string())
    };
    let main_close_js = if spork_truthy(&{ let __l = __G__CLOSE_ON.with(|__g| __g.borrow().clone()).clone(); if spork_truthy(&__l) { is_main.clone() } else { __l } }) {
        SporkValue::Str(format!("window.addEventListener('vspk:closeRequested',function(){{{}}});", spork_to_str(&_post_js(_ev(SporkValue::Str("c".to_string())), SporkValue::Str("'{}'".to_string())))))
    } else {
        SporkValue::Str("".to_string())
    };
    let close_js = spork_add(main_close_js.clone(), child_close_js.clone());
    let timers_js = if spork_truthy(&is_main) {
        spork_add(spork_join(&__G__TIMERS.with(|__g| __g.borrow().clone()), &SporkValue::Str(";".to_string())).clone(), SporkValue::Str(";".to_string()).clone())
    } else {
        SporkValue::Str("".to_string())
    };
    let cv_js = SporkValue::Str(format!("{}{}", spork_to_str(&spork_join(&spork_map(&__G__CV_IDS.with(|__g| __g.borrow().clone()), &SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut i = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return spork_index(&__G__CV_LOGS.with(|__g| __g.borrow().clone()), &i);
    SporkValue::Nil
})))), &SporkValue::Str("".to_string()))), spork_to_str(&__G__CV_MOUSE_JS.with(|__g| __g.borrow().clone()))));
    let accent_style = if spork_truthy(&SporkValue::Bool(!spork_eq(&__G__ACCENT.with(|__g| __g.borrow().clone()), &SporkValue::Str("".to_string())))) {
        SporkValue::Str(format!("<style>:root{{--sz-accent:{};}} .sz-btn-filled{{background:{};border-color:{};}}</style>", spork_to_str(&__G__ACCENT.with(|__g| __g.borrow().clone())), spork_to_str(&__G__ACCENT.with(|__g| __g.borrow().clone())), spork_to_str(&__G__ACCENT.with(|__g| __g.borrow().clone()))))
    } else {
        SporkValue::Str("".to_string())
    };
    return SporkValue::Str(format!("<!DOCTYPE html>
<html data-theme=\"{}\">
<head>
  <meta charset=\"UTF-8\">
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">
  <title>{}</title>
  <link rel=\"icon\" href=\"data:,\">
  <link rel=\"stylesheet\" href=\"{}\" onerror=\"this.onerror=null;this.href='{}'\">
  {}
</head>
<body class=\"sz-body\">

<div id=\"__app\" class=\"sz-page\">
{}
</div>

<script>
window.__state = {};
window.__win = '{}';

window.__set = function(name, value) {{
  window.__state[name] = value;
  document.querySelectorAll('[data-spork-text=\"' + name + '\"]').forEach(function(el) {{
    el.textContent = value;
  }});
  document.querySelectorAll('[data-spork-bind=\"' + name + '\"]').forEach(function(el) {{
    if (el.type === 'checkbox') el.checked = value;
    else el.value = value;
  }});
  document.querySelectorAll('[data-spork-style]').forEach(function(el) {{
    try {{ Object.assign(el.style, new Function('return (' + el.dataset.sporkStyle + ')')()) }} catch(_){{}}
  }});
  document.querySelectorAll('[data-spork-if]').forEach(function(el) {{
    try {{ el.style.display = new Function('return !!(' + el.dataset.sporkIf + ')')() ? '' : 'none' }} catch(_){{}}
  }});
  document.querySelectorAll('[data-spork-checked=\"' + name + '\"]').forEach(function(el) {{
    el.checked = !!value;
  }});
}};

// Envía a Spork el valor que el usuario escribe/elige, para que state.get() lo vea
// (los widgets enlazados solo actualizaban la página). POST simple (text/plain, no-cors).
window.__sync = function(n, v) {{
  try {{
    fetch('http://127.0.0.1:{}/event/{}', {{method: 'POST', mode: 'no-cors', headers: {{'Content-Type': 'text/plain'}}, body: JSON.stringify({{n: n, v: v, w: window.__win}})}});
  }} catch(_) {{}}
}};

window.__cv = function(id, op, a) {{
  var c = document.getElementById(id); if (!c) return;
  var x = c.getContext('2d');
  if (op === 'clear') {{ x.clearRect(0, 0, c.width, c.height); }}
  else if (op === 'color') {{ x.fillStyle = a[0]; x.strokeStyle = a[0]; }}
  else if (op === 'lw') {{ x.lineWidth = a[0]; }}
  else if (op === 'font') {{ x.font = a[0] + 'px sans-serif'; }}
  else if (op === 'line') {{ x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(a[2], a[3]); x.stroke(); }}
  else if (op === 'rect') {{ x.fillRect(a[0], a[1], a[2], a[3]); }}
  else if (op === 'frame') {{ x.strokeRect(a[0], a[1], a[2], a[3]); }}
  else if (op === 'circle') {{ x.beginPath(); x.arc(a[0], a[1], a[2], 0, 6.283185307); x.fill(); }}
  else if (op === 'ring') {{ x.beginPath(); x.arc(a[0], a[1], a[2], 0, 6.283185307); x.stroke(); }}
  else if (op === 'text') {{ x.fillText(a[2], a[0], a[1]); }}
  else if (op === 'poly') {{ var p = a[0]; x.beginPath(); x.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) x.lineTo(p[i][0], p[i][1]); x.closePath(); x.fill(); }}
  else if (op === 'draw') {{ new Function('ctx', 'canvas', a[0])(x, c); }}
}};
Object.keys(window.__state).forEach(function(k) {{ window.__set(k, window.__state[k]); }});
{}
{}
{}
{}

(function connectSSE() {{
  var es = new EventSource('http://127.0.0.1:{}/events');
  es.addEventListener('state', function(e) {{
    var d = JSON.parse(e.data);
    if (d.src && d.src === window.__win) return;
    window.__set(d.name, d.value);
  }});
  ['{}', 'all'].forEach(function(n) {{
    es.addEventListener(n, function(e) {{
      try {{ eval(JSON.parse(e.data)); }} catch(err) {{ console.error(err); }}
    }});
  }});
  es.onerror = function() {{
    es.close();
    setTimeout(connectSSE, 1000);
  }};
}})();
</script>
<script src=\"{}\" onerror=\"var s=document.createElement('script');s.src='{}';document.body.appendChild(s)\"></script>
</body>
</html>", spork_to_str(&__G__THEME.with(|__g| __g.borrow().clone())), spork_to_str(&html_escape(title.clone())), spork_to_str(&__G_SPORK_CSS.with(|__g| __g.borrow().clone())), spork_to_str(&__G_SPORK_CSS_CDN.with(|__g| __g.borrow().clone())), spork_to_str(&accent_style), spork_to_str(&body_html), spork_to_str(&state_json), spork_to_str(&eval_ev), spork_to_str(&__G__PORT.with(|__g| __g.borrow().clone())), spork_to_str(&_ev(SporkValue::Str("v".to_string()))), spork_to_str(&key_js), spork_to_str(&close_js), spork_to_str(&timers_js), spork_to_str(&cv_js), spork_to_str(&__G__PORT.with(|__g| __g.borrow().clone())), spork_to_str(&eval_ev), spork_to_str(&__G_SPORK_JS.with(|__g| __g.borrow().clone())), spork_to_str(&__G_SPORK_JS_CDN.with(|__g| __g.borrow().clone()))));
    SporkValue::Nil
}
fn App(__args: Vec<SporkValue>) -> SporkValue {
    let mut title = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let mut width = if 1 < __args.len() { __args[1].clone() } else { SporkValue::Num(1024_f64) };
    let mut height = if 2 < __args.len() { __args[2].clone() } else { SporkValue::Num(768_f64) };
    let mut theme = if 3 < __args.len() { __args[3].clone() } else { SporkValue::Str("light".to_string()) };
    let mut accent = if 4 < __args.len() { __args[4].clone() } else { SporkValue::Str("".to_string()) };
    __G__TITLE.with(|__g| *__g.borrow_mut() = title.clone());
    __G__WIDTH.with(|__g| *__g.borrow_mut() = width.clone());
    __G__HEIGHT.with(|__g| *__g.borrow_mut() = height.clone());
    __G__THEME.with(|__g| *__g.borrow_mut() = theme.clone());
    __G__ACCENT.with(|__g| *__g.borrow_mut() = accent.clone());
    __G__PORT.with(|__g| *__g.borrow_mut() = spork_add(spork_floor(&spork_mul(&spork_rand(), &SporkValue::Num(10000_f64))).clone(), SporkValue::Num(20000_f64).clone()));
    __G__TOKEN.with(|__g| *__g.borrow_mut() = spork_add(spork_add(spork_str(&spork_int(&spork_mul(&spork_rand(), &SporkValue::Num(1000000000_f64)))).clone(), spork_str(&spork_int(&spork_mul(&spork_rand(), &SporkValue::Num(1000000000_f64)))).clone()).clone(), spork_str(&spork_int(&spork_mul(&spork_rand(), &SporkValue::Num(1000000000_f64)))).clone()));
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("state".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); state(__a0, __a1) })))), ("canvas".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); let __a2 = __args.get(2).cloned().unwrap_or(SporkValue::Nil); canvas(__a0, __a1, __a2) })))), ("window".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { window(__args) })))), ("add".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { add(__args) })))), ("on_click".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); on_click(__a0) })))), ("on_event".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); on_event(__a0, __a1) })))), ("eval_js".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); eval_js(__a0) })))), ("run".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {  run() })))), ("page_file".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); page_file(__a0) })))), ("on_app_event".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); on_app_event(__a0, __a1) })))), ("on_key".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); on_key(__a0) })))), ("on_close".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); on_close(__a0) })))), ("pick_file".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); pick_file(__a0, __a1) })))), ("save_file".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); save_file(__a0, __a1) })))), ("pick_folder".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); pick_folder(__a0, __a1) })))), ("run_every".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); run_every(__a0, __a1) })))), ("run_after".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); run_after(__a0, __a1) })))), ("set_title".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); set_title(__a0) })))), ("notify".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { notify(__args) })))), ("copy_text".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); copy_text(__a0) })))), ("quit".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {  quit() })))), ("message".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); message(__a0, __a1) })))), ("confirm".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); confirm(__a0, __a1) })))), ("prompt".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); let __a2 = __args.get(2).cloned().unwrap_or(SporkValue::Nil); prompt(__a0, __a1, __a2) })))), ("table_set".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); table_set(__a0, __a1) })))), ("table_set_cols".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); let __a2 = __args.get(2).cloned().unwrap_or(SporkValue::Nil); table_set_cols(__a0, __a1, __a2) })))), ("table_select".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); table_select(__a0, __a1) })))), ("table_sort".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); let __a2 = __args.get(2).cloned().unwrap_or(SporkValue::Nil); table_sort(__a0, __a1, __a2) })))), ("tree_set".to_string(), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue { let __a0 = __args.get(0).cloned().unwrap_or(SporkValue::Nil); let __a1 = __args.get(1).cloned().unwrap_or(SporkValue::Nil); tree_set(__a0, __a1) }))))]))));
    SporkValue::Nil
}
fn _load_htv_header() -> SporkValue {
    let text = spork_replace(&__G__RAW_PAGE.with(|__g| __g.borrow().clone()), &SporkValue::Str("\r\n".to_string()), &SporkValue::Str("\n".to_string()));
    let i = spork_index_of(&text, &SporkValue::Str("\n\n".to_string()));
    if spork_truthy(&SporkValue::Bool(spork_cmp(&i, &SporkValue::Num(0_f64)) == std::cmp::Ordering::Less)) {
        return SporkValue::Bool(false);
    }
    let head = spork_substring(&text, &SporkValue::Num(0_f64), Some(&i));
    if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_index_of(&head, &SporkValue::Str("<".to_string())), &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
        return SporkValue::Bool(false);
    }
    __G__RAW_PAGE.with(|__g| *__g.borrow_mut() = spork_substring(&text, &spork_add(i.clone(), SporkValue::Num(2_f64).clone()), None));
    let mut line: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_split(&head, &SporkValue::Str("\n".to_string()))) {
        line = __spk_it;
        let c = spork_index_of(&line, &SporkValue::Str(":".to_string()));
        if spork_truthy(&SporkValue::Bool(spork_cmp(&c, &SporkValue::Num(0_f64)) == std::cmp::Ordering::Greater)) {
            let key = spork_strip(&spork_substring(&line, &SporkValue::Num(0_f64), Some(&c)));
            let val = spork_strip(&spork_substring(&line, &spork_add(c.clone(), SporkValue::Num(1_f64).clone()), None));
            if spork_truthy(&SporkValue::Bool(spork_eq(&key, &SporkValue::Str("title".to_string())))) {
                __G__TITLE.with(|__g| *__g.borrow_mut() = val.clone());
            }
            if spork_truthy(&SporkValue::Bool(spork_eq(&key, &SporkValue::Str("width".to_string())))) {
                __G__WIDTH.with(|__g| *__g.borrow_mut() = spork_int(&val));
            }
            if spork_truthy(&SporkValue::Bool(spork_eq(&key, &SporkValue::Str("height".to_string())))) {
                __G__HEIGHT.with(|__g| *__g.borrow_mut() = spork_int(&val));
            }
        }
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
}
fn run() -> SporkValue {
    let _vspk_exe = find_vspk();
    let _ = spork_vspk_bridge_start(&__G__PORT.with(|__g| __g.borrow().clone()));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&__G__RAW_PATH.with(|__g| __g.borrow().clone()), &SporkValue::Str("".to_string())))) {
        __G__RAW_PAGE.with(|__g| *__g.borrow_mut() = spork_f_read(&__G__RAW_PATH.with(|__g| __g.borrow().clone())));
        __G__HTV_DIR.with(|__g| *__g.borrow_mut() = spork_path_dir(&spork_path_abs(&__G__RAW_PATH.with(|__g| __g.borrow().clone()))));
        if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_index_of(&__G__RAW_PATH.with(|__g| __g.borrow().clone()), &SporkValue::Str(".htv".to_string())), &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
            let _ = _load_htv_header();
        }
    }
    let html = _build_html();
    let icon_names = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("icon.ico".to_string()), SporkValue::Str("icon.png".to_string()), SporkValue::Str("favicon.ico".to_string()), SporkValue::Str("favicon.png".to_string())])));
    let mut icon_path = SporkValue::Str("".to_string());
    let mut name: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&icon_names) {
        name = __spk_it;
        if spork_truthy(&SporkValue::Bool(spork_eq(&icon_path, &SporkValue::Str("".to_string())))) {
            let candidate = spork_path_join(&spork_script_dir(), &name);
            if spork_truthy(&spork_f_exists_q(&candidate)) {
                icon_path = candidate.clone();
            }
        }
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&icon_path, &SporkValue::Str("".to_string())))) {
        let from_env = spork_env(&SporkValue::Str("VSPK_DEFAULT_ICON".to_string()));
        if spork_truthy(&{ let __l = SporkValue::Bool(!spork_eq(&from_env, &SporkValue::Str("".to_string()))); if spork_truthy(&__l) { spork_f_exists_q(&from_env) } else { __l } }) {
            icon_path = from_env.clone();
        }
    }
    let mut dir: SporkValue = SporkValue::Nil;
    if spork_truthy(&SporkValue::Bool(spork_eq(&icon_path, &SporkValue::Str("".to_string())))) {
        let mut dir = spork_script_dir();
        let mut i: SporkValue = SporkValue::Nil;
        for __spk_it in spork_iter(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Num(0_f64), SporkValue::Num(1_f64), SporkValue::Num(2_f64), SporkValue::Num(3_f64), SporkValue::Num(4_f64), SporkValue::Num(5_f64), SporkValue::Num(6_f64), SporkValue::Num(7_f64)])))) {
            i = __spk_it;
            if spork_truthy(&SporkValue::Bool(spork_eq(&icon_path, &SporkValue::Str("".to_string())))) {
                let candidate = spork_path_join(&dir, &SporkValue::Str("vspk_default.ico".to_string()));
                if spork_truthy(&spork_f_exists_q(&candidate)) {
                    icon_path = candidate.clone();
                }
                dir = spork_path_dir(&dir);
            }
        }
    }
    let icon_line = if spork_truthy(&SporkValue::Bool(!spork_eq(&icon_path, &SporkValue::Str("".to_string())))) {
        SporkValue::Str(format!("icon: {}\n", spork_to_str(&icon_path)))
    } else {
        SporkValue::Str("".to_string())
    };
    let close_line = if spork_truthy(&__G__CLOSE_ON.with(|__g| __g.borrow().clone())) {
        SporkValue::Str("on_close: confirm\n".to_string())
    } else {
        SporkValue::Str("".to_string())
    };
    let htv_content = SporkValue::Str(format!("title: {}\nwidth: {}\nheight: {}\ndevtools: true\n{}{}\n{}", spork_to_str(&__G__TITLE.with(|__g| __g.borrow().clone())), spork_to_str(&__G__WIDTH.with(|__g| __g.borrow().clone())), spork_to_str(&__G__HEIGHT.with(|__g| __g.borrow().clone())), spork_to_str(&icon_line), spork_to_str(&close_line), spork_to_str(&html)));
    __G__ICON_LINE.with(|__g| *__g.borrow_mut() = SporkValue::Str(format!("{}", spork_to_str(&icon_line))));
    let mut htv_path = SporkValue::Str("".to_string());
    if spork_truthy(&SporkValue::Bool(!spork_eq(&__G__HTV_DIR.with(|__g| __g.borrow().clone()), &SporkValue::Str("".to_string())))) {
        htv_path = spork_path_join(&__G__HTV_DIR.with(|__g| __g.borrow().clone()), &SporkValue::Str(".vspk_main.htv".to_string()));
    } else {
        htv_path = spork_temp_file(&SporkValue::Str("vspk_".to_string()), &SporkValue::Str(".htv".to_string()));
    }
    let _ = spork_f_write(&htv_path, &htv_content);
    let proc = {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![_vspk_exe.clone(), htv_path.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
    __G__RUNNING.with(|__g| *__g.borrow_mut() = SporkValue::Bool(true));
    let mut info: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&__G__WINS.with(|__g| __g.borrow().clone())) {
        info = __spk_it;
        if spork_truthy(&spork_index(&info, &SporkValue::Str("want".to_string()))) {
            let _ = _win_open(info.clone());
        }
    }
    let mut src: SporkValue = SporkValue::Nil;
    while spork_truthy(&SporkValue::Bool(!spork_truthy(&spork_call(&spork_prop(&proc, "exited"), vec![])))) {
        let msg = spork_vspk_bridge_poll();
        if spork_truthy(&SporkValue::Bool(!spork_eq(&msg, &SporkValue::Nil))) {
            if spork_truthy(&SporkValue::Bool(spork_eq(&spork_prop(&msg, "kind"), &SporkValue::Str("cb".to_string())))) {
                if spork_truthy(&spork_has_key_q(&__G__CALLBACKS.with(|__g| __g.borrow().clone()), &spork_prop(&msg, "id"))) {
                    // try/rescue
                    let __rescue_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        let _ = spork_call(&spork_index(&__G__CALLBACKS.with(|__g| __g.borrow().clone()), &spork_prop(&msg, "id")), vec![]);
                    }));
                    if let Err(__e) = __rescue_result {
                        let __err_msg = if let Some(s) = __e.downcast_ref::<String>() { s.clone() }
                                       else if let Some(s) = __e.downcast_ref::<&str>() { s.to_string() }
                                       else { "error".to_string() };
                    }
                }
            } else {
                if spork_truthy(&SporkValue::Bool(spork_eq(&spork_prop(&msg, "kind"), &SporkValue::Str("event".to_string())))) {
                    let data = {
                        let __rescue_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> SporkValue {
                            spork_parse_json(&spork_prop(&msg, "body"))
                        }));
                        let __try_value = match __rescue_result {
                            Ok(__v) => __v,
                            Err(__e) => {
                                let __err_msg = if let Some(s) = __e.downcast_ref::<String>() { s.clone() }
                                               else if let Some(s) = __e.downcast_ref::<&str>() { s.to_string() }
                                               else { "error".to_string() };
                            SporkValue::Nil
                            }
                        };
                        __try_value
                    };
                    let is_value = SporkValue::Bool(spork_eq(&spork_prop(&msg, "name"), &_ev(SporkValue::Str("v".to_string()))));
                    if spork_truthy(&{ let __l = is_value.clone(); if spork_truthy(&__l) { SporkValue::Bool(!spork_eq(&data, &SporkValue::Nil)) } else { __l } }) {
                        let key = spork_str(&spork_index(&data, &SporkValue::Str("n".to_string())));
                        spork_index_set(&__G__STATES.with(|__g| __g.borrow().clone()), &key, spork_index(&data, &SporkValue::Str("v".to_string())).clone());
                        if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_len(&__G__WINS.with(|__g| __g.borrow().clone())), &SporkValue::Num(0_f64)) == std::cmp::Ordering::Greater)) {
                            let mut src = SporkValue::Str("".to_string());
                            if spork_truthy(&spork_has_key_q(&data, &SporkValue::Str("w".to_string()))) {
                                src = SporkValue::Str(format!("{}", spork_to_str(&spork_index(&data, &SporkValue::Str("w".to_string())))));
                            }
                            let _ = _push_sse(SporkValue::Str("state".to_string()), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("name".to_string(), key.clone()), ("value".to_string(), spork_index(&data, &SporkValue::Str("v".to_string()))), ("src".to_string(), src.clone())])))));
                        }
                    }
                    if spork_truthy(&{ let __l = SporkValue::Bool(!spork_truthy(&is_value)); if spork_truthy(&__l) { spork_has_key_q(&__G__EVENTS.with(|__g| __g.borrow().clone()), &spork_prop(&msg, "name")) } else { __l } }) {
                        // try/rescue
                        let __rescue_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                            let _ = spork_call(&spork_index(&__G__EVENTS.with(|__g| __g.borrow().clone()), &spork_prop(&msg, "name")), vec![data.clone()]);
                        }));
                        if let Err(__e) = __rescue_result {
                            let __err_msg = if let Some(s) = __e.downcast_ref::<String>() { s.clone() }
                                           else if let Some(s) = __e.downcast_ref::<&str>() { s.to_string() }
                                           else { "error".to_string() };
                        }
                    }
                }
            }
        }
        let _ = { spork_sleep(&SporkValue::Num(15_f64)); SporkValue::Nil };
    }
    for __spk_it in spork_iter(&__G__WINS.with(|__g| __g.borrow().clone())) {
        info = __spk_it;
        if spork_truthy(&SporkValue::Bool(spork_eq(&_win_is_open(info.clone()), &SporkValue::Bool(true)))) {
            let _ = _win_eval(info.clone(), SporkValue::Str("__vspk.close()".to_string()));
        }
    }
    let _ = { spork_sleep(&SporkValue::Num(300_f64)); SporkValue::Nil };
    for __spk_it in spork_iter(&__G__WINS.with(|__g| __g.borrow().clone())) {
        info = __spk_it;
        let hp = SporkValue::Str(format!("{}", spork_to_str(&spork_index(&info, &SporkValue::Str("htv".to_string())))));
        if spork_truthy(&SporkValue::Bool(!spork_eq(&hp, &SporkValue::Str("".to_string())))) {
            let _ = spork_f_delete(&hp);
        }
    }
    return spork_f_delete(&htv_path);
    SporkValue::Nil
}
fn workspace() -> SporkValue {
    if spork_truthy(&SporkValue::Bool(!spork_eq(&__G_WS_OVERRIDE.with(|__g| __g.borrow().clone()), &SporkValue::Str("".to_string())))) {
        return __G_WS_OVERRIDE.with(|__g| __g.borrow().clone());
    }
    return spork_path_join(&__G_ROOT.with(|__g| __g.borrow().clone()), &SporkValue::Str("workspace".to_string()));
    SporkValue::Nil
}
fn set_root(root: SporkValue, project: SporkValue) -> SporkValue {
    __G_WS_OVERRIDE.with(|__g| *__g.borrow_mut() = SporkValue::Str(format!("{}", spork_to_str(&root))));
    __G_WS_ONLY.with(|__g| *__g.borrow_mut() = SporkValue::Str(format!("{}", spork_to_str(&project))));
    SporkValue::Nil
}
fn index_path() -> SporkValue {
    return SporkValue::Str(format!("{}/index.htv", spork_to_str(&__G_ROOT.with(|__g| __g.borrow().clone()))));
    SporkValue::Nil
}
fn safe_rel(name: SporkValue) -> SporkValue {
    let n = spork_replace(&SporkValue::Str(format!("{}", spork_to_str(&name))), &SporkValue::Str("\\".to_string()), &SporkValue::Str("/".to_string()));
    if spork_truthy(&SporkValue::Bool(spork_eq(&n, &SporkValue::Str("".to_string())))) {
        return SporkValue::Bool(false);
    }
    let dots = spork_index_of(&n, &SporkValue::Str("..".to_string()));
    let colon = spork_index_of(&n, &SporkValue::Str(":".to_string()));
    if spork_truthy(&SporkValue::Bool(spork_cmp(&dots, &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
        return SporkValue::Bool(false);
    }
    if spork_truthy(&SporkValue::Bool(spork_cmp(&colon, &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
        return SporkValue::Bool(false);
    }
    if spork_truthy(&spork_starts_q(&n, &SporkValue::Str("/".to_string()))) {
        return SporkValue::Bool(false);
    }
    return n;
    SporkValue::Nil
}
fn ws_path(rel: SporkValue) -> SporkValue {
    return spork_path_join(&workspace(), &rel);
    SporkValue::Nil
}
fn spork_exe() -> SporkValue {
    let exe = if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        SporkValue::Str("spork.exe".to_string())
    } else {
        SporkValue::Str("spork".to_string())
    };
    let studio = spork_env(&SporkValue::Str("SPORK_STUDIO".to_string()));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&studio, &SporkValue::Str("".to_string())))) {
        let p = spork_path_join(&studio, &exe);
        if spork_truthy(&spork_f_exists_q(&p)) {
            return p;
        }
    }
    let found = spork_which(&exe);
    if spork_truthy(&SporkValue::Bool(!spork_eq(&found, &SporkValue::Str("".to_string())))) {
        return found;
    }
    let here = spork_path_join(&__G_ROOT.with(|__g| __g.borrow().clone()), &exe);
    if spork_truthy(&spork_f_exists_q(&here)) {
        return here;
    }
    let up = spork_path_join(&spork_path_dir(&__G_ROOT.with(|__g| __g.borrow().clone())), &exe);
    if spork_truthy(&spork_f_exists_q(&up)) {
        return up;
    }
    return exe;
    SporkValue::Nil
}
fn rel_join(rel: SporkValue, name: SporkValue) -> SporkValue {
    if spork_truthy(&SporkValue::Bool(spork_eq(&rel, &SporkValue::Str("".to_string())))) {
        return name;
    }
    return SporkValue::Str(format!("{}/{}", spork_to_str(&rel), spork_to_str(&name)));
    SporkValue::Nil
}
fn walk(rel: SporkValue, out: SporkValue) -> SporkValue {
    let dir = spork_path_join(&workspace(), &rel);
    let mut f: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_dir_list_files(&dir)) {
        f = __spk_it;
        if spork_truthy(&spork_has_key_q(&__G_SHOWN.with(|__g| __g.borrow().clone()), &spork_path_ext(&f))) {
            let _ = spork_push(&out, rel_join(rel.clone(), f.clone()).clone());
        }
    }
    let mut d: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_dir_list(&dir)) {
        d = __spk_it;
        if spork_truthy(&SporkValue::Bool(!spork_truthy(&spork_has_key_q(&__G_SKIP.with(|__g| __g.borrow().clone()), &d)))) {
            let _ = walk(rel_join(rel.clone(), d.clone()), out.clone());
        }
    }
    SporkValue::Nil
}
fn list_files() -> SporkValue {
    let _ = spork_mkdir(&workspace());
    let found = SporkValue::Array(Rc::new(RefCell::new(vec![])));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&__G_WS_ONLY.with(|__g| __g.borrow().clone()), &SporkValue::Str("".to_string())))) {
        let _ = walk(__G_WS_ONLY.with(|__g| __g.borrow().clone()), found.clone());
    } else {
        let _ = walk(SporkValue::Str("".to_string()), found.clone());
    }
    let ordered = spork_sort(&found);
    let by_proj = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new())));
    let names = SporkValue::Array(Rc::new(RefCell::new(vec![])));
    let mut r: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&ordered) {
        r = __spk_it;
        let i = spork_index_of(&r, &SporkValue::Str("/".to_string()));
        if spork_truthy(&SporkValue::Bool(spork_cmp(&i, &SporkValue::Num(0_f64)) == std::cmp::Ordering::Greater)) {
            let p = spork_substring(&r, &SporkValue::Num(0_f64), Some(&i));
            if spork_truthy(&SporkValue::Bool(!spork_truthy(&spork_has_key_q(&by_proj, &p)))) {
                spork_index_set(&by_proj, &p, SporkValue::Array(Rc::new(RefCell::new(vec![]))).clone());
                let _ = spork_push(&names, p.clone());
            }
            let _ = spork_push(&spork_index(&by_proj, &p), r.clone());
        }
    }
    let projects = SporkValue::Array(Rc::new(RefCell::new(vec![])));
    let mut p: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_sort(&names)) {
        p = __spk_it;
        let _ = spork_push(&projects, SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("name".to_string(), p.clone()), ("files".to_string(), spork_index(&by_proj, &p))])))).clone());
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("projects".to_string(), projects.clone())]))));
    SporkValue::Nil
}
fn read_one(name: SporkValue) -> SporkValue {
    let rel = safe_rel(name.clone());
    if spork_truthy(&SporkValue::Bool(spork_eq(&rel, &SporkValue::Bool(false)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Ruta no válida".to_string()))]))));
    }
    let p = ws_path(rel.clone());
    if spork_truthy(&SporkValue::Bool(!spork_truthy(&spork_f_exists_q(&p)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str(format!("No encontrado: {}", spork_to_str(&rel))))]))));
    }
    if spork_truthy(&spork_has_key_q(&__G_BINARY.with(|__g| __g.borrow().clone()), &spork_path_ext(&p))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str(format!("Binario: {}", spork_to_str(&rel))))]))));
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("name".to_string(), rel.clone()), ("content".to_string(), spork_f_read(&p))]))));
    SporkValue::Nil
}
fn save_one(name: SporkValue, content: SporkValue) -> SporkValue {
    let rel = safe_rel(name.clone());
    if spork_truthy(&SporkValue::Bool(spork_eq(&rel, &SporkValue::Bool(false)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Ruta no válida".to_string()))]))));
    }
    let p = ws_path(rel.clone());
    let _ = spork_mkdir(&spork_path_dir(&p));
    let data = SporkValue::Str(format!("{}", spork_to_str(&content)));
    let _ = spork_f_write(&p, &data);
    if spork_truthy(&SporkValue::Bool(!spork_truthy(&spork_f_exists_q(&p)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), spork_add(SporkValue::Str("No se pudo escribir ".to_string()).clone(), p.clone()))]))));
    }
    if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_f_read(&p), &data))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), spork_add(SporkValue::Str("El archivo en disco no coincide tras guardar: ".to_string()).clone(), p.clone()))]))));
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    SporkValue::Nil
}
fn new_project(name: SporkValue, kind: SporkValue) -> SporkValue {
    let rel = safe_rel(name.clone());
    if spork_truthy(&SporkValue::Bool(spork_eq(&rel, &SporkValue::Bool(false)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Nombre no válido".to_string()))]))));
    }
    let slash = spork_index_of(&rel, &SporkValue::Str("/".to_string()));
    if spork_truthy(&SporkValue::Bool(spork_cmp(&slash, &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Nombre no válido".to_string()))]))));
    }
    let main_file = if spork_truthy(&SporkValue::Bool(spork_eq(&kind, &SporkValue::Str("visual".to_string())))) {
        SporkValue::Str("app.spk".to_string())
    } else {
        SporkValue::Str("main.spk".to_string())
    };
    let initial = if spork_truthy(&SporkValue::Bool(spork_eq(&kind, &SporkValue::Str("visual".to_string())))) {
        SporkValue::Str(format!("import \"gui\"\n\napp \"{}\" {{\n  page Home \"/\" {{\n    h1 \"{}\"\n  }}\n}}\n", spork_to_str(&rel), spork_to_str(&rel)))
    } else {
        SporkValue::Str(format!("print(\"Hola desde {}\")\n", spork_to_str(&rel)))
    };
    let _ = spork_mkdir(&ws_path(rel.clone()));
    let _ = spork_f_write(&spork_path_join(&ws_path(rel.clone()), &main_file), &initial);
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true)), ("mainFile".to_string(), SporkValue::Str(format!("{}/{}", spork_to_str(&rel), spork_to_str(&main_file)))), ("projectName".to_string(), rel.clone())]))));
    SporkValue::Nil
}
fn quote_arg(a: SporkValue) -> SporkValue {
    let q = SporkValue::Str("\"".to_string());
    let t = SporkValue::Str(format!("{}", spork_to_str(&a)));
    if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_index_of(&t, &SporkValue::Str(" ".to_string())), &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
        return spork_add(spork_add(q.clone(), t.clone()).clone(), q.clone());
    }
    return t;
    SporkValue::Nil
}
fn quote_all(args: SporkValue) -> SporkValue {
    let mut line = SporkValue::Str("".to_string());
    let mut a: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&args) {
        a = __spk_it;
        if spork_truthy(&SporkValue::Bool(!spork_eq(&line, &SporkValue::Str("".to_string())))) {
            line = spork_add(line.clone(), SporkValue::Str(" ".to_string()).clone());
        }
        line = spork_add(line.clone(), quote_arg(a.clone()).clone());
    }
    return line;
    SporkValue::Nil
}
fn spork_cmd() -> SporkValue {
    let exe = if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        SporkValue::Str("spork.exe".to_string())
    } else {
        SporkValue::Str("spork".to_string())
    };
    if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_which(&exe), &SporkValue::Str("".to_string())))) {
        return SporkValue::Str("spork".to_string());
    }
    return spork_exe();
    SporkValue::Nil
}
fn spork_line(args: SporkValue) -> SporkValue {
    return spork_add(spork_add(quote_arg(spork_cmd()).clone(), SporkValue::Str(" ".to_string()).clone()).clone(), quote_all(args.clone()).clone());
    SporkValue::Nil
}
fn hidden_cmd(script: SporkValue) -> SporkValue {
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_which(&SporkValue::Str("conhost.exe".to_string())), &SporkValue::Str("".to_string())))) {
            return SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("conhost.exe".to_string()), SporkValue::Str("--headless".to_string()), SporkValue::Str("cmd".to_string()), SporkValue::Str("/c".to_string()), script.clone()])));
        }
        let vbs = spork_temp_file(&SporkValue::Str("spk_hid_".to_string()), &SporkValue::Str(".vbs".to_string()));
        let _ = spork_f_write(&vbs, &spork_add(spork_add(SporkValue::Str("CreateObject(\"WScript.Shell\").Run \"cmd /c \"\"".to_string()).clone(), script.clone()).clone(), SporkValue::Str("\"\"\", 0, True\r\n".to_string()).clone()));
        return SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("wscript".to_string()), SporkValue::Str("//B".to_string()), SporkValue::Str("//Nologo".to_string()), vbs.clone()])));
    }
    return SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("sh".to_string()), script.clone()])));
    SporkValue::Nil
}
fn make_script(cwd: SporkValue, line: SporkValue, redirect: SporkValue) -> SporkValue {
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        let bat = spork_temp_file(&SporkValue::Str("spk_run_".to_string()), &SporkValue::Str(".bat".to_string()));
        if spork_truthy(&SporkValue::Bool(spork_eq(&redirect, &SporkValue::Str("".to_string())))) {
            let _ = spork_f_write(&bat, &spork_add(spork_add(spork_add(spork_add(spork_add(spork_add(SporkValue::Str("@echo off\ncd /d \"".to_string()).clone(), cwd.clone()).clone(), SporkValue::Str("\"\necho ^> ".to_string()).clone()).clone(), line.clone()).clone(), SporkValue::Str("\n".to_string()).clone()).clone(), line.clone()).clone(), SporkValue::Str("\necho.\necho [spork termino - codigo %errorlevel%]\npause\n".to_string()).clone()));
        } else {
            let _ = spork_f_write(&bat, &spork_add(spork_add(spork_add(spork_add(spork_add(SporkValue::Str("@echo off\nchcp 65001 >nul\ncd /d \"".to_string()).clone(), cwd.clone()).clone(), SporkValue::Str("\"\n".to_string()).clone()).clone(), line.clone()).clone(), redirect.clone()).clone(), SporkValue::Str("\n".to_string()).clone()));
        }
        return bat;
    }
    let sh = spork_temp_file(&SporkValue::Str("spk_run_".to_string()), &SporkValue::Str(".sh".to_string()));
    let _ = spork_f_write(&sh, &spork_add(spork_add(spork_add(spork_add(spork_add(SporkValue::Str("#!/bin/sh\ncd \"".to_string()).clone(), cwd.clone()).clone(), SporkValue::Str("\"\n".to_string()).clone()).clone(), line.clone()).clone(), redirect.clone()).clone(), SporkValue::Str("\n".to_string()).clone()));
    return sh;
    SporkValue::Nil
}
fn is_visual(src: SporkValue) -> SporkValue {
    let VIS = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("web".to_string()), SporkValue::Str("gui".to_string()), SporkValue::Str("vspk".to_string()), SporkValue::Str("pixi".to_string()), SporkValue::Str("q5".to_string()), SporkValue::Str("three".to_string()), SporkValue::Str("three2".to_string()), SporkValue::Str("turtle".to_string()), SporkValue::Str("plot".to_string()), SporkValue::Str("graphics".to_string()), SporkValue::Str("canvas".to_string())])));
    let mut v = SporkValue::Bool(false);
    let mut ln: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_split(&spork_replace(&src, &SporkValue::Str("\r".to_string()), &SporkValue::Str("".to_string())), &SporkValue::Str("\n".to_string()))) {
        ln = __spk_it;
        let t = spork_strip(&ln);
        if spork_truthy(&{ let __l = SporkValue::Bool(spork_cmp(&spork_len(&t), &SporkValue::Num(0_f64)) == std::cmp::Ordering::Greater); if spork_truthy(&__l) { SporkValue::Bool(!spork_eq(&spork_index_of(&t, &SporkValue::Str("#".to_string())), &SporkValue::Num(0_f64))) } else { __l } }) {
            if spork_truthy(&SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("import ".to_string())), &SporkValue::Num(0_f64)))) {
                let names = spork_split(&spork_replace(&spork_replace(&spork_substring(&t, &SporkValue::Num(7_f64), None), &SporkValue::Str("\"".to_string()), &SporkValue::Str("".to_string())), &SporkValue::Str(";".to_string()), &SporkValue::Str(",".to_string())), &SporkValue::Str(",".to_string()));
                let mut nm: SporkValue = SporkValue::Nil;
                for __spk_it in spork_iter(&names) {
                    nm = __spk_it;
                    let w = spork_strip(&SporkValue::Str(format!("{}", spork_to_str(&nm))));
                    let mut k: SporkValue = SporkValue::Nil;
                    for __spk_it in spork_iter(&VIS) {
                        k = __spk_it;
                        if spork_truthy(&SporkValue::Bool(spork_eq(&w, &k))) {
                            v = SporkValue::Bool(true);
                        }
                    }
                }
            }
            if spork_truthy(&{ let __l = { let __l = SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("app \"".to_string())), &SporkValue::Num(0_f64))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("page ".to_string())), &SporkValue::Num(0_f64))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("component ".to_string())), &SporkValue::Num(0_f64))) } }) {
                v = SporkValue::Bool(true);
            }
        }
    }
    return v;
    SporkValue::Nil
}
fn stop_run() -> SporkValue {
    if spork_truthy(&{ let __l = { let __l = __G_RUN_ON.with(|__g| __g.borrow().clone()).clone(); if spork_truthy(&__l) { SporkValue::Bool(!spork_eq(&__G_RUN_SCRIPT.with(|__g| __g.borrow().clone()), &SporkValue::Str("".to_string()))) } else { __l } }; if spork_truthy(&__l) { SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string()))) } else { __l } }) {
        let base = spork_path_base(&__G_RUN_SCRIPT.with(|__g| __g.borrow().clone()));
        let ps = spork_add(spork_add(SporkValue::Str("Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*".to_string()).clone(), base.clone()).clone(), SporkValue::Str("*' } | ForEach-Object { taskkill /F /T /PID $_.ProcessId }".to_string()).clone());
        let p = {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("powershell".to_string()), SporkValue::Str("-NoProfile".to_string()), SporkValue::Str("-WindowStyle".to_string()), SporkValue::Str("Hidden".to_string()), SporkValue::Str("-Command".to_string()), ps.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
        let _ = spork_call(&spork_prop(&p, "wait"), vec![]);
    }
    __G_RUN_ON.with(|__g| *__g.borrow_mut() = SporkValue::Bool(false));
    __G_RUN_SCRIPT.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    SporkValue::Nil
}
fn run_log(a: SporkValue) -> SporkValue {
    let path = SporkValue::Str(format!("{}", spork_to_str(&spork_index(&a, &SporkValue::Str("path".to_string())))));
    if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_index_of(&path, &SporkValue::Str("spk_runlog_".to_string())), &SporkValue::Num(0_f64)) == std::cmp::Ordering::Less)) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("ruta no válida".to_string()))]))));
    }
    let mut done = SporkValue::Bool(true);
    if spork_truthy(&__G_RUN_ON.with(|__g| __g.borrow().clone())) {
        done = spork_call(&spork_prop(&__G_RUN_P.with(|__g| __g.borrow().clone()), "exited"), vec![]);
    }
    let txt = spork_f_read(&path);
    let pos = spork_int(&spork_index(&a, &SporkValue::Str("pos".to_string())));
    let mut chunk = SporkValue::Str("".to_string());
    if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_len(&txt), &pos) == std::cmp::Ordering::Greater)) {
        chunk = spork_substring(&txt, &pos, None);
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true)), ("text".to_string(), chunk.clone()), ("pos".to_string(), spork_len(&txt)), ("done".to_string(), done.clone())]))));
    SporkValue::Nil
}
fn run_ext(p: SporkValue) -> SporkValue {
    let mut e = SporkValue::Str(format!("{}", spork_to_str(&spork_path_ext(&p))));
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_index_of(&e, &SporkValue::Str(".".to_string())), &SporkValue::Num(0_f64)))) {
        e = spork_substring(&e, &SporkValue::Num(1_f64), None);
    }
    return e;
    SporkValue::Nil
}
fn find_cargo_dir(cwd: SporkValue) -> SporkValue {
    let mut d = cwd.clone();
    let mut n = SporkValue::Num(0_f64);
    while spork_truthy(&SporkValue::Bool(spork_cmp(&n, &SporkValue::Num(4_f64)) == std::cmp::Ordering::Less)) {
        if spork_truthy(&spork_f_exists_q(&spork_path_join(&d, &SporkValue::Str("Cargo.toml".to_string())))) {
            return d;
        }
        let up = spork_path_dir(&d);
        if spork_truthy(&{ let __l = SporkValue::Bool(spork_eq(&up, &d)); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&up, &SporkValue::Str("".to_string()))) } }) {
            return SporkValue::Str("".to_string());
        }
        d = up.clone();
        n = spork_add(n.clone(), SporkValue::Num(1_f64).clone());
    }
    return SporkValue::Str("".to_string());
    SporkValue::Nil
}
fn uv_deps(path: SporkValue) -> SporkValue {
    let mut deps = SporkValue::Str("".to_string());
    let mut rest: SporkValue = SporkValue::Nil;
    let mut ln: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_split(&spork_replace(&spork_f_read(&path), &SporkValue::Str("\r".to_string()), &SporkValue::Str("".to_string())), &SporkValue::Str("\n".to_string()))) {
        ln = __spk_it;
        let t = spork_strip(&ln);
        let mut rest = SporkValue::Str("".to_string());
        if spork_truthy(&SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("#uv:".to_string())), &SporkValue::Num(0_f64)))) {
            rest = spork_substring(&t, &SporkValue::Num(4_f64), None);
        }
        if spork_truthy(&SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("# uv:".to_string())), &SporkValue::Num(0_f64)))) {
            rest = spork_substring(&t, &SporkValue::Num(5_f64), None);
        }
        if spork_truthy(&SporkValue::Bool(!spork_eq(&rest, &SporkValue::Str("".to_string())))) {
            let mut d: SporkValue = SporkValue::Nil;
            for __spk_it in spork_iter(&spork_split(&spork_replace(&rest, &SporkValue::Str(",".to_string()), &SporkValue::Str(" ".to_string())), &SporkValue::Str(" ".to_string()))) {
                d = __spk_it;
                let x = spork_strip(&SporkValue::Str(format!("{}", spork_to_str(&d))));
                if spork_truthy(&SporkValue::Bool(!spork_eq(&x, &SporkValue::Str("".to_string())))) {
                    deps = spork_add(spork_add(spork_add(deps.clone(), SporkValue::Str(" --with \"".to_string()).clone()).clone(), x.clone()).clone(), SporkValue::Str("\"".to_string()).clone());
                }
            }
        }
    }
    return deps;
    SporkValue::Nil
}
fn is_gui_py(src: SporkValue) -> SporkValue {
    let GUI = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("tkinter".to_string()), SporkValue::Str("customtkinter".to_string()), SporkValue::Str("PyQt5".to_string()), SporkValue::Str("PyQt6".to_string()), SporkValue::Str("PySide2".to_string()), SporkValue::Str("PySide6".to_string()), SporkValue::Str("pygame".to_string()), SporkValue::Str("cv2".to_string()), SporkValue::Str("wx".to_string()), SporkValue::Str("kivy".to_string()), SporkValue::Str("pyglet".to_string()), SporkValue::Str("arcade".to_string()), SporkValue::Str("flet".to_string()), SporkValue::Str("dearpygui".to_string()), SporkValue::Str("turtle".to_string()), SporkValue::Str("matplotlib".to_string()), SporkValue::Str("clr".to_string())])));
    let mut gui = SporkValue::Bool(false);
    let mut needs_input = SporkValue::Bool(false);
    let mut mods: SporkValue = SporkValue::Nil;
    let mut ln: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&spork_split(&spork_replace(&src, &SporkValue::Str("\r".to_string()), &SporkValue::Str("".to_string())), &SporkValue::Str("\n".to_string()))) {
        ln = __spk_it;
        let t = spork_strip(&ln);
        if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_index_of(&t, &SporkValue::Str("#".to_string())), &SporkValue::Num(0_f64)))) {
            if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_index_of(&t, &SporkValue::Str("input(".to_string())), &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
                needs_input = SporkValue::Bool(true);
            }
            let mut mods = SporkValue::Str("".to_string());
            if spork_truthy(&SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("import ".to_string())), &SporkValue::Num(0_f64)))) {
                mods = spork_substring(&t, &SporkValue::Num(7_f64), None);
            }
            if spork_truthy(&SporkValue::Bool(spork_eq(&spork_index_of(&t, &SporkValue::Str("from ".to_string())), &SporkValue::Num(0_f64)))) {
                mods = spork_substring(&t, &SporkValue::Num(5_f64), None);
            }
            if spork_truthy(&SporkValue::Bool(!spork_eq(&mods, &SporkValue::Str("".to_string())))) {
                let mut m: SporkValue = SporkValue::Nil;
                for __spk_it in spork_iter(&spork_split(&spork_replace(&mods, &SporkValue::Str(",".to_string()), &SporkValue::Str(" ".to_string())), &SporkValue::Str(" ".to_string()))) {
                    m = __spk_it;
                    let w = spork_index(&spork_split(&spork_strip(&SporkValue::Str(format!("{}", spork_to_str(&m)))), &SporkValue::Str(".".to_string())), &SporkValue::Num(0_f64));
                    let mut g: SporkValue = SporkValue::Nil;
                    for __spk_it in spork_iter(&GUI) {
                        g = __spk_it;
                        if spork_truthy(&SporkValue::Bool(spork_eq(&w, &g))) {
                            gui = SporkValue::Bool(true);
                        }
                    }
                }
            }
        }
    }
    return { let __l = gui.clone(); if spork_truthy(&__l) { SporkValue::Bool(!spork_truthy(&needs_input)) } else { __l } };
    SporkValue::Nil
}
fn other_run_line(srcabs: SporkValue, cwd: SporkValue) -> SporkValue {
    let ext = run_ext(srcabs.clone());
    let name = spork_path_base(&srcabs);
    let stem = spork_path_stem(&srcabs);
    let win = SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())));
    let mut tmpexe = spork_temp_file(&SporkValue::Str("spk_x_".to_string()), &SporkValue::Str("".to_string()));
    if spork_truthy(&win) {
        tmpexe = spork_temp_file(&SporkValue::Str("spk_x_".to_string()), &SporkValue::Str(".exe".to_string()));
    }
    if spork_truthy(&{ let __l = { let __l = { let __l = SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("ts".to_string()))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("mts".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("js".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("mjs".to_string()))) } }) {
        if spork_truthy(&spork_f_exists_q(&spork_path_join(&cwd, &spork_add(stem.clone(), SporkValue::Str(".spk".to_string()).clone())))) {
            return spork_line(SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("run".to_string()), spork_add(stem.clone(), SporkValue::Str(".spk".to_string()).clone())]))));
        }
        if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_which(&SporkValue::Str("bun".to_string())), &SporkValue::Str("".to_string())))) {
            return spork_add(SporkValue::Str("bun run ".to_string()).clone(), quote_arg(name.clone()).clone());
        }
        if spork_truthy(&{ let __l = SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("js".to_string()))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("mjs".to_string()))) } }) {
            return spork_add(SporkValue::Str("node ".to_string()).clone(), quote_arg(name.clone()).clone());
        }
        return SporkValue::Str("echo No encuentro bun en el PATH (hace falta para ejecutar .ts)".to_string());
    }
    let mut ub: SporkValue = SporkValue::Nil;
    if spork_truthy(&{ let __l = SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("py".to_string()))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("pyw".to_string()))) } }) {
        let mut ub = SporkValue::Str("PYTHONUNBUFFERED=1 ".to_string());
        if spork_truthy(&win) {
            ub = SporkValue::Str("set PYTHONUNBUFFERED=1&& ".to_string());
        }
        let deps = uv_deps(srcabs.clone());
        if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_which(&SporkValue::Str("uv".to_string())), &SporkValue::Str("".to_string())))) {
            return spork_add(spork_add(spork_add(spork_add(ub.clone(), SporkValue::Str("uv run".to_string()).clone()).clone(), deps.clone()).clone(), SporkValue::Str(" ".to_string()).clone()).clone(), quote_arg(name.clone()).clone());
        }
        if spork_truthy(&SporkValue::Bool(!spork_eq(&deps, &SporkValue::Str("".to_string())))) {
            return SporkValue::Str("echo Este script declara dependencias con #uv: y no encuentro uv en el PATH (https://docs.astral.sh/uv)".to_string());
        }
        if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_which(&SporkValue::Str("python".to_string())), &SporkValue::Str("".to_string())))) {
            return spork_add(spork_add(ub.clone(), SporkValue::Str("python ".to_string()).clone()).clone(), quote_arg(name.clone()).clone());
        }
        if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_which(&SporkValue::Str("py".to_string())), &SporkValue::Str("".to_string())))) {
            return spork_add(spork_add(ub.clone(), SporkValue::Str("py ".to_string()).clone()).clone(), quote_arg(name.clone()).clone());
        }
        return spork_add(spork_add(ub.clone(), SporkValue::Str("python3 ".to_string()).clone()).clone(), quote_arg(name.clone()).clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("rs".to_string())))) {
        let cd = find_cargo_dir(cwd.clone());
        if spork_truthy(&SporkValue::Bool(!spork_eq(&cd, &SporkValue::Str("".to_string())))) {
            if spork_truthy(&win) {
                return spork_add(spork_add(SporkValue::Str("cd /d ".to_string()).clone(), quote_arg(spork_replace(&cd, &SporkValue::Str("/".to_string()), &SporkValue::Str("\\".to_string()))).clone()).clone(), SporkValue::Str(" && cargo run".to_string()).clone());
            }
            return spork_add(spork_add(SporkValue::Str("cd ".to_string()).clone(), quote_arg(cd.clone()).clone()).clone(), SporkValue::Str(" && cargo run".to_string()).clone());
        }
        return spork_add(spork_add(spork_add(spork_add(spork_add(SporkValue::Str("rustc ".to_string()).clone(), quote_arg(name.clone()).clone()).clone(), SporkValue::Str(" -o ".to_string()).clone()).clone(), quote_arg(tmpexe.clone()).clone()).clone(), SporkValue::Str(" && ".to_string()).clone()).clone(), quote_arg(tmpexe.clone()).clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("kts".to_string())))) {
        return spork_add(SporkValue::Str("kotlin ".to_string()).clone(), quote_arg(name.clone()).clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("kt".to_string())))) {
        let jar = spork_temp_file(&SporkValue::Str("spk_x_".to_string()), &SporkValue::Str(".jar".to_string()));
        return spork_add(spork_add(spork_add(spork_add(spork_add(SporkValue::Str("kotlinc ".to_string()).clone(), quote_arg(name.clone()).clone()).clone(), SporkValue::Str(" -include-runtime -d ".to_string()).clone()).clone(), quote_arg(jar.clone()).clone()).clone(), SporkValue::Str(" && java -jar ".to_string()).clone()).clone(), quote_arg(jar.clone()).clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("go".to_string())))) {
        return spork_add(SporkValue::Str("go run ".to_string()).clone(), quote_arg(name.clone()).clone());
    }
    if spork_truthy(&{ let __l = SporkValue::Bool(spork_eq(&ext, &SporkValue::Str("sh".to_string()))); if spork_truthy(&__l) { SporkValue::Bool(!spork_truthy(&win)) } else { __l } }) {
        return spork_add(SporkValue::Str("sh ".to_string()).clone(), quote_arg(name.clone()).clone());
    }
    return SporkValue::Str("".to_string());
    SporkValue::Nil
}
fn run_spork(args0: SporkValue) -> SporkValue {
    let mut args = args0.clone();
    let mut h: SporkValue = SporkValue::Nil;
    if spork_truthy(&{ let __l = { let __l = SporkValue::Bool(spork_cmp(&spork_len(&args), &SporkValue::Num(4_f64)) != std::cmp::Ordering::Less); if spork_truthy(&__l) { SporkValue::Bool(spork_eq(&SporkValue::Str(format!("{}", spork_to_str(&spork_index(&args, &SporkValue::Num(0_f64))))), &SporkValue::Str("build".to_string()))) } else { __l } }; if spork_truthy(&__l) { SporkValue::Bool(spork_eq(&SporkValue::Str(format!("{}", spork_to_str(&spork_index(&args, &SporkValue::Num(2_f64))))), &SporkValue::Str("-t".to_string()))) } else { __l } }) {
        let t = SporkValue::Str(format!("{}", spork_to_str(&spork_index(&args, &SporkValue::Num(3_f64)))));
        let rel0 = safe_rel(SporkValue::Str(format!("{}", spork_to_str(&spork_index(&args, &SporkValue::Num(1_f64))))));
        if spork_truthy(&{ let __l = SporkValue::Bool(!spork_eq(&rel0, &SporkValue::Bool(false))); if spork_truthy(&__l) { spork_f_exists_q(&ws_path(rel0.clone())) } else { __l } }) {
            if spork_truthy(&SporkValue::Bool(spork_eq(&t, &SporkValue::Str("web".to_string())))) {
                args = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("run".to_string()), SporkValue::Str("web".to_string()), SporkValue::Str(format!("{}", spork_to_str(&spork_index(&args, &SporkValue::Num(1_f64)))))])));
            } else {
                let mut h = SporkValue::Str("rs".to_string());
                if spork_truthy(&SporkValue::Bool(spork_eq(&t, &SporkValue::Str("kt".to_string())))) {
                    h = SporkValue::Str("kt".to_string());
                }
                if spork_truthy(&SporkValue::Bool(spork_eq(&t, &SporkValue::Str("pwa".to_string())))) {
                    h = SporkValue::Str("pwa".to_string());
                }
                let abs0 = ws_path(rel0.clone());
                let tmpn = spork_add(spork_add(spork_add(SporkValue::Str(".studio_".to_string()).clone(), h.clone()).clone(), SporkValue::Str("_".to_string()).clone()).clone(), spork_path_base(&abs0).clone());
                let _ = spork_f_write(&spork_path_join(&spork_path_dir(&abs0), &tmpn), &spork_add(spork_add(spork_add(SporkValue::Str("#@".to_string()).clone(), h.clone()).clone(), SporkValue::Str("\n".to_string()).clone()).clone(), spork_f_read(&abs0).clone()));
                let d0 = spork_replace(&SporkValue::Str(format!("{}", spork_to_str(&rel0))), &SporkValue::Str("\\".to_string()), &SporkValue::Str("/".to_string()));
                let rel1 = spork_add(spork_substring(&d0, &SporkValue::Num(0_f64), Some(&spork_sub(&spork_len(&d0), &spork_len(&spork_path_base(&abs0))))).clone(), tmpn.clone());
                args = SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("run".to_string()), rel1.clone()])));
            }
        }
    }
    let n = spork_len(&args);
    if spork_truthy(&SporkValue::Bool(spork_eq(&n, &SporkValue::Num(0_f64)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("args vacío".to_string()))]))));
    }
    let fa = SporkValue::Array(Rc::new(RefCell::new(vec![])));
    let mut cwd = workspace();
    let mut srcabs = SporkValue::Str("".to_string());
    let mut a: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&args) {
        a = __spk_it;
        let s = SporkValue::Str(format!("{}", spork_to_str(&a)));
        let rel = safe_rel(s.clone());
        if spork_truthy(&{ let __l = SporkValue::Bool(!spork_eq(&rel, &SporkValue::Bool(false))); if spork_truthy(&__l) { spork_f_exists_q(&ws_path(rel.clone())) } else { __l } }) {
            let abs = ws_path(rel.clone());
            cwd = spork_path_dir(&abs);
            srcabs = abs.clone();
            let _ = spork_push(&fa, spork_path_base(&abs).clone());
        } else {
            let _ = spork_push(&fa, s.clone());
        }
    }
    let mut line = spork_line(fa.clone());
    let mut visual = SporkValue::Bool(false);
    let mut other = SporkValue::Bool(false);
    if spork_truthy(&{ let __l = SporkValue::Bool(!spork_eq(&srcabs, &SporkValue::Str("".to_string()))); if spork_truthy(&__l) { spork_f_exists_q(&srcabs) } else { __l } }) {
        let ol = other_run_line(srcabs.clone(), cwd.clone());
        if spork_truthy(&SporkValue::Bool(!spork_eq(&ol, &SporkValue::Str("".to_string())))) {
            line = ol.clone();
            other = SporkValue::Bool(true);
            let e0 = run_ext(srcabs.clone());
            if spork_truthy(&SporkValue::Bool(spork_eq(&e0, &SporkValue::Str("pyw".to_string())))) {
                visual = SporkValue::Bool(true);
            }
            if spork_truthy(&SporkValue::Bool(spork_eq(&e0, &SporkValue::Str("py".to_string())))) {
                visual = is_gui_py(spork_f_read(&srcabs));
            }
            let sib = spork_path_join(&cwd, &spork_add(spork_path_stem(&srcabs).clone(), SporkValue::Str(".spk".to_string()).clone()));
            let e2 = run_ext(srcabs.clone());
            if spork_truthy(&{ let __l = { let __l = { let __l = { let __l = SporkValue::Bool(spork_eq(&e2, &SporkValue::Str("ts".to_string()))); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&e2, &SporkValue::Str("mts".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&e2, &SporkValue::Str("js".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&e2, &SporkValue::Str("mjs".to_string()))) } }; if spork_truthy(&__l) { spork_f_exists_q(&sib) } else { __l } }) {
                visual = is_visual(spork_f_read(&sib));
            }
        } else {
            visual = is_visual(spork_f_read(&srcabs));
        }
    }
    if spork_truthy(&visual) {
        let log = spork_temp_file(&SporkValue::Str("spk_runlog_".to_string()), &SporkValue::Str(".txt".to_string()));
        let _ = spork_f_write(&log, &SporkValue::Str("".to_string()));
        let script = make_script(cwd.clone(), line.clone(), spork_add(spork_add(SporkValue::Str(" > \"".to_string()).clone(), log.clone()).clone(), SporkValue::Str("\" 2>&1".to_string()).clone()));
        let _ = stop_run();
        __G_RUN_SCRIPT.with(|__g| *__g.borrow_mut() = script.clone());
        __G_RUN_P.with(|__g| *__g.borrow_mut() = {
    let __spawn_argv: Vec<String> = spork_to_vec(&hidden_cmd(script.clone())).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
});
        __G_RUN_ON.with(|__g| *__g.borrow_mut() = SporkValue::Bool(true));
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true)), ("v".to_string(), SporkValue::Str("core-2-nov-s".to_string())), ("line".to_string(), line.clone()), ("cwd".to_string(), cwd.clone()), ("log".to_string(), log.clone())]))));
    }
    let _ = spork_f_write(&spork_path_join(&__G_ROOT.with(|__g| __g.borrow().clone()), &SporkValue::Str("run_debug.log".to_string())), &spork_add(spork_add(spork_add(spork_add(spork_add(spork_add(spork_add(spork_add(SporkValue::Str("args_in=".to_string()).clone(), spork_to_json(&args).clone()).clone(), SporkValue::Str("\nfa=".to_string()).clone()).clone(), spork_to_json(&fa).clone()).clone(), SporkValue::Str("\nline=".to_string()).clone()).clone(), line.clone()).clone(), SporkValue::Str("\ncwd=".to_string()).clone()).clone(), cwd.clone()).clone(), SporkValue::Str("\n".to_string()).clone()));
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        let dir = spork_replace(&cwd, &SporkValue::Str("/".to_string()), &SporkValue::Str("\\".to_string()));
        let full = spork_add(spork_add(spork_add(SporkValue::Str("cd \"".to_string()).clone(), dir.clone()).clone(), SporkValue::Str("\" && ".to_string()).clone()).clone(), line.clone());
        let bat = spork_temp_file(&SporkValue::Str("spk_run_".to_string()), &SporkValue::Str(".bat".to_string()));
        let _ = spork_f_write(&bat, &spork_add(spork_add(SporkValue::Str("@echo off\r\n".to_string()).clone(), full.clone()).clone(), SporkValue::Str("\r\n".to_string()).clone()));
        let _ = spork_f_write(&spork_path_join(&__G_ROOT.with(|__g| __g.borrow().clone()), &SporkValue::Str("run_debug.log".to_string())), &spork_add(spork_add(spork_add(spork_add(SporkValue::Str("full=".to_string()).clone(), full.clone()).clone(), SporkValue::Str("\nbat=".to_string()).clone()).clone(), bat.clone()).clone(), SporkValue::Str("\n".to_string()).clone()));
        let _ = {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("cmd".to_string()), SporkValue::Str("/c".to_string()), SporkValue::Str("start".to_string()), SporkValue::Str("Spork consola".to_string()), SporkValue::Str("cmd".to_string()), SporkValue::Str("/k".to_string()), bat.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
    } else {
        let script = make_script(cwd.clone(), line.clone(), SporkValue::Str("".to_string()));
        let _ = {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("sh".to_string()), script.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true)), ("v".to_string(), SporkValue::Str("core-2-nov-t".to_string())), ("line".to_string(), line.clone()), ("cwd".to_string(), cwd.clone())]))));
    SporkValue::Nil
}
fn preview(name: SporkValue) -> SporkValue {
    let rel = safe_rel(name.clone());
    if spork_truthy(&SporkValue::Bool(spork_eq(&rel, &SporkValue::Bool(false)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Ruta no válida".to_string()))]))));
    }
    let abs = ws_path(rel.clone());
    if spork_truthy(&SporkValue::Bool(!spork_truthy(&spork_f_exists_q(&abs)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str(format!("No encontrado: {}", spork_to_str(&rel))))]))));
    }
    let out = spork_temp_file(&SporkValue::Str("spk_prev_".to_string()), &SporkValue::Str(".html".to_string()));
    let err = spork_temp_file(&SporkValue::Str("spk_prev_".to_string()), &SporkValue::Str(".err".to_string()));
    let script = make_script(spork_path_dir(&abs), spork_line(SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("--print-html".to_string()), spork_path_base(&abs)])))), spork_add(spork_add(spork_add(spork_add(SporkValue::Str(" > \"".to_string()).clone(), out.clone()).clone(), SporkValue::Str("\" 2> \"".to_string()).clone()).clone(), err.clone()).clone(), SporkValue::Str("\"".to_string()).clone()));
    let p = {
    let __spawn_argv: Vec<String> = spork_to_vec(&hidden_cmd(script.clone())).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
    let mut t = SporkValue::Num(0_f64);
    while spork_truthy(&{ let __l = SporkValue::Bool(!spork_truthy(&spork_call(&spork_prop(&p, "exited"), vec![]))); if spork_truthy(&__l) { SporkValue::Bool(spork_cmp(&t, &SporkValue::Num(600_f64)) == std::cmp::Ordering::Less) } else { __l } }) {
        let _ = { spork_sleep(&SporkValue::Num(50_f64)); SporkValue::Nil };
        t = spork_add(t.clone(), SporkValue::Num(1_f64).clone());
    }
    let html = spork_f_read(&out);
    let errors = spork_f_read(&err);
    let _ = spork_f_delete(&out);
    let _ = spork_f_delete(&err);
    let _ = spork_f_delete(&script);
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_len(&html), &SporkValue::Num(0_f64)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("errors".to_string(), SporkValue::Array(Rc::new(RefCell::new(vec![errors.clone()]))))]))));
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true)), ("html".to_string(), html.clone())]))));
    SporkValue::Nil
}
fn pv_page(html: SporkValue) -> SporkValue {
    return spork_add(spork_add(SporkValue::Str("<iframe id=\"pv\" srcdoc=\"".to_string()).clone(), html_escape(html.clone()).clone()).clone(), SporkValue::Str("\" style=\"position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff\"></iframe>".to_string()).clone());
    SporkValue::Nil
}
fn pv_alive() -> SporkValue {
    if spork_truthy(&SporkValue::Bool(spork_eq(&__G_PV_WIN.with(|__g| __g.borrow().clone()), &SporkValue::Bool(false)))) {
        return SporkValue::Bool(false);
    }
    return spork_call(&spork_prop(&__G_PV_WIN.with(|__g| __g.borrow().clone()), "is_open"), vec![]);
    SporkValue::Nil
}
fn pv_show(gui: SporkValue, a: SporkValue) -> SporkValue {
    let r = preview(spork_index(&a, &SporkValue::Str("name".to_string())));
    if spork_truthy(&SporkValue::Bool(!spork_eq(&spork_index(&r, &SporkValue::Str("ok".to_string())), &SporkValue::Bool(true)))) {
        return r;
    }
    let mut html = spork_index(&r, &SporkValue::Str("html".to_string()));
    let pdir = spork_path_dir(&spork_replace(&SporkValue::Str(format!("{}", spork_to_str(&spork_index(&a, &SporkValue::Str("name".to_string()))))), &SporkValue::Str("\\".to_string()), &SporkValue::Str("/".to_string())));
    let wbase = spork_add(spork_add(SporkValue::Str("/workspace/".to_string()).clone(), pdir.clone()).clone(), SporkValue::Str("/assets/".to_string()).clone());
    html = spork_replace(&spork_replace(&spork_replace(&html, &SporkValue::Str("src=\"assets/".to_string()), &spork_add(SporkValue::Str("src=\"".to_string()).clone(), wbase.clone())), &SporkValue::Str("url('assets/".to_string()), &spork_add(SporkValue::Str("url('".to_string()).clone(), wbase.clone())), &SporkValue::Str("poster=\"assets/".to_string()), &spork_add(SporkValue::Str("poster=\"".to_string()).clone(), wbase.clone()));
    if spork_truthy(&pv_alive()) {
        let _ = spork_call(&spork_prop(&__G_PV_WIN.with(|__g| __g.borrow().clone()), "eval_js"), vec![spork_add(SporkValue::Str("document.getElementById('pv').srcdoc = ".to_string()).clone(), spork_to_json(&html).clone())]);
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    }
    __G_PV_WIN.with(|__g| *__g.borrow_mut() = spork_call(&spork_prop(&gui, "window"), vec![spork_add(SporkValue::Str("Vista previa - ".to_string()).clone(), SporkValue::Str(format!("{}", spork_to_str(&spork_index(&a, &SporkValue::Str("title".to_string()))))).clone()), spork_int(&spork_index(&a, &SporkValue::Str("w".to_string()))), spork_int(&spork_index(&a, &SporkValue::Str("h".to_string())))]));
    let _ = spork_call(&spork_prop(&__G_PV_WIN.with(|__g| __g.borrow().clone()), "add"), vec![pv_page(html.clone())]);
    let _ = spork_call(&spork_prop(&__G_PV_WIN.with(|__g| __g.borrow().clone()), "on_close"), vec![SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {

    let _ = spork_call(&spork_prop(&gui, "eval_js"), vec![SporkValue::Str("window.__pv_closed && window.__pv_closed()".to_string())]);
    return SporkValue::Bool(true);
    SporkValue::Nil
})))]);
    let _ = spork_call(&spork_prop(&__G_PV_WIN.with(|__g| __g.borrow().clone()), "show"), vec![]);
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    SporkValue::Nil
}
fn pv_close() -> SporkValue {
    if spork_truthy(&pv_alive()) {
        let _ = spork_call(&spork_prop(&__G_PV_WIN.with(|__g| __g.borrow().clone()), "close"), vec![]);
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    SporkValue::Nil
}
fn open_url(url: SporkValue) -> SporkValue {
    let u = SporkValue::Str(format!("{}", spork_to_str(&url)));
    if spork_truthy(&{ let __l = SporkValue::Bool(!spork_eq(&spork_index_of(&u, &SporkValue::Str("http://".to_string())), &SporkValue::Num(0_f64))); if spork_truthy(&__l) { SporkValue::Bool(!spork_eq(&spork_index_of(&u, &SporkValue::Str("https://".to_string())), &SporkValue::Num(0_f64))) } else { __l } }) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("URL no válida".to_string()))]))));
    }
    let mut ch: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("&".to_string()), SporkValue::Str("|".to_string()), SporkValue::Str("^".to_string()), SporkValue::Str("\"".to_string()), SporkValue::Str("<".to_string()), SporkValue::Str(">".to_string()), SporkValue::Str("`".to_string()), SporkValue::Str(" ".to_string())])))) {
        ch = __spk_it;
        if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_index_of(&u, &ch), &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
            return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("URL con caracteres no permitidos".to_string()))]))));
        }
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        let _ = {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("cmd".to_string()), SporkValue::Str("/c".to_string()), SporkValue::Str("start".to_string()), SporkValue::Str("".to_string()), u.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("darwin".to_string())))) {
        let _ = {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("open".to_string()), u.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    }
    let _ = {
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("xdg-open".to_string()), u.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    SporkValue::Nil
}
fn bad_name(s: SporkValue) -> SporkValue {
    let mut ch: SporkValue = SporkValue::Nil;
    for __spk_it in spork_iter(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("&".to_string()), SporkValue::Str("|".to_string()), SporkValue::Str("^".to_string()), SporkValue::Str("\"".to_string()), SporkValue::Str("<".to_string()), SporkValue::Str(">".to_string()), SporkValue::Str("%".to_string()), SporkValue::Str("`".to_string()), SporkValue::Str("*".to_string()), SporkValue::Str("?".to_string())])))) {
        ch = __spk_it;
        if spork_truthy(&SporkValue::Bool(spork_cmp(&spork_index_of(&s, &ch), &SporkValue::Num(0_f64)) != std::cmp::Ordering::Less)) {
            return SporkValue::Bool(true);
        }
    }
    return SporkValue::Bool(false);
    SporkValue::Nil
}
fn fs_op(a: SporkValue) -> SporkValue {
    let op = SporkValue::Str(format!("{}", spork_to_str(&spork_index(&a, &SporkValue::Str("op".to_string())))));
    let r1 = safe_rel(spork_index(&a, &SporkValue::Str("from".to_string())));
    if spork_truthy(&SporkValue::Bool(spork_eq(&r1, &SporkValue::Bool(false)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Ruta no válida".to_string()))]))));
    }
    if spork_truthy(&bad_name(r1.clone())) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Nombre con caracteres no permitidos".to_string()))]))));
    }
    let src = ws_path(r1.clone());
    let isdir = SporkValue::Bool(spork_eq(&spork_index(&a, &SporkValue::Str("dir".to_string())), &SporkValue::Bool(true)));
    let mut dst = SporkValue::Str("".to_string());
    if spork_truthy(&SporkValue::Bool(!spork_eq(&op, &SporkValue::Str("delete".to_string())))) {
        let r2 = safe_rel(spork_index(&a, &SporkValue::Str("to".to_string())));
        if spork_truthy(&SporkValue::Bool(spork_eq(&r2, &SporkValue::Bool(false)))) {
            return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Ruta de destino no válida".to_string()))]))));
        }
        if spork_truthy(&bad_name(r2.clone())) {
            return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Nombre con caracteres no permitidos".to_string()))]))));
        }
        dst = ws_path(r2.clone());
        if spork_truthy(&spork_f_exists_q(&dst)) {
            return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str(format!("Ya existe: {}", spork_to_str(&r2))))]))));
        }
        let _ = spork_mkdir(&spork_path_dir(&dst));
    }
    let mut line: SporkValue = SporkValue::Nil;
    if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
        let s1 = spork_replace(&src, &SporkValue::Str("/".to_string()), &SporkValue::Str("\\".to_string()));
        let d1 = spork_replace(&dst, &SporkValue::Str("/".to_string()), &SporkValue::Str("\\".to_string()));
        let mut line = SporkValue::Str("".to_string());
        if spork_truthy(&SporkValue::Bool(spork_eq(&op, &SporkValue::Str("rename".to_string())))) {
            line = spork_add(spork_add(spork_add(spork_add(SporkValue::Str("move /Y \"".to_string()).clone(), s1.clone()).clone(), SporkValue::Str("\" \"".to_string()).clone()).clone(), d1.clone()).clone(), SporkValue::Str("\"".to_string()).clone());
        }
        if spork_truthy(&SporkValue::Bool(spork_eq(&op, &SporkValue::Str("copy".to_string())))) {
            line = spork_add(spork_add(spork_add(spork_add(SporkValue::Str("copy /Y \"".to_string()).clone(), s1.clone()).clone(), SporkValue::Str("\" \"".to_string()).clone()).clone(), d1.clone()).clone(), SporkValue::Str("\"".to_string()).clone());
            if spork_truthy(&isdir) {
                line = spork_add(spork_add(spork_add(spork_add(SporkValue::Str("xcopy \"".to_string()).clone(), s1.clone()).clone(), SporkValue::Str("\" \"".to_string()).clone()).clone(), d1.clone()).clone(), SporkValue::Str("\" /E /I /Y /Q".to_string()).clone());
            }
        }
        if spork_truthy(&SporkValue::Bool(spork_eq(&op, &SporkValue::Str("delete".to_string())))) {
            line = spork_add(spork_add(SporkValue::Str("del /F /Q \"".to_string()).clone(), s1.clone()).clone(), SporkValue::Str("\"".to_string()).clone());
            if spork_truthy(&isdir) {
                line = spork_add(spork_add(SporkValue::Str("rmdir /S /Q \"".to_string()).clone(), s1.clone()).clone(), SporkValue::Str("\"".to_string()).clone());
            }
        }
        if spork_truthy(&SporkValue::Bool(spork_eq(&line, &SporkValue::Str("".to_string())))) {
            return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str(format!("orden desconocida: {}", spork_to_str(&op))))]))));
        }
        let bat = spork_temp_file(&SporkValue::Str("spk_fs_".to_string()), &SporkValue::Str(".bat".to_string()));
        let _ = spork_f_write(&bat, &spork_add(spork_add(SporkValue::Str("@echo off\r\n".to_string()).clone(), line.clone()).clone(), SporkValue::Str("\r\n".to_string()).clone()));
        let p = {
    let __spawn_argv: Vec<String> = spork_to_vec(&hidden_cmd(bat.clone())).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
};
        let _ = spork_call(&spork_prop(&p, "wait"), vec![]);
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&op, &SporkValue::Str("rename".to_string())))) {
        let _ = spork_call(&spork_prop(&{
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("mv".to_string()), src.clone(), dst.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
}, "wait"), vec![]);
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&op, &SporkValue::Str("copy".to_string())))) {
        let _ = spork_call(&spork_prop(&{
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("cp".to_string()), SporkValue::Str("-r".to_string()), src.clone(), dst.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
}, "wait"), vec![]);
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&op, &SporkValue::Str("delete".to_string())))) {
        let _ = spork_call(&spork_prop(&{
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("rm".to_string()), SporkValue::Str("-rf".to_string()), src.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
}, "wait"), vec![]);
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    SporkValue::Nil
}
fn img_reply(gui: SporkValue, v: SporkValue) -> SporkValue {
    return spork_call(&spork_prop(&gui, "eval_js"), vec![spork_add(spork_add(SporkValue::Str("window.__img_picked && window.__img_picked(".to_string()).clone(), spork_to_json(&v).clone()).clone(), SporkValue::Str(")".to_string()).clone())]);
    SporkValue::Nil
}
fn import_img(gui: SporkValue, a: SporkValue) -> SporkValue {
    let dir = safe_rel(spork_index(&a, &SporkValue::Str("dir".to_string())));
    if spork_truthy(&SporkValue::Bool(spork_eq(&dir, &SporkValue::Bool(false)))) {
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("Ruta no válida".to_string()))]))));
    }
    let _ = spork_call(&spork_prop(&gui, "pick_file"), vec![SporkValue::Str("Elegir imagen".to_string()), {
        let dir = dir.clone();
    SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut p = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let src = SporkValue::Str(format!("{}", spork_to_str(&p)));
    let mut rel: SporkValue = SporkValue::Nil;
    let mut n: SporkValue = SporkValue::Nil;
    if spork_truthy(&{ let __l = { let __l = SporkValue::Bool(spork_eq(&p, &SporkValue::Nil)); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&src, &SporkValue::Str("".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&src, &SporkValue::Str("nil".to_string()))) } }) {
        let _ = img_reply(gui.clone(), SporkValue::Nil);
    } else {
        let name = spork_path_base(&src);
        if spork_truthy(&bad_name(name.clone())) {
            let _ = img_reply(gui.clone(), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("error".to_string(), SporkValue::Str("Nombre con caracteres no permitidos".to_string()))])))));
        } else {
            let mut rel = spork_add(spork_add(dir.clone(), SporkValue::Str("/".to_string()).clone()).clone(), name.clone());
            let mut n = SporkValue::Num(1_f64);
            while spork_truthy(&{ let __l = spork_f_exists_q(&ws_path(rel.clone())); if spork_truthy(&__l) { SporkValue::Bool(spork_cmp(&n, &SporkValue::Num(500_f64)) == std::cmp::Ordering::Less) } else { __l } }) {
                rel = spork_add(spork_add(spork_add(dir.clone(), SporkValue::Str("/".to_string()).clone()).clone(), SporkValue::Str(format!("{}_", spork_to_str(&n))).clone()).clone(), name.clone());
                n = spork_add(n.clone(), SporkValue::Num(1_f64).clone());
            }
            let dst = ws_path(rel.clone());
            let _ = spork_mkdir(&spork_path_dir(&dst));
            if spork_truthy(&SporkValue::Bool(spork_eq(&spork_platform(), &SporkValue::Str("win32".to_string())))) {
                let bat = spork_temp_file(&SporkValue::Str("spk_img_".to_string()), &SporkValue::Str(".bat".to_string()));
                let _ = spork_f_write(&bat, &spork_add(spork_add(spork_add(spork_add(SporkValue::Str("@echo off\r\ncopy /Y \"".to_string()).clone(), src.clone()).clone(), SporkValue::Str("\" \"".to_string()).clone()).clone(), spork_replace(&dst, &SporkValue::Str("/".to_string()), &SporkValue::Str("\\".to_string())).clone()).clone(), SporkValue::Str("\"\r\n".to_string()).clone()));
                let _ = spork_call(&spork_prop(&{
    let __spawn_argv: Vec<String> = spork_to_vec(&hidden_cmd(bat.clone())).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
}, "wait"), vec![]);
            } else {
                let _ = spork_call(&spork_prop(&{
    let __spawn_argv: Vec<String> = spork_to_vec(&SporkValue::Array(Rc::new(RefCell::new(vec![SporkValue::Str("cp".to_string()), src.clone(), dst.clone()])))).iter().map(spork_to_str).collect();
    let mut __spawn_cmd = std::process::Command::new(__spawn_argv.get(0).cloned().unwrap_or_default());
    if __spawn_argv.len() > 1 { __spawn_cmd.args(&__spawn_argv[1..]); }
    let __spawn_child  = std::rc::Rc::new(std::cell::RefCell::new(__spawn_cmd.spawn().ok()));
    let __spawn_child2 = __spawn_child.clone();
    let __spawn_child3 = __spawn_child.clone();
    let __spawn_done   = std::rc::Rc::new(std::cell::RefCell::new(false));
    let __spawn_done2  = __spawn_done.clone();
    let mut __m = SporkHash::new();
    __m.insert("wait".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if let Some(mut __c) = __spawn_child2.borrow_mut().take() { let _ = __c.wait(); }
            *__spawn_done.borrow_mut() = true;
            SporkValue::Nil
        }
    ))));
    __m.insert("exited".to_string(), SporkValue::Func(Rc::new(RefCell::new(
        move |_a: Vec<SporkValue>| -> SporkValue {
            if *__spawn_done2.borrow() { return SporkValue::Bool(true); }
            let mut __b = __spawn_child3.borrow_mut();
            let __r = match __b.as_mut() {
                Some(__c) => match __c.try_wait() {
                    Ok(Some(_)) => true,
                    Ok(None) => false,
                    Err(_) => true,
                },
                None => true,
            };
            if __r { *__spawn_done2.borrow_mut() = true; }
            SporkValue::Bool(__r)
        }
    ))));
    SporkValue::Hash(Rc::new(RefCell::new(__m)))
}, "wait"), vec![]);
            }
            if spork_truthy(&spork_f_exists_q(&dst)) {
                let _ = img_reply(gui.clone(), rel.clone());
            } else {
                let _ = img_reply(gui.clone(), SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("error".to_string(), SporkValue::Str("No se pudo copiar la imagen".to_string()))])))));
            }
        }
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
})))
}]);
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    SporkValue::Nil
}
fn pick_dir(gui: SporkValue) -> SporkValue {
    let _ = spork_call(&spork_prop(&gui, "pick_folder"), vec![SporkValue::Str("Abrir proyecto (carpeta)".to_string()), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut p = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    let src = SporkValue::Str(format!("{}", spork_to_str(&p)));
    let mut norm: SporkValue = SporkValue::Nil;
    if spork_truthy(&{ let __l = { let __l = SporkValue::Bool(spork_eq(&p, &SporkValue::Nil)); if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&src, &SporkValue::Str("".to_string()))) } }; if spork_truthy(&__l) { __l } else { SporkValue::Bool(spork_eq(&src, &SporkValue::Str("nil".to_string()))) } }) {
        let _ = spork_call(&spork_prop(&gui, "eval_js"), vec![SporkValue::Str("window.__dir_picked && window.__dir_picked(null)".to_string())]);
    } else {
        let mut norm = spork_replace(&src, &SporkValue::Str("\\".to_string()), &SporkValue::Str("/".to_string()));
        let last = spork_substring(&norm, &spork_sub(&spork_len(&norm), &SporkValue::Num(1_f64)), Some(&spork_len(&norm)));
        if spork_truthy(&SporkValue::Bool(spork_eq(&last, &SporkValue::Str("/".to_string())))) {
            norm = spork_substring(&norm, &SporkValue::Num(0_f64), Some(&spork_sub(&spork_len(&norm), &SporkValue::Num(1_f64))));
        }
        let parent = spork_path_dir(&norm);
        let name = spork_path_base(&norm);
        let _ = set_root(parent.clone(), name.clone());
        let _ = spork_call(&spork_prop(&gui, "eval_js"), vec![spork_add(spork_add(SporkValue::Str("window.__dir_picked && window.__dir_picked(".to_string()).clone(), spork_to_json(&SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("root".to_string(), parent.clone()), ("project".to_string(), name.clone())]))))).clone()).clone(), SporkValue::Str(")".to_string()).clone())]);
    }
    return SporkValue::Bool(true);
    SporkValue::Nil
})))]);
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    SporkValue::Nil
}
fn dispatch(gui: SporkValue, cmd: SporkValue, a: SporkValue) -> SporkValue {
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("files".to_string())))) {
        return list_files();
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("file".to_string())))) {
        return read_one(spork_index(&a, &SporkValue::Str("name".to_string())));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("save".to_string())))) {
        return save_one(spork_index(&a, &SporkValue::Str("name".to_string())), spork_index(&a, &SporkValue::Str("content".to_string())));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("new".to_string())))) {
        return new_project(spork_index(&a, &SporkValue::Str("name".to_string())), spork_index(&a, &SporkValue::Str("type".to_string())));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("run".to_string())))) {
        return run_spork(spork_index(&a, &SporkValue::Str("args".to_string())));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("runlog".to_string())))) {
        return run_log(a.clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("preview".to_string())))) {
        return preview(spork_index(&a, &SporkValue::Str("name".to_string())));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("pv_show".to_string())))) {
        return pv_show(gui.clone(), a.clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("pv_close".to_string())))) {
        return pv_close();
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("stop".to_string())))) {
        let _ = stop_run();
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("fsop".to_string())))) {
        return fs_op(a.clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("openurl".to_string())))) {
        return open_url(spork_index(&a, &SporkValue::Str("url".to_string())));
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("importimg".to_string())))) {
        return import_img(gui.clone(), a.clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("pickdir".to_string())))) {
        return pick_dir(gui.clone());
    }
    if spork_truthy(&SporkValue::Bool(spork_eq(&cmd, &SporkValue::Str("setroot".to_string())))) {
        let _ = set_root(spork_index(&a, &SporkValue::Str("root".to_string())), spork_index(&a, &SporkValue::Str("project".to_string())));
        return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(true))]))));
    }
    return SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str(format!("orden desconocida: {}", spork_to_str(&cmd))))]))));
    SporkValue::Nil
}
fn studio_handle(gui: SporkValue, d: SporkValue) -> SporkValue {
    let mut res = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("ok".to_string(), SporkValue::Bool(false)), ("error".to_string(), SporkValue::Str("fallo interno".to_string()))]))));
    // try/rescue
    let __rescue_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        res = dispatch(gui.clone(), spork_index(&d, &SporkValue::Str("cmd".to_string())), spork_index(&d, &SporkValue::Str("args".to_string())));
    }));
    if let Err(__e) = __rescue_result {
        let __err_msg = if let Some(s) = __e.downcast_ref::<String>() { s.clone() }
                       else if let Some(s) = __e.downcast_ref::<&str>() { s.to_string() }
                       else { "error".to_string() };
    }
    return spork_call(&spork_prop(&gui, "eval_js"), vec![SporkValue::Str(format!("window.__studio_reply({}, {})", spork_to_str(&spork_to_json(&spork_index(&d, &SporkValue::Str("id".to_string())))), spork_to_str(&spork_to_json(&res))))]);
    SporkValue::Nil
}

fn main() {
    __G_SPORK_CSS.with(|__g| *__g.borrow_mut() = SporkValue::Str("spork.css".to_string()));
    __G_SPORK_JS.with(|__g| *__g.borrow_mut() = SporkValue::Str("spork.js".to_string()));
    __G_SPORK_CSS_CDN.with(|__g| *__g.borrow_mut() = SporkValue::Str("https://cdn.jsdelivr.net/gh/unoudos/spork-ui@main/spork.css".to_string()));
    __G_SPORK_JS_CDN.with(|__g| *__g.borrow_mut() = SporkValue::Str("https://cdn.jsdelivr.net/gh/unoudos/spork-ui@main/spork.js".to_string()));
    __G__STATES.with(|__g| *__g.borrow_mut() = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))));
    __G__WIDGETS.with(|__g| *__g.borrow_mut() = SporkValue::Array(Rc::new(RefCell::new(vec![]))));
    __G__CALLBACKS.with(|__g| *__g.borrow_mut() = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))));
    __G__EVENTS.with(|__g| *__g.borrow_mut() = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))));
    __G__CB_COUNT.with(|__g| *__g.borrow_mut() = SporkValue::Num(0_f64));
    __G__PORT.with(|__g| *__g.borrow_mut() = SporkValue::Num(0_f64));
    __G__TITLE.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__WIDTH.with(|__g| *__g.borrow_mut() = SporkValue::Num(1024_f64));
    __G__HEIGHT.with(|__g| *__g.borrow_mut() = SporkValue::Num(768_f64));
    __G__THEME.with(|__g| *__g.borrow_mut() = SporkValue::Str("light".to_string()));
    __G__ACCENT.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__TOKEN.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__KEY_ON.with(|__g| *__g.borrow_mut() = SporkValue::Bool(false));
    __G__CLOSE_ON.with(|__g| *__g.borrow_mut() = SporkValue::Bool(false));
    __G__RUNNING.with(|__g| *__g.borrow_mut() = SporkValue::Bool(false));
    __G__ICON_LINE.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__RAW_PATH.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__RAW_PAGE.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__HTV_DIR.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__TIMERS.with(|__g| *__g.borrow_mut() = SporkValue::Array(Rc::new(RefCell::new(vec![]))));
    __G__CV_IDS.with(|__g| *__g.borrow_mut() = SporkValue::Array(Rc::new(RefCell::new(vec![]))));
    __G__WINS.with(|__g| *__g.borrow_mut() = SporkValue::Array(Rc::new(RefCell::new(vec![]))));
    __G__WIN_COUNT.with(|__g| *__g.borrow_mut() = SporkValue::Num(0_f64));
    __G__CV_LOGS.with(|__g| *__g.borrow_mut() = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::new()))));
    __G__CV_MOUSE_JS.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G__VT_COUNT.with(|__g| *__g.borrow_mut() = SporkValue::Num(0_f64));
    __G_ROOT.with(|__g| *__g.borrow_mut() = spork_script_dir());
    __G_WS_OVERRIDE.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G_WS_ONLY.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G_SHOWN.with(|__g| *__g.borrow_mut() = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([(".spk".to_string(), SporkValue::Bool(true)), (".vspk".to_string(), SporkValue::Bool(true)), (".png".to_string(), SporkValue::Bool(true)), (".jpg".to_string(), SporkValue::Bool(true)), (".jpeg".to_string(), SporkValue::Bool(true)), (".gif".to_string(), SporkValue::Bool(true)), (".webp".to_string(), SporkValue::Bool(true)), (".ico".to_string(), SporkValue::Bool(true)), (".bmp".to_string(), SporkValue::Bool(true)), (".avif".to_string(), SporkValue::Bool(true)), (".json".to_string(), SporkValue::Bool(true)), (".json5".to_string(), SporkValue::Bool(true)), (".xml".to_string(), SporkValue::Bool(true)), (".svg".to_string(), SporkValue::Bool(true)), (".py".to_string(), SporkValue::Bool(true)), (".rs".to_string(), SporkValue::Bool(true)), (".ts".to_string(), SporkValue::Bool(true)), (".tsx".to_string(), SporkValue::Bool(true)), (".js".to_string(), SporkValue::Bool(true)), (".jsx".to_string(), SporkValue::Bool(true)), (".css".to_string(), SporkValue::Bool(true)), (".scss".to_string(), SporkValue::Bool(true)), (".less".to_string(), SporkValue::Bool(true)), (".md".to_string(), SporkValue::Bool(true)), (".markdown".to_string(), SporkValue::Bool(true)), (".sh".to_string(), SporkValue::Bool(true)), (".bash".to_string(), SporkValue::Bool(true)), (".toml".to_string(), SporkValue::Bool(true)), (".yaml".to_string(), SporkValue::Bool(true)), (".yml".to_string(), SporkValue::Bool(true)), (".csv".to_string(), SporkValue::Bool(true))])))));
    __G_BINARY.with(|__g| *__g.borrow_mut() = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([(".png".to_string(), SporkValue::Bool(true)), (".jpg".to_string(), SporkValue::Bool(true)), (".jpeg".to_string(), SporkValue::Bool(true)), (".gif".to_string(), SporkValue::Bool(true)), (".webp".to_string(), SporkValue::Bool(true)), (".ico".to_string(), SporkValue::Bool(true)), (".bmp".to_string(), SporkValue::Bool(true)), (".avif".to_string(), SporkValue::Bool(true))])))));
    __G_SKIP.with(|__g| *__g.borrow_mut() = SporkValue::Hash(Rc::new(RefCell::new(SporkHash::from([("node_modules".to_string(), SporkValue::Bool(true)), (".git".to_string(), SporkValue::Bool(true)), ("target".to_string(), SporkValue::Bool(true)), ("__pycache__".to_string(), SporkValue::Bool(true)), ("dist".to_string(), SporkValue::Bool(true)), ("build".to_string(), SporkValue::Bool(true)), (".venv".to_string(), SporkValue::Bool(true)), ("venv".to_string(), SporkValue::Bool(true))])))));
    __G_RUN_P.with(|__g| *__g.borrow_mut() = SporkValue::Bool(false));
    __G_RUN_ON.with(|__g| *__g.borrow_mut() = SporkValue::Bool(false));
    __G_RUN_SCRIPT.with(|__g| *__g.borrow_mut() = SporkValue::Str("".to_string()));
    __G_PV_WIN.with(|__g| *__g.borrow_mut() = SporkValue::Bool(false));
    __G_GUI.with(|__g| *__g.borrow_mut() = App(vec![SporkValue::Str("Spork Studio".to_string()), SporkValue::Num(1280_f64), SporkValue::Num(800_f64)]));
    let _ = spork_call(&spork_prop(&__G_GUI.with(|__g| __g.borrow().clone()), "page_file"), vec![index_path()]);
    let _ = spork_call(&spork_prop(&__G_GUI.with(|__g| __g.borrow().clone()), "on_app_event"), vec![SporkValue::Str("studio".to_string()), SporkValue::Func(Rc::new(RefCell::new(move |__args: Vec<SporkValue>| -> SporkValue {
    let mut d = __args.get(0).cloned().unwrap_or(SporkValue::Nil);
    return studio_handle(__G_GUI.with(|__g| __g.borrow().clone()), d.clone());
    SporkValue::Nil
})))]);
    let _ = spork_call(&spork_prop(&__G_GUI.with(|__g| __g.borrow().clone()), "run"), vec![]);
}