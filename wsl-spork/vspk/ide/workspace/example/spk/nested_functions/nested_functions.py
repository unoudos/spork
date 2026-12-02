# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def factorial(n):
    if n <= 1:
        return 1
    return n * factorial(n - 1)

def procesar(arr):
    doble = lambda x: x * 2
    return list(map(doble, arr))

def make_adder(n):
    return lambda x: x + n

def compose(f, g):
    return lambda x: f(g(x))

if __name__ == "__main__":
    print(factorial(1))
    print(factorial(5))
    print(factorial(10))
    print(procesar([1, 2, 3, 4]))
    add5 = make_adder(5)
    print(add5(3))
    print(add5(10))
    double = lambda x: x * 2
    inc = lambda x: x + 1
    double_then_inc = compose(inc, double)
    print(double_then_inc(4))
    print(double_then_inc(7))
