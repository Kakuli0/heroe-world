/**
 * @author Alonso Coronado Alcalde
 *
 * Suelo: convierte las imágenes de tipos de suelo en los colores del estilo y viste con ellas el terreno.
 */
import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RedFormat,
  UnsignedShort5551Type,
  type Group,
  type Mesh,
} from 'three';
import { TINTA, colorear } from './estilo';
import { pedir } from './relieve';

/** En el orden de los tipos de docs/MAPA.md. */
const COLORES = [
  '#b9bf72', // pasto
  '#dcc283', // cultivo
  '#cbb06c', // olivar
  '#79a850', // encinar
  '#a6b868', // matorral
  '#b9b4b0', // asfalto
  '#c9b8a0', // empedrado
  '#cdc8c2', // acera
  '#dcb878', // tierra
  '#3f9fe0', // agua
  '#d8c49a', // roca
  '#d9cbb2', // patio
];
/** Hasta el matorral, todo es campo: entre dos parcelas distintas va una línea de tinta. */
const ULTIMO_CAMPO = 4;
const FUERZA_LINDE = 0.35;

const en16Bits = ({ r, g, b }: Color): number =>
  (Math.round(r * 31) << 11) | (Math.round(g * 31) << 6) | (Math.round(b * 31) << 1) | 1;
const colores = COLORES.map((color) => en16Bits(new Color(color)));
const lindes = COLORES.map((color) => en16Bits(new Color(color).lerp(new Color(TINTA), FUERZA_LINDE)));

/** Dos bytes por píxel en vez de cuatro: con toda la zona cargada son unos 180 MB menos. */
export function pintar(tipos: Uint8Array, ancho: number, conLindes: boolean): Uint16Array {
  // Con un bucle y no con `from`: son más de 70 millones de píxeles y se nota en la carga.
  const pixeles = new Uint16Array(tipos.length);
  for (let i = 0; i < tipos.length; i++) {
    const tipo = tipos[i];
    const este = (i + 1) % ancho ? tipos[i + 1] : tipo;
    const sur = i + ancho < tipos.length ? tipos[i + ancho] : tipo;
    const esLinde = conLindes && tipo <= ULTIMO_CAMPO && este <= ULTIMO_CAMPO && sur <= ULTIMO_CAMPO && (este !== tipo || sur !== tipo);
    pixeles[i] = (esLinde ? lindes : colores)[tipo];
  }
  return pixeles;
}

async function leerTipos(ruta: string): Promise<{ tipos: Uint8Array; ancho: number }> {
  const blob = await (await pedir(ruta)).blob();
  // Sin conversión de color: el valor de cada píxel es un número de tipo.
  const imagen = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const { width: ancho, height: alto } = imagen;
  const lienzo = new OffscreenCanvas(ancho, alto).getContext('2d', { willReadFrequently: true })!;
  lienzo.drawImage(imagen, 0, 0);
  const { data } = lienzo.getImageData(0, 0, ancho, alto);
  const tipos = new Uint8Array(ancho * alto);
  for (let i = 0; i < tipos.length; i++) tipos[i] = data[4 * i];
  return { tipos, ancho };
}

// Las lomas son tan suaves que con dos tonos no se ven: el campo lleva cuatro, repartidos alrededor de la luz que recibe el llano.
const tonosCampo = new DataTexture(
  Uint8Array.from({ length: 256 }, (_, i) => {
    const luz = (i / 255) * 2 - 1;
    return luz < 0.41 ? 140 : luz < 0.485 ? 178 : luz < 0.56 ? 215 : 255;
  }),
  256,
  1,
  RedFormat,
);
tonosCampo.needsUpdate = true;

/** shortcut: todas las imágenes de golpe, hasta la carga por trozos del paso 1.7. */
export async function vestirTerreno(terreno: Group, idMapa: string): Promise<void> {
  await Promise.all(
    (terreno.children as Mesh[]).map(async (malla) => {
      const { nivel, col, fila } = malla.userData;
      const { tipos, ancho } = await leerTipos(`${idMapa}/suelo/${nivel}/${col}_${fila}.png`);
      const textura = new DataTexture(pintar(tipos, ancho, nivel === 'cerca'), ancho, ancho, RGBAFormat, UnsignedShort5551Type);
      textura.magFilter = LinearFilter;
      textura.minFilter = LinearMipmapLinearFilter;
      textura.generateMipmaps = true;
      textura.anisotropy = 8;
      textura.needsUpdate = true;
      const material = colorear(0xffffff, tonosCampo);
      material.map = textura;
      malla.material = material;
      malla.receiveShadow = true;
    }),
  );
}
