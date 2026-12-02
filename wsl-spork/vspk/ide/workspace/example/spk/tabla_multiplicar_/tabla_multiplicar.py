# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def tabla(n):
    print(f"── Tabla del {n} ──")
    for i in range(1, 11):
        print(f"{n} × {i} = {n * i}")

if __name__ == "__main__":
    tabla(7)
    print("")
    tabla(9)
