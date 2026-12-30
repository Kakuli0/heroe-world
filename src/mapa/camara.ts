/**
 * @author Alonso Coronado Alcalde
 *
 * Cámara del mapa. Una unidad es un metro y, sin girarla, mira al norte (Z negativo).
 */
import { PerspectiveCamera } from 'three';

export function crearCamara(aspecto: number): PerspectiveCamera {
  // 55 km de alcance: desde un borde del mapa hasta la esquina contraria del horizonte.
  return new PerspectiveCamera(60, aspecto, 0.1, 55_000);
}
