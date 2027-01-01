/**
 * @author Alonso Coronado Alcalde
 *
 * Tejas, puertas y ventanas. Se pintan al arrancar, sin descargar imágenes, y cada una es una capa de la misma textura.
 */
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { CAL, GRANITO, HUECO, MADERA, TINTA } from './estilo';

type Pincel = CanvasRenderingContext2D;

const PIXELES = 512;
const REFLEJO = 0x62799b;
const CARPINTERIA_CLARA = 0xf0ede6;

/** `ancho` y `alto` son los de verdad, en metros, y en metros se pinta. */
const dibujos: { ancho: number; alto: number; pintar: (p: Pincel) => void }[] = [];
const nuevo = (ancho: number, alto: number, pintar: (p: Pincel) => void) => dibujos.push({ ancho, alto, pintar }) - 1;
export const medidas = (capa: number) => dibujos[capa];

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

function caja(p: Pincel, color: number, x: number, y: number, ancho: number, alto: number, trazo = 0.02): void {
  p.fillStyle = css(color);
  p.fillRect(x, y, ancho, alto);
  p.lineWidth = trazo;
  p.strokeRect(x, y, ancho, alto);
}

function rayas(p: Pincel, trazo: number, lineas: number[][]): void {
  p.lineWidth = trazo;
  p.beginPath();
  for (const [x, y, hastaX, hastaY] of lineas) {
    p.moveTo(x, y);
    p.lineTo(hastaX, hastaY);
  }
  p.stroke();
}

/** Posiciones repartidas por igual entre dos, sin contar los extremos. */
const reparto = (desde: number, hasta: number, separacion: number): number[] => {
  const n = Math.round((hasta - desde) / separacion);
  return Array.from({ length: n - 1 }, (_, i) => desde + ((hasta - desde) * (i + 1)) / n);
};

/** Jambas y dintel, con las juntas de las piedras si son de granito. */
function marco(p: Pincel, color: number, ancho: number, alto: number, jamba: number): void {
  caja(p, color, 0, 0, ancho, alto, 0.05);
  if (color !== GRANITO) return;
  for (const x of [0, ancho - jamba]) rayas(p, 0.012, [0.26, 0.55, 0.85].map((v) => [x, alto * v, x + jamba, alto * v]));
}

function cristal(p: Pincel, x: number, y: number, ancho: number, alto: number): void {
  caja(p, HUECO, x, y, ancho, alto);
  p.fillStyle = css(REFLEJO);
  p.beginPath();
  p.moveTo(x + ancho * 0.45, y + 0.01);
  p.lineTo(x + ancho * 0.85, y + 0.01);
  p.lineTo(x + 0.01, y + Math.min(ancho * 1.1, alto * 0.9));
  p.lineTo(x + 0.01, y + Math.min(ancho * 0.6, alto * 0.5));
  p.fill();
}

/** Dos hojas de cristal, con la parte de abajo de madera si se pide. */
function hojas(p: Pincel, color: number, x: number, y: number, ancho: number, alto: number, abajo = 0): void {
  for (const lado of [0, 1]) {
    const hoja = ancho / 2;
    const xx = x + lado * hoja;
    caja(p, color, xx, y, hoja, alto);
    cristal(p, xx + 0.05, y + 0.05, hoja - 0.1, alto - abajo - 0.1);
    if (abajo) caja(p, color, xx + 0.06, y + alto - abajo + 0.03, hoja - 0.12, abajo - 0.1);
  }
}

const ventana = (color: number, madera: number, conReja: boolean, persiana: number) =>
  nuevo(1.3, 1.6, (p) => {
    marco(p, color, 1.3, 1.6, 0.16);
    hojas(p, madera, 0.16, 0.18, 0.98, 1.28);
    if (persiana) {
      caja(p, CARPINTERIA_CLARA, 0.16, 0.18, 0.98, 1.28 * persiana);
      rayas(p, 0.008, reparto(0.18, 0.18 + 1.28 * persiana, 0.07).map((y) => [0.16, y, 1.14, y]));
    }
    if (conReja) {
      rayas(p, 0.022, reparto(0.08, 1.22, 0.13).map((x) => [x, 0.1, x, 1.5]));
      rayas(p, 0.03, [0.3, 0.8, 1.3].map((y) => [0.08, y, 1.22, y]));
    }
    caja(p, color, 0, 1.5, 1.3, 0.1);
  });

const balcon = (color: number, madera: number) =>
  nuevo(1.6, 2.5, (p) => {
    marco(p, color, 1.6, 2.5, 0.24);
    hojas(p, madera, 0.24, 0.2, 1.12, 2.2, 0.8);
    rayas(p, 0.02, reparto(0.03, 1.57, 0.11).map((x) => [x, 1.4, x, 2.4]));
    rayas(p, 0.045, [[0, 1.4, 1.6, 1.4], [0, 2.3, 1.6, 2.3]]);
    caja(p, color, 0, 2.4, 1.6, 0.1);
  });

const puerta = (color: number, hoja: number, tipo: 'tablas' | 'cuarterones' | 'cristal') =>
  nuevo(1.4, 2.45, (p) => {
    marco(p, color, 1.4, 2.45, 0.2);
    if (tipo === 'cristal') hojas(p, hoja, 0.2, 0.24, 1, 2.15, 1);
    else caja(p, hoja, 0.2, 0.24, 1, 2.15);
    if (tipo === 'tablas') {
      rayas(p, 0.012, reparto(0.2, 1.2, 0.2).map((x) => [x, 0.24, x, 2.39]));
      rayas(p, 0.05, [0.55, 1.95].map((y) => [0.22, y, 1.18, y]));
    }
    if (tipo === 'cuarterones') {
      for (const y of [0.34, 1.02, 1.7]) for (const x of [0.29, 0.75]) caja(p, hoja, x, y, 0.36, 0.58, 0.016);
    }
    caja(p, 0xd9b45a, tipo === 'cristal' ? 0.62 : 1.06, 1.36, 0.06, 0.12, 0.012);
    caja(p, GRANITO, 0, 2.39, 1.4, 0.06);
  });

/** De chapa: las líneas van de lado en las cocheras que suben y de pie en los portones que se abren. */
const porton = (ancho: number, alto: number, hoja: number, dePie: boolean) =>
  nuevo(ancho, alto, (p) => {
    caja(p, GRANITO, 0, 0, ancho, alto, 0.05);
    caja(p, hoja, 0.14, 0.14, ancho - 0.28, alto - 0.14, 0.03);
    if (dePie) {
      rayas(p, 0.012, reparto(0.14, ancho - 0.14, 0.2).map((x) => [x, 0.14, x, alto]));
      rayas(p, 0.035, [[ancho / 2, 0.14, ancho / 2, alto]]);
    } else rayas(p, 0.016, reparto(0.14, alto, 0.45).map((y) => [0.14, y, ancho - 0.14, y]));
    caja(p, TINTA, ancho / 2 + 0.08, alto - 1.1, 0.05, 0.16, 0);
  });

export const LISO = nuevo(1, 1, () => {});

/** Teja curva: canales más oscuros entre filas de tejas que se montan unas sobre otras. */
export const TEJA_CURVA = nuevo(1, 1.2, (p) => {
  for (let i = 0; i < 4; i++) {
    p.fillStyle = '#cdc5c5';
    p.fillRect(i * 0.25 + 0.17, 0, 0.08, 1.2);
    for (let j = 3; j >= -1; j--) {
      const abajo = j * 0.4 + ((i * 3) % 4) * 0.1;
      p.fillStyle = ['#ffffff', '#f4f0f0', '#e9e3e3'][(i + 4 + ((j + 3) % 3) * 2) % 3];
      p.strokeStyle = '#aba2a2';
      p.lineWidth = 0.014;
      p.beginPath();
      p.moveTo(i * 0.25, abajo - 0.42);
      p.lineTo(i * 0.25, abajo);
      p.ellipse(i * 0.25 + 0.085, abajo, 0.085, 0.05, 0, Math.PI, 0, true);
      p.lineTo(i * 0.25 + 0.17, abajo - 0.42);
      p.fill();
      p.stroke();
    }
  }
});

/** Hiladas de medio metro, con cada piedra de su largo y su tono. */
export const SILLARES = nuevo(6, 6, (p) => {
  const largos = [1, 0.75, 1.2, 0.85, 1.25, 0.95];
  p.strokeStyle = '#aaa39c';
  for (let j = 0; j < 12; j++) {
    let x = ((j * 1.7) % 6) - 6;
    for (let i = 0; i < 12; i++) {
      const largo = largos[i % 6];
      caja(p, [0xffffff, 0xf4f0ea, 0xe8e2da, 0xfaf7f2][((i % 6) * 5 + j * 3 + (j % 5)) % 4], x, j / 2, largo, 0.5, 0.03);
      x += largo;
    }
  }
});

/** Portones: tablas de pie y una fila de clavos por metro. */
export const TABLAS = nuevo(1, 1, (p) => {
  const ejes = [0.125, 0.375, 0.625, 0.875];
  rayas(p, 0.014, ejes.map((x) => [x, 0, x, 1]));
  for (const x of ejes) caja(p, 0xd9b45a, x + 0.1, 0.5, 0.05, 0.05, 0.01);
});

/** Hiladas a través de la calle y, cada cuatro metros, una franja de losas. A lo ancho del dibujo va la calle. */
export const ADOQUIN = nuevo(4, 4, (p) => {
  p.strokeStyle = '#9d9285';
  for (let i = 0; i < 18; i++) {
    for (let j = 0; j < 13; j++) {
      const color = [0xffffff, 0xf3eee6, 0xe6dfd5, 0xfaf7f2, 0xece6dd][(i * 7 + j * 3 + ((i * j) % 4)) % 5];
      caja(p, color, 0.4 + i * 0.2, (j - (i % 2) / 2) / 3, 0.2, 1 / 3, 0.022);
    }
  }
  for (let j = 0; j < 4; j++) caja(p, 0xfdfbf7, 0, j, 0.4, 1, 0.03);
});

export const CHAPA = nuevo(1, 1, (p) => {
  for (let i = 0; i < 4; i++) {
    p.fillStyle = '#dcdcdc';
    p.fillRect(i * 0.25, 0, 0.1, 1);
    p.fillStyle = '#a8a8ac';
    p.fillRect(i * 0.25 + 0.1, 0, 0.02, 1);
  }
});

/** Un juego por tipo de marco: de granito o encalado. */
export const MARCOS = [GRANITO, CAL].map((color, i) => {
  const madera = i ? CARPINTERIA_CLARA : MADERA;
  return {
    ventana: [ventana(color, madera, false, 0), ventana(color, madera, false, 0.45)],
    reja: [ventana(color, madera, true, 0), ventana(color, madera, true, 0.3)],
    balcon: balcon(color, madera),
  };
});

export const PUERTAS = [
  puerta(GRANITO, MADERA, 'tablas'),
  puerta(GRANITO, 0x5f3a29, 'cuarterones'),
  puerta(GRANITO, 0x476b58, 'tablas'),
  puerta(CAL, 0x8d5c3c, 'cuarterones'),
  puerta(CAL, 0x7f8794, 'cristal'),
  puerta(CAL, MADERA, 'cristal'),
];

export const COCHERAS = [porton(3, 2.6, 0xd6d3cc, false), porton(3, 2.6, 0x7a5a48, true)];
export const PORTON = porton(4.4, 4, 0x8f9f99, true);

export const VENTANUCO = nuevo(0.8, 0.65, (p) => {
  caja(p, GRANITO, 0, 0, 0.8, 0.65, 0.05);
  cristal(p, 0.1, 0.1, 0.6, 0.42);
  rayas(p, 0.022, [[0.4, 0.1, 0.4, 0.52]]);
});

export function crearDibujos(): DataArrayTexture {
  const lienzo = document.createElement('canvas');
  lienzo.width = PIXELES;
  lienzo.height = PIXELES * dibujos.length;
  const p = lienzo.getContext('2d')!;
  dibujos.forEach(({ ancho, alto, pintar }, i) => {
    p.save();
    p.setTransform(PIXELES / ancho, 0, 0, PIXELES / alto, 0, PIXELES * i);
    p.beginPath();
    p.rect(0, 0, ancho, alto);
    p.clip();
    p.fillStyle = '#fff';
    p.fillRect(0, 0, ancho, alto);
    p.strokeStyle = css(TINTA);
    pintar(p);
    p.restore();
  });
  // La gráfica acepta el lienzo entero. Si se leyera antes, los navegadores que evitan el rastreo devolverían ruido.
  const textura = new DataArrayTexture(lienzo as never, PIXELES, PIXELES, dibujos.length);
  textura.colorSpace = SRGBColorSpace;
  textura.wrapS = textura.wrapT = RepeatWrapping;
  // Reducidas de antemano: de lejos las rejas y las tejas se funden en su color en vez de centellear.
  textura.generateMipmaps = true;
  textura.minFilter = LinearMipmapLinearFilter;
  textura.magFilter = LinearFilter;
  textura.anisotropy = 8;
  textura.needsUpdate = true;
  return textura;
}
