/**
 * @author Alonso Coronado Alcalde
 *
 * Fotografía el juego desde los puntos fijos de la zona: `npm run capturas`.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';

// shortcut: solo busca Chrome donde se instala en Windows; en otro sistema hay que cambiar la ruta.
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
if (!existsSync(CHROME)) throw new Error(`Hace falta Chrome y no está en ${CHROME}`);
const CARPETA = 'docs/capturas';

/** Se ejecuta dentro de la página: coloca la cámara y espera a que esté puesto todo el detalle. */
async function colocar({ x, z, altura, rumbo, cabeceo }) {
  const imagen = () => new Promise(requestAnimationFrame);
  while (!window.juego) await imagen();
  const { camara, libre, relieve, terreno } = window.juego;
  const { repartir } = await import('/src/mapa/terreno.ts');
  document.querySelector('#panel').hidden = true;

  libre.volando = altura > 1.7;
  camara.position.set(x, relieve.altura(x, z) + altura, z);
  camara.rotation.set((cabeceo * Math.PI) / 180, (-rumbo * Math.PI) / 180, 0, 'YXZ');
  do await imagen();
  while (terreno.trozos.some(({ pidiendo }) => pidiendo) || repartir(terreno.trozos, camara.position).pedir.length);
  // Los trozos llegan en cualquier orden y en las juntas gana el último dibujado. Con un orden fijo, la foto se repite.
  for (const malla of terreno.grupo.children) malla.renderOrder = malla.position.x + malla.position.z / 1e5;
  await imagen();
  await imagen();
}

const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));
const [zona] = leer('public/mapas/indice.json');
const { capturas } = leer(`datos/zonas/${zona}.json`);
mkdirSync(CARPETA, { recursive: true });

const servidor = await (await createServer({ logLevel: 'error' })).listen();
const perfil = mkdtempSync(`${tmpdir()}/capturas-`);
const chrome = spawn(CHROME, ['--headless', '--remote-debugging-pipe', `--user-data-dir=${perfil}`], {
  stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
});
const [, , , ordenes, respuestas] = chrome.stdio;
const cerrado = once(chrome, 'exit');

let sessionId;
let recibido = '';
respuestas.on('data', (trozo) => (recibido += trozo));
/** Las órdenes van de una en una. Cada mensaje acaba en un carácter nulo; los que no llevan `id` son avisos. */
async function ordenar(method, params) {
  ordenes.write(`${JSON.stringify({ id: 1, method, params, sessionId })}\0`);
  for (;;) {
    while (!recibido.includes('\0')) await once(respuestas, 'data', { signal: AbortSignal.timeout(60_000) });
    const final = recibido.indexOf('\0');
    const { id, result, error = result?.exceptionDetails } = JSON.parse(recibido.slice(0, final));
    recibido = recibido.slice(final + 1);
    if (error) throw new Error(`${method}: ${JSON.stringify(error)}`);
    if (id) return result;
  }
}

try {
  const { targetId } = await ordenar('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await ordenar('Target.attachToTarget', { targetId, flatten: true }));
  await ordenar('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await ordenar('Page.navigate', { url: servidor.resolvedUrls.local[0] });
  for (const [nombre, punto] of Object.entries(capturas)) {
    await ordenar('Runtime.evaluate', { expression: `(${colocar})(${JSON.stringify(punto)})`, awaitPromise: true });
    const { data } = await ordenar('Page.captureScreenshot');
    writeFileSync(`${CARPETA}/${nombre}.png`, data, 'base64');
    console.log(`${CARPETA}/${nombre}.png`);
  }
} finally {
  // Chrome se cierra solo al quedarse sin tubería, también si este comando se corta a medias.
  ordenes.end();
  await cerrado;
  await rm(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  await servidor.close();
}
