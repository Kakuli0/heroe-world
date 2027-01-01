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
import { LISO, SILLARES, TABLAS, TEJA_CURVA, medidas } from './dibujos';
import { contornear, materialConDibujos } from './edificios';
import { AGUA, CAL, CANTO, HIERBA_SECA, HIERRO, HUECO, LADRILLO, MADERA, PIEDRA, PIZARRA, SETO, TEJAS, TINTA } from './estilo';
import { pedir } from './relieve';

/** Su modelo está en `hitos/<id>.glb`, en metros y ya orientado. */
export interface Hito {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Los edificios del Catastro que quedarían debajo: no se dibujan. */
  sustituye?: number[];
}

/** `caben` son cuántas piedras entran en un sillar, a lo ancho y a lo alto. */
export interface Aspecto {
  color: number;
  dibujo?: number;
  caben?: [number, number];
}

/** Los materiales llevan el mismo nombre en Blender. */
export const ASPECTOS: Record<string, Aspecto> = {
  granito: { color: PIEDRA, dibujo: SILLARES },
  pizarra: { color: PIZARRA, dibujo: SILLARES, caben: [1.5, 2.5] },
  ladrillo: { color: LADRILLO, dibujo: SILLARES, caben: [3, 6] },
  teja: { color: TEJAS[4], dibujo: TEJA_CURVA },
  hierba: { color: HIERBA_SECA },
  hueco: { color: HUECO },
  cal: { color: CAL },
  madera: { color: MADERA, dibujo: TABLAS },
  hierro: { color: HIERRO },
  agua: { color: AGUA },
  roca: { color: PIZARRA },
  mamposteria: { color: PIEDRA, dibujo: SILLARES, caben: [2, 1.5] },
  seto: { color: SETO },
  canto: { color: CANTO },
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
  const colores: number[] = [];
  const dibujos: number[] = [];
  const tinte = new Color();
  const normal = new Vector3();
  const lado = new Vector3();

  for (const { start, count, materialIndex } of geometria.groups) {
    const { color, dibujo = LISO, caben: [porAncho, porAlto] = [1, 1] } = ASPECTOS[piezas[materialIndex!].material.name];
    const { ancho, alto } = medidas(dibujo);
    tinte.set(color).multiplyScalar(255);
    for (let i = start; i < start + count; i += 3) {
      const esquinas = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(geometria.attributes.position, i + k));
      Triangle.getNormal(esquinas[0], esquinas[1], esquinas[2], normal);
      lado.set(-normal.z, 0, normal.x);
      // De 0 en lo horizontal a 1 en una pared.
      const pendiente = lado.length();
      const esTeja = dibujo === TEJA_CURVA && pendiente > 0.05;
      const capa = esTeja || pendiente > 0.7 ? dibujo : LISO;
      lado.normalize();
      for (const punto of esquinas) {
        colores.push(tinte.r, tinte.g, tinte.b, 255);
        // Las piedras van a nivel. Las tejas miden lo suyo sobre la pendiente y se pintan de arriba abajo.
        const y = esTeja ? -punto.y / pendiente : punto.y;
        dibujos.push((punto.dot(lado) * porAncho) / ancho, (y * porAlto) / alto, capa);
      }
    }
  }
  geometria.setAttribute('color', new Uint8BufferAttribute(colores, 4, true));
  geometria.setAttribute('dibujo', new Float32BufferAttribute(dibujos, 3));
  return geometria;
}

export async function cargarHitos(zona: string, hitos: Hito[]): Promise<Group> {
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
      const piezas = parte.getObjectsByProperty('isMesh', true) as Mesh<BufferGeometry, Material>[];
      const malla = new Mesh(vestirModelo(piezas), material);
      // La sombra de ménsulas y escudos apenas se nota y costaría dibujarlos dos veces.
      malla.castShadow = !esDetalle;
      malla.receiveShadow = true;
      const dibujado = new Group().add(malla);
      // Rejas y barandillas no llevan contorno: son tan finas que serían todo negro.
      const conContorno = piezas.filter((pieza) => pieza.material.name !== 'hierro').map(({ geometry }) => geometry);
      if (conContorno.length) {
        const aristas = new EdgesGeometry(mergeGeometries(conContorno), ANGULO_ESQUINA);
        dibujado.add(contornear(new LineSegmentsGeometry().fromEdgesGeometry(aristas), tinta));
      }
      grupo.add(esDetalle ? new LOD().addLevel(dibujado).addLevel(new Object3D(), ALCANCE_DETALLE) : dibujado);
    }
    return grupo;
  });
  return new Group().add(...(await Promise.all(grupos)));
}
