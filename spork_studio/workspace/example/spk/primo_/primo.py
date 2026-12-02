# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def es_primo(n):
    if n <= 1:
        return False
    for i in range(2, int(n ** 0.5) + 1):
        if n % i == 0:
            return False
    return True

def es_primo2(n):
    if n <= 1:
        return False
    i = 2
    while i <= int(n ** 0.5):
        if n % i == 0:
            return False
        i = i + 1
    return True

if __name__ == "__main__":
    p = 3
    print(f"{p} es primo? {es_primo(p)}")
    q = 9
    print(f"{q} es primo? {es_primo2(q)}")
