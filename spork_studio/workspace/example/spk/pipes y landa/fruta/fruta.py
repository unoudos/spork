# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    frutas = ["manzana", "pera", "naranja", "kiwi"]
    precios = {"manzana": 1.5, "pera": 2.0, "naranja": 0.8, "kiwi": 3.5}
    caro = list(filter(lambda n: precios[n] > 1.2, frutas))
    print(f"Frutas caras: {(", ").join(str(x) for x in caro)}")
    total = sum(list(precios.values()))
    print(f"Total: {total}")
    ordenados = sorted(frutas, key=lambda f: precios[f])
    print(f"Por precio: {(", ").join(str(x) for x in ordenados)}")
