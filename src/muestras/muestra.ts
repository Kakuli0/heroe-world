/**
 * @author Alonso Coronado Alcalde
 *
 * Provisional: el castillo como bloque (hasta el paso 2.2), unos olivos inventados (hasta el 2.4) y la luz.
 */
import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { ALTURA_OJOS, type CamaraLibre } from '../mapa/camara-libre';
import { crearEdificios, type Edificio } from '../mapa/edificios';
import { PIEDRA, TINTA, colorear } from '../mapa/estilo';
import { pedir, type Relieve } from '../mapa/relieve';

interface Muestra {
  castillo: Edificio[];
  olivos: [number, number, number][];
  ojo: [number, number];
  rumbo: number;
}

const CIELO = 0x7cc7f2;
const OLIVO = 0x6f9a4a;

export async function crearMuestra(
  escena: Scene,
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
