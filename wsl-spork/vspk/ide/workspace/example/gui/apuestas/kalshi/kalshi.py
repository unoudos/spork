import requests

def get_kalshi_markets():
    # URL oficial de la API pública para mercados sin autenticación
    url = "https://external-api.kalshi.com/trade-api/v2/markets"
    params = {
        "status": "open",
        "limit": 20
    }
    
    try:
        print("Consultando mercados activos en Kalshi...")
        response = requests.get(url, params=params, timeout=10)
        response.raise_for_status()
        
        data = response.json()
        markets = data.get("markets", [])
        
        if not markets:
            print("La API respondió, pero no hay mercados abiertos en este momento.")
            return []
            
        return markets

    except requests.exceptions.RequestException as e:
        print(f"Error de conexión con la API: {e}")
        return []

if __name__ == "__main__":
    markets = get_kalshi_markets()
    
    if markets:
        print(f"\nSe encontraron {len(markets)} mercados:\n")
        for m in markets[:10]:
            ticker = m.get("ticker")
            title = m.get("title")
            yes_ask = m.get("yes_ask")
            print(f"[{ticker}] {title} — Precio SÍ (Ask): {yes_ask}¢")
    else:
        print("No se pudieron obtener resultados.")