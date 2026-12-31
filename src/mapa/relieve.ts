/**
 * @author Alonso Coronado Alcalde
 *
 * Relieve: lee los trozos del mapa, hace sus mallas y dice a qué altura está el suelo en cada punto.
 */
import { BufferAttribute, BufferGeometry, Mesh, type Group, type Material, type Vector3 } from 'three';

type Nivel = 'cerca' | 'lejos' | 'horizonte';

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
const INTENTOS = 3;

/** Baja un archivo entero. Si falla o se corta a medias, lo vuelve a pedir un poco después. */
export async function pedir(ruta: string): Promise<Response> {
  for (let intento = 1; ; intento++) {
    try {
      const respuesta = await fetch(DIRECCION_MAPAS + ruta);
      if (!respuesta.ok) throw new Error(`No se ha podido leer ${ruta} (${respuesta.status})`);
      return new Response(await respuesta.arrayBuffer());
    } catch (error) {
      if (intento === INTENTOS) throw error;
      await new Promise((seguir) => setTimeout(seguir, intento * 1_000));
    }
  }
}

/** Carga el primer mapa publicado con todo lo lejano. Lo cercano se pide después, por trozos. */
export async function cargarRelieve(): Promise<Relieve> {
  const [id] = (await (await pedir('indice.json')).json()) as string[];
  const relieve = new Relieve((await (await pedir(`${id}/mapa.json`)).json()) as DatosMapa);
  await Promise.all(relieve.mapa.trozos.filter(({ nivel }) => nivel !== 'cerca').map((datos) => relieve.cargar(datos)));
  return relieve;
}

const claveDe = (nivel: Nivel, col: number, fila: number): string => `${nivel} ${col}_${fila}`;

export class Relieve {
  /** Distancia del centro hasta donde se puede ir. El horizonte es solo para mirarlo. */
  readonly radio: number;
  readonly mapa: DatosMapa;
  private readonly porClave: Map<string, DatosTrozo>;
  private readonly descargas = new Map<string, Promise<void>>();
  private readonly trozos = new Map<string, { datos: DatosTrozo; valores: Uint16Array }>();
  private readonly indices = new Map<string, BufferAttribute>();
  private readonly uvs = new Map<string, BufferAttribute>();

  constructor(mapa: DatosMapa) {
    this.mapa = mapa;
    this.porClave = new Map(mapa.trozos.map((datos) => [claveDe(datos.nivel, datos.col, datos.fila), datos]));
    const transitables = mapa.trozos.filter(({ nivel }) => nivel !== 'horizonte');
    this.radio = Math.max(...transitables.map(({ nivel, col }) => (col + 1) * mapa.niveles[nivel].lado));
  }

  guardar(datos: DatosTrozo, valores: Uint16Array): void {
    const clave = claveDe(datos.nivel, datos.col, datos.fila);
    // Vite contesta con la página de inicio cuando falta un archivo: solo el tamaño lo delata.
    if (valores.length !== (this.mapa.niveles[datos.nivel].muestras + 1) ** 2) {
      throw new Error(`El trozo ${clave} falta o está incompleto`);
    }
    this.trozos.set(clave, { datos, valores });
  }

  /** Baja las alturas de un trozo una sola vez. Se quedan en memoria: son 33 kB. */
  cargar(datos: DatosTrozo): Promise<void> {
    const { nivel, col, fila } = datos;
    const clave = claveDe(nivel, col, fila);
    let descarga = this.descargas.get(clave);
    if (!descarga) {
      descarga = pedir(`${this.mapa.id}/relieve/${nivel}/${col}_${fila}.bin`)
        .then((respuesta) => respuesta.arrayBuffer())
        .then((bruto) => this.guardar(datos, new Uint16Array(bruto)));
      this.descargas.set(clave, descarga);
      descarga.catch(() => this.descargas.delete(clave));
    }
    return descarga;
  }

  /** La luz del borde de un trozo se calcula con las alturas de los de al lado. */
  async cargarConVecinos({ nivel, col, fila }: DatosTrozo): Promise<void> {
    const vecinos = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => this.porClave.get(claveDe(nivel, col + i, fila + j))));
    await Promise.all(vecinos.filter((datos) => datos !== undefined).map((datos) => this.cargar(datos)));
  }

  /** Altura del suelo en metros, con el mejor dato que haya llegado. Fuera del mapa, NaN. */
  altura(x: number, z: number): number {
    return this.alturaEn('cerca', x, z) ?? this.alturaEn('lejos', x, z) ?? NaN;
  }

  private alturaEn(nivel: Nivel, x: number, z: number): number | undefined {
    const { lado, muestras } = this.mapa.niveles[nivel];
    const col = Math.floor(x / lado);
    const fila = Math.floor(z / lado);
    const trozo = this.trozos.get(claveDe(nivel, col, fila));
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

  /** Con `fuente` se hace el mismo trozo de suelo, pero con las alturas de un nivel más basto. */
  crearMalla(datos: DatosTrozo, material: Material, fuente: Nivel = datos.nivel): Mesh {
    const { lado } = this.mapa.niveles[datos.nivel];
    const malla = new Mesh(this.crearGeometria(datos, fuente), material);
    malla.position.set(datos.col * lado, 0, datos.fila * lado);
    malla.userData = { lado, muestras: this.muestrasPorTrozo(datos.nivel, fuente) };
    return malla;
  }

  private muestrasPorTrozo(nivel: Nivel, fuente: Nivel): number {
    const { niveles } = this.mapa;
    return (niveles[nivel].lado * niveles[fuente].muestras) / niveles[fuente].lado;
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
      // Con pocos puntos por lado hay que conservarlos hasta más lejos: si no, el trozo se queda plano.
      const reduccion = Math.floor(Math.log2(distancia / (1.5 * lado * Math.max(1, 64 / muestras)))) + 1;
      malla.geometry.setIndex(this.indice(muestras, 2 ** Math.min(Math.max(reduccion, 0), REDUCCION_MAXIMA)));
    }
  }

  /**
   * La rejilla lleva alrededor una vuelta más de puntos, los del borde pero hundidos. Ese faldón tapa
   * las rendijas entre trozos vecinos dibujados con distinto detalle.
   */
  private crearGeometria({ nivel, col, fila, yMin, paso }: DatosTrozo, fuente: Nivel): BufferGeometry {
    const { lado } = this.mapa.niveles[nivel];
    const muestras = this.muestrasPorTrozo(nivel, fuente);
    const propias = fuente === nivel ? this.trozos.get(claveDe(nivel, col, fila))!.valores : undefined;
    const separacion = lado / muestras;
    const ancho = muestras + 3;
    const posiciones = new Float32Array(ancho * ancho * 3);
    const normales = new Float32Array(ancho * ancho * 3);

    // En el borde hace falta el vecino: sin él se marcaría en la luz una línea entre trozos.
    const leer = (i: number, j: number): number => {
      const dentro = i >= 0 && j >= 0 && i <= muestras && j <= muestras;
      if (dentro && propias) return yMin + propias[j * (muestras + 1) + i] * paso;
      const x = col * lado + i * separacion;
      const z = fila * lado + j * separacion;
      const y = this.alturaEn(fuente, x, z) ?? this.alturaEn('lejos', x, z);
      return y ?? (dentro ? NaN : leer(Math.min(Math.max(i, 0), muestras), Math.min(Math.max(j, 0), muestras)));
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
    geometria.setAttribute('uv', this.uv(muestras, this.mapa.niveles[fuente].lado / lado, col, fila));
    geometria.setIndex(this.indice(muestras, 1));
    geometria.computeBoundingSphere();
    return geometria;
  }

  /**
   * Sitio de cada punto en la imagen del suelo, con el norte en la primera fila. `partes` es cuántos trozos
   * como este caben a lo ancho de la imagen. Lo comparten todos los que caen en el mismo sitio.
   */
  private uv(muestras: number, partes: number, col: number, fila: number): BufferAttribute {
    const c = ((col % partes) + partes) % partes;
    const f = ((fila % partes) + partes) % partes;
    const clave = `${muestras} ${partes} ${c} ${f}`;
    let uv = this.uvs.get(clave);
    if (!uv) {
      const ancho = muestras + 3;
      const enTrozo = (a: number): number => Math.min(Math.max(a - 1, 0), muestras) / muestras;
      const valores = Array.from({ length: ancho * ancho }, (_, k) => [
        (c + enTrozo(k % ancho)) / partes,
        (f + enTrozo(Math.floor(k / ancho))) / partes,
      ]);
      uv = new BufferAttribute(new Float32Array(valores.flat()), 2);
      this.uvs.set(clave, uv);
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
