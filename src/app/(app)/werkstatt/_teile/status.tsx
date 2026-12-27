import { Check, Hammer, Hourglass, Megaphone, TriangleAlert, X } from 'lucide-react';
import { repairStatusLabels } from '../../../../server/audit-texts.ts';
import type { RepairStatus } from '../../../../server/workshop/repairs.ts';

const looks: Record<RepairStatus, { look: string; Icon: typeof Check }> = {
  reported: { look: '', Icon: Megaphone },
  in_progress: { look: '', Icon: Hammer },
  waiting: { look: '', Icon: Hourglass },
  done: { look: 'cs-status--done', Icon: Check },
  released: { look: 'cs-status--done', Icon: Check },
  scrapped: { look: 'cs-muted', Icon: X },
};

export function RepairState({ status }: { status: RepairStatus }) {
  const { look, Icon } = looks[status];
  return (
    <span className={`cs-status ${look}`}>
      <Icon className="cs-icon" aria-hidden />
      {repairStatusLabels[status]}
    </span>
  );
}

/** Steht da, solange ein offener Auftrag das Teil sperrt. */
export function Blocked({ repair }: { repair: { blocksUse: boolean; closedOn: string | null } }) {
  if (!repair.blocksUse || repair.closedOn) return null;
  return (
    <span className="cs-status cs-status--warning">
      <TriangleAlert className="cs-icon" aria-hidden />
      Nicht einsatzfähig
    </span>
  );
}
