import type { ReactNode } from 'react';
import type { Area } from '../../components/navigation.tsx';
import { Shell } from '../../components/shell.tsx';
import { requireOperator, requireSession } from '../../server/session.ts';

/** Eigener Bereich für CrewStage als Ganzes, getrennt von der Ansicht einer Firma. */
export default async function OperatorLayout({ children }: { children: ReactNode }) {
  await requireOperator();
  const { user } = await requireSession();
  const personal: Area[] = user ? ['ownCompany', 'operatorProfile'] : ['operatorProfile'];
  return (
    <Shell main={['companies', 'systemMail', 'backup']} personal={personal} label="Betreiber">
      {children}
    </Shell>
  );
}
