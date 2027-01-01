/**
 * @author Alonso Coronado Alcalde
 *
 * Reglas para vestir los edificios: colores, tejado, puertas y ventanas. Todo sale del `id`, así que cada casa es distinta y siempre la misma.
 */
import { CHAPA, COCHERAS, LISO, MARCOS, PORTON, PUERTAS, TEJA_CURVA, VENTANUCO, medidas } from './dibujos';
import type { Edificio, Pared } from './edificios';
import { AZOTEAS, CHAPAS, MUROS, MUROS_NAVE, TEJAS, ZOCALOS } from './estilo';

/** Las puertas salen a ras de acera. */
export const ALTO_ACERA = 0.15;
/** Con menos caída que esto es una azotea; hasta `CAIDA_TEJA`, la teja no desagua y se pone chapa. */
const CAIDA_AZOTEA = 0.06;
const CAIDA_TEJA = 0.14;
const PLANTA_MAXIMA = 3.1;
const PLANTA_MINIMA = 2.3;

export interface Hueco {
  dibujo: number;
  /** Metros desde el primer punto de la pared hasta su centro. */
  centro: number;
  /** Altura de su borde de abajo sobre la base del edificio. */
  abajo: number;
  ancho: number;
  alto: number;
}

/** Números al azar que se repiten: con la misma semilla sale siempre la misma serie (mulberry32). */
export function azar(semilla: number): () => number {
  let estado = semilla;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const elegir = <T>(suerte: number, opciones: readonly T[]): T => opciones[Math.floor(suerte * opciones.length)];

export type Estilo = ReturnType<typeof vestir>;

/** Lo que comparten todos los volúmenes de un edificio, menos el tejado, que depende de la caída de cada uno. */
export function vestir({ id, uso, caidas = [0, 0] }: Edificio) {
  const suerte = azar(id);
  const nave = uso === '2_agriculture' || uso === '3_industrial';
  const caida = Math.max(...caidas.map(Math.abs));
  const [teja, chapa, azotea] = [elegir(suerte(), TEJAS), elegir(suerte(), CHAPAS), elegir(suerte(), AZOTEAS)];
  const deChapa = caida < CAIDA_TEJA || (suerte() < 0.7 && nave);
  const tejado =
    caida < CAIDA_AZOTEA
      ? { color: azotea, dibujo: LISO, vuelo: 0 }
      : { color: deChapa ? chapa : teja, dibujo: deChapa ? CHAPA : TEJA_CURVA, vuelo: deChapa ? 0.15 : 0.35 };
  return {
    nave,
    tejado,
    muro: elegir(suerte(), nave ? MUROS_NAVE : MUROS),
    zocalo: elegir(suerte(), ZOCALOS),
    altoZocalo: nave ? 0 : 0.35 + suerte() * 0.75,
    marco: elegir(suerte(), [MARCOS[0], MARCOS[0], MARCOS[1]]),
    puerta: elegir(suerte(), PUERTAS),
    cochera: suerte() < 0.4 ? elegir(suerte(), COCHERAS) : null,
    /** De cada diez huecos de arriba que no caen sobre la puerta, cuántos son balcones. */
    balcones: elegir(suerte(), [0, 0, 0.5, 1]),
    separacion: 2.4 + suerte() * 1.2,
    talla: 0.86 + suerte() * 0.2,
  };
}

/** El Catastro no sitúa la puerta de todos los edificios. A los que les falta, se les pone en su pared más larga, mejor si da a la calle. */
export function completarPuertas(edificios: Edificio[]): void {
  for (const volumenes of Map.groupBy(edificios, ({ id }) => id).values()) {
    const paredes = volumenes.flatMap(({ planta, fachadas }) =>
      planta.flatMap(([x, z], i) => {
        const [hastaX, hastaZ] = planta[(i + 1) % planta.length];
        const pared = fachadas?.[0][i];
        return pared ? [{ pared, largo: Math.hypot(hastaX - x, hastaZ - z) }] : [];
      }),
    );
    if (!paredes.length || paredes.some(({ pared }) => pared[2]?.length)) continue;
    const { pared, largo } = paredes.reduce((a, b) => (b.largo * (b.pared[2] ? 100 : 1) > a.largo * (a.pared[2] ? 100 : 1) ? b : a));
    pared[2] = [largo / 2];
  }
}

/** Puertas y ventanas de una pared libre. `cima` da la altura de la pared sobre la base a tantos metros de su primer punto. */
export function abrirHuecos(
  { plantas }: Edificio,
  estilo: Estilo,
  [sueloA, sueloB, puertas]: NonNullable<Pared>,
  largo: number,
  cima: (s: number) => number,
  suerte: () => number,
): Hueco[] {
  const huecos: Hueco[] = [];
  const suelo = (s: number) => sueloA + ((sueloB - sueloA) * s) / largo;

  /** Lo pone encogido si hace falta, hasta un límite. Si ni así cabe, o pisa a otro, no lo pone. Sin `altura`, va a ras de acera. */
  function poner(dibujo: number, s: number, altura: number | null, techo = Infinity, minimo = 0.7): Hueco | null {
    const { ancho, alto } = medidas(dibujo);
    const aLoAncho = Math.min(estilo.talla, (largo - 0.3) / ancho);
    const medio = (ancho * aLoAncho) / 2;
    const centro = Math.min(Math.max(s, medio + 0.15), largo - medio - 0.15);
    const abajo = altura ?? suelo(centro) + ALTO_ACERA - 0.05;
    const libre = Math.min(techo, cima(centro - medio) - 0.2, cima(centro + medio) - 0.2) - abajo;
    const escala = Math.min(aLoAncho, libre / alto);
    const hueco = { dibujo, centro, abajo, ancho: ancho * escala, alto: alto * escala };
    const pisa = (otro: Hueco) =>
      Math.abs(otro.centro - centro) < (otro.ancho + hueco.ancho) / 2 && otro.abajo < abajo + hueco.alto && abajo < otro.abajo + otro.alto;
    if (escala < minimo || huecos.some(pisa)) return null;
    huecos.push(hueco);
    return hueco;
  }

  // En una calle en cuesta los pisos van nivelados con el suelo más alto y cada puerta, a pie de calle.
  const nivel = Math.max(sueloA, sueloB);
  const alto = Math.min(cima(0), cima(largo)) - nivel;
  const pisos = Math.max(Math.min(plantas, Math.floor(alto / PLANTA_MINIMA)), 1);
  const piso = Math.min(alto / pisos, PLANTA_MAXIMA);

  // Lo que llega al suelo: puertas donde diga el Catastro y, si sobra sitio, una cochera en la punta más alejada de ellas.
  const abajo: Hueco[] = [];
  for (const s of puertas ?? []) {
    const puerta = (estilo.nave && poner(PORTON, s, null, Infinity, 0.55)) || poner(estilo.puerta, s, null);
    if (puerta) abajo.push(puerta);
  }
  if (estilo.cochera !== null && !estilo.nave && puertas?.length) {
    const punta = puertas[0] > largo / 2 ? 1.9 : largo - 1.9;
    if (abajo.every(({ centro }) => Math.abs(centro - punta) > 2.6)) {
      const cochera = poner(estilo.cochera, punta, null, nivel + piso);
      if (cochera) abajo.push(cochera);
    }
  }
  abajo.sort((a, b) => a.centro - b.centro);

  const separacion = estilo.nave ? 5 : puertas ? estilo.separacion : 4;
  const columnas: number[] = [];
  let desde = 0;
  for (const { centro, ancho } of [...abajo, { centro: largo, ancho: 0 }]) {
    const hueco = centro - ancho / 2 - desde;
    const n = hueco < 1.7 ? 0 : Math.max(Math.round(hueco / separacion), 1);
    for (let i = 0; i < n; i++) columnas.push(desde + (hueco * (i + 0.5)) / n);
    desde = centro + ancho / 2;
  }

  if (estilo.nave) {
    for (const s of columnas) poner(VENTANUCO, s, Math.max(cima(s) - 1.3, nivel + 1.5));
    return huecos;
  }
  const { ventana, reja, balcon } = estilo.marco;
  for (const s of columnas) if (suerte() < 0.92) poner(elegir(suerte(), puertas ? reja : ventana), s, nivel + 0.95, nivel + piso);
  for (let i = 1; i < pisos; i++) {
    const y = nivel + piso * i;
    for (const s of [...abajo.map(({ centro }) => centro), ...columnas]) {
      const esBalcon = puertas && suerte() < (columnas.includes(s) ? estilo.balcones : 0.8);
      if (suerte() < 0.1) continue;
      if (esBalcon && poner(balcon, s, y + 0.1)) continue;
      // Si el piso de arriba es bajo, como en las cámaras, solo cabe un ventanuco.
      if (!poner(elegir(suerte(), ventana), s, y + 0.9)) poner(VENTANUCO, s, y + 0.8);
    }
  }
  return huecos;
}
