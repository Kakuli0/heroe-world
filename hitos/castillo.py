"""
@author Alonso Coronado Alcalde

Modela el castillo y lo exporta para el juego:

    blender --background --factory-startup --python hitos/castillo.py -- <zona>

Todo va en metros del mapa: `x` al este, `z` al sur, `y` sobre el origen. Plantas y alturas salen del LiDAR de 2024 (error de
unos 5 cm); los huecos, de medir sobre fotos de Wikimedia Commons (unos 25 cm), hechas por Kani, Tulumnes, PMRMaeyaert y Toni
Valls Pou. Lo que no se ha podido medir dice «estimado». Los muros se nombran de izquierda a derecha según se ven desde fuera.
"""

import json
import sys
from math import atan2, cos, floor, hypot, pi, radians, sin, sqrt
from pathlib import Path
from random import Random

import bmesh
import bpy

ZONA = sys.argv[sys.argv.index("--") + 1]
CARPETA = Path(__file__).resolve().parents[1] / "public/mapas" / ZONA
HITO = next(h for h in json.loads((CARPETA / "hitos.json").read_text(encoding="utf8")) if h["id"] == "castillo")

bpy.ops.wm.read_factory_settings(use_empty=True)
MATERIALES = [bpy.data.materials.new(nombre) for nombre in ("granito", "pizarra", "ladrillo", "hierba", "hueco")]


def coleccion(nombre):
    nueva = bpy.data.collections.new(nombre)
    bpy.context.scene.collection.children.link(nueva)
    return nueva


SOLIDOS, HUECOS, DETALLE = coleccion("solidos"), coleccion("huecos"), coleccion("detalle")


# --- Piezas ---------------------------------------------------------------------------------------------------------------


def cuerpo(destino, anillos, material="granito", fondo=None):
    """Sólido cerrado que pasa por una fila de contornos con los mismos puntos. `fondo` es el material del primero."""
    n, k = len(anillos[0]), len(anillos)
    caras = [tuple(range(n)), tuple(range(n * (k - 1), n * k))]
    caras += [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(k - 1) for i in range(n)]
    malla = bpy.data.meshes.new("cuerpo")
    # En Blender el norte es +Y. Al exportar vuelve a ser -Z.
    malla.from_pydata([(x - HITO["x"], HITO["z"] - z, y - HITO["y"]) for anillo in anillos for x, y, z in anillo], [], caras)
    for m in MATERIALES:
        malla.materials.append(m)
    malla.polygons.foreach_set("material_index", [malla.materials.find(fondo or material)] + [malla.materials.find(material)] * (len(caras) - 1))
    bm = bmesh.new()
    bm.from_mesh(malla)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(malla)
    bm.free()
    destino.objects.link(bpy.data.objects.new("cuerpo", malla))


def en_alto(planta, alto):
    """`alto` puede ser una altura por esquina: así se hacen las coronaciones en ruina."""
    return [(x, y, z) for (x, z), y in zip(planta, alto if isinstance(alto, list) else [alto] * len(planta))]


def prisma(planta, bajo, alto, material="granito", destino=SOLIDOS):
    cuerpo(destino, [en_alto(planta, bajo), en_alto(planta, alto)], material)


def pared(a, b):
    """La cara exterior de un muro: da el punto a `s` metros de `a`, a la altura `y` y `sale` metros por delante."""
    largo = hypot(b[0] - a[0], b[1] - a[1])
    ux, uz = (b[0] - a[0]) / largo, (b[1] - a[1]) / largo
    return lambda s, y, sale=0.0: (a[0] + ux * s - uz * sale, y, a[1] + uz * s + ux * sale)


def pieza(cara, contorno, sale=0.15, grosor=0.6, material="granito"):
    cuerpo(SOLIDOS, [[cara(s, y, d) for s, y in contorno] for d in (sale - grosor, sale)], material)


def hueco(cara, contorno, fondo=1.2, interior="hueco"):
    cuerpo(HUECOS, [[cara(s, y, d) for s, y in contorno] for d in (-fondo, 0.7)], "granito", interior)


def caja(s0, s1, y0, y1):
    return [(s0, y0), (s1, y0), (s1, y1), (s0, y1)]


def arco(s0, s1, y0, y1, flecha=None, lados=8):
    """Hueco con la parte de arriba en arco. Sin `flecha`, de medio punto."""
    radio = (s1 - s0) / 2
    flecha = flecha or radio
    curva = [(s0 + radio + radio * cos(pi * i / lados), y1 - flecha + flecha * sin(pi * i / lados)) for i in range(lados + 1)]
    return [(s0, y0), (s1, y0), *curva]


def roto(s0, s1, y0, y1):
    """Boquete que llena ese rectángulo, distinto en cada sitio y siempre igual."""
    suerte = Random(s0 * y1)
    puntos = [(r * cos(g), r * sin(g)) for r, g in ((suerte.uniform(0.75, 1.2), 2 * pi * i / 11) for i in range(11))]
    (s_min, y_min), (s_max, y_max) = (tuple(lado(p[i] for p in puntos) for i in (0, 1)) for lado in (min, max))
    return [(s0 + (s1 - s0) * (s - s_min) / (s_max - s_min), y0 + (y1 - y0) * (y - y_min) / (y_max - y_min)) for s, y in puntos]


def torno(x, z, perfil, lados=16):
    """Pieza redonda. `perfil` son parejas de radio y altura, de abajo arriba."""
    cuerpo(SOLIDOS, [[(x + r * cos(2 * pi * i / lados), y, z + r * sin(2 * pi * i / lados)) for i in range(lados)] for r, y in perfil])


def encoger(planta, metros):
    """La misma planta, con cada esquina `metros` más cerca del centro."""
    cx, cz = (sum(p[i] for p in planta) / len(planta) for i in (0, 1))
    return [(x + (cx - x) * metros / hypot(cx - x, cz - z), z + (cz - z) * metros / hypot(cx - x, cz - z)) for x, z in planta]


def canes(linea, alto, largo=1.25, paso=0.72, lejos_de=()):
    """Ménsulas que llevaban el parapeto. Ancho, vuelo y escalón, estimados sobre las fotos."""
    perfil = [(-0.05, 0), (0.65, 0), (0.65, -0.32 * largo), (0.33, -0.45 * largo), (0.33, -0.74 * largo), (-0.05, -largo)]
    for a, b in zip(linea, linea[1:]):
        metros = hypot(b[0] - a[0], b[1] - a[1])
        cuantos = max(1, floor(metros / paso))
        for i in range(cuantos):
            s = (i + 0.5) * metros / cuantos
            cara = pared(a, b)
            x, _, z = cara(s, alto)
            if all(hypot(x - cx, z - cz) > 1.7 for cx, cz in lejos_de):
                cuerpo(DETALLE, [[cara(s + d, alto + y, sale) for sale, y in perfil] for d in (-0.18, 0.18)])


def torre(planta, base, alto, monticulo):
    """`alto` es la cara de arriba de los canes. El centro está algo más alto: escombro cubierto de hierba."""
    prisma(planta, base, alto)
    borde, centro = encoger(planta, 0.8), encoger(planta, 3.2)
    cuerpo(SOLIDOS, [en_alto(borde, alto - 1), en_alto(borde, alto + 0.05), en_alto(centro, monticulo)], "hierba")
    canes([*planta, planta[0]], alto)


def lienzo(exterior, interior, base, alto):
    """`exterior` e `interior` son las dos caras, en el mismo sentido. Los extremos entran en las torres."""
    prisma([*exterior, *interior[::-1]], base, alto)
    a_lo_largo = lambda t: [tuple(e + (i - e) * t for e, i in zip(p, q)) for p, q in zip(exterior, interior)]
    borde, centro = ([*a_lo_largo(t), *a_lo_largo(1 - t)[::-1]] for t in (0.15, 0.4))
    cuerpo(SOLIDOS, [en_alto(borde, alto - 1), en_alto(borde, alto + 0.05), en_alto(centro, alto + 0.3)], "hierba")
    canes(exterior, alto)


# --- Torre del homenaje ---------------------------------------------------------------------------------------------------

BASE = 11.0
NORTE, ESTE, SUR, OESTE = (158.12, -510.39), (170.35, -499.46), (159.29, -486.89), (146.92, -497.79)
CENTRO = (158.67, -498.63)
MOLDURA, CIMA = 47.4, 63.4
# Ejes de la torre: `u` hacia el sureste y `v` hacia el suroeste.
U = tuple((e - n) / hypot(ESTE[0] - NORTE[0], ESTE[1] - NORTE[1]) for n, e in zip(NORTE, ESTE))
MEDIO_U, MEDIO_V, RADIO = 8.2, 8.38, 4.2


def en_torre(u, v):
    return (CENTRO[0] + U[0] * u - U[1] * v, CENTRO[1] + U[1] * u + U[0] * v)


def escudo(x, z, rumbo, abajo, arriba, radio=1.2):
    """El de los Sotomayor: fondo liso de punta redonda y bandas de dientes al tresbolillo."""
    en = lambda a, r, y: (x + r * cos(rumbo + a), y, z + r * sin(rumbo + a))
    medio, columnas, filas = radians(78), 10, 7
    punta = lambda a: abajo + 1.3 * (1 - sqrt(max(0, 1 - (a / medio) ** 2)))
    for i in range(columnas):
        a, b = (medio * (2 * k / columnas - 1) for k in (i, i + 1))
        borde = [(a, punta(a)), (b, punta(b)), (b, arriba), (a, arriba)]
        cuerpo(DETALLE, [[en(p, r, y) for p, y in borde] for r in (radio - 0.1, radio + 0.07)])
        for j in range(filas):
            y = arriba - 0.42 - j * (arriba - abajo - 0.5) / filas - (i % 2) * 0.24
            if y - 0.3 > punta((a + b) / 2) + 0.12:
                diente = [(a, y - 0.27), (b, y - 0.27), (b, y), (a, y)]
                cuerpo(DETALLE, [[en(p, r, h) for p, h in diente] for r in (radio, radio + 0.2)])


def homenaje():
    esquinas = [NORTE, OESTE, SUR, ESTE]
    prisma(esquinas, BASE, MOLDURA)
    prisma(encoger(esquinas, -0.25), MOLDURA - 0.4, MOLDURA)

    redondo = []
    for k in range(4):
        su, sv = (-1, 1, 1, -1)[k], (1, 1, -1, -1)[k]
        for i in range(7):
            g = pi - (k + i / 6) * pi / 2
            redondo.append(en_torre(su * (MEDIO_U - RADIO) + RADIO * cos(g), sv * (MEDIO_V - RADIO) + RADIO * sin(g)))
    prisma(redondo, MOLDURA - 0.2, CIMA)
    borde, centro = encoger(redondo, 0.7), encoger(redondo, 3)
    cuerpo(SOLIDOS, [en_alto(borde, CIMA - 1), en_alto(borde, CIMA + 0.05), en_alto(centro, CIMA + 0.55)], "hierba")

    garitas = []
    # Las del centro bajan hasta la moldura. La del noroeste se queda corta: debajo está la ventana gótica.
    for u, v, bajo, tope in ((-MEDIO_U - 0.1, 0, 52, 64.6), (MEDIO_U + 0.1, 0, 47.7, 64.4), (0, -MEDIO_V - 0.1, 47.7, 64.8), (0, MEDIO_V + 0.1, 47.7, 64.8)):
        x, z = en_torre(u, v)
        aro = 53.7 if bajo > 50 else 52.7
        cono = [(0.2, bajo), (0.35, bajo + 0.25), (0.25, bajo + 0.5), (0.9, aro - 1), (1.2, aro - 0.35)]
        aro_alto = aro + 7.3
        torno(x, z, [*cono, (1.45, aro - 0.2), (1.45, aro + 0.1), (1.2, aro + 0.2), (1.2, aro_alto - 0.25), (1.42, aro_alto - 0.1), (1.42, aro_alto + 0.15), (1.2, aro_alto + 0.3), (1.2, tope - 0.45), (1.36, tope - 0.35), (1.36, tope)])
        escudo(x, z, atan2(z - CENTRO[1], x - CENTRO[0]), aro + 0.6, aro + 5.5)
        garitas.append((x, z))
    diagonal = (MEDIO_U + MEDIO_V) / 2 * sqrt(2) - RADIO * (sqrt(2) - 1)
    for x0, z0 in esquinas:
        d = hypot(x0 - CENTRO[0], z0 - CENTRO[1])
        dx, dz = (x0 - CENTRO[0]) / d, (z0 - CENTRO[1]) / d
        x, z = CENTRO[0] + dx * diagonal, CENTRO[1] + dz * diagonal
        torno(x, z, [(0.2, 54.2), (0.75, 55.6), (1.1, 56.9), (1.42, 57.1), (1.42, 57.45), (1.2, 57.55), (1.2, 63.35), (1.36, 63.45), (1.36, 64.05)])
        escudo(x, z, atan2(dz, dx), 57.9, 63)
        garitas.append((x, z))
        # Del cuadrado se pasa al redondo con una pirámide de ocho escalones en cada esquina.
        for i in range(8):
            t = i / 8
            px, pz = x0 - dx * (d - diagonal) * t, z0 - dz * (d - diagonal) * t
            hacia = [((q[0] - x0) / hypot(q[0] - x0, q[1] - z0), (q[1] - z0) / hypot(q[0] - x0, q[1] - z0)) for q in esquinas if 9 < hypot(q[0] - x0, q[1] - z0) < 20]
            (ax, az), (bx, bz) = hacia
            lado = 4.4
            prisma([(px, pz), (px + ax * lado, pz + az * lado), (px + (ax + bx) * lado, pz + (az + bz) * lado), (px + bx * lado, pz + bz * lado)], MOLDURA - 0.2, MOLDURA + 3.8 * (i + 1) / 8)
    canes([*redondo, redondo[0]], CIMA, 1.6, 0.8, garitas)

    # Casetón de la escalera. En las fotos antiguas está medio caído; el LiDAR ya lo da entero.
    torno(153.1, -496.05, [(1.6, CIMA - 1), (1.6, 66.2), (1, 67.2), (0.1, 67.6)])

    so, se, ne, no = pared(OESTE, SUR), pared(SUR, ESTE), pared(ESTE, NORTE), pared(NORTE, OESTE)
    # Suroeste, la que mira al pueblo.
    pieza(so, [(7.9, 40.8), (8.25, 40.8), (8.25, 42.55), (11.25, 42.55), (11.25, 40.8), (11.6, 40.8), (11.6, 42.9), (7.9, 42.9)])
    curva = [(cos(pi * i / 8), sin(pi * i / 8)) for i in range(9)]
    pieza(so, [(9.75 + 1.25 * c, 40.85 + 1.35 * s) for c, s in curva] + [(9.75 + 1.0 * c, 40.85 + 1.1 * s) for c, s in curva[::-1]])
    hueco(so, arco(9.42, 10.3, 37.9, 40.2))
    pieza(so, caja(4.65, 5.9, 57.5, 58.05))
    pieza(so, caja(4.65, 5.9, 55.75, 55.95))
    hueco(so, caja(4.82, 5.75, 56, 57.45))
    hueco(so, caja(6.1, 6.28, 55.8, 57.05))
    # Sureste.
    pieza(se, caja(10.1, 12.1, 57.4, 58.2))
    hueco(se, [(10.4, 54.6), (11.75, 54.7), (11.6, 55.4), (11.7, 57.3), (10.45, 57.3)])
    hueco(se, caja(11.25, 11.65, 32.7, 33.6))
    hueco(se, caja(6.5, 7.1, 33.7, 34))
    hueco(se, caja(2.2, 2.6, 23.8, 24.9))
    # Noreste.
    hueco(ne, caja(11, 11.85, 55.6, 57.1))
    hueco(ne, caja(9.6, 9.8, 43, 44))
    # Noroeste, al patio. De la ventana gótica no hay foto de cerca: el dibujo del arco es estimado.
    eje = 8.3
    ogiva = [(1.25, 50.2), (1.2, 50.9), (0.8, 51.5), (0.3, 52.0), (0, 52.8), (-0.3, 52.0), (-0.8, 51.5), (-1.2, 50.9), (-1.25, 50.2)]
    pieza(no, [(eje - 1.25, 45.9), (eje + 1.25, 45.9), *((eje + s, y) for s, y in ogiva)], 0.28)
    hueco(no, [(eje - 0.8, 46.2), (eje + 0.8, 46.2), (eje + 0.8, 49.6), (eje + 0.65, 50.2), (eje + 0.4, 50.45), (eje, 50.1), (eje - 0.4, 50.45), (eje - 0.65, 50.2), (eje - 0.8, 49.6)])
    hueco(no, caja(10.9, 11.65, 55.75, 56.9))
    hueco(no, caja(2.1, 2.5, 42, 42.4))
    hueco(no, caja(7.8, 8.45, 40.1, 41.3))


# --- Recinto --------------------------------------------------------------------------------------------------------------

TORRES = {
    "N": [(135.4, -535.6), (127.82, -537.76), (125.99, -531.48), (133.6, -529.4)],
    "NM": [(160.32, -532.22), (152.12, -535.52), (149.1, -527.98), (157.37, -524.98)],
    "NE": [(181.0, -518.9), (174.36, -522.25), (171.5, -515.5), (177.21, -512.62)],
    "S": [(138.06, -482.46), (142.98, -477.44), (148.0, -481.9), (145.4, -485.7), (142.0, -486.8)],
    "SM": [(122.72, -498.34), (117.58, -490.95), (125.0, -485.87), (128.35, -491.63)],
    "O": [(110.79, -507.83), (107.2, -500.99), (112.9, -498.1), (116.5, -504.9)],
    "OM": [(122.99, -522.38), (119.58, -524.64), (114.46, -517.25), (118.0, -514.7)],
}


def recinto():
    n, nm, ne, s, sm, o, om = TORRES.values()
    torre(n, 10, 37.2, 37.7)
    torre(nm, 11, 35.8, 36.5)
    torre(ne, 11, 37.2, 37.8)
    torre(s, 15, 38.8, 39.3)
    torre(o, 11, 37.4, 38.1)
    torre(om, 11, 38.05, 38.6)
    # A la de en medio del lado sur se le ha caído la coronación.
    prisma(sm, 12, [35.2, 36.4, 36, 35.9])
    cuerpo(SOLIDOS, [en_alto(encoger(sm, 0.6), 34), en_alto(encoger(sm, 0.6), [35.25, 36.45, 36.05, 35.95]), en_alto(encoger(sm, 2.4), 36.6)], "hierba")

    lienzo([(149.6, -527.8), (134.0, -533.3)], [(150.5, -524.7), (133.2, -531.0)], 11, 33.7)
    lienzo([(173.2, -518.85), (156.8, -525.2)], [(172.3, -516.45), (155.9, -522.7)], 11, 34.0)
    lienzo([(166.5, -501.9), (175.6, -514.7)], [(164.0, -504.3), (172.6, -514.7)], 11, 35.9)
    lienzo([(147.6, -484.2), (155.4, -491.4)], [(145.2, -486.6), (152.4, -494.0)], 15, 36.8)
    lienzo([(127.6, -492.1), (139.6, -484.3)], [(126.2, -496.2), (141.5, -487.2)], 14, 35.5)
    lienzo([(118.0, -514.2), (112.6, -506.4)], [(120.0, -512.9), (114.6, -505.0)], 11, 34.3)
    lienzo([(127.9, -530.4), (122.3, -521.3)], [(129.9, -528.4), (124.3, -519.7)], 11, 34.4)

    # El lienzo entre las torres O y SM está caído: queda un muro bajo, el arranque junto a la O y el roto en la SM.
    caido = pared((112.2, -501.2), (120.4, -495.7))
    pieza(caido, [(0, 12), (9.6, 12), (9.6, 26), (7, 26.1), (4, 25.7), (2.6, 26), (2.2, 28.5), (1.7, 30.5), (1.9, 33), (1.3, 34.9), (0, 34.9)], 0, 2.4)

    cara = pared(n[0], n[1])
    hueco(cara, caja(2.06, 2.7, 34.6, 35.4))
    hueco(cara, roto(3.1, 4.9, 30.1, 33.35))
    cara = pared(n[1], n[2])
    hueco(cara, caja(3.78, 4.45, 34.05, 34.95))
    hueco(cara, roto(-0.5, 0.85, 25.7, 27.5), 0.8, "pizarra")

    cara = pared((126.6, -528.3), (123.0, -522.4))
    hueco(cara, caja(-0.43, 0.43, 31.3, 32.65))
    hueco(cara, roto(-0.75, 0.65, 27.2, 30.1), 3)
    hueco(cara, roto(3.93, 6.0, 27.1, 31.5), 3)

    cara = pared(om[1], om[2])
    hueco(cara, caja(2.5, 3.5, 31, 32.3))
    hueco(cara, roto(3.1, 6.3, 26.8, 30.6), 2)
    hueco(cara, caja(4.1, 4.5, 22, 23.2))
    hueco(pared(om[2], om[3]), roto(1.8, 2.85, 20.3, 22.5))

    cara = pared((116.4, -511.9), (112.83, -506.72))
    hueco(cara, roto(-3.6, 0.8, 26.8, 31.2), 3)
    hueco(cara, roto(3.2, 5.8, 27, 29.4), 3)

    cara = pared(o[0], o[1])
    hueco(cara, caja(3, 4.3, 33.9, 35.2))
    hueco(cara, roto(2.8, 3.9, 27, 28.85))
    cara = pared(o[1], o[2])
    hueco(cara, caja(2.4, 3.9, 30.3, 32.3))
    hueco(cara, roto(2.4, 3.95, 26.6, 28.95))

    hueco(pared(sm[0], sm[1]), [(-0.8, 26.7), (3.9, 26.7), (3.4, 29.4), (2.3, 30.8), (1.5, 33.4), (0.9, 38), (-0.8, 38)], 0.9, "pizarra")
    cara = pared(sm[1], sm[2])
    hueco(cara, caja(4.55, 5.6, 31.3, 32.55))
    hueco(cara, roto(4.85, 6.4, 25.85, 28.8))
    hueco(cara, caja(4.45, 4.85, 23.2, 24.25))

    cara = pared(s[1], s[2])
    hueco(cara, roto(3.3, 5.4, 32.5, 35.6))
    hueco(cara, caja(2.65, 3.25, 36.45, 37.2))
    # El friso por donde entraba el tejado del palacio.
    for a, b in ((s[0], s[1]), (s[1], s[2])):
        largo = hypot(b[0] - a[0], b[1] - a[1])
        pieza(pared(a, b), caja(-0.12, largo + 0.12, 32.65, 33.1), 0.12)
    pieza(pared((148.4, -484.9), (154.8, -490.85)), caja(0, 8.6, 32.65, 33.1), 0.12)

    hueco(pared(ne[0], ne[1]), caja(1.62, 2.22, 34.55, 35.3))
    hueco(pared(ne[1], ne[2]), caja(1.75, 2.4, 33.8, 35.5))
    hueco(pared(nm[0], nm[1]), caja(5, 6, 33.5, 34.85))
    hueco(pared(nm[1], nm[2]), caja(3.05, 4.25, 25.05, 26.4), 0.4, "granito")

    # Puerta principal, con su alfiz y el escudo encima.
    cara = pared((172.8, -519.0), (157.4, -525.0))
    pieza(cara, arco(6.35, 10.6, 12, 22.4), 0.12)
    pieza(cara, caja(6.0, 10.9, 22.65, 22.9), 0.18)
    hueco(cara, arco(7.53, 9.44, 12, 21.3), 3.5)
    pieza(cara, caja(7.6, 9.6, 27.85, 30.7), 0.12)
    hueco(cara, caja(7.85, 9.35, 28.1, 30.45), 0.1, "granito")
    pieza(cara, [(8.1, 30.2), (8.1, 29.0), (8.6, 28.4), (9.1, 29.0), (9.1, 30.2)], 0.1)
    hueco(cara, caja(8.4, 9.1, 31.35, 31.95))

    cara = pared((149.1, -528.0), (134.9, -533.0))
    hueco(cara, roto(3.1, 4.35, 27.5, 30.6), 3.5)
    hueco(cara, roto(1.05, 2.45, 25.7, 27.4))
    hueco(cara, roto(7.2, 9, 25.2, 27.2), 3.5)
    hueco(cara, roto(12.6, 13.65, 31.25, 33.35))

    # Restos en el patio.
    prisma([(127.6, -526.4), (133.9, -522.3), (133.0, -520.9), (126.7, -525.0)], 14, [26.6, 25.2, 25.0, 26.6])
    prisma([(144.4, -497.6), (146.9, -499.0), (148.4, -496.4), (146.4, -494.4)], 14, [32.2, 32.8, 33.2, 31.4])


# --- Palacio --------------------------------------------------------------------------------------------------------------


def ventana_palacio(cara, s0, s1, y0, y1, ancho, en_arco, fondo=2):
    """Dos pilastras y un dintel, con el hueco en medio. Si `fondo` es corto, está cegada."""
    pieza(cara, caja(s0, s1, y0, y1), 0.12)
    pieza(cara, caja(s0 - 0.12, s1 + 0.12, y1 - 0.75, y1 - 0.55), 0.24)
    pieza(cara, caja(s0 - 0.12, s1 + 0.12, y0 - 0.1, y0 + 0.12), 0.24)
    a, b = (s0 + s1 - ancho) / 2, (s0 + s1 + ancho) / 2
    hueco(cara, arco(a, b, y0 + 0.2, y1 - 0.3) if en_arco else caja(a, b, y0 + 0.35, y1 - 0.9), fondo, "hueco" if fondo > 1 else "granito")


def palacio():
    esquina = (143.93, -471.07)
    so, se = pared((125.0, -485.87), esquina), pared(esquina, (159.3, -486.87))
    # Coronación, metro a metro.
    alto = [31.65, 31.24, 31.75, 32.11, 32.39, 32.43, 32.19, 32.22, 32.22, 32.18, 32.2, 32.14, 31.93, 31.52, 31.2, 31.02, 30.96, 30.84, 30.79, 30.83, 30.88, 30.9, 30.79, 30.95]
    pieza(so, [(-0.5, 13), (24.03, 13), (24.03, 30.95), *((s, alto[s]) for s in range(23, -1, -1)), (-0.5, 31.6)], 0, 1.3)
    pieza(so, caja(0, 24.18, 26.9, 27.2), 0.15)
    # En el lado sureste falta un paño entero, de los 2 a los 8 m.
    pieza(se, [(0, 13), (22.5, 13), (22.5, 32.07), (19, 32), (17.5, 31.73), (13.5, 31.75), (11.5, 31.4), (10, 30.85), (9.2, 31), (8.9, 30.2), (8.3, 29.8), (8.6, 28.2), (8.1, 27.1), (8, 26.2), (5, 26.3), (2.1, 26.1), (2, 27.6), (1.5, 30.2), (0, 30.95)], 0, 1)
    pieza(se, caja(-0.15, 2, 26.9, 27.2), 0.15)
    pieza(se, caja(8.2, 22.2, 26.9, 27.2), 0.15)

    ventana_palacio(so, 0.15, 1.5, 27.25, 30.4, 0.8, False, 0.35)
    ventana_palacio(so, 5.15, 7, 27.2, 30.5, 1.1, True)
    ventana_palacio(so, 14, 15.8, 27.2, 30.5, 1.1, True)
    pieza(so, arco(7.85, 12.9, 27.2, 32.0, 1.5), 0.08)
    hueco(so, arco(8.15, 12.6, 26.6, 31.7, 1.3), 2)
    hueco(so, [(10.4, 21.8), (11.9, 22.4), (12.5, 24), (12.2, 25.2), (12.6, 26.7), (10.1, 26.7), (10.7, 24.6), (10.2, 23.2)], 0.7, "pizarra")
    for s0, s1, y0, y1 in ((-0.1, 0.3, 26, 26.7), (1, 1.95, 24.25, 25.25), (5.2, 6.7, 24.4, 25.6), (14.6, 15.5, 24.4, 25.3), (19.65, 20.6, 24.4, 25.3)):
        hueco(so, caja(s0, s1, y0, y1), 2)
    hueco(so, arco(0.35, 1.45, 17, 21.65), 0.15, "granito")

    ventana_palacio(se, 12.2, 13.9, 27.4, 30.6, 0.85, False)
    ventana_palacio(se, 17, 18.8, 27.4, 30.65, 1.1, True)
    ventana_palacio(se, 20, 21.7, 27.4, 30, 0.95, False, 0.35)


# --- Muralla exterior -----------------------------------------------------------------------------------------------------

# El relieve del juego tiene un punto cada 2 m y hace una rampa donde hay un escalón: con la cara en su sitio taparía un
# tercio del muro. Por eso la de fuera va un metro más allá.
ADELANTO = 1

# Cada tramo, con el exterior a la derecha: x, z, coronación y suelo de fuera. Donde no hay tramo, no queda muro.
MURALLA = [
    [(118, -579, 11, 4.3), (115.2, -578.8, 12, 3.6), (111.4, -577.7, 11.5, 3.3), (107.4, -577.1, 11.4, 3.8), (103.4, -576.6, 11.6, 5.2),
     (100.9, -576.8, 11.9, 6), (98.3, -575.6, 12.2, 5.9), (98.3, -573.5, 12.7, 5.7), (99.3, -571.8, 13, 5.2), (99, -568.4, 12.6, 5.5),
     (97.3, -566.3, 12.4, 5.3), (94, -564.6, 12.8, 4.5), (90.2, -562, 12.5, 4.3)],
    [(88.6, -557.4, 11.5, 7.3), (86.9, -555.7, 12.1, 7), (83.3, -553.2, 11, 6.7)],
    [(87, -548.9, 12.7, 9.3), (86.1, -546.5, 13.5, 8.7), (83.8, -543.1, 14.2, 7), (82, -539.6, 14.1, 6.5), (78.7, -534, 13.9, 6.1),
     (77.2, -530.4, 13.5, 6.4), (75.9, -527.3, 13.7, 5.6), (74.2, -523.5, 13.7, 5.6), (73.3, -519.5, 13.7, 5.9), (72.4, -515.3, 13.1, 7.4),
     (70.5, -511.5, 12.4, 6.7), (71.7, -509.3, 12.5, 7.4), (73.5, -505.7, 12.4, 8.3), (74.3, -501.9, 12.1, 8), (73.2, -498.3, 11.8, 6.9),
     (72.3, -494.4, 11.7, 5.7), (71.5, -490.4, 11.5, 3.9), (72.6, -486.7, 11.4, 4.2), (73, -483.6, 11.4, 3.1), (76, -477, 11.3, 3.2),
     (79.1, -469.8, 11.1, 5), (80.9, -465.2, 11.1, 4.2), (82.5, -460, 10.9, 2.7), (84.3, -454.9, 10.8, 2.3), (86.2, -450.5, 10.4, 2.9)],
    [(93.6, -442.4, 9.7, 5.6), (94.7, -438, 9.5, 3.9), (95, -434.5, 9.1, 2.3), (96.7, -430.9, 9.1, 2), (99.4, -427.8, 9.1, 2.7),
     (102.4, -425.3, 9, 1.5), (105, -421.5, 8.8, 0), (109.3, -417.9, 8.7, -0.1), (113.5, -414.3, 9, 0.2), (117.2, -410.9, 8.9, 0.1)],
    [(121.3, -406.4, 8.8, 0.5), (123.6, -407, 9.4, 2.3), (127.6, -408.7, 9.6, 4.5), (130.4, -407, 10.1, 3.7), (130.9, -404.7, 10.1, 2.3),
     (133.3, -403, 10.1, 1.6), (138, -399.4, 10, 2), (143, -395.8, 9.9, 3.1), (148.2, -392.6, 9.5, 4.6), (151.5, -390.3, 8.5, 4.7)],
    [(150.6, -387, 6.5, 4.1), (151.9, -382.6, 6.8, 2.5), (153.2, -378.8, 6.2, 1.5), (155.3, -373.5, 5, 1), (157.5, -369, 4.6, 1.5)],
    [(167.7, -358, 2.7, -1.1), (168.6, -363, 3.4, -1.1), (172.7, -366.7, 4.1, -0.8), (175.4, -370.5, 5, -0.7), (177, -375, 5.3, -0.5),
     (177.2, -377.2, 7.6, -0.4), (177, -380, 9.3, 0), (177.6, -383.8, 9.5, 0.5), (177.8, -386.4, 8, 1), (180, -390.2, 7.8, 1.2),
     (184, -395, 8.2, 1.3), (187.8, -399.9, 8.7, 1.7), (192.2, -405.3, 9.1, 2), (196.8, -410.5, 9.3, 2.4), (201.2, -416.2, 9.7, 2.9),
     (205.6, -421.5, 10, 3.6), (206, -424.6, 10.2, 6), (207.8, -427.5, 10.2, 5.5), (208.6, -431.5, 10.3, 6.4)],
    [(214.5, -435.8, 10.3, 4.8), (217.6, -439.5, 10.5, 4.5), (221.5, -444, 10.6, 3.5), (224.5, -449.3, 10.7, 2.3), (228.2, -455.3, 10.6, 2.8),
     (231.3, -459.2, 10.3, 3.1), (234.4, -461.2, 9.4, 3.1), (234.6, -464.8, 9.9, 4.5), (236, -469.6, 9.6, 4.1), (239.6, -474.9, 9.1, 3.6),
     (243, -477.3, 8.8, 3), (247.6, -477.2, 8.4, 0), (249.2, -479.5, 8.4, -1.3), (248.6, -483.5, 8, -0.8), (249, -487, 7.7, -0.9),
     (250.2, -490, 7.6, -1.4), (251.4, -498.5, 7.2, -1.1), (251.7, -503.5, 7, -0.6)],
    [(250, -511, 6.7, -0.5), (245, -514.5, 7.2, 0), (240.9, -519, 7.9, 0.8), (237.3, -523.4, 8.8, 2.3), (234.4, -526.5, 9.5, 3.6),
     (231.9, -530.5, 10, 5.2), (231.6, -534, 10.4, 3.6), (230.1, -538.8, 10.6, 3.3), (228.2, -543.6, 10.8, 3.4), (227, -548.5, 10.9, 4.1),
     (228, -551.8, 10.4, 3.4), (230.7, -554, 9.7, 1.9), (229.8, -556.5, 10.2, 2.8), (226.8, -558.6, 10.8, 5.2), (225.3, -562, 10.6, 6),
     (224.2, -567, 10.7, 5.4), (220.5, -570.4, 10.9, 5.5), (216.6, -572.8, 11, 6)],
    [(207, -576, 10.6, 7.2), (203.3, -575.1, 11.3, 7.6), (199.6, -575, 12, 7), (195.3, -574.5, 11.8, 7.2), (192.5, -573.2, 11.2, 7.7)],
    [(169, -556.5, 12.8, 10.6), (165, -558.8, 12.8, 9.9), (161.2, -560.2, 12.9, 8.5), (157.5, -560.5, 13.2, 8.7), (153.1, -561.3, 12.1, 9),
     (149.4, -563, 11.9, 9.3)],
    [(143.9, -564.6, 12, 9.1), (141.5, -565.2, 12.3, 8.4), (136.6, -568.2, 11.5, 7.9), (133.2, -570.2, 12, 7.3), (128.9, -570.2, 11.7, 7.8),
     (125.5, -570.5, 11.6, 8.2)],
]


def muralla():
    grosor = 2.2  # Estimado: por dentro lo tapa el terreno.
    for tramo in MURALLA:
        anillos = []
        for i, (x, z, alto, suelo) in enumerate(tramo):
            (xa, za, *_), (xb, zb, *_) = tramo[max(i - 1, 0)], tramo[min(i + 1, len(tramo) - 1)]
            largo = hypot(xb - xa, zb - za)
            fuera, dentro = ((x - (zb - za) / largo * d, z + (xb - xa) / largo * d) for d in (ADELANTO, ADELANTO - grosor))
            anillos.append([(px, y, pz) for (px, pz), y in ((fuera, suelo - 2), (fuera, alto), (dentro, alto), (dentro, suelo - 2))])
        cuerpo(SOLIDOS, anillos, "pizarra")

    # Torre suelta del noroeste, medio caída.
    prisma([(76, -559.6), (79.2, -559.8), (80.8, -557.2), (79.6, -552.6), (76.8, -551.9), (75.4, -554.6)], -1, [14.2, 14.6, 13.6, 11.6, 13.8, 13.6], "pizarra")

    # Torre coracha: maciza hasta la altura del patio y hueca encima.
    este, norte, sur = 264.5 + ADELANTO, -512.4 - ADELANTO, -502.4 + ADELANTO
    prisma([(249.6, norte), (este, norte), (este, sur), (249.6, sur)], -11, 6, "pizarra")
    for x0, x1, z0, z1, altos in (
        (249.6, 263.2, norte, -510.3, [11.6, 12.3, 11.9, 12.4]),
        (249.6, 252, -510.4, sur, [12.4, 12.3, 9.1, 9]),
        (251.9, 258.8, -504.3, sur, [9.1, 8.9, 8.7, 9.2]),
        (261.4, este, norte, sur, [9.3, 9.2, 8.7, 8.9]),
    ):
        prisma([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], 5, altos, "pizarra")

    # Torre albarrana, con el murete del norte roto, y su puente. La clave del arco es estimada; el arranque, medido.
    prisma([(196.3, -598), (208.6, -597.3), (207.5, -586.7), (195.6, -587.6)], 0, 16.7, "pizarra")
    prisma([(199.4, -599), (206.4, -598.6), (206, -594.6), (199.2, -595)], 15.1, 18, "pizarra", HUECOS)
    oeste = pared((200.1, -588), (200.1, -574.6))
    pieza(oeste, caja(0, 13.4, 4, 16.8), 0, 2.7, "pizarra")
    luz = [(1.1, 11.6), (2, 12.2), (3, 12.55), (4.5, 12.7), (5.6, 12.6), (6.8, 12.2), (7.7, 11.6), (8.4, 10.8), (8.9, 9.6), (9.1, 8.9)]
    rosca = [(s + 0.6 * (s - 4.5) / hypot(s - 4.5, y - 7), y + 0.6 * (y - 7) / hypot(s - 4.5, y - 7)) for s, y in luz]
    pieza(oeste, [*luz, *rosca[::-1]], 0.06, 2.82, "ladrillo")
    hueco(oeste, [(1.1, 3), *luz, (9.1, 3)], 4, "pizarra")


# --- Montaje --------------------------------------------------------------------------------------------------------------


def juntar(piezas):
    bm = bmesh.new()
    for pieza_suelta in piezas.objects:
        bm.from_mesh(pieza_suelta.data)
    malla = bpy.data.meshes.new(piezas.name)
    for m in MATERIALES:
        malla.materials.append(m)
    bm.to_mesh(malla)
    bm.free()
    return malla


def tallar():
    """Une los sólidos y les quita los huecos: así hay arista donde se encuentran dos muros y ninguna cara escondida."""
    primero = SOLIDOS.objects[0]
    SOLIDOS.objects.unlink(primero)
    bpy.context.scene.collection.objects.link(primero)
    for operacion, piezas in (("UNION", SOLIDOS), ("DIFFERENCE", HUECOS)):
        paso = primero.modifiers.new(operacion, "BOOLEAN")
        paso.operation, paso.operand_type, paso.collection = operacion, "COLLECTION", piezas
        paso.solver = "MANIFOLD"
    malla = bpy.data.meshes.new_from_object(primero.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(malla)
    assert all(arista.is_manifold for arista in bm.edges), "La estructura ha quedado abierta: falta alguna cara"
    bm.free()
    return malla


homenaje()
recinto()
palacio()
muralla()
estructura, detalle = tallar(), juntar(DETALLE)

bpy.ops.object.select_all(action="DESELECT")
for nombre, malla in (("estructura", estructura), ("detalle", detalle)):
    objeto = bpy.data.objects.new(nombre, malla)
    bpy.context.scene.collection.objects.link(objeto)
    objeto.select_set(True)
    malla.calc_loop_triangles()
    print(f"{nombre}: {len(malla.loop_triangles)} triángulos")

archivo = CARPETA / "hitos/castillo.glb"
archivo.parent.mkdir(exist_ok=True)
# Sin normales ni texturas: el juego calcula unas y no usa las otras.
bpy.ops.export_scene.gltf(filepath=str(archivo), use_selection=True, export_normals=False, export_texcoords=False)
print(f"{archivo.name}: {archivo.stat().st_size / 1024:.0f} kB")
