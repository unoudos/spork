# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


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

class _SpkList(list):
    def __repr__(self):
        if not self: return '[]'
        return '[ ' + ', '.join(repr(x) for x in self) + ' ]'
    def __str__(self):
        return self.__repr__()

def _spk_array(it):
    return _SpkList(it)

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
        result[k] = result.get(k, 0) + 1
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

def fmt(n):
    return round(n, 4)

if __name__ == "__main__":
    print("=== mat_new / mat_get / mat_set ===")
    m = _spk_mat_new(2, 3, 0)
    print(f"Filas: {_spk_mat_rows(m)}, Columnas: {_spk_mat_cols(m)}")
    _spk_mat_set(m, 0, 0, 1)
    _spk_mat_set(m, 0, 1, 2)
    _spk_mat_set(m, 0, 2, 3)
    _spk_mat_set(m, 1, 0, 4)
    _spk_mat_set(m, 1, 1, 5)
    _spk_mat_set(m, 1, 2, 6)
    print(f"m[0][2] = {_spk_mat_get(m, 0, 2)}")
    print(f"m[1][0] = {_spk_mat_get(m, 1, 0)}")
    print("")
    print("=== mat_add / mat_sub ===")
    a = _spk_mat_new(2, 2, 0)
    _spk_mat_set(a, 0, 0, 1)
    _spk_mat_set(a, 0, 1, 2)
    _spk_mat_set(a, 1, 0, 3)
    _spk_mat_set(a, 1, 1, 4)
    b = _spk_mat_new(2, 2, 0)
    _spk_mat_set(b, 0, 0, 5)
    _spk_mat_set(b, 0, 1, 6)
    _spk_mat_set(b, 1, 0, 7)
    _spk_mat_set(b, 1, 1, 8)
    suma = _spk_mat_add(a, b)
    print(f"a+b [0][0]={_spk_mat_get(suma, 0, 0)} [0][1]={_spk_mat_get(suma, 0, 1)} [1][0]={_spk_mat_get(suma, 1, 0)} [1][1]={_spk_mat_get(suma, 1, 1)}")
    resta = _spk_mat_sub(b, a)
    print(f"b-a [0][0]={_spk_mat_get(resta, 0, 0)} [0][1]={_spk_mat_get(resta, 0, 1)} [1][0]={_spk_mat_get(resta, 1, 0)} [1][1]={_spk_mat_get(resta, 1, 1)}")
    print("")
    print("=== mat_mul (2x2 por 2x2) ===")
    prod = _spk_mat_mul(a, b)
    print(f"a*b [0][0]={_spk_mat_get(prod, 0, 0)} [0][1]={_spk_mat_get(prod, 0, 1)} [1][0]={_spk_mat_get(prod, 1, 0)} [1][1]={_spk_mat_get(prod, 1, 1)}")
    print("")
    print("=== mat_scale / mat_t ===")
    escalada = _spk_mat_scale(a, 10)
    print(f"a*10 [0][0]={_spk_mat_get(escalada, 0, 0)} [1][1]={_spk_mat_get(escalada, 1, 1)}")
    transp = _spk_mat_t(a)
    print(f"transpuesta(a) [0][1]={_spk_mat_get(transp, 0, 1)} [1][0]={_spk_mat_get(transp, 1, 0)}")
    print("")
    print("=== mat_eye / mat_trace ===")
    identidad = _spk_mat_eye(3)
    print(f"eye(3) diagonal: [0][0]={_spk_mat_get(identidad, 0, 0)} [1][1]={_spk_mat_get(identidad, 1, 1)} [0][1]={_spk_mat_get(identidad, 0, 1)}")
    print(f"trace(a) = {_spk_mat_trace(a)}")
    print("")
    print("=== mat_eq ===")
    c = _spk_mat_new(2, 2, 0)
    _spk_mat_set(c, 0, 0, 1)
    _spk_mat_set(c, 0, 1, 2)
    _spk_mat_set(c, 1, 0, 3)
    _spk_mat_set(c, 1, 1, 4)
    print(f"a == c (mismos valores) ? {_spk_mat_eq(a, c)}")
    print(f"a == b (distintos)      ? {_spk_mat_eq(a, b)}")
    print("")
    print("=== mat_print ===")
    _spk_mat_print(a)
    print("")
    print("=== complex / fmt_c ===")
    z1 = complex(3, 4)
    print(f"z1 = {_spk_fmt_c(z1)}")
    z2 = complex(1, -2)
    print(f"z2 = {_spk_fmt_c(z2)}")
    print("")
    print("=== magnitude / phase ===")
    print(f"magnitude(z1) = {fmt(_spk_magnitude(z1))}")
    print(f"phase(z1)     = {fmt(_spk_phase(z1))}")
    print("")
    print("=== conj ===")
    conjugado = _spk_conj(z1)
    print(f"conj(z1) = {_spk_fmt_c(conjugado)}")
    print("")
    print("=== cpow ===")
    uno_al_cuadrado = _spk_cpow(complex(1, 0), 2)
    print(f"1^2 = {_spk_fmt_c(uno_al_cuadrado)}")
    i_al_cuadrado = _spk_cpow(complex(0, 1), 2)
    print(f"i^2 = {_spk_fmt_c(i_al_cuadrado)}")
