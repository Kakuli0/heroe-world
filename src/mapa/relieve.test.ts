/**
 * @author Alonso Coronado Alcalde
 *
 * Suelo de mentira de 4 trozos alrededor del origen que sube hacia el este y, el doble, hacia el sur.
 */
import { Group, MeshBasicMaterial, Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import { ALTURA_OJOS, CamaraLibre } from './camara-libre';
import { crearCamara } from './camara';
import { Relieve, pedir, type DatosMapa } from './relieve';

const cuesta = (x: number, z: number): number => 100 + x + 2 * z;
const lado = 16;
const muestras = 8;

function crearRelieve(): Relieve {
  const trozos: DatosMapa['trozos'] = [];
  const valores: Uint16Array[] = [];
  for (const col of [-1, 0]) {
    for (const fila of [-1, 0]) {
      const yMin = cuesta(col * lado, fila * lado);
      const alturas: number[] = [];
      for (let j = 0; j <= muestras; j++) {
        for (let i = 0; i <= muestras; i++) alturas.push((cuesta(col * lado + i * 2, fila * lado + j * 2) - yMin) * 100);
      }
      trozos.push({ nivel: 'cerca', col, fila, yMin, paso: 0.01 });
      valores.push(new Uint16Array(alturas));
    }
  }
  const niveles = { cerca: { lado, muestras }, lejos: { lado: 128, muestras }, horizonte: { lado: 256, muestras } };
  const origen = { este: 0, norte: 0, altitud: 0 };
  const relieve = new Relieve({ id: 'prueba', nombre: 'Prueba', origen, niveles, trozos, fuentes: [] });
  trozos.forEach((datos, i) => relieve.guardar(datos, valores[i]));
  return relieve;
}

test('la altura es la del punto pedido, también al oeste y al norte del centro', () => {
  const relieve = crearRelieve();
  for (const [x, z] of [[0, 0], [5.5, 3.2], [-7.1, 9], [12, -0.4], [-15.9, -15.9]]) {
    expect(relieve.altura(x, z)).toBeCloseTo(cuesta(x, z), 4);
  }
  expect(relieve.altura(17, 0)).toBeNaN();
  expect(relieve.radio).toBe(lado);
});

test('la malla pone cada punto a la altura del suelo y su luz no cambia de un trozo a otro', () => {
  const relieve = crearRelieve();
  for (const datos of relieve.mapa.trozos) {
    const malla = relieve.crearMalla(datos, new MeshBasicMaterial());
    const { position, normal } = malla.geometry.attributes;
    const ancho = muestras + 3;
    for (let b = 1; b < ancho - 1; b++) {
      for (let a = 1; a < ancho - 1; a++) {
        const k = b * ancho + a;
        const x = malla.position.x + position.getX(k);
        const z = malla.position.z + position.getZ(k);
        expect(position.getY(k)).toBeCloseTo(cuesta(x, z), 3);
        const enBordeDelMapa = Math.abs(x) === lado || Math.abs(z) === lado;
        if (!enBordeDelMapa) expect(normal.getX(k) / normal.getY(k)).toBeCloseTo(-1, 3);
      }
    }
  }
});

test('a pie se va siempre a 1,7 m del suelo aunque se mire hacia abajo, y no se sale del mapa', () => {
  const relieve = crearRelieve();
  const camara = crearCamara(1);
  camara.rotation.x = -1.2;
  const libre = new CamaraLibre(camara, relieve);
  libre.volando = false;
  libre.pulsadas.add('KeyW');

  libre.mover(1);
  expect(camara.position.z).toBeCloseTo(-5, 4);
  expect(camara.position.y).toBeCloseTo(cuesta(0, -5) + ALTURA_OJOS, 4);

  for (let i = 0; i < 20; i++) libre.mover(1);
  expect(camara.position.z).toBe(-(lado - 1));
});

test('volando no se atraviesa el suelo', () => {
  const relieve = crearRelieve();
  const camara = crearCamara(1);
  camara.position.y = 110;
  const libre = new CamaraLibre(camara, relieve);
  libre.pulsadas.add('KeyC');

  libre.mover(1);
  expect(camara.position.y).toBeCloseTo(cuesta(0, 0) + ALTURA_OJOS, 4);
});

test('al mover el ratón a la derecha se mira al este, y no se puede dar la vuelta por arriba', () => {
  const camara = crearCamara(1);
  const libre = new CamaraLibre(camara, crearRelieve());

  libre.girar(Math.PI / 2 / 0.002, 0);
  expect(camara.getWorldDirection(new Vector3()).x).toBeCloseTo(1, 4);

  libre.girar(0, -5000);
  expect(camara.getWorldDirection(new Vector3()).y).toBeCloseTo(1, 4);
});

test('un trozo hecho con los datos de lejos queda a la misma altura y coge su parte de la imagen', () => {
  const niveles = { cerca: { lado: 16, muestras: 8 }, lejos: { lado: 64, muestras: 16 }, horizonte: { lado: 64, muestras: 1 } };
  const lejos = { nivel: 'lejos' as const, col: -1, fila: 0, yMin: cuesta(-64, 0), paso: 1 };
  const cerca = { nivel: 'cerca' as const, col: -1, fila: 2, yMin: 0, paso: 1 };
  const relieve = new Relieve({ id: '', nombre: '', origen: { este: 0, norte: 0, altitud: 0 }, niveles, trozos: [lejos, cerca], fuentes: [] });
  relieve.guardar(lejos, Uint16Array.from({ length: 17 ** 2 }, (_, k) => (k % 17) * 4 + Math.floor(k / 17) * 8));

  const malla = relieve.crearMalla(cerca, new MeshBasicMaterial(), 'lejos');
  const { position, uv } = malla.geometry.attributes;
  expect(position.count).toBe((4 + 3) ** 2);
  const centro = 3 * 7 + 3;
  expect(position.getY(centro)).toBeCloseTo(cuesta(-8, 40), 3);
  expect([uv.getX(centro), uv.getY(centro)]).toEqual([1 - 8 / 64, 40 / 64]);
});

test('a dos kilómetros, un trozo hecho con los datos de lejos conserva todos sus puntos', () => {
  const niveles = { cerca: { lado: 256, muestras: 128 }, lejos: { lado: 2048, muestras: 64 }, horizonte: { lado: 10240, muestras: 32 } };
  const lejos = { nivel: 'lejos' as const, col: 0, fila: 0, yMin: 0, paso: 1 };
  const cerca = { nivel: 'cerca' as const, col: 0, fila: 0, yMin: 0, paso: 1 };
  const relieve = new Relieve({ id: '', nombre: '', origen: { este: 0, norte: 0, altitud: 0 }, niveles, trozos: [lejos, cerca], fuentes: [] });
  relieve.guardar(lejos, new Uint16Array(65 ** 2));
  const malla = relieve.crearMalla(cerca, new MeshBasicMaterial(), 'lejos');
  const cuadrosDesde = (distancia: number): number => {
    relieve.ajustarDetalle(new Group().add(malla), new Vector3(0, distancia, 0));
    return malla.geometry.index!.count / 6;
  };

  const faldon = 2;
  expect(cuadrosDesde(2_000)).toBe((8 + faldon) ** 2);
  expect(cuadrosDesde(50_000)).toBe((1 + faldon) ** 2);
});

test('si una descarga falla o se corta a medias se vuelve a pedir, y si falla siempre se avisa', async () => {
  vi.useFakeTimers();
  const cortada = new ReadableStream({ pull: (flujo) => flujo.error(new Error('corte')) });
  const bajar = vi
    .fn(async () => new Response(null, { status: 404 }))
    .mockRejectedValueOnce(new TypeError('sin red'))
    .mockResolvedValueOnce(new Response(cortada))
    .mockResolvedValueOnce(new Response('entero'));
  vi.stubGlobal('fetch', bajar);

  const buena = pedir('archivo').then((respuesta) => respuesta.text());
  await vi.runAllTimersAsync();
  expect(await buena).toBe('entero');

  const mala = expect(pedir('archivo')).rejects.toThrow('404');
  await vi.runAllTimersAsync();
  await mala;
  expect(bajar).toHaveBeenCalledTimes(6);
});
