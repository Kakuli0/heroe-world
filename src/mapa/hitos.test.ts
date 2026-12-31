/**
 * @author Alonso Coronado Alcalde
 *
 * Un bloque de granito de 6 x 3 x 6 m: el dibujo de los sillares mide 6 x 6 m, así que cabe una vez a lo ancho y media a lo alto.
 */
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three';
import { expect, test } from 'vitest';
import { LISO, SILLARES } from './dibujos';
import { vestirModelo } from './hitos';

test('las paredes llevan los sillares a su tamaño y a nivel, y lo horizontal queda liso', () => {
  const bloque = new Mesh(new BoxGeometry(6, 3, 6), new MeshBasicMaterial({ name: 'granito' }));
  const { position, dibujo } = vestirModelo([bloque]).attributes;
  const capas: number[] = [];
  for (let i = 0; i < dibujo.count; i += 3) {
    const esquinas = [i, i + 1, i + 2];
    capas.push(dibujo.getZ(i));
    if (dibujo.getZ(i) === LISO) continue;
    const anchos = esquinas.map((k) => dibujo.getX(k));
    expect(Math.max(...anchos) - Math.min(...anchos)).toBeCloseTo(1);
    for (const k of esquinas) expect(dibujo.getY(k)).toBeCloseTo(position.getY(k) / 6);
  }
  expect(capas).toHaveLength(6 * 2);
  expect(capas.filter((capa) => capa === SILLARES)).toHaveLength(4 * 2);
});
