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

if __name__ == "__main__":
    print(_spk_flat([[1, 2], [3, 4], [5, 6]]))
    c = _spk_chunk([1, 2, 3, 4, 5, 6], 2)
    print(len(c))
    print(c[0][0])
    print(c[0][1])
    rot = _spk_rotate([1, 2, 3, 4, 5], 2)
    print(rot[0])
    print(rot[1])
    print(_spk_uniq([3, 1, 4, 1, 5, 9, 2, 6, 5, 3]))
    nums = [2, 4, 6, 8]
    print(_spk_any_q(nums, lambda x: x > 7))
    print(_spk_all_q(nums, lambda x: x % 2 == 0))
    print(functools.reduce(lambda acc, x: acc + x, [1, 2, 3, 4], 10))
    z = [list(row) for row in zip([1, 2, 3], ["a", "b", "c"])]
    print(z[0][0])
    print(z[0][1])
    print(z[2][0])
