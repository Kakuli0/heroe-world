/**
 * @author Alonso Coronado Alcalde
 *
 * Árboles y matas. De lejos cada uno es un punto con su copa, su tronco, su contorno y su sombra, sin un solo triángulo; los que
 * están junto a la cámara se cambian por un modelo.
 */
import {
  BackSide,
  BufferGeometry,
  Color,
  CustomBlending,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OneFactor,
  Points,
  Quaternion,
  Vector2,
  Vector3,
  ZeroFactor,
  type IUniform,
  type Material,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MADERA, TINTA, colorear } from './estilo';

/** `y` es el suelo; `radio`, el de la copa. */
export type Arbol = [x: number, y: number, z: number, alto: number, radio: number, especie: number];

/** En el orden de docs/MAPA.md. `tronco` es la parte del alto que queda sin copa; la copa de las matas empieza bajo tierra. */
export const ESPECIES = [
  { color: new Color(0x6f9a4a), tronco: 0.1 }, // olivo
  { color: new Color(0x4d7a3c), tronco: 0.15 }, // encina
  { color: new Color(0x86ab4b), tronco: 0.15 }, // frutal
  { color: new Color(0x5b9850), tronco: 0.35 }, // de calle
  { color: new Color(0x7aa34e), tronco: 0.15 }, // de ribera
  { color: new Color(0x98a650), tronco: -0.4 }, // mata
  { color: new Color(0x7f9c55), tronco: 0.6 }, // palmera
];
const PALMERA = 6;

/** Más lejos, un círculo con su tronco hace el papel. Las palmeras, que son pocas, se distinguen desde más lejos. */
const CERCA = { copa: 60, palmera: 250 };
/** Lo que se mueve la cámara antes de volver a mirar qué árboles tiene al lado. */
const PASO = 5;
/** Metros de tinta alrededor de una copa. De cerca, los mismos que en las casas: más quedarían toscos. */
const CONTORNO = { lejos: 0.15, cerca: 0.07 };

/** El modelo mide 1 de alto y 1 de radio, y su copa empieza aquí. Al que tiene menos tronco, el resto le queda bajo tierra. */
const INICIO_COPA = 0.4;
/** Las que forman la copa. Todas tapan su centro. */
const BOLAS: [centro: Vector3, radio: number][] = [
  [new Vector3(0, 0, 0), 0.8],
  [new Vector3(0.42, -0.2, 0.16), 0.55],
  [new Vector3(-0.1, -0.12, -0.45), 0.55],
  [new Vector3(-0.36, -0.22, 0.28), 0.52],
  [new Vector3(0.06, 0.4, 0.04), 0.6],
];
const HOJAS = 20;

function pintar(geometria: BufferGeometry, { r, g, b }: Color): BufferGeometry {
  const colores = Array.from({ length: geometria.attributes.position.count }, () => [r, g, b]);
  return geometria.setAttribute('color', new Float32BufferAttribute(colores.flat(), 3));
}

function modelarArbol(): BufferGeometry {
  const tronco = new CylinderGeometry(0.08, 0.12, 0.6, 6, 1, true).translate(0, 0.3, 0).toNonIndexed();
  const copa = new IcosahedronGeometry(1, 3);
  const sitio = copa.attributes.position;
  const punto = new Vector3();
  // Cada punto se aleja del centro hasta salir de la última bola. Se sombrea como si fuera lisa: con bultos, la luz sale a rayas.
  for (let v = 0; v < sitio.count; v++) {
    punto.fromBufferAttribute(sitio, v);
    const salidas = BOLAS.map(([centro, radio]) => {
      const avance = punto.dot(centro);
      return avance + Math.sqrt(avance ** 2 - centro.lengthSq() + radio ** 2);
    });
    punto.setLength(Math.max(...salidas));
    sitio.setXYZ(v, punto.x, punto.y, punto.z);
  }
  copa.scale(1, (1 - INICIO_COPA) / 2, 1).translate(0, (1 + INICIO_COPA) / 2, 0);
  // El color de cada ejemplar tiñe también su tronco: se le quita de antemano para que salga marrón.
  const { r, g, b } = ESPECIES[0].color;
  const madera = new Color(MADERA);
  return mergeGeometries([pintar(tronco, madera.setRGB(madera.r / r, madera.g / g, madera.b / b)), pintar(copa, new Color(1, 1, 1))]);
}

/** Con las hojas en el origen y una copa de radio 1. El tronco mide de sobra: lo que no hace falta queda bajo tierra. */
function modelarPalmera(): BufferGeometry {
  const tornear = (perfil: [ancho: number, largo: number][], lados: number): LatheGeometry =>
    new LatheGeometry(perfil.map(([ancho, largo]) => new Vector2(ancho, largo)), lados);
  const hojas = Array.from({ length: HOJAS }, (_, i) => {
    const hoja = tornear([[0.02, 0], [0.09, 0.35], [0.1, 0.75], [0, 1.15]], 3);
    const sitio = hoja.attributes.position;
    // La primera sale casi vertical y la última tumbada; todas se doblan igual por su peso.
    const salida = 1.35 - (1.5 * i) / HOJAS;
    const doblez = 1.5;
    for (let v = 0; v < sitio.count; v++) {
      const largo = sitio.getY(v);
      const grueso = -0.4 * sitio.getX(v);
      const rumbo = salida - doblez * largo;
      sitio.setX(v, (Math.sin(salida) - Math.sin(rumbo)) / doblez - Math.sin(rumbo) * grueso);
      sitio.setY(v, (Math.cos(rumbo) - Math.cos(salida)) / doblez + Math.cos(rumbo) * grueso);
    }
    hoja.computeVertexNormals();
    // Con el ángulo áureo no se tapan unas a otras.
    return hoja.rotateY(i * 2.4);
  });
  const tronco = tornear([[0.13, -6], [0.11, -0.6], [0.17, -0.2], [0, 0.05]], 6);
  return mergeGeometries([pintar(tronco, new Color(MADERA)), pintar(mergeGeometries(hojas), ESPECIES[PALMERA].color)]);
}

/** Los ejemplares de un modelo y sus contornos, que comparten sitio. */
function plantar(modelo: BufferGeometry, material: Material, cuantos: number): [modelos: InstancedMesh, contornos: InstancedMesh] {
  const modelos = new InstancedMesh(modelo, material, cuantos);
  modelos.castShadow = modelos.receiveShadow = true;
  const tinta = new MeshBasicMaterial({ color: TINTA, side: BackSide });
  tinta.onBeforeCompile = (programa) => {
    programa.vertexShader = programa.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 escala = vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
      vec3 transformed = position + normalize(normal / escala) * ${CONTORNO.cerca} / escala;`,
    );
  };
  const contornos = new InstancedMesh(modelo, tinta, cuantos);
  contornos.instanceMatrix = modelos.instanceMatrix;
  modelos.frustumCulled = contornos.frustumCulled = false;
  return [modelos, contornos];
}

/** Da a cada punto el tamaño y la forma que tiene su árbol desde donde se mira. */
function dibujarPuntos(
  programa: WebGLProgramParametersWithUniforms,
  uniformes: { uMitad: IUniform<number>; uCentro: IUniform<Vector3> },
): void {
  Object.assign(programa.uniforms, uniformes);
  const pasar = 'varying vec2 vCopa;\nvarying float vPie, vLado;';
  programa.vertexShader = programa.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec4 copa;\nuniform float uMitad;\nuniform vec3 uCentro;\n${pasar}`)
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      // Cuanto más desde arriba se mira, más redonda se ve la copa y menos tronco asoma. La cámara del sol no tiene perspectiva.
      vec3 mirada = projectionMatrix[3][3] == 1.0 ? vec3(0.0, 0.0, -1.0) : normalize(mvPosition.xyz);
      float picado = dot(mirada, viewMatrix[1].xyz);
      float deLado = sqrt(1.0 - picado * picado);
      vCopa = vec2(copa.x, length(copa.xy * vec2(picado, deLado)));
      vPie = copa.z * deLado;
      vLado = max(max(vCopa.x, vCopa.y) + ${CONTORNO.lejos}, vPie);
      gl_PointSize = 2.0 * vLado * uMitad * projectionMatrix[1][1] / gl_Position.w;
      // Los que tienen modelo se sacan de la pantalla.
      if (distance(position, uCentro) < copa.w) gl_Position = vec4(9.0, 9.0, 9.0, 1.0);`,
    );
  programa.fragmentShader = programa.fragmentShader.replace('#include <common>', `#include <common>\n${pasar}`).replace(
    '#include <alphatest_fragment>',
    `vec2 sitio = (gl_PointCoord * 2.0 - 1.0) * vLado;
    float filo = length(sitio / (vCopa + ${CONTORNO.lejos}));
    float corteza = abs(sitio.x) - 0.1 * vCopa.x;
    diffuseColor.a = 1.0 - smoothstep(1.0 - fwidth(filo), 1.0, filo);
    if (sitio.y > 0.0 && sitio.y < vPie) {
      diffuseColor.a = max(diffuseColor.a, 1.0 - smoothstep(${CONTORNO.lejos} - fwidth(corteza), ${CONTORNO.lejos}, corteza));
    }
    if (diffuseColor.a == 0.0) discard;`,
  );
}

export function crearArboles(arboles: Arbol[]): { grupo: Group; actualizar: (camara: Vector3) => void } {
  // De cada uno: radio, medio alto y altura del centro de su copa, y a qué distancia se cambia por un modelo.
  const copas = arboles.map(([, , , alto, radio, especie]) => {
    const palmera = especie === PALMERA;
    // Los altos y finos son cipreses y chopos: echan ramas casi desde el suelo. Y los más anchos que altos, arbustos.
    const tronco = alto > 4 * radio && !palmera ? 0.1 : ESPECIES[especie].tronco;
    const medio = Math.max((alto * (1 - tronco)) / 2, radio / 2);
    // Los grandes cambian más lejos, para que no se note el salto.
    return [radio, medio, alto - medio, palmera ? CERCA.palmera : Math.max(CERCA.copa, 12 * alto)];
  });
  const puntos = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(arboles.flatMap(([x, y, z], i) => [x, y + copas[i][2], z]), 3))
    .setAttribute('copa', new Float32BufferAttribute(copas.flat(), 4))
    .setAttribute('color', new Float32BufferAttribute(arboles.flatMap(([, , , , , especie]) => ESPECIES[especie].color.toArray()), 3));

  const uniformes = { uMitad: { value: 0 }, uCentro: { value: new Vector3(Infinity) } };
  const centro = uniformes.uCentro.value;
  const material = colorear(0xffffff);
  material.vertexColors = true;
  // Suaviza el borde del círculo como el de los triángulos.
  material.alphaToCoverage = true;
  // Y lo hace sin tocar la opacidad del lienzo: si bajara, alrededor de cada copa se vería el fondo de la página.
  material.setValues({
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: ZeroFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
  material.onBeforeCompile = (programa) => {
    dibujarPuntos(programa, uniformes);
    programa.vertexShader = programa.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      // Todo el árbol está a la sombra si lo está su punta.
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(position + vec3(0.0, copa.y, 0.0), 1.0);');
    programa.fragmentShader = programa.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        `bool esTronco = filo > 1.0;
        vec2 dentro = sitio / vCopa;
        float borde = esTronco ? corteza : length(dentro) - 1.0;
        vec3 normal = esTronco ? vec3(0.0, 0.0, 1.0) : vec3(dentro.x, -dentro.y, sqrt(max(1.0 - dot(dentro, dentro), 0.0)));
        if (esTronco) diffuseColor.rgb = vec3(${new Color(MADERA).toArray()});`,
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight = mix(outgoingLight, vec3(${new Color(TINTA).toArray()}), smoothstep(-0.5 * fwidth(borde), 0.5 * fwidth(borde), borde));
        #include <opaque_fragment>`,
      );
  };
  const lejanos = new Points(puntos, material);
  lejanos.customDepthMaterial = new MeshDepthMaterial();
  lejanos.customDepthMaterial.onBeforeCompile = (programa) => dibujarPuntos(programa, uniformes);
  lejanos.castShadow = lejanos.receiveShadow = true;
  lejanos.onBeforeRender = lejanos.onBeforeShadow = (pintor: WebGLRenderer) => {
    uniformes.uMitad.value = (pintor.getRenderTarget() ?? pintor.domElement).height / 2;
  };

  const materialPalmera = colorear(0xffffff);
  const materialArbol = colorear(0xffffff);
  materialPalmera.vertexColors = materialArbol.vertexColors = true;
  // Como de lejos: el árbol entero está al sol o a la sombra. Si se la hiciera a sí mismo, saldría a rayas.
  materialArbol.onBeforeCompile = (programa) => {
    programa.vertexShader = programa.vertexShader.replace(
      '#include <worldpos_vertex>',
      'vec4 worldPosition = instanceMatrix * vec4(0.0, 1.0, 0.0, 1.0) + vec4(0.0, 0.6, 0.0, 0.0);',
    );
  };
  const arboleda = plantar(modelarArbol(), materialArbol, arboles.length);
  const palmeral = plantar(modelarPalmera(), materialPalmera, arboles.filter(([, , , , , especie]) => especie === PALMERA).length);

  const punto = new Vector3();
  const matriz = new Matrix4();
  function actualizar(camara: Vector3): void {
    if (centro.distanceTo(camara) < PASO) return;
    centro.copy(camara);
    for (const malla of [...arboleda, ...palmeral]) malla.count = 0;
    arboles.forEach(([x, y, z, alto, radio, especie], i) => {
      if (punto.fromBufferAttribute(puntos.attributes.position, i).distanceTo(camara) >= copas[i][3]) return;
      const palmera = especie === PALMERA;
      const [modelos, contornos] = palmera ? palmeral : arboleda;
      const escala = palmera ? radio : (2 * copas[i][1]) / (1 - INICIO_COPA);
      punto.set(x, y + alto - escala * (palmera ? 0.45 : 1), z);
      // Cada uno mira hacia un lado, para que no se note que son iguales.
      matriz.compose(punto, new Quaternion().setFromEuler(new Euler(0, i, 0)), new Vector3(radio, escala, radio));
      modelos.setMatrixAt(modelos.count, matriz);
      if (!palmera) modelos.setColorAt(modelos.count, ESPECIES[especie].color);
      contornos.count = ++modelos.count;
    });
    for (const { count, instanceMatrix, instanceColor } of [arboleda[0], palmeral[0]]) {
      for (const atributo of [instanceMatrix, instanceColor]) {
        // Con cero, WebGL entendería que se quiere subir entero.
        if (!atributo || !count) continue;
        atributo.addUpdateRange(0, count * atributo.itemSize);
        atributo.needsUpdate = true;
      }
    }
  }

  const grupo = new Group();
  grupo.add(lejanos, ...arboleda, ...palmeral);
  return { grupo, actualizar };
}
