# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


# ── lib: geometria ─────────────────────────────────────────
# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def area_circulo(r):
    return 3.14159 * r * r

def area_rectangulo(w, h):
    return w * h

def area_triangulo(base, altura):
    return base * altura / 2

def perimetro_circulo(r):
    return 2 * 3.14159 * r

def hipotenusa(a, b):
    return (a ** 2 + b ** 2) ** 0.5


if __name__ == "__main__":
    radio = 7
    print("desde aqui")
    print(f"""Radio: {radio}""")
    print(f"""Área:  {area_circulo(radio)}""")
    print(f"""Perim: {perimetro_circulo(radio)}""")
    lado = hipotenusa(5, 12)
    print(f"""Hipotenusa 5,12: {lado}""")
