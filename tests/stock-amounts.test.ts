import encodeQR from 'qr';
import { describe, expect, it } from 'vitest';
import { euroCents, factor, formatEuro, wholeNumber } from '../src/server/stock/amounts.ts';
import { codeIn, newCode } from '../src/server/stock/codes.ts';
import { labelAddress } from '../src/server/stock/label-model.ts';
import { rentalPriceCents, suggestedScale } from '../src/server/stock/pricing.ts';

describe('Beträge und Zahlen aus dem Formular', () => {
  it.each([
    ['75', 7500],
    ['75,5', 7550],
    ['75.50', 7550],
    ['1.290,00', 129000],
    ['1.290', 129000],
    ['1290,00 €', 129000],
    [' 0,07 ', 7],
    ['0', 0],
    ['', null],
  ])('liest „%s“ als %s Cent', (text, cents) => {
    expect(euroCents('preis', text)).toBe(cents);
  });

  it.each(['1.29,0', '12.90,00', '1,290.00', '7,555', '-5', 'abc', '1e3', '99999999'])(
    'lehnt „%s“ ab, statt zu raten',
    (text) => {
      expect(() => euroCents('preis', text)).toThrow(expect.objectContaining({ field: 'preis' }));
    },
  );

  it.each(['', '0', '2,5', '-1', '201', '1.5'])('nimmt „%s“ nicht als Anzahl', (text) => {
    expect(() => wholeNumber('anzahl', text, { min: 1, max: 200 })).toThrow();
  });

  it('liest Faktoren und zeigt Geld deutsch an', () => {
    expect(factor('f', '1,75')).toBe(1.75);
    expect(wholeNumber('anzahl', '1.200', { min: 0 })).toBe(1200);
    expect(formatEuro(129000).replace(/\s/g, ' ')).toBe('1.290,00 €');
  });
});

describe('Mietpreis über mehrere Tage', () => {
  const scale = { factors: [1, 1.5, 2], extraDayFactor: 0.25 };

  it.each([
    [1, 10000],
    [3, 30000],
    [30, 300000],
  ])('rechnet ohne Staffel Tagespreis mal %i Tage', (days, cents) => {
    expect(rentalPriceCents(10000, 'daily', days, scale)).toBe(cents);
  });

  it.each([
    [1, 10000],
    [2, 15000],
    [3, 20000],
    [4, 22500],
    [10, 37500],
  ])('nimmt mit Staffel für %i Tage den passenden Faktor', (days, cents) => {
    expect(rentalPriceCents(10000, 'scale', days, scale)).toBe(cents);
  });

  it('rundet auf ganze Cent, ohne dass sich Kommafehler einschleichen', () => {
    expect(rentalPriceCents(333, 'scale', 2, scale)).toBe(500);
    // 1,15 × 100 ergibt im Rechner 114,99999999999999.
    expect(rentalPriceCents(100, 'scale', 1, { factors: [1.15], extraDayFactor: 0 })).toBe(115);
  });

  it('schlägt eine Staffel vor, in der mehr Tage nie weniger kosten', () => {
    const prices = Array.from({ length: 30 }, (_, i) =>
      rentalPriceCents(10000, 'scale', i + 1, suggestedScale),
    );
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });
});

describe('Kennung auf dem Etikett', () => {
  it('ist zufällig und findet sich in jeder Schreibweise wieder', () => {
    const code = newCode();
    expect(newCode()).not.toBe(code);
    for (const text of [
      code,
      ` ${code.toUpperCase()} `,
      `https://crewstage.example.com/e/${code}`,
      `http://alte-adresse.example:8080/e/${code}/`,
      `HTTPS://CREWSTAGE.EXAMPLE.COM/e/${code.toUpperCase()}`,
      labelAddress('https://crewstage.example.com', code),
    ]) {
      expect(codeIn(text)).toBe(code);
    }
  });

  it('ergibt mit einer kurzen Domain einen QR-Code, der aufs Kabeletikett passt', () => {
    const address = labelAddress('https://buehnen-x.de', newCode());
    // 25 Felder zu 0,5 mm. Mit kleinen Buchstaben wären es 29 und damit 14,5 mm.
    expect(encodeQR(address, 'raw', { ecc: 'medium', border: 1 })).toHaveLength(25 + 2);
  });

  it.each(['', 'https://example.com/speisekarte', 'WIFI:S:Halle;;', '4012345678901'])(
    'erkennt in „%s“ keine',
    (text) => expect(codeIn(text)).toBeNull(),
  );
});
