# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["laspy==2.7.0", "lazrs==0.8.2", "numpy==2.6.0", "pillow==13.0.0", "pyogrio==0.13.0", "pyproj==3.8.0", "rasterio==1.5.2", "scipy==1.18.1", "shapely==2.2.0"]
# ///
"""
@author Alonso Coronado Alcalde

Árboles y arbustos de una zona, uno a uno. Las copas salen del LiDAR y, donde no llega, de la foto aérea del IGN: el propio guion
aprende qué colores son copa en la parte que tiene las dos cosas. La especie no está medida: se deduce del uso del suelo, menos las
palmeras, que están apuntadas a mano en la zona porque en la foto se ven sus copas en estrella.
Antes hay que tener el relieve y los edificios. Uso: uv run datos/arboles.py <zona>
"""
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy
import numpy as np
import shapely
from edificios import leer_relieve
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy import ndimage
from scipy.spatial import cKDTree
from suelo import leer_osm, leer_sigpac

RAIZ = Path(__file__).resolve().parent.parent
PIXEL = 0.5
VEGETACION = (3, 4, 5)
ALTO_COPA = 1.2
RADIO_MINIMO, RADIO_MAXIMO = 0.75, 4.5
# Lo que ocupa un árbol para sus vecinos, en radios: las copas no son círculos y sus salientes no son otro árbol.
HUECO = 1.7

OLIVO, ENCINA, FRUTAL, URBANO, RIBERA, MATORRAL, PALMERA = range(7)
# Por el uso del SIGPAC. En los demás, encina: es el árbol que queda suelto en el campo.
ESPECIES = {
    "OV": OLIVO, "VO": OLIVO, "OF": OLIVO, "FY": FRUTAL, "FS": FRUTAL, "FL": FRUTAL,
    "ZU": URBANO, "ED": URBANO, "IM": URBANO, "CA": URBANO, "AG": RIBERA,
}  # fmt: skip
# Un olivo de veinte metros es un eucalipto o un chopo.
ALTO_MAXIMO = {OLIVO: 7, FRUTAL: 7, ENCINA: 12}
ALTO_MATORRAL = 2


def bajar_foto(carpeta, origen, col, fila, lado):
    archivo = carpeta / f"{col}_{fila}.jpg"
    if not archivo.exists():
        x, y = origen["este"] + col * lado, origen["norte"] - fila * lado
        peticion = urllib.request.Request(
            "https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES="
            f"&CRS=EPSG:25830&BBOX={x},{y - lado},{x + lado},{y}&WIDTH={int(lado / PIXEL)}&HEIGHT={int(lado / PIXEL)}&FORMAT=image/jpeg",
            headers={"User-Agent": "heroe-world-datos/1.0"},
        )
        with urllib.request.urlopen(peticion, timeout=120) as respuesta:
            contenido = respuesta.read()
        parcial = archivo.with_suffix(".parcial")
        parcial.write_bytes(contenido)
        parcial.replace(archivo)
    return np.asarray(Image.open(archivo).convert("RGB"))


def colores(foto):
    """Por píxel, el brillo y dos diferencias de color; y lo mismo del suelo claro de alrededor, con el que contrastan las copas."""
    r, g, b = (foto[..., i].astype(np.float32) for i in range(3))

    def medir(plano, cuantil):
        grueso = plano.reshape(len(plano) // 8, 8, -1, 8).mean((1, 3))
        suelo = ndimage.uniform_filter(ndimage.percentile_filter(grueso, cuantil, size=7), 3)
        return ndimage.uniform_filter(plano, 3), ndimage.zoom(suelo, 8, order=1)

    with ThreadPoolExecutor(3) as hilos:
        medidos = hilos.map(medir, (0.3 * r + 0.59 * g + 0.11 * b, g - r, b - r), (75, 25, 25))
        return [plano for par in medidos for plano in par]


def medir_copas(archivos, origen, altura, radio):
    """Lo que levanta la vegetación sobre el suelo en cada píxel, y qué píxeles cubre el LiDAR."""
    n = int(2 * radio / PIXEL)
    alto, cubierto = np.zeros((n, n), np.float32), np.zeros((n, n), bool)

    def leer(archivo):
        nube = laspy.read(archivo)
        verde = np.isin(nube.classification, VEGETACION)
        x, y, z = (np.asarray(eje)[verde] for eje in (nube.x, nube.y, nube.z))
        return nube.header, x - origen["este"], origen["norte"] - y, z - origen["altitud"]

    with ThreadPoolExecutor(2) as hilos:
        for cabecera, x, z, y in hilos.map(leer, archivos):
            este, oeste = cabecera.maxs[0] - origen["este"], cabecera.mins[0] - origen["este"]
            norte, sur = origen["norte"] - cabecera.maxs[1], origen["norte"] - cabecera.mins[1]
            f0, f1, c0, c1 = (int(round((v + radio) / PIXEL)) for v in (norte, sur, oeste, este))
            cubierto[max(f0, 0) : max(f1, 0), max(c0, 0) : max(c1, 0)] = True
            dentro = np.maximum(abs(x), abs(z)) < radio
            x, y, z = x[dentro], y[dentro], z[dentro]
            fila, col = ((z + radio) / PIXEL).astype(int), ((x + radio) / PIXEL).astype(int)
            np.maximum.at(alto, (fila, col), y - altura(x, z))
    return alto, cubierto


def separar(mancha, tope):
    """
    De una mancha de copas a árboles sueltos: el píxel más metido en la mancha es el centro de uno, y así hasta que no queda ninguno
    que no caiga en otro. `tope` es el radio más grande que puede tener uno en cada píxel. Devuelve los centros, en píxeles, y a qué
    árbol va cada píxel de la mancha.
    """
    hondo = np.minimum(ndimage.distance_transform_edt(mancha), tope / PIXEL).astype(np.float32)
    fila, col = np.nonzero(hondo * PIXEL >= RADIO_MINIMO)
    orden = np.argsort(-ndimage.uniform_filter(hondo, 3)[fila, col], kind="stable")
    fila, col = fila[orden], col[orden]
    margen = int(HUECO * hondo.max()) + 1
    ocupado = np.zeros(np.add(mancha.shape, 2 * margen), bool)
    centros = []
    for f, c, r in zip(fila.tolist(), col.tolist(), hondo[fila, col].tolist()):
        if not ocupado[f + margen, c + margen]:
            k = int(HUECO * r)
            y, x = np.ogrid[-k : k + 1, -k : k + 1]
            ocupado[f + margen - k : f + margen + k + 1, c + margen - k : c + margen + k + 1] |= x * x + y * y <= (HUECO * r) ** 2
            centros.append((f, c, r))
    centros = np.array(centros)
    pixeles = np.argwhere(mancha)
    cerca, arbol = cKDTree(centros[:, :2]).query(pixeles, distance_upper_bound=margen + 1)
    suyo = cerca <= HUECO * np.append(centros[:, 2], 0)[arbol] + 1
    return centros, pixeles[suyo], arbol[suyo]


def main(id_zona):
    zona = json.loads((RAIZ / f"datos/zonas/{id_zona}.json").read_text(encoding="utf8"))
    originales = RAIZ / f"datos/originales/{id_zona}"
    destino = RAIZ / f"public/mapas/{id_zona}"
    mapa = json.loads((destino / "mapa.json").read_text(encoding="utf8"))
    origen, radio = mapa["origen"], zona["radioDetalle"]
    altura = leer_relieve(destino, mapa)
    n = int(2 * radio / PIXEL)

    def pintar(formas):
        return rasterize([f if isinstance(f, tuple) else (f, 1) for f in formas], (n, n), transform=from_origin(-radio, -radio, PIXEL, -PIXEL), dtype="uint8")

    recintos = [leer_sigpac(a, origen) for m in zona["municipios"] for a in originales.glob(f"sigpac_*_{m}.zip")]
    formas, usos = (np.concatenate(grupo) for grupo in zip(*recintos))
    nombres = ["", *sorted(set(usos))]
    uso = pintar([(f, nombres.index(u)) for f, u in zip(formas, usos) if not f.is_empty])
    osm = leer_osm(originales / "osm.json", origen)
    arroyos, vias = (shapely.union_all([linea for etiquetas, linea in osm if clave in etiquetas]) for clave in ("waterway", "highway"))
    cauce, ribera = ((pintar([arroyos.buffer(ancho)]) > 0) | (uso == nombres.index("AG")) for ancho in (12, 40))
    palmeras = np.array(zona["palmeras"]).reshape(-1, 2)
    # Aquí no puede haber ninguno: el agua que se dibuja, el centro de los caminos, los puentes, las murallas y las palmeras.
    libre = pintar(
        [arroyos.buffer(2.5), vias.buffer(1.5), shapely.MultiPoint(palmeras).buffer(3)]
        + [shapely.LineString(p["eje"]).buffer(p["ancho"]) for p in zona["puentes"]]
        + [linea.buffer(2) for etiquetas, linea in osm if etiquetas.get("barrier") == "city_wall"]
    ) == 0  # fmt: skip
    edificios, hitos = (json.loads((destino / f"{lista}.json").read_text(encoding="utf8")) for lista in ("edificios", "hitos"))
    casas = shapely.union_all(
        [shapely.Polygon(e["planta"], e["huecos"]) for e in edificios] + [shapely.Point(h["x"], h["z"]).buffer(8) for h in hitos]
    )
    # En la foto, las sombras de las casas parecen copas: solo vale en el campo y lejos de cualquier edificio.
    campo = ~np.isin(uso, [nombres.index(u) for u in ("ZU", "ED")]) & (pintar([casas.buffer(8)]) == 0)

    (originales / "foto").mkdir(exist_ok=True)
    foto = np.concatenate([np.concatenate([bajar_foto(originales / "foto", origen, c, f, radio) for c in (-1, 0)], 1) for f in (-1, 0)])
    planos = colores(foto)
    alto, cubierto = medir_copas(sorted((originales / "lidar").glob("*.LAZ")), origen, altura, radio)
    alisado = ndimage.median_filter(alto, 3)
    copa = alisado > ALTO_COPA

    aprender = np.flatnonzero(cubierto & campo)[::20]
    ejemplos = np.column_stack([plano.ravel()[aprender] for plano in planos] + [np.ones(len(aprender))])
    es_copa = copa.ravel()[aprender]
    pesos = np.linalg.lstsq(ejemplos, es_copa.astype(float), rcond=None)[0]
    parecido = sum(peso * plano for peso, plano in zip(pesos, planos)) + pesos[-1]
    # Se corta donde la foto da tanta superficie de copas como el LiDAR; aparte lo plantado, donde hay muchas más que en el resto.
    # Donde hay LiDAR basta con que la foto no lo desmienta.
    plantado = np.isin(uso, [nombres.index(u) for u, especie in ESPECIES.items() if especie in (OLIVO, FRUTAL) and u in nombres])
    seguro, posible = np.zeros_like(copa), np.zeros_like(copa)
    for grupo in (plantado, ~plantado):
        suyos = grupo.ravel()[aprender]
        parte = es_copa[suyos].mean()
        corte, corte_flojo = np.quantile(ejemplos[suyos] @ pesos, [1 - parte, 1 - 2 * parte])
        seguro |= grupo & (parecido > corte)
        posible |= grupo & (parecido > corte_flojo)
    # En los cauces la maleza es tan cerrada que el láser no llega al suelo y la mide como si lo fuera: ahí manda la foto.
    medida = ((copa & posible) | (cauce & campo & seguro)) & (pintar([casas.buffer(0.8)]) == 0)
    mancha = ndimage.binary_closing(np.where(cubierto, medida, campo & seguro) & libre, np.ones((3, 3)))
    trozos, _ = ndimage.label(mancha)
    # En metros cuadrados. Entre olivos en hilera una manchita es uno joven; en el resto, casi siempre nada.
    mancha &= (np.bincount(trozos.ravel()) * PIXEL**2)[trozos] >= np.where(plantado, 2, 3.5)
    # Sin medir la altura no se sabe si una copa enorme es de un árbol o de varios.
    tope = np.where(cubierto, np.clip(0.9 * alisado, 1.5, np.maximum(RADIO_MAXIMO, 0.35 * alisado)), RADIO_MAXIMO)

    centros, pixeles, arbol = separar(mancha, tope)
    fila, col = centros[:, :2].astype(int).T
    x, z = (col + 0.5) * PIXEL - radio, (fila + 0.5) * PIXEL - radio
    cuantos = np.bincount(arbol, minlength=len(centros))
    radios = np.sqrt(cuantos * PIXEL**2 / np.pi)
    # El 90 % más bajo de cada copa: así un cable que pase por encima no la estira.
    altos = alto[*pixeles.T]
    altos = altos[np.lexsort((altos, arbol))][np.cumsum(cuantos) - cuantos + (cuantos * 0.9).astype(int)].clip(ALTO_COPA)
    medido, en_campo = cubierto[fila, col], campo[fila, col] & ~ribera[fila, col]
    recta = np.polyfit(radios[medido & en_campo], altos[medido & en_campo], 1)
    altos = np.where(medido, altos, np.polyval(recta, radios))
    especies = np.array([ESPECIES.get(u, ENCINA) for u in nombres])[uso[fila, col]]
    especies[(altos > np.array([ALTO_MAXIMO.get(e, np.inf) for e in range(6)])[especies])] = RIBERA
    especies[~plantado[fila, col] & (uso[fila, col] != nombres.index("ZU")) & ribera[fila, col]] = RIBERA
    especies[(np.isin(especies, (ENCINA, RIBERA)) | cauce[fila, col]) & (altos < ALTO_MATORRAL)] = MATORRAL

    fila, col = ((palmeras[:, ::-1] + radio) / PIXEL).astype(int).T
    altos_palmera = np.array([np.quantile(alto[f - 3 : f + 4, c - 3 : c + 4], 0.9) for f, c in zip(fila, col)])
    # Lo pequeño que asoma alrededor es la propia palmera: la foto tumba lo alto, y su copa no cae justo donde la mide el LiDAR.
    lejos, cual = cKDTree(palmeras).query(np.column_stack((x, z)))
    queda = (radios > 2.6) | (lejos > 2 + 0.4 * np.pad(altos_palmera, (0, 1))[cual])
    x, z, altos, radios, especies, medido = (dato[queda] for dato in (x, z, altos, radios, especies, medido))
    x, z = np.concatenate(((x, z), palmeras.T), 1)
    altos, especies = np.append(altos, altos_palmera), np.append(especies, np.full(len(palmeras), PALMERA))
    # Las hojas crecen hasta que la palmera tiene unos cinco metros; luego solo crece el tronco.
    radios = np.append(radios, np.minimum(1 + 0.45 * altos_palmera, 3.2))

    arboles = np.column_stack((x, altura(x, z), z, altos, radios)).round(1)
    archivo = destino / "arboles.json"
    archivo.write_text(json.dumps([[*a, e] for a, e in zip(arboles.tolist(), especies.tolist())], separators=(",", ":")), encoding="utf8")

    assert np.isfinite(arboles).all() and (altos >= ALTO_COPA).all() and altos.max() < 40, "hay árboles con una altura imposible"
    assert not shapely.contains_xy(casas, x, z).any(), "hay árboles dentro de una casa o de un monumento"
    # La misma cuenta que se hace donde no hay LiDAR, pero donde sí lo hay: así se sabe cuánto acierta la foto sola.
    prueba = cubierto & campo & ~cauce
    print(f"{len(x)} árboles, {medido.sum() + len(palmeras)} de ellos medidos con el LiDAR; {archivo.stat().st_size / 1e6:.1f} MB")
    print("olivos, encinas, frutales, urbanos, de ribera, matas y palmeras:", *np.bincount(especies, minlength=7))
    print(f"la foto sola encuentra el {seguro[prueba & copa].mean():.0%} de las copas y el {copa[prueba & seguro].mean():.0%} de lo que ve lo es")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    main(sys.argv[1])
