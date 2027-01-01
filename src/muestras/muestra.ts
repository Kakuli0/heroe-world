/**
 * @author Alonso Coronado Alcalde
 *
 * Provisional: la luz y el punto de salida.
 */
import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MathUtils,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { ALTURA_OJOS, type CamaraLibre } from '../mapa/camara-libre';
import { pedir, type Relieve } from '../mapa/relieve';

interface Muestra {
  ojo: [number, number];
  rumbo: number;
}

const CIELO = 0x7cc7f2;

export async function crearMuestra(
  escena: Scene,
  relieve: Relieve,
  camara: PerspectiveCamera,
  libre: CamaraLibre,
): Promise<() => void> {
  const muestra = (await (await pedir(`${relieve.mapa.id}/muestra.json`)).json()) as Muestra;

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

  escena.add(sol, sol.target, ambiente);

  escena.background = new Color(CIELO);
  escena.fog = new Fog(CIELO, 1_000, 35_000);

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
