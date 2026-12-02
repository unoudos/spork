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
    print("=== gcd / lcm ===")
    print(f"gcd(12, 18) = {math.gcd(12, 18)}")
    print(f"lcm(4, 6)   = {_spk_lcm(4, 6)}")
    print(f"lcm(21, 6)  = {_spk_lcm(21, 6)}")
    print("")
    print("=== truncate / sign / cbrt ===")
    print(f"truncate(3.9)   = {math.trunc(3.9)}")
    print(f"truncate(-3.9)  = {math.trunc(-3.9)}")
    print(f"sign(-42)       = {_spk_sign(-42)}")
    print(f"sign(0)         = {_spk_sign(0)}")
    print(f"sign(42)        = {_spk_sign(42)}")
    print(f"cbrt(27)        = {_spk_cbrt(27)}")
    print(f"cbrt(-8)        = {_spk_cbrt(-8)}")
    print("")
    print("=== deg_to_rad / rad_to_deg ===")
    print(f"deg_to_rad(180) = {fmt(math.radians(180))}")
    print(f"rad_to_deg(PI)  = {fmt(math.degrees(math.pi))}")
    print("")
    print("=== divmod ===")
    resultado = divmod(17, 5)
    print(f"divmod(17, 5) = [{resultado[0]}, {resultado[1]}]")
    print("")
    print("=== Constantes ===")
    print(f"PI  = {fmt(math.pi)}")
    print(f"E   = {fmt(math.e)}")
    print(f"TAU = {fmt(math.tau)}")
    print(f"INF > 1000000 ? {math.inf > 1000000}")
    print(f"NAN == NAN ?    {math.nan == math.nan}")
    print("")
    print("=== Combinando todo (perímetro de círculo) ===")
    radio = 5
    perimetro = math.tau * radio
    print(f"Perímetro (r=5): {fmt(perimetro)}")
