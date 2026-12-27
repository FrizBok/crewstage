import type { ReactNode } from 'react';
import { Shell } from '../../components/shell.tsx';
import { requireSession } from '../../server/session.ts';
import { areasFor } from './areas.ts';

export default async function AppLayout({ children }: { children: ReactNode }) {
  return <Shell {...areasFor(await requireSession())}>{children}</Shell>;
}
