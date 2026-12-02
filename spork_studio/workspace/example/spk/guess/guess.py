# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    secretNumber = random.randrange(1, 20)
    print("I am thinking of a number between 1 and 20.")
    print(secretNumber)
    for guessesTaken in range(1, 7):
        print("Take a guess.")
        guess = int(input())
        if guess < secretNumber:
            print("Your guess is too low.")
        else:
            if guess > secretNumber:
                print("Your guess is too high.")
            else:
                break
    if guess == secretNumber:
        print(f"Good job! You guessed my number in {guessesTaken} guesses!")
    else:
        print(f"Nope. The number I was thinking of was {secretNumber}")
