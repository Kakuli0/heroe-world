/**
 * @author Alonso Coronado Alcalde
 *
 * Una acera que dobla una esquina, una tapia que da la vuelta a un solar y farolas en paredes de distinta altura.
 */
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { trazarCalles, type Calles, type Farola } from './calles';
import { levantar } from './edificios';

const nada: Calles = { aceras: { ancho: 1.2, bordillos: [] }, tapias: [], adoquines: [], losas: [], bancos: [], fuentes: [] };

/** Los triángulos que miran hacia arriba: sus esquinas y lo que miden. */
function tapas(calles: Partial<Calles>) {
  const { index, attributes } = levantar([], trazarCalles({ ...nada, ...calles }, [])).geometria;
  const punto = (i: number) => new Vector3().fromBufferAttribute(attributes.position, index!.getX(i));
  const caras = Array.from({ length: index!.count / 3 }, (_, i) => [0, 1, 2].map((k) => punto(i * 3 + k)));
  const arriba = caras.filter((_, i) => attributes.normal.getY(index!.getX(i * 3)) > 0.9);
  const area = arriba.reduce((suma, [a, b, c]) => suma + b.clone().sub(a).cross(c.clone().sub(a)).y / 2, 0);
  return { puntos: arriba.flat(), area };
}

test('la acera queda a la derecha del bordillo, a su altura, y dobla la esquina sin hueco ni solape', () => {
  // Hacia el este y luego hacia el sur: la derecha es la parte de dentro de la esquina.
  const { puntos, area } = tapas({ aceras: { ancho: 1.2, bordillos: [[[0, 5, 0], [10, 5, 0], [10, 5, 10]]] } });
  for (const { x, y, z } of puntos) {
    expect(y).toBeCloseTo(5.15);
    expect(x).toBeLessThanOrEqual(10.001);
    expect(z).toBeGreaterThanOrEqual(-0.001);
  }
  expect(area).toBeCloseTo(10 * 1.2 * 2 - 1.2 ** 2, 3);
});

test('una tapia que se cierra también casa en la esquina donde empieza', () => {
  const linea: Calles['tapias'][number]['linea'] = [[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10], [0, 0, 0]];
  expect(tapas({ tapias: [{ alto: 2, linea }] }).area).toBeCloseTo(10.3 ** 2 - 9.7 ** 2, 3);
});

test.each([3.1, 9])('en una pared de %s m la farola cuelga por debajo del alero', (pared) => {
  const farola: Farola = [0, 20, 0, 1, 0, pared];
  const { position } = levantar([], trazarCalles(nada, [farola])).geometria.attributes;
  const alturas = Array.from({ length: position.count }, (_, i) => position.getY(i) - 20);
  expect(Math.min(...alturas)).toBeGreaterThan(2);
  expect(Math.max(...alturas)).toBeLessThan(pared);
});
