# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    arr = [10, 20, 30, 40, 50]
    arr[0] = arr[0] + 5
    print(arr[0])
    arr[1] = arr[1] - 5
    print(arr[1])
    arr[2] = arr[2] * 2
    print(arr[2])
    arr[3] = arr[3] / 4
    print(arr[3])
    h = {"a": 10, "b": 20}
    h["a"] = h["a"] + 5
    print(h["a"])
    h["b"] = h["b"] * 3
    print(h["b"])
    counts = [0, 0, 0]
    for i in range(0, 3):
        counts[i] = counts[i] + i * 2
    print(counts[0])
    print(counts[1])
    print(counts[2])
