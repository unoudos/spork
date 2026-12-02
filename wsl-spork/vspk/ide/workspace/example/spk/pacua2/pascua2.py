# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    print("Indique el año a calcular")
    anio = int(input())
    _sw0 = anio
    if (_sw0 >= 1583 and _sw0 < 1700):
        M = 22
        N = 2
    elif (_sw0 >= 1700 and _sw0 < 1800):
        M = 23
        N = 3
    elif (_sw0 >= 1800 and _sw0 < 1900):
        M = 23
        N = 4
    elif (_sw0 >= 1900 and _sw0 < 2100):
        M = 24
        N = 5
    elif (_sw0 >= 2100 and _sw0 < 2200):
        M = 24
        N = 6
    elif (_sw0 >= 2200 and _sw0 < 2300):
        M = 25
        N = 0
    else:
        print("Error: el algoritmo de Gauss solo es válido para años entre 1583 y 2299")
        exitp(0)
    a = anio % 19
    b = anio % 4
    c = anio % 7
    d = (19 * a + M) % 30
    e = (2 * b + 4 * c + 6 * d + N) % 7
    if d + e < 10:
        dia = d + e + 22
        mes = "Marzo"
    else:
        dia = d + e - 9
        mes = "Abril"
    if d + e - 9 == 25 and mes == "Abril" and d == 28 and e == 6 and a > 10:
        dia = 18
    if d + e - 9 == 26 and mes == "Abril":
        dia = 19
    print(f"Domingo de pascuas cae {dia} de {mes}")
