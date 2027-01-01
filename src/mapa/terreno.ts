/**
 * @author Alonso Coronado Alcalde
 *
 * Terreno: lo lejano está siempre puesto y el detalle se carga y se suelta según se mueve la cámara.
 */
import { Group, Vector3, type Mesh, type MeshToonMaterial } from 'three';
import type { DatosTrozo, Relieve } from './relieve';
import { crearSuelo, sueloHorizonte } from './suelo';

/** Más allá, un píxel de la imagen de lejos (8 m) ya se ve pequeño. */
const RADIO_DETALLE = 1800;
/** Se suelta más lejos de donde se pide: si no, dar vueltas en el límite cargaría lo mismo una y otra vez. */
const RADIO_SOLTAR = 2200;
/** Lo que tiene que estar listo antes de empezar. */
const RADIO_INICIAL = 500;
/** Con más, coinciden varios en la misma imagen y se nota el tirón. */
const A_LA_VEZ = 2;
const ESPERA_TRAS_FALLO = 5_000;

export interface Trozo {
  datos: DatosTrozo;
  centro: Vector3;
  /** El trozo lejano que lo contiene. Se dibuja entero mientras dentro no haya nada con detalle. */
  entero: Mesh;
  /** Solo este sitio con los datos de lejos, para rellenar junto a los que sí tienen detalle. */
  provisional: Mesh;
  detalle?: Mesh;
  pidiendo: boolean;
}

/** Qué trozos hay que pedir, el más cercano primero, y cuáles soltar. */
export function repartir<T extends Pick<Trozo, 'centro' | 'detalle' | 'pidiendo'>>(trozos: T[], camara: Vector3) {
  const distancia = ({ centro }: T): number => centro.distanceTo(camara);
  return {
    pedir: trozos
      .filter((t) => !t.detalle && !t.pidiendo && distancia(t) < RADIO_DETALLE)
      .sort((a, b) => distancia(a) - distancia(b)),
    soltar: trozos.filter((t) => t.detalle && distancia(t) > RADIO_SOLTAR),
  };
}

export class Terreno {
  readonly grupo = new Group();
  private readonly relieve: Relieve;
  private readonly trozos: Trozo[];
  private pidiendo = 0;

  private constructor(relieve: Relieve, suelos: Map<string, MeshToonMaterial>) {
    this.relieve = relieve;
    // Lo último: así no se pinta el suelo que luego tapan las casas, las calles y los árboles.
    this.grupo.renderOrder = 1;
    const { cerca, lejos } = relieve.mapa.niveles;
    const porLado = lejos.lado / cerca.lado;

    const enteros = new Map<string, Mesh>();
    for (const datos of relieve.mapa.trozos) {
      const clave = `${datos.col}_${datos.fila}`;
      if (datos.nivel === 'horizonte') this.poner(relieve.crearMalla(datos, sueloHorizonte));
      if (datos.nivel === 'lejos') enteros.set(clave, this.poner(relieve.crearMalla(datos, suelos.get(clave)!)));
    }
    this.trozos = relieve.mapa.trozos
      .filter(({ nivel }) => nivel === 'cerca')
      .map((datos) => {
        const padre = `${Math.floor(datos.col / porLado)}_${Math.floor(datos.fila / porLado)}`;
        const provisional = this.poner(relieve.crearMalla(datos, suelos.get(padre)!, 'lejos'));
        const centro = provisional.geometry.boundingSphere!.center.clone().add(provisional.position);
        return { datos, centro, entero: enteros.get(padre)!, provisional, pidiendo: false };
      });
    this.elegirVisibles();
  }

  static async crear(relieve: Relieve): Promise<Terreno> {
    const { id, trozos } = relieve.mapa;
    const lejanos = trozos.filter(({ nivel }) => nivel === 'lejos');
    const suelos = await Promise.all(
      lejanos.map(async (datos) => [`${datos.col}_${datos.fila}`, await crearSuelo(id, datos)] as const),
    );
    return new Terreno(relieve, new Map(suelos));
  }

  /** Espera al detalle de alrededor de un punto. */
  async preparar(punto: Vector3): Promise<void> {
    const cercanos = this.trozos.filter(({ centro }) => centro.distanceTo(punto) < RADIO_INICIAL);
    await Promise.all(cercanos.map((trozo) => this.detallar(trozo)));
  }

  /** Hay que llamarlo en cada imagen. */
  actualizar(camara: Vector3): void {
    const { pedir, soltar } = repartir(this.trozos, camara);
    for (const trozo of soltar) this.soltar(trozo);
    for (const trozo of pedir.slice(0, Math.max(A_LA_VEZ - this.pidiendo, 0))) {
      this.detallar(trozo).catch((error: unknown) => {
        // Sin conexión se sigue jugando con lo lejano, y se vuelve a intentar al rato.
        console.warn(error);
        trozo.pidiendo = true;
        setTimeout(() => (trozo.pidiendo = false), ESPERA_TRAS_FALLO);
      });
    }
    this.relieve.ajustarDetalle(this.grupo, camara);
  }

  private async detallar(trozo: Trozo): Promise<void> {
    trozo.pidiendo = true;
    this.pidiendo++;
    try {
      const [suelo] = await Promise.all([crearSuelo(this.relieve.mapa.id, trozo.datos), this.relieve.cargarConVecinos(trozo.datos)]);
      trozo.detalle = this.poner(this.relieve.crearMalla(trozo.datos, suelo));
      this.elegirVisibles();
    } finally {
      trozo.pidiendo = false;
      this.pidiendo--;
    }
  }

  private soltar(trozo: Trozo): void {
    const { geometry, material } = trozo.detalle as Mesh & { material: MeshToonMaterial };
    this.grupo.remove(trozo.detalle!);
    trozo.detalle = undefined;
    this.elegirVisibles();
    // Estos dos los usan también los demás trozos: hay que apartarlos antes de borrar.
    geometry.setIndex(null).deleteAttribute('uv');
    geometry.dispose();
    material.map!.dispose();
    material.dispose();
  }

  private elegirVisibles(): void {
    const partidos = new Set(this.trozos.filter(({ detalle }) => detalle).map(({ entero }) => entero));
    for (const { entero, provisional, detalle } of this.trozos) {
      entero.visible = !partidos.has(entero);
      provisional.visible = !entero.visible && !detalle;
    }
  }

  private poner(malla: Mesh): Mesh {
    malla.receiveShadow = true;
    this.grupo.add(malla);
    return malla;
  }
}
