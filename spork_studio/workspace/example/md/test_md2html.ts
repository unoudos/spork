const __out = (...a) => console.log(...a.map(v => typeof v === 'bigint' ? String(v) : v));

function html_escape(s) {
  s = (s).replaceAll("&", () => "&amp;");
  s = (s).replaceAll("<", () => "&lt;");
  s = (s).replaceAll(">", () => "&gt;");
  s = (s).replaceAll("\"", () => "&quot;");
  return s;
}

function inline(s) {
  s = (s).replace(new RegExp("`([^`]+)`", 'g'), "<code>$1</code>");
  s = (s).replace(new RegExp("\\*\\*\\*(.+?)\\*\\*\\*", 'g'), "<strong><em>$1</em></strong>");
  s = (s).replace(new RegExp("___(.+?)___", 'g'), "<strong><em>$1</em></strong>");
  s = (s).replace(new RegExp("\\*\\*(.+?)\\*\\*", 'g'), "<strong>$1</strong>");
  s = (s).replace(new RegExp("__(.+?)__", 'g'), "<strong>$1</strong>");
  s = (s).replace(new RegExp("\\*([^\\*]+)\\*", 'g'), "<em>$1</em>");
  s = (s).replace(new RegExp("_([^_]+)_", 'g'), "<em>$1</em>");
  s = (s).replace(new RegExp("~~(.+?)~~", 'g'), "<del>$1</del>");
  s = (s).replace(new RegExp("!\\[([^\\]]*)\\]\\(([^\\)]+)\\)", 'g'), "<img src=\"$2\" alt=\"$1\">");
  s = (s).replace(new RegExp("\\[([^\\]]+)\\]\\(([^\\)]+)\\)", 'g'), "<a href=\"$2\">$1</a>");
  return s;
}

function is_unordered(line) {
  let t;
  t = (line).trim();
  return (((t).startsWith("- ") || (t).startsWith("* ")) || (t).startsWith("+ "));
}

function is_ordered(line) {
  return (new RegExp("^[0-9]+\\. ").test((line).trim()));
}

function list_content(line) {
  let t;
  t = (line).trim();
  if ((((t).startsWith("- ") || (t).startsWith("* ")) || (t).startsWith("+ "))) {
    return inline((t).slice(2));
  }
  return inline((t).replace(new RegExp("^[0-9]+\\. ", 'g'), ""));
}

function is_table_row(line) {
  let t;
  t = (line).trim();
  return ((t).startsWith("|") && (t).endsWith("|"));
}

function is_table_sep(line) {
  return (new RegExp("^\\|[-| :]+\\|$").test((line).trim()));
}

function parse_table_cells(line) {
  let t, inner;
  t = (line).trim();
  inner = (t).slice(1, ((typeof t === 'string' || Array.isArray(t) ? t.length : t == null ? 0 : typeof t === 'object' ? Object.keys(t).length : String(t).length) - 1));
  return ((inner).split("|")).map((cell) => (cell).trim());
}

function md2html(md) {
  let src, out, in_code, code_buf, code_lang, in_ul, in_ol, in_blockq, in_table, in_thead, para_buf, line, code_text, fence, t, cells, cell;
  src = (md).split("\n");
  out = [];
  in_code = false;
  code_buf = [];
  code_lang = "";
  in_ul = false;
  in_ol = false;
  in_blockq = false;
  in_table = false;
  in_thead = false;
  para_buf = [];
  for (line of src) {
    if (((line).trim()).startsWith("```")) {
      if (in_code) {
        code_text = html_escape((code_buf).join("\n"));
        if (((typeof code_lang === 'string' || Array.isArray(code_lang) ? code_lang.length : code_lang == null ? 0 : typeof code_lang === 'object' ? Object.keys(code_lang).length : String(code_lang).length) > 0)) {
          (out.push(`<pre><code class=\"language-${code_lang}\">${code_text}</code></pre>`), out);
        } else {
          (out.push(`<pre><code>${code_text}</code></pre>`), out);
        }
        in_code = false;
        code_buf = [];
        code_lang = "";
      } else {
        if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
          (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
          para_buf = [];
        }
        if (in_ul) {
          (out.push("</ul>"), out);
          in_ul = false;
        }
        if (in_ol) {
          (out.push("</ol>"), out);
          in_ol = false;
        }
        if (in_blockq) {
          (out.push("</blockquote>"), out);
          in_blockq = false;
        }
        if (in_table) {
          (out.push("</tbody></table>"), out);
          in_table = false;
        }
        in_code = true;
        fence = (line).trim();
        code_lang = (fence).slice(3);
      }
      continue;
    }
    if (in_code) {
      (code_buf.push(line), code_buf);
      continue;
    }
    t = (line).trim();
    if (((typeof t === 'string' || Array.isArray(t) ? t.length : t == null ? 0 : typeof t === 'object' ? Object.keys(t).length : String(t).length) === 0)) {
      if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
        (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
        para_buf = [];
      }
      if (in_ul) {
        (out.push("</ul>"), out);
        in_ul = false;
      }
      if (in_ol) {
        (out.push("</ol>"), out);
        in_ol = false;
      }
      if (in_blockq) {
        (out.push("</blockquote>"), out);
        in_blockq = false;
      }
      if (in_table) {
        (out.push("</tbody></table>"), out);
        in_table = false;
      }
      continue;
    }
    if ((new RegExp("^(---+|\\*\\*\\*+|___+)$").test(t))) {
      if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
        (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
        para_buf = [];
      }
      if (in_ul) {
        (out.push("</ul>"), out);
        in_ul = false;
      }
      if (in_ol) {
        (out.push("</ol>"), out);
        in_ol = false;
      }
      if (in_blockq) {
        (out.push("</blockquote>"), out);
        in_blockq = false;
      }
      if (in_table) {
        (out.push("</tbody></table>"), out);
        in_table = false;
      }
      (out.push("<hr>"), out);
      continue;
    }
    if ((t).startsWith("###### ")) {
      (out.push(`<h6>${inline((t).slice(7))}</h6>`), out);
      continue;
    }
    if ((t).startsWith("##### ")) {
      (out.push(`<h5>${inline((t).slice(6))}</h5>`), out);
      continue;
    }
    if ((t).startsWith("#### ")) {
      (out.push(`<h4>${inline((t).slice(5))}</h4>`), out);
      continue;
    }
    if ((t).startsWith("### ")) {
      (out.push(`<h3>${inline((t).slice(4))}</h3>`), out);
      continue;
    }
    if ((t).startsWith("## ")) {
      (out.push(`<h2>${inline((t).slice(3))}</h2>`), out);
      continue;
    }
    if ((t).startsWith("# ")) {
      (out.push(`<h1>${inline((t).slice(2))}</h1>`), out);
      continue;
    }
    if ((t).startsWith("> ")) {
      if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
        (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
        para_buf = [];
      }
      if (in_ul) {
        (out.push("</ul>"), out);
        in_ul = false;
      }
      if (in_ol) {
        (out.push("</ol>"), out);
        in_ol = false;
      }
      if (in_table) {
        (out.push("</tbody></table>"), out);
        in_table = false;
      }
      if ((!in_blockq)) {
        (out.push("<blockquote>"), out);
        in_blockq = true;
      }
      (out.push(`<p>${inline((t).slice(2))}</p>`), out);
      continue;
    }
    if (is_table_row(t)) {
      if (is_table_sep(t)) {
        continue;
      }
      cells = parse_table_cells(t);
      if ((!in_table)) {
        if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
          (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
          para_buf = [];
        }
        if (in_ul) {
          (out.push("</ul>"), out);
          in_ul = false;
        }
        if (in_ol) {
          (out.push("</ol>"), out);
          in_ol = false;
        }
        in_table = true;
        in_thead = true;
        (out.push("<table><thead><tr>"), out);
        for (cell of cells) {
          (out.push(`<th>${inline(cell)}</th>`), out);
        }
        (out.push("</tr></thead><tbody>"), out);
      } else {
        (out.push("<tr>"), out);
        for (cell of cells) {
          (out.push(`<td>${inline(cell)}</td>`), out);
        }
        (out.push("</tr>"), out);
      }
      continue;
    }
    if (is_unordered(line)) {
      if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
        (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
        para_buf = [];
      }
      if (in_ol) {
        (out.push("</ol>"), out);
        in_ol = false;
      }
      if (in_blockq) {
        (out.push("</blockquote>"), out);
        in_blockq = false;
      }
      if (in_table) {
        (out.push("</tbody></table>"), out);
        in_table = false;
      }
      if ((!in_ul)) {
        (out.push("<ul>"), out);
        in_ul = true;
      }
      (out.push(`<li>${list_content(line)}</li>`), out);
      continue;
    }
    if (is_ordered(line)) {
      if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
        (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
        para_buf = [];
      }
      if (in_ul) {
        (out.push("</ul>"), out);
        in_ul = false;
      }
      if (in_blockq) {
        (out.push("</blockquote>"), out);
        in_blockq = false;
      }
      if (in_table) {
        (out.push("</tbody></table>"), out);
        in_table = false;
      }
      if ((!in_ol)) {
        (out.push("<ol>"), out);
        in_ol = true;
      }
      (out.push(`<li>${list_content(line)}</li>`), out);
      continue;
    }
    if (in_ul) {
      (out.push("</ul>"), out);
      in_ul = false;
    }
    if (in_ol) {
      (out.push("</ol>"), out);
      in_ol = false;
    }
    if (in_blockq) {
      (out.push("</blockquote>"), out);
      in_blockq = false;
    }
    if (in_table) {
      (out.push("</tbody></table>"), out);
      in_table = false;
    }
    (para_buf.push(t), para_buf);
  }
  if (((typeof para_buf === 'string' || Array.isArray(para_buf) ? para_buf.length : para_buf == null ? 0 : typeof para_buf === 'object' ? Object.keys(para_buf).length : String(para_buf).length) > 0)) {
    (out.push(`<p>${inline((para_buf).join(" "))}</p>`), out);
  }
  if (in_ul) {
    (out.push("</ul>"), out);
  }
  if (in_ol) {
    (out.push("</ol>"), out);
  }
  if (in_blockq) {
    (out.push("</blockquote>"), out);
  }
  if (in_table) {
    (out.push("</tbody></table>"), out);
  }
  if (in_code) {
    (out.push(`<pre><code>${html_escape((code_buf).join("\n"))}</code></pre>`), out);
  }
  return (out).join("\n");
}

var md = (await Bun.file("test.md").text());

var html = md2html(md);

(await Bun.write("output.html", ((__v) => (typeof __v === 'string' || ArrayBuffer.isView(__v) || __v instanceof ArrayBuffer || __v instanceof Blob) ? __v : String(__v))(html)));

__out("Guardado en output.html");

