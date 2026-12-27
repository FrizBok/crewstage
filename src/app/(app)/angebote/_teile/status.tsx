import { Check, FileCheck, History, Pencil, Send, TriangleAlert, X } from 'lucide-react';
import { documentStatusLabels } from '../../../../server/audit-texts.ts';
import type { DocumentStatus } from '../../../../server/documents/model.ts';

type Look = DocumentStatus | 'sent' | 'expired';

const looks: Record<Look, { label: string; look: string; Icon: typeof Check }> = {
  draft: { label: documentStatusLabels.draft, look: 'cs-muted', Icon: Pencil },
  issued: { label: documentStatusLabels.issued, look: 'cs-status--done', Icon: FileCheck },
  sent: { label: 'Gesendet', look: 'cs-status--done', Icon: Send },
  expired: { label: 'Abgelaufen', look: 'cs-status--warning', Icon: TriangleAlert },
  accepted: { label: documentStatusLabels.accepted, look: 'cs-status--done', Icon: Check },
  declined: { label: documentStatusLabels.declined, look: 'cs-muted', Icon: X },
  replaced: { label: documentStatusLabels.replaced, look: 'cs-muted', Icon: History },
};

export function DocumentStatusText({
  status,
  isSent,
  isExpired,
}: {
  status: DocumentStatus;
  isSent: boolean;
  isExpired: boolean;
}) {
  const { label, look, Icon } =
    looks[status !== 'issued' ? status : isExpired ? 'expired' : isSent ? 'sent' : 'issued'];
  return (
    <span className={`cs-status ${look}`}>
      <Icon className="cs-icon" aria-hidden />
      {label}
    </span>
  );
}
