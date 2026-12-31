/**
 * @author Alonso Coronado Alcalde
 *
 * Los mapas publicados tienen todos los archivos que pide el juego. Falla si falta por lanzar algún script de datos.
 */
import { expect, test } from 'vitest';
import type { DatosMapa } from './relieve';

const mapas = import.meta.glob<DatosMapa>('/public/mapas/*/mapa.json', { eager: true, import: 'default' });
const archivos = import.meta.glob('/public/mapas/**/*.bin');

test.each(Object.values(mapas))('al mapa $id no le falta ningún trozo', ({ id, trozos }) => {
  const rutas = trozos.flatMap(({ nivel, col, fila }) => {
    // El horizonte solo lleva relieve.
    const tipos = nivel === 'horizonte' ? ['relieve'] : ['relieve', 'suelo'];
    return tipos.map((tipo) => `/public/mapas/${id}/${tipo}/${nivel}/${col}_${fila}.bin`);
  });
  expect(rutas.filter((ruta) => !(ruta in archivos))).toEqual([]);
});
