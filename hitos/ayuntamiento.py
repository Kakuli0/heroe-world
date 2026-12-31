"""
@author Alonso Coronado Alcalde

El ayuntamiento, con su escalinata y la nave de detrás. Planta y alturas salen del LiDAR de 2024 (error de unos 5 cm); puertas y
ventanas, de medir sobre fotos (unos 25 cm) de Bartolome.munoz en Wikimedia Commons y del Instituto Andaluz del Patrimonio
Histórico. Las placas solares del tejado no están.

`u` va a lo largo de la fachada, hacia el este, y `v` hacia la plaza.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(0.66, -17.485, 0.9805, -0.1966)
IZQUIERDA, DERECHA, FONDO, SALIENTE = -10.65, 10.9, -14.65, 0.45
BASE, SUELO = 5, 8.35


def ventanas(cara, centros):
    for s in centros:
        hueco(cara, arco(s - 0.6, s + 0.6, 12.8, 15.45), 0.35)
        barrotes(cara, s - 0.55, s + 0.55, 12.8, 13.75, 6)
        hueco(cara, arco(s - 0.65, s + 0.65, 9.25, 11.45, 0.2, 4), 0.35)
        barrotes(cara, s - 0.6, s + 0.6, 9.25, 11.2, 6, -0.05)


def edificio():
    prisma(rect(IZQUIERDA, DERECHA, FONDO, 0), BASE, 17.75)
    prisma(rect(IZQUIERDA + 0.3, DERECHA - 0.3, FONDO + 0.3, -0.3), 17.45, 18.5, destino=HUECOS)
    # Zócalo, imposta, arranque de los arcos y cornisa dan la vuelta al edificio.
    for bajo, alto, sale in ((BASE, 8.4, 0.12), (12.4, 12.65, 0.2), (14.75, 14.9, 0.08), (16.45, 16.6, 0.15), (16.75, 17.05, 0.55)):
        prisma(rect(IZQUIERDA - sale, DERECHA + sale, FONDO - sale, sale), bajo, alto)
    ventanas(pared(en(0, 0), en(1, 0)), (-8.9, -6.6, -4.3, 4.3, 6.6, 8.9))
    # Estimado: en la foto aérea solo se ven dos de las ventanas de este lado, y su separación da para cuatro.
    ventanas(pared(en(IZQUIERDA, 0), en(IZQUIERDA, 1)), (-12.2, -8.9, -5.6, -2.3))
    prisma(rect(-5.4, -2.1, -11, -5), 17, 19.5, "ladrillo")
    prisma(rect(-1.4, 1.5, -10.9, -5.2), 17, 19.5, "cal")


def portico():
    cara = pared(en(0, SALIENTE), en(1, SALIENTE))
    pieza(cara, caja(-3.05, 3.05, BASE, 17.05), 0, 1)
    pieza(cara, caja(-3.15, 3.15, BASE, 8.4), 0.1, 1)
    for s in (-2.8, -1.25, 1.25, 2.8):
        pieza(cara, caja(s - 0.25, s + 0.25, 12.6, 16.5), 0.1)
    pieza(cara, caja(-3.15, 3.15, 16.4, 16.6), 0.15, 1)
    hueco(cara, arco(-0.85, 0.85, SUELO, 11.5, 0.25), 0.7)
    hueco(cara, caja(-0.8, 0.8, 12.65, 16.05), 0.5)

    # Frontón, con la cumbrera hacia la plaza.
    en_fondo, rect_fondo = ejes(0.66, -17.485, 0.1966, 0.9805)
    frente = pared(en(0, 1.2), en(1, 1.2))
    pieza(frente, [(-3.4, 16.95), (3.4, 16.95), (3.4, 17.25), (0, 19.2), (-3.4, 17.25)], 0, 3.1)
    tejado(rect_fondo(-1.9, 1.05, -3.25, 3.25), 17.4, [en_fondo(-1.9, 0), en_fondo(1.05, 0)], 19.27)
    hueco(frente, [(-2.65, 17.3), (2.65, 17.3), (0, 18.9)], 0.45, "granito")
    adorno = lambda contorno, sale, material: pieza(frente, contorno, sale - 0.45, 0.1, material, DETALLE)
    adorno(disco(0, 17.95, 0.56, 16), 0.06, "granito")
    adorno(disco(0, 17.95, 0.47, 16), 0.1, "cal")
    adorno([(-0.03, 17.95), (0.03, 17.95), (0.02, 18.35), (-0.02, 18.35)], 0.13, "hierro")
    adorno([(-0.03, 17.95), (0.22, 17.72), (0.25, 17.76), (0.02, 18)], 0.13, "hierro")
    x, z = en(0, 0.7)
    torno(x, z, [(0.12, 19), (0.12, 19.25), (0.32, 19.4), (0.32, 19.6), (0.16, 19.75), (0.03, 19.9), (0.03, 21.2)], 10, "hierro", DETALLE)

    pieza(cara, caja(-2.8, 2.8, 12.35, 12.65), 0.95, 1.5)
    barrotes(cara, -2.72, 2.72, 12.65, 13.65, 24, 0.9)
    for lado in (-2.72, 2.72):
        barrotes(pared(en(lado, 0), en(lado, 1)), SALIENTE + 0.1, SALIENTE + 0.85, 12.65, 13.65, 4, 0.02)
    for s, y in ((-1.95, 15.5), (1.95, 15.5), (2.1, 11.7)):
        pieza(cara, caja(s - 0.27, s + 0.27, y - 0.3, y + 0.3), 0.14, 0.2, "cal", DETALLE)


def escalinata():
    for medio, v, alto in ((1.5, 1.5, 8.35), (1.8, 1.85, 8.15), (2.1, 2.2, 7.95), (2.4, 2.55, 7.75), (2.7, 2.9, 7.55), (3.85, 3.75, 7.35), (3, 4.2, 7.15), (3, 4.7, 6.95)):
        prisma(rect(-medio, medio, -0.5, v), BASE, alto)
    for lado in (-1, 1):
        a, b = sorted((lado * 2.95, lado * 3.9))
        prisma(rect(a, b, 2.9, 5.1), BASE, 7.45)


edificio()
portico()
escalinata()
# La nave de detrás, a un agua y girada: en el Catastro es el mismo edificio.
planta, altos = [(9.2, -36.34), (10.77, -45.43), (-8.54, -50.42), (-10.61, -41.57)], [13.8, 12.5, 12.5, 13.8]
prisma(planta, 6, altos, "cal")
cuerpo(SOLIDOS, [en_alto(planta, altos), en_alto(planta, [y + 0.12 for y in altos])])
exportar()
