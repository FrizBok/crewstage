/*
 * Eine fertig angeordnete Seite. Vorschau (components/paper.tsx) und PDF (pdf.ts) zeichnen dasselbe.
 * Alle Maße in Punkt, der Ursprung liegt oben links.
 */

export const pageWidth = 595.28;
export const pageHeight = 841.89;

export type Mark =
  | {
      type: 'text';
      /** Linke Kante, bei align right die rechte. */
      x: number;
      /** Grundlinie. */
      y: number;
      text: string;
      size: number;
      color: string;
      isBold?: boolean;
      align?: 'right';
    }
  | { type: 'rect'; x: number; y: number; width: number; height: number; color: string }
  | { type: 'logo'; x: number; y: number; width: number; height: number };

export interface Pages {
  font: string;
  pages: Mark[][];
  /** Adresse des Logos oder das Bild selbst als data:-Adresse. */
  logo: string | null;
}
