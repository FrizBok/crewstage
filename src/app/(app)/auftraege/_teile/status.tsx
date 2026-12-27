import { Check, PackageCheck, TriangleAlert, Truck, X } from 'lucide-react';
import { orderStatusLabels } from '../../../../server/audit-texts.ts';
import type { OrderPhase } from '../../../../server/orders/orders.ts';

/** Die Raute steht nur für den Stand einer Buchung: gefüllt ist fest, leer ist vorgemerkt. */
export function Mark({ isOpen = false }: { isOpen?: boolean }) {
  return (
    <svg
      className={`cs-mark ${isOpen ? 'cs-mark--open' : ''}`}
      viewBox="0 0 20 10"
      aria-hidden="true"
    >
      <path d="M1.5 5 10 1 18.5 5 10 9z" />
    </svg>
  );
}

const looks = {
  tentative: { label: orderStatusLabels.tentative, look: '', icon: <Mark isOpen /> },
  confirmed: { label: orderStatusLabels.confirmed, look: '', icon: <Mark /> },
  cancelled: {
    label: orderStatusLabels.cancelled,
    look: 'cs-muted',
    icon: <X className="cs-icon" aria-hidden />,
  },
  loaded: {
    label: 'Geladen',
    look: 'cs-status--done',
    icon: <PackageCheck className="cs-icon" aria-hidden />,
  },
  out: {
    label: 'Unterwegs',
    look: 'cs-status--done',
    icon: <Truck className="cs-icon" aria-hidden />,
  },
  overdue: {
    label: 'Überfällig',
    look: 'cs-status--danger',
    icon: <TriangleAlert className="cs-icon" aria-hidden />,
  },
  back: {
    label: 'Zurück',
    look: 'cs-status--done',
    icon: <Check className="cs-icon" aria-hidden />,
  },
};

export function PhaseStatus({ phase }: { phase: OrderPhase }) {
  const { label, look, icon } = looks[phase];
  return (
    <span className={`cs-status ${look}`}>
      {icon}
      {label}
    </span>
  );
}

export function Overbooked({ children = 'Überzogen' }: { children?: string }) {
  return (
    <span className="cs-status cs-status--danger">
      <TriangleAlert className="cs-icon" aria-hidden />
      {children}
    </span>
  );
}
