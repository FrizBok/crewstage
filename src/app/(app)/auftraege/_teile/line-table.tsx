import Link from 'next/link';
import type { CaseLine, Line } from '../../../../server/orders/lines.ts';
import type { Shortage } from '../../../../server/orders/demand.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { type Taxation, vatPercent, withVat } from '../../../../server/taxation.ts';
import { Overbooked } from './status.tsx';

/** „3 × Shure ULXD, 5 × XLR 5 m“ */
export function contentsText({ contents, pieces }: CaseLine): string {
  const counts = new Map<string, number>();
  for (const { name, quantity } of pieces.length
    ? pieces
    : contents.filter((one) => one.staysBecause !== 'defective')) {
    counts.set(name, (counts.get(name) ?? 0) + quantity);
  }
  return [...counts].map(([name, count]) => `${count} × ${name}`).join(', ');
}

export const lineHref = ({ type, id }: Line) =>
  `/lager/${type === 'case' ? 'cases' : 'material'}/${id}`;

/** Was gebucht ist, für Chef und Büro mit Mietpreisen nach Liste. */
export function LineTable({
  lines,
  days,
  shortages,
  showPrices,
  taxation,
}: {
  lines: Line[];
  days: number;
  shortages: Shortage[];
  showPrices: boolean;
  taxation: Taxation;
}) {
  const isShort = (type: string, id: string) =>
    shortages.some((one) => one.type === type && one.id === id);
  const sum = lines.reduce((all, line) => all + (line.priceCents ?? 0), 0);
  const { vatCents, totalCents } = withVat(sum, taxation);
  const sums =
    taxation === 'standard'
      ? [
          { label: 'Miete nach Liste, netto', cents: sum },
          { label: `Umsatzsteuer ${vatPercent[taxation]} %`, cents: vatCents },
          { label: 'Gesamt, brutto', cents: totalCents },
        ]
      : [{ label: 'Miete nach Liste, Endpreis ohne Umsatzsteuer', cents: totalCents }];
  const unpriced = lines.filter((line) => line.booked > 0 && line.priceCents === null).length;
  return (
    <>
      <table className="cs-table app-lines">
        <thead>
          <tr>
            <th scope="col">Material</th>
            <th scope="col" className="app-desktop">
              Lagerort
            </th>
            <th scope="col" className="cs-num">
              Stück
            </th>
            {showPrices && (
              <th scope="col" className="cs-num">
                Miete, {days === 1 ? '1 Tag' : `${days} Tage`}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={`${line.type}${line.id}`}>
              <th scope="row">
                <Link className="app-cell-link" href={lineHref(line)}>
                  <span className="cs-strong">{line.name}</span>
                  {line.type === 'case' && (
                    <span className="cs-small cs-muted">
                      {contentsText(line) || 'Das Case ist leer'}
                    </span>
                  )}
                  {line.booked === 0 && (
                    <span className="cs-small cs-muted">Zusätzlich mitgenommen</span>
                  )}
                </Link>
                {(isShort(line.type, line.id) ||
                  (line.type === 'case' &&
                    line.contents.some((one) => isShort('article', one.articleId)))) && (
                  <Overbooked />
                )}
              </th>
              <td className="cs-small cs-muted app-desktop">{line.location ?? '–'}</td>
              <td className="cs-num cs-strong">{line.booked || line.loaded}</td>
              {showPrices && (
                <td className="cs-num">
                  {line.priceCents === null || line.booked === 0
                    ? '–'
                    : formatEuro(line.priceCents)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
        {showPrices && (
          <tfoot>
            {sums.map(({ label, cents }, index) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td className="app-desktop" />
                <td />
                <td className={`cs-num ${index === sums.length - 1 ? 'cs-strong' : ''}`}>
                  {formatEuro(cents)}
                </td>
              </tr>
            ))}
          </tfoot>
        )}
      </table>
      {showPrices && unpriced > 0 && (
        <p className="cs-small cs-muted">
          {unpriced === 1 ? '1 Position hat' : `${unpriced} Positionen haben`} noch keinen Mietpreis
          und {unpriced === 1 ? 'fehlt' : 'fehlen'} in der Summe.
        </p>
      )}
    </>
  );
}
