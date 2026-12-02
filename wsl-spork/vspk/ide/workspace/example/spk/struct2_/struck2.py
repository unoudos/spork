# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
from dataclasses import dataclass, field
from typing import Any, List, Dict, Optional, Tuple, Union


@dataclass
class Producto:
    id: int
    nombre: str
    precio: float
    cantidad: int

@dataclass
class Factura:
    numero: int
    fecha: str
    productos: List[producto]
    total: float

def calcular_total(factura):
    total = 0.0
    for p in factura.productos:
        total += p.precio * p.cantidad
    return total

def agregar_producto(factura, prod):
    factura.productos.append(prod)
    factura.total = calcular_total(factura)
    return factura

if __name__ == "__main__":
    prod1 = Producto(1, "Teclado", 25.5, 3)
    prod2 = Producto(2, "Monitor", 150.0, 2)
    prod3 = Producto(3, "Mouse", 12.0, 5)
    factura = Factura(101, "2026-06-12", [], 0.0)
    factura = agregar_producto(factura, prod1)
    factura = agregar_producto(factura, prod2)
    factura = agregar_producto(factura, prod3)
    print(factura.numero)
    print(factura.fecha)
    print(factura.productos[0].nombre)
    print(factura.total)
