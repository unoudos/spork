# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    try:
        raise Exception("Error: " + str("error de prueba"))
    except Exception as e:
        print(f"capturado: {e}")
    finally:
        print("finally 1")
    try:
        print("sin error")
    except Exception as e:
        print("no deberia aparecer")
    finally:
        print("finally 2")
    try:
        raise Exception("Error: " + str("otro error"))
    except Exception as e:
        print(f"capturado 2: {e}")
