# pascua_py — una página que lanza un script de Python

- `pascua_py.htv`: ventana con un campo de año y un botón; el cálculo lo hace `assets/pascua.py`.
- `pascua_py.htx`: la misma idea en consola web (pides años uno tras otro).
- `assets/pascua.py`: lee un año por línea y contesta `5 de Abril`. Solo librería estándar.

`proc("assets/pascua")` busca en `assets/` `pascua.exe`, `pascua` o `pascua.py`. Si hay un `pascua.exe` (Rust) lanzaría ese: ver `../pascua`.
Ábrelo con `spork run pascua_py.htv` o desde Studio (Ejecutar). Necesita Python (o uv) en el PATH.
