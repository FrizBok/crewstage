/** Wert in der Auswahl für den A4-Bogen. Alles andere dort ist die Kennung einer Vorlage. */
export const sheetFormat = 'bogen';

/** Der Bogen passt ohne Rand auf A4, zum Beispiel Avery Zweckform 3474. Maße in Millimetern. */
export const sheet = {
  name: 'A4-Bogen, 24 Stück zu 70 × 37 mm',
  perPage: 24,
  page: { width: 210, height: 297 },
  label: { width: 70, height: 37 },
};

/** „62,5 × 25 mm“ */
export const measures = ({ width, height }: { width: number; height: number }) =>
  `${width.toLocaleString('de-DE')} × ${height.toLocaleString('de-DE')} mm`;
