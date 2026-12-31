"""
@author Alonso Coronado Alcalde

La ermita de San Antón, con sus contrafuertes, la cabecera y el cercado de detrás. Aquí no llega el LiDAR: la planta sale de medir
sobre la foto aérea y las alturas, sobre una foto de la oficina de turismo (unos 25 cm las dos). Los lados sur y este no salen en
ella: solo tienen lo que se ve desde el aire.

`u` va de la puerta al altar y `v`, hacia el sur desde la cumbrera, que no está en el centro.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(1280.45, -515.96, 0.9869, 0.1616)
BASE, SUELO = 41, 45.4
CARA = pared(en(0, 0), en(0, 1))


def tramo(u0, u1, muro, tejas):
    """Muros y tejado que van de `u0` a `u1` con el mismo perfil. `tejas` es la línea de arriba, de norte a sur."""
    pieza(CARA, tejas + [(v, y - 0.15) for v, y in reversed(tejas)], 0.05 - u0, u1 - u0 + 0.1, "teja")
    alto = lambda v: next(y0 + (y1 - y0) * (v - v0) / (v1 - v0) for (v0, y0), (v1, y1) in zip(tejas, tejas[1:]) if v <= v1) - 0.12
    a, b = muro
    pieza(CARA, [(a, BASE), (b, BASE), (b, alto(b)), *((v, alto(v)) for v, _ in reversed(tejas) if a < v < b), (a, alto(a))], -u0, u1 - u0, "cal")


def ermita():
    tramo(0.1, 15.1, (-5.25, 4.6), [(-5.45, 49.3), (0, 52), (4.6, 49.8)])
    # Al sur, un faldón más tendido que además sale por delante de la fachada.
    tramo(-4.04, 15.12, (4.47, 9.5), [(4.25, 49.93), (9.75, 48.1)])
    prisma(rect(-3.3, -2.8, 6.8, 7.6), 48, 50, "cal")
    nave(rect, 14.6, 20.1, -2.9, 2.9, BASE, 50.42, 51.97, faldones=(0, 3), vuelo=0.2, muro="cal")
    tramo(14.6, 20.1, (2.5, 8.1), [(2.4, 50.68), (8.2, 48.4)])
    for u in (0, 3.75, 7.25, 10.85, 14.25):
        nave(rect, u, u + 0.9, -6.29, -5, BASE, 48.5, 49.2, eje=-5, vuelo=0.12, muro="cal")
    fuera = pared(en(0, 9.5), en(1, 9.5))
    for a, b in ((4.1, 7.2), (8.2, 10.7), (11.6, 14.1)):
        hueco(fuera, caja(a, b, BASE + 1, 47.85), 0.6, "cal", "cal")
    for v0, v1, alto in ((-2.9, -2.05, 49.6), (2.7, 3.9, 49.2)):
        prisma(rect(20, 20.6, v0, v1), BASE, [alto, alto - 1, alto - 1, alto], "cal")


def fachada():
    # De una pieza con la espadaña, para que no se note la unión.
    contorno = [
        (-6.29, BASE), (4.6, BASE), (4.6, 49.7), (1.52, 51.15), (1.52, 51.45), (1.15, 51.7), (0.87, 51.75), (0.87, 53.7),
        (-0.87, 53.7), (-0.87, 51.7), (-1.2, 51.45), (-1.5, 51.14), (-5.3, 49.25), (-5.3, 48.9), (-6.29, 48.42),
    ]  # fmt: skip
    pieza(CARA, contorno, 0, 0.46, "cal")
    pieza(CARA, [(-0.95, 53.6), (0.95, 53.6), (0.95, 53.75), (0.36, 54.47), (-0.36, 54.47), (-0.95, 53.75)], 0.06, 0.58, "cal")
    prisma(rect(0, 0.46, -0.36, 0.36), 54.3, 54.77, "cal")
    hueco(CARA, arco(-0.34, 0.34, 51.95, 53.5), 0.6, "cal", "cal")
    torno(*en(0.23, 0), [(0.2, 52.55), (0.15, 52.7), (0.1, 52.95)], 10, "hierro", DETALLE)
    for barra in (caja(-0.05, 0.05, 54.7, 55.75), caja(-0.47, 0.47, 55.38, 55.48)):
        pieza(CARA, barra, -0.2, 0.06, "hierro", DETALLE)

    pieza(CARA, caja(-0.95, 1.38, BASE, 48.58), 0.04, 0.4)
    hueco(CARA, caja(-0.57, 0.98, SUELO, 48.27), 0.25, "madera")
    hueco(CARA, disco(0.15, 50.07, 0.69, 16), 0.4, lados="cal")
    for i in range(4):
        c, s = cos(pi * i / 4), sin(pi * i / 4)
        pieza(CARA, [(0.15 + 0.8 * a * c - 0.02 * b * s, 50.07 + 0.8 * a * s + 0.02 * b * c) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.05, 0.03, "hierro", DETALLE)


def veleta():
    escalonado(rect, (17.1, 0), [(0.23, 51.6), (0.23, 52.1), (0.14, 52.12), (0.14, 52.45), (0.03, 52.57)], "cal")
    torno(*en(17.1, 0), [(0.02, 52.5), (0.02, 53.5)], 6, "hierro", DETALLE)
    prisma(rect(16.85, 17.35, -0.02, 0.02), 53.3, 53.36, "hierro", DETALLE)


def cercado():
    """Un murete de poco más de un metro, con la entrada al sur. Cada punto lleva la altura de lo alto."""
    for camino in (
        [(1274.3, -507.6, 45.5), (1272.3, -494.6, 44.7), (1279.7, -494.6, 45.3)],
        [(1282.9, -494.5, 45.3), (1297.1, -494.7, 44.7), (1298.4, -505, 45.2)],
    ):
        for (ax, az, ya), (bx, bz, yb) in zip(camino, camino[1:]):
            largo = hypot(bx - ax, bz - az)
            pieza(pared((ax, az), (bx, bz)), [(0, BASE), (largo, BASE), (largo, yb), (0, ya)], 0, 0.45, "pizarra")


ermita()
fachada()
veleta()
cercado()
exportar()
