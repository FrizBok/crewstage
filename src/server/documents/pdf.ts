import PDFDocument from 'pdfkit';
import { features, fontFile } from './fonts.ts';
import type { FontName } from './model.ts';
import { pageHeight, pageWidth, type Pages } from './paper.ts';

/** Zeichnet fertig angeordnete Seiten. logo: das Bild als PNG oder JPG. */
export function drawPdf(
  { pages, font }: Pages,
  { title, author, logo }: { title: string; author: string; logo: Buffer | null },
): Promise<Buffer> {
  const name = font as FontName;
  const doc = new PDFDocument({
    size: [pageWidth, pageHeight],
    margin: 0,
    autoFirstPage: false,
    // Sonst lädt pdfkit eine eigene Schrift, die im Server-Paket fehlt.
    font: fontFile(name, false),
    lang: 'de-DE',
    displayTitle: true,
    info: { Title: title, Author: author, Creator: 'CrewStage', Producer: 'CrewStage' },
  });
  doc.registerFont('regular', fontFile(name, false));
  doc.registerFont('bold', fontFile(name, true));
  // Die Typen kennen nur eine Liste. pdfkit reicht die Angabe an fontkit weiter, das auch „aus“ versteht.
  const setting = features as unknown as PDFKit.Mixins.OpenTypeFeatures[];
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  for (const marks of pages) {
    doc.addPage();
    for (const mark of marks) {
      if (mark.type === 'rect') {
        doc.rect(mark.x, mark.y, mark.width, mark.height).fill(mark.color);
      } else if (mark.type === 'logo') {
        if (logo) doc.image(logo, mark.x, mark.y, { width: mark.width, height: mark.height });
      } else {
        doc
          .font(mark.isBold ? 'bold' : 'regular')
          .fontSize(mark.size)
          .fillColor(mark.color);
        const options = { features: setting, lineBreak: false, baseline: 'alphabetic' } as const;
        const x =
          mark.align === 'right'
            ? mark.x - doc.widthOfString(mark.text, { features: setting })
            : mark.x;
        doc.text(mark.text, x, mark.y, options);
      }
    }
  }
  doc.end();
  return finished;
}
