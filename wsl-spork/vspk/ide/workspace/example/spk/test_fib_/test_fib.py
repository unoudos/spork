# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def fib(n):
    if n < 3:
        return 1
    else:
        return fib(n - 1) + fib(n - 2)

if __name__ == "__main__":
    print(fib(10))
