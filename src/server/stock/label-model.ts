import { InputError, optionalText, requiredText } from '../input.ts';

/*
 * Woraus ein Etikett besteht. Editor, Zeichnung und Speicher benutzen dieselbe Beschreibung.
 * Alle Maße in Millimetern, Schriftgrößen in Punkt.
 */

export const placeNames = { head: 'Oben', main: 'Links', side: 'Rechts', foot: 'Unten' };
export type Place = keyof typeof placeNames;
export const places = Object.keys(placeNames) as Place[];

const alignments = ['left', 'center', 'right'] as const;
const captionPlaces = ['above', 'before', 'none'] as const;
const resolutions = [203, 300] as const;

/** Schriften für Etiketten, geladen über styles/label-fonts.css. */
export const labelFonts = {
  funnel: { name: 'Funnel', family: 'Funnel Sans' },
  archivo: { name: 'Archivo', family: 'Archivo' },
  mono: { name: 'Mono', family: 'JetBrains Mono' },
} as const;
export type LabelFont = keyof typeof labelFonts;
const fonts = Object.keys(labelFonts) as LabelFont[];

export type Align = (typeof alignments)[number];
export type CaptionPlace = (typeof captionPlaces)[number];

export interface Block {
  /** Nur innerhalb der Vorlage eindeutig. */
  id: string;
  type: BlockType;
  place: Place;
  /** Schriftgröße in Punkt, beim Logo die Höhe und beim QR-Code die Kantenlänge in Millimetern. */
  size: number;
  align: Align;
  font: LabelFont;
  bold: boolean;
  /** So viele Zeilen darf ein Text höchstens haben. */
  lines: number;
  caption: string;
  captionAt: CaptionPlace;
  /** Freier Platz in der Spalte kommt über diesen Baustein. */
  push: boolean;
  /** Mit Rahmen, wie ein Schild. */
  badge: boolean;
  /** Nur beim freien Text. */
  text: string;
}

interface BlockKind {
  name: string;
  /** Bilder haben eine Größe in Millimetern, eine Linie hat keine. */
  shape: 'text' | 'image' | 'line';
  range: readonly [min: number, max: number];
  hasCaption?: boolean;
  hasBadge?: boolean;
  /** Darf mehrmals auf ein Etikett. */
  isRepeatable?: boolean;
  /** Womit ein neuer Baustein beginnt. */
  start: Partial<Block> & { place: Place };
}

const fontRange = [5.5, 36] as const;

export const blockKinds = {
  logo: {
    name: 'Logo',
    shape: 'image',
    range: [3, 30],
    start: { place: 'head', size: 5.5 },
  },
  company: {
    name: 'Firmenname',
    shape: 'text',
    range: fontRange,
    hasCaption: true,
    start: {
      place: 'head',
      size: 9,
      bold: true,
      lines: 2,
      caption: 'Eigentum von',
      captionAt: 'above',
    },
  },
  group: {
    name: 'Gewerk',
    shape: 'text',
    range: fontRange,
    hasBadge: true,
    start: { place: 'head', size: 6.5, bold: true, badge: true, align: 'right' },
  },
  title: {
    name: 'Gerätename',
    shape: 'text',
    range: fontRange,
    start: { place: 'main', size: 11, bold: true, lines: 3 },
  },
  length: {
    name: 'Länge',
    shape: 'text',
    range: fontRange,
    start: { place: 'main', size: 15, bold: true },
  },
  description: {
    name: 'Beschreibung',
    shape: 'text',
    range: fontRange,
    start: { place: 'main', size: 7 },
  },
  tag: {
    name: 'Geräte-ID',
    shape: 'text',
    range: fontRange,
    hasCaption: true,
    start: { place: 'main', size: 12, bold: true, caption: 'GERÄTE-ID', captionAt: 'above' },
  },
  serial: {
    name: 'Seriennummer',
    shape: 'text',
    range: fontRange,
    hasCaption: true,
    start: { place: 'main', size: 7, caption: 'SN', captionAt: 'before' },
  },
  phone: {
    name: 'Bei Fund',
    shape: 'text',
    range: fontRange,
    hasCaption: true,
    start: { place: 'main', size: 7, caption: 'Bei Fund:', captionAt: 'before' },
  },
  code: {
    name: 'QR-Code',
    shape: 'image',
    range: [8, 45],
    start: { place: 'side', size: 14.5, push: true },
  },
  text: {
    name: 'Freier Text',
    shape: 'text',
    range: fontRange,
    isRepeatable: true,
    start: { place: 'main', size: 7, lines: 2, text: 'Vor dem Öffnen Netz trennen' },
  },
  line: {
    name: 'Trennlinie',
    shape: 'line',
    range: [0, 0],
    isRepeatable: true,
    start: { place: 'main', push: true },
  },
  divider: {
    name: 'Senkrechter Strich',
    shape: 'line',
    range: [0, 0],
    start: { place: 'side' },
  },
} as const satisfies Record<string, BlockKind>;

export type BlockType = keyof typeof blockKinds;
export const blockTypes = Object.keys(blockKinds) as BlockType[];
export const kindOf = (type: BlockType): BlockKind => blockKinds[type];

export interface LabelTemplate {
  id: string;
  name: string;
  width: number;
  height: number;
  margin: number;
  /** Auflösung des Druckers in Punkten je Zoll. */
  dpi: number;
  blocks: Block[];
  /** Gilt für alles, wofür es keine eigene Vorgabe gibt. */
  isDefault: boolean;
  /** Gilt für Kabel. Ohne sie nehmen auch Kabel den Standard. */
  isCableDefault: boolean;
}

/** Eine selbst angelegte Etikettengröße. */
export interface LabelSize {
  id: string;
  name: string;
  width: number;
  height: number;
}

/** Was eine Firma an Etiketten eingerichtet hat. */
export interface LabelSetup {
  templates: LabelTemplate[];
  sizes: LabelSize[];
}

/**
 * Trennt die Länge am Ende einer Bezeichnung ab: „HDMI-Kabel 5 m“ sind „HDMI-Kabel“ und „5 m“. So muss
 * sie niemand ein zweites Mal eintragen.
 */
export function splitLength(name: string): { kind: string; length: string } {
  const [, kind, amount, unit] =
    /^(.*[^\s,–-])\s*[,–-]?\s+(\d+(?:[.,]\d+)?)\s?(m|cm)$/.exec(name.trim()) ?? [];
  return kind ? { kind, length: `${amount} ${unit}` } : { kind: name, length: '' };
}

/**
 * Was im QR-Code steht. In Großbuchstaben braucht dieselbe Adresse weniger und damit größere Felder,
 * das macht ihn auf kleinen Etiketten lesbar. Ältere Etiketten tragen sie klein, beides gilt.
 */
export const labelAddress = (baseUrl: string, code: string) => `${baseUrl}/e/${code}`.toUpperCase();

export const sideRange = [10, 150] as const;
export const marginRange = [0, 6] as const;
export const textLimits = { name: 40, text: 80, caption: 30 };
const maxBlocks = 40;

export function newBlock(id: string, type: BlockType, more: Partial<Block> = {}): Block {
  return {
    size: 0,
    align: 'left',
    font: 'funnel',
    bold: false,
    lines: 1,
    caption: '',
    captionAt: 'none',
    push: false,
    badge: false,
    text: '',
    ...kindOf(type).start,
    ...more,
    id,
    type,
  };
}

const startTemplate = (
  id: string,
  name: string,
  size: { width: number; height: number; margin: number },
  blocks: [BlockType, Partial<Block>?][],
): LabelTemplate => ({
  id,
  name,
  ...size,
  dpi: 300,
  blocks: blocks.map(([type, more], i) => newBlock(`${i + 1}`, type, more)),
  isDefault: false,
  isCableDefault: false,
});

/** Damit beginnt jede Firma, bis sie selbst etwas speichert. */
export const startTemplates: LabelTemplate[] = [
  {
    ...startTemplate('geraet', 'Gerät', { width: 50, height: 30, margin: 1.5 }, [
      ['logo', { size: 5 }],
      ['company', { size: 9, font: 'archivo', lines: 1, captionAt: 'none' }],
      ['group', { size: 6, font: 'mono', bold: false }],
      ['title', { size: 11, font: 'archivo', lines: 2 }],
      ['description', { size: 7, font: 'archivo', lines: 2 }],
      // Die Linie endet vor dem QR-Code, der rundum Weiß braucht.
      ['line'],
      ['code', { size: 13 }],
      ['tag', { place: 'foot', size: 9.5, font: 'mono' }],
      [
        'phone',
        {
          place: 'foot',
          size: 6.5,
          font: 'mono',
          bold: true,
          align: 'right',
          caption: 'EIGENTUM · BEI FUND',
          captionAt: 'above',
        },
      ],
    ]),
    isDefault: true,
  },
  startTemplate('klein', 'Klein, nur ID und Code', { width: 40, height: 20, margin: 1.5 }, [
    ['title', { size: 9, lines: 2 }],
    ['tag', { size: 9, push: true, captionAt: 'none' }],
    ['company', { place: 'main', size: 6, bold: false, lines: 1, captionAt: 'none' }],
    ['code'],
  ]),
  // Kabel werden gezählt statt gescannt. Gebraucht wird die Nummer zum Ablesen bei der Prüfung.
  {
    ...startTemplate('kabel', 'Kabel', { width: 30, height: 15, margin: 1 }, [
      ['logo', { size: 3 }],
      ['company', { size: 6.5, font: 'archivo', lines: 1, captionAt: 'none' }],
      ['length', { size: 13, font: 'archivo' }],
      ['divider'],
      ['title', { place: 'side', size: 8.5, font: 'archivo', lines: 1 }],
      ['tag', { place: 'side', size: 7, font: 'mono', captionAt: 'none', push: true }],
      ['line', { place: 'foot' }],
      ['phone', { place: 'foot', size: 7, font: 'mono', bold: true, captionAt: 'none' }],
    ]),
    isCableDefault: true,
  },
  startTemplate('case', 'Case, hochkant', { width: 50, height: 80, margin: 2.5 }, [
    ['logo', { size: 7 }],
    ['company'],
    ['line', { push: false }],
    ['group', { place: 'main', size: 9, align: 'center' }],
    ['title', { size: 18, align: 'center' }],
    ['description', { size: 9, align: 'center', lines: 2 }],
    ['code', { place: 'main', size: 32, align: 'center' }],
    ['tag', { size: 14, align: 'center', captionAt: 'none' }],
    ['phone', { place: 'foot', size: 8, align: 'center' }],
  ]),
];

/** Die gewünschte Vorlage, sonst die übliche für Kabel oder für alles andere. */
export const templateFor = (
  templates: LabelTemplate[],
  isCable: boolean,
  wanted?: string,
): LabelTemplate =>
  templates.find((one) => one.id === wanted) ??
  (isCable ? templates.find((one) => one.isCableDefault) : undefined) ??
  templates.find((one) => one.isDefault) ??
  templates[0]!;

/* Prüfung vor dem Speichern. Der Editor lässt nichts Falsches zu, verlassen darf sich niemand darauf. */

const broken = () =>
  new InputError('form', 'Mit dieser Vorlage stimmt etwas nicht. Lade die Seite neu.');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function numberIn(value: unknown, [min, max]: readonly [number, number]): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) throw broken();
  return Math.round(value * 10) / 10;
}

function oneOf<T>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) throw broken();
  return value as T;
}

function checkedBlock(input: unknown): Block {
  if (!isRecord(input)) throw broken();
  const type = oneOf(input.type, blockTypes);
  const id = optionalText('form', input.id, 40);
  if (!id) throw broken();
  return {
    id,
    type,
    place: oneOf(input.place, places),
    size: numberIn(input.size, kindOf(type).range),
    align: oneOf(input.align, alignments),
    font: oneOf(input.font ?? 'funnel', fonts),
    bold: input.bold === true,
    lines: oneOf(input.lines, [1, 2, 3]),
    caption: optionalText('form', input.caption, textLimits.caption),
    captionAt: oneOf(input.captionAt, captionPlaces),
    push: input.push === true,
    badge: input.badge === true,
    text: optionalText('form', input.text, textLimits.text),
  };
}

export function checkedTemplate(input: unknown): Omit<LabelTemplate, 'id'> {
  if (!isRecord(input) || !Array.isArray(input.blocks) || input.blocks.length > maxBlocks) {
    throw broken();
  }
  const blocks = input.blocks.map(checkedBlock);
  if (new Set(blocks.map((block) => block.id)).size < blocks.length) throw broken();
  return {
    name: requiredText('form', input.name, 'Gib jeder Vorlage einen Namen.', textLimits.name),
    width: numberIn(input.width, sideRange),
    height: numberIn(input.height, sideRange),
    margin: numberIn(input.margin, marginRange),
    dpi: oneOf(input.dpi, resolutions),
    blocks,
    isDefault: input.isDefault === true,
    isCableDefault: input.isCableDefault === true,
  };
}

export function checkedSize(input: unknown): Omit<LabelSize, 'id'> {
  if (!isRecord(input)) throw broken();
  return {
    name: requiredText('form', input.name, 'Gib jeder Größe einen Namen.', textLimits.name),
    width: numberIn(input.width, sideRange),
    height: numberIn(input.height, sideRange),
  };
}
