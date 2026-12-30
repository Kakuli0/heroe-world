/**
 * @author Alonso Coronado Alcalde
 *
 * Un suelo de 3 x 3 píxeles: olivar (2) a la izquierda, cultivo (1) en medio y asfalto (5) a la derecha.
 */
import { expect, test } from 'vitest';
import { pintar } from './suelo';

const tipos = new Uint8Array([2, 1, 5, 2, 1, 5, 2, 1, 5]);

test('hay linde entre dos parcelas, pero no entre una parcela y la calle ni de un borde de la imagen al otro', () => {
  const plano = pintar(tipos, 3, false);
  const conLindes = pintar(tipos, 3, true);
  expect(new Set(plano).size).toBe(3);
  for (let i = 0; i < tipos.length; i++) {
    if (tipos[i] === 2) expect(conLindes[i]).not.toBe(plano[i]);
    else expect(conLindes[i]).toBe(plano[i]);
  }
});
