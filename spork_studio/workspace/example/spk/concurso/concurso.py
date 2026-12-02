# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    sc = 0.0
    nc = 0.0
    for i in range(1000000):
        premio = random.randrange(3)
        elec = random.randrange(3)
        if premio == elec:
            nc = nc + 1
        else:
            sc = sc + 1
    total = sc + nc
    asc = 100 * sc / total
    anc = 100 * nc / total
    print(f"La probabilidad de ganar cambiando es aprox. un {asc} %, y sin cambiar {anc} %.")
    print(f"La probabilidad de ganar cambiando es aprox. un {round(asc)} %, y sin cambiar {round(anc)} %.")
