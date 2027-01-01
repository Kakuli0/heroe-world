# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.6.0", "pyogrio==0.13.0", "pyproj==3.8.0", "rasterio==1.5.2", "shapely==2.2.0"]
# ///
"""
@author Alonso Coronado Alcalde

Suelo de una zona: cultivos del SIGPAC y calles, caminos y agua de OpenStreetMap, en imágenes donde cada píxel es un tipo.
Antes hay que tener el relieve, los edificios y las calles. Uso: uv run datos/suelo.py <zona>
"""
import gzip
import json
import math
import shutil
import sys
import zipfile
from pathlib import Path

import numpy as np
import pyogrio.raw
import shapely
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_origin

RAIZ = Path(__file__).resolve().parent.parent
PASTO, CULTIVO, OLIVAR, ENCINAR, MATORRAL, ASFALTO, EMPEDRADO, ACERA, TIERRA, AGUA, ROCA, PATIO = range(12)
METROS_POR_PIXEL = {"cerca": 0.5, "lejos": 8}

USOS = {
    "TA": CULTIVO, "TH": CULTIVO, "IV": CULTIVO,
    "OV": OLIVAR, "VO": OLIVAR, "OF": OLIVAR, "FY": OLIVAR, "FS": OLIVAR, "VI": OLIVAR, "VF": OLIVAR,
    "PS": PASTO, "PR": MATORRAL, "PA": ENCINAR, "FO": ENCINAR,
    # Los recintos de agua son el cauce entero, casi siempre seco: el hilo de agua lo pone OpenStreetMap.
    "AG": MATORRAL,
    "CA": TIERRA, "IM": ROCA, "EP": ROCA, "ZU": PATIO, "ED": PATIO,
}  # fmt: skip
# Por debajo, un recinto de agua es un cauce alargado; por encima, una charca (1 es un círculo).
REDONDEZ_CHARCA = 0.4

# OpenStreetMap no trae ningún ancho aquí: son medidas habituales. En el casco manda el hueco entre fachadas.
VIAS = {
    "secondary": (ASFALTO, 8), "secondary_link": (ASFALTO, 6), "tertiary": (ASFALTO, 7), "unclassified": (ASFALTO, 6),
    "residential": (ASFALTO, 6), "service": (ASFALTO, 4), "pedestrian": (EMPEDRADO, 6), "footway": (EMPEDRADO, 2),
    "steps": (EMPEDRADO, 2), "track": (TIERRA, 3.5), "path": (TIERRA, 1.5),
}  # fmt: skip
DE_FACHADA_A_FACHADA = {"secondary", "tertiary", "unclassified", "residential", "pedestrian"}
ANCHO_MAXIMO_CALLE = 14
ANCHO_ARROYO = 4


def a_ejes_del_juego(formas, crs, origen):
    transformar = Transformer.from_crs(crs, 25830, always_xy=True).transform

    def mover(p):
        este, norte = transformar(p[:, 0], p[:, 1])
        return np.column_stack((este - origen["este"], origen["norte"] - norte))

    return shapely.transform(formas, mover)


def leer_sigpac(archivo, origen):
    with zipfile.ZipFile(archivo) as z:
        interior = next(n for n in z.namelist() if n.endswith(".gpkg"))
    meta, _, formas, campos = pyogrio.raw.read(f"/vsizip/{archivo.as_posix()}/{interior}", layer="recinto", columns=["uso_sigpac"])
    return shapely.make_valid(a_ejes_del_juego(shapely.from_wkb(formas), meta["crs"], origen)), campos[0]


def leer_osm(archivo, origen):
    """Líneas y contornos sueltos con sus etiquetas."""
    elementos = [
        e for e in json.loads(archivo.read_text(encoding="utf8"))["elements"] if e["type"] == "way" and "tags" in e and len(e["geometry"]) > 1
    ]
    lineas = [shapely.LineString([(p["lon"], p["lat"]) for p in e["geometry"]]) for e in elementos]
    return list(zip((e["tags"] for e in elementos), a_ejes_del_juego(lineas, 4326, origen)))


def ensanchar(eje, casas, casco):
    """Lo que se ve de la calle desde su eje: hasta las fachadas, sin colarse en los patios de detrás."""
    libre = shapely.intersection(eje.buffer(ANCHO_MAXIMO_CALLE / 2), casco)
    cerca = casas.geometries[casas.query(libre, predicate="intersects")]
    partes = shapely.get_parts(shapely.difference(libre, shapely.union_all(cerca)))
    # Un metro por debajo de las casas, para que el color del patio no asome al pie de la fachada.
    return shapely.union_all(partes[shapely.intersects(partes, eje)]).buffer(1)


def main(id_zona):
    zona = json.loads((RAIZ / f"datos/zonas/{id_zona}.json").read_text(encoding="utf8"))
    originales = RAIZ / f"datos/originales/{id_zona}"
    destino = RAIZ / f"public/mapas/{id_zona}"
    mapa = json.loads((destino / "mapa.json").read_text(encoding="utf8"))
    edificios = json.loads((destino / "edificios.json").read_text(encoding="utf8"))
    casas = shapely.STRtree([shapely.Polygon(e["planta"], e["huecos"]) for e in edificios])

    # Lo último pisa a lo anterior.
    capas = []
    recintos = [leer_sigpac(a, mapa["origen"]) for m in zona["municipios"] for a in originales.glob(f"sigpac_*_{m}.zip")]
    formas, usos = (np.concatenate(grupo) for grupo in zip(*recintos))
    capas += zip(formas, (USOS[u] for u in usos))
    cauces = shapely.get_parts(formas[usos == "AG"])
    redondez = 4 * math.pi * shapely.area(cauces) / shapely.length(cauces) ** 2
    capas += ((c, AGUA) for c in cauces[redondez > REDONDEZ_CHARCA])
    casco = shapely.union_all(formas[np.isin(usos, ["ZU", "ED"])])

    osm = leer_osm(originales / "osm.json", mapa["origen"])
    vias = []
    # Los del casco son de tierra, como los patios: lo único que cambia es que las calles no se ensanchan sobre ellos.
    parques = shapely.union_all([shapely.Polygon(l.coords) for e, l in osm if e.get("leisure") in ("park", "garden")])
    for etiquetas, linea in osm:
        if etiquetas.get("natural") == "water" or etiquetas.get("leisure") == "swimming_pool":
            capas.append((shapely.Polygon(linea.coords), AGUA))
        if "waterway" in etiquetas:
            capas.append((linea.buffer(ANCHO_ARROYO / 2), AGUA))
        if "highway" in etiquetas:
            tipo, ancho = VIAS[etiquetas["highway"]]
            if etiquetas.get("surface") == "gravel":
                tipo = TIERRA
            if etiquetas.get("area") == "yes":
                vias.append((shapely.Polygon(linea.coords), tipo))
                continue
            vias.append((linea.buffer(ancho / 2), tipo))
            if etiquetas["highway"] in DE_FACHADA_A_FACHADA:
                vias.append((ensanchar(linea, casas, casco).difference(parques), tipo))
    # Debajo de los puentes modelados aparte pasa el arroyo, no la calle.
    puentes = shapely.union_all([shapely.LineString(p["eje"]).buffer(p["ancho"] / 2, cap_style="flat") for p in zona["puentes"]])
    # Los caminos primero: donde se cruzan con una calle, manda la calle.
    capas += sorted(((shapely.difference(f, puentes), t) for f, t in vias), key=lambda v: v[1] != TIERRA)
    # Debajo de los adoquines y las losas que se dibujan aparte, su color: de lejos el terreno se simplifica y asoma.
    adoquines = json.loads((destino / "calles.json").read_text(encoding="utf8"))["adoquines"]
    capas += ((shapely.Polygon(np.reshape(cara, (3, 3))[:, ::2]), EMPEDRADO) for tramo in adoquines for cara in tramo["caras"])
    capas += ((shapely.Polygon(plaza), ACERA) for plaza in zona["plazas"])

    shutil.rmtree(destino / "suelo", ignore_errors=True)
    peso = 0
    mallas = {}
    for nivel, radio in (("cerca", zona["radioDetalle"]), ("lejos", zona["radioLejano"])):
        paso, lado = METROS_POR_PIXEL[nivel], mapa["niveles"][nivel]["lado"]
        n = int(2 * radio / paso)
        # Z crece hacia el sur, igual que las filas de la imagen.
        rejilla = from_origin(-radio, -radio, paso, -paso)
        # A lo lejos, todo píxel tocado cuenta: si no, arroyos y caminos saldrían a trazos por ser más estrechos que un píxel.
        mallas[nivel] = malla = rasterize(
            ((f, t) for f, t in capas if not f.is_empty),
            (n, n),
            fill=CULTIVO,
            transform=rejilla,
            all_touched=nivel == "lejos",
            dtype="uint8",
        )
        (destino / "suelo" / nivel).mkdir(parents=True)
        pixeles = int(lado / paso)
        for trozo in mapa["trozos"]:
            if trozo["nivel"] == nivel:
                f, c = (int((trozo[k] * lado + radio) / paso) for k in ("fila", "col"))
                archivo = destino / f"suelo/{nivel}/{trozo['col']}_{trozo['fila']}.bin"
                # Sin la fecha dentro: si no, volver a generarlos los cambiaría todos.
                archivo.write_bytes(gzip.compress(malla[f : f + pixeles, c : c + pixeles].tobytes(), mtime=0))
                peso += archivo.stat().st_size

    # Si las calles atravesaran las casas, una de las dos fuentes estaría desplazada.
    ejes = shapely.union_all([l for e, l in osm if e.get("highway") == "residential"])
    tapado = shapely.intersection(ejes, shapely.union_all(casas.geometries)).length / ejes.length
    assert tapado < 0.03, f"el {tapado:.0%} de las calles pasa por dentro de edificios"
    print(f"calles que pisan edificios: {tapado:.1%} de su largo; dentro del casco, {ejes.intersection(casco).length / ejes.length:.0%}")

    nombres = "pasto cultivo olivar encinar matorral asfalto empedrado acera tierra agua roca patio".split()
    for nivel, malla in mallas.items():
        parte = np.bincount(malla.ravel(), minlength=12) / malla.size
        print(nivel, ", ".join(f"{nombres[i]} {parte[i]:.1%}" for i in np.argsort(-parte) if parte[i]))
    cubierto = sum(shapely.area(shapely.clip_by_rect(formas, *(s * zona["radioLejano"] for s in (-1, -1, 1, 1))))) / (2 * zona["radioLejano"]) ** 2
    print(f"{len(list(destino.glob('suelo/*/*.bin')))} imágenes, {peso / 1e6:.1f} MB; el SIGPAC cubre el {cubierto:.0%} de lo lejano, el resto queda como cultivo")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    main(sys.argv[1])
