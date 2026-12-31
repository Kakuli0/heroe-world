"""
@author Alonso Coronado Alcalde

El pilar, con su abrevadero, la balaustrada que sostiene la calle de arriba, el pozo y el lavadero. Plantas y alturas salen del
LiDAR de 2024 (error de unos 5 cm); la fuente, los balaustres y el interior del lavadero, de medir sobre fotos (unos 25 cm) de
PMRMaeyaert y ROJOPUBICO en Wikimedia Commons y del Instituto Andaluz del Patrimonio Histórico.

En el pilar, `u` va de la fuente al otro extremo del abrevadero, hacia el norte, y `v`, hacia el este.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(232.9, -175, 0.0645, -0.998)
FONDO, BORDE, AGUA = -13, -7.05, -7.17


def estanque(planta, orilla):
    cuerpo(HUECOS, [en_alto(encoger(planta, orilla), y) for y in (AGUA, AGUA + 1)], "granito", "agua")


def octogono(radio):
    return [en(radio * cos(pi * (i + 0.5) / 4), radio * sin(pi * (i + 0.5) / 4)) for i in range(8)]


def abrevadero():
    prisma(rect(2.2, 31.8, -2.6, 2.6), FONDO, BORDE)
    cuerpo(HUECOS, [en_alto(rect(2.75, 31.2, -2.05, 2.05), y) for y in (AGUA, AGUA + 1)], "granito", "agua")
    # Los dos rebosaderos del extremo norte.
    norte = pared(en(31.8, 0), en(31.8, 1))
    for s in (-1.2, 1.9):
        hueco(norte, [(s - 0.08, -7.16), (s + 0.08, -7.16), (s + 0.25, -6.9), (s - 0.25, -6.9)], 0.7, "granito")


def fuente():
    prisma(octogono(3.35), FONDO, -7.3)
    prisma(octogono(2.7), FONDO, -7)
    estanque(octogono(2.7), 0.4)
    # Lo que queda dentro del agua no puede ser sólido: el hueco del estanque se lo llevaría.
    dentro = {"destino": DETALLE}
    for losa in (rect(-2.4, 0, -0.4, 0.4), rect(-0.4, 0.4, -2.4, 2.4)):
        prisma(losa, AGUA - 0.1, -6.9, **dentro)
    escalonado(rect, (0, 0), [(0.48, AGUA - 0.1), (0.48, -6.75), (0.6, -6.7), (0.6, -6.35), (0.66, -6.3), (0.66, -6.2)], **dentro)
    escalonado(rect, (0, 0), [(0.4, -6.3), (0.4, -5.98)], **dentro)
    escalonado(rect, (0, 0), [(0.24, -6.1), (0.24, -5.85), (0.2, -5.8), (0.15, -5.62), (0.2, -5.4), (0.2, -5.2), (0.1, -5.08)], **dentro)
    for u, v in ((-0.75, 0), (0, -0.75), (0, 0.75)):
        prisma(rect(min(u, 0) - 0.03, 0.03, min(v, 0) - 0.03, max(v, 0) + 0.03), -6.55, -6.49, "hierro", DETALLE)


def baranda(a, b, ya, yb):
    """Muro de mampostería con balaustres encima. `ya` e `yb` son las alturas del pasamanos."""
    cara, largo = pared(a, b), hypot(b[0] - a[0], b[1] - a[1])
    y = lambda s: ya + (yb - ya) * s / largo
    pieza(cara, [(0, FONDO), (largo, FONDO), (largo, yb - 0.95), (0, ya - 0.95)], 0, 0.5, "pizarra")
    pieza(cara, [(0, ya - 0.22), (largo, yb - 0.22), (largo, yb), (0, ya)], 0.03, 0.46)
    for i in range(cuantos := round(largo / 0.95)):
        s = largo * (i + 0.5) / cuantos
        pieza(cara, [(s - 0.13, y(s) - 1), (s + 0.13, y(s) - 1), (s + 0.13, y(s) - 0.2), (s - 0.13, y(s) - 0.2)], -0.1, 0.27, destino=DETALLE)


def plaza():
    camino = [(243.8, -193, -5.7), (242.9, -184, -4.45), (242.3, -180, -3.9), (241.7, -172.6, -3.05), (228.3, -165.9, -3), (224, -174.3, -4.15)]
    for (ax, az, ya), (bx, bz, yb) in zip(camino, camino[1:]):
        baranda((ax, az), (bx, bz), ya, yb)
    for x, z, y in (camino[0], *camino[3:]):
        escalonado(ejes(x, z, 1, 0)[1], (0, 0), [(0.36, FONDO), (0.36, y + 0.25), (0.44, y + 0.3), (0.44, y + 0.4), (0.2, y + 0.6)])
    # El pretil bajo del lado del arroyo.
    borde = [(224.2, -193.5), (224.9, -208), (225.6, -211), (240.2, -219.6)]
    for a, b, alto in zip(borde, borde[1:], (-7.1, -7.1, -7.2)):
        pieza(pared(b, a), caja(0, hypot(b[0] - a[0], b[1] - a[1]), FONDO, alto), 0, 0.45, "pizarra")
    torno(228, -208.6, [(1.1, FONDO), (1.1, -7.15)], 14)
    torno(228, -208.6, [(0.6, -9), (0.6, -6)], 14, "hueco", HUECOS)


def lavadero():
    """Tres faldones que vierten hacia un patio estrecho con el pilón. Los muros de fuera los tapan."""
    dentro, planta = ejes(243.7, -222.5, 0.6, -0.8)
    for muro in ((0, 12.5, 0, 0.35), (12.15, 12.5, 0, 8.3), (0, 12.5, 7.95, 8.3)):
        prisma(planta(*muro), FONDO, -5.45, "cal")
    for v0, v1, y0, y1 in ((0, 2.6, -5.45, -6.25), (4.4, 8.3, -6.25, -5.45)):
        prisma(planta(0, 0.35, v0, v1), FONDO, [y0, y0, y1, y1], "cal")
    for v0, v1, arriba in ((0.3, 2.75, 0.3), (4.3, 8, 8)):
        tejado(planta(0.1, 12.3, v0, v1), -6.4, planta(0.1, 12.3, arriba, arriba)[:2], -5.6, "cal")
    tejado([dentro(u, v) for u, v in ((9.8, 5), (9.8, 2), (12.3, 2), (12.3, 5))], -6.4, [dentro(12.3, 5), dentro(12.3, 2)], -5.6, "cal")
    prisma(planta(0, 0.7, 2.5, 4.5), -6.55, -6.4, "teja")
    for u in (1, 4, 7, 9.8):
        for v in (2.45, 4.55):
            prisma(planta(u - 0.22, u + 0.22, v - 0.22, v + 0.22), FONDO, -6.4, "cal")
    for v in (0.9, 6):
        prisma(planta(0.35, 12.2, v, v + 0.6), FONDO, -8.7, "cal")
    prisma(planta(1.3, 9.5, 2.85, 4.15), FONDO, -9.25, "agua")


abrevadero()
fuente()
plaza()
lavadero()
exportar()
