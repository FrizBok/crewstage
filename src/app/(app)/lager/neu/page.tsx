import type { Metadata } from 'next';
import { can } from '../../../../server/permissions.ts';
import { categories, company, devices, locations } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { BackLink, locationOptions } from '../_teile/details.tsx';
import { NewArticleForm } from './form.tsx';

export const metadata: Metadata = { title: 'Material anlegen' };

export default async function NewArticlePage() {
  const user = await requirePermission('stock:manage');
  const [categoryList, nextTags, locationList, { taxation }] = await Promise.all([
    categories.list(user),
    devices.nextTags(user),
    locations.list(user),
    company.get(tenantOf(user)),
  ]);
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager">Lager</BackLink>
        <h1 className="cs-title-1">Material anlegen</h1>
      </div>
      <NewArticleForm
        categories={categoryList.map(({ id, name }) => ({ value: id, label: name }))}
        nextTags={nextTags}
        locations={locationOptions(locationList)}
        showPrices={can(user.roles, 'prices:manage')}
        showValue={can(user.roles, 'purchase:manage')}
        taxation={taxation}
        today={today()}
      />
    </>
  );
}
