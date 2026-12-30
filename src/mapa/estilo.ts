/**
 * @author Alonso Coronado Alcalde
 *
 * Estilo cómic: los colores y el material a dos tonos que comparte todo lo que se dibuja.
 */
import { DataTexture, DoubleSide, MeshToonMaterial, RedFormat } from 'three';

export const TINTA = 0x2a2433;
export const CAL = 0xffffff;
export const HUECO = 0x3b4a63;
export const GRANITO = 0x9a9aa6;
export const TEJA = 0xe0683a;
export const PIEDRA = 0xb9b2a6;

const dosTonos = new DataTexture(new Uint8Array([120, 255]), 2, 1, RedFormat);
dosTonos.needsUpdate = true;

export const colorear = (color: number | string, gradientMap = dosTonos): MeshToonMaterial =>
  new MeshToonMaterial({ color, gradientMap, side: DoubleSide });
