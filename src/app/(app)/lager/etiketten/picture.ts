import encodeQR from 'qr';
import type { Label } from '../../../../server/stock/labels.ts';
import { logoInk, textInk } from './ink.ts';

/*
 * Zeichnet ein Etikett von 50 × 30 mm Punkt für Punkt in der Auflösung des Druckers. So sitzt jedes
 * Feld des QR-Codes auf ganzen Druckpunkten, und Vorschau, Ausdruck und Bild sind genau gleich.
 */

export interface Sender {
  name: string;
  phone: string;
  logoUrl: string | null;
}

export interface PictureLabel extends Label {
  /** Inhalt des QR-Codes. */
  url: string;
}

const width = 50;
const height = 30;
/** Bis hierhin druckt auch ein Druckkopf, der schmaler ist als das Etikett. */
const margin = 2;
/** Größe eines Felds im QR-Code. Darunter lesen ihn Handykameras nur noch mühsam. */
const moduleSize = 0.5;
/** So viele Felder Weiß verlangt die Norm rund um den Code. */
const quietModules = 4;

const pointsPerMm = 72 / 25.4;

/** Alles, was vor dem ersten Zeichnen geladen sein muss. */
export async function loadParts(sender: Sender): Promise<HTMLImageElement | null> {
  const fonts = [500, 700].map((weight) => document.fonts.load(`${weight} 20px "Funnel Sans"`));
  await Promise.all(fonts);
  if (!sender.logoUrl) return null;
  const logo = new Image();
  logo.src = sender.logoUrl;
  // Ohne Logo ist das Etikett immer noch brauchbar.
  return logo.decode().then(
    () => logo,
    () => null,
  );
}

export function drawLabel(
  canvas: HTMLCanvasElement,
  label: PictureLabel,
  sender: Sender,
  logo: HTMLImageElement | null,
  dpi: number,
): void {
  const dots = (mm: number) => Math.round((mm * dpi) / 25.4);
  canvas.width = dots(width);
  canvas.height = dots(height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000000';

  const setFont = (points: number, weight: 500 | 700) => {
    context.font = `${weight} ${(points / pointsPerMm / 25.4) * dpi}px "Funnel Sans", sans-serif`;
  };
  const widthOf = (text: string) => (context.measureText(text).width * 25.4) / dpi;
  /** Größte Schrift, mit der der Text in so viele Zeilen passt. Reicht es nicht, endet er mit „…“. */
  const fit = (text: string, max: number, sizes: number[], weight: 500 | 700, lines = 1) => {
    for (const points of sizes) {
      setFont(points, weight);
      const wrapped = wrap(text, max, widthOf);
      if (wrapped.length <= lines && wrapped.every((line) => widthOf(line) <= max)) {
        return { points, lines: wrapped, isCut: false };
      }
    }
    const wrapped = wrap(text, max, widthOf);
    const kept = wrapped.slice(0, lines);
    const rest = wrapped.slice(lines - 1).join(' ');
    kept[lines - 1] = shorten(rest, max, widthOf);
    return {
      points: sizes.at(-1)!,
      lines: kept.map((line) => shorten(line, max, widthOf)),
      isCut: true,
    };
  };
  const write = (text: string, x: number, baseline: number) =>
    context.fillText(text, dots(x), dots(baseline));

  /* Unten rechts der QR-Code */
  // Den Rand legt das Etikett selbst an; ganz ohne gibt die Bibliothek den Code nicht her.
  const rows = encodeQR(label.url, 'raw', { ecc: 'medium', border: 1 })
    .slice(1, -1)
    .map((row) => row.slice(1, -1));
  const cell = dots(moduleSize);
  const codeLeft = canvas.width - dots(margin) - rows.length * cell;
  const codeTop = canvas.height - dots(margin) - rows.length * cell;
  const textRight = ((codeLeft - quietModules * cell) * 25.4) / dpi;

  /* Oben rechts das Gewerk */
  const group = fit(label.group.toUpperCase(), 14, [6.5, 6, 5.5], 700);
  const badgeWidth = widthOf(group.lines[0]!) + 3;
  const badgeLeft = width - margin - badgeWidth;
  context.lineWidth = Math.max(1, dots(0.2));
  context.beginPath();
  context.roundRect(dots(badgeLeft), dots(2.3), dots(badgeWidth), dots(4.2), dots(2.1));
  context.stroke();
  write(group.lines[0]!, badgeLeft + 1.5, 4.4 + (group.points / pointsPerMm) * 0.35);

  /* Oben links die Firma */
  const logoBox = { width: 12, height: 5.6 };
  let senderLeft = margin;
  let logoArea: { x: number; y: number; width: number; height: number } | null = null;
  if (logo) {
    const scale = Math.min(
      dots(logoBox.width) / logo.naturalWidth,
      dots(logoBox.height) / logo.naturalHeight,
    );
    const size = {
      width: Math.max(1, Math.round(logo.naturalWidth * scale)),
      height: Math.max(1, Math.round(logo.naturalHeight * scale)),
    };
    logoArea = {
      x: dots(margin),
      y: dots(1.6) + Math.round((dots(logoBox.height) - size.height) / 2),
      ...size,
    };
    senderLeft += (size.width * 25.4) / dpi + 1.2;
  }
  const senderWidth = badgeLeft - 1.2 - senderLeft;
  const name = fit(sender.name, senderWidth, [9, 8.5, 8, 7.5, 7, 6.5], 700);
  if (name.isCut) {
    // Lange Namen brauchen den Platz beider Zeilen.
    fit(sender.name, senderWidth, [7, 6.5, 6], 700, 2).lines.forEach((line, i) =>
      write(line, senderLeft, 3.9 + i * 2.7),
    );
  } else {
    write(name.lines[0]!, senderLeft, 6.4);
    setFont(5.5, 500);
    write('Eigentum von', senderLeft, 3.2);
  }

  /* Unten links Nummer und Telefon, von unten nach oben */
  const textWidth = textRight - margin;
  let bottom = height - margin;
  if (sender.phone) {
    const phone = fit(`Bei Fund: ${sender.phone}`, textWidth, [7, 6.5, 6, 5.5], 500);
    write(phone.lines[0]!, margin, bottom);
    bottom -= 3.4;
  }
  const isDevice = label.type === 'device';
  const number = fit(isDevice ? label.detail : label.code, textWidth, [12, 11, 10, 9, 8, 7], 700);
  write(number.lines[0]!, margin, bottom);
  bottom -= 0.75 * (number.points / pointsPerMm) + 0.7;
  setFont(5.5, 500);
  write(label.tag ? 'GERÄTE-ID' : isDevice ? 'GERÄT' : 'KENNUNG', margin, bottom);
  bottom -= 2.4;
  context.fillRect(dots(margin), dots(bottom), dots(textWidth), Math.max(2, dots(0.25)));

  /* Dazwischen, was es ist */
  const titleTop = 8.6;
  // Lieber eine Zeile als zwei, lieber kleiner als abgeschnitten.
  const title = [
    fit(label.title, textWidth, [11, 10, 9.5], 700),
    fit(label.title, textWidth, [11, 10, 9.5, 9, 8.5, 8], 700, 2),
    fit(label.title, textWidth, [8, 7.5], 700, 3),
  ].reduce((best, next) => (best.isCut ? next : best));
  const lineHeight = (title.points / pointsPerMm) * 1.08;
  setFont(title.points, 700);
  title.lines.forEach((line, i) => write(line, margin, titleTop + lineHeight * (i + 0.8)));
  const descriptionBaseline = titleTop + lineHeight * title.lines.length + 2.4;
  if (label.description && descriptionBaseline < bottom - 0.8) {
    const description = fit(label.description, textWidth, [7, 6.5], 500);
    write(description.lines[0]!, margin, descriptionBaseline);
  }

  toInk(context, textInk, { x: 0, y: 0, width: canvas.width, height: canvas.height });
  if (logo && logoArea) {
    context.clearRect(logoArea.x, logoArea.y, logoArea.width, logoArea.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(logo, logoArea.x, logoArea.y, logoArea.width, logoArea.height);
    toInk(context, logoInk, logoArea);
  }
  rows.forEach((row, y) =>
    row.forEach((isDark, x) => {
      if (isDark) context.fillRect(codeLeft + x * cell, codeTop + y * cell, cell, cell);
    }),
  );
}

/** Ersetzt einen Ausschnitt durch reines Schwarz und Weiß. */
function toInk(
  context: CanvasRenderingContext2D,
  decide: (pixels: ArrayLike<number>) => boolean[],
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
): void {
  const image = context.getImageData(x, y, width, height);
  decide(image.data).forEach((isInk, i) =>
    image.data.set(isInk ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4),
  );
  context.putImageData(image, x, y);
}

function wrap(text: string, max: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && widthOf(joined) <= max) lines[lines.length - 1] = joined;
    // Was allein schon zu breit ist, darf am Bindestrich umbrechen.
    else if (widthOf(word) > max) lines.push(...word.split(/(?<=-)(?=.)/));
    else lines.push(word);
  }
  return lines;
}

function shorten(text: string, max: number, widthOf: (text: string) => number): string {
  if (widthOf(text) <= max) return text;
  const letters = [...text];
  while (letters.length && widthOf(`${letters.join('').trimEnd()}…`) > max) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}
