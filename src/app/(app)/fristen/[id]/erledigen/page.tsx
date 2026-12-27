import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { formatDay } from '../../../../../server/dates.ts';
import { seenKey } from '../../../../../server/deadlines/deadlines.ts';
import { deadlineKinds } from '../../../../../server/deadlines/kinds.ts';
import { deadlines } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { checkDeadlines } from '../../actions.ts';
import { canManageDeadline, targetHref } from '../../_teile/links.ts';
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
  const fromList = von === 'liste';
  const back = fromList ? '/fristen' : targetHref({ type: deadline.type, id: deadline.targetId });
  const day = today();
  return (
    <>
      <div className="app-head">
        <BackLink href={back}>{fromList ? 'Fristen' : name}</BackLink>
        <h1 className="cs-title-1">{label}</h1>
        <p className="cs-muted">
          {[name, same.length === 1 && detail].filter(Boolean).join(', ')}, fällig am{' '}
          {formatDay(dueOn, day)}
        </p>
      </div>
      <CheckForm
        action={checkDeadlines.bind(null, id, fromList)}
        choices={same.map((one) => ({
          key: seenKey(one),
          label: one.detail || one.name,
          due: formatDay(one.dueOn, day),
          isChosen: one.id === id || (alle === '1' && one.dueOn === dueOn),
        }))}
        isInspection={deadlineKinds[kind].isInspection}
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
