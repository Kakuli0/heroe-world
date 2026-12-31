"""
@author Alonso Coronado Alcalde

El antiguo convento de San Francisco, en ruinas como está hoy: la iglesia, su espadaña, la portada y el muro del ábside. Plantas y
alturas salen del LiDAR de 2024 (error de unos 5 cm); puertas, arcos y adornos, de medir sobre fotos del Instituto Andaluz del
Patrimonio Histórico (unos 25 cm).

`u` va de la portada al ábside y `v`, hacia el sur.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(582, 146, 0.8867, 0.4622)
# Los mismos ejes con un cuarto de vuelta, para el tejado que cae hacia el este.
_, rect_este = ejes(582, 146, -0.4622, 0.8867)
BASE = 9


def iglesia():
    nave(rect, -12.4, 22.5, -6.1, 8.5, BASE, 25.7, 29.4, eje=1.1, vuelo=0.4, muro="pizarra")
    oeste, este = pared(en(-12.5, 0), en(-12.5, 1)), pared(en(23, 0), en(23, -1))
    pieza(oeste, [(-6.3, BASE), (8.7, BASE), (8.7, 25.9), (1.1, 29.8), (-6.3, 25.9)], 0, 0.8, "pizarra")
    hueco(oeste, disco(0.9, 25.1, 0.7), 0.5, "pizarra")
    escalonado(rect, (-12.1, 1.1), [(0.45, 29), (0.45, 30.6), (0.1, 30.85)], "ladrillo")
    torno(*en(-12.1, 1.1), [(0.03, 30.8), (0.03, 31.9)], 6, "hierro", DETALLE)
    pieza(este, [(-8.8, BASE), (6.3, BASE), (6.3, 26.5), (-1.1, 30.6), (-8.8, 26.5)], 0, 0.9, "pizarra")
    for contorno in (caja(-3.7, -2.55, 24.7, 26.1), arco(-1.1, -0.1, 25.1, 26.2), caja(1.25, 2.4, 24.7, 26.1)):
        hueco(este, contorno, 0.6)
    nave(rect_este, -2.1, 5.1, -25.2, -22.5, BASE, 22.3, 23.5, eje=-22.5, vuelo=0.25, muro="pizarra")
    for a, b, v, alto in ((-2.9, -0.6, 10.3, 23), (3.1, 5.3, 10.2, 23.2), (8.3, 11.1, 10, 23.6), (14.6, 17.5, 10.2, 23.2)):
        prisma(rect(a, b, 8, v), BASE, alto)


def costado_norte():
    # Del tejado de la nave lateral falta un tramo: ahí el muro llega más abajo y está cubierto de hierba.
    for a, b in ((-12.3, 0.2), (3.2, 6.8)):
        nave(rect, a, b, -10, -6, BASE, 22, 24.4, eje=-6, vuelo=0.25, muro="pizarra")
    prisma(rect(0.2, 3.2, -11.2, -6), BASE, 20, "pizarra")
    prisma(rect(0.4, 3, -11, -6), 19.8, 20.15, "hierba")
    hueco(pared(en(0, -10), en(-1, -10)), arco(-5.9, -4.4, 12, 18.6), 0.9, "pizarra")
    prisma(rect(9, 11.1, -8.6, -6), BASE, 23.4)
    nave(rect, 15, 24.2, -12.4, -6, BASE, 22.3, 24.1, eje=-6, vuelo=0.2)
    hueco(pared(en(24.2, 0), en(24.2, -1)), caja(8.9, 9.8, 18.4, 20.4), 0.5)


def compas():
    """El cuerpo bajo de delante, con la portada."""
    prisma(rect(-17.2, -12.4, -6, 7.6), BASE, 17.9, "pizarra")
    cara = pared(en(-17.6, 0), en(-17.6, 1))
    pieza(cara, caja(-6, 7.6, BASE, 19.3), 0, 1, "pizarra")
    # El muro del norte sube hacia la iglesia.
    pieza(pared(en(0, -6.1), en(-1, -6.1)), [(18.9, BASE), (18.9, 17), (15, 20.3), (12.4, 21.6), (12.4, BASE)], 0, 1.6, "pizarra")
    prisma(rect(-18.9, -17.5, -4.4, -2.3), BASE, 16.9, "pizarra")
    pieza(cara, caja(-2.8, -1.4, 19, 21.7), -0.1, 0.8, "pizarra")
    hueco(cara, arco(-2.45, -1.75, 19.6, 21.2), 2)

    pieza(cara, caja(-1.5, 3.5, BASE, 17.7), 0.15, 1.15, "cal")
    hueco(pared(en(-17.75, 0), en(-17.75, 1)), arco(-0.1, 2.1, 12.7, 16.1, 0.7), 0.4, "madera", "cal")
    pieza(cara, caja(-1.45, 3.4, 17.6, 19.7), 0.15, 1.15)
    pieza(cara, [(-1.45, 19.65), (3.4, 19.65), (2.75, 20.3), (2.05, 20.55), (1.9, 21), (1.55, 21.4), (1, 21.6), (0.45, 21.4), (0.1, 21), (-0.05, 20.55), (-0.75, 20.3)], 0.15, 1)
    hueco(pared(en(-17.75, 0), en(-17.75, 1)), arco(0.65, 1.35, 17.95, 19.1), 0.25, "granito")
    for y in (17.4, 19.5):
        pieza(cara, caja(-1.65, 3.6, y, y + 0.25), 0.35, 1)
    adorno = lambda contorno, sale, material="granito": pieza(cara, contorno, sale, 0.3, material, DETALLE)
    adorno([(0.6, 21.9), (0.6, 21), (1, 20.65), (1.4, 21), (1.4, 21.9)], 0.35)
    for s in (-1.2, -0.65, 0, 2, 2.6, 3.15):
        adorno(caja(s - 0.17, s + 0.17, 17.65, 19.5), 0.25)
    adorno(caja(-1.55, -0.3, 12, 13.75), 0.55, "cal")
    for s in (-1.2, -0.65):
        torno(*en(-17.95, s), [(0.2, 13.7), (0.2, 17.4)], 12, "cal", DETALLE)
    for s in (2.5, 3.1):
        adorno(caja(s - 0.24, s + 0.24, 12, 17.4), 0.3, "cal")


def espadana():
    cara = pared(en(-7.3, 0), en(-7.3, 1))
    pieza(cara, caja(6.9, 12.1, BASE, 30.95), 0, 2)
    pieza(cara, caja(7, 12, 30.8, 33.85), 0, 1.9, "ladrillo")
    # Lo de arriba está roto por la derecha.
    pieza(cara, [(7.7, 33.7), (11.2, 33.7), (11.2, 36.3), (10.6, 36.5), (10.5, 37.1), (9.9, 37.4), (9.4, 37.9), (8.7, 37.7), (8, 37.1), (7.7, 36.6)], -0.2, 1.4, "ladrillo")
    pieza(cara, caja(11.4, 11.95, 33.7, 34.7), -0.2, 1, "ladrillo")
    for y in (30.8, 33.7):
        pieza(cara, caja(6.75, 12.25, y, y + 0.25), 0.15, 2.3, "ladrillo")
    for contorno in (arco(9.3, 10.3, 28.2, 30.6), arco(10.1, 10.7, 25.9, 27.5)):
        hueco(cara, contorno, 3)
    for contorno in (arco(8.3, 9.2, 31.2, 33.2), arco(9.9, 10.8, 31.2, 33.2), arco(8.7, 9.7, 34.1, 36.1)):
        hueco(cara, contorno, 3, lados="ladrillo")
    # El nido de cigüeña.
    torno(*en(-6.4, 9.2), [(0.5, 37.6), (0.85, 38), (0.85, 38.15), (0.4, 38.3)], 10, "madera", DETALLE)


def abside():
    muro = [(616.3, 157.5, 17), (618.3, 158.6, 17.9), (619.5, 160.3, 18.4), (620, 162.5, 18.4), (620, 164.6, 18.5), (619.3, 167, 18.8), (617.8, 168.8, 18.7), (616, 170, 18.3), (614.3, 170.4, 17.8)]
    cx, cz = 613.8, 163.9
    anillos = []
    for x, z, alto in muro:
        d = hypot(x - cx, z - cz)
        fuera, dentro = ((x + (x - cx) / d * r, z + (z - cz) / d * r) for r in (0.7, -0.7))
        anillos.append([(px, y, pz) for (px, pz), y in ((fuera, 12), (fuera, alto), (dentro, alto), (dentro, 12))])
    cuerpo(SOLIDOS, anillos, "pizarra")


iglesia()
costado_norte()
compas()
espadana()
abside()
exportar()
