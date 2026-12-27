import type { Metadata } from 'next';
import { requireOperator } from '../../../server/session.ts';
import { Profile } from '../../_profil/sections.tsx';

export const metadata: Metadata = { title: 'Profil' };

export default async function OperatorProfilePage() {
  const operator = await requireOperator();
  return <Profile name={operator.name} email={operator.email} role="Betreiber" />;
}
