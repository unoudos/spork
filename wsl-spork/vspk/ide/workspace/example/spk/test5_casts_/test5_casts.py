# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def clasificar(n):
    if n > 0:
        resultado = "positivo"
    else:
        if n < 0:
            resultado = "negativo"
        else:
            resultado = "cero"
    return resultado

if __name__ == "__main__":
    for n in range(-1, 2):
        valor = int(n)
        texto = str(valor)
        print(f"n = {texto} clase = {clasificar(valor)}")
