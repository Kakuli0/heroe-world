/**
 * @author Alonso Coronado Alcalde
 *
 * Arranque del juego.
 */
import { MeshBasicMaterial, Scene, Timer, WebGLRenderer } from 'three';
import { crearCamara } from './mapa/camara';
import { CamaraLibre } from './mapa/camara-libre';
import { crearEdificios, type Edificio } from './mapa/edificios';
import { cargarRelieve, pedir } from './mapa/relieve';
import { vestirTerreno } from './mapa/suelo';
import { crearMuestra } from './muestras/muestra';

const panel = document.querySelector<HTMLElement>('#panel')!;

async function arrancar(): Promise<void> {
  const relieve = await cargarRelieve();
  document.title = `Héroe · ${relieve.mapa.nombre}`;

  const escena = new Scene();
  const terreno = relieve.crearMallas(new MeshBasicMaterial());
  await vestirTerreno(terreno, relieve.mapa.id);
  escena.add(terreno);

  const edificios = (await (await pedir(`${relieve.mapa.id}/edificios.json`)).json()) as Edificio[];
  escena.add(crearEdificios(edificios));

  const camara = crearCamara(innerWidth / innerHeight);

  // Con distancias de kilómetros, la profundidad normal hace parpadear las superficies lejanas.
  const pintor = new WebGLRenderer({ antialias: true, reversedDepthBuffer: true });
  pintor.shadowMap.enabled = true;
  document.body.prepend(pintor.domElement);

  const libre = new CamaraLibre(camara, relieve);
  libre.conectar(pintor.domElement);
  const moverSombra = await crearMuestra(escena, relieve, camara, libre);

  function ajustarTamano(): void {
    camara.aspect = innerWidth / innerHeight;
    camara.updateProjectionMatrix();
    pintor.setPixelRatio(Math.min(devicePixelRatio, 2));
    pintor.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', ajustarTamano);
  ajustarTamano();

  const reloj = new Timer();
  reloj.connect(document);
  pintor.setAnimationLoop((instante) => {
    reloj.update(instante);
    // Con un tope: si la imagen se para un segundo, la cámara no pega un salto de cientos de metros.
    libre.mover(Math.min(reloj.getDelta(), 0.1));
    relieve.ajustarDetalle(terreno, camara.position);
    moverSombra();
    pintor.render(escena, camara);

    const { x, y, z } = camara.position;
    const sobreSuelo = y - relieve.altura(x, z);
    panel.textContent =
      `${libre.volando ? 'Volando' : 'A pie'} · ${sobreSuelo.toLocaleString('es', { maximumFractionDigits: sobreSuelo < 10 ? 1 : 0 })} m sobre el suelo` +
      ` · altitud ${(y + relieve.mapa.origen.altitud).toFixed(0)} m\n` +
      'Clic o arrastrar: mirar · WASD o flechas: moverse · F: volar o andar\n' +
      'Espacio y C: subir y bajar · Mayúsculas: más rápido · V: calle o aire · Esc: soltar el ratón';
  });
}

arrancar().catch((error: unknown) => {
  console.error(error);
  panel.textContent = 'No se ha podido cargar el mapa. Recarga la página para volver a intentarlo.';
});
