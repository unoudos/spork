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
    if __name__ == "__main__":
        print("=== Geometría ===")
        print(f"""Área círculo r=5:        {area_circulo(5)}""")
        print(f"""Área rectángulo 4×6:     {area_rectangulo(4, 6)}""")
        print(f"""Área triángulo b=3 h=4:  {area_triangulo(3, 4)}""")
        print(f"""Perímetro círculo r=5:   {perimetro_circulo(5)}""")
        print(f"""Hipotenusa 3,4:          {hipotenusa(3, 4)}""")
