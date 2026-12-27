/*
 * Etikettendrucker kennen nur Schwarz und Weiß. Diese Funktionen entscheiden für jeden Punkt, ob er
 * gedruckt wird. Bilder kommen als Folge von Rot, Grün, Blau und Deckkraft je Punkt.
 */

type Pixels = ArrayLike<number>;

/** 0 ist weißes Papier, 1 ist Schwarz. */
function darkness(pixels: Pixels, at: number): number {
  const light = (0.299 * pixels[at]! + 0.587 * pixels[at + 1]! + 0.114 * pixels[at + 2]!) / 255;
  return (1 - light) * (pixels[at + 3]! / 255);
}

/** Schrift und Linien. Die Grenze liegt etwas heller als die Mitte, sonst reißen feine Striche ab. */
export const textInk = (pixels: Pixels): boolean[] =>
  Array.from({ length: pixels.length / 4 }, (_, i) => darkness(pixels, i * 4) > 0.42);

/**
 * Firmenlogos. Ein helles Logo auf durchsichtigem Grund wäre auf Papier unsichtbar, deshalb zählt dort
 * die Form statt der Farbe. Sonst trennt die Grenze die hellen von den dunklen Flächen des Bildes.
 */
export function logoInk(pixels: Pixels): boolean[] {
  const count = pixels.length / 4;
  const alpha = Array.from({ length: count }, (_, i) => pixels[i * 4 + 3]! / 255);
  const dark = Array.from({ length: count }, (_, i) => darkness(pixels, i * 4));
  const opaque = dark.filter((_, i) => alpha[i]! > 0.5);
  const isCutOut = opaque.length < count * 0.95;
  const average = opaque.reduce((sum, value) => sum + value, 0) / (opaque.length || 1);
  if (isCutOut && average < 0.4) return alpha.map((value) => value > 0.5);
  const limit = threshold(dark);
  return dark.map((value) => value > limit);
}

/** Verfahren von Otsu: die Grenze, die zwei möglichst einheitliche Gruppen ergibt. */
function threshold(values: number[]): number {
  const steps = 64;
  const histogram = Array<number>(steps).fill(0);
  for (const value of values) histogram[Math.min(steps - 1, Math.floor(value * steps))]!++;
  const total = histogram.reduce((sum, n, i) => sum + n * i, 0);
  let below = 0;
  let sumBelow = 0;
  let best = { spread: 0, limit: 0.5 };
  for (let i = 0; i < steps - 1; i++) {
    below += histogram[i]!;
    sumBelow += histogram[i]! * i;
    const above = values.length - below;
    if (!below || !above) continue;
    const spread = below * above * (sumBelow / below - (total - sumBelow) / above) ** 2;
    if (spread > best.spread) best = { spread, limit: (i + 1) / steps };
  }
  return best.limit;
}
