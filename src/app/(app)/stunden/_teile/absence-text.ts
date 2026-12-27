import { absenceKindLabels } from '../../../../server/audit-texts.ts';
import { formatPeriod } from '../../../../server/dates.ts';
import type { Absence } from '../../../../server/staff/absences.ts';

/** „Urlaub, 1. bis 5. Februar, 5 Tage“ */
export const absenceText = (
  { kind, startsOn, endsOn, days }: Pick<Absence, 'kind' | 'startsOn' | 'endsOn' | 'days'>,
  today: string,
) =>
  [
    absenceKindLabels[kind],
    formatPeriod(startsOn, endsOn, today),
    days === 1 ? '1 Tag' : `${days} Tage`,
  ].join(', ');
