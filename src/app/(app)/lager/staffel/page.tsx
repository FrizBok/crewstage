import type { Metadata } from 'next';
import { priceScale } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { StockHeader } from '../_teile/header.tsx';
import { ScaleForm } from './form.tsx';

export const metadata: Metadata = { title: 'Mietstaffel' };

const input = (factor: number) => factor.toLocaleString('de-DE', { useGrouping: false });

export default async function ScalePage() {
  const user = await requirePermission('prices:manage');
  const { factors, extraDayFactor, isSuggestion } = await priceScale.get(user);
  return (
    <>
      <StockHeader roles={user.roles} />
      <section className="app-section">
        <h2 className="cs-title-2">Mietstaffel</h2>
        <p className="app-text">
          Gilt für Material, bei dem „Nach Staffel“ gewählt ist. Der Faktor wird mit dem Tagespreis
          malgenommen: Bei Faktor 1,5 kostet ein Gerät für 100 € am Tag zusammen 150 €.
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
    </>
  );
}
