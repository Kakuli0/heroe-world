# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.6.0", "pillow==13.0.0", "pyproj==3.8.0"]
# ///
"""
@author Alonso Coronado Alcalde

Relieve de una zona: descarga los trozos de Mapterhorn y los pasa al formato de docs/MAPA.md.
Uso: uv run datos/relieve.py <zona>
"""
import json
import math
import shutil
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer

RAIZ = Path(__file__).resolve().parent.parent
PASO = 0.01
MEDIO_MUNDO = 20037508.342789244
PIXELES = 512
# Se promedian bloques de 4 x 4 píxeles: el nivel 17 (0,47 m) queda a 1,9 m, el 13 a 30 m y el 10 a 240 m,
# parecido a la separación entre puntos de cada nivel del juego.
REDUCCION = 4
NIVELES = {
    "cerca": {"lado": 256, "muestras": 128, "zoom": 17},
    "lejos": {"lado": 2048, "muestras": 64, "zoom": 13},
    "horizonte": {"lado": 10240, "muestras": 32, "zoom": 10},
}


def descargar(carpeta, z, x, y):
    archivo = carpeta / f"{z}_{x}_{y}.webp"
    if not archivo.exists():
        peticion = urllib.request.Request(
            f"https://tiles.mapterhorn.com/{z}/{x}/{y}.webp", headers={"User-Agent": "heroe-world-datos/1.0"}
        )
        with urllib.request.urlopen(peticion, timeout=60) as respuesta:
            contenido = respuesta.read()
        # Se renombra al final para que un corte no deje un archivo a medias que parezca bueno.
        parcial = archivo.with_suffix(".parcial")
        parcial.write_bytes(contenido)
        parcial.replace(archivo)
    color = np.asarray(Image.open(archivo).convert("RGB"), dtype=np.float64)
    assert color.shape == (PIXELES, PIXELES, 3), f"{archivo.name} mide {color.shape}"
    altura = color[..., 0] * 256 + color[..., 1] + color[..., 2] / 256 - 32768
    n = PIXELES // REDUCCION
    return altura.reshape(n, REDUCCION, n, REDUCCION).mean((1, 3))


def alturas(carpeta, zoom, este, norte):
    """Altitud en metros de cada punto EPSG:25830, interpolada entre los cuatro valores vecinos."""
    x, y = Transformer.from_crs(25830, 3857, always_xy=True).transform(este, norte)
    n = PIXELES // REDUCCION
    escala = n * 2**zoom / (2 * MEDIO_MUNDO)
    # El valor de cada píxel está en su centro, de ahí el medio píxel.
    px = (x + MEDIO_MUNDO) * escala - 0.5
    py = (MEDIO_MUNDO - y) * escala - 0.5
    x0, x1 = int(px.min() // n), int((px.max() + 1) // n)
    y0, y1 = int(py.min() // n), int((py.max() + 1) // n)
    trozos = [(i, j) for j in range(y0, y1 + 1) for i in range(x0, x1 + 1)]
    with ThreadPoolExecutor(8) as hilos:
        leidos = list(hilos.map(lambda t: descargar(carpeta, zoom, *t), trozos))
    mosaico = np.empty(((y1 - y0 + 1) * n, (x1 - x0 + 1) * n))
    for (i, j), trozo in zip(trozos, leidos):
        mosaico[(j - y0) * n : (j - y0 + 1) * n, (i - x0) * n : (i - x0 + 1) * n] = trozo
    px -= x0 * n
    py -= y0 * n
    i, j = px.astype(int), py.astype(int)
    u, v = px - i, py - j
    arriba = mosaico[j, i] * (1 - u) + mosaico[j, i + 1] * u
    abajo = mosaico[j + 1, i] * (1 - u) + mosaico[j + 1, i + 1] * u
    return arriba * (1 - v) + abajo * v


def quitar_puente(malla, eje, puente):
    """El relieve trae los puentes modelados aparte como si fueran tierra: debajo se deja el cauce, uniendo las dos orillas."""
    x, z = np.meshgrid(eje, eje)
    (x0, z0), (x1, z1) = puente["eje"]
    largo = math.hypot(x1 - x0, z1 - z0)
    ux, uz = (x1 - x0) / largo, (z1 - z0) / largo
    u, v = (x - x0) * ux + (z - z0) * uz, (z - z0) * ux - (x - x0) * uz
    debajo = (0 < u) & (u < largo) & (abs(v) < puente["ancho"] / 2)
    assert debajo.any(), "el puente cae fuera del mapa"
    # shortcut: las orillas se unen de oeste a este. Un puente que vaya en esa dirección necesitaría unirlas de norte a sur.
    for alturas_fila, tapados in zip(malla, debajo):
        if tapados.any():
            alturas_fila[tapados] = np.interp(eje[tapados], eje[~tapados], alturas_fila[~tapados])


def main(id_zona):
    zona = json.loads((RAIZ / f"datos/zonas/{id_zona}.json").read_text(encoding="utf8"))
    originales = RAIZ / f"datos/originales/{id_zona}/relieve"
    originales.mkdir(parents=True, exist_ok=True)
    destino = RAIZ / f"public/mapas/{id_zona}"

    centro = zona["centro"]
    este, norte = Transformer.from_crs(4326, 25830, always_xy=True).transform(centro["longitud"], centro["latitud"])
    este, norte = round(este), round(norte)

    radios = {"cerca": zona["radioDetalle"], "lejos": zona["radioLejano"], "horizonte": zona["radioHorizonte"]}
    assert radios["cerca"] % NIVELES["lejos"]["lado"] == 0, "el detalle no llena trozos lejanos enteros"
    assert radios["lejos"] % NIVELES["horizonte"]["lado"] == 0, "lo lejano no llena trozos del horizonte enteros"
    mallas = {}
    for nombre, radio in radios.items():
        nivel = NIVELES[nombre]
        assert radio % nivel["lado"] == 0, f"el radio {radio} no es múltiplo del lado de {nombre}"
        eje = np.arange(-radio, radio + 1, nivel["lado"] // nivel["muestras"], dtype=float)
        x, z = np.meshgrid(eje, eje)
        mallas[nombre] = alturas(originales, nivel["zoom"], este + x, norte - z)
        if nombre == "cerca":
            for puente in zona["puentes"]:
                quitar_puente(mallas[nombre], eje, puente)

    medio = len(mallas["cerca"]) // 2
    altitud = math.floor(mallas["cerca"][medio, medio] / 10) * 10

    shutil.rmtree(destino / "relieve", ignore_errors=True)
    trozos = []
    peso = 0
    for nombre, radio in radios.items():
        lado, muestras = NIVELES[nombre]["lado"], NIVELES[nombre]["muestras"]
        # En centésimas enteras desde aquí: el borde que comparten dos trozos es el mismo número.
        malla = np.rint((mallas[nombre] - altitud) / PASO).astype(np.int64)
        (destino / "relieve" / nombre).mkdir(parents=True)
        n = radio // lado
        for fila in range(-n, n):
            for col in range(-n, n):
                # Lo lejano sí cubre el centro: es lo que se ve hasta que llega el detalle.
                if nombre == "horizonte" and max(abs(col * lado + lado / 2), abs(fila * lado + lado / 2)) < radios["lejos"]:
                    continue
                f, c = (fila + n) * muestras, (col + n) * muestras
                trozo = malla[f : f + muestras + 1, c : c + muestras + 1]
                minimo = int(trozo.min())
                assert trozo.max() - minimo < 65536, f"demasiado desnivel en {nombre} {col},{fila}"
                datos = (trozo - minimo).astype("<u2").tobytes()
                (destino / "relieve" / nombre / f"{col}_{fila}.bin").write_bytes(datos)
                peso += len(datos)
                trozos.append({"nivel": nombre, "col": col, "fila": fila, "yMin": round(minimo * PASO, 2), "paso": PASO})

    mapa = {
        "id": zona["id"],
        "nombre": zona["nombre"],
        "origen": {"este": este, "norte": norte, "altitud": altitud},
        "niveles": {k: {"lado": v["lado"], "muestras": v["muestras"]} for k, v in NIVELES.items()},
        "trozos": trozos,
        # Las de todos los scripts: solo este escribe mapa.json.
        "fuentes": [
            "MDT50 2022-2025 CC-BY 4.0 scne.es",
            "Dirección General del Catastro",
            "Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es",
            "Obra derivada de PNOA 2025 CC-BY 4.0 scne.es",
            "Fondo Español de Garantía Agraria (FEGA), CC BY 4.0",
            "© colaboradores de OpenStreetMap, ODbL",
            zona["alumbrado"]["fuente"],
        ],
    }
    (destino / "mapa.json").write_text(json.dumps(mapa, ensure_ascii=False), encoding="utf8")
    indice = sorted(p.parent.name for p in destino.parent.glob("*/mapa.json"))
    (destino.parent / "indice.json").write_text(json.dumps(indice), encoding="utf8")

    # Comprobaciones sobre lo escrito, no sobre lo calculado.
    def leer(t):
        m = NIVELES[t["nivel"]]["muestras"] + 1
        bruto = np.fromfile(destino / f"relieve/{t['nivel']}/{t['col']}_{t['fila']}.bin", "<u2").reshape(m, m)
        return bruto.astype(np.int64) + round(t["yMin"] / PASO)

    leidos = {(t["nivel"], t["col"], t["fila"]): leer(t) for t in trozos}
    for (nivel, col, fila), trozo in leidos.items():
        if (vecino := leidos.get((nivel, col + 1, fila))) is not None:
            assert (trozo[:, -1] == vecino[:, 0]).all(), f"grieta al este de {nivel} {col},{fila}"
        if (vecino := leidos.get((nivel, col, fila + 1))) is not None:
            assert (trozo[-1] == vecino[0]).all(), f"grieta al sur de {nivel} {col},{fila}"
    esperados = sum((2 * radio // NIVELES[k]["lado"]) ** 2 for k, radio in radios.items())
    esperados -= (2 * radios["lejos"] // NIVELES["horizonte"]["lado"]) ** 2
    assert len(trozos) == esperados, f"{len(trozos)} trozos y se esperaban {esperados}"

    # Cada nivel sale de una descarga distinta: si no coinciden en la zona común, uno está desplazado.
    for fino, grueso, tope in (("cerca", "lejos", 2), ("lejos", "horizonte", 8)):
        paso_fino, paso_grueso = (NIVELES[k]["lado"] // NIVELES[k]["muestras"] for k in (fino, grueso))
        n = (radios[grueso] - radios[fino]) // paso_grueso
        diferencia = mallas[grueso][n:-n, n:-n] - mallas[fino][:: paso_grueso // paso_fino, :: paso_grueso // paso_fino]
        print(f"diferencia {fino}-{grueso}: media {diferencia.mean():.2f} m, desviación {diferencia.std():.2f} m")
        assert abs(diferencia.mean()) < 0.5 and diferencia.std() < tope, f"{fino} y {grueso} no encajan"

    print(f"origen {este} este, {norte} norte, {altitud} m")
    print(f"{len(trozos)} trozos, {peso / 1e6:.1f} MB, bordes iguales")
    for nombre, malla in mallas.items():
        print(f"{nombre}: de {malla.min():.1f} a {malla.max():.1f} m")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    main(sys.argv[1])
