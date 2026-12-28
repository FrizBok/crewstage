import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { articles, categories, locations } from '../../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../../server/session.ts';
import { BackLink, locationOptions } from '../../../_teile/details.tsx';
import { EditArticleForm } from './form.tsx';

export const metadata: Metadata = { title: 'Material bearbeiten' };

export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('stock:manage');
  const { id } = await params;
  const [article, categoryList, locationList] = await Promise.all([
    articles.get(user, id),
    categories.list(user),
    locations.list(user),
  ]);
  if (!article) notFound();
  const { name, description, note, categoryId, locationId, minStock, countedOnly } = article;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/lager/material/${id}`}>{name}</BackLink>
        <h1 className="cs-title-1">Material bearbeiten</h1>
      </div>
      <EditArticleForm
        id={id}
        article={{ name, description, note, categoryId, locationId, minStock, countedOnly }}
        isQuantity={article.kind === 'quantity'}
        categories={categoryList.map((one) => ({ value: one.id, label: one.name }))}
        locations={locationOptions(locationList)}
      />
    </>
  );
}
