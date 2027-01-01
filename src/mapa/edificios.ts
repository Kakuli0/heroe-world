/**
 * @author Alonso Coronado Alcalde
 *
 * Edificios: levanta las paredes y el tejado sobre cada planta, les pone puertas y ventanas y los junta por trozos con lo que hay en la calle.
 */
import {
  BufferGeometry,
  Float32BufferAttribute,
  Color,
  Group,
  Int8BufferAttribute,
  LOD,
  Mesh,
  Object3D,
  ShapeUtils,
  Uint8BufferAttribute,
  Vector2,
  Vector3,
  type DataArrayTexture,
  type DataTexture,
  type Material,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { Pieza } from './calles';
import { CHAPA, LISO, crearDibujos, medidas } from './dibujos';
import { CAL, TINTA, colorear } from './estilo';
import { abrirHuecos, azar, completarPuertas, vestir } from './fachadas';

type Anillo = [x: number, z: number][];

/** `null` si está pegada a otro volumen. Si no, el suelo sobre la base en sus extremos y, si da a la calle, dónde van sus puertas. */
export type Pared = [sueloA: number, sueloB: number, puertas?: number[]] | null;

export interface Edificio {
  /** El mismo en todos los volúmenes de un edificio. */
  id: number;
  planta: Anillo;
  huecos: Anillo[];
  base: number;
  /** De la base a la cumbrera. */
  alto: number;
  /** Un punto por donde pasa y su rumbo. Sin ella, el tejado es plano. */
  cumbrera?: [x: number, z: number, rumbo: number];
  /** Lo que baja el tejado por metro a cada lado de la cumbrera. */
  caidas?: [number, number];
  /** Las paredes de la planta y las de cada hueco. Sin ellas no hay aleros, puertas ni ventanas. */
  fachadas?: Pared[][];
  plantas: number;
  uso: string | null;
}

/** Donde se dibuja un trozo: lo que usan las casas y las piezas de la calle. */
export interface Obra {
  /** Una cara plana y convexa. Cada esquina lleva su sitio y qué punto del dibujo le toca. */
  cara: (color: number, dibujo: number, esquinas: [x: number, y: number, z: number, u?: number, v?: number][], destino?: number[]) => void;
  /** Como `destino`, para lo que no da una sombra que se note. */
  sinSombra: number[];
  /** Las líneas de tinta, de seis en seis números. */
  aristas: number[];
}

const LADO = 512;
const GROSOR_CONTORNO = 0.07;
/** Más lejos, el contorno mide una décima de píxel y solo gasta. */
const ALCANCE_CONTORNO = 700;
const CANTO_ALERO = 0.12;
/** Lo que sobresalen de la pared puertas y ventanas. */
const RELIEVE = 0.04;

/** Las paredes miran hacia fuera, también en los patios: si no, la sombra se calcula al revés y se tapan solas. */
function orientar(anillo: Anillo, patio: boolean): Vector2[] {
  const puntos = anillo.map(([x, z]) => new Vector2(x, z));
  return ShapeUtils.area(puntos) > 0 === patio ? puntos : puntos.reverse();
}

/** Las esquinas de un tejado que sobresale `vuelos[i]` metros de la pared `i`. Son dos donde una pared recta cambia de vuelo. */
function sobresalir(anillo: Vector2[], vuelos: number[]): Vector2[][] {
  const fuera = anillo.map((a, i) => {
    const { x, y } = anillo[(i + 1) % anillo.length].clone().sub(a).normalize();
    return new Vector2(-y, x);
  });
  return anillo.map((punto, i) => {
    const [n, m] = [fuera.at(i - 1)!, fuera[i]];
    const [vn, vm] = [vuelos.at(i - 1)!, vuelos[i]];
    const giro = n.cross(m);
    if (Math.abs(giro) < 0.2) return [punto.clone().addScaledVector(n, vn), punto.clone().addScaledVector(m, vm)];
    const esquina = new Vector2((vn * m.y - vm * n.y) / giro, (vm * n.x - vn * m.x) / giro);
    return [esquina.clampLength(0, 2 * Math.max(vn, vm)).add(punto)];
  });
}

export function levantar(edificios: Edificio[], piezas: Pieza[] = []) {
  const posiciones: number[] = [];
  const normales: number[] = [];
  const colores: number[] = [];
  const dibujos: number[] = [];
  const indices: number[] = [];
  const sinSombra: number[] = [];
  const aristas: number[] = [];
  const tinte = new Color();
  const normal = new Vector3();

  const cara: Obra['cara'] = (color, dibujo, esquinas, destino = indices) => {
    normal.set(0, 0, 0);
    esquinas.forEach(([x, y, z], i) => {
      const [xx, yy, zz] = esquinas[(i + 1) % esquinas.length];
      normal.x += (y - yy) * (z + zz);
      normal.y += (z - zz) * (x + xx);
      normal.z += (x - xx) * (y + yy);
    });
    // Los recortes dejan a veces astillas sin superficie.
    if (normal.length() < 1e-4) return;
    normal.normalize().multiplyScalar(127);
    tinte.set(color).multiplyScalar(255);
    const primera = posiciones.length / 3;
    esquinas.forEach(([x, y, z, u = 0, v = 0], i) => {
      posiciones.push(x, y, z);
      normales.push(normal.x, normal.y, normal.z, 0);
      colores.push(tinte.r, tinte.g, tinte.b, 255);
      dibujos.push(u, v, dibujo);
      if (i > 1) destino.push(primera, primera + i - 1, primera + i);
    });
  };

  for (const { poner } of piezas) poner({ cara, aristas, sinSombra });

  for (const edificio of edificios) {
    const { planta, huecos, base, alto, fachadas, cumbrera: [cx, cz, rumbo] = [0, 0, 0], caidas = [0, 0] } = edificio;
    const estilo = vestir(edificio);
    const { muro, zocalo, altoZocalo, tejado } = estilo;
    const suerte = azar(edificio.id ^ Math.round(planta[0][0] * 100));

    const [cos, sen] = [Math.cos(rumbo), Math.sin(rumbo)];
    /** Metros hasta la cumbrera, negativos a uno de los lados. En estos `Vector2`, la `y` es la Z del mapa. */
    const lejos = (p: Vector2) => (p.y - cz) * cos - (p.x - cx) * sen;
    const caida = (p: Vector2) => caidas[lejos(p) < 0 ? 0 : 1];
    const cima = (p: Vector2) => base + alto - Math.abs(lejos(p)) * caida(p);
    // Con dos caídas iguales y opuestas, el tejado es un solo plano y no hay nada que partir.
    const quebrado = caidas[0] + caidas[1] !== 0;
    const corte = (a: Vector2, b: Vector2) =>
      quebrado && lejos(a) < 0 !== lejos(b) < 0 ? a.clone().lerp(b, lejos(a) / (lejos(a) - lejos(b))) : null;
    const tramos = (a: Vector2, b: Vector2) => {
      const pico = corte(a, b);
      return pico ? [[a, pico], [pico, b]] : [[a, b]];
    };

    const contornos = [orientar(planta, false), ...huecos.map((hueco) => orientar(hueco, true))].map((anillo, n) => {
      const paredes = anillo.map((_, i) => fachadas?.[n][i] ?? null);
      const esquinas = sobresalir(anillo, paredes.map((pared) => (pared ? tejado.vuelo : 0)));
      anillo.forEach((a, i) => {
        const b = anillo[(i + 1) % anillo.length];
        const anterior = anillo.at(i - 1)!;
        const pared = paredes[i];
        const largo = a.distanceTo(b);

        for (const [p, q] of tramos(a, b)) {
          let [bajoP, bajoQ] = [base, base];
          if (pared?.[2] && altoZocalo) {
            [bajoP, bajoQ] = [p, q].map((punto) => {
              const suelo = pared[0] + ((pared[1] - pared[0]) * a.distanceTo(punto)) / largo;
              return Math.min(base + suelo + altoZocalo, cima(punto));
            });
            cara(zocalo, LISO, [[p.x, base, p.y], [q.x, base, q.y], [q.x, bajoQ, q.y], [p.x, bajoP, p.y]]);
          }
          cara(muro, LISO, [[p.x, bajoP, p.y], [q.x, bajoQ, q.y], [q.x, cima(q), q.y], [p.x, cima(p), p.y]]);
        }

        if (pared && largo > 1.5) {
          const rumboPared = b.clone().sub(a).divideScalar(largo);
          const fuera = new Vector2(-rumboPared.y, rumboPared.x).multiplyScalar(RELIEVE);
          const punto = (s: number) => a.clone().addScaledVector(rumboPared, s);
          for (const hueco of abrirHuecos(edificio, estilo, pared, largo, (s) => cima(punto(s)) - base, suerte)) {
            const [p, q] = [-0.5, 0.5].map((lado) => punto(hueco.centro + lado * hueco.ancho).add(fuera));
            const [bajo, arriba] = [base + hueco.abajo, base + hueco.abajo + hueco.alto];
            cara(
              CAL,
              hueco.dibujo,
              [[p.x, bajo, p.y, 0, 1], [q.x, bajo, q.y, 1, 1], [q.x, arriba, q.y, 1, 0], [p.x, arriba, p.y, 0, 0]],
              sinSombra,
            );
          }
        }

        for (const [p, q] of tramos(esquinas[i].at(-1)!, esquinas[(i + 1) % anillo.length][0])) {
          const [y, yy] = [cima(p), cima(q)];
          aristas.push(p.x, y, p.y, q.x, yy, q.y);
          if (pared && tejado.vuelo) {
            cara(
              tejado.color,
              LISO,
              [[p.x, y - CANTO_ALERO, p.y], [q.x, yy - CANTO_ALERO, q.y], [q.x, yy, q.y], [p.x, y, p.y]],
              sinSombra,
            );
          }
        }
        // El Catastro parte paredes rectas en varios tramos: solo hay línea vertical donde de verdad hay esquina.
        const giro = b.clone().sub(a).cross(a.clone().sub(anterior)) / (largo * a.distanceTo(anterior));
        if (Math.abs(giro) > 0.3) aristas.push(a.x, base, a.y, a.x, cima(a), a.y);
      });
      return esquinas.flat();
    });

    const { ancho, alto: altoDibujo } = medidas(tejado.dibujo);
    const triangulos = ShapeUtils.triangulateShape(contornos[0], contornos.slice(1));
    const puntos = contornos.flat();
    for (const triangulo of triangulos) {
      const esquinas = triangulo.reverse().map((i) => puntos[i]);
      const conCorte = esquinas.flatMap((p, i) => [p, corte(p, esquinas[(i + 1) % 3])]).filter((p) => p !== null);
      // Los puntos del corte están en los dos lados.
      for (const lado of quebrado ? [-1, 1] : [0]) {
        const trozo = conCorte.filter((p) => lejos(p) * lado > -1e-6);
        cara(
          tejado.color,
          tejado.dibujo,
          trozo.map((p) => {
            const u = (p.x - cx) * cos + (p.y - cz) * sen;
            const v = Math.abs(lejos(p)) * Math.hypot(1, caida(p)) * Math.sign(caida(p));
            return [p.x, cima(p), p.y, u / ancho, v / altoDibujo];
          }),
        );
      }
    }

    // La cumbrera entra y sale del contorno: sus cortes, en orden, van de dos en dos.
    const cortes = contornos
      .flatMap((contorno) => contorno.map((p, i) => corte(p, contorno[(i + 1) % contorno.length])))
      .filter((p) => p !== null)
      .sort((p, q) => (p.x - q.x) * cos + (p.y - q.y) * sen);
    for (let i = 1; i < cortes.length; i += 2) {
      const [p, q] = [cortes[i - 1], cortes[i]];
      aristas.push(p.x, base + alto, p.y, q.x, base + alto, q.y);
    }
  }

  const geometria = new BufferGeometry();
  geometria.setAttribute('position', new Float32BufferAttribute(posiciones, 3));
  geometria.setAttribute('normal', new Int8BufferAttribute(normales, 4, true));
  geometria.setAttribute('color', new Uint8BufferAttribute(colores, 4, true));
  geometria.setAttribute('dibujo', new Float32BufferAttribute(dibujos, 3));
  geometria.setIndex(indices.concat(sinSombra));
  return { geometria, aristas, conSombra: indices.length };
}

let pintados: { value: DataArrayTexture } | undefined;

export function materialConDibujos(tonos?: DataTexture): Material {
  const material = colorear(CAL, tonos);
  material.vertexColors = true;
  // Ocupan mucho: casas y monumentos comparten los mismos.
  const uDibujos = (pintados ??= { value: crearDibujos() });
  material.onBeforeCompile = (programa) => {
    programa.uniforms.uDibujos = uDibujos;
    programa.vertexShader = programa.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 dibujo;\nvarying vec3 vDibujo;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vDibujo = dibujo;
        // A lo lejos no hay precisión para distinguir una ventana de su pared: se le da un empujón hacia la cámara.
        float empujon = step(${CHAPA}.5, dibujo.z) * 4e-7 * gl_Position.w;
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z += empujon;
        #else
          gl_Position.z -= 2.0 * empujon;
        #endif`,
      );
    programa.fragmentShader = programa.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDibujo;\nuniform sampler2DArray uDibujos;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= texture(uDibujos, vDibujo).rgb;');
  };
  return material;
}

export function contornear(lineas: LineSegmentsGeometry, tinta: LineMaterial): LineSegments2 {
  // Solo la cara que mira a la cámara: los remates de las puntas no se ven y son dos de cada tres triángulos.
  lineas.setIndex([2, 4, 3, 4, 5, 3]);
  return new LineSegments2(lineas, tinta);
}

export function crearEdificios(edificios: Edificio[], piezas: Pieza[]): Group {
  const material = materialConDibujos();
  const tinta = new LineMaterial({ color: TINTA, worldUnits: true, linewidth: GROSOR_CONTORNO });
  // A toda la línea le pone la profundidad de sus puntas: el bordillo que pasa junto a la cámara se hundiría en la acera.
  // shortcut: busca el texto exacto de three 0.188; al actualizarlo, mirar que el bordillo siga entero a los pies.
  tinta.vertexShader = tinta.vertexShader.replace('if ( clip.w > 0.0 ) clip.z = clipPose.z * clip.w;', '');
  const trozo = (x: number, z: number) => `${Math.floor(x / LADO)} ${Math.floor(z / LADO)}`;
  const casas = Map.groupBy(edificios, ({ planta: [[x, z]] }) => trozo(x, z));
  const calles = Map.groupBy(piezas, ({ x, z }) => trozo(x, z));
  const grupo = new Group();
  completarPuertas(edificios);
  for (const sitio of new Set([...casas.keys(), ...calles.keys()])) {
    const { geometria, aristas, conSombra } = levantar(casas.get(sitio) ?? [], calles.get(sitio));
    const malla = new Mesh(geometria, material);
    malla.castShadow = malla.receiveShadow = true;
    // Ventanas y cantos van al final: pegados a la pared o al tejado, su sombra no se ve y dibujarla cuesta.
    malla.onBeforeShadow = () => geometria.setDrawRange(0, conSombra);
    malla.onAfterShadow = () => geometria.setDrawRange(0, Infinity);
    geometria.computeBoundingSphere();
    const contorno = contornear(new LineSegmentsGeometry().setPositions(aristas), tinta);
    // LOD mide la distancia desde su posición: se pone en el centro del trozo y el contorno se devuelve a su sitio.
    const cercania = new LOD().addLevel(contorno).addLevel(new Object3D(), ALCANCE_CONTORNO);
    cercania.position.copy(geometria.boundingSphere!.center);
    contorno.position.copy(cercania.position).negate();
    grupo.add(malla, cercania);
  }
  return grupo;
}
