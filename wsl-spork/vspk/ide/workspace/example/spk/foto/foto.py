# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time
import urllib.request


if __name__ == "__main__":
    link = "https://ichef.bbci.co.uk/images/ic/1024xn/p0mplh1x.jpg.webp"
    name = "logo.webp"
    print("Starting automated download...")
    urllib.request.urlretrieve(link, name)
    print("Process finished successfully ")
