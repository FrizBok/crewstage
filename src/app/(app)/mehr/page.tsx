import type { Metadata } from 'next';
import { AreaList } from '../../../components/navigation.tsx';
import { requireSession } from '../../../server/session.ts';
import { areasFor } from '../areas.ts';

export const metadata: Metadata = { title: 'Mehr' };

export default async function MorePage() {
  const { personal } = areasFor(await requireSession());
  return (
    <>
      <h1 className="cs-title-1">Mehr</h1>
      <AreaList items={personal} />
    </>
  );
}
