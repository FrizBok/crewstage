import { Check } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, ConfirmButton } from '../../../../../components/confirm.tsx';
import { formatMoment } from '../../../../../server/dates.ts';
import { type Line, missingFrom, openOf, type Piece } from '../../../../../server/orders/lines.ts';
import { can } from '../../../../../server/permissions.ts';
import { orders } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { QuickScan } from '../../_teile/quick-scan.tsx';
import { ScanPanel } from '../../_teile/scan-panel.tsx';
import { settlePiece, takeBackAll } from '../../actions.ts';

export const metadata: Metadata = { title: 'Rücknahme' };

export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('orders:read');
  const { id } = await params;
  const order = await orders.get(user, id);
  if (!order) notFound();
  const { progress } = order;
  const canTake = can(user.roles, 'orders:load');
  const isOut = progress.open > 0;
  // Was noch fehlt, steht oben.
  const lines = order.lines
    .filter((line) => line.loaded > 0)
    .sort((a, b) => Number(isSettled(a)) - Number(isSettled(b)));
  const share = Math.max(0, 1 - progress.open / Math.max(progress.loaded, progress.open, 1));
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${id}`}>{order.name}</BackLink>
        <h1 className="cs-title-1">Rücknahme</h1>
        <p className="cs-muted">
          {order.kind === 'event' ? 'Rückkehr' : 'Rückgabe'}{' '}
          {formatMoment(order.endsOn, order.endsAt, today())}
        </p>
      </div>
      {lines.length === 0 ? (
        <p className="cs-muted">Für diesen Auftrag ist noch nichts geladen.</p>
      ) : (
        <div className="app-split app-split--lead">
          <div className="app-split__column">
            <div className="app-progress">
              <p>
                {isOut ? (
                  <>
                    <span className="cs-figure">{progress.open}</span>{' '}
                    {progress.open === 1 ? 'Teil fehlt noch' : 'Teile fehlen noch'}
                  </>
                ) : (
                  <span className="cs-title-2">Alles abgehakt</span>
                )}
              </p>
              <span
                className="cs-progress"
                style={{ '--done': `${share * 100}%` } as React.CSSProperties}
              />
            </div>
            {!isOut && (
              <div className="cs-notice">
                <Check className="cs-icon" aria-hidden />
                <p className="cs-notice__text cs-strong">Von diesem Auftrag ist nichts mehr weg</p>
                <Link className="cs-button cs-button--secondary" href={`/auftraege/${id}`}>
                  Zum Auftrag
                </Link>
              </div>
            )}
            {canTake && isOut && (
              <>
                <ScanPanel orderId={id} mode="return" />
                <ConfirmButton
                  label="Ohne Scannen: Alles ist zurück"
                  question="Ist wirklich alles zurück?"
                  confirm="Alles ist zurück"
                  action={takeBackAll.bind(null, id)}
                >
                  {progress.open === 1 ? 'Das fehlende Teil zählt' : 'Alle fehlenden Teile zählen'}{' '}
                  danach wieder als frei. Einzelne kannst du in der Liste zurücksetzen.
                </ConfirmButton>
              </>
            )}
          </div>
          <div className="app-split__column">
            <ul className="app-pack">
              {lines.map((line) => (
                <ReturnRow
                  key={`${line.type}${line.id}`}
                  orderId={id}
                  line={line}
                  canTake={canTake}
                />
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

const isSettled = (line: Line) =>
  openOf(line) === 0 && (line.type === 'article' || missingFrom(line).length === 0);

function ReturnRow({ orderId, line, canTake }: { orderId: string; line: Line; canTake: boolean }) {
  const open = openOf(line);
  const isDone = isSettled(line);
  const isCase = line.type === 'case';
  // Was nach Stückzahl geladen ist. Daneben können einzeln gescannte Geräte stehen.
  const counted = line.type === 'article' ? line.pieces.find((one) => !one.deviceId) : undefined;
  const single = line.pieces.filter((one) => one !== counted);
  const isQuantity = counted !== undefined && single.length === 0;
  const countedOpen = counted ? openOf(counted) : 0;
  const whole = isCase
    ? { id: line.pieceId!, name: line.name, returned: line.returned, amount: open }
    : counted
      ? { id: counted.id, name: line.name, returned: counted.returned, amount: countedOpen }
      : null;
  const count = (
    <span className="cs-row__value">
      {isDone && <Check className="cs-icon" aria-label="Erledigt" />}
      {line.returned} von {line.loaded}
    </span>
  );
  return (
    <li className={`cs-row ${isDone ? 'cs-row--done' : ''}`}>
      <div className="cs-row__text app-changes">
        {isQuantity ? (
          <div className="cs-strong">{line.name}</div>
        ) : (
          <div className="cs-bar">
            <span className="cs-strong">{line.name}</span>
            {count}
          </div>
        )}
        {line.lost > 0 && <div className="cs-small app-warning">{line.lost} verloren</div>}
        {isCase && open === 0 && !isDone && (
          <div className="cs-small app-warning">Das Case ist da, aber es fehlt etwas daraus</div>
        )}
        {single.length > 0 && (
          <Pieces
            orderId={orderId}
            pieces={single}
            // Ein Gerät ohne Scan abhaken geht nur einzeln, deshalb stehen offene gleich da.
            isOpen={!isDone && (!isCase || open === 0)}
            isInCase={isCase}
            // Solange das Case weg ist, ist auch sein Inhalt weg.
            canTake={canTake && !(isCase && open > 0)}
          />
        )}
        {canTake && whole && (
          <div className="app-actions">
            {whole.amount > 0 && (
              <LostButton
                orderId={orderId}
                {...whole}
                isCase={isCase}
                isUnknown={line.type === 'article' && line.kind === 'device'}
              />
            )}
            {whole.returned > 0 && (
              <ActionButton
                variant="quiet"
                action={settlePiece.bind(null, orderId, whole.id, 'open')}
              >
                Doch nicht zurück
              </ActionButton>
            )}
          </div>
        )}
      </div>
      {isQuantity && count}
      {canTake && open > 0 && line.type === 'case' && (
        <QuickScan orderId={orderId} mode="return" item={{ text: line.code }} />
      )}
      {canTake && countedOpen > 0 && (
        <QuickScan
          key={countedOpen}
          orderId={orderId}
          mode="return"
          item={{ articleId: line.id, name: line.name, suggested: countedOpen }}
        />
      )}
    </li>
  );
}

function Pieces({
  orderId,
  pieces,
  isOpen,
  isInCase,
  canTake,
}: {
  orderId: string;
  pieces: Piece[];
  isOpen: boolean;
  isInCase: boolean;
  canTake: boolean;
}) {
  return (
    <details className="app-pieces" open={isOpen}>
      <summary className="cs-small">{isInCase ? 'Inhalt' : 'Einzelne Geräte'}</summary>
      <ul>
        {pieces.map((piece) => {
          const open = openOf(piece);
          const name = [piece.name, piece.detail].filter(Boolean).join(', ');
          return (
            <li className="cs-bar" key={piece.id}>
              <span>
                {isInCase ? name : piece.detail}
                {piece.quantity > 1 && `, ${piece.quantity} Stück`}
                <span className="cs-small cs-muted">
                  {piece.lost > 0
                    ? ', verloren'
                    : open > 0
                      ? open < piece.quantity
                        ? `, ${open} fehlen`
                        : ', unterwegs'
                      : ', zurück'}
                </span>
              </span>
              {canTake && (
                <span className="cs-bar__group">
                  {open > 0 && (
                    <ActionButton action={settlePiece.bind(null, orderId, piece.id, 'back')}>
                      Zurück
                    </ActionButton>
                  )}
                  {open > 0 && (
                    <LostButton orderId={orderId} id={piece.id} name={name} amount={open} />
                  )}
                  {piece.returned > 0 && (
                    <ActionButton
                      variant="quiet"
                      action={settlePiece.bind(null, orderId, piece.id, 'open')}
                    >
                      Doch nicht zurück
                    </ActionButton>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function LostButton({
  orderId,
  id,
  name,
  amount,
  isCase = false,
  isUnknown = false,
}: {
  orderId: string;
  id: string;
  name: string;
  amount: number;
  isCase?: boolean;
  /** Nur gezählte Geräte: Welche Nummer fehlt, weiß man noch nicht. */
  isUnknown?: boolean;
}) {
  return (
    <ConfirmButton
      label="Verloren"
      question={`${amount > 1 ? `${amount} × ` : ''}${name} als verloren ausbuchen?`}
      confirm="Ausbuchen"
      action={settlePiece.bind(null, orderId, id, 'lost')}
    >
      {isCase
        ? 'Das Case und alles, was noch darin unterwegs ist, verlassen den Bestand.'
        : isUnknown
          ? 'Beim Material steht danach, wie viele vermisst werden. Sobald du die Nummer kennst, musterst du das Gerät dort aus.'
          : 'Es verlässt den Bestand. Taucht es wieder auf, nimmst du es im Lager wieder auf.'}
    </ConfirmButton>
  );
}
