/**
 * @author Alonso Coronado Alcalde
 *
 * Suelo de mentira de 4 trozos alrededor del origen que sube hacia el este y, el doble, hacia el sur.
 */
import { MeshBasicMaterial, Vector3, type BufferGeometry, type Mesh } from 'three';
import { expect, test } from 'vitest';
import { ALTURA_OJOS, CamaraLibre } from './camara-libre';
import { crearCamara } from './camara';
import { Relieve, type DatosMapa } from './relieve';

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
  const niveles = { cerca: { lado, muestras }, lejos: { lado: 128, muestras } };
  const origen = { este: 0, norte: 0, altitud: 0 };
  return new Relieve({ id: 'prueba', nombre: 'Prueba', origen, niveles, trozos, fuentes: [] }, valores);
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
  for (const malla of relieve.crearMallas(new MeshBasicMaterial()).children as Mesh<BufferGeometry>[]) {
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
