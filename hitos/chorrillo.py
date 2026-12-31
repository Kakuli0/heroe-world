"""
@author Alonso Coronado Alcalde

La fuente del Chorrillo, contra el muro que sostiene el terreno de detrás. El muro, el suelo de losas y el tamaño de la fuente salen
del LiDAR de 2024; las partes de la fuente, de su descripción en el BOJA, sin foto: lo que miden es estimado.

`u` va a lo largo del muro, hacia el sur, y `v`, hacia el frente, al oeste. Como el relieve del juego tiene un punto cada 2 m, el
muro está 90 cm más adelante y el suelo 25 cm más alto que en la realidad: si no, asomaría tierra por delante.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(521.9, -373.7, -0.306, 0.952)
FONDO, SUELO, FRENTE = -4, -0.95, 1.9


def recinto():
    prisma([en(-6.4, 1), en(6, 1), en(6.7, 2.6), en(4.8, 6.1), en(2.4, 5.6), en(-1.4, 5), en(-3.4, 3.8)], FONDO, SUELO)
    prisma(rect(-6.4, 6, 0.75, 1.35), FONDO, 0.25, "pizarra")


def fuente():
    cara = pared(en(0, FRENTE), en(1, FRENTE))
    pieza(cara, caja(-1.1, 1.1, FONDO, 0.3), 0, 1.1)
    pieza(cara, caja(-1.2, 1.2, FONDO, -0.4), 0.1, 1.3)
    pieza(cara, caja(-1.25, 1.25, 0.25, 0.42), 0.15, 1.4)
    pieza(cara, [(-1.15, 0.4), (1.15, 0.4), (0, 0.95)], 0.05, 1.2)
    pieza(cara, [(-0.2, 0.25), (0, 0.05), (0.2, 0.25), (0.2, 0.6), (-0.2, 0.6)], 0.24, 0.3)
    pieza(cara, caja(-0.03, 0.03, -0.18, -0.12), 0.25, 0.3, "hierro", DETALLE)
    pilon = rect(-1.25, 1.25, FRENTE, FRENTE + 1.35)
    prisma(pilon, FONDO, -0.5)
    cuerpo(HUECOS, [en_alto(rect(-1.05, 1.05, FRENTE + 0.12, FRENTE + 1.15), y) for y in (-0.6, -0.42)], "granito", "agua")


recinto()
fuente()
exportar()
