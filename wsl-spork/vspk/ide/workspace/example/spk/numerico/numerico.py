# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    n = int(input("escribe:\n"))
    arr = map(lambda _: int(_), str.split(input()))
    s = 0
    for a in arr:
        s += a
    print(n * (n + 1) // 2 - s)
