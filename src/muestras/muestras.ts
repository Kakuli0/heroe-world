/**
 * @author Alonso Coronado Alcalde
 *
 * Paso 1.4: la misma escena en cómic (tecla 1) y en maqueta (tecla 2). De usar y tirar: se borra al elegir.
 */
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  RedFormat,
  SRGBColorSpace,
  ShapeUtils,
  Vector2,
  Vector4,
  type Group,
  type Material,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { ALTURA_OJOS, type CamaraLibre } from '../mapa/camara-libre';
import { DIRECCION_MAPAS, type Relieve } from '../mapa/relieve';

interface Pieza {
  contorno: [x: number, y: number, z: number][];
  base: number;
  plantas: number;
}

interface Muestra {
  centro: [number, number];
  lado: number;
  casas: Pieza[];
  castillo: Pieza[];
  olivos: [number, number, number][];
  campo: { uso: string; contorno: [number, number][] }[];
  vias: { tierra: boolean; ancho: number; puntos: [number, number][] }[];
  agua: [number, number][][];
  ojo: [number, number];
  rumbo: number;
}

interface Estilo {
  nombre: string;
  cielo: number;
  sol: [color: number, fuerza: number];
  ambiente: [cielo: number, suelo: number, fuerza: number];
  sombraSuave: number;
  contornos: boolean;
  material: (color: number) => MeshToonMaterial | MeshStandardMaterial;
  cal: number;
  hueco: string;
  granito: string;
  teja: number;
  piedra: number;
  olivo: number;
  calle: string;
  tierra: string;
  agua: string;
  labor: string;
  usos: Record<string, string>;
}

const dosTonos = new DataTexture(new Uint8Array([120, 255]), 2, 1, RedFormat);
dosTonos.needsUpdate = true;

// Las lomas son tan suaves que con dos tonos no se ven: el campo lleva cuatro, repartidos alrededor de la luz que recibe el llano.
const tonosCampo = new DataTexture(
  Uint8Array.from({ length: 256 }, (_, i) => {
    const luz = (i / 255) * 2 - 1;
    return luz < 0.41 ? 140 : luz < 0.485 ? 178 : luz < 0.56 ? 215 : 255;
  }),
  256,
  1,
  RedFormat,
);
tonosCampo.needsUpdate = true;

const ESTILOS: Estilo[] = [
  {
    nombre: 'Cómic',
    cielo: 0x7cc7f2,
    sol: [0xffffff, 2.6],
    ambiente: [0xffffff, 0xffffff, 1.1],
    sombraSuave: 0.5,
    contornos: true,
    material: (color) => new MeshToonMaterial({ color, gradientMap: dosTonos, side: DoubleSide }),
    cal: 0xffffff,
    hueco: '#3b4a63',
    granito: '#9a9aa6',
    teja: 0xe0683a,
    piedra: 0xb9b2a6,
    olivo: 0x6f9a4a,
    calle: '#b9b4b0',
    tierra: '#dcb878',
    agua: '#3f9fe0',
    labor: '#dcc283',
    usos: { OV: '#cbb06c', VO: '#cbb06c', OF: '#cbb06c', PS: '#b9bf72', PR: '#a6b868', PA: '#a6b868', FO: '#79a850', ZU: '#d9cbb2', ED: '#d9cbb2', IM: '#d8c49a', CA: '#c4bcb0', AG: '#9dbb62' },
  },
  {
    nombre: 'Maqueta',
    cielo: 0xe9dfcf,
    sol: [0xffdfb0, 3.4],
    ambiente: [0xdfe6f2, 0xb89a78, 1.5],
    sombraSuave: 5,
    contornos: false,
    material: (color) => new MeshStandardMaterial({ color, roughness: 0.95, side: DoubleSide }),
    cal: 0xf3ebdd,
    hueco: '#8a705a',
    granito: '#c9bda9',
    teja: 0xc27a55,
    piedra: 0xc2b49b,
    olivo: 0x8c9a6c,
    calle: '#cbbfae',
    tierra: '#d6c09a',
    agua: '#8fb4bd',
    labor: '#dcc48f',
    usos: { OV: '#cbb98a', VO: '#cbb98a', OF: '#cbb98a', PS: '#c0bd86', PR: '#b4b780', PA: '#b4b780', FO: '#98a573', ZU: '#d8cab4', ED: '#d8cab4', IM: '#d3c2a0', CA: '#c9bda9', AG: '#a9b388' },
  },
];

/** Paredes, tejado y aristas de muchas piezas en una sola geometría cada cosa. */
function levantar(piezas: Pieza[]) {
  const muros: number[] = [];
  const fachada: number[] = [];
  const tejado: number[] = [];
  const aristas: number[] = [];
  for (const { contorno, base, plantas } of piezas) {
    // Las caras tienen que mirar hacia fuera: si no, la sombra se calcula al revés y se tapan solas.
    if (ShapeUtils.area(contorno.map(([x, , z]) => new Vector2(x, z))) > 0) contorno.reverse();
    contorno.forEach(([x0, y0, z0], i) => {
      const [x1, y1, z1] = contorno[(i + 1) % contorno.length];
      const largo = Math.hypot(x1 - x0, z1 - z0);
      const huecos = Math.max(Math.round(largo / 3), 1);
      const pisos = largo > 2.2 ? plantas : 0;
      muros.push(x0, base, z0, x1, base, z1, x1, y1, z1, x0, base, z0, x1, y1, z1, x0, y0, z0);
      const [a, b] = [(y0 - base) / 3, (y1 - base) / 3];
      for (const [u, v] of [[0, 0], [huecos, 0], [huecos, b], [0, 0], [huecos, b], [0, a]]) fachada.push(u, v, pisos);
      aristas.push(x0, y0, z0, x1, y1, z1, x0, base, z0, x0, y0, z0);
    });
    const plano = contorno.map(([x, , z]) => new Vector2(x, z));
    for (const triangulo of ShapeUtils.triangulateShape(plano, [])) for (const i of triangulo.reverse()) tejado.push(...contorno[i]);
  }
  const geometria = (posiciones: number[]): BufferGeometry => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(posiciones), 3));
    g.computeVertexNormals();
    return g;
  };
  const paredes = geometria(muros);
  paredes.setAttribute('fachada', new BufferAttribute(new Float32Array(fachada), 3));
  return { paredes, tejado: geometria(tejado), aristas: new LineSegmentsGeometry().setPositions(aristas) };
}

/** Puertas, ventanas y zócalo inventados, pintados sobre la pared. */
function conHuecos<M extends Material>(material: M, { hueco, granito }: Estilo): M {
  material.onBeforeCompile = (programa) => {
    programa.uniforms.uHueco = { value: new Color(hueco) };
    programa.uniforms.uGranito = { value: new Color(granito) };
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

/** El campo y las calles, pintados en un lienzo que se extiende sobre el terreno. */
function pintarSuelo(muestra: Muestra, estilo: Estilo): CanvasTexture {
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 4096;
  const c = lienzo.getContext('2d')!;
  const escala = lienzo.width / muestra.lado;
  c.scale(escala, escala);
  c.translate(muestra.lado / 2 - muestra.centro[0], muestra.lado / 2 - muestra.centro[1]);
  c.lineCap = c.lineJoin = 'round';
  const trazar = (puntos: [number, number][]): void => {
    c.beginPath();
    for (const [x, z] of puntos) c.lineTo(x, z);
  };

  c.fillStyle = estilo.labor;
  c.fillRect(muestra.centro[0] - muestra.lado, muestra.centro[1] - muestra.lado, 2 * muestra.lado, 2 * muestra.lado);
  for (const { uso, contorno } of muestra.campo) {
    trazar(contorno);
    c.closePath();
    c.fillStyle = estilo.usos[uso] ?? estilo.labor;
    c.fill();
    if (estilo.contornos && uso !== 'ZU') {
      c.strokeStyle = 'rgb(60 50 30 / 0.35)';
      c.lineWidth = 0.5;
      c.stroke();
    }
  }
  for (const puntos of muestra.agua) {
    trazar(puntos);
    c.strokeStyle = estilo.agua;
    c.lineWidth = 4;
    c.stroke();
  }
  for (const { tierra, ancho, puntos } of muestra.vias) {
    trazar(puntos);
    c.strokeStyle = tierra ? estilo.tierra : estilo.calle;
    c.lineWidth = ancho;
    c.stroke();
  }
  const textura = new CanvasTexture(lienzo);
  textura.colorSpace = SRGBColorSpace;
  textura.anisotropy = 8;
  return textura;
}

function crearSuelo(muestra: Muestra, estilo: Estilo): Material {
  const material = estilo.material(new Color(estilo.labor).getHex());
  if (material instanceof MeshToonMaterial) material.gradientMap = tonosCampo;
  material.onBeforeCompile = (programa) => {
    programa.uniforms.uSuelo = { value: pintarSuelo(muestra, estilo) };
    programa.uniforms.uZona = { value: new Vector4(...muestra.centro, muestra.lado, 0) };
    programa.vertexShader = programa.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlano;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlano = (modelMatrix * vec4(position, 1.0)).xz;');
    programa.fragmentShader = programa.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlano;\nuniform sampler2D uSuelo;\nuniform vec4 uZona;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 enLienzo = (vPlano - uZona.xy) / uZona.z + 0.5;
        vec3 pintado = texture2D(uSuelo, vec2(enLienzo.x, 1.0 - enLienzo.y)).rgb;
        if (max(abs(enLienzo.x - 0.5), abs(enLienzo.y - 0.5)) < 0.499) diffuseColor.rgb = pintado;`,
      );
  };
  return material;
}

export async function crearMuestras(
  escena: Scene,
  terreno: Group,
  relieve: Relieve,
  camara: PerspectiveCamera,
  libre: CamaraLibre,
): Promise<() => string> {
  const respuesta = await fetch(`${DIRECCION_MAPAS}${relieve.mapa.id}/muestra.json`);
  const muestra = (await respuesta.json()) as Muestra;

  let actual = 0;
  const casas = levantar(muestra.casas);
  const castillo = levantar(muestra.castillo);
  const muros = new Mesh(casas.paredes);
  const tejados = new Mesh(casas.tejado);
  const torres = new Mesh(castillo.paredes);
  const almenas = new Mesh(castillo.tejado);
  const tinta = 0x2a2433;
  const contornos = [
    new LineSegments2(casas.aristas, new LineMaterial({ color: tinta, worldUnits: true, linewidth: 0.07 })),
    new LineSegments2(castillo.aristas, new LineMaterial({ color: tinta, worldUnits: true, linewidth: 0.7 })),
  ];

  const copa = new IcosahedronGeometry(1.9, 1);
  const olivos = new InstancedMesh(copa, undefined, muestra.olivos.length);
  const bordeOlivos = new InstancedMesh(copa, new MeshBasicMaterial({ color: tinta, side: BackSide }), muestra.olivos.length);
  muestra.olivos.forEach(([x, y, z], i) => {
    olivos.setMatrixAt(i, new Matrix4().makeTranslation(x, y + 1.6, z));
    bordeOlivos.setMatrixAt(i, new Matrix4().makeScale(1.08, 1.08, 1.08).setPosition(x, y + 1.6, z));
  });

  const sol = new DirectionalLight();
  sol.castShadow = true;
  sol.shadow.mapSize.set(4096, 4096);
  // A pie se reparte la misma sombra en menos metros: así sale nítida de cerca.
  function moverSombra(): void {
    const medio = libre.volando ? 450 : 70;
    const x = Math.round((camara.position.x + (libre.volando ? 150 : 0)) / 4) * 4;
    const z = Math.round((camara.position.z - (libre.volando ? 300 : 30)) / 4) * 4;
    const y = relieve.altura(MathUtils.clamp(x, -relieve.radio, relieve.radio), MathUtils.clamp(z, -relieve.radio, relieve.radio)) || 0;
    sol.target.position.set(x, y, z);
    sol.position.set(x - 600, y + 450, z + 400);
    sol.shadow.radius = libre.volando ? 1 : ESTILOS[actual].sombraSuave;
    sol.shadow.normalBias = libre.volando ? 0.5 : 0.12;
    if (sol.shadow.camera.right === medio) return;
    Object.assign(sol.shadow.camera, { left: -medio, right: medio, top: medio, bottom: -medio, near: 100, far: 1600 });
    sol.shadow.camera.updateProjectionMatrix();
  }
  const ambiente = new HemisphereLight();

  for (const objeto of [muros, tejados, torres, almenas, olivos]) objeto.castShadow = objeto.receiveShadow = true;
  for (const trozo of terreno.children) trozo.receiveShadow = true;
  escena.add(muros, tejados, torres, almenas, olivos, bordeOlivos, ...contornos, sol, sol.target, ambiente);

  const materiales = ESTILOS.map((estilo) => ({
    muros: conHuecos(estilo.material(estilo.cal), estilo),
    tejados: estilo.material(estilo.teja),
    piedra: estilo.material(estilo.piedra),
    olivo: estilo.material(estilo.olivo),
    suelo: crearSuelo(muestra, estilo),
  }));

  function aplicar(numero: number): void {
    actual = numero;
    const estilo = ESTILOS[numero];
    const material = materiales[numero];
    muros.material = material.muros;
    tejados.material = material.tejados;
    torres.material = almenas.material = material.piedra;
    olivos.material = material.olivo;
    for (const trozo of terreno.children as Mesh[]) trozo.material = material.suelo;
    for (const objeto of [bordeOlivos, ...contornos]) objeto.visible = estilo.contornos;
    escena.background = new Color(estilo.cielo);
    escena.fog = new Fog(estilo.cielo, 1_000, 10_000);
    sol.color.set(estilo.sol[0]);
    sol.intensity = estilo.sol[1];
    ambiente.color.set(estilo.ambiente[0]);
    ambiente.groundColor.set(estilo.ambiente[1]);
    ambiente.intensity = estilo.ambiente[2];
  }

  let desdeElAire = false;
  function colocar(): void {
    const rumbo = MathUtils.degToRad(muestra.rumbo);
    const atras = desdeElAire ? 150 : 0;
    const x = muestra.ojo[0] - Math.sin(rumbo) * atras;
    const z = muestra.ojo[1] + Math.cos(rumbo) * atras;
    camara.position.set(x, relieve.altura(x, z) + (desdeElAire ? 75 : ALTURA_OJOS), z);
    camara.rotation.set(desdeElAire ? -0.28 : 0.04, -rumbo, 0, 'YXZ');
    libre.volando = desdeElAire;
  }

  addEventListener('keydown', (evento) => {
    if (evento.code === 'Digit1' || evento.code === 'Numpad1') aplicar(0);
    if (evento.code === 'Digit2' || evento.code === 'Numpad2') aplicar(1);
    if (evento.code === 'KeyV') {
      desdeElAire = !desdeElAire;
      colocar();
    }
  });
  aplicar(0);
  colocar();
  return () => {
    moverSombra();
    return `${ESTILOS[actual].nombre} · 1: cómic · 2: maqueta · V: ver desde la calle o desde el aire`;
  };
}
