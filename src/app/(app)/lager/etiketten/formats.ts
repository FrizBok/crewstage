interface Format {
  name: string;
  perPage: number;
  /** Maße in Millimetern. */
  page: { width: number; height: number };
  label: { width: number; height: number };
  /** Bei kleinen Etiketten zeichnet CrewStage jeden Druckpunkt selbst, siehe picture.ts */
  dpi?: number;
}

const small = { width: 50, height: 30 };
const roll = { width: 62, height: 29 };

/** Der Bogen passt ohne Rand auf A4, zum Beispiel Avery Zweckform 3474. */
export const formats = {
  klein: {
    name: '50 × 30 mm, Drucker mit 203 dpi',
    perPage: 1,
    page: small,
    label: small,
    dpi: 203,
  },
  fein: {
    name: '50 × 30 mm, Drucker mit 300 dpi',
    perPage: 1,
    page: small,
    label: small,
    dpi: 300,
  },
  rolle: { name: '62 × 29 mm', perPage: 1, page: roll, label: roll },
  bogen: {
    name: 'A4-Bogen, 24 Stück zu 70 × 37 mm',
    perPage: 24,
    page: { width: 210, height: 297 },
    label: { width: 70, height: 37 },
  },
} satisfies Record<string, Format>;

export type FormatName = keyof typeof formats;

export const formatOf = (name: FormatName): Format => formats[name];

export const isFormatName = (value: unknown): value is FormatName =>
  typeof value === 'string' && Object.hasOwn(formats, value);
