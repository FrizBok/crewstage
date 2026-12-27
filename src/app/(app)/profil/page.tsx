import type { Metadata } from 'next';
import { roleLabels } from '../../../components/roles.ts';
import { requireUser } from '../../../server/session.ts';
import { Profile } from '../../_profil/sections.tsx';

export const metadata: Metadata = { title: 'Profil' };

export default async function ProfilePage() {
  const user = await requireUser();
  return <Profile name={user.name} email={user.email} role={roleLabels[user.role]} />;
}
