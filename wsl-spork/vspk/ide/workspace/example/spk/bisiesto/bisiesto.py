# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def bisiesto(anno):
    if anno % 4 == 0 and not anno % 100 == 0 or anno % 400 == 0:
        return print(f"el año {anno} es bisiesto")
    else:
        return print(f"el año {anno} es normal")

if __name__ == "__main__":
    bisiesto(1992)
    bisiesto(2015)
