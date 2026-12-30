/**
 * @author Alonso Coronado Alcalde
 *
 * Cámara del mapa. Una unidad es un metro y, sin girarla, mira al norte (Z negativo).
 */
import { PerspectiveCamera } from 'three';

export function crearCamara(aspecto: number): PerspectiveCamera {
  // 15 km de alcance: el relieve lejano llega a unos 10 km del centro, y en diagonal a más.
  return new PerspectiveCamera(60, aspecto, 0.1, 15_000);
}
