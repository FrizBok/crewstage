import { readFileSync } from 'node:fs';
import path from 'node:path';
import { create, type Font } from 'fontkit';
import type { FontName } from './model.ts';

/** Schriften der Belege. Der Browser lädt dieselben Dateien, siehe src/app/styles/documents.css. */
export const fontFile = (font: FontName, isBold: boolean) =>
  path.join(process.cwd(), 'public', 'belegschriften', `${font}-${isBold ? 700 : 400}.ttf`);

/** Ziffern gleich breit, damit Beträge untereinander stehen. Ligaturen aus, wie in der Vorschau. */
export const features = { tnum: true, liga: false };

const opened = new Map<string, Font>();

function open(font: FontName, isBold: boolean): Font {
  const file = fontFile(font, isBold);
  let found = opened.get(file);
  if (!found) opened.set(file, (found = create(readFileSync(file)) as Font));
  return found;
}

export type Measure = (text: string, size: number, isBold?: boolean) => number;

/** Breite eines Texts in Punkt. */
export function measureWith(font: FontName): Measure {
  const widths = new Map<string, number>();
  return (text, size, isBold = false) => {
    const key = `${isBold ? 'b' : 'r'}${text}`;
    let width = widths.get(key);
    if (width === undefined) {
      const face = open(font, isBold);
      width = face.layout(text, features).advanceWidth / face.unitsPerEm;
      widths.set(key, width);
    }
    return width * size;
  };
}
