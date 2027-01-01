# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["laspy==2.7.0", "lazrs==0.8.2", "numpy==2.6.0", "pyogrio==0.13.0", "pyproj==3.8.0", "rasterio==1.5.2", "scipy==1.18.1", "shapely==2.2.0"]
# ///
"""
@author Alonso Coronado Alcalde

Calles de una zona. En `calles.json`, los bordillos y las tapias, que salen del Catastro y el LiDAR, y los adoquines, plazas, bancos y fuentes
apuntados en el archivo de la zona. En `farolas.json`, aparte porque tienen otra licencia, las del inventario municipal.
Antes hay que tener el relieve y los edificios. Uso: uv run datos/calles.py <zona>
"""
import json
import math
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from itertools import pairwise
from pathlib import Path

import laspy
import numpy as np
import shapely
from edificios import SUELO, altura_tejado, leer_elementos, leer_relieve, poligonos
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy.spatial import cKDTree
from suelo import leer_sigpac

RAIZ = Path(__file__).resolve().parent.parent
# Deducido: ninguna fuente da el ancho de las aceras. Es lo que miden en las fotos de tres calles.
ANCHO_ACERA = 1.2
CALZADA_MINIMA = 3
# Un solar o una bocacalle más cortos que esto no dejan sin acera a sus vecinos.
SALTO_ACERA = 12
# Si el pie de la casa queda más alto que esto sobre la calzada, lo que hay en medio es un talud o un muro, no una acera.
DESNIVEL_ACERA = 0.5
# Una linde es tapia si se ha medido al menos en esta parte de su largo.
PARTE_MEDIDA = 0.4
# Más cerca de la fachada que esto, la luz cuelga de ella, si es lo bastante alta. Las coordenadas del inventario van redondeadas al metro.
COLGADA = 2
PARED_MINIMA = 3
MISMA_FAROLA = 2.5
# Hasta aquí entra en una plaza en alto la rampa con la que el relieve salva su muro.
BORDE_PLAZA = 3


def leer_parcelas(archivo, origen):
    """Solo sus contornos: la referencia de cada una no sale de aquí."""
    parcelas = [p for e in leer_elementos(archivo, "cadastralparcel.gml", "CadastralParcel") for p in poligonos(e)]
    return shapely.make_valid(
        shapely.transform(parcelas, lambda p: np.column_stack((p[:, 0] - origen["este"], origen["norte"] - p[:, 1])))
    )


def perfil(linea, suelo, tolerancia):
    """La línea en puntos [x, y, z], con alguno más donde el suelo se dobla."""
    puntos = []
    for a, b in pairwise(np.array(linea.coords)):
        largo = math.dist(a, b)
        s = np.linspace(0, largo, round(largo / 2) + 2)
        y = suelo(*(a + (b - a) * (s / largo)[:, None]).T)
        corte = np.array(shapely.LineString(np.column_stack((s, y))).simplify(tolerancia).coords)
        x, z = (a + (b - a) * (corte[:, :1] / largo)).T
        puntos[-1:] = np.column_stack((x, corte[:, 1], z)).round(2).tolist()
    return puntos


def trazar_bordillos(calle, plazas, casas, altura):
    """Los bordes de la calzada con una casa al lado. La acera queda siempre a la derecha según se avanza."""
    radio = CALZADA_MINIMA / 2
    calzada = calle.difference(plazas).buffer(-ANCHO_ACERA - radio, quad_segs=3).buffer(radio, join_style="mitre")
    bordes = shapely.get_parts(shapely.boundary(shapely.get_parts(calle)))
    salto = SALTO_ACERA / 2
    junto = shapely.union_all(shapely.buffer(bordes, ANCHO_ACERA + 0.05))
    junto = junto.intersection(casas.buffer(ANCHO_ACERA + 1 + salto).buffer(-salto))
    shapely.prepare(junto)
    arbol = shapely.STRtree(bordes)

    def suelo(x, z):
        """La acera va a nivel de lado a lado: manda lo más alto, el pie de la casa o el borde de la calzada."""
        puntos = shapely.points(x, z)
        pie = shapely.get_coordinates(shapely.shortest_line(puntos, bordes[arbol.nearest(puntos)]))[1::2]
        return np.maximum(altura(x, z), altura(*pie.T))

    lineas = []
    for poligono in shapely.get_parts(shapely.orient_polygons(calzada, exterior_cw=True)):
        for anillo in (poligono.exterior, *poligono.interiors):
            p = np.array(anillo.segmentize(2).coords)
            medios = (p[:-1] + p[1:]) / 2
            vale = shapely.contains_xy(junto, medios) & (suelo(*medios.T) - altura(*medios.T) < DESNIVEL_ACERA)
            if not vale.all():
                # Se empieza por un trozo sin acera, para no partir la que pase por el primer punto.
                primero = vale.argmin()
                p, vale = np.roll(p[:-1], -primero, 0), np.roll(vale, -primero)
                p = np.vstack((p, p[:1]))
            for a, b in np.flatnonzero(np.diff(vale.astype(int), prepend=0, append=0)).reshape(-1, 2):
                linea = shapely.LineString(p[a : b + 1]).simplify(0.03)
                if linea.length > ANCHO_ACERA:
                    lineas.append(perfil(linea, suelo, 0.03))
    return lineas


def leer_puntos(archivos, origen, zona, altura):
    """Puntos del LiDAR que levantan del suelo dentro de `zona`: [x, altura sobre el suelo, z]."""
    x0, z0, x1, z1 = (math.floor(v) for v in zona.bounds)
    mascara = rasterize([(zona, 1)], (z1 - z0 + 1, x1 - x0 + 1), transform=from_origin(x0, z0, 1, -1), all_touched=True).astype(bool)

    def leer(archivo):
        nube = laspy.read(archivo)
        x, y, z = (np.asarray(eje) for eje in (nube.x, nube.y, nube.z))
        x, y, z = x - origen["este"], z - origen["altitud"], origen["norte"] - y
        sirve = (np.asarray(nube.classification) != SUELO) & (x >= x0) & (x < x1) & (z >= z0) & (z < z1)
        x, y, z = x[sirve], y[sirve], z[sirve]
        sirve = mascara[(z - z0).astype(int), (x - x0).astype(int)]
        x, y, z = x[sirve], y[sirve], z[sirve]
        return np.column_stack((x, y - altura(x, z), z))

    with ThreadPoolExecutor(3) as hilos:
        puntos = np.concatenate(list(hilos.map(leer, archivos)))
    return puntos[puntos[:, 1] > 0.3]


def medir_tapias(lindes, puntos):
    """
    La altura de cada linde que lleva tapia; en las demás, NaN. Se miran en trozos de 3 metros: hay tapia donde muchos puntos coinciden
    en altura justo encima de la línea y no a sus lados, porque entonces son un tejado o una copa. Si en el primer trozo o en el último
    solo los hay en la punta, son el alero de la casa de al lado: contarlos cerraba bocacalles.
    """
    arbol = cKDTree(puntos[:, [0, 2]])
    altos = []
    for linde in lindes:
        medidos, medido = [], 0
        trozos = list(pairwise(np.array(linde.segmentize(3).coords)))
        for trozo, (a, b) in enumerate(trozos):
            largo = math.dist(a, b)
            x, y, z = puntos[arbol.query_ball_point((a + b) / 2, largo / 2 + 1.4)].T
            ux, uz = (b - a) / largo
            s, t = (x - a[0]) * ux + (z - a[1]) * uz, (z - a[1]) * ux - (x - a[0]) * uz
            enfrente = (s > -0.1) & (s < largo + 0.1)
            sobre = enfrente & (abs(t) < 0.35) & (y > 0.7) & (y < 5)
            encima = np.sort(y[sobre])
            if len(encima) < max(2, largo):
                continue
            # La coronación: los 30 cm de altura donde caen más puntos.
            cuantos = np.searchsorted(encima, encima + 0.3, "right") - np.arange(len(encima))
            i, n = cuantos.argmax(), cuantos.max()
            alto = np.median(encima[i : i + n])
            a_los_lados = min((enfrente & (y > alto - 0.4) & (t > lado) & (t < lado + 0.6)).sum() for lado in (-1.3, 0.7))
            donde = s[sobre & (y >= encima[i]) & (y <= encima[i] + 0.3)] / largo
            en_la_punta = (trozo == 0 and donde.max() < 0.5) or (trozo == len(trozos) - 1 and donde.min() > 0.5)
            if n >= max(2, 0.8 * largo, 0.45 * len(encima)) and a_los_lados < 0.3 * n and not en_la_punta:
                medidos.append(alto)
                medido += largo
        altos.append(np.median(medidos) if medido >= PARTE_MEDIDA * linde.length else np.nan)
    return np.array(altos)


def trazar_tapias(parcelas, casas, zona, archivos, origen, altura):
    lindes = shapely.line_merge(shapely.union_all(shapely.boundary(parcelas), grid_size=0.05))
    # Las que van pegadas a una casa son su propia pared.
    sueltas = shapely.intersection(shapely.difference(lindes, casas.buffer(0.45)), zona)
    sueltas = shapely.simplify(shapely.get_parts(shapely.line_merge(sueltas)), 0.15)
    sueltas = sueltas[shapely.length(sueltas) > 1]
    altos = medir_tapias(sueltas, leer_puntos(archivos, origen, zona, altura))
    tapias = []
    for linde, alto in zip(sueltas, altos):
        if np.isfinite(alto):
            puntos = np.array(linde.coords)
            # Hasta tocar la casa: antes se ha cortado medio metro antes.
            for punta, siguiente in ((0, 1), (-1, -2)):
                if casas.distance(shapely.Point(puntos[punta])) < 0.5:
                    puntos[punta] += 0.45 * (puntos[punta] - puntos[siguiente]) / math.dist(puntos[punta], puntos[siguiente])
            tapias.append({"alto": round(float(alto), 2), "linea": perfil(shapely.LineString(puntos), altura, 0.1)})
    return tapias, shapely.length(sueltas).sum(), shapely.length(sueltas[np.isfinite(altos)]).sum()


def posar(planta, altura, paso):
    """La planta en triángulos pegados al terreno. Se corta por las mismas líneas con las que lo dibuja el juego."""
    x0, z0, x1, z1 = np.array(planta.bounds) // paso * paso
    x, z = np.meshgrid(np.arange(x0, x1 + paso, paso), np.arange(z0, z1 + paso, paso))
    no, ne, so, se = (np.stack((x + i, z + j), -1).reshape(-1, 2) for j in (0, paso) for i in (0, paso))
    mitades = shapely.polygons(np.concatenate((np.stack((no, so, ne), 1), np.stack((ne, so, se), 1))))
    trozos = shapely.intersection(mitades, planta)
    trozos = shapely.get_parts(shapely.constrained_delaunay_triangles(trozos[shapely.area(trozos) > 0.01]))
    x, z = np.moveaxis(shapely.get_coordinates(trozos).reshape(-1, 4, 2)[:, :3], -1, 0)
    return np.stack((x, altura(x, z), z), -1).round(2).reshape(-1, 9).tolist()


def allanar(plazas, altura):
    """La altura del suelo, sin las rampas del relieve junto a los muros de las plazas: ahí vale la de más adentro."""
    dentro = plazas.buffer(-BORDE_PLAZA)

    def suelo(x, z):
        puntos = shapely.points(x, z)
        pie = shapely.get_coordinates(shapely.shortest_line(puntos, dentro))[1::2]
        mas_adentro = altura(*pie.T).reshape(np.shape(x))
        return np.where(shapely.dwithin(puntos, plazas, 0.01), np.maximum(altura(x, z), mas_adentro), altura(x, z))

    return suelo


def leer_luces(aviso, archivo, origen):
    """La posición de cada luz. El inventario trae también su dirección, que no sale de aquí."""
    if not archivo.exists():
        peticion = urllib.request.Request(aviso["url"], headers={"User-Agent": "heroe-world-datos/1.0"})
        with urllib.request.urlopen(peticion, timeout=60) as respuesta:
            archivo.write_bytes(respuesta.read())
    luces = {f["Identificador"]: (f["CoordenadaX"], f["CoordenadaY"]) for f in json.loads(archivo.read_text(encoding="utf8"))}
    x, y = np.array(list(luces.values()), float).T
    return np.column_stack((x - origen["este"], origen["norte"] - y))


def colocar_farolas(luces, edificios, altura):
    """
    [x, y, z, luces, rumbo, pared]. Las luces juntas son brazos del mismo poste. Las que están junto a una fachada cuelgan de ella y
    llevan `pared`, lo que sube desde el suelo; `rumbo` es hacia dónde queda la calle.
    """
    juntas = shapely.get_parts(shapely.union_all(shapely.buffer(shapely.points(luces), MISMA_FAROLA / 2)))
    luz, poste = shapely.STRtree(juntas).query(shapely.points(luces), predicate="intersects")
    assert (luz == np.arange(len(luces))).all(), "hay luces que cuentan en dos postes"
    brazos = np.bincount(poste)
    sitios = np.column_stack([np.bincount(poste, eje) / brazos for eje in luces.T])

    paredes = [
        (a, b, e)
        for e in edificios
        for anillo, lados in zip((e["planta"], *e["huecos"]), e["fachadas"])
        for a, b, lado in zip(anillo, anillo[1:] + anillo[:1], lados)
        if lado and len(lado) > 2
    ]
    puntos = shapely.points(sitios)
    lineas = shapely.linestrings([(a, b) for a, b, _ in paredes])
    cerca = shapely.STRtree(lineas).nearest(puntos)
    pies = shapely.get_coordinates(shapely.shortest_line(puntos, lineas[cerca]))[1::2]
    farolas = []
    for sitio, pie, n, i in zip(sitios, pies, brazos.tolist(), cerca):
        (ax, az), (bx, bz), edificio = paredes[i]
        cima = altura_tejado(pie[None], edificio["cumbrera"], edificio["base"] + edificio["alto"], edificio["caidas"])
        pared = float(cima[0] - altura(*pie))
        colgada = n == 1 and math.dist(sitio, pie) < COLGADA and pared > PARED_MINIMA
        x, z = (pie if colgada else sitio).tolist()
        farola = [x, float(altura(x, z)), z, n, math.atan2(bx - ax, az - bz), *([pared] if colgada else [])]
        farolas.append([round(v, 2) for v in farola])
    return farolas


def main(id_zona):
    zona = json.loads((RAIZ / f"datos/zonas/{id_zona}.json").read_text(encoding="utf8"))
    originales = RAIZ / f"datos/originales/{id_zona}"
    destino = RAIZ / f"public/mapas/{id_zona}"
    mapa = json.loads((destino / "mapa.json").read_text(encoding="utf8"))
    origen, cerca = mapa["origen"], mapa["niveles"]["cerca"]
    edificios = json.loads((destino / "edificios.json").read_text(encoding="utf8"))
    altura = leer_relieve(destino, mapa)

    casas = shapely.union_all([shapely.Polygon(e["planta"], e["huecos"]) for e in edificios], grid_size=0.01)
    recintos = [leer_sigpac(a, origen) for m in zona["municipios"] for a in originales.glob(f"sigpac_*_{m}.zip")]
    formas, usos = (np.concatenate(grupo) for grupo in zip(*recintos))
    casco = shapely.union_all(formas[np.isin(usos, ["ZU", "ED"])])
    radio = zona["radioDetalle"]
    casco = shapely.clip_by_rect(casco, -radio, -radio, radio, radio)
    parcelas = np.concatenate([leer_parcelas(originales / f"A.ES.SDGC.CP.{m}.zip", origen) for m in zona["municipios"]])
    parcelas = parcelas[shapely.intersects(parcelas, casco)]
    plazas = shapely.union_all([shapely.Polygon(p) for p in zona["plazas"]])
    # Lo que no es de nadie: calles, plazas y parques.
    calle = shapely.difference(casco, shapely.union_all(parcelas))

    bordillos = trazar_bordillos(calle, plazas, casas, altura)
    archivos = sorted((originales / "lidar").glob("*.LAZ"))
    tapias, lindes, con_tapia = trazar_tapias(parcelas, casas, casco.buffer(3), archivos, origen, altura)

    lado = cerca["lado"] / cerca["muestras"]
    adoquines, libre = [], calle.difference(plazas)
    for tramo in zona["adoquines"]:
        (ax, az), (bx, bz) = tramo["eje"]
        franja = shapely.LineString(tramo["eje"]).buffer(tramo["ancho"] / 2, cap_style="flat")
        caras = posar(franja.intersection(libre), altura, lado)
        adoquines.append({"rumbo": round(math.atan2(bz - az, bx - ax), 3), "caras": caras})
        libre = libre.difference(franja)

    # Las losas van en hiladas a lo largo del lado mayor.
    suelo, losas = allanar(plazas, altura), []
    for plaza in shapely.get_parts(plazas):
        (ax, az), (bx, bz) = max(pairwise(plaza.exterior.coords), key=lambda lado: math.dist(*lado))
        losas.append({"rumbo": round(math.atan2(bz - az, bx - ax), 3), "caras": posar(plaza.difference(casas), suelo, lado)})

    en_el_suelo = lambda x, z: [x, round(float(suelo(x, z)), 2), z]
    calles = {
        "aceras": {"ancho": ANCHO_ACERA, "bordillos": bordillos},
        "tapias": tapias,
        "adoquines": adoquines,
        "losas": losas,
        "bancos": [[*en_el_suelo(x, z), round(math.radians(rumbo - 90), 3)] for x, z, rumbo in zona["bancos"]],
        "fuentes": [[*en_el_suelo(x, z), *forma] for x, z, *forma in zona["fuentes"]],
    }
    luces = leer_luces(zona["alumbrado"], originales / "alumbrado.json", origen)
    farolas = colocar_farolas(luces, edificios, suelo)
    for nombre, lista in (("calles", calles), ("farolas", farolas)):
        (destino / f"{nombre}.json").write_text(json.dumps(lista, separators=(",", ":")), encoding="utf8")

    assert sum(f[3] for f in farolas) == len(luces), "se ha perdido alguna luz"
    assert all(max(abs(f[0]), abs(f[2])) < radio for f in farolas), "hay farolas fuera de la zona"
    assert all(0.7 < t["alto"] < 5 for t in tapias), "hay tapias con una altura imposible"
    largo = sum(math.dist(a[::2], b[::2]) for linea in bordillos for a, b in pairwise(linea))
    print(f"vía pública: {calle.area / 1e4:.1f} ha; {largo / 1e3:.1f} km de bordillo en {len(bordillos)} líneas y {sum(map(len, bordillos))} puntos")
    print(f"tapias: {con_tapia / 1e3:.1f} km de {lindes / 1e3:.1f} km de lindes, {len(tapias)} líneas; altura media {np.mean([t['alto'] for t in tapias]):.1f} m")
    print(", ".join(f"{n}: {sum(len(s['caras']) for s in calles[n])} triángulos" for n in ("adoquines", "losas")))
    print(f"{len(luces)} luces en {len(farolas)} farolas, {sum(len(f) > 5 for f in farolas)} colgadas de una fachada")
    print(", ".join(f"{n}.json {(destino / f'{n}.json').stat().st_size / 1e3:.0f} kB" for n in ("calles", "farolas")))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    main(sys.argv[1])
