import { describe, expect, it } from 'vitest';
import { addDays, clockTime, daysIn, formatMoment, formatPeriod } from '../src/server/dates.ts';
import {
  type Demand,
  demandOn,
  demandsOf,
  type OrderItem,
  peak,
} from '../src/server/orders/availability.ts';

const today = '2027-01-04';
const item = (values: Partial<OrderItem>): OrderItem => ({
  orderId: 'a',
  item: 'article:x',
  startsOn: '2027-01-07',
  endsOn: '2027-01-08',
  booked: 10,
  out: 0,
  brokenOut: 0,
  isSettling: false,
  ...values,
});
const needs = (values: Partial<OrderItem>, days: string[]) =>
  days.map((day) => demandOn(demandsOf(item(values), today), day));

describe('Tage', () => {
  it('rechnen über Monats-, Jahres- und Zeitumstellung hinweg', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(daysIn('2027-03-27', '2027-03-29')).toBe(3);
    expect(daysIn('2027-10-30', '2027-11-01')).toBe(3);
    expect(daysIn('2027-01-07', '2027-01-07')).toBe(1);
  });

  it('lesen sich wie gesprochen', () => {
    expect(formatPeriod('2027-01-07', '2027-01-10', today)).toBe('7. bis 10. Januar');
    expect(formatPeriod('2027-01-30', '2027-02-02', today)).toBe('30. Januar bis 2. Februar');
    expect(formatPeriod('2027-12-30', '2028-01-02', today)).toBe(
      '30. Dezember 2027 bis 2. Januar 2028',
    );
    expect(formatPeriod('2027-01-07', '2027-01-07', today)).toBe('7. Januar');
    expect(formatMoment('2027-01-07', '06:30:00', today)).toBe('Donnerstag, 7. Januar, 6:30 Uhr');
  });

  it('nehmen Uhrzeiten nur, wenn es sie gibt', () => {
    expect(clockTime('x', '06:30')).toBe('06:30');
    expect(clockTime('x', '06:30:15')).toBe('06:30');
    for (const wrong of ['', '24:00', '6:30', '12:60', '12:30 Uhr']) {
      expect(() => clockTime('x', wrong)).toThrow('Uhrzeit');
    }
  });
});

describe('Bedarf eines Auftrags', () => {
  it('gilt am ersten und letzten Tag und an keinem davor oder danach', () => {
    expect(needs({}, ['2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09'])).toEqual([
      0, 10, 10, 0,
    ]);
  });

  it('zählt mit, was über die Buchung hinaus oder schon vorher geladen ist', () => {
    expect(needs({ out: 12 }, [today, '2027-01-06', '2027-01-07', '2027-01-09'])).toEqual([
      12, 12, 12, 0,
    ]);
    expect(needs({ out: 4 }, [today, '2027-01-07'])).toEqual([4, 10]);
  });

  it('endet mit der Rückgabe', () => {
    const running = { startsOn: '2027-01-03', endsOn: '2027-01-08', isSettling: true };
    expect(needs({ ...running, out: 0 }, [today])).toEqual([0]);
    expect(needs({ ...running, out: 3 }, [today, '2027-01-09'])).toEqual([3, 0]);
  });

  it('läuft weiter, solange nach dem letzten Tag etwas fehlt', () => {
    const over = { startsOn: '2027-01-01', endsOn: '2027-01-02' };
    expect(needs({ ...over, out: 3, isSettling: true }, [today, '2027-08-01'])).toEqual([3, 3]);
    // Ohne einen Scan gilt der Auftrag als vorbei.
    expect(needs(over, [today])).toEqual([0]);
  });

  it('zählt nicht doppelt, was unterwegs kaputtgegangen ist', () => {
    expect(needs({ out: 9, brokenOut: 1 }, ['2027-01-07'])).toEqual([9]);
  });
});

describe('Höchster Bedarf', () => {
  const demand = (from: string, to: string | null, amount: number): Demand => ({
    orderId: from,
    item: 'article:x',
    amount,
    from,
    to,
  });

  it('findet den ersten Tag, an dem sich am meisten überschneidet', () => {
    const demands = [
      demand('2027-01-05', '2027-01-07', 4),
      demand('2027-01-07', '2027-01-09', 5),
      demand('2027-01-08', '2027-01-10', 3),
    ];
    expect(peak(demands, today, null)).toEqual({ day: '2027-01-07', amount: 9 });
    expect(peak(demands, '2027-01-08', '2027-01-20')).toEqual({ day: '2027-01-08', amount: 8 });
    expect(peak(demands, '2027-01-11', '2027-01-20').amount).toBe(0);
  });

  it('ist in einem Zeitraum, der schon vorbei ist, null', () => {
    expect(peak([demand('2027-01-01', null, 5)], '2027-01-04', '2027-01-02').amount).toBe(0);
  });
});
