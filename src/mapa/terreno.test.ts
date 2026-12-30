/**
 * @author Alonso Coronado Alcalde
 *
 * Una fila de trozos hacia el este, uno cada 100 m, con el detalle puesto en los que se diga.
 */
import { Mesh, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { repartir } from './terreno';

const fila = (conDetalle: (x: number) => boolean) =>
  Array.from({ length: 40 }, (_, i) => ({
    centro: new Vector3(i * 100, 0, 0),
    detalle: conDetalle(i * 100) ? new Mesh() : undefined,
    pidiendo: i === 5,
  }));

test('pide primero lo más cercano y no repite lo que ya está en camino', () => {
  const { pedir, soltar } = repartir(fila(() => false), new Vector3(510, 0, 0));
  expect(pedir.slice(0, 3).map(({ centro }) => centro.x)).toEqual([600, 400, 700]);
  expect(pedir.some(({ centro }) => centro.x === 500 || centro.x > 2310)).toBe(false);
  expect(soltar).toEqual([]);
});

test('suelta lo que queda lejos, y dar un paso atrás no lo vuelve a pedir', () => {
  const trozos = fila((x) => x <= 1800);
  const { soltar } = repartir(trozos, new Vector3(2450, 0, 0));
  expect(soltar.map(({ centro }) => centro.x)).toEqual([0, 100, 200]);
  for (const trozo of soltar) trozo.detalle = undefined;
  expect(repartir(trozos, new Vector3(2400, 0, 0)).pedir.every(({ centro }) => centro.x > 1800)).toBe(true);
});

test('desde muy alto no hace falta detalle', () => {
  expect(repartir(fila(() => false), new Vector3(500, 2000, 0)).pedir).toEqual([]);
});
