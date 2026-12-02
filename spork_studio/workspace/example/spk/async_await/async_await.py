# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
import asyncio


async def fetch_data(x):
    return x * 2

async def pipeline(n):
    a = await fetch_data(n)
    b = await fetch_data(a)
    return b

async def multi():
    x = await fetch_data(1)
    y = await fetch_data(2)
    z = await fetch_data(3)
    return x + y + z

async def _spk_main():
    result = await pipeline(3)
    print(result)
    print(await multi())

if __name__ == "__main__":
    asyncio.run(_spk_main())
