import { Check } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatMoment } from '../../../../../server/dates.ts';
import {
  type ArticleLine,
  type CaseLine,
  isCounted,
  openOf,
} from '../../../../../server/orders/lines.ts';
import { can } from '../../../../../server/permissions.ts';
import { orders } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { ActionButton } from '../../../../../components/confirm.tsx';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { contentsText } from '../../_teile/line-table.tsx';
import { PrintButton } from '../../_teile/print-button.tsx';
import { QuickScan } from '../../_teile/quick-scan.tsx';
import { ScanPanel } from '../../_teile/scan-panel.tsx';
import { unloadPiece } from '../../actions.ts';

export const metadata: Metadata = { title: 'Packliste' };

export default async function PackListPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('orders:read');
  const { id } = await params;
  const order = await orders.get(user, id);
  if (!order) notFound();
  const { lines, progress, customer, status } = order;
  const mayLoad = can(user.roles, 'orders:load');
  const canLoad = mayLoad && status === 'confirmed' && lines.length > 0;
  const isComplete = progress.total > 0 && progress.loaded >= progress.total;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${id}`}>{order.name}</BackLink>
        <div className="cs-bar">
          <h1 className="cs-title-1">
            <span className="app-noprint">Packliste</span>
            <span className="app-print">Packliste {order.name}</span>
          </h1>
          {lines.length > 0 && <PrintButton />}
        </div>
        <p className="cs-muted">
          {order.kind === 'event' ? 'Abfahrt' : 'Abholung'}{' '}
          {formatMoment(order.startsOn, order.startsAt, today())}
          <span className="app-print">
            {[order.place, customer?.name, `Auftrag ${order.number}`]
              .filter(Boolean)
              .map((text) => `, ${text}`)}
          </span>
        </p>
        {order.vehicles.map((one) => (
          <p key={one.id}>
            <span className="cs-strong">{one.name}</span>
            <span className="cs-muted">
              {[one.licensePlate, one.driver && `Fahrer: ${one.driver.name}`]
                .filter(Boolean)
                .map((text) => `, ${text}`)}
            </span>
          </p>
        ))}
        {order.crew.length > 0 && (
          <p>
            <span className="cs-strong">Personal</span>
            <span className="cs-muted">
              {order.crew.map(({ name, job }) => `, ${job ? `${name} (${job})` : name}`)}
            </span>
          </p>
        )}
      </div>
      {mayLoad && status === 'tentative' && (
        <div className="cs-notice app-noprint">
          <p className="cs-notice__text">
            Der Auftrag ist erst vorgemerkt. Laden kannst du, sobald er fest gebucht ist.
          </p>
        </div>
      )}
      {lines.length === 0 ? (
        <p className="cs-muted">Noch ist kein Material gebucht.</p>
      ) : (
        <div className={canLoad ? 'app-split app-split--lead' : 'app-split__column'}>
          {canLoad && (
            <div className="app-split__column app-noprint">
              <div className="app-progress">
                <p>
                  <span className="cs-figure">{progress.loaded}</span> von {progress.total}{' '}
                  {progress.total === 1 ? 'Teil' : 'Teilen'} geladen
                </p>
                <span
                  className="cs-progress"
                  style={
                    {
                      '--done': `${Math.min(100, (progress.loaded / progress.total) * 100)}%`,
                    } as React.CSSProperties
                  }
                />
              </div>
              {isComplete && (
                <div className="cs-notice">
                  <Check className="cs-icon" aria-hidden />
                  <p className="cs-notice__text cs-strong">Alles ist geladen</p>
                  <Link className="cs-button cs-button--secondary" href={`/auftraege/${id}`}>
                    Zum Auftrag
                  </Link>
                </div>
              )}
              <ScanPanel orderId={id} mode="load" />
            </div>
          )}
          <div className="app-split__column">
            <ul className="app-pack">
              {lines.map((line) => {
                const isDone = line.loaded >= line.booked;
                const rest = line.booked - line.loaded;
                return (
                  <li
                    className={`cs-row ${isDone ? 'cs-row--done' : ''}`}
                    key={`${line.type}${line.id}`}
                  >
                    <span className="app-print app-box" aria-hidden />
                    <div className="cs-row__text app-changes">
                      <div className="cs-strong">{line.name}</div>
                      <div className="cs-small cs-muted">
                        {[
                          line.location ?? 'Kein Lagerort',
                          line.booked === 0 && 'zusätzlich mitgenommen',
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </div>
                      {line.type === 'case' && <CaseContents line={line} />}
                      {line.loaded > 0 && <Loaded orderId={id} line={line} canUnload={canLoad} />}
                    </div>
                    <span className="cs-row__value">
                      {isDone && <Check className="cs-icon app-noprint" aria-label="Geladen" />}
                      <span className="app-noprint">
                        {line.loaded} von {Math.max(line.booked, line.loaded)}
                      </span>
                      <span className="app-print">{line.booked || line.loaded} ×</span>
                    </span>
                    {canLoad && rest > 0 && line.type === 'case' && (
                      <QuickScan orderId={id} mode="load" item={{ text: line.code }} />
                    )}
                    {canLoad && rest > 0 && line.type === 'article' && isCounted(line) && (
                      <QuickScan
                        key={rest}
                        orderId={id}
                        mode="load"
                        item={{ articleId: line.id, name: line.name, suggested: rest }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

function CaseContents({ line }: { line: CaseLine }) {
  const staying = line.contents.filter((one) => one.staysBecause);
  return (
    <>
      <div className="cs-small cs-muted">{contentsText(line) || 'Das Case ist leer'}</div>
      {staying.map((one) => (
        <div className="cs-small app-warning" key={`${one.articleId}${one.detail}`}>
          {one.name}, {one.detail}{' '}
          {one.staysBecause === 'defective' ? 'ist defekt' : 'ist gerade woanders unterwegs'}
        </div>
      ))}
    </>
  );
}

/** Was von einer Position geladen ist, mit der Möglichkeit, es wieder auszuladen. */
function Loaded({
  orderId,
  line,
  canUnload,
}: {
  orderId: string;
  line: ArticleLine | CaseLine;
  canUnload: boolean;
}) {
  const pieces =
    line.type === 'case'
      ? [{ id: line.pieceId!, detail: 'Case samt Inhalt', isOut: openOf(line) > 0 }]
      : line.pieces.map((piece) => ({
          id: piece.id,
          detail: piece.detail || `${piece.quantity} Stück`,
          isOut: piece.returned + piece.lost === 0,
        }));
  const isDevice = line.type === 'article' && line.pieces.some((one) => one.deviceId);
  if (!canUnload) {
    return isDevice ? (
      <div className="cs-small cs-muted">{pieces.map((one) => one.detail).join(', ')}</div>
    ) : null;
  }
  return (
    <details className="app-pieces app-noprint">
      <summary className="cs-small">
        {isDevice ? pieces.map((one) => one.detail).join(', ') : 'Geladenes ändern'}
      </summary>
      <ul>
        {pieces.map((one) => (
          <li className="cs-bar" key={one.id}>
            <span>{one.detail}</span>
            {one.isOut ? (
              <ActionButton variant="quiet" action={unloadPiece.bind(null, orderId, one.id)}>
                Wieder ausladen
              </ActionButton>
            ) : (
              <span className="cs-small cs-muted">Schon zurück</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
