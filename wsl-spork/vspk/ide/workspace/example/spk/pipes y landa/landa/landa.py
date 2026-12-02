# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
import functools


if __name__ == "__main__":
    doble = lambda x: x * 2
    cuadrado = lambda x: x ** 2
    sumar = lambda a, b: a + b
    nums = range(1, 6)
    print(f"Original:  {(", ").join(str(x) for x in nums)}")
    print(f"Dobles:    {(", ").join(str(x) for x in list(map(doble, nums)))}")
    print(f"Cuadrados: {(", ").join(str(x) for x in list(map(cuadrado, nums)))}")
    print(f"Suma total: {functools.reduce(sumar, nums)}")
    compose = lambda f, g: lambda x: f(g(x))
    dobleCuadrado = compose(doble, cuadrado)
    print(f"doble(cuadrado(3)) = {dobleCuadrado(3)}")
