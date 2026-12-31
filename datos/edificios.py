# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["laspy==2.7.0", "lazrs==0.8.2", "numpy==2.6.0", "shapely==2.2.0"]
# ///
"""
@author Alonso Coronado Alcalde

Edificios de una zona: la planta, los pisos y las puertas salen del Catastro y el tejado, del LiDAR. Antes hay que tener el relieve.
Uso: uv run datos/edificios.py <zona>
"""
import json
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import laspy
import numpy as np
import shapely

RAIZ = Path(__file__).resolve().parent.parent
METROS_POR_PLANTA = 3
SUELO, EDIFICIO = 2, 6
PUNTOS_MINIMOS = 5
PUNTOS_TEJADO = 20
PENDIENTE = 0.3
PENDIENTE_MAXIMA = 0.7
MARGEN_TEJADO = 0.3
ALTO_MINIMO_SIN_PLANTAS = 2
LEJOS_DEL_PORTAL = 5
ALCANCE_CALLE = 20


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


def leer_portales(archivo, origen):
    """El punto de cada entrada, con la referencia de su edificio. Ni la calle ni el número salen de este script."""
    for direccion in leer_elementos(archivo, ".gml", "Address"):
        # Las que no son `Entrance` llevan el centro de la parcela, no el de la puerta.
        if texto(direccion, "specification") == "Entrance":
            este, norte = map(float, texto(direccion, "pos").split())
            yield texto(direccion, "localId").split(".")[-1], (este - origen["este"], origen["norte"] - norte)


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


def direcciones(planta):
    """Rumbos de las paredes largas y sus perpendiculares, de la pared más larga a la más corta y sin repetir."""
    puntos = shapely.get_coordinates(planta.exterior)
    tramos = np.diff(puntos, axis=0)
    largos = np.hypot(*tramos.T)
    elegidos = []
    for i in np.argsort(-largos):
        for rumbo in np.arctan2(tramos[i, 1], tramos[i, 0]) + np.array([0, np.pi / 2]):
            if all(abs(np.sin(rumbo - otro)) > 0.1 for otro in elegidos) and (not elegidos or largos[i] > 0.12 * largos.sum()):
                elegidos.append(rumbo % np.pi)
    return elegidos


def altura_tejado(puntos, cumbrera, cima, caidas):
    lejos = (puntos[:, 1] - cumbrera[1]) * np.cos(cumbrera[2]) - (puntos[:, 0] - cumbrera[0]) * np.sin(cumbrera[2])
    return cima - np.abs(lejos) * np.where(lejos < 0, caidas[0], caidas[1])


def medir_tejado(planta, puntos):
    """
    La cumbrera que mejor pasa por los puntos: su sitio y rumbo, su altura, lo que baja el tejado por metro a cada lado y el error.
    Dos caídas opuestas son un tejado a un agua y dos nulas, una azotea. La cumbrera sigue siempre la dirección de una pared.
    No devuelve nada si no hay ninguna creíble: en volúmenes estrechos o medio tapados, los puntos no bastan y el tejado se dispara.
    """
    centro = shapely.get_coordinates(planta.centroid)[0]
    x, y, z = puntos[:, 0] - centro[0], puntos[:, 1], puntos[:, 2] - centro[1]
    bajo, alto = np.quantile(y, [0.02, 0.98]) + [-1, 1]
    mejor = None
    for rumbo in direcciones(planta):
        lejos = z * np.cos(rumbo) - x * np.sin(rumbo)
        sitios = np.quantile(lejos, np.linspace(0.1, 0.9, 15))[:, None]
        base = np.stack([np.ones((15, len(x))), np.minimum(lejos - sitios, 0), np.minimum(sitios - lejos, 0)], 2)
        peso = np.ones(base.shape[:2])
        for _ in range(5):
            # Lo que se sale pesa cada vez menos: chimeneas, antenas y ramas no tuercen el tejado.
            pesada = base * peso[..., None]
            matriz = np.einsum("kni,knj->kij", pesada, base) + 1e-6 * np.eye(3)
            medidas = np.linalg.solve(matriz, np.einsum("kni,n->ki", pesada, y)[..., None])[..., 0]
            fallo = np.abs(y - np.einsum("kni,ki->kn", base, medidas))
            peso = 1 / (1 + (fallo / 0.12) ** 2)
        error = np.minimum(fallo, 0.6).mean(1)
        for k in np.flatnonzero(np.abs(medidas[:, 1:]).max(1) <= PENDIENTE_MAXIMA):
            sitio = centro + sitios[k] * np.array([-np.sin(rumbo), np.cos(rumbo)])
            tejado = (*sitio, rumbo), medidas[k, 0], medidas[k, 1:]
            esquinas = altura_tejado(shapely.get_coordinates(planta), *tejado)
            if (mejor is None or error[k] < mejor[-1]) and bajo < min(tejado[1], esquinas.min()) and max(tejado[1], esquinas.max()) < alto:
                mejor = *tejado, error[k]
    return mejor


def tejado_a_ojo(planta, medio):
    """Donde no hay LiDAR: dos aguas a lo largo, con la pendiente normal de la teja y la altura media que toque."""
    rumbo = direcciones(planta)[0]
    x, z = (shapely.get_coordinates(planta) - shapely.get_coordinates(planta.centroid)).T
    fondo = np.ptp(z * np.cos(rumbo) - x * np.sin(rumbo))
    return (planta.centroid.x, planta.centroid.y, rumbo), medio + PENDIENTE * fondo / 4, np.array([PENDIENTE, PENDIENTE]), None


def paredes_pegadas(plantas):
    """De cada pared de cada anillo, si tiene otro volumen delante: a 30 cm, dos de tres puntos caen dentro de él."""
    duenos, anillos = zip(*((i, np.array(a.coords)) for i, p in enumerate(plantas) for a in (p.exterior, *p.interiors)))
    dueno = np.repeat(duenos, [len(a) - 1 for a in anillos])
    a, b = np.concatenate([p[:-1] for p in anillos]), np.concatenate([p[1:] for p in anillos])
    fuera = np.column_stack((a[:, 1] - b[:, 1], b[:, 0] - a[:, 0]))
    fuera *= 0.3 / np.maximum(np.hypot(*fuera.T), 1e-9)[:, None]
    puntos = (a[:, None] + (b - a)[:, None] * np.array([0.15, 0.5, 0.85])[:, None] + fuera[:, None]).reshape(-1, 2)
    punto, cual = shapely.STRtree(plantas).query(shapely.points(puntos), predicate="intersects")
    tapados = np.bincount(punto[cual != dueno[punto // 3]], minlength=len(puntos)) > 0
    pegadas = tapados.reshape(-1, 3).sum(1) >= 2
    return np.split(pegadas, np.cumsum([len(p) - 1 for p in anillos])[:-1])


def quitar_puntos_rectos(anillo, pegadas):
    """Une las paredes rectas que el Catastro da en varios tramos, salvo donde una parte está pegada al vecino y otra no."""
    while len(anillo) > 3:
        antes, despues = np.roll(anillo, 1, 0), np.roll(anillo, -1, 0)
        (ax, az), (bx, bz) = (despues - antes).T, (anillo - antes).T
        desvio = np.abs(ax * bz - az * bx) / np.maximum(np.hypot(ax, az), 1e-9)
        desvio[pegadas != np.roll(pegadas, 1)] = np.inf
        i = desvio.argmin()
        if desvio[i] > 0.05:
            break
        anillo, pegadas = np.delete(anillo, i, 0), np.delete(pegadas, i)
    return anillo, pegadas


def buscar_la_calle(paredes, portales, plantas):
    """
    Añade a cada pared libre que da a la calle la lista de sus puertas, en metros desde su primer punto.
    Cada puerta va en la pared de su edificio más cercana al portal, y calle es lo que se ve desde delante de alguna puerta.
    """
    referencias, lados, a, b = zip(*paredes)
    a, b = np.array(a), np.array(b)
    largos = np.maximum(np.hypot(*(b - a).T), 1e-9)
    rumbos = (b - a) / largos[:, None]
    fuera = np.column_stack((-rumbos[:, 1], rumbos[:, 0]))
    suyas = defaultdict(list)
    for i, referencia in enumerate(referencias):
        suyas[referencia].append(i)

    puertas, calle = defaultdict(list), []
    for referencia, portal in portales:
        if i := suyas.get(referencia):
            avance = np.clip(((portal - a[i]) * rumbos[i]).sum(1), 0, largos[i])
            sitios = a[i] + avance[:, None] * rumbos[i]
            lejos = np.hypot(*(sitios - portal).T)
            k = lejos.argmin()
            if lejos[k] < LEJOS_DEL_PORTAL:
                puertas[i[k]].append(round(float(avance[k]), 1))
                calle.append(sitios[k] + 1.5 * fuera[i[k]])

    calle, medios = np.array(calle), (a + b) / 2 + 0.3 * fuera
    pared, punto = shapely.STRtree(shapely.points(calle)).query(shapely.points(medios), predicate="dwithin", distance=ALCANCE_CALLE)
    de_frente = ((calle[punto] - medios[pared]) * fuera[pared]).sum(1) > 0
    pared, punto = pared[de_frente], punto[de_frente]
    miradas = shapely.linestrings(np.stack((medios[pared], calle[punto]), 1))
    tapadas = np.unique(shapely.STRtree(plantas).query(miradas, predicate="intersects")[0])
    for i in puertas.keys() | set(np.delete(pared, tapadas).tolist()):
        lados[i].append(sorted(puertas[i]))
    return sum(map(len, puertas.values()))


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
    # Con todos los anillos en el mismo sentido se sabe hacia dónde mira cada pared.
    plantas = shapely.orient_polygons(plantas, exterior_cw=True)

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
    orden = np.argsort(cual, kind="stable")
    puntos = np.split(tejados[punto[orden]], np.searchsorted(cual[orden], np.arange(1, len(plantas))))
    con_tejado = [i for i, p in enumerate(puntos) if len(p) >= PUNTOS_TEJADO]
    with ProcessPoolExecutor() as procesos:
        # Con 400 puntos por tejado sobra: las naves grandes tienen miles.
        muestras = [puntos[i][:: len(puntos[i]) // 400 + 1] for i in con_tejado]
        medidos = dict(zip(con_tejado, procesos.map(medir_tejado, plantas[con_tejado], muestras, chunksize=50)))

    separacion = mapa["niveles"]["cerca"]["lado"] / mapa["niveles"]["cerca"]["muestras"]
    ids, edificios, dibujados, errores, subidos = {}, [], [], [], 0
    for i, (referencia, _, pisos, uso) in enumerate(volumenes):
        # El suelo que toca: el borde y los puntos del relieve que caen dentro.
        borde = shapely.get_coordinates(shapely.segmentize(plantas[i], 1))
        x0, z0, x1, z1 = np.floor(np.array(plantas[i].bounds) / separacion) * separacion
        rejilla = np.stack(np.meshgrid(np.arange(x0, x1 + separacion, separacion), np.arange(z0, z1 + separacion, separacion)), 2).reshape(-1, 2)
        pisado = np.concatenate((borde, rejilla[shapely.contains_xy(plantas[i], rejilla)]))
        terreno = altura(*pisado.T)
        base = terreno.min()
        con_lidar = len(puntos[i]) >= PUNTOS_MINIMOS
        medio = np.median(puntos[i][:, 1]) if con_lidar else terreno.max() + pisos * METROS_POR_PLANTA
        # Sin plantas sobre rasante suele ser un sótano o un patio, pero algunos tienen tejado de verdad.
        if pisos < 1 and not (con_lidar and medio - base >= ALTO_MINIMO_SIN_PLANTAS):
            continue
        cumbrera, cima, caidas, error = medidos.get(i) or tejado_a_ojo(plantas[i], medio)
        # Lo que está excavado en una ladera tiene el tejado más bajo que el suelo de arriba, que asomaría por encima.
        falta = (terreno + MARGEN_TEJADO - altura_tejado(pisado, cumbrera, cima, caidas)).max()
        subidos += falta > 0
        errores.append(error)
        dibujados.append(i)
        edificios.append(
            {
                "id": ids.setdefault(referencia, len(ids)),
                "base": round(float(base), 2),
                "alto": round(float(cima - base + max(falta, 0)), 2),
                "cumbrera": [round(float(v), 3) for v in cumbrera],
                "caidas": [round(float(v), 2) for v in caidas],
                "plantas": pisos,
                "uso": uso,
            }
        )

    pegadas = iter(paredes_pegadas(plantas[dibujados]))
    libres = []
    for i, edificio in zip(dibujados, edificios):
        anillos, edificio["fachadas"] = [], []
        for anillo in (plantas[i].exterior, *plantas[i].interiors):
            anillo, tapadas = quitar_puntos_rectos(np.array(anillo.coords[:-1]), next(pegadas))
            suelo = [round(float(v) - edificio["base"], 1) for v in altura(*anillo.T)]
            lados = [None if t else [a, b] for t, a, b in zip(tapadas, suelo, suelo[1:] + suelo[:1])]
            libres += [(volumenes[i][0], lado, a, b) for lado, a, b in zip(lados, anillo, np.roll(anillo, -1, 0)) if lado]
            anillos.append([[round(x, 2), round(z, 2)] for x, z in anillo.tolist()])
            edificio["fachadas"].append(lados)
        edificio["planta"], *edificio["huecos"] = anillos
    portales = [p for m in zona["municipios"] for p in leer_portales(originales / f"A.ES.SDGC.AD.{m}.zip", origen)]
    puertas = buscar_la_calle(libres, portales, plantas[dibujados])

    archivo = destino / "edificios.json"
    archivo.write_text(json.dumps(edificios, separators=(",", ":")), encoding="utf8")

    referencias = {v[0] for v in volumenes}
    escrito = archivo.read_text(encoding="utf8")
    assert not any(r in escrito for r in referencias), "hay referencias catastrales en el archivo publicado"
    assert {r for r, _, pisos, _ in volumenes if pisos > 0} <= ids.keys(), "faltan edificios del Catastro"
    assert abs(desfase.mean()) < 0.3, "el LiDAR y el relieve no están a la misma altura"
    assert all(0 < e["alto"] < 25 for e in edificios), "hay edificios con una altura imposible"

    print(f"{len(ids)} edificios de {len(referencias)} en {len(edificios)} volúmenes, {archivo.stat().st_size / 1e6:.1f} MB")
    errores = np.array([e for e in errores if e is not None])
    print(f"{len(errores)} tejados medidos, el {(errores < 0.15).mean():.0%} con menos de 15 cm de error; el resto, a dos aguas y a ojo")
    a_la_calle = sum(len(lado) > 2 for _, lado, _, _ in libres)
    print(f"{puertas} puertas en su sitio; de {len(libres)} paredes libres, {a_la_calle} dan a la calle")
    print(f"{subidos} volúmenes subidos porque el suelo de la ladera asomaba por el tejado")
    print(f"{len(referencias) - len(ids)} sin plantas sobre rasante ni tejado en el LiDAR: no se dibujan")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    main(sys.argv[1])
