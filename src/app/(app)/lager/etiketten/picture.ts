import encodeQR from 'qr';
import {
  type Block,
  type BlockType,
  kindOf,
  labelFonts,
  type LabelTemplate,
  type Place,
  splitLength,
} from '../../../../server/stock/label-model.ts';
import type { Label } from '../../../../server/stock/labels.ts';
import { logoInk, textInk } from './ink.ts';

/*
 * Setzt ein Etikett aus Bausteinen und zeichnet es Punkt für Punkt in der Auflösung des Druckers. So
 * sitzt jedes Feld des QR-Codes auf ganzen Druckpunkten, und Vorschau, Ausdruck und Bild sind gleich.
 *
 * „head“ und „foot“ sind Zeilen über die ganze Breite, eine Trennlinie liegt dort darüber oder darunter. Dazwischen liegen die Spalten „main“ (links)
 * und „side“ (rechts, so breit wie ihr Inhalt). Alle Maße in Millimetern, Schriftgrößen in Punkt.
 */

export interface Sender {
  name: string;
  phone: string;
  logoUrl: string | null;
}

/** Was auf den Bausteinen steht. Leeres lässt den Baustein weg. */
export type LabelData = Record<
  Exclude<BlockType, 'logo' | 'code' | 'text' | 'line' | 'divider' | 'length'>,
  string
> & {
  url: string;
  /** Ersetzt „GERÄTE-ID“, wo die Nummer etwas anderes ist. */
  tagCaption?: string;
};

export function dataOf(label: Label & { url: string }, sender: Sender): LabelData {
  const isDevice = label.type === 'device';
  return {
    company: sender.name,
    phone: sender.phone,
    group: label.group,
    title: label.title,
    description: label.description,
    tag: isDevice ? label.detail : label.code,
    tagCaption: label.tag ? undefined : isDevice ? 'GERÄT' : 'KENNUNG',
    serial: label.serial,
    url: label.url,
  };
}

/** Text eines Bausteins. Wo die Länge für sich steht, fehlt sie im Namen. */
export function textOf(block: Block, blocks: Block[], data: LabelData): string {
  if (block.type === 'text') return block.text;
  if (block.type === 'length') return splitLength(data.title).length;
  if (block.type === 'title' && blocks.some((one) => one.type === 'length')) {
    return splitLength(data.title).kind;
  }
  return block.type in data ? data[block.type as keyof typeof data]! : '';
}

/** Wo ein Baustein auf dem Etikett liegt. */
export interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Issue {
  /**
   * Mit „danger“ fehlt etwas auf dem Etikett oder der QR-Code ist nicht zu lesen. „hint“ kann gewollt
   * sein und steht deshalb nur im Editor.
   */
  level: 'hint' | 'warning' | 'danger';
  /** Baustein, um den es geht. */
  id?: string;
  text: string;
  /** Was der Editor auf Knopfdruck ändern kann. */
  fix?: { size: number } | 'add-code' | 'margin';
}

const mmPerInch = 25.4;
const mmPerPoint = mmPerInch / 72;
const smallestText = 5.5;
const usualGaps = { row: 1.2, stack: 0.55, line: 0.9, area: 1.1 };
/** Auf sehr niedrigen Etiketten zählt jeder Zehntelmillimeter. */
const tightGaps = { row: 1, stack: 0.3, line: 0.4, area: 0.6 };
const lowHeight = 18;
const lineThickness = 0.25;
/** Größe eines Felds im QR-Code: Ab 0,4 mm lesen ihn Handykameras sicher, unter 0,3 mm nicht mehr. */
const goodCell = 0.4;
const usableCell = 0.3;
/** So viele Felder Weiß verlangt die Norm rund um den Code. */
const quietCells = 4;

/** Ein Baustein mit seiner Größe, bevor feststeht, wo er liegt. */
interface Item {
  block: Block;
  width: number;
  height: number;
  text?: {
    points: number;
    lines: string[];
    isCut: boolean;
    caption: string;
    captionHeight: number;
  };
  /** Größe eines Felds in Druckpunkten und ob der Platz die gewünschte Größe verhindert. */
  code?: { cell: number; isLimited: boolean };
  /** Abstand, den der QR-Code zu allem anderen braucht. */
  quiet: number;
}

const isLine = ({ block }: { block: Block }) => block.type === 'line';

/** Alles, was vor dem ersten Zeichnen geladen sein muss. */
export async function loadParts(logoUrl: string | null): Promise<HTMLImageElement | null> {
  const fonts = Object.values(labelFonts).flatMap(({ family }) =>
    [500, 700].map((weight) => document.fonts.load(`${weight} 20px "${family}"`)),
  );
  await Promise.all(fonts);
  if (!logoUrl) return null;
  const logo = new Image();
  logo.src = logoUrl;
  // Ohne Logo ist das Etikett immer noch brauchbar.
  return logo.decode().then(
    () => logo,
    () => null,
  );
}

export function drawLabel(
  canvas: HTMLCanvasElement,
  template: LabelTemplate,
  data: LabelData,
  logo: HTMLImageElement | null,
): { boxes: Box[]; issues: Issue[] } {
  const { width, height, margin, dpi } = template;
  const gaps = height < lowHeight ? tightGaps : usualGaps;
  const dots = (mm: number) => Math.round((mm * dpi) / mmPerInch);
  const mm = (count: number) => (count * mmPerInch) / dpi;
  /** So viele ganze Druckpunkte braucht ein Feld des QR-Codes mindestens. */
  const cellDots = (size: number) => Math.ceil((size * dpi) / mmPerInch);
  canvas.width = dots(width);
  canvas.height = dots(height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000000';

  const boxes: Box[] = [];
  const issues: Issue[] = [];
  /** Kommt erst nach der Schrift aufs Etikett, denn dort gelten andere Grenzen für Schwarz. */
  const images: (() => void)[] = [];
  const inner = width - margin * 2;
  // Den Rand legt das Etikett selbst an; ganz ohne gibt die Bibliothek den Code nicht her.
  const codeRows = encodeQR(data.url, 'raw', { ecc: 'medium', border: 1 })
    .slice(1, -1)
    .map((row) => row.slice(1, -1));

  const setFont = (points: number, { font }: Block, isBold: boolean) => {
    const pixels = (points * mmPerPoint * dpi) / mmPerInch;
    context.font = `${isBold ? 700 : 500} ${pixels}px "${labelFonts[font].family}", sans-serif`;
  };
  const measure = (text: string) => mm(context.measureText(text).width);
  const captionSize = (points: number) => Math.max(smallestText, Math.min(points * 0.6, 8));

  /** Größte Schrift, mit der der Text passt. Reicht auch die kleinste nicht, endet er mit „…“. */
  function fitText(text: string, block: Block, max: number, scale: number) {
    const from = Math.max(smallestText, block.size * scale);
    const to = Math.max(smallestText, Math.min(from, block.size * 0.65));
    for (let count = 1; count <= block.lines; count++) {
      // Lieber eine Zeile mehr als sehr kleine Schrift.
      const nearly = Math.max(to, from * 0.85);
      // Und lieber etwas kleiner als am Bindestrich getrennt.
      for (const [mayHyphenate, floor] of [
        [false, nearly],
        [true, count === block.lines ? to : nearly],
      ] as const) {
        for (let points = from; points >= floor - 0.01; points -= 0.5) {
          setFont(points, block, block.bold);
          const lines = wrap(text, max, measure, mayHyphenate);
          if (lines.length <= count && lines.every((line) => measure(line) <= max + 0.01)) {
            return { points, lines, isCut: false };
          }
        }
      }
    }
    setFont(to, block, block.bold);
    const wrapped = wrap(text, max, measure);
    // Am Bindestrich Getrenntes gehört ohne Leerzeichen wieder zusammen.
    const rejoin = (start: string, line: string) =>
      text.includes(start + line) ? start + line : `${start} ${line}`;
    const kept = [
      ...wrapped.slice(0, block.lines - 1),
      wrapped.slice(block.lines - 1).reduce(rejoin, ''),
    ].filter(Boolean);
    return { points: to, lines: kept.map((line) => shorten(line, max, measure)), isCut: true };
  }

  /** null: Dazu gibt es bei diesem Gerät nichts. */
  function layOut(block: Block, max: number, scale: number, maxHeight: number): Item | null {
    if (block.type === 'line') return { block, width: max, height: lineThickness, quiet: 0 };
    if (block.type === 'divider') return { block, width: lineThickness, height: 0, quiet: 0 };
    if (block.type === 'logo') {
      if (!logo) return null;
      const factor = Math.min(
        block.size / logo.naturalHeight,
        max / logo.naturalWidth,
        maxHeight / logo.naturalHeight,
      );
      const size = { width: logo.naturalWidth * factor, height: logo.naturalHeight * factor };
      return { block, ...size, quiet: 0 };
    }
    if (block.type === 'code') {
      const cells = codeRows.length;
      const cell = Math.max(
        1,
        Math.floor(dots(Math.min(block.size, max, maxHeight)) / cells + 0.02),
      );
      return {
        block,
        width: mm(cell * cells),
        height: mm(cell * cells),
        code: { cell, isLimited: Math.min(max, maxHeight) < block.size - 0.1 },
        quiet: mm(cell * quietCells),
      };
    }
    const content = textOf(block, template.blocks, data);
    if (!content) return null;
    const caption = (block.type === 'tag' && data.tagCaption) || block.caption;
    const before = block.captionAt === 'before' ? `${caption} ` : '';
    const padding = block.badge ? 3 : 0;
    const shown = (before + (block.badge ? content.toUpperCase() : content)).trim();
    const fitted = fitText(shown, block, max - padding, scale);
    const size = fitted.points * mmPerPoint;
    setFont(fitted.points, block, block.bold);
    let widest = Math.max(...fitted.lines.map(measure));
    let captionAbove = '';
    let captionHeight = 0;
    if (block.captionAt === 'above' && caption) {
      setFont(captionSize(fitted.points), block, false);
      captionAbove = shorten(caption, max, measure);
      captionHeight = captionSize(fitted.points) * mmPerPoint * 1.12;
      widest = Math.max(widest, measure(captionAbove));
    }
    return {
      block,
      width: widest + padding,
      height: captionHeight + size * 1.06 * fitted.lines.length + (block.badge ? size * 0.75 : 0),
      text: { ...fitted, caption: captionAbove, captionHeight },
      quiet: 0,
    };
  }

  function paint(item: Item, x: number, y: number, room: number): void {
    const { block, text, code } = item;
    const itemWidth = isLine(item) ? room : item.width;
    const left = x + aligned(block, Math.max(0, room - itemWidth));
    boxes.push({ id: block.id, x: left, y, width: itemWidth, height: item.height });
    if (block.type === 'line') {
      context.fillRect(dots(left), dots(y), dots(room), Math.max(2, dots(lineThickness)));
    } else if (block.type === 'logo') {
      images.push(() => paintLogo(item, dots(left), dots(y)));
    } else if (code) {
      images.push(() => paintCode(code.cell, dots(left), dots(y)));
      reportCode(item, code);
    } else if (text) {
      paintText(item, text, left, y);
    }
  }

  /** Senkrechter Strich, so hoch wie das, was er trennt. */
  function paintDivider({ id }: Block, x: number, y: number, tall: number): void {
    const thickness = Math.max(2, dots(lineThickness));
    boxes.push({ id, x: x - 0.4, y, width: mm(thickness) + 0.8, height: tall });
    context.fillRect(dots(x), dots(y), thickness, dots(tall));
  }

  function paintText(item: Item, text: NonNullable<Item['text']>, left: number, y: number): void {
    const { block } = item;
    const size = text.points * mmPerPoint;
    const padding = block.badge ? 1.5 : 0;
    let top = y;
    if (block.badge) {
      context.lineWidth = Math.max(1, dots(0.2));
      context.beginPath();
      const [boxWidth, boxHeight] = [dots(item.width), dots(item.height)];
      context.roundRect(dots(left), dots(y), boxWidth, boxHeight, boxHeight / 2);
      context.stroke();
      top += size * 0.375;
    }
    const write = (line: string, baseline: number) => {
      const free = item.width - padding * 2 - measure(line);
      context.fillText(line, dots(left + padding + aligned(block, free)), dots(baseline));
    };
    if (text.caption) {
      setFont(captionSize(text.points), block, false);
      write(text.caption, top + text.captionHeight * 0.78);
      top += text.captionHeight;
    }
    setFont(text.points, block, block.bold);
    for (const line of text.lines) {
      write(line, top + size * 0.86);
      top += size * 1.06;
    }
    if (text.isCut) {
      issues.push({
        level: 'warning',
        id: block.id,
        text: 'Der Text ist gekürzt. Nimm eine kleinere Schrift, mehr Zeilen oder mehr Platz.',
      });
    }
  }

  function paintLogo(item: Item, x: number, y: number): void {
    const area = {
      x,
      y,
      width: Math.max(1, dots(item.width)),
      height: Math.max(1, dots(item.height)),
    };
    context.clearRect(area.x, area.y, area.width, area.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(logo!, area.x, area.y, area.width, area.height);
    toInk(context, logoInk, area);
  }

  function paintCode(cell: number, left: number, top: number): void {
    codeRows.forEach((row, y) =>
      row.forEach((isDark, x) => {
        if (isDark) context.fillRect(left + x * cell, top + y * cell, cell, cell);
      }),
    );
  }

  function reportCode(item: Item, { cell, isLimited }: NonNullable<Item['code']>): void {
    if (mm(cell) >= goodCell) return;
    const shown = item.width.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    const wanted = Math.ceil(mm(cellDots(goodCell) * codeRows.length) * 2) / 2;
    issues.push({
      level: mm(cell) < usableCell ? 'danger' : 'warning',
      id: item.block.id,
      text: isLimited
        ? `Hier ist nur Platz für ${shown} mm, das ist knapp zum Scannen. Mach das Etikett größer oder nimm etwas weg.`
        : `Mit ${shown} mm ist der QR-Code zu klein, um ihn sicher zu scannen.`,
      fix: isLimited ? undefined : { size: wanted },
    });
  }

  const blocksIn = (place: Place) => template.blocks.filter((block) => block.place === place);
  /** Der senkrechte Strich steht zwischen den Spalten, nicht darin. */
  const stackedIn = (place: Place) => blocksIn(place).filter((block) => block.type !== 'divider');
  const distance = (a: Item, b: Item, usual: number) => Math.max(usual, a.quiet, b.quiet);
  const isItem = (item: Item | null): item is Item => item !== null;

  /** Bausteine nebeneinander. Texte teilen sich den Platz, den die übrigen lassen. */
  function row(place: Place, maxHeight: number) {
    const all = blocksIn(place);
    const blocks = all.filter((block) => block.type !== 'line');
    // Eine Trennlinie geht über die ganze Breite: über der Zeile, wenn sie vorn steht, sonst darunter.
    const lines = all.filter((block) => block.type === 'line').slice(0, 1);
    const isAbove = lines[0] === all[0];
    // Ein breites Logo soll dem Text daneben nicht den Platz nehmen.
    const widest = (block: Block) =>
      block.type === 'logo' && blocks.length > 1 ? inner / 3 : inner;
    const natural = blocks
      .map((block) => layOut(block, widest(block), 1, maxHeight))
      .filter(isItem);
    const between = natural.slice(1).map((item, i) => distance(natural[i]!, item, gaps.row));
    const isFlexible = (item: Item) => item.text && !item.block.badge;
    const flexible = natural.filter(isFlexible).sort((a, b) => a.width - b.width);
    let rest =
      inner -
      sum(between) -
      sum(natural.filter((item) => !isFlexible(item)).map((item) => item.width));
    // Schmale Texte bekommen, was sie brauchen, der letzte den ganzen Rest.
    const rooms = new Map<Item, number>();
    flexible.forEach((item, i) => {
      const share = Math.max(0, rest / (flexible.length - i));
      const isLast = i === flexible.length - 1;
      const room = isLast ? share : Math.min(item.width, share);
      rooms.set(item, room);
      rest -= room;
    });
    const items = natural.map((item) => {
      const room = rooms.get(item) ?? item.width;
      const fitted = rooms.has(item) ? layOut(item.block, room, 1, maxHeight)! : item;
      return { item: fitted, room };
    });
    const slack = flexible.length ? 0 : Math.max(0, rest);
    const tall = Math.max(0, ...items.map(({ item }) => item.height));
    const line = lines[0] && layOut(lines[0], inner, 1, maxHeight);
    const lineRoom = line ? line.height + (tall ? gaps.line : 0) : 0;
    return { items, between, slack, tall, line, isAbove, lineRoom, height: tall + lineRoom };
  }

  function paintRow(
    { items, between, slack, tall, line, isAbove, lineRoom, height: used }: ReturnType<typeof row>,
    from: number,
  ) {
    if (line) paint(line, margin, isAbove ? from : from + used - line.height, inner);
    const y = isAbove ? from + lineRoom : from;
    // Ohne Text entscheidet die Ausrichtung, wo der freie Platz liegt.
    const pushed = items.findIndex(({ item }) => item.block.align !== 'left');
    let x = margin;
    items.forEach(({ item, room }, i) => {
      if (i === pushed) x += item.block.align === 'center' ? slack / 2 : slack;
      if (item.block.type === 'divider') paintDivider(item.block, x, y, tall);
      else paint(item, x, y + (tall - item.height) / 2, room);
      x += room + (between[i] ?? 0);
    });
    if (x - margin > inner + 0.6) {
      issues.push({
        level: 'warning',
        id: items.at(-1)!.item.block.id,
        text: 'In dieser Zeile ist es zu voll. Verschieb oder entfern einen Baustein.',
      });
    }
  }

  /** Bausteine untereinander. Reicht die Höhe nicht, wird die Schrift gemeinsam kleiner. */
  function column(place: Place, room: number, maxHeight: number) {
    const lay = (scale: number, limit: number) => {
      const items = stackedIn(place)
        .map((block) => layOut(block, room, scale, limit))
        .filter(isItem);
      const between = items.slice(1).map((item, i) => {
        const isAtLine = isLine(item) || isLine(items[i]!);
        return distance(items[i]!, item, isAtLine ? gaps.line : gaps.stack);
      });
      return { items, between, height: sum(items.map((item) => item.height)) + sum(between) };
    };
    let result = lay(1, maxHeight);
    for (const scale of [1, 0.94, 0.88, 0.82, 0.76, 0.7]) {
      result = lay(scale, maxHeight);
      const code = result.items.find((item) => item.code);
      if (code && result.height > maxHeight) {
        // Der QR-Code nimmt, was die anderen übrig lassen, bis an die Grenze des Lesbaren.
        const left = maxHeight - (result.height - code.height);
        const least = mm(cellDots(usableCell) * codeRows.length) + 0.1;
        result = lay(scale, Math.max(left, Math.min(code.height, least)));
      }
      if (result.height <= maxHeight + 0.05) break;
    }
    return result;
  }

  function paintColumn(
    { items, between, height: used }: ReturnType<typeof column>,
    x: number,
    top: number,
    room: number,
    maxHeight: number,
  ) {
    const pushed = items.findIndex((item) => item.block.push);
    let y = top;
    items.forEach((item, i) => {
      if (i === pushed) y += Math.max(0, maxHeight - used);
      // Was nicht mehr passt, fehlt lieber ganz, als etwas anderes zu überdecken.
      if (y + item.height <= top + maxHeight + 0.3) paint(item, x, y, room);
      else {
        issues.push({
          level: 'danger',
          id: item.block.id,
          text: 'Passt nicht mehr aufs Etikett. Entfern etwas oder nimm kleinere Schrift.',
        });
      }
      y += item.height + (between[i] ?? 0);
    });
  }

  const head = row('head', height - margin * 2);
  const foot = row('foot', height - margin * 2 - head.height);
  const top = margin + head.height + (head.height ? gaps.area : 0);
  const bottom = height - margin - foot.height - (foot.height ? gaps.area : 0);
  const room = Math.max(0, bottom - top);

  // Neben der linken Spalte darf der QR-Code bis zu drei Fünftel der Breite nehmen, Text zwei.
  const mainItems = column('main', inner, room).items;
  const hasMain = mainItems.length > 0;
  const widest = hasMain ? inner * 0.6 : inner;
  const divider = template.blocks.find(
    ({ type, place }) => type === 'divider' && (place === 'main' || place === 'side'),
  );
  // Braucht die linke Spalte weniger als ihren Teil, bekommt ihn der Text rechts.
  const mainNeeds = Math.max(0, ...mainItems.map((item) => item.width));
  const sideText = Math.max(inner * 0.4, inner - mainNeeds - gaps.row * (divider ? 2 : 1));
  let side = column('side', widest, room);
  const isDivided = divider && hasMain && side.items.length > 0;
  const sideWidth = Math.max(
    // Der Strich steht gleich hinter der linken Spalte, Text rechts davon bekommt den ganzen Rest.
    isDivided && side.items.every((item) => item.text) ? sideText : 0,
    // Fehlt links bei diesem Gerät alles, etwa die Länge, beginnt der Text ganz vorn.
    !hasMain && stackedIn('main').length > 0 && side.items.some((item) => item.text) ? inner : 0,
    ...side.items
      .filter((item) => !isLine(item))
      .map((item) => Math.min(item.width, item.text && hasMain ? sideText : widest)),
  );
  if (side.items.some((item) => item.text || isLine(item))) side = column('side', sideWidth, room);
  const quiet = Math.max(gaps.row * (isDivided ? 2 : 1), ...side.items.map((item) => item.quiet));
  const mainWidth = side.items.length ? inner - sideWidth - quiet : inner;

  paintRow(head, margin);
  paintRow(foot, height - margin - foot.height);
  paintColumn(column('main', mainWidth, room), margin, top, mainWidth, room);
  paintColumn(side, width - margin - sideWidth, top, sideWidth, room);
  if (isDivided) paintDivider(divider, margin + mainWidth + quiet / 2, top, room);
  toInk(context, textInk, { x: 0, y: 0, width: canvas.width, height: canvas.height });
  images.forEach((paintImage) => paintImage());

  if (!template.blocks.some((block) => block.type === 'code')) {
    issues.push({
      level: 'hint',
      text: 'Ohne QR-Code lässt sich das Etikett nicht scannen.',
      fix: 'add-code',
    });
  }
  if (margin < 1) {
    issues.push({
      level: 'warning',
      text: 'Am äußersten Rand drucken viele Etikettendrucker nicht. Nimm mindestens 1 mm.',
      fix: 'margin',
    });
  }
  return { boxes, issues };
}

/** Name des Bausteins, um den es in einer Meldung geht. */
export function subjectOf({ id }: Issue, template: LabelTemplate): string | null {
  const block = template.blocks.find((one) => one.id === id);
  return block ? kindOf(block.type).name : null;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

const aligned = ({ align }: Block, free: number) =>
  align === 'right' ? free : align === 'center' ? free / 2 : 0;

/** Ersetzt einen Ausschnitt durch reines Schwarz und Weiß. */
function toInk(
  context: CanvasRenderingContext2D,
  decide: (pixels: ArrayLike<number>) => boolean[],
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
): void {
  const image = context.getImageData(x, y, width, height);
  decide(image.data).forEach((isInk, i) =>
    image.data.set(isInk ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4),
  );
  context.putImageData(image, x, y);
}

export function wrap(
  text: string,
  max: number,
  widthOf: (text: string) => number,
  mayHyphenate = true,
): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && widthOf(joined) <= max) lines[lines.length - 1] = joined;
    else if (mayHyphenate && widthOf(word) > max) lines.push(...hyphenated(word, max, widthOf));
    else lines.push(word);
  }
  return lines;
}

/** Was allein schon zu breit ist, darf am Bindestrich umbrechen: „ABC-K-“, „00012“. */
function hyphenated(word: string, max: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const part of word.split(/(?<=-)(?=.)/)) {
    const joined = (lines.at(-1) ?? '') + part;
    if (lines.length && widthOf(joined) <= max) lines[lines.length - 1] = joined;
    else lines.push(part);
  }
  return lines;
}

function shorten(text: string, max: number, widthOf: (text: string) => number): string {
  if (widthOf(text) <= max) return text;
  const letters = [...text];
  while (letters.length && widthOf(`${letters.join('').trimEnd()}…`) > max) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}
