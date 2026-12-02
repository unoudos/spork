# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def hola():
    def segunda_llamada():
        return print("¡Hola!")
    return segunda_llamada

if __name__ == "__main__":
    hola()()
