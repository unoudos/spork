# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    print("inicio")
    granos = 1
    for escaque in range(1, 66):
        msg = f"En el escaque {escaque} hay {granos}"
        print(msg)
        granos = int(granos) * 2
