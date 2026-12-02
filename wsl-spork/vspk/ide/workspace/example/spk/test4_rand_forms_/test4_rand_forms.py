# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    a = random.random()
    b = random.randrange(10)
    c = random.randrange(5, 15)
    print(f"rand() = {a}")
    print(f"rand(10) = {b}")
    print(f"rand(5,15) = {c}")
    if c < 5:
        print("ERROR: rand(5,15) dio menor a 5")
    else:
        if c > 15:
            print("ERROR: rand(5,15) dio mayor a 15")
        else:
            print("OK: rand(5,15) dentro de rango")
