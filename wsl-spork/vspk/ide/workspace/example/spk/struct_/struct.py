# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
from dataclasses import dataclass, field


@dataclass
class Point:
    x: float
    y: float

@dataclass
class Person:
    name: str
    age: int

if __name__ == "__main__":
    p = Point(3.0, 4.0)
    print(p.x)
    print(p.y)
    person = Person("Ana", 30)
    print(person.name)
    print(person.age)
    p.x = 10.0
    print(p.x)
