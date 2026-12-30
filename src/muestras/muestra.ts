/**
 * @author Alonso Coronado Alcalde
 *
 * Provisional: el campo y las calles de un kilómetro (hasta el paso 1.6), el castillo como bloque (hasta el 2.2) y la luz.
 */
import {
  BackSide,
  CanvasTexture,
  Color,
  DataTexture,
  DirectionalLight,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  RedFormat,
  SRGBColorSpace,
  Vector4,
  type Group,
  type Material,
  type Mesh,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { ALTURA_OJOS, type CamaraLibre } from '../mapa/camara-libre';
import { crearEdificios, type Edificio } from '../mapa/edificios';
import { PIEDRA, TINTA, colorear } from '../mapa/estilo';
import { pedir, type Relieve } from '../mapa/relieve';

interface Muestra {
  centro: [number, number];
  lado: number;
  castillo: Edificio[];
  olivos: [number, number, number][];
  campo: { uso: string; contorno: [number, number][] }[];
  vias: { tierra: boolean; ancho: number; puntos: [number, number][] }[];
  agua: [number, number][][];
  ojo: [number, number];
  rumbo: number;
}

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

const CIELO = 0x7cc7f2;
const OLIVO = 0x6f9a4a;
const CALLE = '#b9b4b0';
const TIERRA = '#dcb878';
const AGUA = '#3f9fe0';
const LABOR = '#dcc283';
/** Por código de uso del SIGPAC; lo que no esté aquí se pinta como tierra de labor. */
const USOS: Record<string, string> = {
  OV: '#cbb06c',
  VO: '#cbb06c',
  OF: '#cbb06c',
  PS: '#b9bf72',
  PR: '#a6b868',
  PA: '#a6b868',
  FO: '#79a850',
  ZU: '#d9cbb2',
  ED: '#d9cbb2',
  IM: '#d8c49a',
  CA: '#c4bcb0',
  AG: '#9dbb62',
};

/** El campo y las calles, pintados en un lienzo que se extiende sobre el terreno. */
function pintarSuelo(muestra: Muestra): CanvasTexture {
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

  c.fillStyle = LABOR;
  c.fillRect(muestra.centro[0] - muestra.lado, muestra.centro[1] - muestra.lado, 2 * muestra.lado, 2 * muestra.lado);
  for (const { uso, contorno } of muestra.campo) {
    trazar(contorno);
    c.closePath();
    c.fillStyle = USOS[uso] ?? LABOR;
    c.fill();
    if (uso !== 'ZU') {
      c.strokeStyle = 'rgb(60 50 30 / 0.35)';
      c.lineWidth = 0.5;
      c.stroke();
    }
  }
  for (const puntos of muestra.agua) {
    trazar(puntos);
    c.strokeStyle = AGUA;
    c.lineWidth = 4;
    c.stroke();
  }
  for (const { tierra, ancho, puntos } of muestra.vias) {
    trazar(puntos);
    c.strokeStyle = tierra ? TIERRA : CALLE;
    c.lineWidth = ancho;
    c.stroke();
  }
  const textura = new CanvasTexture(lienzo);
  textura.colorSpace = SRGBColorSpace;
  textura.anisotropy = 8;
  return textura;
}

function crearSuelo(muestra: Muestra): Material {
  const material = colorear(LABOR, tonosCampo);
  material.onBeforeCompile = (programa) => {
    programa.uniforms.uSuelo = { value: pintarSuelo(muestra) };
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

export async function crearMuestra(
  escena: Scene,
  terreno: Group,
  relieve: Relieve,
  camara: PerspectiveCamera,
  libre: CamaraLibre,
): Promise<() => void> {
  const muestra = (await (await pedir(`${relieve.mapa.id}/muestra.json`)).json()) as Muestra;

  const copa = new IcosahedronGeometry(1.9, 1);
  const olivos = new InstancedMesh(copa, colorear(OLIVO), muestra.olivos.length);
  const bordeOlivos = new InstancedMesh(copa, new MeshBasicMaterial({ color: TINTA, side: BackSide }), muestra.olivos.length);
  muestra.olivos.forEach(([x, y, z], i) => {
    olivos.setMatrixAt(i, new Matrix4().makeTranslation(x, y + 1.6, z));
    bordeOlivos.setMatrixAt(i, new Matrix4().makeScale(1.08, 1.08, 1.08).setPosition(x, y + 1.6, z));
  });

  const sol = new DirectionalLight(0xffffff, 2.6);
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
    sol.shadow.radius = libre.volando ? 1 : 0.5;
    sol.shadow.normalBias = libre.volando ? 0.5 : 0.12;
    if (sol.shadow.camera.right === medio) return;
    Object.assign(sol.shadow.camera, { left: -medio, right: medio, top: medio, bottom: -medio, near: 100, far: 1600 });
    sol.shadow.camera.updateProjectionMatrix();
  }
  const ambiente = new HemisphereLight(0xffffff, 0xffffff, 1.1);

  olivos.castShadow = olivos.receiveShadow = true;
  const suelo = crearSuelo(muestra);
  for (const trozo of terreno.children as Mesh[]) {
    trozo.material = suelo;
    trozo.receiveShadow = true;
  }
  escena.add(crearEdificios(muestra.castillo, 0.7, PIEDRA, PIEDRA), olivos, bordeOlivos, sol, sol.target, ambiente);

  escena.background = new Color(CIELO);
  escena.fog = new Fog(CIELO, 1_000, 10_000);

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
    if (evento.code !== 'KeyV') return;
    desdeElAire = !desdeElAire;
    colocar();
  });
  colocar();
  return moverSombra;
}
