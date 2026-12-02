# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


def configurar(nombre, opts):
    color = opts["color"]
    size = opts["size"]
    return f"{nombre}: color={color}, size={size}"

def conectar(host, opts):
    port = opts["port"]
    timeout = opts["timeout"]
    return f"{host}:{port} (timeout={timeout})"

def solo_opts(opts):
    return opts["x"] + opts["y"]

if __name__ == "__main__":
    print(configurar("boton", {"color": "red", "size": 10}))
    print(configurar("texto", {"color": "blue", "size": 14}))
    print(conectar("localhost", {"port": 8080, "timeout": 30}))
    config = {"color": "green", "size": 20}
    print(configurar("link", config))
    print(solo_opts({"x": 3, "y": 4}))
