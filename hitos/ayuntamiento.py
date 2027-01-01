"""
@author Alonso Coronado Alcalde

El ayuntamiento, con su escalinata, la nave de detrás y la plaza. Planta y alturas salen del LiDAR de 2024 (error de unos 5 cm);
puertas, ventanas, barandillas y fuente, de medir sobre fotos (unos 25 cm) de Bartolome.munoz en Wikimedia Commons, del Instituto
Andaluz del Patrimonio Histórico y de la oficina de turismo. Las placas solares del tejado no están, ni los arriates de la plaza
que tapan los árboles. Las losas del suelo no son de aquí: se ponen con las calles.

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


def setos():
    """Los dos arriates y las macetas a los lados de la escalinata."""
    for lado, arriba in ((-1, 7.5), (1, 7.6)):
        planta = [en(lado * u, v) for u, v in ((5.1, 0.3), (10.7, 0.3), (10.7, 4.1), (9.9, 4.9), (5.9, 4.9), (5.1, 4.1))]
        prisma(planta, BASE, 6.98)
        prisma(encoger(planta, 0.25), BASE, arriba, "seto")
        x, z = en(lado * 3.4, 3.2)
        torno(x, z, [(0.22, 7.3), (0.28, 7.8)], 10, "cal", DETALLE)
        torno(x, z, [(0.1, 7.8), (0.26, 8), (0.2, 8.2), (0.05, 8.3)], 8, "seto", DETALLE)


def tapiz():
    """De canto rodado, con dos marcos oscuros. Lo del centro no se distingue en la foto. Cada capa sube un centímetro."""
    for i, (borde, material) in enumerate(((0, "canto"), (0.35, "pizarra"), (0.55, "canto"), (1.1, "pizarra"), (1.3, "canto"))):
        planta = rect(borde - 2.8, 2.8 - borde, 5.6 + borde, 10.2 - borde)
        prisma(planta, 6.5, [6.89 + i * 0.01] * 2 + [6.77 + i * 0.01] * 2, material, DETALLE)


def pretil(a, b, ya, yb, vanos):
    """El muro que sostiene la plaza, de izquierda a derecha según se ve desde la calle. `ya` e `yb` son las alturas de su albardilla."""
    cara, largo = pared(a, b), hypot(b[0] - a[0], b[1] - a[1])
    y = lambda s: ya + (yb - ya) * s / largo
    for bajo, alto, sale, material in ((-3, 0, 0, "mamposteria"), (-0.62, -0.47, 0.05, "granito"), (-0.12, 0.01, 0.06, "granito")):
        pieza(cara, [(0, ya + bajo), (largo, yb + bajo), (largo, yb + alto), (0, ya + alto)], sale, 0.45 + sale, material)
    paso = largo / vanos
    for i in range(vanos + 1):
        s = paso * i
        pieza(cara, caja(s - 0.3, s + 0.3, y(s) - 3, y(s) + 0.43), 0.1, 0.65)
        pieza(cara, caja(s - 0.35, s + 0.35, y(s) + 0.43, y(s) + 0.56), 0.15, 0.75)
    for i in range(vanos):
        # La barandilla sube en arco entre pilar y pilar.
        punto = lambda t, sube=0: (paso * i + 0.3 + (paso - 0.6) * t, y(paso * (i + t)) + 0.34 + 0.17 * sin(pi * t) + sube)
        hierro = lambda contorno: pieza(cara, contorno, -0.2, 0.03, "hierro", DETALLE)
        hierro([punto(t / 8) for t in range(9)] + [punto(t / 8, 0.05) for t in range(8, -1, -1)])
        for t in range(1, 16):
            s, arriba = punto(t / 16)
            hierro(caja(s - 0.013, s + 0.013, y(s), arriba))


def peldanos(x, z, radios, desde, hasta, altos):
    """Escalera en curva que baja hacia su centro. Los ángulos van en grados, del este al sur."""
    arco_de = lambda r: [(x + r * cos(pi * g / 180), z + r * sin(pi * g / 180)) for g in (desde + (hasta - desde) * i / 6 for i in range(7))]
    for r, alto in zip(radios, altos):
        prisma(arco_de(r) + arco_de(radios[0] + 0.35)[::-1], BASE - 1, alto)


def fuente():
    x, z = 3.9, 3.1
    torno(x, z, [(2.45, BASE), (2.45, 6.8)], 24)
    torno(x, z, [(1.8, BASE), (1.8, 7.3), (1.88, 7.34), (1.88, 7.47)], 24)
    torno(x, z, [(1.55, 7.36), (1.55, 8)], 24, "granito", HUECOS, "agua")
    # Lo que queda dentro del agua no puede ser sólido: el hueco se lo llevaría.
    copa = [(0.25, 7.3), (0.25, 7.65), (0.16, 7.75), (0.16, 8.3), (0.22, 8.42), (0.42, 8.7), (0.44, 8.84), (0.12, 8.85)]
    torno(x, z, [*copa, (0.19, 8.97), (0.12, 9.08), (0.07, 9.12), (0.11, 9.2), (0.02, 9.33)], 12, destino=DETALLE)


def plaza():
    """Muros y escaleras están 70 cm más afuera de lo que se midió: ahí el relieve ya ha terminado de bajar a la calle."""
    pretil((-12.34, 19.88), (24.76, 11.38), 6.85, 7.08, 8)
    pretil((28.1, 7.6), (24.9, -9.8), 7.14, 7.14, 4)
    pretil((-23.46, -0.87), (-17.16, 17.53), 6.87, 6.86, 4)
    peldanos(28.5, 10.65, [4.15 - 0.27 * i for i in range(7)], -98, -188, [6.7, 6.52, 6.35, 6.19, 6.02, 5.86, 5.72])
    peldanos(-16.45, 20.65, [3.42, 3.07], -26, -98, [6.48, 6.26])


edificio()
portico()
escalinata()
setos()
tapiz()
fuente()
plaza()
# La nave de detrás, a un agua y girada: en el Catastro es el mismo edificio.
planta, altos = [(9.2, -36.34), (10.77, -45.43), (-8.54, -50.42), (-10.61, -41.57)], [13.8, 12.5, 12.5, 13.8]
prisma(planta, 6, altos, "cal")
cuerpo(SOLIDOS, [en_alto(planta, altos), en_alto(planta, [y + 0.12 for y in altos])])
exportar()
