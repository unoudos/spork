# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    resultado = sum(map(lambda x: x * x, filter(lambda x: x % 2 == 0, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])))
    print(resultado)
    palabras = (" ").join(map(lambda w: str.upper(w), ["hola", "mundo", "spork"]))
    print(palabras)
