# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    def process(x):
        doubled = x * 2
        result = doubled + 1
        return result
    print(process(5))
    print(process(10))
    def classify(n):
        if n < 0:
            return "negativo"
        if n == 0:
            return "cero"
        return "positivo"
    print(classify(-5))
    print(classify(0))
    print(classify(3))
    def sum_to(n):
        total = 0
        for i in range(1, n + 1):
            total += i
        return total
    print(sum_to(5))
    print(sum_to(10))
    def _closure1(x):
        sq = x * x
        return sq - 1
    results = list(map(_closure1, [1, 2, 3, 4, 5]))
    print(results[0])
    print(results[4])
