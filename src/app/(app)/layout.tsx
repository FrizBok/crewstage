import type { ReactNode } from 'react';
import { Shell } from '../../components/shell.tsx';
import { requireSession } from '../../server/session.ts';
import { areasFor } from './areas.ts';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { main, personal, tabs } = areasFor(await requireSession());
  return (
    <Shell main={main} personal={personal} tabs={tabs}>
      {children}
    </Shell>
  );
}
