/**
 * @author Alonso Coronado Alcalde
 *
 * Arranque del juego. La escena es provisional: un cubo de 10 m sobre una cuadrícula de 16 m.
 */
import {
  AxesHelper,
  BoxGeometry,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Scene,
  WebGLRenderer,
} from 'three';
import { crearCamara } from './mapa/camara';

const escena = new Scene();
escena.background = new Color(0x9cc4e4);

const cubo = new Mesh(new BoxGeometry(10, 10, 10), new MeshStandardMaterial({ color: 0xd9a066 }));
cubo.position.y = 5;

const sol = new DirectionalLight(0xffffff, 2.5);
sol.position.set(60, 100, 80);

escena.add(cubo, new GridHelper(256, 16), new AxesHelper(20), new HemisphereLight(0xffffff, 0x8a7a5a, 1.5), sol);

const camara = crearCamara(innerWidth / innerHeight);
camara.position.set(20, 15, 45);
camara.lookAt(cubo.position);

// Con distancias de kilómetros, la profundidad normal hace parpadear las superficies lejanas.
const pintor = new WebGLRenderer({ antialias: true, reversedDepthBuffer: true });
document.body.append(pintor.domElement);

function ajustarTamano(): void {
  camara.aspect = innerWidth / innerHeight;
  camara.updateProjectionMatrix();
  pintor.setPixelRatio(Math.min(devicePixelRatio, 2));
  pintor.setSize(innerWidth, innerHeight);
}
addEventListener('resize', ajustarTamano);
ajustarTamano();

pintor.setAnimationLoop(() => pintor.render(escena, camara));
