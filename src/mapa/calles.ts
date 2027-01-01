/**
 * @author Alonso Coronado Alcalde
 *
 * Calles: aceras, adoquines, tapias, farolas, bancos y fuentes. Se dibujan con las casas de su trozo para no sumar llamadas.
 */
import { ADOQUIN, LISO, SILLARES, medidas } from './dibujos';
import type { Obra } from './edificios';
import { ADOQUINES, AGUA, GRANITO, HIERRO, LOSAS, LUZ, MADERA } from './estilo';
import { ALTO_ACERA, azar } from './fachadas';
import { ASPECTOS, type Aspecto } from './hitos';

type Punto = [x: number, y: number, z: number];

/** `rumbo` es el de la calle y cada cara, un triángulo pegado al terreno. */
interface Pavimento {
  rumbo: number;
  caras: [x: number, y: number, z: number, ...otrasDos: number[]][];
}

/** Los rumbos van en radianes, del eje X al Z. Las alturas son las del suelo. */
export interface Calles {
  /** La acera queda a la derecha del bordillo según se avanza. */
  aceras: { ancho: number; bordillos: Punto[][] };
  tapias: { alto: number; linea: Punto[] }[];
  adoquines: Pavimento[];
  losas: Pavimento[];
  bancos: [x: number, y: number, z: number, rumbo: number][];
  /** Redondas o, con `puntas`, en estrella. */
  fuentes: [x: number, y: number, z: number, radio: number, puntas?: number][];
}

/** `rumbo` es hacia dónde queda la calle. Las que cuelgan de una fachada llevan lo que sube esa pared desde el suelo. */
export type Farola = [x: number, y: number, z: number, luces: number, rumbo: number, pared?: number];

/** Algo que dibujar y el sitio que dice en qué trozo del mapa va. */
export interface Pieza {
  x: number;
  z: number;
  poner: (obra: Obra) => void;
}

/** Lo que se hunden los muros y las aceras, para que no asome su borde donde el terreno cae. */
const FONDO = 3;
const MEDIA_TAPIA = 0.15;
/** Lo que levanta el pavimento del terreno. */
const SOBRE_EL_SUELO = 0.04;
/** Deducidas de las fotos: el inventario no dice ni la altura ni el modelo. */
const ALTO_POSTE = 3.6;
const ALTO_COLGADA = 4;
const ALTO_FAROL = 0.6;
const BRAZO = 0.6;

const TAPIAS = ['cal', 'cal', 'cal', 'pizarra', 'pizarra', 'granito', 'ladrillo'].map((material) => ASPECTOS[material]);

/** La misma línea, tantos metros a su derecha. */
function desplazar(linea: Punto[], metros: number): [x: number, z: number][] {
  const derechas = linea.slice(1).map(([x, , z], i) => {
    const [dx, dz] = [x - linea[i][0], z - linea[i][2]];
    const largo = Math.hypot(dx, dz);
    return [-dz / largo, dx / largo];
  });
  const [primera, ultima] = estaCerrada(linea) ? [derechas.at(-1)!, derechas[0]] : [derechas[0], derechas.at(-1)!];
  return linea.map(([x, , z], i) => {
    const [[ax, az], [bx, bz]] = [derechas[i - 1] ?? primera, derechas[i] ?? ultima];
    // En un pico muy cerrado la esquina se iría lejísimos: se corta.
    const estirar = metros / Math.max(1 + ax * bx + az * bz, 0.5);
    return [x + (ax + bx) * estirar, z + (az + bz) * estirar];
  });
}

const estaCerrada = (linea: Punto[]) => linea[0].every((valor, i) => valor === linea.at(-1)![i]);

/** Un muro a lo largo de una línea, entre dos distancias a su derecha: una tapia o, si es ancho y bajo, una acera. Una pieza por tramo. */
function levantarMuro(linea: Punto[], desde: number, hasta: number, alto: number, aspecto: Aspecto, conSombra: boolean): Pieza[] {
  const { color, dibujo = LISO, caben: [porAncho, porAlto] = [1, 1] } = aspecto;
  const medida = medidas(dibujo);
  const [izquierda, derecha] = [desplazar(linea, desde), desplazar(linea, hasta)];
  const abierta = !estaCerrada(linea);
  // La primera hilada, de 20 cm, es la piedra del bordillo.
  const [v, vv] = [0.3, 0.3 + hasta - desde].map((metros) => (metros * porAlto) / medida.alto);
  const recorridos = [0];
  linea.slice(1).forEach(([x, , z], i) => recorridos.push(recorridos[i] + Math.hypot(x - linea[i][0], z - linea[i][2])));
  return linea.slice(1).map(([x, y, z], i) => {
    const [x0, y0, z0] = linea[i];
    const [u, uu] = [i, i + 1].map((punto) => (recorridos[punto] * porAncho) / medida.ancho);
    const [[ax, az], [bx, bz]] = [izquierda[i], izquierda[i + 1]];
    const [[cx, cz], [dx, dz]] = [derecha[i], derecha[i + 1]];

    return {
      x: x0,
      z: z0,
      poner({ cara, aristas, sinSombra }) {
        const destino = conSombra ? undefined : sinSombra;
        const lado = (px: number, py: number, pz: number, pu: number, qx: number, qy: number, qz: number, qu: number) =>
          cara(
            color,
            dibujo,
            ([[px, py - FONDO, pz, pu], [qx, qy - FONDO, qz, qu], [qx, qy + alto, qz, qu], [px, py + alto, pz, pu]] as const).map(
              ([ex, ey, ez, eu]) => [ex, ey, ez, eu, (-ey * porAlto) / medida.alto],
            ),
            destino,
          );
        cara(
          color,
          dibujo,
          [[cx, y0 + alto, cz, u, vv], [dx, y + alto, dz, uu, vv], [bx, y + alto, bz, uu, v], [ax, y0 + alto, az, u, v]],
          destino,
        );
        lado(bx, y, bz, uu, ax, y0, az, u);
        lado(cx, y0, cz, u, dx, y, dz, uu);
        if (abierta && i === 0) lado(ax, y0, az, v, cx, y0, cz, vv);
        if (abierta && i === linea.length - 2) lado(dx, y, dz, vv, bx, y, bz, v);
        aristas.push(ax, y0 + alto, az, bx, y + alto, bz, cx, y0 + alto, cz, dx, y + alto, dz);
      },
    };
  });
}

/** Un rectángulo a nivel, girado. `medioLargo` va en la dirección de `rumbo`. */
function rectangulo(x: number, y: number, z: number, rumbo: number, medioLargo: number, medioAncho = medioLargo): Punto[] {
  const [cos, sen] = [Math.cos(rumbo), Math.sin(rumbo)];
  return [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => {
    const [largo, ancho] = [a * medioLargo, b * medioAncho];
    return [x + largo * cos - ancho * sen, y, z + largo * sen + ancho * cos];
  });
}

/** Los cuatro lados y la tapa entre dos rectángulos. Con ellos se hace todo el mobiliario. */
function bloque({ cara, sinSombra }: Obra, color: number, abajo: Punto[], arriba: Punto[]): void {
  cara(color, LISO, arriba, sinSombra);
  abajo.forEach((a, i) => cara(color, LISO, [a, abajo[(i + 1) % 4], arriba[(i + 1) % 4], arriba[i]], sinSombra));
}

function ponerFarola(obra: Obra, [x, y, z, luces, rumbo, pared]: Farola): void {
  const farol = (fx: number, fy: number, fz: number) => {
    bloque(obra, LUZ, rectangulo(fx, fy, fz, rumbo, 0.09), rectangulo(fx, fy + 0.4, fz, rumbo, 0.17));
    bloque(obra, HIERRO, rectangulo(fx, fy + 0.4, fz, rumbo, 0.21), rectangulo(fx, fy + ALTO_FAROL, fz, rumbo, 0.04));
  };
  const brazo = (hacia: number, alto: number) => {
    const [cos, sen] = [Math.cos(hacia) * BRAZO, Math.sin(hacia) * BRAZO];
    const barra = (altura: number) => rectangulo(x + cos / 2, altura, z + sen / 2, hacia, BRAZO / 2, 0.03);
    bloque(obra, HIERRO, barra(alto - 0.06), barra(alto));
    farol(x + cos, alto, z + sen);
  };
  if (pared) return brazo(rumbo, y + Math.min(ALTO_COLGADA, pared - ALTO_FAROL - 0.3));

  bloque(obra, HIERRO, rectangulo(x, y - 0.5, z, rumbo, 0.17), rectangulo(x, y + 0.7, z, rumbo, 0.13));
  bloque(obra, HIERRO, rectangulo(x, y + 0.7, z, rumbo, 0.07), rectangulo(x, y + ALTO_POSTE, z, rumbo, 0.05));
  // Como en las fotos: una luz en lo alto y las demás alrededor, algo más abajo.
  if (luces !== 2) farol(x, y + ALTO_POSTE, z);
  const alrededor = luces === 2 ? 2 : luces - 1;
  for (let i = 0; i < alrededor; i++) brazo(rumbo + (2 * Math.PI * (i + 0.5)) / alrededor, y + ALTO_POSTE - 0.35);
}

function ponerBanco(obra: Obra, [x, y, z, rumbo]: Calles['bancos'][number]): void {
  for (const lado of [-0.65, 0.65]) {
    const pata = (altura: number) => rectangulo(x + lado * Math.cos(rumbo), altura, z + lado * Math.sin(rumbo), rumbo, 0.04, 0.2);
    bloque(obra, HIERRO, pata(y - 0.3), pata(y + 0.42));
  }
  bloque(obra, MADERA, rectangulo(x, y + 0.42, z, rumbo, 0.9, 0.24), rectangulo(x, y + 0.48, z, rumbo, 0.9, 0.24));
}

function ponerFuente({ cara, aristas, sinSombra }: Obra, [x, y, z, radio, puntas]: Calles['fuentes'][number]): void {
  const lados = puntas ? puntas * 2 : 16;
  const [borde, agua] = [y + 0.55, y + 0.4];
  const punto = (i: number, grosor: number, altura: number): Punto => {
    const r = radio * (puntas && i % 2 ? 0.75 : 1) - grosor;
    const angulo = (2 * Math.PI * i) / lados;
    return [x + r * Math.cos(angulo), altura, z + r * Math.sin(angulo)];
  };
  for (let i = 0; i < lados; i++) {
    const j = i + 1;
    cara(GRANITO, LISO, [punto(j, 0, y - 0.5), punto(i, 0, y - 0.5), punto(i, 0, borde), punto(j, 0, borde)], sinSombra);
    cara(GRANITO, LISO, [punto(i, 0.25, borde), punto(j, 0.25, borde), punto(j, 0, borde), punto(i, 0, borde)], sinSombra);
    cara(GRANITO, LISO, [punto(i, 0.25, agua), punto(j, 0.25, agua), punto(j, 0.25, borde), punto(i, 0.25, borde)], sinSombra);
    cara(AGUA, LISO, [[x, agua, z], punto(j, 0.25, agua), punto(i, 0.25, agua)], sinSombra);
    aristas.push(...punto(i, 0, borde), ...punto(j, 0, borde), ...punto(i, 0.25, borde), ...punto(j, 0.25, borde));
  }
}

export function trazarCalles({ aceras, tapias, adoquines, losas, bancos, fuentes }: Calles, farolas: Farola[]): Pieza[] {
  const suelta = <T extends [number, number, number, ...unknown[]]>(poner: (obra: Obra, cosa: T) => void) => (cosa: T): Pieza => ({
    x: cosa[0],
    z: cosa[2],
    poner: (obra) => poner(obra, cosa),
  });
  const pavimentar = (suelo: Pavimento[], color: number, dibujo: number) => {
    const { ancho, alto } = medidas(dibujo);
    return suelo.flatMap(({ rumbo, caras }) => {
      const [cos, sen] = [Math.cos(rumbo), Math.sin(rumbo)];
      return caras.map(
        suelta(({ cara, sinSombra }, puntos) => {
          const esquinas = [6, 3, 0].map((i): [number, number, number, number, number] => {
            const [x, y, z] = puntos.slice(i, i + 3);
            return [x, y + SOBRE_EL_SUELO, z, (x * cos + z * sen) / ancho, (z * cos - x * sen) / alto];
          });
          cara(color, dibujo, esquinas, sinSombra);
        }),
      );
    });
  };
  return [
    ...aceras.bordillos.flatMap((linea) => levantarMuro(linea, 0, aceras.ancho, ALTO_ACERA, { color: LOSAS, dibujo: SILLARES }, false)),
    ...tapias.flatMap(({ alto: altura, linea }) => {
      const suerte = azar(Math.round(linea[0][0] * 100) ^ Math.round(linea[0][2] * 100))();
      return levantarMuro(linea, -MEDIA_TAPIA, MEDIA_TAPIA, altura, TAPIAS[Math.floor(suerte * TAPIAS.length)], true);
    }),
    ...pavimentar(adoquines, ADOQUINES, ADOQUIN),
    ...pavimentar(losas, LOSAS, SILLARES),
    ...farolas.map(suelta(ponerFarola)),
    ...bancos.map(suelta(ponerBanco)),
    ...fuentes.map(suelta(ponerFuente)),
  ];
}
