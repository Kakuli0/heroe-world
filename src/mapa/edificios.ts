/**
 * @author Alonso Coronado Alcalde
 *
 * Edificios como bloques: levanta las paredes y el tejado sobre cada planta y los junta por trozos.
 */
import { BufferAttribute, BufferGeometry, Color, Group, LOD, Mesh, Object3D, ShapeUtils, Vector2, type Material } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { CAL, GRANITO, HUECO, TEJA, TINTA, colorear } from './estilo';

type Anillo = [x: number, z: number][];

export interface Edificio {
  /** El mismo en todos los volúmenes de un edificio. */
  id: number;
  planta: Anillo;
  huecos: Anillo[];
  base: number;
  alto: number;
  plantas: number;
  uso: string | null;
}

const LADO = 512;
const METROS_POR_PLANTA = 3;
/** Más lejos que esto por cada metro de grosor, el contorno mide una décima de píxel y solo gasta. */
const ALCANCE_CONTORNO = 10_000;

/** Las paredes miran hacia fuera, también en los patios: si no, la sombra se calcula al revés y se tapan solas. */
function orientar(anillo: Anillo, patio: boolean): Vector2[] {
  const puntos = anillo.map(([x, z]) => new Vector2(x, z));
  return ShapeUtils.area(puntos) > 0 === patio ? puntos : puntos.reverse();
}

export function levantar(edificios: Edificio[], muro = CAL, tejado = TEJA) {
  const posiciones: number[] = [];
  const colores: number[] = [];
  const fachada: number[] = [];
  const aristas: number[] = [];
  const colorMuro = new Color(muro).toArray();
  const colorTejado = new Color(tejado).toArray();

  for (const { planta, huecos, base, alto, plantas } of edificios) {
    const y = base + alto;
    const anillos = [orientar(planta, false), ...huecos.map((hueco) => orientar(hueco, true))];
    const pisos = alto / Math.min(METROS_POR_PLANTA, alto / Math.max(plantas, 1));
    for (const anillo of anillos) {
      anillo.forEach((a, i) => {
        const b = anillo[(i + 1) % anillo.length];
        const anterior = anillo.at(i - 1)!;
        const largo = a.distanceTo(b);
        const ventanas = Math.max(Math.round(largo / 3), 1);
        const conHuecos = largo > 2.2 ? plantas : 0;
        posiciones.push(a.x, base, a.y, b.x, base, b.y, b.x, y, b.y, a.x, base, a.y, b.x, y, b.y, a.x, y, a.y);
        for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
          fachada.push(u * ventanas, v * pisos, conHuecos);
          colores.push(...colorMuro);
        }
        aristas.push(a.x, y, a.y, b.x, y, b.y);
        // El Catastro parte paredes rectas en varios tramos: solo hay línea vertical donde de verdad hay esquina.
        const giro = b.clone().sub(a).cross(a.clone().sub(anterior)) / (largo * a.distanceTo(anterior));
        if (Math.abs(giro) > 0.3) aristas.push(a.x, base, a.y, a.x, y, a.y);
      });
    }
    const puntos = anillos.flat();
    for (const triangulo of ShapeUtils.triangulateShape(anillos[0], anillos.slice(1))) {
      for (const i of triangulo.reverse()) {
        posiciones.push(puntos[i].x, y, puntos[i].y);
        fachada.push(0, 0, 0);
        colores.push(...colorTejado);
      }
    }
  }

  const geometria = new BufferGeometry();
  geometria.setAttribute('position', new BufferAttribute(new Float32Array(posiciones), 3));
  geometria.setAttribute('color', new BufferAttribute(new Float32Array(colores), 3));
  geometria.setAttribute('fachada', new BufferAttribute(new Float32Array(fachada), 3));
  geometria.computeVertexNormals();
  return { geometria, aristas };
}

/** Puertas, ventanas y zócalo inventados, pintados sobre la pared. shortcut: iguales en todas las casas, hasta el paso 2.1. */
function crearMaterial(): Material {
  const material = colorear(0xffffff);
  material.vertexColors = true;
  material.onBeforeCompile = (programa) => {
    programa.uniforms.uHueco = { value: new Color(HUECO) };
    programa.uniforms.uGranito = { value: new Color(GRANITO) };
    programa.vertexShader = programa.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 fachada;\nvarying vec3 vFachada;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFachada = fachada;');
    programa.fragmentShader = programa.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFachada;\nuniform vec3 uHueco;\nuniform vec3 uGranito;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vFachada.z > 0.0) {
          vec2 celda = fract(vFachada.xy);
          bool puerta = vFachada.y < 1.0 && mod(floor(vFachada.x), 3.0) == 0.0;
          vec2 centro = puerta ? vec2(0.5, 0.33) : vec2(0.5, 0.56);
          vec2 medio = puerta ? vec2(0.19, 0.38) : vec2(0.15, 0.19);
          vec2 fuera = abs(celda - centro) - medio;
          if (vFachada.y < 0.22) diffuseColor.rgb = uGranito;
          if (vFachada.y < vFachada.z && max(fuera.x, fuera.y) < 0.06) diffuseColor.rgb = uGranito;
          if (vFachada.y < vFachada.z && max(fuera.x, fuera.y) < 0.0) diffuseColor.rgb = uHueco;
        }`,
      );
  };
  return material;
}

export function crearEdificios(edificios: Edificio[], grosor = 0.07, muro = CAL, tejado = TEJA): Group {
  const material = crearMaterial();
  const tinta = new LineMaterial({ color: TINTA, worldUnits: true, linewidth: grosor });
  const trozos = Map.groupBy(edificios, ({ planta: [[x, z]] }) => `${Math.floor(x / LADO)} ${Math.floor(z / LADO)}`);
  const grupo = new Group();
  for (const trozo of trozos.values()) {
    const { geometria, aristas } = levantar(trozo, muro, tejado);
    const malla = new Mesh(geometria, material);
    malla.castShadow = malla.receiveShadow = true;
    geometria.computeBoundingSphere();
    const contorno = new LineSegments2(new LineSegmentsGeometry().setPositions(aristas), tinta);
    // LOD mide la distancia desde su posición: se pone en el centro del trozo y el contorno se devuelve a su sitio.
    const cercania = new LOD().addLevel(contorno).addLevel(new Object3D(), grosor * ALCANCE_CONTORNO);
    cercania.position.copy(geometria.boundingSphere!.center);
    contorno.position.copy(cercania.position).negate();
    grupo.add(malla, cercania);
  }
  return grupo;
}
