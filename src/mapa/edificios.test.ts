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

function triangulos(edificio: Edificio) {
  const { index, attributes } = levantar([edificio]).geometria;
  return Array.from({ length: index!.count / 3 }, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(attributes.position, index!.getX(i * 3 + k)));
    return { a, b, c, n: new Vector3().fromBufferAttribute(attributes.normal, index!.getX(i * 3)) };
  });
}

test.each([casa, alReves])('las paredes miran hacia fuera, el tejado hacia arriba y el patio queda abierto', (edificio) => {
  let areaTejado = 0;
  for (const { n, a, b, c } of triangulos(edificio)) {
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

test('un tejado a dos aguas cubre toda la casa y llega a la cumbrera, y la pared, al tejado', () => {
  const caras = triangulos({ ...casa, huecos: [], cumbrera: [1, 0, Math.PI / 2], caidas: [0.5, 0.25] });
  // La cumbrera va de norte a sur por x = 1: a cada lado, el tejado baja lo suyo.
  const cima = (x: number) => 16 - (x < 1 ? (1 - x) * 0.25 : (x - 1) * 0.5);
  const tejado = caras.filter(({ n }) => n.y > 0.5);
  for (const p of tejado.flatMap(({ a, b, c }) => [a, b, c])) expect(p.y).toBeCloseTo(cima(p.x), 4);
  const area = tejado.reduce((suma, { a, b, c }) => suma + Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2, 0);
  expect(area).toBeCloseTo(100, 3);
  const alturas = caras.filter(({ n }) => Math.abs(n.y) < 0.5).flatMap(({ a, b, c }) => [a, b, c]);
  for (const p of alturas) if (p.y > 10) expect(p.y).toBeCloseTo(cima(p.x), 4);
  expect(Math.max(...alturas.map(({ y }) => y))).toBeCloseTo(16);
});

test('el alero sobresale por las paredes libres y no se mete en el edificio de al lado', () => {
  const pegadaAlEste: Edificio = {
    ...casa,
    huecos: [],
    planta: cuadrado(5).reverse(),
    caidas: [0.3, 0.3],
    cumbrera: [0, 0, 0],
    fachadas: [[[0, 0], null, [0, 0], [0, 0]]],
  };
  const xs = triangulos(pegadaAlEste).filter(({ n }) => n.y > 0.5).flatMap(({ a, b, c }) => [a.x, b.x, c.x]);
  expect(Math.max(...xs)).toBeCloseTo(5);
  expect(Math.min(...xs)).toBeLessThan(-5.1);
});
