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
    nums = [1, 2, 3, 4, 5]
    print((nums)[0])
    print((nums)[-1])
    print(len(nums))
    print(sorted([3, 1, 4, 1, 5]))
    print(_spk_uniq([1, 1, 2, 2, 3]))
    print(sum(nums))
    print(list(map(lambda x: x * 2, nums)))
    print(list(filter(lambda x: x > 2, nums)))
    print(next((x for x in nums if (lambda x: x > 3)(x)), None))
    print((", ").join(str(x) for x in nums))
    print((nums)[:(3)])
    print((nums)[(2):])
    print(_spk_flat([[1, 2], [3, 4]]))
    print([list(row) for row in zip([1, 2], [3, 4])])
    print(list(reversed(nums)))
    print(_spk_any_q(nums, lambda x: x > 4))
    print(_spk_all_q(nums, lambda x: x > 0))
    print(sum(1 for x in nums if (lambda x: x > 2)(x)))
    print(functools.reduce(lambda acc, x: acc + x, nums))
