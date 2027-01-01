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
export const PIEDRA = 0xb9b2a6;
export const PIZARRA = 0x8f8478;
export const LADRILLO = 0xb5654a;
export const HIERBA_SECA = 0xd8c07a;
export const MADERA = 0x7d4e33;
export const HIERRO = 0x4a4650;
export const AGUA = 0x3f9fe0;
export const LOSAS = 0xcdc8c2;
export const ADOQUINES = 0xbdb5ab;
export const LUZ = 0xfff1c2;
export const CANTO = 0xdcc4a8;
export const SETO = 0x5f9a46;

/** Entre estos elige cada edificio; lo que se repite sale más. Son algo más oscuros de lo que se ven: el sol los aclara. */
export const MUROS = [CAL, CAL, CAL, CAL, CAL, CAL, CAL, CAL, 0xede6d2, 0xe7d2a0, 0xe2dace];
export const MUROS_NAVE = [CAL, CAL, 0xd4d0c8, 0xcbbea5, 0xbfb29c];
export const ZOCALOS = [GRANITO, GRANITO, 0x85858f, 0xb4aea4, 0xc7b28a];
export const TEJAS = [0xf17545, 0xef925e, 0xde7049, 0xd08766, 0xb9755a];
export const CHAPAS = [0xb3b6ba, 0xb3b6ba, 0xc9c4ba, 0xc4745f, 0x8fa79a];
export const AZOTEAS = [0xd0c8bc, 0xc98f76, 0xbdb9b4];

const dosTonos = new DataTexture(new Uint8Array([120, 255]), 2, 1, RedFormat);
dosTonos.needsUpdate = true;

export const colorear = (color: number | string, gradientMap = dosTonos): MeshToonMaterial =>
  new MeshToonMaterial({ color, gradientMap, side: DoubleSide });
