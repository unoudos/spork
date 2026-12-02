# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def make_counter():
    count = 0
    def _closure1():
        nonlocal count
        count += 1
        return count
    return _closure1

def multiplier(factor):
    return lambda x: x * factor

def apply(f, x):
    return f(x)

if __name__ == "__main__":
    c = make_counter()
    print(c())
    print(c())
    print(c())
    triple = multiplier(3)
    print(triple(4))
    print(triple(7))
    print(apply(lambda n: n * n, 5))
