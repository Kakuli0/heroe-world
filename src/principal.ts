/**
 * @author Alonso Coronado Alcalde
 *
 * Arranque del juego.
 */
import { Scene, Timer, WebGLRenderer } from 'three';
import { crearArboles, type Arbol } from './mapa/arboles';
import { trazarCalles, type Calles, type Farola } from './mapa/calles';
import { crearCamara } from './mapa/camara';
import { CamaraLibre } from './mapa/camara-libre';
import { crearEdificios, type Edificio } from './mapa/edificios';
import { cargarHitos, type Hito } from './mapa/hitos';
import { cargarRelieve, pedir } from './mapa/relieve';
import { Terreno } from './mapa/terreno';
import { crearMuestra } from './muestras/muestra';

const panel = document.querySelector<HTMLElement>('#panel')!;
const aviso = document.querySelector<HTMLElement>('#aviso')!;

async function arrancar(): Promise<void> {
  // Se pone antes de crear el pintor: si el navegador no puede con el 3D, ahí se acaba todo y el aviso se queda.
  aviso.hidden = false;
  // Con distancias de kilómetros, la profundidad normal hace parpadear las superficies lejanas.
  const pintor = new WebGLRenderer({ antialias: true, reversedDepthBuffer: true });
  pintor.shadowMap.enabled = true;
  // Por el nombre, porque `failIfMajorPerformanceCaveat` da por bueno el sustituto que usa Windows.
  const gl = pintor.getContext();
  const grafica = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  aviso.hidden = !/SwiftShader|Basic Render|llvmpipe/.test(grafica);

  const relieve = await cargarRelieve();
  document.title = `Héroe · ${relieve.mapa.nombre}`;

  const escena = new Scene();
  const terreno = await Terreno.crear(relieve);
  escena.add(terreno.grupo);

  const zona = relieve.mapa.id;
  const [edificios, hitos, arboles, calles, farolas] = (await Promise.all(
    ['edificios', 'hitos', 'arboles', 'calles', 'farolas'].map(async (lista) => (await pedir(`${zona}/${lista}.json`)).json()),
  )) as [Edificio[], Hito[], Arbol[], Calles, Farola[]];
  const sustituidos = new Set(hitos.flatMap(({ sustituye = [] }) => sustituye));
  const casas = edificios.filter(({ id }) => !sustituidos.has(id));
  escena.add(crearEdificios(casas, trazarCalles(calles, farolas)), await cargarHitos(zona, hitos));
  const arbolado = crearArboles(arboles);
  escena.add(arbolado.grupo);

  const camara = crearCamara(innerWidth / innerHeight);

  document.body.prepend(pintor.domElement);

  const libre = new CamaraLibre(camara, relieve);
  libre.conectar(pintor.domElement);
  const moverSombra = await crearMuestra(escena, relieve, camara, libre);
  await terreno.preparar(camara.position);

  function ajustarTamano(): void {
    camara.aspect = innerWidth / innerHeight;
    camara.updateProjectionMatrix();
    pintor.setPixelRatio(Math.min(devicePixelRatio, 2));
    pintor.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', ajustarTamano);
  ajustarTamano();

  // Para `npm run capturas`, que mueve la cámara a los puntos fijos. En la versión publicada no está.
  if (import.meta.env.DEV) Object.assign(window, { juego: { camara, libre, relieve, terreno } });

  const reloj = new Timer();
  reloj.connect(document);
  pintor.setAnimationLoop((instante) => {
    reloj.update(instante);
    // Con un tope: si la imagen se para un segundo, la cámara no pega un salto de cientos de metros.
    libre.mover(Math.min(reloj.getDelta(), 0.1));
    terreno.actualizar(camara.position);
    arbolado.actualizar(camara.position);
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
  panel.textContent = 'El juego no ha podido arrancar. Recarga la página para volver a intentarlo.';
});
