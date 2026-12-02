# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    r = range(1, 11)
    print(len(r))
    print((r)[0])
    print((r)[-1])
    pares = list(filter(lambda x: x % 2 == 0, r))
    print(pares)
    cuadrados = list(map(lambda x: x * x, range(1, 6)))
    print(cuadrados)
    print(sum(cuadrados))
