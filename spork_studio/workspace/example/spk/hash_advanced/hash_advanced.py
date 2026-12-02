# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    h = {"a": 1, "b": 2, "c": 3, "d": 4}
    s = {k: h[k] for k in ["a", "c"] if k in h}
    print(s["a"])
    print(s["c"])
    print(("b" in s))
    r = {k: v for k, v in h.items() if k not in ["b", "d"]}
    print(r["a"])
    print(r["c"])
    print(("b" in r))
    mv = {k: (lambda v: v * 10)(v) for k, v in h.items()}
    print(mv["a"])
    print(mv["d"])
    h2 = {**h, **{"b": 99, "e": 5}}
    print(h2["b"])
    print(h2["e"])
    print(h2["a"])
    print(("a" in h))
    print(("z" in h))
    print(len(list(h.keys())))
    nested = {"user": {"nombre": "Ana", "edad": 30}}
    print(nested["user"]["nombre"])
    print(nested["user"]["edad"])
