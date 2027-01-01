/**
 * @author Alonso Coronado Alcalde
 *
 * Los mapas publicados tienen todo lo que pide el juego. Falla si falta por lanzar algún script de datos.
 */
import { ShapeUtils, Vector2 } from 'three';
import { expect, test } from 'vitest';
import { ESPECIES, type Arbol } from './arboles';
import type { Edificio } from './edificios';
import type { Hito } from './hitos';
import type { DatosMapa } from './relieve';

const mapas = import.meta.glob<DatosMapa>('/public/mapas/*/mapa.json', { eager: true, import: 'default' });
const archivos = import.meta.glob(['/public/mapas/**/*.bin', '/public/mapas/**/*.glb']);
const edificios = import.meta.glob<Edificio[]>('/public/mapas/*/edificios.json', { eager: true, import: 'default' });
const hitos = import.meta.glob<Hito[]>('/public/mapas/*/hitos.json', { eager: true, import: 'default' });
const arboles = import.meta.glob<Arbol[]>('/public/mapas/*/arboles.json', { eager: true, import: 'default' });

test.each(Object.values(mapas))('al mapa $id no le falta ningún trozo', ({ id, trozos }) => {
  const rutas = trozos.flatMap(({ nivel, col, fila }) => {
    // El horizonte solo lleva relieve.
    const tipos = nivel === 'horizonte' ? ['relieve'] : ['relieve', 'suelo'];
    return tipos.map((tipo) => `/public/mapas/${id}/${tipo}/${nivel}/${col}_${fila}.bin`);
  });
  expect(rutas.filter((ruta) => !(ruta in archivos))).toEqual([]);
});

test.each(Object.entries(edificios))('en %s cada pared tiene su fachada y las puertas caen dentro', (_, lista) => {
  const malos = lista.filter(({ planta, huecos, fachadas }) =>
    [planta, ...huecos].some((anillo, n) => {
      const puntos = anillo.map(([x, z]) => new Vector2(x, z));
      // Si un contorno gira al revés, el juego le da la vuelta y sus fachadas dejan de coincidir.
      if (ShapeUtils.area(puntos) > 0 !== n > 0 || fachadas?.[n].length !== puntos.length) return true;
      return fachadas[n].some((pared, i) => pared?.[2]?.some((s) => s < 0 || s > puntos[i].distanceTo(puntos[(i + 1) % puntos.length]) + 0.1));
    }),
  );
  expect(malos.map(({ id }) => id)).toEqual([]);
});

test.each(Object.values(mapas))('al mapa $id no le falta el modelo de ningún monumento', ({ id }) => {
  const modelos = hitos[`/public/mapas/${id}/hitos.json`].map((hito) => `/public/mapas/${id}/hitos/${hito.id}.glb`);
  expect(modelos.filter((modelo) => !(modelo in archivos))).toEqual([]);
});

test.each(Object.entries(hitos))('los edificios que sustituye %s existen', (ruta, lista) => {
  const ids = new Set(edificios[ruta.replace('hitos.json', 'edificios.json')].map(({ id }) => id));
  expect(lista.flatMap(({ sustituye = [] }) => sustituye).filter((id) => !ids.has(id))).toEqual([]);
});

test.each(Object.entries(arboles))('en %s los árboles tienen todos sus datos y son de una especie conocida', (_, lista) => {
  const malos = lista.filter((arbol) => {
    const [, , , alto, radio, especie] = arbol;
    return arbol.length !== 6 || !arbol.every(Number.isFinite) || alto <= 0 || radio <= 0 || !(especie in ESPECIES);
  });
  expect(malos).toEqual([]);
});
