# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
import functools


def suma(a, b):
    return a + b

def saludar(nombre = "mundo"):
    return f"Hola, {nombre}"

def total(*nums):
    return functools.reduce(lambda a, b: a + b, nums)

async def esperar(x):
    return x * 2

def cuadrado(x):
    return x * x

def cubo(x):
    return x * x * x

if __name__ == "__main__":
    print(suma(3, 4))
    print(saludar("Victor"))
    print(saludar())
    print(total(1, 2, 3, 4, 5))
    print(cuadrado(4))
    print(cubo(3))
