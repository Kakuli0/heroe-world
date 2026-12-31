"""
@author Alonso Coronado Alcalde

La iglesia: torre sobre la fachada, nave con contrafuertes, capillas a los lados y cabecera. Plantas y alturas salen del LiDAR de
2024 (error de unos 5 cm); puertas, ventanas y adornos, de medir sobre fotos (unos 25 cm) de Bartolome.munoz en Wikimedia Commons
y del Instituto Andaluz del Patrimonio Histórico. Las ventanas del costado sur, sobre una hecha de lejos (medio metro).

`u` va de la fachada a la cabecera y `v`, hacia el sur. En los muros que miran al norte o al este, los metros salen en negativo.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(53.95, -28.1, 0.9598, -0.2808)
SUELO, BASE = 8.45, 5


def fachada():
    cara = pared(en(0, 0), en(0, 1))
    pieza(cara, [(-10, BASE), (9.8, BASE), (9.8, 26.1), (4.8, 28.7), (-4.8, 28.7), (-10, 26.1)], 0, 4.4)
    pieza(cara, caja(-10.15, 9.95, BASE, 10.1), 0.15, 4.7)
    pieza(cara, caja(-10.25, 10.05, 10.1, 10.35), 0.25, 4.9)
    for a, b in ((-10.4, -4.7), (10.2, 4.7)):
        pieza(cara, [(a, 25.75), (b, 28.55), (b, 28.9), (a, 26.1)], 0.4, 5.2)
    # Los dos postes que quedan de una espadaña.
    prisma(rect(1.4, 3.7, 8.55, 9.5), 25, 27.4)
    for u in (1.8, 3.3):
        prisma(rect(u - 0.4, u + 0.4, 8.6, 9.45), 27, 29.6)

    # El gran arco, con la portada dentro.
    for a, b in ((-5.3, -2.7), (2.6, 5.0)):
        pieza(cara, caja(a, b, BASE, 15.05), 0.35)
        pieza(cara, caja(a - 0.15, b + 0.15, BASE, 10.35), 0.5)
        pieza(cara, caja(a - 0.2, b + 0.2, 14.75, 15.05), 0.55)
    hueco(cara, arco(-2.9, 2.7, SUELO, 18.8, lados=12), 2, "granito")
    fondo = pared(en(2, 0), en(2, 1))
    hueco(fondo, caja(-1.35, 1.15, SUELO, 13.4), 0.3, "madera")
    # Va en el detalle porque el hueco del arco se lo llevaría por delante.
    adorno = lambda contorno, sale, material="granito": pieza(fondo, contorno, sale, sale + 0.1, material, DETALLE)
    adorno(caja(-2.9, 2.7, 14.95, 15.2), 0.65)
    for lado in (-1, 1):
        a, b = sorted((-0.1 + lado * 1.4, -0.1 + lado * 2.8))
        adorno(caja(a, b, 8, 10.2), 0.6)
        adorno(caja(a, b, 14.2, 14.95), 0.55)
        for s in (a + 0.36, b - 0.36):
            x, _, z = fondo(s, 0, 0.3)
            torno(x, z, [(0.27, 10.2), (0.27, 10.4), (0.21, 10.45), (0.18, 13.85), (0.28, 13.95), (0.28, 14.2)], 12, destino=DETALLE)
        # Los dos trozos del frontón partido.
        curva = [(-0.1 + lado * 2.75 * cos(g), 15.15 + 1.65 * sin(g)) for g in (0.1, 0.35, 0.6, 0.85, 1.1)]
        adorno(curva + [(-0.1 + (s + 0.1) * 0.86, 15.15 + (y - 15.15) * 0.8) for s, y in curva[::-1]], 0.4)
    adorno(caja(-0.6, 0.4, 15.2, 17.2), 0.2)
    adorno(arco(-0.35, 0.15, 15.6, 16.9), 0.22, "hueco")
    adorno(caja(-0.2, 0, 15.6, 16.6), 0.3, "cal")
    adorno([(-1.1, 17.2), (0.9, 17.2), (-0.1, 18)], 0.3)

    # Ventana abocinada, saeteras y el cerco rojo que tiene una de ellas.
    cuerpo(HUECOS, [[cara(s, y, d) for s, y in marco] for marco, d in ((caja(-0.7, 0.5, 21.2, 23.2), -0.6), (caja(-1.5, 1.3, 20.5, 23.9), 0), (caja(-1.5, 1.3, 20.5, 23.9), 0.5))], "granito", "madera")
    pieza(cara, disco(6.5, 24.6, 0.65), 0.04, material="ladrillo")
    pieza(cara, disco(6.5, 24.6, 0.42), 0.06)
    for s, y in ((-6.7, 24.6), (6.5, 24.6), (-7, 20.4), (7, 20.4), (-7, 16), (7, 16)):
        hueco(cara, caja(s - 0.12, s + 0.12, y - 0.45, y + 0.35), 0.5)
    for s in (-7, 7):
        pieza(cara, caja(s - 0.45, s + 0.45, 11.65, 12.55), 0.08)
        hueco(cara, caja(s - 0.25, s + 0.25, 11.85, 12.35), 0.4)


def torre():
    prisma(rect(0, 5.4, -4.9, 4.7), 24, 33.1)
    alero = lambda d, y: en_alto(rect(-d, 5.3 + d, -4.85 - d, 4.65 + d), y)
    cuerpo(SOLIDOS, [alero(0, 32.1), alero(0.15, 32.2), alero(0.55, 32.9), alero(0.55, 33.2)])
    prisma(rect(0.2, 5.1, -4.85, 4.6), 33, 42)
    cuerpo(SOLIDOS, [alero(-0.05, 40.3), alero(0.2, 40.45), alero(0.2, 40.7), alero(0, 40.8), alero(0, 41.3), alero(0.65, 41.9), alero(0.65, 42.1)])
    tejado(rect(-0.7, 6.1, -5.55, 5.25), 42.25, [en(2.75, -2.9), en(2.75, 2.6)], 43.4)
    x, z = en(2.75, 0)
    torno(x, z, [(0.05, 43), (0.03, 46)], 6, "hierro", DETALLE)

    oeste, sur = pared(en(0.2, 0), en(0.2, 1)), pared(en(0, 4.6), en(1, 4.6))
    # Los huecos atraviesan el campanario de parte a parte.
    for contorno in (caja(-3.35, -2.3, 33.4, 38.5), caja(2.05, 3.1, 33.4, 38.5), arco(-0.95, 0.7, 33.4, 39.6)):
        hueco(oeste, contorno, 6, "granito")
    hueco(sur, arco(1.85, 3.5, 33.4, 39.6), 11, "granito")
    este = pared(en(5.1, 0), en(5.1, -1))
    for cara, eje in ((oeste, -0.12), (este, 0.12)):
        for d in (-1, 1):
            pieza(cara, caja(eje + d * 1.52 - 0.45, eje + d * 1.52 + 0.45, 33, 40.4), 0.12, 0.4)
            pieza(cara, disco(eje + d * 2.7, 39.5, 0.42), 0.08, 0.3)


def naves():
    nave(rect, 4, 38.9, -9.5, 9.35, BASE, 22.5, 26.7, eje=0, vuelo=0.55)
    pieza(pared(en(38.9, 0), en(38.9, -1)), [(-8.6, 20), (8.6, 20), (8.6, 22.6), (0, 26.1), (-8.6, 22.6)], 0.03, 0.3, "cal")

    remate = [(0.75, 23.8), (0.75, 25.2), (0.9, 25.3), (0.9, 25.55), (0.6, 25.65), (0.17, 26.45), (0.32, 26.6), (0.13, 26.75), (0.13, 26.95), (0.2, 27.1), (0.06, 27.3)]
    for lado, centros in ((1, (8.85, 14.5, 20.4, 26.2, 31.9, 37.65)), (-1, (9.1, 14.9, 20.7, 26.5))):
        for u in centros:
            perfil = [(9, BASE), (13.1, BASE), (13.1, 23.9), (11.4, 23.9), (10, 22.7), (9, 22.7)]
            pieza(pared(en(u, 0), en(u, 1)), [(lado * v, y) for v, y in perfil], 0.8, 1.6)
            escalonado(rect, (u, lado * 12.2), remate)
    for u in (32.2, 38):
        prisma(rect(u - 0.8, u + 0.8, -10.5, -9), BASE, 21.5)
    nave(rect, 8, 38.45, 9.3, 13.3, BASE, 16.25, 17.85, eje=9.3, vuelo=0.3)
    nave(rect, 8.3, 27.3, -13.3, -9.45, BASE, 15.95, 17.2, eje=-9.45, vuelo=0.3)
    nave(rect, 27.2, 38.8, -10.7, -9.45, BASE, 15.95, 16.3, eje=-9.45, vuelo=0.15)
    # Al norte solo se ve una ventana. Al sur, una por tramo, y otra pequeña en las capillas.
    hueco(pared(en(0, -9.5), en(-1, -9.5)), arco(-28.9, -27.6, 17, 20.1), 0.6)
    for u in (11.7, 17.5, 23.3, 29.1, 34.8):
        hueco(pared(en(0, 9.35), en(1, 9.35)), arco(u - 0.65, u + 0.65, 18.2, 21), 0.6)
    hueco(pared(en(0, 13.3), en(1, 13.3)), caja(33.3, 33.9, 13.2, 14.5), 0.4)


def cabecera():
    nave(rect, 38.5, 45.2, -6.1, 6.5, BASE, 21.3, 24, eje=0.2, vuelo=0.3, muro="cal")
    este = pared(en(46.1, 0), en(46.1, -1))
    pieza(este, [(-6.5, BASE), (6.1, BASE), (6.1, 21.6), (-0.2, 24.25), (-6.5, 21.6)], 0, 1)
    pieza(este, caja(-6.6, 6.2, 10.4, 10.65), 0.1, 1.1)
    for a in (-6.8, 6.4):
        pieza(este, [(a, 21.5), (-0.2, 24.2), (-0.2, 24.55), (a, 21.85)], 0.15, 1.3)
    escalonado(rect, (45.6, 0.2), [(0.55, 24), (0.55, 24.8), (0.3, 24.95), (0.2, 25.7), (0.33, 25.8), (0.33, 25.9), (0.1, 26.1), (0.1, 26.3)])
    cruz = pared(en(45.6, 0), en(45.6, -1))
    pieza(cruz, caja(-0.24, -0.16, 26.2, 27.1), 0.04, 0.08, "hierro", DETALLE)
    pieza(cruz, caja(-0.45, 0.05, 26.7, 26.78), 0.04, 0.08, "hierro", DETALLE)
    for v in (-2.2, -1.6, 0.2, 0.8):
        hueco(este, caja(v - 0.13, v + 0.13, 21.9, 22.7), 0.4)

    norte = pared(en(0, -6.1), en(-1, -6.1))
    hueco(norte, caja(-43.3, -40.7, 13.95, 18.9), 0.35)
    barrotes(norte, -43.3, -40.7, 13.95, 18.9, 7, -0.1)
    hueco(pared(en(0, 6.5), en(1, 6.5)), caja(41.1, 43.5, 16, 19.7), 0.35)

    nave(rect, 39.5, 46, -10.2, -6, BASE, 12.15, 13.65, eje=-6, vuelo=0.3, muro="cal")
    nave(rect, 39.4, 45.8, 6.4, 10.9, BASE, 12, 14.3, eje=6.4, vuelo=0.3, muro="cal")
    hueco(pared(en(46, 0), en(46, -1)), caja(6.6, 7.6, 8, 10.6), 0.2, "hierro")
    for s in (-44.4, -42.2):
        hueco(pared(en(0, -10.2), en(-1, -10.2)), caja(s - 0.6, s + 0.6, 9.6, 11.4), 0.25)
        barrotes(pared(en(0, -10.2), en(-1, -10.2)), s - 0.55, s + 0.55, 9.6, 11.35, 6)


fachada()
torre()
naves()
cabecera()
exportar()
