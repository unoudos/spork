// sql.rs — puente SQLite para spkui (rusqlite con SQLite incluido).
//
// Comandos del IPC /invoke (mismos nombres y formas que Ipc.kt/SqlBridge.kt en spkui-android):
//
//   sqlOpen  { name }                 → { db, path }     abre/crea <datos de la app>/<name>.db
//   sqlExec  { db, sql, params? }     → { changes, lastId }
//   sqlQuery { db, sql, params? }     → [ { col: valor, ... }, ... ]
//   sqlClose { db }                   → true
//
// Tipos que cruzan el puente (JSON): null, entero, real, texto, bool (→ 0/1) y bytes como
// { "$blob": "<base64>" }, tanto en parámetros como en resultados.
// Una sentencia por llamada. Los parámetros siempre van aparte (?), nunca concatenados.
// Enteros > 2^53 pierden precisión en JS (limitación de JSON/Number).

use rusqlite::{params_from_iter, types::{Value as SqlValue, ValueRef}, Connection};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

struct Inner {
    next:  u64,
    conns: HashMap<u64, Connection>,
    names: HashMap<String, u64>, // nombre de fichero → id (reabrir el mismo nombre reutiliza la conexión)
}

pub struct SqlBridge {
    dir:   PathBuf,
    inner: Mutex<Inner>,
}

/// Carpeta de datos de una app: %LOCALAPPDATA%\spkui\data\<app> (Windows),
/// $XDG_DATA_HOME o ~/.local/share en Linux. `app` se sanea para usarlo como nombre de carpeta.
pub fn app_data_dir(app: &str) -> PathBuf {
    let slug: String = app
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let slug = if slug.trim_matches('_').is_empty() { "app".to_string() } else { slug };
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("XDG_DATA_HOME").map(PathBuf::from))
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
        .unwrap_or_else(std::env::temp_dir);
    base.join("spkui").join("data").join(slug)
}

fn db_file_name(name: &str) -> Result<String, String> {
    let ok = !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-');
    if !ok {
        return Err(format!(
            "nombre de base de datos inválido: '{name}' (solo letras, números, '.', '_' y '-', máx. 64)"
        ));
    }
    Ok(if name.contains('.') { name.to_string() } else { format!("{name}.db") })
}

impl SqlBridge {
    pub fn new(dir: PathBuf) -> Self {
        SqlBridge {
            dir,
            inner: Mutex::new(Inner { next: 1, conns: HashMap::new(), names: HashMap::new() }),
        }
    }

    /// Devuelve None si `cmd` no es un comando SQL (el dispatcher sigue con el siguiente).
    pub fn handle(&self, cmd: &str, v: &Value) -> Option<Result<Value, String>> {
        Some(match cmd {
            "sqlOpen"  => self.open(v["name"].as_str().unwrap_or("")),
            "sqlExec"  => self.exec(v),
            "sqlQuery" => self.query(v),
            "sqlClose" => self.close(v),
            "sqlPing"  => Ok(json!({ "host": "rust", "sqlite": rusqlite::version(), "dir": self.dir.to_string_lossy() })),
            _ => return None,
        })
    }

    fn open(&self, name: &str) -> Result<Value, String> {
        let file = db_file_name(name)?;
        let path = self.dir.join(&file);
        let mut g = self.inner.lock().map_err(|_| "bloqueo SQL envenenado".to_string())?;
        if let Some(&id) = g.names.get(&file) {
            return Ok(json!({ "db": id, "path": path.to_string_lossy() }));
        }
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        let conn = Connection::open(&path).map_err(|e| e.to_string())?;
        // Sin WAL a propósito: un único fichero .db que se puede copiar entre spkui y spkui-android.
        conn.execute_batch("PRAGMA foreign_keys = ON;").map_err(|e| e.to_string())?;
        let id = g.next;
        g.next += 1;
        g.conns.insert(id, conn);
        g.names.insert(file, id);
        Ok(json!({ "db": id, "path": path.to_string_lossy() }))
    }

    fn exec(&self, v: &Value) -> Result<Value, String> {
        let sql = v["sql"].as_str().ok_or("falta 'sql'")?;
        let params = params_of(v)?;
        let g = self.inner.lock().map_err(|_| "bloqueo SQL envenenado".to_string())?;
        let conn = conn_of(&g, v)?;
        let changes = conn
            .execute(sql, params_from_iter(params.iter()))
            .map_err(|e| e.to_string())?;
        Ok(json!({ "changes": changes, "lastId": conn.last_insert_rowid() }))
    }

    fn query(&self, v: &Value) -> Result<Value, String> {
        let sql = v["sql"].as_str().ok_or("falta 'sql'")?;
        let params = params_of(v)?;
        let g = self.inner.lock().map_err(|_| "bloqueo SQL envenenado".to_string())?;
        let conn = conn_of(&g, v)?;
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let cols: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
        let mut rows = stmt.query(params_from_iter(params.iter())).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let mut obj = Map::new();
            for (i, name) in cols.iter().enumerate() {
                let val = match row.get_ref(i).map_err(|e| e.to_string())? {
                    ValueRef::Null => Value::Null,
                    ValueRef::Integer(n) => json!(n),
                    ValueRef::Real(f) => json!(f),
                    ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
                    ValueRef::Blob(b) => json!({ "$blob": b64_encode(b) }),
                };
                obj.insert(name.clone(), val);
            }
            out.push(Value::Object(obj));
        }
        Ok(Value::Array(out))
    }

    fn close(&self, v: &Value) -> Result<Value, String> {
        let id = v["db"].as_u64().ok_or("falta 'db'")?;
        let mut g = self.inner.lock().map_err(|_| "bloqueo SQL envenenado".to_string())?;
        g.names.retain(|_, &mut n| n != id);
        Ok(Value::Bool(g.conns.remove(&id).is_some()))
    }
}

fn conn_of<'a>(g: &'a Inner, v: &Value) -> Result<&'a Connection, String> {
    let id = v["db"].as_u64().ok_or("falta 'db'")?;
    g.conns.get(&id).ok_or_else(|| "base de datos no abierta (usa sqlOpen)".to_string())
}

fn params_of(v: &Value) -> Result<Vec<SqlValue>, String> {
    match &v["params"] {
        Value::Null => Ok(Vec::new()),
        Value::Array(a) => a.iter().map(to_sql).collect(),
        _ => Err("'params' debe ser un array".into()),
    }
}

fn to_sql(v: &Value) -> Result<SqlValue, String> {
    Ok(match v {
        Value::Null => SqlValue::Null,
        Value::Bool(b) => SqlValue::Integer(*b as i64),
        Value::Number(n) => match n.as_i64() {
            Some(i) => SqlValue::Integer(i),
            None => SqlValue::Real(n.as_f64().ok_or("número no representable")?),
        },
        Value::String(s) => SqlValue::Text(s.clone()),
        Value::Object(o) => match o.get("$blob").and_then(|b| b.as_str()) {
            Some(b64) => SqlValue::Blob(b64_decode(b64)?),
            None => return Err("parámetro objeto no soportado (solo {\"$blob\": base64})".into()),
        },
        Value::Array(_) => return Err("parámetro array no soportado".into()),
    })
}

// ── base64 mínimo (sin dependencias) ─────────────────────────────────────────

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(B64[(n >> 18) as usize & 63] as char);
        out.push(B64[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { B64[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { B64[n as usize & 63] as char } else { '=' });
    }
    out
}

fn b64_decode(s: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(s.len() / 4 * 3);
    let (mut acc, mut bits) = (0u32, 0u32);
    for b in s.bytes() {
        let v = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' => continue,
            _ => return Err("base64 inválido en $blob".into()),
        } as u32;
        acc = acc << 6 | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bridge() -> (SqlBridge, PathBuf) {
        let dir = std::env::temp_dir().join(format!("spkui_sql_test_{}_{}", std::process::id(), rand_suffix()));
        (SqlBridge::new(dir.clone()), dir)
    }
    fn rand_suffix() -> u128 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    }
    fn call(b: &SqlBridge, cmd: &str, v: Value) -> Value {
        b.handle(cmd, &v).expect("comando SQL").expect("sin error")
    }

    #[test]
    fn crud_completo() {
        let (b, dir) = bridge();
        let open = call(&b, "sqlOpen", json!({ "name": "compra" }));
        let db = open["db"].as_u64().unwrap();
        assert!(open["path"].as_str().unwrap().ends_with("compra.db"));

        call(&b, "sqlExec", json!({ "db": db, "sql":
            "CREATE TABLE items (id INTEGER PRIMARY KEY, text TEXT NOT NULL, done INTEGER NOT NULL, price REAL, pic BLOB)" }));

        let r = call(&b, "sqlExec", json!({ "db": db,
            "sql": "INSERT INTO items (text, done, price, pic) VALUES (?, ?, ?, ?)",
            "params": ["leche", false, 1.25, { "$blob": "AAEC/w==" }] }));
        assert_eq!(r["changes"], 1);
        assert_eq!(r["lastId"], 1);
        call(&b, "sqlExec", json!({ "db": db, "sql": "INSERT INTO items (text, done) VALUES (?, ?)",
            "params": ["pan", true] }));

        let rows = call(&b, "sqlQuery", json!({ "db": db, "sql": "SELECT * FROM items ORDER BY id" }));
        assert_eq!(rows[0]["text"], "leche");
        assert_eq!(rows[0]["done"], 0);
        assert_eq!(rows[0]["price"], 1.25);
        assert_eq!(rows[0]["pic"]["$blob"], "AAEC/w==");
        assert_eq!(rows[1]["done"], 1);
        assert!(rows[1]["price"].is_null());

        let upd = call(&b, "sqlExec", json!({ "db": db, "sql": "UPDATE items SET done = 1 WHERE id = ?", "params": [1] }));
        assert_eq!(upd["changes"], 1);
        let lim = call(&b, "sqlQuery", json!({ "db": db, "sql": "SELECT text FROM items WHERE done = ? LIMIT ?", "params": [1, 1] }));
        assert_eq!(lim.as_array().unwrap().len(), 1);

        let del = call(&b, "sqlExec", json!({ "db": db, "sql": "DELETE FROM items" }));
        assert_eq!(del["changes"], 2);
        assert_eq!(call(&b, "sqlClose", json!({ "db": db })), true);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn reabrir_mismo_nombre_reutiliza_y_persiste() {
        let (b, dir) = bridge();
        let a = call(&b, "sqlOpen", json!({ "name": "x" }))["db"].as_u64().unwrap();
        assert_eq!(call(&b, "sqlOpen", json!({ "name": "x.db" }))["db"].as_u64().unwrap(), a);
        call(&b, "sqlExec", json!({ "db": a, "sql": "CREATE TABLE t (n INTEGER)" }));
        call(&b, "sqlExec", json!({ "db": a, "sql": "INSERT INTO t VALUES (?)", "params": [42] }));
        call(&b, "sqlClose", json!({ "db": a }));
        let b2 = SqlBridge::new(dir.clone()); // otro "proceso": lee el fichero de verdad
        let id2 = call(&b2, "sqlOpen", json!({ "name": "x" }))["db"].as_u64().unwrap();
        let rows = call(&b2, "sqlQuery", json!({ "db": id2, "sql": "SELECT n FROM t" }));
        assert_eq!(rows[0]["n"], 42);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn errores_claros() {
        let (b, dir) = bridge();
        for bad in ["", "../x", "a/b", "a\\b", ".oculto", &"x".repeat(65)] {
            assert!(b.handle("sqlOpen", &json!({ "name": bad })).unwrap().is_err(), "{bad}");
        }
        assert!(b.handle("sqlExec", &json!({ "db": 99, "sql": "SELECT 1" })).unwrap().is_err());
        let db = call(&b, "sqlOpen", json!({ "name": "e" }))["db"].as_u64().unwrap();
        assert!(b.handle("sqlExec", &json!({ "db": db, "sql": "NO ES SQL" })).unwrap().is_err());
        assert!(b.handle("sqlExec", &json!({ "db": db, "sql": "SELECT ?", "params": [{ "a": 1 }] })).unwrap().is_err());
        assert!(b.handle("otraCosa", &json!({})).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn base64_ida_y_vuelta() {
        for n in 0..10 {
            let data: Vec<u8> = (0..n as u8).map(|x| x.wrapping_mul(37)).collect();
            assert_eq!(b64_decode(&b64_encode(&data)).unwrap(), data);
        }
        assert_eq!(b64_encode(b"Man"), "TWFu");
        assert_eq!(b64_encode(b"Ma"), "TWE=");
    }

    #[test]
    fn data_dir_saneado() {
        let p = app_data_dir("Mi App/../x");
        assert!(p.ends_with("Mi_App____x"));
        assert!(!p.file_name().unwrap().to_string_lossy().contains(['.', '/', '\\']));
        assert!(app_data_dir("///").ends_with("app"));
    }
}
