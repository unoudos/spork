# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def fib(n):
    if n <= 1:
        return n
    a = 0
    b = 1
    for i in range(2, n + 1):
        c = a + b
        a = b
        b = c
    return b

def fact_acc(n, acc):
    if n <= 1:
        return acc
    return fact_acc(n - 1, n * acc)

def factorial(n):
    return fact_acc(n, 1)

if __name__ == "__main__":
    for i in range(0, 9):
        print(fib(i))
    print(factorial(5))
    print(factorial(10))
