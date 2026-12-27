import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { formatDay } from '../../../../../server/dates.ts';
import { type CheckableRow, seenKey } from '../../../../../server/deadlines/deadlines.ts';
import { deadlineKinds } from '../../../../../server/deadlines/kinds.ts';
import { articles, deadlines } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { checkDeadlines } from '../../actions.ts';
import { canManageDeadline, originHref } from '../../_teile/links.ts';
import { CheckForm } from './form.tsx';

export const metadata: Metadata = { title: 'Frist erledigen' };

export default async function CheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ alle?: string; von?: string }>;
}) {
  const user = await requirePermission('deadlines:manage');
  const { id } = await params;
  const { alle, von } = await searchParams;
  const found = await deadlines.get(user, id);
  if (!found || !canManageDeadline(user, found.deadline.type)) notFound();
  const { deadline, same } = found;
  const { name, detail, label, dueOn, intervalMonths, kind } = deadline;
  const from = von === 'liste' || von === 'material' ? von : null;
  const back = originHref(from, deadline);
  const day = today();
  const { isInspection } = deadlineKinds[kind];
  // Bei nur gezählten Geräten liegt selten alles beieinander, da hakt man nach Nummern ab.
  const isByNumber =
    deadline.articleId !== null && (await articles.get(user, deadline.articleId))!.countedOnly;
  return (
    <>
      <div className="app-head">
        <BackLink href={back}>{from === 'liste' ? 'Fristen' : name}</BackLink>
        <h1 className="cs-title-1">{label}</h1>
        <p className="cs-muted">
          {[name, same.length === 1 && detail].filter(Boolean).join(', ')}, fällig am{' '}
          {formatDay(dueOn, day)}
        </p>
      </div>
      <CheckForm
        action={checkDeadlines.bind(null, id, from)}
        choices={same.map((one) => ({
          key: seenKey(one),
          label: one.detail || one.name,
          text: standOf(one, isInspection, day),
          isDone: isDone(one),
          isChosen: alle === '1' ? !isByNumber && one.dueOn === dueOn : one.id === id,
        }))}
        isInspection={isInspection}
        isQuantity={deadline.type === 'article'}
        isCertificate={kind === 'certificate'}
        endsWithMonth={Boolean(deadlineKinds[kind].endsWithMonth)}
        intervalMonths={intervalMonths}
        today={day}
        cancelHref={back}
      />
    </>
  );
}

const isDone = ({ state, lastCheck }: CheckableRow) => state === 'ok' && Boolean(lastCheck?.passed);

/** „Fällig am 4. Januar, noch nie geprüft“ */
function standOf(row: CheckableRow, isInspection: boolean, today: string): string {
  const { lastCheck } = row;
  const due = formatDay(row.dueOn, today);
  const done = isInspection ? 'geprüft' : 'erledigt';
  if (!lastCheck) return `Fällig am ${due}, noch nie ${done}`;
  const last = formatDay(lastCheck.doneOn, today);
  if (!lastCheck.passed) return `Fällig am ${due}, am ${last} nicht bestanden`;
  return isDone(row)
    ? `Am ${last} ${done}, wieder fällig am ${due}`
    : `Fällig am ${due}, zuletzt am ${last} ${done}`;
}
