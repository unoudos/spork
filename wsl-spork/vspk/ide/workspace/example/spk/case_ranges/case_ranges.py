# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def clasificar(n):
    _sw0 = n
    if _sw0 == 1:
        return "uno"
    elif _sw0 == 2 or _sw0 == 3:
        return "dos o tres"
    elif _sw0 == 4 or _sw0 == 5 or _sw0 == 6 or _sw0 == 7 or _sw0 == 8 or _sw0 == 9 or _sw0 == 10:
        return "entre 4 y 10"
    else:
        return "otro"

def dia_tipo(dia):
    _sw1 = dia
    if _sw1 == "lunes" or _sw1 == "martes" or _sw1 == "miércoles" or _sw1 == "jueves" or _sw1 == "viernes":
        return "laborable"
    elif _sw1 == "sábado" or _sw1 == "domingo":
        return "fin de semana"
    else:
        return "desconocido"

if __name__ == "__main__":
    print(clasificar(1))
    print(clasificar(2))
    print(clasificar(3))
    print(clasificar(7))
    print(clasificar(99))
    print(dia_tipo("martes"))
    print(dia_tipo("domingo"))
    print(dia_tipo("festivo"))
