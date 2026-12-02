# /// script
# dependencies = [
#     "pywifi",
#     "comtypes",
# ]
# ///

# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    ssid_buscada = "MiRedWiFi"
    password = "MiPasswordSecreto"
    print("Escaneando redes Wi-Fi...")
    # uv: pywifi, comtypes
    import pywifi
    import time
    from pywifi import const

    wifi  = pywifi.PyWiFi()
    iface = wifi.interfaces()[0]

    iface.scan()
    time.sleep(2)
    redes = iface.scan_results()

    encontrada = False
    conectado  = False

    for red in redes:
        ssid = red.ssid
        print(f"Red encontrada: {ssid}")
        if ssid == ssid_buscada:
            encontrada = True
            profile          = iface.add_network_profile()
            profile.ssid     = ssid_buscada
            profile.auth     = const.AUTH_ALG_OPEN
            profile.akm.append(const.AKM_TYPE_WPA2PSK)
            profile.cipher   = const.CIPHER_TYPE_CCMP
            profile.key      = password

            iface.remove_all_network_profiles()
            tmp = iface.add_network_profile(profile)
            iface.connect(tmp)
            time.sleep(5)
            conectado = iface.status() == const.IFACE_CONNECTED
            break
    if conectado:
        print("¡Conectado exitosamente a " + ssid_buscada + "!")
    else:
        if encontrada:
            print("Se encontró " + ssid_buscada + " pero falló la conexión.")
        else:
            print("No se encontró la red " + ssid_buscada + ".")
