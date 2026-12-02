# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    while True:
        print("¿Quién eres?")
        nombre = input()
        if nombre != "Javi":
            continue
        print("Hola, Javi. Dime la contraseña")
        password = input()
        if password == "padentro":
            break
    print("Estás dentro!")
