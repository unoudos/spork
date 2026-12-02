# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def suma(a, b):
    return a + b

def saluda(nombre = "mundo"):
    return f"Hola {nombre}!"

def factorial(n):
    if n <= 1:
        return 1
    else:
        return n * factorial(n - 1)

def variadic(*args):
    return sum(args)

if __name__ == "__main__":
    print(suma(3, 4))
    print(saluda())
    print(saluda("Spork"))
    print(factorial(5))
    print(variadic(1, 2, 3, 4))
    doble = lambda x: x * 2
    print(doble(7))
    cuadrado = lambda x: x ** 2
    print(list(map(cuadrado, [1, 2, 3, 4])))
