/*
 * Aufbau neuer Geräte-IDs. Jede Firma legt ihn selbst fest, mit Platzhaltern zwischen Prozentzeichen.
 * Die Nummer steht immer am Ende: Dort zählt CrewStage weiter, und dort sucht es nach getippten Zahlen.
 */

/** Länger passt nicht lesbar auf das kleinste Etikett. */
export const maxTagLength = 20;
const maxShortCodeLength = 5;
const maxDigits = 6;

export const tagPlaceholders = {
  company: '%Kürzelfirma%',
  category: '%Gewerkkürzel%',
  number: '%Gerätenummer%',
} as const;

export const defaultTagPattern = `${tagPlaceholders.company}-${tagPlaceholders.category}-${tagPlaceholders.number}`;

const known: string[] = Object.values(tagPlaceholders);

/** Einheitliche Schreibweise: Groß oder klein ist bei Platzhaltern egal. */
export const cleanTagPattern = (pattern: string) =>
  pattern
    .normalize('NFC')
    .trim()
    .replace(
      /%[^%]*%/g,
      (part) => known.find((one) => one.toLowerCase() === part.toLowerCase()) ?? part,
    );

/** Was an einem Muster nicht stimmt. Erwartet die einheitliche Schreibweise. */
export function tagPatternProblem(pattern: string, companyCode: string): string | null {
  if (!pattern) return 'Trag ein, wie eure Geräte-IDs aufgebaut sind.';
  const used = pattern.match(/%[^%]*%/g) ?? [];
  const unknown = used.find((one) => !known.includes(one));
  if (unknown) return `Den Platzhalter ${unknown} gibt es nicht. Nimm einen der drei vorgegebenen.`;
  const fixed = pattern.replace(/%[^%]*%/g, '');
  if (fixed.includes('%')) return 'Vor und nach jedem Platzhalter gehört ein %.';
  const { company, category, number } = tagPlaceholders;
  if (pattern.indexOf(number) !== pattern.length - number.length) {
    return `${number} muss einmal vorkommen, und zwar ganz am Ende.`;
  }
  if (/[^A-Za-zÄÖÜäöü0-9 ._/-]/.test(fixed)) {
    return 'Nimm außer den Platzhaltern nur Buchstaben, Ziffern, Leerzeichen und - _ . /';
  }
  const count = (one: string) => used.filter((other) => other === one).length;
  const longest =
    fixed.length +
    count(company) * companyCode.length +
    count(category) * maxShortCodeLength +
    maxDigits;
  return longest > maxTagLength
    ? `Damit werden IDs zu lang für kleine Etiketten. Mehr als ${maxTagLength} Zeichen gehen nicht.`
    : null;
}

/** Alles vor der Nummer. null: Ein Kürzel fehlt, das im Muster vorkommt. */
export function tagPrefix(
  pattern: string,
  codes: { company: string; category: string },
): string | null {
  let prefix = pattern.slice(0, -tagPlaceholders.number.length);
  for (const key of ['company', 'category'] as const) {
    if (!prefix.includes(tagPlaceholders[key])) continue;
    if (!codes[key]) return null;
    prefix = prefix.replaceAll(tagPlaceholders[key], codes[key]);
  }
  return prefix;
}

export const paddedNumber = (number: number | string, digits: number) =>
  String(number).padStart(digits, '0');

/** So weit zählt eine Reihe: Zwei nach ABC-K-0009 kommt ABC-K-0011. */
export const tagAfter = (tag: string, steps: number) =>
  tag.replace(/\d+$/, (number) => paddedNumber(Number(number) + steps, number.length));
