"""
@author Alonso Coronado Alcalde

La ermita de San Sebastián, sobre sus peñas. Plantas y alturas salen del LiDAR de 2024 (error de unos 5 cm); la puerta, el porche y
la espadaña, de una foto pequeña de la oficina de turismo (medio metro). Los muros lisos son los que no salen en ella.

`u` va de la puerta al altar y `v`, hacia el sur.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(33, 606, 0.9674, 0.2532)
BASE, SUELO = 12, 16.35


def ermita():
    nave(rect, -0.9, 26.9, -5.7, 5.9, BASE, 21, 22.9, eje=0, faldones=(0, 3.6), muro="cal")
    nave(rect, 12.7, 26.6, -9, -5, BASE, 20, 21.1, eje=-5, muro="cal")
    nave(rect, 13.3, 26.9, 5, 8.8, BASE, 19.9, 21.1, eje=5, muro="cal")
    nave(rect, 3.8, 9.7, -7.9, -5, BASE, 19.9, 20.8, eje=-5, muro="cal")
    for u in (3.9, 8.8):
        prisma(rect(u, u + 1.1, 5, 7.8), BASE, 19.8, "cal")


def fachada():
    cara = pared(en(-0.9, 0), en(-0.9, 1))
    pieza(cara, arco(-1.15, 1.15, BASE, 18.95), 0.08, 0.4)
    hueco(cara, arco(-0.8, 0.8, SUELO, 18.6), 0.3, "madera")
    pieza(cara, caja(-0.85, 0.85, 21.5, 24.35), 0.1, 0.9, "cal")
    pieza(cara, [(-1.05, 24.3), (1.05, 24.3), (0, 24.95)], 0.25, 1.2, "teja")
    hueco(cara, arco(-0.33, 0.33, 22.95, 24.1), 2, lados="cal")
    for contorno in (caja(-0.03, 0.03, 24.9, 25.7), caja(-0.2, 0.2, 25.35, 25.41)):
        pieza(cara, contorno, -0.33, 0.05, "hierro", DETALLE)
    esquinas = [en(u, v) for u, v in ((-4.9, -1.8), (-4.9, 2.3), (-0.8, 2.3), (-0.8, -1.8))]
    tejado(esquinas, 19.2, [esquinas[3], esquinas[2]], 19.95, "madera")
    for v in (-1.4, 1.9):
        torno(*en(-4.5, v), [(0.26, BASE), (0.26, 16.7), (0.17, 16.8), (0.17, 18.75), (0.26, 18.9), (0.26, 19.1)], 12)


def pena(u, v, radio, alto):
    """Un bolo de granito, con bultos que cambian de uno a otro."""
    giros = [2 * pi * i / 9 for i in range(9)]
    bulto = lambda a, r: r * radio * (1 + 0.16 * sin(2 * a + 5 * v) + 0.08 * sin(3 * a + u))
    contorno = lambda r: [en(u + bulto(a, r) * cos(a), v + bulto(a, r) * sin(a)) for a in giros]
    cuerpo(SOLIDOS, [en_alto(contorno(r), y) for r, y in ((1, BASE), (1, alto - 1), (0.9, alto - 0.5), (0.65, alto - 0.15), (0.25, alto))], "roca")


def penas():
    for bolo in (
        (-5.8, -10.6, 1.6, 17), (-5, -8.3, 1.8, 17.5), (-5.2, -5.9, 1.7, 17.3), (-4.4, -3.8, 1.3, 17.6),
        (-6.9, -9, 1.3, 16.5), (-6.7, -6.9, 1.4, 16.8), (-6.5, -4.4, 1.3, 16.9),
    ):  # fmt: skip
        pena(*bolo)


ermita()
fachada()
penas()
exportar()
