/**
 * @author Alonso Coronado Alcalde
 *
 * Arranque del juego. El aspecto sale de las muestras hasta que se elija el estilo (paso 1.4).
 */
import { MeshBasicMaterial, Scene, Timer, WebGLRenderer } from 'three';
import { crearCamara } from './mapa/camara';
import { CamaraLibre } from './mapa/camara-libre';
import { cargarRelieve } from './mapa/relieve';
import { crearMuestras } from './muestras/muestras';

const panel = document.querySelector<HTMLElement>('#panel')!;

async function arrancar(): Promise<void> {
  const relieve = await cargarRelieve();
  document.title = `Héroe · ${relieve.mapa.nombre}`;

  const escena = new Scene();
  const terreno = relieve.crearMallas(new MeshBasicMaterial());
  escena.add(terreno);

  const camara = crearCamara(innerWidth / innerHeight);

  // Con distancias de kilómetros, la profundidad normal hace parpadear las superficies lejanas.
  const pintor = new WebGLRenderer({ antialias: true, reversedDepthBuffer: true });
  pintor.shadowMap.enabled = true;
  document.body.prepend(pintor.domElement);

  const libre = new CamaraLibre(camara, relieve);
  libre.conectar(pintor.domElement);
  const describirMuestra = await crearMuestras(escena, terreno, relieve, camara, libre);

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
    pintor.render(escena, camara);

    const { x, y, z } = camara.position;
    const sobreSuelo = y - relieve.altura(x, z);
    panel.textContent =
      `${describirMuestra()}\n` +
      `${libre.volando ? 'Volando' : 'A pie'} · ${sobreSuelo.toLocaleString('es', { maximumFractionDigits: sobreSuelo < 10 ? 1 : 0 })} m sobre el suelo` +
      ` · altitud ${(y + relieve.mapa.origen.altitud).toFixed(0)} m\n` +
      'Clic o arrastrar: mirar · WASD o flechas: moverse · F: volar o andar\n' +
      'Espacio y C: subir y bajar · Mayúsculas: más rápido · Esc: soltar el ratón';
  });
}

arrancar().catch((error: unknown) => {
  console.error(error);
  panel.textContent = 'No se ha podido cargar el mapa. Recarga la página para volver a intentarlo.';
});
