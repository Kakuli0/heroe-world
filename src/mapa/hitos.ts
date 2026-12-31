/**
 * @author Alonso Coronado Alcalde
 *
 * Monumentos: baja los modelos hechos con Blender y les pone color, dibujo de piedra, sombra y contorno.
 */
import {
  BufferGeometry,
  Color,
  DataTexture,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LOD,
  MathUtils,
  Mesh,
  Object3D,
  RedFormat,
  Triangle,
  Uint8BufferAttribute,
  Vector3,
  type Material,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { LISO, SILLARES, medidas } from './dibujos';
import { contornear, materialConDibujos } from './edificios';
import { HIERBA_SECA, HUECO, LADRILLO, PIEDRA, PIZARRA, TINTA } from './estilo';
import { pedir } from './relieve';

/** Su modelo está en `hitos/<id>.glb`, en metros y ya orientado. */
export interface Hito {
  id: string;
  x: number;
  y: number;
  z: number;
}

/** Los materiales llevan el mismo nombre en Blender. `piedras` son cuántas caben en un sillar, a lo ancho y a lo alto. */
const ASPECTOS: Record<string, { color: number; piedras?: [number, number] }> = {
  granito: { color: PIEDRA, piedras: [1, 1] },
  pizarra: { color: PIZARRA, piedras: [1.5, 2.5] },
  ladrillo: { color: LADRILLO, piedras: [3, 6] },
  hierba: { color: HIERBA_SECA },
  hueco: { color: HUECO },
};

// Lo que no mira al sol se queda solo con la luz ambiente: con los tonos de las casas, una torre en sombra clarea junto a las esquinas.
const tonosPiedra = new DataTexture(new Uint8Array([0, 255]), 2, 1, RedFormat);
tonosPiedra.needsUpdate = true;

/** Entre dos caras que forman menos ángulo que este no hay esquina: son parte de algo redondo. */
const ANGULO_ESQUINA = 35;
/** Más lejos, ménsulas y escudos miden menos de un píxel. */
const ALCANCE_DETALLE = 600;

/** Junta las piezas de un modelo en una sola, con lo que pide el material de los edificios. */
export function vestirModelo(piezas: Mesh<BufferGeometry, Material>[]): BufferGeometry {
  const geometria = toCreasedNormals(
    mergeGeometries(piezas.map(({ geometry }) => geometry), true),
    MathUtils.degToRad(ANGULO_ESQUINA),
  );
  const { ancho, alto } = medidas(SILLARES);
  const colores: number[] = [];
  const dibujos: number[] = [];
  const tinte = new Color();
  const normal = new Vector3();
  const lado = new Vector3();

  for (const { start, count, materialIndex } of geometria.groups) {
    const { color, piedras } = ASPECTOS[piezas[materialIndex!].material.name];
    tinte.set(color).multiplyScalar(255);
    for (let i = start; i < start + count; i += 3) {
      const esquinas = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(geometria.attributes.position, i + k));
      Triangle.getNormal(esquinas[0], esquinas[1], esquinas[2], normal);
      lado.set(-normal.z, 0, normal.x);
      const [porAncho, porAlto] = (lado.length() > 0.7 && piedras) || [0, 0];
      lado.normalize();
      for (const punto of esquinas) {
        colores.push(tinte.r, tinte.g, tinte.b, 255);
        dibujos.push((punto.dot(lado) * porAncho) / ancho, (punto.y * porAlto) / alto, porAlto ? SILLARES : LISO);
      }
    }
  }
  geometria.setAttribute('color', new Uint8BufferAttribute(colores, 4, true));
  geometria.setAttribute('dibujo', new Float32BufferAttribute(dibujos, 3));
  return geometria;
}

export async function cargarHitos(zona: string): Promise<Group> {
  const hitos = (await (await pedir(`${zona}/hitos.json`)).json()) as Hito[];
  const material = materialConDibujos(tonosPiedra);
  const tinta = new LineMaterial({ color: TINTA, linewidth: 2 });
  // Mide 2 píxeles entre 35 y 350 m. Más cerca engorda, como el de las casas; más lejos adelgaza, y antes en las aristas
  // cortas: nunca pasa de una décima parte de su largo, o los detalles serían manchas negras.
  tinta.vertexShader = tinta.vertexShader.replace(
    'offset *= linewidth;',
    `float lejos = position.y < 0.5 ? clipStart.w : clipEnd.w;
    float alcance = min(50.0 * distance(instanceStart, instanceEnd), 350.0);
    offset *= linewidth * min(max(lejos, 35.0), alcance) / lejos;`,
  );

  const grupos = hitos.map(async ({ id, x, y, z }) => {
    const modelo = await new GLTFLoader().parseAsync(await (await pedir(`${zona}/hitos/${id}.glb`)).arrayBuffer(), '');
    const grupo = new Group();
    grupo.position.set(x, y, z);
    for (const parte of modelo.scene.children) {
      const esDetalle = parte.name === 'detalle';
      const geometria = vestirModelo(parte.getObjectsByProperty('isMesh', true) as Mesh<BufferGeometry, Material>[]);
      const malla = new Mesh(geometria, material);
      // La sombra de ménsulas y escudos apenas se nota y costaría dibujarlos dos veces.
      malla.castShadow = !esDetalle;
      malla.receiveShadow = true;
      const aristas = new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(geometria, ANGULO_ESQUINA));
      const dibujado = new Group().add(malla, contornear(aristas, tinta));
      grupo.add(esDetalle ? new LOD().addLevel(dibujado).addLevel(new Object3D(), ALCANCE_DETALLE) : dibujado);
    }
    return grupo;
  });
  return new Group().add(...(await Promise.all(grupos)));
}
