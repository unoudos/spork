# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    h = {"nombre": "Ana", "edad": 30, "activo": True}
    print(h["nombre"])
    print(list(h.keys()))
    print(list(h.values()))
    print(("edad" in h))
    print({**h, **{"ciudad": "Madrid"}})
    h2 = {"a": 1, "b": 2, "c": 3}
    print({k: (lambda v: v * 10)(v) for k, v in h2.items()})
