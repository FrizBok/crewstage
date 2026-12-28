import encodeQR from 'qr';
import type { Metadata } from 'next';
import Link from 'next/link';
import { baseUrl } from '../../../../server/base-url.ts';
import {
  categories,
  company,
  devices,
  labels,
  labelTemplates,
} from '../../../../server/runtime.ts';
import { can } from '../../../../server/permissions.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { type Label, type LabelSelection, maxLabels } from '../../../../server/stock/labels.ts';
import { labelAddress, templateFor } from '../../../../server/stock/label-model.ts';
import { ActionButton } from '../../../../components/confirm.tsx';
import { StockHeader } from '../_teile/header.tsx';
import { assignTags } from '../actions.ts';
import { sheet, sheetFormat } from './formats.ts';
import { LabelPictures, type Pictures } from './pictures.tsx';
import { PrintPanel } from './print-panel.tsx';

export const metadata: Metadata = { title: 'Etiketten' };

type Params = Partial<
  Record<
    'geraet' | 'geraete' | 'material' | 'case' | 'gewerk' | 'art' | 'vorlage' | 'ab',
    string | string[]
  >
>;

const selections = {
  geraet: 'device',
  geraete: 'devicesOf',
  material: 'article',
  case: 'case',
  gewerk: 'category',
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
  const first = Math.min(Math.max(Math.trunc(Number(params.ab)) || 1, 1), sheet.perPage);

  /** Was noch kein Etikett hat, vielleicht nur aus einem Gewerk. */
  const isOpenList = !selection || selection.type === 'category';

  const [list, { templates }, untagged, { name: companyName, phone, logoFileId }, categoryList] =
    await Promise.all([
      labels.list(user, selection),
      labelTemplates.get(user),
      devices.untagged(user),
      company.get(tenantOf(user)),
      isOpenList ? categories.list(user) : null,
    ]);
  // Kabel haben ein eigenes Etikett und damit eine eigene Rolle im Drucker, also einen eigenen Durchgang.
  const cables = list.filter((label) => label.isCable);
  const others = list.filter((label) => !label.isCable);
  const isMixed = cables.length > 0 && others.length > 0;
  const isCable = isMixed ? params.art === 'kabel' : cables.length > 0;
  const shown = isCable ? cables : others;
  const template =
    params.vorlage === sheetFormat
      ? null
      : templateFor(templates, isCable, params.vorlage?.toString());
  const pictures: Pictures | null = template && {
    labels: shown.map((label) => ({ ...label, url: urlOf(label) })),
    sender: { name: companyName, phone, logoUrl: logoFileId && `/api/logo/${logoFileId}` },
    template,
  };
  const page = template ?? sheet.page;
  // Auf einem angebrochenen Bogen bleiben die ersten Plätze leer.
  const slots: (Label | null)[] = [...Array<null>(first - 1).fill(null), ...shown];
  const pages = Array.from({ length: Math.ceil(slots.length / sheet.perPage) }, (_, i) =>
    slots.slice(i * sheet.perPage, (i + 1) * sheet.perPage),
  );
  const isFinalAddress = baseUrl().startsWith('https://');
  return (
    <>
      <StockHeader roles={user.roles} />
      <div className="app-split app-split--lead">
        <section className="app-section app-noprint">
          <div className="cs-bar app-full">
            <h2 className="cs-title-2">
              {isOpenList ? 'Noch nicht gedruckt' : 'Etiketten'}
              {list.length > 0 && `: ${list.length}`}
            </h2>
            {selection && (!isOpenList || list.length === 0) && (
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
              {shown.some((label) => label.type === 'device' && !label.tag) && (
                <TagNotice {...untagged} canEditCompany={can(user.roles, 'company:update')} />
              )}
              <PrintPanel
                ids={shown.filter((label) => label.type !== 'article').map((label) => label.id)}
                templates={templates}
                kinds={isMixed ? { isCable, cables: cables.length, others: others.length } : null}
                first={first}
                filter={
                  categoryList && {
                    current: selection?.id ?? '',
                    categories: categoryList.filter((one) => one.articles > 0),
                  }
                }
                pictures={pictures}
              />
            </>
          )}
        </section>
        {list.length > 0 && (
          <style>{`@page { size: ${page.width}mm ${page.height}mm; margin: 0 }`}</style>
        )}
        {pictures && list.length > 0 && <LabelPictures {...pictures} />}
        {!pictures && list.length > 0 && (
          <div className="app-sheets" data-theme="light">
            {pages.map((slotsOnPage, i) => (
              <div
                className="app-sheet app-sheet--bogen"
                key={i}
                style={{ width: `${sheet.page.width}mm`, height: `${sheet.page.height}mm` }}
              >
                {slotsOnPage.map((label, slot) => (
                  <div
                    className="app-label"
                    key={slot}
                    style={{ width: `${sheet.label.width}mm`, height: `${sheet.label.height}mm` }}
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

const urlOf = (label: Label) => labelAddress(baseUrl(), label.code);

/** Geräte ohne ID bekommen hier eine, bevor ihr Etikett entsteht. */
function TagNotice({
  all,
  ready,
  canEditCompany,
}: {
  all: number;
  ready: number;
  canEditCompany: boolean;
}) {
  if (all === 0) return null;
  const who = all === 1 ? '1 Gerät hat' : `${all} Geräte haben`;
  return (
    <div className="cs-notice">
      <p className="cs-notice__text">
        {who} noch keine Geräte-ID.{' '}
        {ready === 0 && (
          <>
            CrewStage vergibt IDs wie ABC-TON-0001, sobald das{' '}
            <Link className="app-link" href="/lager/gewerke">
              Gewerk
            </Link>{' '}
            und{' '}
            {canEditCompany ? (
              <Link className="app-link" href="/einstellungen/firma">
                eure Firma
              </Link>
            ) : (
              'eure Firma'
            )}{' '}
            ein Kürzel haben.
          </>
        )}
      </p>
      {ready > 0 && <ActionButton action={assignTags}>IDs vergeben</ActionButton>}
    </div>
  );
}

function LabelContent({ label, companyName }: { label: Label; companyName: string }) {
  return (
    <>
      <QrCode text={urlOf(label)} />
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
