"""
@author Alonso Coronado Alcalde

El puente de San Pedro: ocho arcos de medio punto, tajamares en un solo lado y rampas que se abren al llegar al suelo. El trazado y
la altura del tablero salen del modelo del terreno del IGN; dónde está cada arco y lo que mide, de medir sobre la foto aérea y sobre
una foto de la oficina de turismo (unos 30 cm). La cara de atrás no sale en ninguna: es igual, pero sin tajamares.

`u` va hacia el sureste y `v`, hacia el lado de los tajamares.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(-1374.7, -328.8, 0.717, 0.697)
FONDO, FRENTE, ANCHO = -26, -1.3, 3.8
TABLERO = [
    (-28, -21.85), (-20, -21.5), (-9, -20.8), (0, -20.2), (8, -19.7), (13, -19.48), (20, -19.42),
    (25, -19.55), (35, -19.98), (46, -20.7), (54, -21.1), (64, -21.5),
]  # fmt: skip
# Centro y luz. El último queda fuera de la foto: solo se ha medido desde el aire.
ARCOS = [(-2.5, 2.5), (3.9, 5.2), (11.5, 5.4), (19.5, 5.9), (27.5, 5.1), (34.9, 4.9), (41, 2.8), (46.5, 2)]
TAJAMARES = [0, 7.65, 15.3, 23.7, 31.3, 38.45, 43.95]


def tablero(u):
    return next(y0 + (y1 - y0) * (u - u0) / (u1 - u0) for (u0, y0), (u1, y1) in zip(TABLERO, TABLERO[1:]) if u <= u1)


def cuerpo_central():
    frente, espalda = pared(en(0, FRENTE), en(1, FRENTE)), pared(en(0, FRENTE - ANCHO), en(-1, FRENTE - ANCHO))
    tramo = [punto for punto in TABLERO if -9 <= punto[0] <= 46]
    pieza(frente, [(-9, FONDO), (46 + 2, FONDO), (46 + 2, tablero(48)), *reversed(tramo)], 0, ANCHO)
    for centro, luz in ARCOS:
        clave, radio = tablero(centro) - 0.45, luz / 2
        for cara, s in ((frente, centro), (espalda, -centro)):
            pieza(cara, arco(s - radio - 0.42, s + radio + 0.42, clave - radio - 0.4, clave + 0.42, lados=12), 0.05, 0.5)
        hueco(frente, arco(centro - radio, centro + radio, FONDO + 0.5, clave, lados=12), ANCHO + 0.5)


def rampas():
    for u0, u1, ancho0, ancho1 in ((-28, -8.9, (-6.7, -0.9), (-5.1, -1.3)), (47.9, 64, (-5.1, -1.3), (-6, 0.6))):
        cortes = [u0, *(u for u, _ in TABLERO if u0 < u < u1), u1]
        ancho = lambda u: [a + (b - a) * (u - u0) / (u1 - u0) for a, b in zip(ancho0, ancho1)]
        for a, b in zip(cortes, cortes[1:]):
            planta = [en(a, ancho(a)[0]), en(b, ancho(b)[0]), en(b, ancho(b)[1]), en(a, ancho(a)[1])]
            prisma(planta, FONDO, [tablero(u) for u in (a, b, b, a)])
            for i, dentro in ((0, 0.4), (1, -0.4)):
                pretil([(u, ancho(u)[i]) for u in (a, b)], dentro)


def pretil(puntos, dentro):
    """Una hilada de sillares sobre el borde. `dentro` es su grueso hacia el eje del puente."""
    for (a, va), (b, vb) in zip(puntos, puntos[1:]):
        fuera = -0.06 if dentro > 0 else 0.06
        planta = [en(a, va + fuera), en(b, vb + fuera), en(b, vb + dentro), en(a, va + dentro)]
        bajo = [tablero(u) - 0.12 for u in (a, b, b, a)]
        cuerpo(SOLIDOS, [en_alto(planta, bajo), en_alto(planta, [y + 0.82 for y in bajo])])


def tajamares():
    for u in TAJAMARES:
        planta = [en(u - 1.05, FRENTE - 0.2), en(u + 1.05, FRENTE - 0.2), en(u + 1.05, FRENTE + 0.1), en(u, 0.1), en(u - 1.05, FRENTE + 0.1)]
        alto = tablero(u)
        cuerpo(SOLIDOS, [en_alto(planta, FONDO), en_alto(planta, alto - 0.95), en_alto(planta[:2] + [en(u + 0.6, FRENTE), en(u, FRENTE + 0.1), en(u - 0.6, FRENTE)], alto - 0.65)])


cuerpo_central()
rampas()
centrales = [u for u, _ in TABLERO if -9 < u < 46] + [48]
pretil([(u, FRENTE - ANCHO) for u in (-9, *centrales)], 0.4)
pretil([(u, FRENTE) for u in (-9, *centrales)], -0.4)
tajamares()
exportar()
