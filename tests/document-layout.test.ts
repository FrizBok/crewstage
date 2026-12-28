import { expect, describe, it } from 'vitest';
import { contrast, mix, readable, textOn } from '../src/server/documents/colors.ts';
import { factsOf, type FactsInput } from '../src/server/documents/facts.ts';
import { measureWith } from '../src/server/documents/fonts.ts';
import { layOut, smallBusinessNote, wrapText } from '../src/server/documents/layout.ts';
import {
  checkedContent,
  checkedTemplate,
  type DocumentKind,
  fillIn,
  type FontName,
  fonts,
  startTemplate,
  switchTexts,
} from '../src/server/documents/model.ts';
import { type Mark, pageHeight, pageWidth } from '../src/server/documents/paper.ts';
import { drawPdf } from '../src/server/documents/pdf.ts';
import { itemCents, totalsOf, unitCents } from '../src/server/documents/totals.ts';
import { contentOf, group, item } from './setup/documents.ts';

const company = {
  name: 'Bühne & Ton GmbH',
  street: 'Beispielweg 1',
  postalCode: '12345',
  city: 'Musterstadt',
  phone: '01234 5678',
  email: 'post@example.com',
  website: 'example.com',
  owners: 'Geschäftsführung: Erika Beispiel',
  registerEntry: 'Amtsgericht Musterstadt, HRB 1234',
  taxNumber: '12/345/67890',
  vatId: 'DE123456789',
  bankName: 'Musterbank',
  iban: 'DE02 1203 0000 0000 2020 51',
  bic: 'BYLADEM1001',
};

const input = (more: Partial<FactsInput> = {}): FactsInput => ({
  kind: 'quote',
  title: 'AN-2027-0001',
  taxation: 'standard',
  layout: startTemplate.layout,
  content: contentOf([
    group('Ton', item({ name: 'Mischpult', days: 3, factor: 2 }), item({ name: 'Mikrofon' })),
  ]),
  date: '2027-01-04',
  validUntil: '2027-01-18',
  quoteNumber: null,
  contactName: 'Kim Muster',
  company,
  customer: {
    name: 'Stadtwerke Musterstadt',
    contact: 'Alex Beispiel',
    street: 'Testplatz 2',
    postalCode: '12345',
    city: 'Musterstadt',
  },
  order: {
    number: 12,
    name: 'Sommerfest',
    place: 'Stadtpark',
    startsOn: '2027-01-30',
    startsAt: '08:00:00',
    endsOn: '2027-02-01',
    endsAt: '18:00:00',
  },
  logo: null,
  ...more,
});

const arrange = (more: Partial<FactsInput> = {}) => {
  const one = input(more);
  return layOut(factsOf(one), measureWith(one.layout.font));
};
const textsOn = (marks: Mark[]) => marks.flatMap((mark) => (mark.type === 'text' ? mark.text : []));
const allText = (more: Partial<FactsInput> = {}) =>
  arrange(more).pages.map(textsOn).flat().join('\n');

describe('Rechnen', () => {
  it('nimmt Preis mal Faktor, dann mal Menge, dann Rabatt', () => {
    const one = item({ priceCents: 33_33, factor: 1.5, quantity: 3, discount: 10 });
    expect(unitCents(one)).toBe(50_00);
    expect(itemCents(one)).toBe(135_00);
  });

  it('lässt Menge mal Einzelpreis auf dem Papier immer aufgehen', () => {
    for (const priceCents of [1, 7, 99, 12_34, 333_33]) {
      for (const factor of [1, 1.25, 1.5, 2.75, 7]) {
        const one = item({ priceCents, factor, quantity: 7 });
        expect(itemCents(one)).toBe(unitCents(one) * 7);
      }
    }
  });

  it('zählt Optionales nicht mit und rundet die Steuer einmal auf die Summe', () => {
    const content = contentOf(
      [
        group('Ton', item({ priceCents: 10_01 }), item({ priceCents: 500_00, isOptional: true })),
        group('Licht', item({ priceCents: 10_01 })),
      ],
      { discount: 10 },
    );
    expect(totalsOf(content, 'standard')).toEqual({
      groups: [10_01, 10_01],
      sumCents: 20_02,
      discountCents: 2_00,
      netCents: 18_02,
      vatCents: 3_42,
      totalCents: 21_44,
    });
    expect(totalsOf(content, 'small_business')).toMatchObject({ vatCents: 0, totalCents: 18_02 });
  });
});

describe('Besteuerung auf dem Beleg', () => {
  it('weist bei normaler Besteuerung 19 % aus', () => {
    const text = allText();
    expect(text).toContain('Summe netto');
    expect(text).toContain('Umsatzsteuer 19 %');
    expect(text).toContain('Gesamtbetrag');
    expect(text).not.toContain('§ 19');
  });

  it.each(['quote', 'confirmation'] as DocumentKind[])(
    'nennt bei Kleinunternehmern nur den Hinweis (%s)',
    (kind) => {
      const text = allText({ kind, taxation: 'small_business', validUntil: null });
      expect(text.replaceAll('\n', ' ')).toContain(smallBusinessNote);
      expect(text).not.toMatch(/netto|MwSt|19 %|Umsatzsteuer \d/);
    },
  );

  it('lässt sich nicht über die Vorlage abschalten', () => {
    const { layout } = startTemplate;
    const off = <T extends object>(all: T) =>
      Object.fromEntries(Object.keys(all).map((key) => [key, false])) as T;
    const text = allText({
      taxation: 'small_business',
      layout: { ...layout, parts: off(layout.parts), columns: off(layout.columns) },
    });
    expect(text.replaceAll('\n', ' ')).toContain(smallBusinessNote);
    expect(text).toContain('300,00\u00a0€');
  });

  it('kommt auf dem Lieferschein nicht vor, Preise auch nicht', () => {
    const text = allText({ kind: 'delivery', taxation: 'small_business', validUntil: null });
    expect(text).not.toMatch(/€|§ 19|Rabatt|Zahlungsbedingungen/);
    expect(text).toContain('Übergeben');
    expect(text).toContain('Erhalten');
  });
});

describe('Anordnung', () => {
  it('nennt Pflichtangaben, Anschrift und ausgefüllte Texte', () => {
    const text = allText().replaceAll('\u00a0', ' ');
    for (const one of [
      'Angebot AN-2027-0001',
      'Stadtwerke Musterstadt',
      'Testplatz 2',
      '30. Januar bis 1. Februar 2027',
      'Guten Tag Alex Beispiel,',
      'Geschäftsführung: Erika Beispiel',
      'Amtsgericht Musterstadt, HRB 1234',
      'IBAN DE02 1203 0000 0000 2020 51',
      'Seite 1 von 1',
    ]) {
      expect(text).toContain(one);
    }
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it('bleibt auch bei langen Angeboten und langen Namen auf dem Papier', () => {
    const long = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenhalterung '.repeat(3).trim();
    const groups = Array.from({ length: 6 }, (_, g) =>
      group(
        `${long} ${g}`,
        ...Array.from({ length: 15 }, (_, i) =>
          item({
            name: i % 4 ? `Gerät ${i}` : long,
            description: i % 3 ? '' : 'Beschreibung mit einigen Wörtern. '.repeat(i * 3),
            priceCents: 9_999_999_99 / 100,
            quantity: 1000,
            discount: 12.5,
          }),
        ),
      ),
    );
    for (const font of Object.keys(fonts) as FontName[]) {
      const layout = { ...startTemplate.layout, font, fontSize: 'large' as const };
      const measure = measureWith(font);
      const { pages } = arrange({ layout, content: contentOf(groups) });
      expect(pages.length).toBeGreaterThan(3);
      for (const [i, marks] of pages.entries()) {
        expect(textsOn(marks)).toContain(`Seite ${i + 1} von ${pages.length}`);
        for (const mark of marks) {
          expect(mark.y).toBeLessThan(pageHeight);
          expect(mark.y).toBeGreaterThanOrEqual(0);
          const width =
            mark.type === 'text' ? measure(mark.text, mark.size, mark.isBold) : mark.width;
          const isRight = mark.type === 'text' && mark.align === 'right';
          const start = isRight ? mark.x - width : mark.x;
          expect(start).toBeGreaterThanOrEqual(0);
          expect(start + width).toBeLessThanOrEqual(pageWidth);
        }
      }
      // Der Tabellenkopf steht auf jeder Seite mit Positionen, jede Nummer genau einmal.
      const all = pages.map(textsOn);
      expect(all.slice(0, -1).every((texts) => texts.includes('Bezeichnung'))).toBe(true);
      expect(all.flat().filter((text) => text === '90')).toHaveLength(1);
    }
  });

  it('teilt eine Position, die höher ist als eine Seite', () => {
    const huge = item({ name: 'Riesig', description: Array(150).fill('Zeile').join('\n') });
    const { pages } = arrange({ content: contentOf([group('', huge)]) });
    expect(
      pages
        .map(textsOn)
        .flat()
        .filter((text) => text === 'Zeile'),
    ).toHaveLength(150);
    expect(pages.length).toBeGreaterThan(2);
  });

  it('zeigt die Rabattspalte nur, wenn es Rabatt gibt', () => {
    expect(allText()).not.toContain('Rabatt');
    const content = contentOf([group('', item({ discount: 5 }))]);
    expect(allText({ content })).toContain('Rabatt');
  });

  it('bricht zu lange Wörter um und behält Absätze', () => {
    const width = (text: string) => text.length;
    expect(wrapText('eins zwei drei', 9, width)).toEqual(['eins zwei', 'drei']);
    expect(wrapText('abcdefgh ij', 3, width)).toEqual(['abc', 'def', 'gh', 'ij']);
    expect(wrapText('a\n\nb', 9, width)).toEqual(['a', '', 'b']);
    expect(wrapText('', 9, width)).toEqual(['']);
  });

  it('macht aus jeder Schrift ein PDF', async () => {
    for (const font of Object.keys(fonts) as FontName[]) {
      const pages = arrange({ layout: { ...startTemplate.layout, font } });
      const pdf = await drawPdf(pages, { title: 'Test', author: 'Test', logo: null });
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.length).toBeLessThan(200_000);
    }
  });
});

describe('Farben', () => {
  it('nimmt für Schrift nur, was man lesen kann', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21);
    expect(readable('#ffff00', '#111111')).toBe('#111111');
    expect(readable('#00707a', '#111111')).toBe('#00707a');
    expect(textOn('#ffff00')).toBe('#111111');
    expect(textOn('#00707a')).toBe('#ffffff');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('Prüfung der Eingaben', () => {
  it('nimmt an, was der Editor schickt', () => {
    const content = contentOf([group('Ton', item({ source: { type: 'service', id: 'x' } }))]);
    expect(checkedContent(JSON.parse(JSON.stringify(content)))).toEqual(content);
    const template = checkedTemplate(JSON.parse(JSON.stringify(startTemplate)));
    expect({ id: 'start', ...template }).toEqual(startTemplate);
  });

  it.each([
    null,
    {},
    { ...contentOf([]), discount: 101 },
    { ...contentOf([]), discount: Number.NaN },
    contentOf([group('', item({ name: ' ' }))]),
    contentOf([group('', item({ quantity: -1 }))]),
    contentOf([group('', item({ priceCents: 1.5 }))]),
    contentOf([group('', item({ priceCents: 100_000_000, quantity: 100_000 }))]),
    contentOf([group('', { ...item(), unit: 'toString' as never })]),
    contentOf([group('', ...Array.from({ length: 501 }, () => item()))]),
  ])('lehnt Unbrauchbares ab (%#)', (content) => {
    expect(() => checkedContent(content)).toThrow(expect.objectContaining({ field: 'form' }));
  });

  it('nimmt als Farbe nur sechs Stellen, weil sie ungeprüft in Mails und SVG landet', () => {
    const layout = { ...startTemplate.layout, accent: 'red;background:url(x)' };
    expect(() => checkedTemplate({ ...startTemplate, layout })).toThrow('Farbe');
  });
});

describe('Texte', () => {
  it('setzt nur bekannte Platzhalter ein', () => {
    const values = { kunde: '{auftrag}', auftrag: 'Fest' } as Parameters<typeof fillIn>[1];
    expect(fillIn('{kunde} {auftrag} {toString} {x}', values)).toBe(
      '{auftrag} Fest {toString} {x}',
    );
  });

  it('wechseln mit der Vorlage, wenn niemand sie geändert hat', () => {
    const from = startTemplate.texts;
    const to = { ...from, payment: 'Bar', closing: { ...from.closing, quote: 'Bis bald' } };
    const texts = { ...contentOf([]).texts, payment: 'Eigene Vereinbarung' };
    expect(switchTexts(texts, 'quote', from, to)).toEqual({
      ...texts,
      closing: 'Bis bald',
      payment: 'Eigene Vereinbarung',
    });
  });
});
