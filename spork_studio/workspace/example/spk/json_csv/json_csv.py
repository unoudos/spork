# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
import csv as _csv_mod
import io as _io_mod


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

if __name__ == "__main__":
    datos = {"nombre": "Ana", "edad": 30, "ciudad": "Madrid"}
    json_str = json.dumps(datos)
    print(json_str)
    parsed = json.loads(json_str)
    print(parsed["nombre"])
    filas = [{"nombre": "Ana", "edad": 30}, {"nombre": "Bob", "edad": 25}]
    csv = _spk_to_csv(filas)
    print(csv)
    recuperado = _spk_from_csv(csv)
    print(len(recuperado))
