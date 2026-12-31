"""
@author Alonso Coronado Alcalde

El convento de Santa Clara de la Columna: la iglesia, los dos claustros y las naves de alrededor. Aquí no llega el LiDAR: la planta
sale de medir sobre la foto aérea (medio metro) y todas las alturas son estimadas (alrededor de un metro) sobre fotos de
Bartolome.munoz en Wikimedia Commons, del Instituto Andaluz del Patrimonio Histórico y de la oficina de turismo. Los muros lisos son
los que no salen en ninguna.

`u` va de la portada de la iglesia al altar y `v`, hacia el sur.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, rect = ejes(1148.55, 1296.4, 0.9, 0.436)
# Los mismos ejes con un cuarto de vuelta, para las naves que van de norte a sur: su `v` es `-u`.
_, rect_sur = ejes(1148.55, 1296.4, -0.436, 0.9)
BASE, SUELO = 13, 18.8


def al_norte(v):
    return pared(en(0, v), en(-1, v))


def al_sur(v):
    return pared(en(0, v), en(1, v))


def al_este(u):
    return pared(en(u, 0), en(u, -1))


def al_oeste(u):
    return pared(en(u, 0), en(u, 1))


def galeria(cara, s0, s1, cuantos, luz, suelo, antepecho, alto, forma=arco):
    """Un pasillo encalado detrás del muro, abierto con una fila de huecos iguales."""
    cuerpo(HUECOS, [[cara(s, y, d) for s, y in caja(s0, s1, suelo, alto + 0.15)] for d in (-2.6, -0.45)], "cal")
    paso = (s1 - s0) / cuantos
    for i in range(cuantos):
        s = s0 + paso * (i + 0.5)
        hueco(cara, forma(s - luz / 2, s + luz / 2, antepecho, alto), 0.6)


def cresteria(cara, s0, s1):
    for i in range(cuantos := round((s1 - s0) / 1.1)):
        s = s0 + (s1 - s0) * (i + 0.5) / cuantos
        pieza(cara, caja(s - 0.14, s + 0.14, 30.6, 31.3), 0, 0.2, destino=DETALLE)
    pieza(cara, caja(s0, s1, 31.25, 31.45), 0.05, 0.3, destino=DETALLE)


def iglesia():
    prisma(rect(0, 28.7, -5, 5), BASE, 30.4)
    prisma(rect(-0.15, 28.85, -5.15, 5.15), 30.3, 30.6)
    tejado(rect(0.8, 28.2, -4.5, 4.5), 30.75, [en(0.8, 0), en(24, 0)], 32)
    for u in (0, 28.7):
        for v in (-5, 5):
            perfil = [(1, BASE), (1, 24.2), (1.1, 24.3), (1.1, 24.5), (0.9, 24.65), (0.9, 30.15), (1.05, 30.3), (1.05, 30.6), (0.72, 30.7), (0.72, 31.8), (0.88, 32), (0.6, 32.3), (0.1, 33.4), (0.2, 33.55), (0.05, 33.8)]
            torno(*en(u, v), perfil, 12)
    for cara, s0, s1 in ((al_norte(-5), -27.7, -1), (al_sur(5), 1, 27.7), (al_oeste(0), -4, 4), (al_este(28.7), -4, 4)):
        cresteria(cara, s0, s1)

    fachada = al_oeste(0)
    # El muro sube en escalones hasta la espadaña.
    lado = [(3.5, 30.5), (3.5, 31.2), (2.8, 31.2), (2.8, 31.8), (1.65, 31.8), (1.65, 32.2), (1.15, 32.2), (1.15, 34.4)]
    pieza(fachada, [*lado, (0, 35.4), *((-s, y) for s, y in lado[::-1])], -0.35, 0.9)
    hueco(fachada, arco(-0.42, 0.42, 32.6, 34.5), 2)
    torno(*en(0.8, 0), [(0.32, 33.2), (0.22, 33.6), (0.16, 34), (0.04, 34.6)], 10, "hierro", DETALLE)
    # Portada con arco conopial entre dos agujas.
    lado = [(2.35, BASE), (2.35, 23.9), (2.2, 24.5), (1.75, 25.1), (1.1, 25.5), (0.55, 25.9), (0.2, 26.4)]
    pieza(fachada, [*lado, (0, 27.1), *((-s, y) for s, y in lado[::-1])], 0.25)
    for s in (-2.35, 2.35):
        pieza(fachada, [(s - 0.17, BASE), (s + 0.17, BASE), (s + 0.17, 25.8), (s, 26.7), (s - 0.17, 25.8)], 0.42)
    hueco(fachada, arco(-1.3, 1.3, SUELO, 24.4), 0.35, "granito")
    hueco(fachada, arco(-1.05, 1.05, SUELO, 22.5, 0.45), 0.7, "madera")
    for s, alto in ((-0.65, 23.5), (0, 24), (0.65, 23.5)):
        pieza(fachada, [(s - 0.25, 22.7), (s + 0.25, 22.7), (s + 0.12, alto - 0.25), (s, alto), (s - 0.12, alto - 0.25)], -0.12, 0.3, "cal", DETALLE)
    pieza(fachada, disco(0, 28.3, 1.05, 16), 0.12)
    hueco(fachada, disco(0, 28.3, 0.8, 16), 0.25, "granito")
    hueco(fachada, disco(0, 28.3, 0.5), 0.6)


def entrada():
    """El soportal del patio, la casa de la derecha y la tapia de la calle."""
    nave(rect, -19, -3.6, 1.5, 15, BASE, 26.2, 28.3, eje=9.7, vuelo=0.5)
    galeria(al_norte(1.5), 3.7, 18.9, 5, 2.4, SUELO, SUELO, 23.2)
    galeria(al_norte(1.5), 3.7, 18.9, 5, 2.65, 23.9, 24.9, 25.85, caja)
    en_casa, rect_casa = ejes(1127.2, 1266.7, 0.76, 0.65)
    nave(rect_casa, 0, 15, 1.5, 14.5, BASE, 24.6, 27, faldones=(6, 6), muro="cal")
    prisma(rect_casa(6.5, 7.5, 6.5, 7.5), 26, 28.6, "cal")
    for cara, centros in ((pared(en_casa(0, 1.5), en_casa(-1, 1.5)), (-12.5, -9, -5.5, -2)), (pared(en_casa(0, 0), en_casa(0, 1)), (4, 8, 12))):
        for s in centros:
            hueco(cara, caja(s - 0.45, s + 0.45, 22.7, 23.9), 0.3, lados="cal")
    tapia = pared(en(6.9, -15.6), en(-17.6, -12.8))
    pieza(tapia, caja(0, 24.6, BASE, 22), 0, 0.6, "pizarra")
    pieza(tapia, caja(16, 20.4, BASE, 22.9), 0.15, 0.9)
    hueco(tapia, arco(16.9, 19.5, 18, 21.9, 0.7), 0.5, "madera")


def claustros():
    nave(rect_sur, 5, 31, -4.3, 8.5, BASE, 26.2, 28.6, eje=2.2, faldones=(4.7, 0))
    nave(rect, 0.5, 21.5, 4.5, 9.6, BASE, 26, 27.7, eje=4.5)
    nave(rect_sur, 4.6, 28, -28.7, -15, BASE, 26, 28.5, eje=-21.5)
    nave(rect, -2.2, 21.5, 20.4, 35, BASE, 26, 28.5, eje=27.3)
    for cara, s0, s1 in ((al_sur(9.6), 4.4, 14.9), (al_este(4.3), -20.3, -9.7), (al_oeste(15), 9.7, 20.3), (al_norte(20.4), -14.9, -4.4)):
        galeria(cara, s0, s1, 5, 1.7, SUELO, 19.6, 22.6)
        galeria(cara, s0, s1, 5, 1.8, 23.4, 24.2, 25.6, caja)

    nave(rect_sur, 29, 54.5, -9.7, 4.5, BASE, 26.4, 29.4, eje=-2.2, muro="pizarra")
    nave(rect_sur, 27.5, 52, -31, -20, BASE, 25.2, 27.4, eje=-26.6, muro="pizarra")
    nave(rect, 8, 28, 44.5, 54, BASE, 25, 27, muro="cal")
    nave(rect_sur, 50, 59, -33.5, -26, BASE, 23.5, 24.8, muro="cal")
    hastial = al_sur(54.5)
    for s in (-1, 2.6, 6.2):
        ancho, bajo = (0.6, 22.6) if s == 2.6 else (0.45, 23.4)
        hueco(hastial, caja(s - ancho, s + ancho, bajo, 24.7), 0.35, lados="pizarra")
        hueco(hastial, caja(s - 0.5, s + 0.5, 18.8, 20.3), 0.35, lados="pizarra")
    hueco(hastial, caja(2.3, 2.9, 26.8, 27.6), 0.35, lados="pizarra")
    for u, y in ((-4.2, 26.3), (2.2, 29.2), (9.4, 26.3)):
        escalonado(rect, (u, 54.1), [(0.3, y), (0.3, y + 0.8), (0.45, y + 0.9), (0.45, y + 1.2), (0.05, y + 2)])
    for s in (-49, -45, -41, -37):
        hueco(al_este(31), caja(s - 0.55, s + 0.55, 22.7, 24.1), 0.35, lados="pizarra")
        hueco(al_este(31), arco(s - 1.2, s + 1.2, 18, 21.4), 0.25, "cal", "pizarra")
    prisma(rect(24.4, 27.6, 26.4, 27.4), 25, 29, "cal")
    prisma(rect(29, 30.4, 24.2, 25.6), 22, 27.6, "cal")


def naves_del_norte():
    """Lo que rodea la plaza empedrada: dos pisos de arcos al oeste y uno al sur."""
    nave(rect, 5, 28, -15, -4.5, BASE, 28.9, 30.5, eje=-10.3, faldones=(5.5, 6))
    hueco(al_oeste(5), disco(-10, 26.3, 0.8), 0.4)
    nave(rect_sur, -58.5, -14, -20.6, -6.9, BASE, 26.8, 29.4, eje=-12.5, muro="pizarra")
    galeria(al_este(20.6), 23, 57.5, 10, 2.7, 20.3, 20.3, 23.6)
    galeria(al_este(20.6), 23, 57.5, 10, 2.7, 24.1, 24.9, 26.4)
    nave(rect, 19, 30.6, -22, -14, BASE, 26.2, 27.8, eje=-14, muro="ladrillo")
    galeria(al_norte(-22), -29.8, -20.9, 3, 2.4, 20.2, 20.2, 23.4)
    hueco(al_norte(-22), caja(-26.3, -25.7, 24.8, 25.5), 0.35, lados="ladrillo")
    nave(rect_sur, -21.5, 8, -43, -30, BASE, 26.2, 28.4, eje=-34.7, faldones=(6, 5.2))
    galeria(al_norte(-21.5), -42.5, -31, 4, 2.3, 20.1, 20.1, 23.2)
    galeria(al_sur(8), 30.5, 42.5, 4, 2.4, 23.2, 24, 25.8)
    nave(rect_sur, 7.5, 24.5, -41, -28.5, BASE, 21.8, 24.2, eje=-28.5, muro="pizarra")


def casas_bajas():
    nave(rect_sur, 5, 20, 19.5, 28.5, BASE, 21, 22.8, muro="cal")
    nave(rect_sur, 22, 37, 13.5, 21, BASE, 19.2, 20.4, muro="cal")


iglesia()
entrada()
claustros()
naves_del_norte()
casas_bajas()
exportar()
