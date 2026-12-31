/**
 * @author Alonso Coronado Alcalde
 *
 * Las reglas de las fachadas en doscientos edificios: que todo quepa, que las puertas estén en su sitio y que cada casa sea siempre la misma.
 */
import { expect, test } from 'vitest';
import { PORTON, PUERTAS } from './dibujos';
import type { Edificio, Pared } from './edificios';
import { abrirHuecos, azar, completarPuertas, vestir } from './fachadas';

const casa = (id: number, fachadas: Pared[][] = []): Edificio => ({
  id,
  planta: [[0, 0], [0, 8], [12, 8], [12, 0]],
  huecos: [],
  base: 100,
  alto: 7,
  caidas: [0.3, 0.3],
  fachadas,
  plantas: 2,
  uso: id % 4 ? '1_residential' : '3_industrial',
});
const ids = Array.from({ length: 200 }, (_, id) => id);
const vestirPared = (id: number, pared: NonNullable<Pared>, largo: number, cima: (s: number) => number) =>
  abrirHuecos(casa(id), vestir(casa(id)), pared, largo, cima, azar(id));

test.each<[string, number, NonNullable<Pared>]>([
  ['una calle llana', 12, [0, 0, [6]]],
  ['una cuesta con la puerta en la esquina', 7, [0, 1.5, [0.1]]],
  ['dos portales casi juntos', 5, [0.5, 0, [2, 2.6]]],
  ['una fachada larga', 25, [0, 0, [3, 15]]],
  ['una calle sin puerta', 9, [0, 0, []]],
  ['un patio', 3, [0, 0]],
])('en %s, los huecos caben en la pared y no se pisan', (_, largo, pared) => {
  const cima = (s: number) => 4 + s * 0.3;
  for (const id of ids) {
    const huecos = vestirPared(id, pared, largo, cima);
    huecos.forEach(({ centro, ancho, abajo, alto }, i) => {
      const [desde, hasta] = [centro - ancho / 2, centro + ancho / 2];
      expect(desde).toBeGreaterThan(0);
      expect(hasta).toBeLessThan(largo);
      expect(abajo + alto).toBeLessThan(Math.min(cima(desde), cima(hasta)));
      for (const otro of huecos.slice(i + 1)) {
        const separados = Math.abs(otro.centro - centro) - (otro.ancho + ancho) / 2;
        expect(Math.max(separados, otro.abajo - abajo - alto, abajo - otro.abajo - otro.alto)).toBeGreaterThanOrEqual(0);
      }
    });
    const puertas = huecos.filter(({ dibujo }) => dibujo === PORTON || PUERTAS.includes(dibujo));
    expect(puertas.length > 0).toBe(!!pared[2]?.length);
    // Junto a una esquina la puerta se aparta del portal para caber, pero nunca se va más de un metro.
    if (pared[2]?.length) expect(Math.abs(puertas[0].centro - pared[2][0]) - puertas[0].ancho / 2).toBeLessThan(1);
  }
});

test('cada casa es siempre la misma y casi todas son distintas', () => {
  const vestidas = () => ids.map((id) => JSON.stringify([vestir(casa(id)), vestirPared(id, [0, 0, [6]], 12, () => 7)]));
  expect(vestidas()).toEqual(vestidas());
  expect(new Set(vestidas()).size).toBeGreaterThan(190);
});

test('a un edificio sin puerta se le pone una, en la calle, y a los demás no se les toca', () => {
  const sinPuerta = [casa(1, [[[0, 0], [0, 0], [0, 0, []], null]]), casa(1, [[[0, 0], null, null, null]])];
  const conPuerta = casa(2, [[[0, 0, []], [0, 0, []], [0, 0, [2]], null]]);
  const antes = structuredClone(conPuerta);
  completarPuertas([...sinPuerta, conPuerta]);
  expect(sinPuerta.flatMap(({ fachadas }) => fachadas![0].map((pared) => pared?.[2]))).toEqual([undefined, undefined, [4], undefined, undefined, undefined, undefined, undefined]);
  expect(conPuerta).toEqual(antes);
});
