# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["laspy==2.7.0", "lazrs==0.8.2", "numpy==2.6.0", "shapely==2.2.0"]
# ///
"""
@author Alonso Coronado Alcalde

Edificios de una zona: la planta y los pisos salen del Catastro y la altura, del LiDAR. Antes hay que tener el relieve.
Uso: uv run datos/edificios.py <zona>
"""
import json
import sys
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy
import numpy as np
import shapely

RAIZ = Path(__file__).resolve().parent.parent
METROS_POR_PLANTA = 3
SUELO, EDIFICIO = 2, 6
PUNTOS_MINIMOS = 5
MARGEN_TEJADO = 0.3
ALTO_MINIMO_SIN_PLANTAS = 2
FUENTES = ["Dirección General del Catastro", "Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es"]


def leer_elementos(archivo, final, nombre):
    """Cada elemento `nombre` del GML que hay dentro del zip y termina en `final`."""
    with zipfile.ZipFile(archivo) as z:
        with z.open(next(n for n in z.namelist() if n.endswith(final))) as gml:
            for _, elemento in ET.iterparse(gml):
                if elemento.tag.endswith("}" + nombre):
                    yield elemento
                    elemento.clear()


def texto(elemento, nombre):
    return next(e.text for e in elemento.iter() if e.tag.endswith("}" + nombre))


def poligonos(elemento):
    """Un edificio puede ser varios polígonos sueltos."""
    for parche in elemento.iter():
        if parche.tag.endswith("}PolygonPatch"):
            anillos = [
                np.array(e.text.split(), float).reshape(-1, 2) for e in parche.iter() if e.tag.endswith("}posList")
            ]
            yield shapely.Polygon(anillos[0], anillos[1:])


def leer_catastro(archivo, zona):
    """Cada volumen de la zona, con la referencia catastral de su edificio, que no debe salir de este script."""
    usos = {texto(e, "localId"): texto(e, "currentUse") for e in leer_elementos(archivo, "building.gml", "Building")}
    for parte in leer_elementos(archivo, "buildingpart.gml", "BuildingPart"):
        referencia = texto(parte, "localId").split("_")[0]
        plantas = int(texto(parte, "numberOfFloorsAboveGround"))
        for planta in poligonos(parte):
            if planta.intersects(zona):
                yield referencia, planta, plantas, usos[referencia]


def leer_relieve(carpeta, mapa):
    """Los trozos cercanos en una sola rejilla y una función que da la altura igual que en el juego."""
    lado, muestras = mapa["niveles"]["cerca"]["lado"], mapa["niveles"]["cerca"]["muestras"]
    trozos = [t for t in mapa["trozos"] if t["nivel"] == "cerca"]
    n = max(t["col"] for t in trozos) + 1
    rejilla = np.empty((2 * n * muestras + 1,) * 2)
    for t in trozos:
        valores = np.fromfile(carpeta / f"relieve/cerca/{t['col']}_{t['fila']}.bin", "<u2").reshape(muestras + 1, -1)
        f, c = (t["fila"] + n) * muestras, (t["col"] + n) * muestras
        rejilla[f : f + muestras + 1, c : c + muestras + 1] = t["yMin"] + valores * t["paso"]

    def altura(x, z):
        px = np.clip(x * muestras / lado + n * muestras, 0, len(rejilla) - 1.001)
        pz = np.clip(z * muestras / lado + n * muestras, 0, len(rejilla) - 1.001)
        i, j = px.astype(int), pz.astype(int)
        u, v = px - i, pz - j
        arriba = rejilla[j, i] * (1 - u) + rejilla[j, i + 1] * u
        abajo = rejilla[j + 1, i] * (1 - u) + rejilla[j + 1, i + 1] * u
        return arriba * (1 - v) + abajo * v

    return altura


def leer_lidar(archivo, origen):
    """Puntos de tejado de un archivo y una muestra de los de suelo, en ejes del juego."""
    nube = laspy.read(archivo)
    clase = np.asarray(nube.classification)

    def puntos(cuales):
        x, y, z = (np.asarray(eje)[cuales] for eje in (nube.x, nube.y, nube.z))
        return np.column_stack((x - origen["este"], z - origen["altitud"], origen["norte"] - y))

    return puntos(clase == EDIFICIO), puntos(np.flatnonzero(clase == SUELO)[::50])


def main(id_zona):
    zona = json.loads((RAIZ / f"datos/zonas/{id_zona}.json").read_text(encoding="utf8"))
    originales = RAIZ / f"datos/originales/{id_zona}"
    destino = RAIZ / f"public/mapas/{id_zona}"
    mapa = json.loads((destino / "mapa.json").read_text(encoding="utf8"))
    origen, radio = mapa["origen"], zona["radioDetalle"]
    caja = shapely.box(origen["este"] - radio, origen["norte"] - radio, origen["este"] + radio, origen["norte"] + radio)

    volumenes = [
        v for m in zona["municipios"] for v in leer_catastro(originales / f"A.ES.SDGC.BU.{m}.zip", caja)
    ]
    plantas = shapely.transform(
        [planta for _, planta, _, _ in volumenes],
        lambda p: np.column_stack((p[:, 0] - origen["este"], origen["norte"] - p[:, 1])),
    )

    archivos = sorted((originales / "lidar").glob("*.LAZ"))
    with ThreadPoolExecutor(3) as hilos:
        leidos = list(hilos.map(lambda a: leer_lidar(a, origen), archivos))
    tejados, suelo = (np.concatenate(grupo) for grupo in zip(*leidos))
    altura = leer_relieve(destino, mapa)
    suelo = suelo[np.abs(suelo[:, [0, 2]]).max(1) < radio]
    desfase = suelo[:, 1] - altura(suelo[:, 0], suelo[:, 2])
    print(f"suelo del LiDAR menos relieve: media {desfase.mean():.2f} m, desviación {desfase.std():.2f} m")

    # Medio metro hacia dentro: en el borde caen puntos de la calle y de la casa de al lado.
    dentro = shapely.buffer(plantas, -0.5)
    dentro = np.where(shapely.is_empty(dentro), plantas, dentro)
    punto, cual = shapely.STRtree(dentro).query(shapely.points(tejados[:, [0, 2]]), predicate="intersects")
    orden = np.lexsort((tejados[punto, 1], cual))
    alturas, cual = tejados[punto, 1][orden], cual[orden]
    inicio, fin = (np.searchsorted(cual, np.arange(len(plantas)), lado) for lado in ("left", "right"))

    separacion = mapa["niveles"]["cerca"]["lado"] / mapa["niveles"]["cerca"]["muestras"]
    ids, edificios, medidos, subidos = {}, [], 0, 0
    for i, (referencia, _, pisos, uso) in enumerate(volumenes):
        # El suelo que toca: el borde y los puntos del relieve que caen dentro.
        borde = shapely.get_coordinates(shapely.segmentize(plantas[i], 1))
        x0, z0, x1, z1 = np.floor(np.array(plantas[i].bounds) / separacion) * separacion
        x, z = np.meshgrid(np.arange(x0, x1 + separacion, separacion), np.arange(z0, z1 + separacion, separacion))
        interior = shapely.contains_xy(plantas[i], x, z)
        terreno = altura(np.append(borde[:, 0], x[interior]), np.append(borde[:, 1], z[interior]))
        base, cima = terreno.min(), terreno.max()
        con_lidar = fin[i] - inicio[i] >= PUNTOS_MINIMOS
        tejado = np.median(alturas[inicio[i] : fin[i]]) if con_lidar else cima + pisos * METROS_POR_PLANTA
        alto = tejado - base
        # Sin plantas sobre rasante suele ser un sótano o un patio, pero algunos tienen tejado de verdad.
        if pisos < 1 and not (con_lidar and alto >= ALTO_MINIMO_SIN_PLANTAS):
            continue
        # Lo que está excavado en una ladera tiene el tejado más bajo que el suelo de arriba, que asomaría por encima.
        if tejado < cima + MARGEN_TEJADO:
            alto = cima + MARGEN_TEJADO - base
            subidos += 1
        contorno, *huecos = ([[round(x, 2), round(z, 2)] for x, z in a.coords[:-1]] for a in (plantas[i].exterior, *plantas[i].interiors))
        medidos += con_lidar
        edificios.append(
            {
                "id": ids.setdefault(referencia, len(ids)),
                "planta": contorno,
                "huecos": huecos,
                "base": round(float(base), 2),
                "alto": round(float(alto), 2),
                "plantas": pisos,
                "uso": uso,
            }
        )

    archivo = destino / "edificios.json"
    archivo.write_text(json.dumps(edificios, separators=(",", ":")), encoding="utf8")
    mapa["fuentes"] += [f for f in FUENTES if f not in mapa["fuentes"]]
    (destino / "mapa.json").write_text(json.dumps(mapa, ensure_ascii=False), encoding="utf8")

    referencias = {v[0] for v in volumenes}
    escrito = archivo.read_text(encoding="utf8")
    assert not any(r in escrito for r in referencias), "hay referencias catastrales en el archivo publicado"
    assert {r for r, _, pisos, _ in volumenes if pisos > 0} <= ids.keys(), "faltan edificios del Catastro"
    assert abs(desfase.mean()) < 0.3, "el LiDAR y el relieve no están a la misma altura"
    assert all(0 < e["alto"] < 60 for e in edificios), "hay edificios con una altura imposible"

    print(f"{len(ids)} edificios de {len(referencias)} en {len(edificios)} volúmenes, {archivo.stat().st_size / 1e6:.1f} MB")
    print(f"{medidos} volúmenes con la altura medida; el resto, a {METROS_POR_PLANTA} m por planta")
    print(f"{subidos} volúmenes subidos porque el suelo de la ladera asomaba por el tejado")
    print(f"{len(referencias) - len(ids)} sin plantas sobre rasante ni tejado en el LiDAR: no se dibujan")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    main(sys.argv[1])
