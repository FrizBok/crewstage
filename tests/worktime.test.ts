import { describe, expect, it } from 'vitest';
import {
  absenceDays,
  coversLicense,
  dayHints,
  dayOf,
  entryPeriod,
  instantAt,
  timeOf,
  workedMinutes,
} from '../src/server/staff/worktime.ts';

const worked = (day: string, start: string, end: string, breakMinutes = 0) =>
  workedMinutes({ ...entryPeriod(day, start, end), breakMinutes });

describe('Uhrzeiten in deutscher Zeit', () => {
  it('kennt Winter und Sommer', () => {
    expect(instantAt('2027-01-04', '08:00').toISOString()).toBe('2027-01-04T07:00:00.000Z');
    expect(instantAt('2027-07-05', '08:00').toISOString()).toBe('2027-07-05T06:00:00.000Z');
  });

  it('liest Tag und Uhrzeit wieder heraus, auch kurz nach Mitternacht', () => {
    const late = instantAt('2027-07-05', '00:30');
    expect([dayOf(late), timeOf(late)]).toEqual(['2027-07-05', '00:30']);
  });

  it('nimmt bei der ausgefallenen Stunde die nächste und bei der doppelten die erste', () => {
    expect(timeOf(instantAt('2027-03-28', '02:30'))).toBe('03:30');
    expect(instantAt('2027-10-31', '02:30').toISOString()).toBe('2027-10-31T00:30:00.000Z');
  });
});

describe('Dauer', () => {
  it('zieht die Pause ab', () => {
    expect(worked('2027-01-04', '08:00', '17:00', 45)).toBe(8 * 60 + 15);
  });

  it('versteht ein früheres Ende als den nächsten Tag', () => {
    expect(worked('2027-01-04', '18:00', '02:30')).toBe(8 * 60 + 30);
    expect(worked('2027-01-31', '22:00', '04:00')).toBe(6 * 60);
  });

  it('zählt in den Nächten der Zeitumstellung die wirklichen Stunden', () => {
    expect(worked('2027-03-27', '22:00', '06:00')).toBe(7 * 60);
    expect(worked('2027-10-30', '22:00', '06:00')).toBe(9 * 60);
  });
});

describe('Hinweise zum Tag', () => {
  const day = (...entries: [start: string, end: string, breakMinutes?: number][]) =>
    dayHints(
      entries.map(([start, end, breakMinutes = 0]) => ({
        ...entryPeriod('2027-01-04', start, end),
        breakMinutes,
      })),
    );

  it('gibt es bis 6 Stunden nicht', () => {
    expect(day(['08:00', '14:00'])).toEqual([]);
  });

  it('verlangt über 6 Stunden 30 und über 9 Stunden 45 Minuten Pause', () => {
    expect(day(['08:00', '14:01'])).toEqual(['break']);
    expect(day(['08:00', '15:00', 29])).toEqual(['break']);
    expect(day(['08:00', '15:00', 30])).toEqual([]);
    expect(day(['08:00', '17:31', 30])).toEqual(['break']);
    expect(day(['08:00', '17:46', 45])).toEqual([]);
  });

  it('zählt Lücken ab 15 Minuten zwischen Einträgen als Pause', () => {
    expect(day(['13:00', '17:00'], ['08:00', '12:30'])).toEqual([]);
    expect(day(['08:00', '12:00'], ['12:14', '15:00'], ['15:14', '17:00'])).toEqual(['break']);
  });

  it('meldet mehr als 10 Stunden', () => {
    expect(day(['08:00', '18:45', 45])).toEqual([]);
    expect(day(['08:00', '18:46', 45])).toEqual(['long']);
    expect(day(['08:00', '20:00'])).toEqual(['break', 'long']);
  });
});

describe('Tage mit Abwesenheit', () => {
  // Der 4. Januar 2027 ist ein Montag.
  const absent = (kind: 'vacation' | 'sick' | 'other', startsOn: string, endsOn: string) => ({
    kind,
    startsOn,
    endsOn,
  });

  it('zählt Montag bis Freitag', () => {
    expect(absenceDays([absent('vacation', '2027-01-04', '2027-01-17')], '2027-01')).toEqual({
      vacation: 10,
      sick: 0,
      other: 0,
    });
  });

  it('zählt nur, was im Monat liegt', () => {
    const over = [absent('vacation', '2027-01-28', '2027-02-02')];
    expect(absenceDays(over, '2027-01').vacation).toBe(2);
    expect(absenceDays(over, '2027-02').vacation).toBe(2);
  });

  it('zählt krank statt Urlaub, nie beides', () => {
    expect(
      absenceDays(
        [
          absent('vacation', '2027-01-04', '2027-01-08'),
          absent('sick', '2027-01-06', '2027-01-07'),
        ],
        '2027-01',
      ),
    ).toEqual({ vacation: 3, sick: 2, other: 0 });
  });
});

describe('Führerschein', () => {
  it.each<[string[], string, boolean]>([
    [['B'], 'B', true],
    [['B'], 'C1', false],
    [['B96'], 'B', true],
    [['BE'], 'B96', true],
    [['C1'], 'B', true],
    [['C1'], 'C', false],
    [['C'], 'C1', true],
    [['C'], 'BE', false],
    [['C1E'], 'BE', true],
    [['C1E'], 'C', false],
    [['CE'], 'C1E', true],
    [['B', 'C1'], 'C1', true],
    [[], 'B', false],
    [[], '', true],
  ])('%j reicht für „%s“: %s', (classes, needed, expected) => {
    expect(coversLicense(classes, needed)).toBe(expected);
  });
});
