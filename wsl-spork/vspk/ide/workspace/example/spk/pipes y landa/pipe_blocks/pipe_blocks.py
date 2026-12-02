# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
import functools


if __name__ == "__main__":
    result = list(map(lambda x: x * 2, [1, 2, 3, 4, 5]))
    print(result[0])
    print(result[4])
    result2 = list(map(lambda x: x * x, list(filter(lambda x: x % 2 == 0, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))))
    print(result2[0])
    print(result2[3])
    total = functools.reduce(lambda acc, x: acc + x, [1, 2, 3, 4, 5])
    print(total)
    result3 = list(filter(lambda x: x > 12, list(map(lambda x: x + 10, [1, 2, 3, 4, 5]))))
    print(result3[0])
    print(len(result3))
