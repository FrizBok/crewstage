import type { Metadata } from 'next';
import { can } from '../../../../server/permissions.ts';
import { categories, locations } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { BackLink, locationOptions } from '../_teile/details.tsx';
import { NewArticleForm } from './form.tsx';

export const metadata: Metadata = { title: 'Material anlegen' };

export default async function NewArticlePage() {
  const user = await requirePermission('stock:manage');
  const [categoryList, locationList] = await Promise.all([
    categories.list(user),
    locations.list(user),
  ]);
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager">Lager</BackLink>
        <h1 className="cs-title-1">Material anlegen</h1>
      </div>
      <NewArticleForm
        categories={categoryList.map(({ id, name }) => ({ value: id, label: name }))}
        locations={locationOptions(locationList)}
        showPrices={can(user.roles, 'prices:manage')}
        showValue={can(user.roles, 'purchase:manage')}
        today={today()}
      />
    </>
  );
}
