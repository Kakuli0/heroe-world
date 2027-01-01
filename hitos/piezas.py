"""
@author Alonso Coronado Alcalde

Las piezas con las que se modelan los monumentos y el montaje del archivo que lee el juego. Cada monumento es un guion que las usa:

    blender --background --factory-startup --python-exit-code 1 --python hitos/<monumento>.py -- <zona>

Todo va en metros del mapa: `x` al este, `z` al sur, `y` sobre el origen. Los muros se nombran de izquierda a derecha según se ven
desde fuera. En los guiones, lo que no se ha podido medir dice «estimado».
"""

import json
import sys
from math import cos, hypot, pi, sin
from pathlib import Path

import bmesh
import bpy

ID = Path(sys.argv[sys.argv.index("--python") + 1]).stem
ZONA = sys.argv[sys.argv.index("--") + 1]
CARPETA = Path(__file__).resolve().parents[1] / "public/mapas" / ZONA
HITO = next(h for h in json.loads((CARPETA / "hitos.json").read_text(encoding="utf8")) if h["id"] == ID)

bpy.ops.wm.read_factory_settings(use_empty=True)
# Los mismos nombres que en `src/mapa/hitos.ts`, que es quien les pone el aspecto.
NOMBRES = ("granito", "pizarra", "ladrillo", "hierba", "hueco", "teja", "cal", "madera", "hierro", "agua", "roca", "mamposteria", "seto", "canto")
MATERIALES = [bpy.data.materials.new(nombre) for nombre in NOMBRES]


def coleccion(nombre):
    nueva = bpy.data.collections.new(nombre)
    bpy.context.scene.collection.children.link(nueva)
    return nueva


SOLIDOS, HUECOS, DETALLE = coleccion("solidos"), coleccion("huecos"), coleccion("detalle")


# --- Piezas ---------------------------------------------------------------------------------------------------------------


def solido(destino, puntos, caras):
    """`caras` son parejas: los números de sus puntos y su material."""
    malla = bpy.data.meshes.new("cuerpo")
    # En Blender el norte es +Y. Al exportar vuelve a ser -Z.
    malla.from_pydata([(x - HITO["x"], HITO["z"] - z, y - HITO["y"]) for x, y, z in puntos], [], [cara for cara, _ in caras])
    for m in MATERIALES:
        malla.materials.append(m)
    malla.polygons.foreach_set("material_index", [NOMBRES.index(material) for _, material in caras])
    bm = bmesh.new()
    bm.from_mesh(malla)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(malla)
    bm.free()
    destino.objects.link(bpy.data.objects.new("cuerpo", malla))


def cuerpo(destino, anillos, material="granito", fondo=None):
    """Sólido cerrado que pasa por una fila de contornos con los mismos puntos. `fondo` es el material del primero."""
    n, k = len(anillos[0]), len(anillos)
    lados = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(k - 1) for i in range(n)]
    tapas = [(tuple(range(n)), fondo or material), (tuple(range(n * (k - 1), n * k)), material)]
    solido(destino, [punto for anillo in anillos for punto in anillo], tapas + [(lado, material) for lado in lados])


def en_alto(planta, alto):
    """`alto` puede ser una altura por esquina: así se hacen las coronaciones en ruina."""
    return [(x, y, z) for (x, z), y in zip(planta, alto if isinstance(alto, list) else [alto] * len(planta))]


def prisma(planta, bajo, alto, material="granito", destino=SOLIDOS):
    cuerpo(destino, [en_alto(planta, bajo), en_alto(planta, alto)], material)


def ejes(x, z, ux, uz):
    """Los de un edificio: `u` a lo largo y `v` hacia su derecha. Devuelve cómo pasar al mapa un punto y un rectángulo."""
    en = lambda u, v: (x + ux * u - uz * v, z + uz * u + ux * v)
    return en, lambda u0, u1, v0, v1: [en(u0, v0), en(u1, v0), en(u1, v1), en(u0, v1)]


def escalonado(rect, centro, perfil, material="granito", destino=SOLIDOS):
    """Pedestales y remates: cuadrados apilados. `perfil` son parejas de medio lado y altura, de abajo arriba."""
    u, v = centro
    cuerpo(destino, [en_alto(rect(u - r, u + r, v - r, v + r), y) for r, y in perfil], material)


def tejado(alero, bajo, cumbrera, alto, muro="granito", canto=0.15):
    """Tejas sobre cuatro esquinas. La cumbrera va de la cuarta pared a la segunda; si llega hasta encima de una, ahí hay hastial."""
    caras = [((0, 1, 2, 3), "teja"), ((0, 1, 5, 4), "teja"), ((2, 3, 7, 6), "teja"), ((4, 5, 9, 8), "teja"), ((6, 7, 8, 9), "teja")]
    for i, j, punta in ((1, 2, 9), (3, 0, 8)):
        (ax, az), (bx, bz), (px, pz) = alero[i], alero[j], cumbrera[punta - 8]
        if abs((bx - ax) * (pz - az) - (bz - az) * (px - ax)) < 0.01:
            caras.append(((i, j, j + 4, punta, i + 4), muro))
        else:
            caras += [((i, j, j + 4, i + 4), "teja"), ((i + 4, j + 4, punta), "teja")]
    solido(SOLIDOS, [*en_alto(alero, bajo - canto), *en_alto(alero, bajo), *en_alto(cumbrera, alto)], caras)


def nave(rect, u0, u1, v0, v1, bajo, alero, alto, eje=None, faldones=(0, 0), vuelo=0.35, muro="granito"):
    """Volumen con tejado y la cumbrera a lo largo de `u`: en el centro o en la `v` que diga `eje`. Donde no hay faldón, hay hastial."""
    eje = (v0 + v1) / 2 if eje is None else eje
    a, b = faldones
    prisma(rect(u0, u1, v0, v1), bajo, alero - 0.05, muro)
    planta = rect(u0 - vuelo * bool(a), u1 + vuelo * bool(b), min(v0 - vuelo, eje) if eje > v0 else v0, max(v1 + vuelo, eje) if eje < v1 else v1)
    tejado(planta, alero, [rect(u0 + a, u1 - b, eje, eje)[i] for i in (0, 1)], alto, muro)


def pared(a, b):
    """La cara exterior de un muro: da el punto a `s` metros de `a`, a la altura `y` y `sale` metros por delante."""
    largo = hypot(b[0] - a[0], b[1] - a[1])
    ux, uz = (b[0] - a[0]) / largo, (b[1] - a[1]) / largo
    return lambda s, y, sale=0.0: (a[0] + ux * s - uz * sale, y, a[1] + uz * s + ux * sale)


def pieza(cara, contorno, sale=0.15, grosor=0.6, material="granito", destino=SOLIDOS):
    cuerpo(destino, [[cara(s, y, d) for s, y in contorno] for d in (sale - grosor, sale)], material)


def hueco(cara, contorno, fondo=1.2, interior="hueco", lados="granito"):
    cuerpo(HUECOS, [[cara(s, y, d) for s, y in contorno] for d in (-fondo, 0.7)], lados, interior)


def barrotes(cara, s0, s1, y0, y1, cuantos, sale=0.06):
    """Reja o barandilla: barras de pie a distancias iguales y un pasamanos."""
    for i in range(cuantos):
        s = s0 + (s1 - s0) * i / (cuantos - 1)
        pieza(cara, caja(s - 0.02, s + 0.02, y0, y1), sale, 0.04, "hierro", DETALLE)
    pieza(cara, caja(s0 - 0.03, s1 + 0.03, y1 - 0.03, y1 + 0.03), sale + 0.01, 0.06, "hierro", DETALLE)


def caja(s0, s1, y0, y1):
    return [(s0, y0), (s1, y0), (s1, y1), (s0, y1)]


def arco(s0, s1, y0, y1, flecha=None, lados=8):
    """Hueco con la parte de arriba en arco. Sin `flecha`, de medio punto."""
    radio = (s1 - s0) / 2
    flecha = flecha or radio
    curva = [(s0 + radio + radio * cos(pi * i / lados), y1 - flecha + flecha * sin(pi * i / lados)) for i in range(lados + 1)]
    return [(s0, y0), (s1, y0), *curva]


def disco(s, y, radio, lados=12):
    return [(s + radio * cos(2 * pi * i / lados), y + radio * sin(2 * pi * i / lados)) for i in range(lados)]


def torno(x, z, perfil, lados=16, material="granito", destino=SOLIDOS, fondo=None):
    """Pieza redonda. `perfil` son parejas de radio y altura, de abajo arriba."""
    anillos = [[(x + r * cos(2 * pi * i / lados), y, z + r * sin(2 * pi * i / lados)) for i in range(lados)] for r, y in perfil]
    cuerpo(destino, anillos, material, fondo)


def encoger(planta, metros):
    """La misma planta, con cada esquina `metros` más cerca del centro."""
    cx, cz = (sum(p[i] for p in planta) / len(planta) for i in (0, 1))
    return [(x + (cx - x) * metros / hypot(cx - x, cz - z), z + (cz - z) * metros / hypot(cx - x, cz - z)) for x, z in planta]


# --- Montaje --------------------------------------------------------------------------------------------------------------


def juntar(piezas):
    bm = bmesh.new()
    for pieza_suelta in piezas.objects:
        bm.from_mesh(pieza_suelta.data)
    malla = bpy.data.meshes.new(piezas.name)
    for m in MATERIALES:
        malla.materials.append(m)
    bm.to_mesh(malla)
    bm.free()
    return malla


def tallar():
    """Une los sólidos y les quita los huecos: así hay arista donde se encuentran dos muros y ninguna cara escondida."""
    primero = SOLIDOS.objects[0]
    SOLIDOS.objects.unlink(primero)
    bpy.context.scene.collection.objects.link(primero)
    for operacion, piezas in (("UNION", SOLIDOS), ("DIFFERENCE", HUECOS)):
        paso = primero.modifiers.new(operacion, "BOOLEAN")
        paso.operation, paso.operand_type, paso.collection = operacion, "COLLECTION", piezas
        paso.solver = "MANIFOLD"
    malla = bpy.data.meshes.new_from_object(primero.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(malla)
    assert all(arista.is_manifold for arista in bm.edges), "La estructura ha quedado abierta: falta alguna cara"
    bm.free()
    return malla


def exportar():
    mallas = [("estructura", tallar())] + ([("detalle", juntar(DETALLE))] if DETALLE.objects else [])
    bpy.ops.object.select_all(action="DESELECT")
    for nombre, malla in mallas:
        objeto = bpy.data.objects.new(nombre, malla)
        bpy.context.scene.collection.objects.link(objeto)
        objeto.select_set(True)
        malla.calc_loop_triangles()
        print(f"{nombre}: {len(malla.loop_triangles)} triángulos")

    archivo = CARPETA / f"hitos/{ID}.glb"
    archivo.parent.mkdir(exist_ok=True)
    # Sin normales ni texturas: el juego calcula unas y no usa las otras.
    bpy.ops.export_scene.gltf(filepath=str(archivo), use_selection=True, export_normals=False, export_texcoords=False)
    print(f"{archivo.name}: {archivo.stat().st_size / 1024:.0f} kB")
