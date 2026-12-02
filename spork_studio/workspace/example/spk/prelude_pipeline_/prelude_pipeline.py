# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
import functools


def _spk_flat(arr):
    return [x for sub in arr for x in sub]

def _spk_chunk(arr, n):
    return [arr[i:i + n] for i in range(0, len(arr), n)]

def _spk_rotate(arr, n):
    if not arr: return arr
    n = n % len(arr)
    return arr[n:] + arr[:n]

def _spk_uniq(arr):
    seen, out = set(), []
    for x in arr:
        k = x if isinstance(x, (int, float, str, bool)) else id(x)
        if k not in seen:
            seen.add(k)
            out.append(x)
    return out

def _spk_mat_new(rows, cols, fill=0):
    return [[fill]*cols for _ in range(rows)]

def _spk_mat_rows(m): return len(m)
def _spk_mat_cols(m): return len(m[0]) if m else 0
def _spk_mat_get(m, r, c): return m[r][c]
def _spk_mat_set(m, r, c, v): m[r][c] = v

def _spk_mat_add(a, b):
    return [[a[r][c]+b[r][c] for c in range(len(a[0]))] for r in range(len(a))]

def _spk_mat_sub(a, b):
    return [[a[r][c]-b[r][c] for c in range(len(a[0]))] for r in range(len(a))]

def _spk_mat_mul(a, b):
    R, K, C = len(a), len(b), len(b[0])
    return [[sum(a[r][k]*b[k][c] for k in range(K)) for c in range(C)] for r in range(R)]

def _spk_mat_scale(m, s):
    return [[m[r][c]*s for c in range(len(m[0]))] for r in range(len(m))]

def _spk_mat_t(m):
    return [[m[r][c] for r in range(len(m))] for c in range(len(m[0]))]

def _spk_mat_eye(n):
    return [[1 if r==c else 0 for c in range(n)] for r in range(n)]

def _spk_mat_trace(m):
    return sum(m[i][i] for i in range(min(len(m), len(m[0]))))

def _spk_mat_print(m):
    for row in m: print('	'.join(str(x) for x in row))

def _spk_mat_eq(a, b):
    if len(a)!=len(b) or len(a[0])!=len(b[0]): return False
    return all(a[r][c]==b[r][c] for r in range(len(a)) for c in range(len(a[0])))

def _spk_cpow(z, n): return z**n

def _spk_conj(z): return z.conjugate()

def _spk_phase(z):
    import cmath as _cm; return _cm.phase(z)

def _spk_magnitude(z): return abs(z)

def _spk_fmt_c(z):
    r = int(z.real) if z.real == int(z.real) else z.real
    i = int(z.imag) if z.imag == int(z.imag) else z.imag
    if i >= 0: return f"{r} + {i}i"
    return f"{r} - {abs(i)}i"

def _spk_upcase_first(s):
    return s[0].upper() + s[1:] if s else s

def _spk_lcm(a, b):
    import math as _m
    return abs(a * b) // _m.gcd(a, b) if a and b else 0

def _spk_sign(x):
    return (x > 0) - (x < 0)

def _spk_cbrt(x):
    r = x ** (1/3) if x >= 0 else -((-x) ** (1/3))
    ri = int(round(r))
    return ri if ri ** 3 == x else r

def _spk_sqrt(x):
    r = x ** 0.5
    return int(r) if r == int(r) else r

def _spk_pow(base, exp):
    r = base ** exp
    return int(r) if isinstance(r, float) and r == int(r) else r

def _spk_clamp(val, lo, hi):
    return max(lo, min(hi, val))

def _spk_is_prime(n):
    if n < 2: return False
    if n == 2: return True
    if n % 2 == 0: return False
    for i in range(3, int(n**0.5)+1, 2):
        if n % i == 0: return False
    return True

class _SpkHash(dict):
    def __getattr__(self, key):
        try: return self[key]
        except KeyError: raise AttributeError(key)
    def __setattr__(self, key, val): self[key] = val

class _SpkList(list):
    def __repr__(self):
        if not self: return '[]'
        return '[ ' + ', '.join(repr(x) for x in self) + ' ]'
    def __str__(self):
        return self.__repr__()

def _spk_hour():
    import time as _t; return _t.localtime().tm_hour

def _spk_minute():
    import time as _t; return _t.localtime().tm_min

def _spk_second():
    import time as _t; return _t.localtime().tm_sec

def _spk_year():
    import time as _t; return _t.localtime().tm_year

def _spk_month():
    import time as _t; return _t.localtime().tm_mon

def _spk_day():
    import time as _t; return _t.localtime().tm_mday

def _spk_any_q(arr, pred):
    return any(pred(x) for x in arr)

def _spk_all_q(arr, pred):
    return all(pred(x) for x in arr)

def _spk_zip(*arrays):
    return [list(row) for row in zip(*arrays)]

def _spk_group_by(arr, fn):
    result = {}
    for x in arr:
        k = fn(x)
        if k not in result: result[k] = []
        result[k].append(x)
    return result

def _spk_partition(arr, fn):
    yes, no = [], []
    for x in arr:
        (yes if fn(x) else no).append(x)
    return [yes, no]

def _spk_tally(arr):
    result = {}
    for x in arr:
        result[x] = result.get(x, 0) + 1
    return result

def _spk_count_by(arr, fn):
    result = {}
    for x in arr:
        k = fn(x)
        k = str(k).lower() if isinstance(k, bool) else k
        result[k] = result.get(k, 0) + 1
    return result

def _spk_flat_map_deep(arr, fn):
    result = []
    def _go(x):
        v = fn(x)
        if isinstance(v, list):
            for item in v: _go(item)
        else: result.append(v)
    for x in arr: _go(x)
    return result

def _spk_flatten_deep(arr):
    result = []
    def _go(x):
        if isinstance(x, list):
            for item in x: _go(item)
        else: result.append(x)
    for x in arr: _go(x)
    return result

def _spk_tap(val, fn):
    fn(val)
    return val

def _spk_shuffle_copy(arr):
    import random as _r
    a = list(arr)
    _r.shuffle(a)
    return a

def _spk_to_csv(rows):
    if not rows: return ''
    import io as _io_mod, csv as _csv_mod
    buf = _io_mod.StringIO()
    w = _csv_mod.DictWriter(buf, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
    return buf.getvalue().rstrip('\n')

def _spk_from_csv(s):
    if not s: return []
    import io as _io_mod, csv as _csv_mod
    buf = _io_mod.StringIO(s)
    return list(_csv_mod.DictReader(buf))

# ── bitwise ──────────────────────────────────────────────────────────
def _spk_bit_and(a, b): return a & b
def _spk_bit_or(a, b):  return a | b
def _spk_bit_xor(a, b): return a ^ b
def _spk_bit_not(a):    return ~a
def _spk_shl(a, b):     return a << b
def _spk_shr(a, b):     return a >> b

# ── numeric predicates ───────────────────────────────────────────────
def _spk_is_nan_q(x):    return x != x
def _spk_is_inf_q(x):    return math.isinf(x)
def _spk_is_finite_q(x): return math.isfinite(x)
def _spk_is_nil(x):      return x is None

# ── array extras ─────────────────────────────────────────────────────
def _spk_size(arr): return sum(1 for x in arr if x is not None)
def _spk_index(arr, val):
    try: return arr.index(val)
    except ValueError: return -1
def _spk_sorted(*args):
    if len(args) == 1 and hasattr(args[0], '__iter__') and not isinstance(args[0], str):
        return sorted(args[0])
    return sorted(args)
def _spk_array(it):
    if hasattr(it, '__iter__') and not isinstance(it, str):
        return _SpkList(it)
    return _SpkList([it])

# ── hash utils ───────────────────────────────────────────────────────
def _spk_pick(h, *keys): return {k: h[k] for k in keys if k in h}
def _spk_omit(h, *keys): return {k: v for k, v in h.items() if k not in keys}
def _spk_assoc(h, k, v): return {**h, k: v}
def _spk_dissoc(h, *keys): return {k2: v for k2, v in h.items() if k2 not in keys}
def _spk_merge_b(a, b): return {**a, **b}
def _spk_rename_key(h, old, new_k):
    result = dict(h)
    if old in result: result[new_k] = result.pop(old)
    return result
def _spk_deep_get(h, path):
    parts = path.split('.')
    cur = h
    for p in parts:
        if not isinstance(cur, dict): return None
        cur = cur.get(p)
    return cur
def _spk_deep_set(h, path, val):
    import copy as _cp
    result = _cp.deepcopy(h)
    parts = path.split('.')
    cur = result
    for p in parts[:-1]: cur = cur.setdefault(p, {})
    cur[parts[-1]] = val
    return result
def _spk_from_json_ht(s): return json.loads(s)

# ── string extras ────────────────────────────────────────────────────
def _spk_center(s, n, fill=' '): return s.center(n, fill)
def _spk_count_substr(s, sub): return s.count(sub)
def _spk_word_wrap(s, width):
    words = s.split()
    lines, line = [], []
    for w in words:
        if line and len(' '.join(line + [w])) > width:
            lines.append(' '.join(line)); line = [w]
        else: line.append(w)
    if line: lines.append(' '.join(line))
    return '\n'.join(lines)
def _spk_format(tmpl, *args): return tmpl.format(*args)

# ── higher-order / closures ──────────────────────────────────────────
def _spk_call(fn, *args): return fn(*args)
def _spk_invoke(fn, *args): return fn(*args)
def _spk_partial(fn, *args):
    import functools as _ft; return _ft.partial(fn, *args)
def _spk_compose(*fns):
    def _c(x):
        for f in reversed(fns): x = f(x)
        return x
    return _c
def _spk_pipe_fn(*fns):
    def _p(x):
        for f in fns: x = f(x)
        return x
    return _p
def _spk_each_with_index(arr, fn):
    for i, x in enumerate(arr): fn(x, i)
def _spk_each_slice(arr, n, fn):
    for i in range(0, len(arr), n): fn(arr[i:i+n])
def _spk_group_by_key(arr, key):
    result = {}
    for x in arr: result.setdefault(x[key], []).append(x)
    return result
def _spk_reduce_compat(arr, fn, init=None):
    import functools as _ft
    return _ft.reduce(fn, arr) if init is None else _ft.reduce(fn, arr, init)

# ── debug ────────────────────────────────────────────────────────────
import sys as _sys
def _spk_debug(*args):   print(*args, file=_sys.stderr)
def _spk_verbose(*args): print(*args, file=_sys.stderr)

# ── filesystem ───────────────────────────────────────────────────────
import os as _os, shutil as _shu
def _spk_mkdir(p):      _os.makedirs(p, exist_ok=True)
def _spk_deltree(p):    _shu.rmtree(p, ignore_errors=True)
def _spk_f_write(p, s): open(p, 'w', encoding='utf-8').write(s)
def _spk_f_read(p):     return open(p, encoding='utf-8').read()
def _spk_f_append(p, s):open(p, 'a', encoding='utf-8').write(s)
def _spk_f_copy(src, dst): _shu.copy2(src, dst)
def _spk_f_move(src, dst): _shu.move(src, dst)
def _spk_f_rename(p, new_name):
    _os.rename(p, _os.path.join(_os.path.dirname(p), new_name))
def _spk_f_delete(p):   _os.remove(p)
def _spk_file_exists_q(p): return _os.path.isfile(p)
def _spk_dir_exists_q(p):  return _os.path.isdir(p)
def _spk_dir_list(p):
    return [e for e in _os.listdir(p) if _os.path.isdir(_os.path.join(p, e))]
def _spk_dir_list_files(p):
    return [e for e in _os.listdir(p) if _os.path.isfile(_os.path.join(p, e))]
def _spk_dir_move_q(src, dst): _shu.move(src, dst)

# ── path utils ───────────────────────────────────────────────────────
def _spk_path_join(*parts): return _os.path.join(*parts)
def _spk_path_dir(p):  return _os.path.dirname(p)
def _spk_path_base(p): return _os.path.basename(p)
def _spk_path_ext(p):  return _os.path.splitext(p)[1]
def _spk_path_stem(p): return _os.path.splitext(_os.path.basename(p))[0]
def _spk_path_abs(p):  return _os.path.abspath(p)
def _spk_path_relative(p, base='.'): return _os.path.relpath(p, base)

# ── cwd / script dir ────────────────────────────────────────────────
def _spk_cd(p):  _os.chdir(p)
def _spk_pwd():  return _os.getcwd()
def _spk_script_dir():
    try:
        import inspect as _ins
        f = _ins.stack()[-1].filename
        return _os.path.dirname(_os.path.abspath(f)) if f != '<string>' else _os.getcwd()
    except Exception:
        return _os.getcwd()


def check(nombre, obtenido, esperado):
    global ok, err
    so = json.dumps(obtenido)
    se = json.dumps(esperado)
    if so == se:
        print("  ✔ " + nombre)
        ok = ok + 1
    else:
        print("  ✘ " + nombre)
        print("      esperado: " + se)
        print("      obtenido: " + so)
        err = err + 1

def check_cerca(nombre, obtenido, esperado):
    global ok, err
    diff = obtenido - esperado
    if diff < 0:
        diff = diff * -1
    if diff < 0.001:
        print("  ✔ " + nombre)
        ok = ok + 1
    else:
        print("  ✘ " + nombre)
        print("      esperado: " + str(esperado))
        print("      obtenido: " + str(obtenido))
        err = err + 1

if __name__ == "__main__":
    ok = 0
    err = 0
    nums = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5]
    p1 = _SpkHash({"nombre": "Ana", "edad": 30})
    p2 = _SpkHash({"nombre": "Luis", "edad": 25})
    p3 = _SpkHash({"nombre": "Eva", "edad": 35})
    personas = [p1, p2, p3]
    print("")
    print("── Funciones existentes ─────────────────────────────────────────")
    check("map", list(map(lambda _: _ * 2, nums)), [6, 2, 8, 2, 10, 18, 4, 12, 10, 6, 10])
    check("filter", list(filter(lambda _: _ > 4, nums)), [5, 9, 6, 5, 5])
    check("sort", sorted([3, 1, 2]), [1, 2, 3])
    check("sort_by", list(map(lambda _: _.nombre, sorted(personas, key=lambda _: _.edad))), ["Luis", "Ana", "Eva"])
    check("uniq", _spk_uniq([1, 2, 2, 3, 3, 3]), [1, 2, 3])
    check("reverse_a", list(reversed([1, 2, 3])), [3, 2, 1])
    check("flatten", _spk_flatten_deep([[1, 2], [3, [4, 5]]]), [1, 2, 3, 4, 5])
    check("compact", [_x for _x in [1, None, 2, None, 3] if _x is not None], [1, 2, 3])
    check("take", (nums)[:(3)], [3, 1, 4])
    check("drop", (nums)[(8):], [5, 3, 5])
    check("first", (nums)[0], 3)
    check("last", (nums)[-1], 5)
    check("sum", sum([1, 2, 3, 4, 5]), 15)
    check("product", functools.reduce(lambda a, b: a * b, [1, 2, 3, 4], 1), 24)
    check("min_a", min(nums), 1)
    check("max_a", max(nums), 9)
    check("count", len(nums), 11)
    check("count fn", sum(1 for _x in nums if (lambda _: _ > 4)(_x)), 5)
    check("find", next((_x for _x in nums if (lambda _: _ > 4)(_x)), None), 5)
    check("any_q", any((lambda _: _ > 8)(_x) for _x in nums), True)
    check("all_q", all((lambda _: _ > 0)(_x) for _x in [1, 2, 3]), True)
    check("flat_map", [_y for _x in [1, 2, 3] for _y in (lambda _: [_, _ * 10])(_x)], [1, 10, 2, 20, 3, 30])
    check("chunk", _spk_chunk([1, 2, 3, 4, 5, 6], 2), [[1, 2], [3, 4], [5, 6]])
    check("join", (", ").join(str(_x) for _x in [1, 2, 3]), "1, 2, 3")
    check("intersection", [_x for _x in [1, 2, 3, 4] if _x in [2, 4, 6]], [2, 4])
    check("union", list(dict.fromkeys([1, 2, 3] + [3, 4, 5])), [1, 2, 3, 4, 5])
    check("difference", [_x for _x in [1, 2, 3, 4] if _x not in [2, 4]], [1, 3])
    check("zip", [list(row) for row in zip([1, 2, 3], [4, 5, 6])], [[1, 4], [2, 5], [3, 6]])
    check("zip_hash", _SpkHash(dict(zip(["a", "b", "c"], [1, 2, 3]))), _SpkHash({"a": 1, "b": 2, "c": 3}))
    check("rotate", _spk_rotate([1, 2, 3, 4, 5], 2), [3, 4, 5, 1, 2])
    check("fill", [0] * (3), [0, 0, 0])
    check("reduce", functools.reduce(lambda a, b: a + b, [1, 2, 3, 4, 5]), 15)
    check("shuffle size", len(_spk_shuffle_copy([1, 2, 3])), 3)
    tally_r = _spk_tally(["a", "b", "a"])
    check("tally a", tally_r["a"], 2)
    check("tally b", tally_r["b"], 1)
    group_r = _spk_group_by([1, 2, 3, 4], lambda _: _ % 2)
    check("group_by 0", group_r[0], [2, 4])
    check("group_by 1", group_r[1], [1, 3])
    count_r = _spk_count_by([1, 2, 3, 4, 5], lambda _: _ > 3)
    check("count_by f", count_r["false"], 3)
    check("count_by t", count_r["true"], 2)
    zh = _SpkHash(dict(zip(["a", "b", "c"], [1, 2, 3])))
    check("zip_hash a", zh["a"], 1)
    check("zip_hash c", zh["c"], 3)
    print("")
    print("── Funciones nuevas ─────────────────────────────────────────────")
    part = _spk_partition([1, 2, 3, 4, 5, 6], lambda _: _ > 3)
    check("partition ok", part[0], [4, 5, 6])
    check("partition ko", part[1], [1, 2, 3])
    check("none_q t", not any((lambda _: _ > 10)(_x) for _x in [1, 2, 3]), True)
    check("none_q f", not any((lambda _: _ > 2)(_x) for _x in [1, 2, 3]), False)
    check("min_by", min(personas, key=lambda _: _.edad).nombre, "Luis")
    check("max_by", max(personas, key=lambda _: _.edad).nombre, "Eva")
    check("find_index", next((_i for _i, _x in enumerate([10, 20, 30, 40]) if (lambda _: _ > 25)(_x)), -1), 2)
    check("index_of_q", next((_i for _i, _x in enumerate([10, 20, 30, 40]) if (lambda _: _ == 20)(_x)), -1), 1)
    freq = _spk_tally([1, 2, 2, 3, 3, 3])
    check("frequencies 1", freq[1], 1)
    check("frequencies 2", freq[2], 2)
    check("frequencies 3", freq[3], 3)
    check("sum_by", sum((lambda _: _.edad)(_x) for _x in personas), 90)
    check_cerca("average", (sum([1, 2, 3, 4, 5]) / len([1, 2, 3, 4, 5])), 3.0)
    check_cerca("avg_by", (sum((lambda _: _.edad)(_x) for _x in personas) / len(personas)), 30.0)
    check("zip_with", [(lambda x, y: x + y)(a, b) for a, b in zip([1, 2, 3], [10, 20, 30])], [11, 22, 33])
    check("sliding", [[1, 2, 3, 4, 5][_i:_i+(3)] for _i in range(len([1, 2, 3, 4, 5]) - (3) + 1)], [[1, 2, 3], [2, 3, 4], [3, 4, 5]])
    check("flat_map_deep", _spk_flat_map_deep([[1, [2]], [3]], lambda _: _), [1, 2, 3])
    check("to_pairs", [[_i, _x] for _i, _x in enumerate([10, 20, 30])], [[0, 10], [1, 20], [2, 30]])
    fp = dict([["a", 1], ["b", 2]])
    check("from_pairs a", fp["a"], 1)
    check("from_pairs b", fp["b"], 2)
    check("tap", _spk_tap([1, 2, 3], lambda _: _), [1, 2, 3])
    check("each orig", (lambda _arr: (_arr, [(lambda _: _ * 0)(_x) for _x in _arr])[0])([1, 2, 3]), [1, 2, 3])
    print("")
    print("── Pipelines encadenados ────────────────────────────────────────")
    check("pipeline base", list(map(lambda _: _ * 2, sorted(list(filter(lambda _: _ > 3, _spk_uniq([3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5])))))), [8, 10, 12, 18])
    check("pipeline objs", (", ").join(str(_x) for _x in list(map(lambda _: _.nombre + " (" + str(_.edad) + ")", sorted(personas, key=lambda _: _.edad)))), "Luis (25), Ana (30), Eva (35)")
    check("pipeline part", _spk_partition(range(1, 10), lambda _: _ % 2 == 0), [[2, 4, 6, 8], [1, 3, 5, 7, 9]])
    check("pipeline sum_by", sum((lambda _: _.edad)(_x) for _x in list(filter(lambda _: _.edad > 25, personas))), 65)
    check("pipeline sliding", list(map(lambda _: _[0] + _[1], [[1, 2, 3, 4, 5][_i:_i+(2)] for _i in range(len([1, 2, 3, 4, 5]) - (2) + 1)])), [3, 5, 7, 9])
    print("")
    print("── Resultado ────────────────────────────────────────────────────")
    print("  Total:   " + str(ok + err))
    print("  Passed:  " + str(ok))
    print("  Failed:  " + str(err))
    print("")
