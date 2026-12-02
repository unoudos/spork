# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def saludar(nombre):
    return print(f"""Hola, {nombre}!""")

if __name__ == "__main__":
    print("Hola desde Spork con llaves!")
    print("")
    saludar("mundo")
    print("")
    if 5 > 3:
        print("cinco es mayor que tres")
    else:
        print("esto no pasará")
    print("")
    print("")
    print(-2 ** 4)
    print("")
    letras = ["a", "b", "c", "d"]
    print(letras)
    print("")
    print("")
    print(" ")
    coordenadas = (10, 20, 30)
    lat, lon, alt = coordenadas
    print(f"""Latitud: {lat}""")
    print(" ")
    x = 3
    y = 5
    print("Operadores Relacionales")
    print(f"""x==y = {x == y}""")
    print(f"""x!=y = {x != y}""")
    print(f"""x>y  = {x > y}""")
    print(f"""x<y  = {x < y} """)
    print(f"""x>=y = {x >= y}""")
    print(f"""x<=y = {x <= y}""")
