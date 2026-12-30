/**
 * @author Alonso Coronado Alcalde
 *
 * Una casa de 10 x 10 m con un patio de 4 x 4 m, dada en los dos sentidos de giro posibles.
 */
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { levantar, type Edificio } from './edificios';

const cuadrado = (medio: number): Edificio['planta'] => [[-medio, -medio], [medio, -medio], [medio, medio], [-medio, medio]];
const casa: Edificio = { id: 0, planta: cuadrado(5), huecos: [cuadrado(2)], base: 10, alto: 6, plantas: 2, uso: null };
const alReves: Edificio = { ...casa, planta: cuadrado(5).reverse(), huecos: [cuadrado(2).reverse()] };

test.each([casa, alReves])('las paredes miran hacia fuera, el tejado hacia arriba y el patio queda abierto', (edificio) => {
  const { position, normal } = levantar([edificio]).geometria.attributes;
  let areaTejado = 0;
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, i + k));
    const n = new Vector3().fromBufferAttribute(normal, i);
    if (Math.abs(n.y) > 0.5) {
      expect(n.y).toBeCloseTo(1);
      expect(a.y).toBe(16);
      areaTejado += b.sub(a).cross(c.sub(a)).length() / 2;
    } else {
      const centro = a.clone().add(b).add(c).divideScalar(3);
      const enPatio = Math.max(Math.abs(centro.x), Math.abs(centro.z)) < 3;
      expect(Math.sign(n.x * centro.x + n.z * centro.z)).toBe(enPatio ? -1 : 1);
      expect(Math.min(a.y, b.y, c.y)).toBe(10);
    }
  }
  expect(areaTejado).toBeCloseTo(100 - 16);
});

test('una pared recta partida en dos tramos no lleva línea vertical en medio', () => {
  const recta: Edificio = { ...casa, huecos: [], planta: [[-5, -5], [0, -5], [5, -5], [5, 5], [-5, 5]] };
  const tramos = levantar([recta]).aristas.length / 6;
  expect(tramos).toBe(5 + 4);
});
