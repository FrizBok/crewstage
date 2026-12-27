import type { documentKind, documentStatus, serviceUnit } from '../../db/schema.ts';
import { InputError, optionalText, requiredText } from '../input.ts';

/*
 * Woraus ein Beleg besteht. Editor, Vorschau, PDF und Speicher benutzen dieselbe Beschreibung.
 * Geld in ganzen Cent, Mengen, Faktoren und Prozent mit höchstens zwei Nachkommastellen.
 */

export type DocumentKind = (typeof documentKind.enumValues)[number];
export type DocumentStatus = (typeof documentStatus.enumValues)[number];
export type ServiceUnit = (typeof serviceUnit.enumValues)[number];

export const documentKinds = [
  'quote',
  'confirmation',
  'delivery',
] as const satisfies DocumentKind[];
export const kindLabels: Record<DocumentKind, string> = {
  quote: 'Angebot',
  confirmation: 'Auftragsbestätigung',
  delivery: 'Lieferschein',
};

/** choice: in der Auswahl. short: hinter der Menge auf dem Beleg. */
export const units: Record<ServiceUnit, { choice: string; short: string }> = {
  hour: { choice: 'Stunde', short: 'Std.' },
  day: { choice: 'Tag', short: '' },
  flat: { choice: 'Pauschal', short: '' },
  kilometre: { choice: 'Kilometer', short: 'km' },
  piece: { choice: 'Stück', short: '' },
};
export const serviceUnits = Object.keys(units) as ServiceUnit[];

export interface Item {
  /** Nur innerhalb des Belegs eindeutig. */
  id: string;
  /** Woher die Position stammt. Material und Cases werden darüber mit dem Auftrag abgeglichen. */
  source: { type: 'article' | 'case' | 'service'; id: string } | null;
  name: string;
  description: string;
  quantity: number;
  unit: ServiceUnit;
  /** Je Einheit, bei Miettagen je Tag. null: noch keiner eingetragen. */
  priceCents: number | null;
  /** Miettage. null: Der Preis gilt für den ganzen Zeitraum. */
  days: number | null;
  /** Womit der Preis je Einheit malgenommen wird. */
  factor: number;
  /** Ob der Faktor aus der Mietstaffel folgt, wenn sich die Tage ändern. */
  usesScale: boolean;
  /** Rabatt in Prozent. */
  discount: number;
  /** Steht dabei, zählt aber nicht mit. */
  isOptional: boolean;
}

export interface Group {
  id: string;
  name: string;
  items: Item[];
}

export const textKinds = {
  intro: 'Einleitung',
  closing: 'Schlusstext',
  payment: 'Zahlungsbedingungen',
  terms: 'Geschäftsbedingungen',
};
export type TextKind = keyof typeof textKinds;
export type Texts = Record<TextKind, string>;

/** Zahlung und Geschäftsbedingungen gelten für Angebot und Bestätigung, ein Lieferschein hat keine. */
export const textsOf = (kind: DocumentKind): TextKind[] =>
  kind === 'delivery' ? ['intro', 'closing'] : ['intro', 'closing', 'payment', 'terms'];

export interface DocumentContent {
  groups: Group[];
  /** Rabatt auf alles, in Prozent. */
  discount: number;
  texts: Texts;
  /** Dauer des Auftrags beim letzten Abgleich. */
  orderDays: number;
}

export interface TemplateTexts {
  intro: Record<DocumentKind, string>;
  closing: Record<DocumentKind, string>;
  payment: string;
  terms: string;
}

export const fonts = {
  'open-sans': 'Open Sans',
  roboto: 'Roboto',
  lato: 'Lato',
  montserrat: 'Montserrat',
  'source-serif': 'Source Serif',
};
export type FontName = keyof typeof fonts;

export const looks = { plain: 'Schlicht', line: 'Linie', filled: 'Fläche' };
export const fontSizes = { small: 'Klein', normal: 'Mittel', large: 'Groß' };
export const sides = { left: 'Links', right: 'Rechts' };

/** Was sich ein- und ausschalten lässt. Die Reihenfolge auf dem Papier ist fest. */
export const layoutParts = {
  returnAddress: 'Absender über der Anschrift',
  contact: 'Ansprechpartner',
  event: 'Auftrag mit Zeitraum und Ort',
  groups: 'Überschriften der Gruppen',
  subtotals: 'Zwischensummen der Gruppen',
  descriptions: 'Beschreibung der Positionen',
  signature: 'Unterschrift für die Annahme',
  footer: 'Fußzeile mit Firmenangaben',
  pageNumbers: 'Seitenzahlen',
};
export type LayoutPart = keyof typeof layoutParts;

export const layoutColumns = {
  position: 'Positionsnummer',
  days: 'Miettage',
  unitPrice: 'Einzelpreis',
  total: 'Gesamtpreis',
};
export type LayoutColumn = keyof typeof layoutColumns;

export const logoHeights = [8, 30] as const;

export interface Layout {
  /** Farben als #rrggbb. */
  accent: string;
  ink: string;
  font: FontName;
  fontSize: keyof typeof fontSizes;
  look: keyof typeof looks;
  hasLogo: boolean;
  logoSide: keyof typeof sides;
  /** In Millimetern. */
  logoHeight: number;
  parts: Record<LayoutPart, boolean>;
  columns: Record<LayoutColumn, boolean>;
}

export interface DocumentTemplate {
  id: string;
  name: string;
  layout: Layout;
  texts: TemplateTexts;
  validDays: number;
  isDefault: boolean;
}

/** Womit eine Firma beginnt. Sie wird erst gespeichert, wenn jemand sie ändert. */
export const startTemplate: DocumentTemplate = {
  id: 'start',
  name: 'Standard',
  isDefault: true,
  validDays: 14,
  layout: {
    accent: '#00707a',
    ink: '#1a2233',
    font: 'open-sans',
    fontSize: 'normal',
    look: 'line',
    hasLogo: true,
    logoSide: 'left',
    logoHeight: 18,
    parts: {
      returnAddress: true,
      contact: true,
      event: true,
      groups: true,
      subtotals: true,
      descriptions: true,
      signature: true,
      footer: true,
      pageNumbers: true,
    },
    columns: { position: true, days: true, unitPrice: true, total: true },
  },
  texts: {
    intro: {
      quote:
        '{anrede}\n\nvielen Dank für Ihre Anfrage. Für {auftrag} bieten wir Ihnen Folgendes an:',
      confirmation:
        '{anrede}\n\nvielen Dank für Ihren Auftrag. Wir bestätigen Ihnen für {auftrag}:',
      delivery: 'Für {auftrag} übergeben wir Ihnen:',
    },
    closing: {
      quote:
        'Das Angebot gilt bis zum {gueltig_bis}. Bis zu Ihrer Zusage ist das Material für Sie vorgemerkt, aber noch nicht fest gebucht.\n\nFreundliche Grüße\n{ansprechpartner}',
      confirmation:
        'Stimmt etwas nicht? Dann melden Sie sich bitte gleich bei uns.\n\nFreundliche Grüße\n{ansprechpartner}',
      delivery:
        'Bitte prüfen Sie bei der Übergabe, ob alles vollständig und ohne sichtbare Schäden ist.',
    },
    payment: 'Zahlbar innerhalb von 14 Tagen nach Erhalt der Rechnung ohne Abzug.',
    terms: '',
  },
};

/** Was in Texten für den jeweiligen Beleg eingesetzt wird. */
export const placeholders = {
  anrede: 'Anrede',
  kunde: 'Kunde',
  auftrag: 'Auftrag',
  zeitraum: 'Zeitraum',
  ort: 'Ort',
  nummer: 'Nummer',
  gueltig_bis: 'Gültig bis',
  ansprechpartner: 'Ansprechpartner',
  firma: 'Firma',
};
export type Placeholder = keyof typeof placeholders;

/** Unbekanntes in geschweiften Klammern bleibt stehen, wie es ist. */
export const fillIn = (text: string, values: Record<Placeholder, string>) =>
  text
    .replace(/\{([a-z_]+)\}/g, (all, name: string) =>
      Object.hasOwn(values, name) ? values[name as Placeholder] : all,
    )
    .trim();

/** Die Texte einer Vorlage, mit denen ein Beleg dieser Art beginnt. */
export const startTexts = ({ intro, closing, payment, terms }: TemplateTexts, kind: DocumentKind) =>
  ({
    intro: intro[kind],
    closing: closing[kind],
    payment: kind === 'delivery' ? '' : payment,
    terms: kind === 'delivery' ? '' : terms,
  }) satisfies Texts;

/** Beim Wechsel der Vorlage ziehen Texte mit, die niemand geändert hat. */
export function switchTexts(
  texts: Texts,
  kind: DocumentKind,
  from: TemplateTexts,
  to: TemplateTexts,
): Texts {
  const before = startTexts(from, kind);
  const after = startTexts(to, kind);
  const pick = (one: TextKind) => (texts[one] === before[one] ? after[one] : texts[one]);
  return {
    intro: pick('intro'),
    closing: pick('closing'),
    payment: pick('payment'),
    terms: pick('terms'),
  };
}

/* Prüfung dessen, was aus dem Browser kommt. Felder kennt der Editor, deshalb melden sie „form“. */

export const limits = { groups: 50, items: 500, name: 200, description: 2000, text: 10_000 };
const maxCents = 100_000_000;
/** Bis hierhin bleiben alle Summen auf den Cent genau. */
const maxTotalCents = 100_000_000_000;

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
const list = (value: unknown, max: number, message: string): unknown[] => {
  if (!Array.isArray(value) || value.length > max) throw new InputError('form', message);
  return value;
};
const oneOf = <T extends string>(value: unknown, options: Record<T, unknown>): T => {
  if (typeof value !== 'string' || !Object.hasOwn(options, value)) throw broken();
  return value as T;
};
const broken = () => new InputError('form', 'Das ließ sich nicht lesen. Lade die Seite neu.');

function amount(value: unknown, label: string, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
    throw new InputError(
      'form',
      `${label}: Trag eine Zahl bis ${max.toLocaleString('de-DE')} ein.`,
    );
  }
  return Math.round(value * 100) / 100;
}

/** Ein langer Text; Zeilenumbrüche aus Windows werden vereinheitlicht. */
const longText = (value: unknown, max: number) =>
  optionalText('form', typeof value === 'string' ? value.replaceAll('\r\n', '\n') : '', max);

export function checkedContent(input: unknown): DocumentContent {
  const { groups, discount, texts, orderDays } = record(input);
  const checked = list(groups, limits.groups, `Mehr als ${limits.groups} Gruppen gehen nicht.`).map(
    (one): Group => {
      const { id, name, items } = record(one);
      return {
        id: requiredText('form', id, 'Lade die Seite neu.', 60),
        name: optionalText('form', name, limits.name),
        items: list(items, limits.items, `Mehr als ${limits.items} Positionen gehen nicht.`).map(
          checkedItem,
        ),
      };
    },
  );
  if (checked.reduce((all, one) => all + one.items.length, 0) > limits.items) {
    throw new InputError('form', `Mehr als ${limits.items} Positionen gehen nicht.`);
  }
  const text = record(texts);
  return {
    groups: checked,
    discount: amount(discount, 'Rabatt', 100),
    texts: {
      intro: longText(text.intro, limits.text),
      closing: longText(text.closing, limits.text),
      payment: longText(text.payment, limits.text),
      terms: longText(text.terms, limits.text),
    },
    orderDays: amount(orderDays, 'Tage', 366),
  };
}

function checkedItem(input: unknown): Item {
  const one = record(input);
  const name = requiredText(
    'form',
    one.name,
    'Jede Position braucht eine Bezeichnung.',
    limits.name,
  );
  const source = record(one.source);
  const cents = one.priceCents;
  if (cents !== null && (!Number.isInteger(cents) || Math.abs(cents as number) > maxCents)) {
    throw new InputError('form', `${name}: Der Preis ist zu groß.`);
  }
  const quantity = amount(one.quantity, `${name}, Menge`, 100_000);
  const factor = amount(one.factor, `${name}, Faktor`, 1000);
  if (Math.abs((cents as number | null) ?? 0) * quantity * factor > maxTotalCents) {
    throw new InputError('form', `${name}: Der Betrag ist zu groß.`);
  }
  return {
    id: requiredText('form', one.id, 'Lade die Seite neu.', 60),
    source: one.source
      ? {
          type: oneOf(source.type, { article: 1, case: 1, service: 1 }),
          id: requiredText('form', source.id, 'Lade die Seite neu.', 60),
        }
      : null,
    name,
    description: longText(one.description, limits.description),
    quantity,
    unit: oneOf(one.unit, units),
    priceCents: cents as number | null,
    days: one.days === null ? null : Math.round(amount(one.days, `${name}, Tage`, 366)),
    factor,
    usesScale: one.usesScale === true,
    discount: amount(one.discount, `${name}, Rabatt`, 100),
    isOptional: one.isOptional === true,
  };
}

export function checkedTemplate(input: unknown): Omit<DocumentTemplate, 'id'> {
  const { name, layout, texts, validDays, isDefault } = record(input);
  const one = record(layout);
  const text = record(texts);
  const perKind = (value: unknown): Record<DocumentKind, string> => {
    const all = record(value);
    return {
      quote: longText(all.quote, limits.text),
      confirmation: longText(all.confirmation, limits.text),
      delivery: longText(all.delivery, limits.text),
    };
  };
  const days = amount(validDays, 'Gültigkeit in Tagen', 365);
  if (!Number.isInteger(days) || days < 1) {
    throw new InputError('form', 'Ein Angebot gilt mindestens einen und höchstens 365 Tage.');
  }
  return {
    name: requiredText('form', name, 'Gib der Vorlage einen Namen.', 60),
    layout: {
      accent: colour(one.accent),
      ink: colour(one.ink),
      font: oneOf(one.font, fonts),
      fontSize: oneOf(one.fontSize, fontSizes),
      look: oneOf(one.look, looks),
      hasLogo: one.hasLogo === true,
      logoSide: oneOf(one.logoSide, sides),
      logoHeight: Math.min(
        Math.max(amount(one.logoHeight, 'Logo', 100), logoHeights[0]),
        logoHeights[1],
      ),
      parts: switches(one.parts, layoutParts),
      columns: switches(one.columns, layoutColumns),
    },
    texts: {
      intro: perKind(text.intro),
      closing: perKind(text.closing),
      payment: longText(text.payment, limits.text),
      terms: longText(text.terms, limits.text),
    },
    validDays: days,
    isDefault: isDefault === true,
  };
}

const colour = (value: unknown) => {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) {
    throw new InputError('form', 'Trag die Farbe als sechs Stellen ein, zum Beispiel #00707a.');
  }
  return value.toLowerCase();
};

function switches<T extends string>(value: unknown, names: Record<T, string>): Record<T, boolean> {
  const all = record(value);
  return Object.fromEntries(Object.keys(names).map((name) => [name, all[name] === true])) as Record<
    T,
    boolean
  >;
}
