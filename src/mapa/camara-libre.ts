/**
 * @author Alonso Coronado Alcalde
 *
 * Cámara para recorrer el mapa sin héroe, a pie o volando.
 */
import { Euler, Vector3, type PerspectiveCamera } from 'three';
import type { Relieve } from './relieve';

export const ALTURA_OJOS = 1.7;
const VELOCIDAD = { pie: 5, vuelo: 60 };
const MULTIPLICADOR_RAPIDO = 5;
const RADIANES_POR_PIXEL = 0.002;

const TECLAS: Record<string, [x: number, y: number, z: number]> = {
  KeyW: [0, 0, -1],
  ArrowUp: [0, 0, -1],
  KeyS: [0, 0, 1],
  ArrowDown: [0, 0, 1],
  KeyA: [-1, 0, 0],
  ArrowLeft: [-1, 0, 0],
  KeyD: [1, 0, 0],
  ArrowRight: [1, 0, 0],
  Space: [0, 1, 0],
  // Control no: con Control + W el navegador cierra la pestaña.
  KeyC: [0, -1, 0],
};

export class CamaraLibre {
  volando = true;
  readonly pulsadas = new Set<string>();
  private readonly camara: PerspectiveCamera;
  private readonly relieve: Pick<Relieve, 'altura' | 'radio'>;

  constructor(camara: PerspectiveCamera, relieve: Pick<Relieve, 'altura' | 'radio'>) {
    this.camara = camara;
    this.relieve = relieve;
  }

  conectar(lienzo: HTMLElement): void {
    lienzo.addEventListener('pointerdown', (evento) => {
      lienzo.setPointerCapture(evento.pointerId);
      // Hay navegadores que no dejan capturar el ratón. Ahí se mira arrastrando.
      lienzo.requestPointerLock()?.catch(() => {});
    });
    lienzo.addEventListener('pointermove', (evento) => {
      if (document.pointerLockElement === lienzo || evento.buttons === 1) this.girar(evento.movementX, evento.movementY);
    });
    addEventListener('keydown', (evento) => {
      if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
      if (evento.code === 'KeyF' && !evento.repeat) this.volando = !this.volando;
      if (evento.code in TECLAS) evento.preventDefault();
      this.pulsadas.add(evento.code);
    });
    addEventListener('keyup', (evento) => this.pulsadas.delete(evento.code));
    // Si se cambia de ventana con una tecla pulsada, no llega el aviso de soltarla.
    addEventListener('blur', () => this.pulsadas.clear());
  }

  girar(pixelesX: number, pixelesY: number): void {
    const giro = new Euler().setFromQuaternion(this.camara.quaternion, 'YXZ');
    giro.y -= pixelesX * RADIANES_POR_PIXEL;
    giro.x = Math.min(Math.max(giro.x - pixelesY * RADIANES_POR_PIXEL, -Math.PI / 2), Math.PI / 2);
    this.camara.quaternion.setFromEuler(giro);
  }

  mover(segundos: number): void {
    const { position, quaternion } = this.camara;
    const avance = new Vector3();
    let vertical = 0;
    for (const tecla of this.pulsadas) {
      const [x, y, z] = TECLAS[tecla] ?? [0, 0, 0];
      avance.x += x;
      avance.z += z;
      vertical += y;
    }

    if (this.volando) {
      avance.applyQuaternion(quaternion);
      avance.y += vertical;
    } else {
      // A pie solo cuenta hacia dónde se mira, no si se mira al suelo o al cielo.
      avance.applyEuler(new Euler(0, new Euler().setFromQuaternion(quaternion, 'YXZ').y, 0));
    }
    const rapido = this.pulsadas.has('ShiftLeft') || this.pulsadas.has('ShiftRight');
    const velocidad = VELOCIDAD[this.volando ? 'vuelo' : 'pie'] * (rapido ? MULTIPLICADOR_RAPIDO : 1);
    position.addScaledVector(avance.normalize(), velocidad * segundos);

    const limite = this.relieve.radio - 1;
    position.x = Math.min(Math.max(position.x, -limite), limite);
    position.z = Math.min(Math.max(position.z, -limite), limite);
    const suelo = this.relieve.altura(position.x, position.z) + ALTURA_OJOS;
    position.y = this.volando ? Math.max(position.y, suelo) : suelo;
  }
}
