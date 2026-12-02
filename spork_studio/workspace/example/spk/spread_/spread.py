# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def suma3(x, y, z):
    return x + y + z

def total(*nums):
    return sum(nums)

if __name__ == "__main__":
    a = [1, 2, 3]
    b = [0, *a, 4]
    print(b[0])
    print(b[1])
    print(len(b))
    c = [*a, 4, 5]
    print(len(c))
    print(c[3])
    args = [10, 20, 30]
    print(suma3(*args))
    print(suma3(*args))
    print(total(1, 2, 3, 4, 5))
    original = [1, 2, 3]
    copia = [*original]
    copia[0] = 99
    print(original[0])
    print(copia[0])
