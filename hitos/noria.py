"""
@author Alonso Coronado Alcalde

La plataforma de la noria, lo único que queda de ella. La planta y las alturas salen del LiDAR de 2024; no hay foto: que el muro sea
de mampostería lo dicen las descripciones.
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent))
from piezas import *  # noqa: E402, F403

en, _ = ejes(257.8, -412.8, 0.78, -0.62)


def ovalo(largo, ancho, sur, norte):
    """Baja hacia el sur, como el terreno."""
    giros = [2 * pi * i / 24 for i in range(24)]
    return [(x, sur + (norte - sur) * (1 - (z + 418) / 11), z) for x, z in (en(largo * cos(a), ancho * sin(a)) for a in giros)]


cuerpo(SOLIDOS, [ovalo(6.9, 5.3, -10, -10), ovalo(6.7, 5.1, -5.1, -4.85)], "pizarra")
cuerpo(HUECOS, [ovalo(6.1, 4.5, -5.2, -4.95), ovalo(6.1, 4.5, -4, -4)], "pizarra", "hierba")
exportar()
