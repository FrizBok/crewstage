import type { Metadata } from 'next';
import { priceScale } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { type Pricing, rentalPriceCents } from '../../../../server/stock/pricing.ts';
import { StockHeader } from '../_teile/header.tsx';
import { ScaleForm } from './form.tsx';

export const metadata: Metadata = { title: 'Mietstaffel' };

const input = (factor: number) => factor.toLocaleString('de-DE', { useGrouping: false });

const exampleDays = [1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30];

export default async function ScalePage() {
  const user = await requirePermission('prices:manage');
  const { factors, extraDayFactor, isSuggestion } = await priceScale.get(user);
  const example = (pricing: Pricing, days: number) =>
    formatEuro(rentalPriceCents(100_00, pricing, days, { factors, extraDayFactor }));
  return (
    <>
      <StockHeader roles={user.roles} />
      <div className="app-split app-split--lead">
        <section className="app-section">
          <h2 className="cs-title-2">Mietstaffel</h2>
          <p className="app-text">
            Gilt für Material, bei dem „Nach Staffel“ gewählt ist. Der Faktor wird mit dem
            Tagespreis malgenommen: Bei Faktor 1,5 kostet ein Gerät für 100 € am Tag zusammen 150 €.
          </p>
          {isSuggestion && (
            <div className="cs-notice">
              <p className="cs-notice__text">
                Das ist ein Vorschlag. Trag eure Faktoren ein und speichere sie.
              </p>
            </div>
          )}
          <ScaleForm factors={factors.map(input)} extraDayFactor={input(extraDayFactor)} />
        </section>
        <section className="app-section">
          <h2 className="cs-title-2">Was ein Gerät für 100 € am Tag kostet</h2>
          <table className="cs-table app-prices">
            <thead>
              <tr>
                <th scope="col">Mietdauer</th>
                <th scope="col" className="cs-num">
                  Nach Staffel
                </th>
                <th scope="col" className="cs-num">
                  Jeder Tag voll
                </th>
              </tr>
            </thead>
            <tbody>
              {exampleDays.map((days) => (
                <tr key={days}>
                  <th scope="row">{days === 1 ? '1 Tag' : `${days} Tage`}</th>
                  <td className="cs-num cs-strong">{example('scale', days)}</td>
                  <td className="cs-num cs-muted">{example('daily', days)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
