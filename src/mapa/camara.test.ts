/**
 * @author Alonso Coronado Alcalde
 *
 * Detecta el mapa en espejo: mirando al norte, el este tiene que quedar a la derecha.
 */
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { crearCamara } from './camara';

test('mirando al norte, el este queda a la derecha y el cielo arriba', () => {
  const camara = crearCamara(16 / 9);
  camara.updateMatrixWorld();

  const enPantalla = new Vector3(10, 10, -100).project(camara);

  expect(enPantalla.x).toBeGreaterThan(0);
  expect(enPantalla.y).toBeGreaterThan(0);
});
