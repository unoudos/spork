# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    limite = int(input("Dime el número máximo: "))
    primos = [2]
    for i in range(2, limite + 1):
        for j in primos:
            if i % j == 0:
                break
            else:
                if i // j < j:
                    primos.append(i)
                    break
    print(primos)
