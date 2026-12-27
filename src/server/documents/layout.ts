import { formatEuro } from '../stock/amounts.ts';
import { type Taxation, vatPercent } from '../taxation.ts';
import { mix, readable, textOn } from './colors.ts';
import type { Measure } from './fonts.ts';
import {
  type DocumentContent,
  type DocumentKind,
  type Item,
  kindLabels,
  type Layout,
  textKinds,
  units,
} from './model.ts';
import { type Mark, pageHeight, pageWidth, type Pages } from './paper.ts';
import { itemCents, totalsOf, unitCents } from './totals.ts';

/*
 * Ordnet einen Beleg auf A4 an. Die Reihenfolge der Blöcke ist fest, die Vorlage schaltet sie ein und
 * aus. Die Anschrift steht so, dass sie in einem Fensterumschlag nach DIN 5008 zu sehen ist.
 */

/** Alles, was auf dem Papier steht. Die Texte sind schon ausgefüllt. */
export interface DocumentFacts {
  kind: DocumentKind;
  /** „AN-2027-0001“, bei späteren Versionen mit „, Version 2“ */
  title: string;
  taxation: Taxation;
  layout: Layout;
  content: DocumentContent;
  company: {
    name: string;
    /** Straße, dann PLZ und Ort. */
    address: string[];
    /** Spalten der Fußzeile. */
    footer: string[][];
  };
  /** Name, Ansprechpartner, Straße, Ort. */
  recipient: string[];
  /** Beschriftung und Wert, rechts neben der Anschrift. */
  details: [label: string, value: string][];
  event: [label: string, value: string][];
  customer: string;
  logo: { source: string; width: number; height: number } | null;
}

/**
 * Seit 2025 sind Umsätze von Kleinunternehmern steuerfrei. Der Hinweis nennt das eindeutig, siehe
 * docs/plaene/phase-7-angebote.md. Er lässt sich nicht abschalten.
 */
export const smallBusinessNote =
  'Steuerfreier Umsatz nach § 19 UStG (Kleinunternehmerregelung). Es wird keine Umsatzsteuer berechnet.';

const mm = (value: number) => (value * 72) / 25.4;

const left = mm(25);
const right = pageWidth - mm(20);
const width = right - left;
const infoLeft = mm(120);
const sizes = { small: 8.5, normal: 9.5, large: 10.5 };

export function layOut(facts: DocumentFacts, measure: Measure): Pages {
  const { layout, content, kind, company, taxation } = facts;
  const { parts, columns } = layout;
  const base = sizes[layout.fontSize];
  const small = base - 1.5;
  const { ink, accent } = layout;
  const muted = readable(mix(ink, '#ffffff', 0.68), ink);
  const line = mix(ink, '#ffffff', 0.18);
  const strong = readable(accent, ink);

  let page: Mark[] = [];
  const pages = [page];
  let y = 0;
  const add = (mark: Mark) => page.push(mark);

  /* Text */

  const rowOf = (size: number) => size * 1.42;
  type Style = { size?: number; color?: string; isBold?: boolean; align?: 'right' };
  /** Schreibt eine Zeile, deren Oberkante bei top liegt. */
  const write = (text: string, x: number, top: number, style: Style = {}) => {
    const { size = base, color = ink, isBold, align } = style;
    if (!text) return;
    add({
      type: 'text',
      x: round(x),
      y: round(top + (rowOf(size) - size) / 2 + size * 0.8),
      text,
      size: round(size),
      color,
      ...(isBold && { isBold }),
      ...(align && { align }),
    });
  };
  const wrap = (text: string, room: number, size = base, isBold = false) =>
    wrapText(text, room, (one) => measure(one, size, isBold));
  /** Verkleinert, was sonst nicht in eine Zeile passt, zum Beispiel lange E-Mail-Adressen. */
  const fit = (text: string, room: number, size: number, isBold = false) =>
    Math.max(6, Math.min(size, (size * room) / Math.max(1, measure(text, size, isBold))));

  /** Für Überschriften in einer Zeile: Was nicht passt, endet mit drei Punkten. */
  const clip = (text: string, room: number, size = base, isBold = false) => {
    if (measure(text, size, isBold) <= room) return text;
    return `${wrap(text, room - measure('…', size, isBold), size, isBold)[0]}…`;
  };

  /* Seiten */

  const footer = parts.footer ? company.footer.filter((column) => column.length > 0) : [];
  const footerSize = 7;
  const footerGap = mm(5);
  const footerWidths = shareOut(
    footer.map((column) => Math.max(...column.map((text) => measure(text, footerSize)))),
    width - footerGap * (footer.length - 1),
  );
  const footerLines = footer.map((column, i) =>
    column.flatMap((text) => wrap(text, footerWidths[i]! + 0.01, footerSize)),
  );
  const footerHeight = Math.max(0, ...footerLines.map((lines) => lines.length)) * rowOf(footerSize);
  const footerTop = pageHeight - mm(parts.pageNumbers ? 13 : 9) - footerHeight;
  const bottom = footerTop - mm(footerHeight ? 6 : 2);
  const laterTop = mm(27);

  const newPage = () => {
    page = [];
    pages.push(page);
    write(`${kindLabels[kind]} ${facts.title}`, left, mm(14), { size: small, color: muted });
    write(clip(company.name, width / 2, small), right, mm(14), {
      size: small,
      color: muted,
      align: 'right',
    });
    y = laterTop;
  };
  /** Beginnt eine neue Seite, wenn so viel nicht mehr passt. Gibt zurück, ob das nötig war. */
  const need = (height: number): boolean => {
    if (y + height <= bottom || y <= laterTop) return false;
    newPage();
    return true;
  };

  /** Fließtext, Absätze bleiben erhalten. */
  const flow = (text: string, style: Style = {}) => {
    const size = style.size ?? base;
    for (const one of wrap(text, width, size, style.isBold)) {
      need(rowOf(size));
      write(one, left, y, style);
      y += rowOf(size);
    }
  };

  /* Kopf */

  if (layout.look === 'line') {
    add({ type: 'rect', x: left, y: mm(9), width, height: mm(0.8), color: accent });
  }
  if (layout.look === 'filled') {
    add({ type: 'rect', x: 0, y: 0, width: pageWidth, height: mm(7), color: accent });
  }
  const isLeft = layout.logoSide === 'left';
  if (layout.hasLogo && facts.logo) {
    const scale = Math.min(mm(layout.logoHeight) / facts.logo.height, mm(100) / facts.logo.width);
    const logo = {
      width: round(facts.logo.width * scale),
      height: round(facts.logo.height * scale),
    };
    add({ type: 'logo', x: round(isLeft ? left : right - logo.width), y: mm(14), ...logo });
  } else {
    write(company.name, isLeft ? left : right, mm(15), {
      size: fit(company.name, width, 17, true),
      isBold: true,
      color: strong,
      ...(!isLeft && { align: 'right' }),
    });
  }

  const addressWidth = mm(85);
  if (parts.returnAddress) {
    const sender = [company.name, ...company.address].join(' · ');
    write(sender, left, mm(48.5), { size: fit(sender, addressWidth, 7), color: muted });
    add({ type: 'rect', x: left, y: mm(52.2), width: addressWidth, height: 0.5, color: line });
  }
  y = mm(54);
  for (const text of facts.recipient.flatMap((one) => wrap(one, addressWidth, 10.5)).slice(0, 7)) {
    write(text, left, y, { size: 10.5 });
    y += rowOf(10.5);
  }
  const addressEnd = y;
  y = mm(48.5);
  const infoSize = base - 0.5;
  const infoValue =
    infoLeft + Math.max(0, ...facts.details.map(([label]) => measure(label, infoSize))) + mm(3);
  for (const [label, value] of facts.details) {
    const room = right - infoValue;
    // Lange E-Mail-Adressen brechen vor dem @ um, nicht mitten im Wort.
    const isLongAddress = value.includes('@') && measure(value, infoSize) > room;
    const lines = isLongAddress ? value.split(/(?=@)/) : wrap(value, room, infoSize);
    write(label, infoLeft, y, { size: infoSize, color: muted });
    for (const text of lines) {
      write(text, infoValue, y, { size: fit(text, room, infoSize) });
      y += rowOf(infoSize);
    }
    y += 1;
  }

  /* Betreff, Auftrag, Einleitung */

  y = Math.max(mm(90), addressEnd + mm(8), y + mm(8));
  for (const text of wrap(`${kindLabels[kind]} ${facts.title}`, width, base + 6, true)) {
    write(text, left, y, { size: base + 6, isBold: true, color: strong });
    y += rowOf(base + 6);
  }
  y += mm(1.5);
  if (parts.event) {
    const labelWidth = Math.max(0, ...facts.event.map(([label]) => measure(label, base))) + mm(4);
    for (const [label, value] of facts.event) {
      write(label, left, y, { color: muted });
      for (const text of wrap(value, width - labelWidth, base)) {
        write(text, left + labelWidth, y);
        y += rowOf(base);
      }
    }
    y += mm(2.5);
  }
  if (content.texts.intro) {
    y += mm(1);
    flow(content.texts.intro);
  }
  y += mm(4);

  /* Positionen */

  const groups = content.groups.filter((group) => group.items.length > 0);
  const items = groups.flatMap((group) => group.items);
  const hasPrices = kind !== 'delivery';
  const price = (cents: number) => formatEuro(cents);
  const priced = (item: Item) => item.priceCents !== null;
  const totalOf = (item: Item) => {
    if (!priced(item)) return 'fehlt';
    return item.isOptional ? `(${price(itemCents(item))})` : price(itemCents(item));
  };
  const quantityOf = ({ quantity, unit }: Item) =>
    `${quantity.toLocaleString('de-DE')} ${units[unit].short}`.trim();

  type Cell = { label: string; width: number; value: (item: Item) => string };
  const cells: Cell[] = [{ label: 'Menge', width: mm(18), value: quantityOf }];
  if (hasPrices) {
    if (columns.days && items.some((item) => item.days !== null)) {
      cells.push({
        label: 'Tage',
        width: mm(11),
        value: ({ days }) => (days === null ? '' : String(days)),
      });
    }
    if (columns.unitPrice) {
      cells.push({
        label: 'Einzelpreis',
        width: mm(25),
        value: (item) => (priced(item) ? price(unitCents(item)) : 'fehlt'),
      });
    }
    if (items.some((item) => item.discount > 0)) {
      cells.push({
        label: 'Rabatt',
        width: mm(15),
        value: ({ discount }) => (discount ? `${discount.toLocaleString('de-DE')} %` : ''),
      });
    }
    if (columns.total) cells.push({ label: 'Gesamt', width: mm(27), value: totalOf });
  }
  // Große Schrift und breite Beträge brauchen mehr Platz, der Name bekommt den Rest.
  for (const cell of cells) {
    cell.width = Math.max(
      cell.width,
      measure(cell.label, base, true) + mm(3),
      ...items.map((item) => measure(cell.value(item), base) + mm(3)),
    );
  }
  const padding = layout.look === 'filled' ? mm(2) : 0;
  const nameLeft = left + padding + (columns.position ? mm(9) : 0);
  const cellsWidth = cells.reduce((all, cell) => all + cell.width, 0);
  const nameWidth = right - padding - cellsWidth - nameLeft;
  const cellRow = (top: number, textOfCell: (cell: Cell) => string, style: Style) => {
    let edge = right - padding;
    for (const cell of cells.toReversed()) {
      write(textOfCell(cell), edge, top, { ...style, align: 'right' });
      edge -= cell.width;
    }
  };

  const headHeight = rowOf(base) + mm(2.4);
  const tableHead = () => {
    const isFilled = layout.look === 'filled';
    const color = isFilled ? textOn(accent) : ink;
    if (isFilled) add({ type: 'rect', x: left, y, width, height: headHeight, color: accent });
    const top = y + mm(1.2);
    if (columns.position) write('Pos.', left + padding, top, { isBold: true, color });
    write('Bezeichnung', nameLeft, top, { isBold: true, color });
    cellRow(top, (cell) => cell.label, { isBold: true, color });
    y += headHeight;
    if (!isFilled) {
      const height = layout.look === 'line' ? 1.2 : 0.8;
      add({
        type: 'rect',
        x: left,
        y,
        width,
        height,
        color: layout.look === 'line' ? accent : ink,
      });
    }
    y += mm(1);
  };
  /** Wie need, aber der Tabellenkopf steht auf jeder Seite wieder oben. */
  const needRow = (height: number) => {
    if (need(height)) tableHead();
  };

  const rule = () => {
    add({ type: 'rect', x: left, y, width, height: 0.5, color: line });
    y += mm(1);
  };

  const rowLines = (item: Item) => {
    const notes = [
      item.isOptional ? 'Optional, nicht in der Summe enthalten' : '',
      parts.descriptions ? item.description : '',
    ].filter(Boolean);
    return [
      ...wrap(item.name, nameWidth, base).map((text) => ({ text, size: base, color: ink })),
      ...notes.flatMap((note) =>
        wrap(note, nameWidth, small).map((text) => ({ text, size: small, color: muted })),
      ),
    ];
  };
  const heightOf = (lines: { size: number }[]) =>
    lines.reduce((all, { size }) => all + rowOf(size), 0) + mm(2);

  if (items.length > 0) {
    const sums = totalsOf({ groups, discount: content.discount }, taxation);
    const showHeads = parts.groups && groups.some((group) => group.name);
    // Ohne Gesamtpreise je Position sind die Summen der Gruppen das Einzige, woran man sich hält.
    const showSubtotals = hasPrices && groups.length > 1 && (parts.subtotals || !columns.total);
    // Der Kopf bleibt nicht allein unten stehen.
    need(headHeight + mm(20));
    tableHead();
    let number = 0;
    groups.forEach((group, groupIndex) => {
      const headline = showHeads && group.name ? rowOf(base) + mm(2.5) : 0;
      group.items.forEach((item, i) => {
        const lines = rowLines(item);
        const height = heightOf(lines);
        const isHuge = height > (bottom - laterTop) / 2;
        const firstLines = isHuge ? heightOf(lines.slice(0, 3)) : height;
        needRow(firstLines + (i === 0 ? headline : 0));
        if (i === 0 && headline) {
          y += mm(1);
          write(clip(group.name, width - 2 * padding, base, true), left + padding, y, {
            isBold: true,
            color: strong,
          });
          y += headline - mm(1);
        }
        number += 1;
        if (columns.position) write(String(number), left + padding, y, { color: muted });
        cellRow(y, (cell) => cell.value(item), {});
        for (const { text, size, color } of lines) {
          if (isHuge) needRow(rowOf(size));
          write(text, nameLeft, y, { size, color });
          y += rowOf(size);
        }
        y += mm(1);
        rule();
      });
      if (showSubtotals) {
        needRow(rowOf(base) + mm(2));
        const label = group.name ? `Zwischensumme ${group.name}` : 'Zwischensumme';
        const amount = price(sums.groups[groupIndex]!);
        const room = right - padding - measure(amount, base, true) - mm(4) - nameLeft;
        write(clip(label, room, base, true), nameLeft, y, { isBold: true });
        write(amount, right - padding, y, { isBold: true, align: 'right' });
        y += rowOf(base) + mm(2);
      }
    });

    if (hasPrices) {
      const rows: [label: string, value: string, isTotal?: boolean][] = [];
      const isTaxed = taxation === 'standard';
      if (sums.discountCents) {
        rows.push(['Summe', price(sums.sumCents)]);
        rows.push([
          `Rabatt ${content.discount.toLocaleString('de-DE')} %`,
          `−${price(sums.discountCents)}`,
        ]);
      }
      if (isTaxed) {
        rows.push(['Summe netto', price(sums.netCents)]);
        rows.push([`Umsatzsteuer ${vatPercent[taxation]} %`, price(sums.vatCents)]);
      }
      rows.push(['Gesamtbetrag', price(sums.totalCents), true]);
      const isRent = columns.unitPrice && items.some((item) => item.days !== null && item.days > 1);
      need(rows.length * rowOf(base) + mm(14) + (isTaxed ? 0 : rowOf(base) * 2));
      if (isRent) {
        write('Einzelpreise gelten für die gesamte Mietzeit.', left, y, {
          size: small,
          color: muted,
        });
        y += rowOf(small);
      }
      y += mm(2);
      const totalsLeft = mm(118);
      for (const [label, value, isTotal] of rows) {
        const size = isTotal ? base + 1.5 : base;
        if (isTotal) {
          y += mm(1);
          add({
            type: 'rect',
            x: totalsLeft,
            y,
            width: right - totalsLeft,
            height: 1,
            color: strong,
          });
          y += mm(1.5);
        }
        write(label, totalsLeft, y, { size, ...(isTotal && { isBold: true }) });
        write(value, right - padding, y, {
          size,
          align: 'right',
          ...(isTotal && { isBold: true }),
        });
        y += rowOf(size);
      }
      y += mm(3);
      if (!isTaxed) {
        flow(smallBusinessNote);
        y += mm(2);
      }
    }
  }

  /* Texte und Unterschrift */

  for (const one of ['closing', 'payment', 'terms'] as const) {
    const text = content.texts[one];
    if (!text) continue;
    y += mm(2.5);
    if (one !== 'closing') {
      need(rowOf(base) * 3);
      write(textKinds[one], left, y, { isBold: true });
      y += rowOf(base) + 1;
    }
    flow(text, one === 'terms' ? { size: small } : {});
  }

  const fields: [title: string, below: string][] =
    kind === 'delivery'
      ? [
          ['Übergeben', `Datum, Unterschrift ${company.name}`],
          ['Erhalten', `Datum, Unterschrift ${facts.customer}`],
        ]
      : kind === 'quote' && parts.signature
        ? [
            ['Angebot angenommen', 'Ort, Datum'],
            ['', `Unterschrift ${facts.customer}`],
          ]
        : [];
  if (fields.length > 0) {
    need(mm(34));
    y += mm(8);
    const gap = mm(10);
    const field = (width - gap) / 2;
    fields.forEach(([title, below], i) => {
      const x = left + i * (field + gap);
      write(title, x, y, { isBold: true });
      add({ type: 'rect', x, y: y + mm(19), width: field, height: 0.7, color: muted });
      write(clip(below, field, small), x, y + mm(20), { size: small, color: muted });
    });
    y += mm(26);
  }

  /* Fuß jeder Seite */

  pages.forEach((one, i) => {
    page = one;
    if (footerHeight) {
      add({ type: 'rect', x: left, y: footerTop - mm(2), width, height: 0.5, color: line });
      let x = left;
      footerLines.forEach((lines, column) => {
        lines.forEach((text, row) =>
          write(text, x, footerTop + row * rowOf(footerSize), { size: footerSize, color: muted }),
        );
        x += footerWidths[column]! + footerGap;
      });
    }
    if (parts.pageNumbers) {
      write(`Seite ${i + 1} von ${pages.length}`, right, pageHeight - mm(10), {
        size: footerSize,
        color: muted,
        align: 'right',
      });
    }
  });

  return { font: layout.font, pages, logo: facts.logo?.source ?? null };
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Verteilt die Breite: Jede Spalte bekommt, was sie braucht. Reicht es nicht, geben die breitesten ab. */
function shareOut(wanted: number[], room: number): number[] {
  const given = wanted.map(() => 0);
  let open = wanted.map((_, i) => i);
  let left = room;
  while (open.length > 0) {
    const equal = left / open.length;
    const modest = open.filter((i) => wanted[i]! <= equal);
    if (modest.length === 0) {
      for (const i of open) given[i] = equal;
      return given;
    }
    for (const i of modest) {
      given[i] = wanted[i]!;
      left -= wanted[i]!;
    }
    open = open.filter((i) => !modest.includes(i));
  }
  return given.map((one) => one + left / given.length);
}

/** Bricht an Leerzeichen um, ein zu langes Wort mittendrin. Leere Zeilen bleiben stehen. */
export function wrapText(text: string, room: number, widthOf: (text: string) => number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let current = '';
    for (const word of paragraph.split(/[ \t]+/)) {
      const longer = current ? `${current} ${word}` : word;
      if (widthOf(longer) <= room) {
        current = longer;
        continue;
      }
      if (current) lines.push(current);
      current = word;
      while (widthOf(current) > room) {
        const letters = [...current];
        if (letters.length < 2) break;
        let fits = 1;
        while (fits < letters.length - 1 && widthOf(letters.slice(0, fits + 1).join('')) <= room) {
          fits += 1;
        }
        lines.push(letters.slice(0, fits).join(''));
        current = letters.slice(fits).join('');
      }
    }
    return [...lines, current];
  });
}
