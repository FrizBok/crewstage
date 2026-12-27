/** Maße in Millimetern. Der Bogen passt ohne Rand auf A4, zum Beispiel Avery Zweckform 3474. */
export const formats = {
  rolle: {
    name: 'Etikettendrucker, 62 × 29 mm',
    perPage: 1,
    page: { width: 62, height: 29 },
    label: { width: 62, height: 29 },
  },
  bogen: {
    name: 'A4-Bogen, 24 Stück zu 70 × 37 mm',
    perPage: 24,
    page: { width: 210, height: 297 },
    label: { width: 70, height: 37 },
  },
};

export type FormatName = keyof typeof formats;
