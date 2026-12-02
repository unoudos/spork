# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    try:
        x = 10 / 2
        print(f"resultado: {x}")
    except Exception as e:
        print(f"Error: {e}")
    try:
        raise Exception("Error: " + str("error intencional"))
    except Exception as e:
        print(f"Capturado: {e}")
    finally:
        print("finally siempre ejecuta")
