/* Farben als #rrggbb. */

const channels = (color: string) =>
  [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));

/** share: wie viel von der ersten Farbe übrig bleibt, von 0 bis 1. */
export const mix = (color: string, other: string, share: number) => {
  const second = channels(other);
  return `#${channels(color)
    .map((one, i) => Math.round(one * share + second[i]! * (1 - share)))
    .map((one) => one.toString(16).padStart(2, '0'))
    .join('')}`;
};

function luminance(color: string): number {
  const [r, g, b] = channels(color).map((one) => {
    const part = one / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Kontrast nach WCAG, von 1 bis 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((one, two) => two - one);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Die Farbe, wenn man Schrift darin auf Weiß lesen kann, sonst die andere. */
export const readable = (color: string, otherwise: string) =>
  contrast(color, '#ffffff') >= 4.5 ? color : otherwise;

export const textOn = (background: string) =>
  contrast('#ffffff', background) >= contrast('#111111', background) ? '#ffffff' : '#111111';
