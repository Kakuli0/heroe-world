/**
 * @author Alonso Coronado Alcalde
 *
 * Dos olivos y dos palmeras en fila hacia el este.
 */
import { Box3, InstancedMesh, Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { crearArboles } from './arboles';

const { grupo, actualizar } = crearArboles([
  [0, 10, 0, 4, 2, 0],
  [100, 10, 0, 4, 2, 0],
  [100, 10, 0, 12, 3, 6],
  [300, 10, 0, 12, 3, 6],
]);
const [olivos, bordeOlivos, palmeras, bordePalmeras] = grupo.children.filter((malla) => malla instanceof InstancedMesh);

test('solo tienen modelo los que están junto a la cámara, y las palmeras desde más lejos', () => {
  actualizar(new Vector3(0, 12, 0));
  expect([olivos, bordeOlivos, palmeras, bordePalmeras].map(({ count }) => count)).toEqual([1, 1, 1, 1]);
  actualizar(new Vector3(200, 12, 0));
  expect([olivos, bordeOlivos, palmeras, bordePalmeras].map(({ count }) => count)).toEqual([0, 0, 2, 2]);
});

test('los modelos miden lo que dicen los datos y su tronco llega al suelo', () => {
  actualizar(new Vector3(0, 12, 0));
  for (const [malla, alto, radio] of [[olivos, 4, 2], [palmeras, 12, 3]] as const) {
    const sitio = new Matrix4();
    malla.getMatrixAt(0, sitio);
    const { min, max } = new Box3().setFromBufferAttribute(malla.geometry.getAttribute('position') as never).applyMatrix4(sitio);
    expect(max.y - 10).toBeCloseTo(alto, 0);
    expect((max.x - min.x) / 2 / radio).toBeGreaterThan(0.8);
    expect(min.y).toBeLessThanOrEqual(10);
  }
});
