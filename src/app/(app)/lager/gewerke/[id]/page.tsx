import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ConfirmButton } from '../../../../../components/confirm.tsx';
import { categories } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink } from '../../_teile/details.tsx';
import { removeCategory, renameCategory } from '../../actions.ts';
import { CategoryForm } from '../form.tsx';

export const metadata: Metadata = { title: 'Gewerk bearbeiten' };

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('stock:manage');
  const { id } = await params;
  const one = (await categories.list(user)).find((candidate) => candidate.id === id);
  if (!one) notFound();
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager/gewerke">Gewerke</BackLink>
        <h1 className="cs-title-1">{one.name}</h1>
      </div>
      <CategoryForm action={renameCategory.bind(null, id)} submit="Speichern" name={one.name} />
      <section className="app-section">
        <ConfirmButton
          label="Gewerk löschen"
          question={`${one.name} löschen?`}
          confirm="Löschen"
          action={removeCategory.bind(null, id)}
        >
          Das geht nur, wenn kein Material mehr dazugehört.
        </ConfirmButton>
      </section>
    </>
  );
}
