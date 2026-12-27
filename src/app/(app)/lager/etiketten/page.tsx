import encodeQR from 'qr';
import type { Metadata } from 'next';
import Link from 'next/link';
import { baseUrl } from '../../../../server/base-url.ts';
import { company, labels } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { type Label, type LabelSelection, maxLabels } from '../../../../server/stock/labels.ts';
import { StockHeader } from '../_teile/header.tsx';
import { formats, type FormatName } from './formats.ts';
import { PrintPanel } from './print-panel.tsx';

export const metadata: Metadata = { title: 'Etiketten' };

type Params = Partial<
  Record<'geraet' | 'geraete' | 'material' | 'case' | 'format' | 'ab', string | string[]>
>;

const selections = {
  geraet: 'device',
  geraete: 'devicesOf',
  material: 'article',
  case: 'case',
} as const;

function selectionFrom(params: Params): LabelSelection {
  for (const [param, type] of Object.entries(selections)) {
    const id = params[param as keyof typeof selections];
    if (typeof id === 'string') return { type, id };
  }
  return null;
}

export default async function LabelsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requirePermission('stock:manage');
  const params = await searchParams;
  const selection = selectionFrom(params);
  const format: FormatName = params.format === 'bogen' ? 'bogen' : 'rolle';
  const { perPage, page, label: size } = formats[format];
  const first = Math.min(Math.max(Math.trunc(Number(params.ab)) || 1, 1), perPage);

  const [list, { name: companyName }] = await Promise.all([
    labels.list(user, selection),
    company.get(tenantOf(user)),
  ]);
  // Auf einem angebrochenen Bogen bleiben die ersten Plätze leer.
  const slots: (Label | null)[] = [...Array<null>(first - 1).fill(null), ...list];
  const pages = Array.from({ length: Math.ceil(slots.length / perPage) }, (_, i) =>
    slots.slice(i * perPage, (i + 1) * perPage),
  );
  const isFinalAddress = baseUrl().startsWith('https://');
  return (
    <>
      <StockHeader roles={user.roles} />
      <div className="app-split app-split--lead">
        <section className="app-section app-noprint">
          <div className="cs-bar app-full">
            <h2 className="cs-title-2">
              {selection ? 'Etiketten' : 'Noch nicht gedruckt'}
              {list.length > 0 && `: ${list.length}`}
            </h2>
            {selection && (
              <Link className="cs-button cs-button--quiet" href="/lager/etiketten">
                Alle noch nicht gedruckten
              </Link>
            )}
          </div>
          {list.length === 0 ? (
            <p className="cs-muted">
              {selection
                ? 'Dazu gibt es nichts zu drucken.'
                : 'Alle Geräte und Cases haben ihr Etikett. Ein einzelnes druckst du auf der Seite des Geräts nach.'}
            </p>
          ) : (
            <>
              {!isFinalAddress && (
                <div className="cs-notice cs-notice--warning">
                  <p className="cs-notice__text">
                    CrewStage läuft hier noch ohne eigene Adresse. Mit der normalen Handykamera
                    führen diese Etiketten deshalb ins Leere, nur „Scannen“ in CrewStage erkennt
                    sie. Druck den ganzen Bestand erst, wenn die Domain steht.
                  </p>
                </div>
              )}
              {list.length === maxLabels && (
                <p className="cs-small cs-muted">
                  Mehr als {maxLabels} auf einmal geht nicht. Die übrigen folgen, sobald du diese
                  als gedruckt abhakst.
                </p>
              )}
              <PrintPanel
                ids={list.filter((label) => label.type !== 'article').map((label) => label.id)}
                format={format}
                first={first}
              />
            </>
          )}
        </section>
        {list.length > 0 && (
          <div className="app-sheets" data-theme="light">
            <style>{`@page { size: ${page.width}mm ${page.height}mm; margin: 0 }`}</style>
            {pages.map((slotsOnPage, i) => (
              <div
                className={`app-sheet app-sheet--${format}`}
                key={i}
                style={{ width: `${page.width}mm`, height: `${page.height}mm` }}
              >
                {slotsOnPage.map((label, slot) => (
                  <div
                    className="app-label"
                    key={slot}
                    style={{ width: `${size.width}mm`, height: `${size.height}mm` }}
                  >
                    {label && <LabelContent label={label} companyName={companyName} />}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function LabelContent({ label, companyName }: { label: Label; companyName: string }) {
  const url = `${baseUrl()}/e/${label.code}`;
  return (
    <>
      <QrCode text={url} />
      <div className="app-label__text">
        <strong>{label.title}</strong>
        <span className="app-label__detail">{label.detail}</span>
        <span>{companyName}</span>
        <span>{label.code}</span>
      </div>
    </>
  );
}

function QrCode({ text }: { text: string }) {
  // Vier Module Rand verlangt die Norm; den Rest des Abstands gibt das Etikett.
  const rows = encodeQR(text, 'raw', { ecc: 'medium', border: 4 });
  const path = rows
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      className="app-label__code"
      viewBox={`0 0 ${rows.length} ${rows.length}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR-Code ${text}`}
    >
      <path d={path} />
    </svg>
  );
}
