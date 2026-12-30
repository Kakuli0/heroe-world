/**
 * @author Alonso Coronado Alcalde
 *
 * Arranque del juego. Los colores y la luz son provisionales: el estilo se elige en el paso 1.4.
 */
import { Color, DirectionalLight, Fog, HemisphereLight, MeshLambertMaterial, Scene, Timer, WebGLRenderer } from 'three';
import { crearCamara } from './mapa/camara';
import { CamaraLibre } from './mapa/camara-libre';
import { cargarRelieve } from './mapa/relieve';

const CIELO = 0xb4d0e6;
const ALTURA_INICIAL = 120;

/** Cuadrícula de 10 m pintada en el suelo. Sin ella, a pie, no se nota que se avanza. */
function crearSuelo(): MeshLambertMaterial {
  const suelo = new MeshLambertMaterial({ color: 0xa8a06a });
  suelo.onBeforeCompile = (programa) => {
    programa.vertexShader = programa.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlano;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlano = (modelMatrix * vec4(position, 1.0)).xz;');
    programa.fragmentShader = programa.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlano;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 aLinea = abs(fract(vPlano / 10.0 - 0.5) - 0.5) * 10.0;
        vec2 pixel = fwidth(vPlano);
        vec2 linea = (1.0 - smoothstep(vec2(0.05), 0.05 + pixel, aLinea)) * (1.0 - smoothstep(0.5, 2.0, pixel));
        diffuseColor.rgb *= 1.0 - 0.25 * max(linea.x, linea.y);`,
      );
  };
  return suelo;
}

const panel = document.querySelector<HTMLElement>('#panel')!;

async function arrancar(): Promise<void> {
  const relieve = await cargarRelieve();
  document.title = `Héroe · ${relieve.mapa.nombre}`;

  const escena = new Scene();
  escena.background = new Color(CIELO);
  escena.fog = new Fog(CIELO, 2_000, 12_000);

  // Sol bajo: con luz de mediodía las cuestas suaves no se distinguen.
  const sol = new DirectionalLight(0xfff1d6, 3);
  sol.position.set(-3, 2, 2);
  const terreno = relieve.crearMallas(crearSuelo());
  escena.add(terreno, sol, new HemisphereLight(0xcfe2f5, 0x8a7a5a, 1.2));

  const camara = crearCamara(innerWidth / innerHeight);
  camara.position.set(0, relieve.altura(0, 0) + ALTURA_INICIAL, 0);
  camara.rotation.x = -0.15;

  // Con distancias de kilómetros, la profundidad normal hace parpadear las superficies lejanas.
  const pintor = new WebGLRenderer({ antialias: true, reversedDepthBuffer: true });
  document.body.prepend(pintor.domElement);

  const libre = new CamaraLibre(camara, relieve);
  libre.conectar(pintor.domElement);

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
