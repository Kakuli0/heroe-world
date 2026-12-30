/**
 * @author Alonso Coronado Alcalde
 *
 * Relieve: lee los trozos del mapa, los dibuja y dice a qué altura está el suelo en cada punto.
 */
import { BufferAttribute, BufferGeometry, Group, Mesh, type Material, type Vector3 } from 'three';

type Nivel = 'cerca' | 'lejos';

export interface DatosTrozo {
  nivel: Nivel;
  col: number;
  fila: number;
  yMin: number;
  paso: number;
}

export interface DatosMapa {
  id: string;
  nombre: string;
  origen: { este: number; norte: number; altitud: number };
  niveles: Record<Nivel, { lado: number; muestras: number }>;
  trozos: DatosTrozo[];
  fuentes: string[];
}

const DIRECCION_MAPAS = `${import.meta.env.BASE_URL}mapas/`;
const REDUCCION_MAXIMA = 3;

export async function pedir(ruta: string): Promise<Response> {
  const respuesta = await fetch(DIRECCION_MAPAS + ruta);
  if (!respuesta.ok) throw new Error(`No se ha podido leer ${ruta} (${respuesta.status})`);
  return respuesta;
}

/** Carga el primer mapa publicado. shortcut: todos los trozos de golpe, hasta la carga por trozos del paso 1.7. */
export async function cargarRelieve(): Promise<Relieve> {
  const [id] = (await (await pedir('indice.json')).json()) as string[];
  const mapa = (await (await pedir(`${id}/mapa.json`)).json()) as DatosMapa;
  const valores = await Promise.all(
    mapa.trozos.map(async ({ nivel, col, fila }) => {
      const ruta = `${id}/relieve/${nivel}/${col}_${fila}.bin`;
      return new Uint16Array(await (await pedir(ruta)).arrayBuffer());
    }),
  );
  return new Relieve(mapa, valores);
}

export class Relieve {
  /** Distancia del centro al borde del mapa. */
  readonly radio: number;
  readonly mapa: DatosMapa;
  private readonly trozos = new Map<string, { datos: DatosTrozo; valores: Uint16Array }>();
  private readonly indices = new Map<string, BufferAttribute>();
  private readonly uvs = new Map<number, BufferAttribute>();

  constructor(mapa: DatosMapa, valores: Uint16Array[]) {
    this.mapa = mapa;
    this.radio = Math.max(...mapa.trozos.map(({ nivel, col }) => (col + 1) * mapa.niveles[nivel].lado));
    mapa.trozos.forEach((datos, i) => {
      const { muestras } = mapa.niveles[datos.nivel];
      // Vite contesta con la página de inicio cuando falta un archivo: solo el tamaño lo delata.
      if (valores[i].length !== (muestras + 1) ** 2) {
        throw new Error(`El trozo ${datos.nivel} ${datos.col}_${datos.fila} falta o está incompleto`);
      }
      this.trozos.set(`${datos.nivel} ${datos.col}_${datos.fila}`, { datos, valores: valores[i] });
    });
  }

  /** Altura del suelo en metros. Fuera del mapa, NaN. */
  altura(x: number, z: number): number {
    return this.alturaEn('cerca', x, z) ?? this.alturaEn('lejos', x, z) ?? NaN;
  }

  private alturaEn(nivel: Nivel, x: number, z: number): number | undefined {
    const { lado, muestras } = this.mapa.niveles[nivel];
    const col = Math.floor(x / lado);
    const fila = Math.floor(z / lado);
    const trozo = this.trozos.get(`${nivel} ${col}_${fila}`);
    if (!trozo) return undefined;

    const px = (x / lado - col) * muestras;
    const pz = (z / lado - fila) * muestras;
    const i = Math.min(Math.floor(px), muestras - 1);
    const j = Math.min(Math.floor(pz), muestras - 1);
    const u = px - i;
    const v = pz - j;
    const k = j * (muestras + 1) + i;
    const { valores, datos } = trozo;
    const arriba = valores[k] * (1 - u) + valores[k + 1] * u;
    const abajo = valores[k + muestras + 1] * (1 - u) + valores[k + muestras + 2] * u;
    return datos.yMin + (arriba * (1 - v) + abajo * v) * datos.paso;
  }

  crearMallas(material: Material): Group {
    const grupo = new Group();
    for (const { datos, valores } of this.trozos.values()) {
      const { lado, muestras } = this.mapa.niveles[datos.nivel];
      const malla = new Mesh(this.crearGeometria(datos, valores), material);
      malla.position.set(datos.col * lado, 0, datos.fila * lado);
      malla.userData = { ...datos, lado, muestras };
      grupo.add(malla);
    }
    return grupo;
  }

  /** Dibuja con menos triángulos los trozos alejados. Hay que llamarlo cuando se mueve la cámara. */
  ajustarDetalle(grupo: Group, camara: Vector3): void {
    for (const malla of grupo.children as Mesh<BufferGeometry>[]) {
      const { lado, muestras } = malla.userData as { lado: number; muestras: number };
      const centro = malla.geometry.boundingSphere!.center;
      const distancia = Math.hypot(
        camara.x - malla.position.x - centro.x,
        camara.y - centro.y,
        camara.z - malla.position.z - centro.z,
      );
      const reduccion = Math.floor(Math.log2(distancia / (1.5 * lado))) + 1;
      malla.geometry.setIndex(this.indice(muestras, 2 ** Math.min(Math.max(reduccion, 0), REDUCCION_MAXIMA)));
    }
  }

  /**
   * La rejilla lleva alrededor una vuelta más de puntos, los del borde pero hundidos. Ese faldón tapa
   * las rendijas entre trozos vecinos dibujados con distinto detalle.
   */
  private crearGeometria({ nivel, col, fila, yMin, paso }: DatosTrozo, valores: Uint16Array): BufferGeometry {
    const { lado, muestras } = this.mapa.niveles[nivel];
    const separacion = lado / muestras;
    const ancho = muestras + 3;
    const posiciones = new Float32Array(ancho * ancho * 3);
    const normales = new Float32Array(ancho * ancho * 3);

    // En el borde hace falta el vecino: sin él se marcaría en la luz una línea entre trozos.
    const leer = (i: number, j: number): number => {
      if (i >= 0 && j >= 0 && i <= muestras && j <= muestras) return yMin + valores[j * (muestras + 1) + i] * paso;
      const vecino = this.altura(col * lado + i * separacion, fila * lado + j * separacion);
      return Number.isNaN(vecino) ? leer(Math.min(Math.max(i, 0), muestras), Math.min(Math.max(j, 0), muestras)) : vecino;
    };

    let k = 0;
    for (let b = 0; b < ancho; b++) {
      const j = Math.min(Math.max(b - 1, 0), muestras);
      for (let a = 0; a < ancho; a++, k += 3) {
        const i = Math.min(Math.max(a - 1, 0), muestras);
        const enFaldon = a === 0 || b === 0 || a === ancho - 1 || b === ancho - 1;
        posiciones[k] = i * separacion;
        posiciones[k + 1] = leer(i, j) - (enFaldon ? lado / 20 : 0);
        posiciones[k + 2] = j * separacion;

        const nx = leer(i - 1, j) - leer(i + 1, j);
        const ny = 2 * separacion;
        const nz = leer(i, j - 1) - leer(i, j + 1);
        const largo = Math.hypot(nx, ny, nz);
        normales[k] = nx / largo;
        normales[k + 1] = ny / largo;
        normales[k + 2] = nz / largo;
      }
    }

    const geometria = new BufferGeometry();
    geometria.setAttribute('position', new BufferAttribute(posiciones, 3));
    geometria.setAttribute('normal', new BufferAttribute(normales, 3));
    geometria.setAttribute('uv', this.uv(muestras));
    geometria.setIndex(this.indice(muestras, 1));
    geometria.computeBoundingSphere();
    return geometria;
  }

  /** Sitio de cada punto en la imagen del suelo, con el norte en la primera fila. Lo comparten todos los trozos iguales. */
  private uv(muestras: number): BufferAttribute {
    let uv = this.uvs.get(muestras);
    if (!uv) {
      const ancho = muestras + 3;
      const enImagen = (a: number): number => Math.min(Math.max(a - 1, 0), muestras) / muestras;
      const valores = Array.from({ length: ancho * ancho }, (_, k) => [enImagen(k % ancho), enImagen(Math.floor(k / ancho))]);
      uv = new BufferAttribute(new Float32Array(valores.flat()), 2);
      this.uvs.set(muestras, uv);
    }
    return uv;
  }

  /** Triángulos de un trozo cogiendo uno de cada `salto` puntos. Los comparten todos los trozos iguales. */
  private indice(muestras: number, salto: number): BufferAttribute {
    const clave = `${muestras} ${salto}`;
    let indice = this.indices.get(clave);
    if (!indice) {
      const ancho = muestras + 3;
      const lineas = [0];
      for (let i = 0; i <= muestras; i += salto) lineas.push(i + 1);
      lineas.push(ancho - 1);

      const triangulos: number[] = [];
      for (let j = 1; j < lineas.length; j++) {
        for (let i = 1; i < lineas.length; i++) {
          const no = lineas[j - 1] * ancho + lineas[i - 1];
          const ne = lineas[j - 1] * ancho + lineas[i];
          const so = lineas[j] * ancho + lineas[i - 1];
          const se = lineas[j] * ancho + lineas[i];
          triangulos.push(no, so, ne, ne, so, se);
        }
      }
      indice = new BufferAttribute(new Uint16Array(triangulos), 1);
      this.indices.set(clave, indice);
    }
    return indice;
  }
}
