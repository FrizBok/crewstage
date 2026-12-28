import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { can } from '../../../../../../server/permissions.ts';
import { articles, devices, locations } from '../../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../../server/session.ts';
import { today } from '../../../../../../server/today.ts';
import { BackLink, locationOptions } from '../../../_teile/details.tsx';
import { NewDevicesForm } from './form.tsx';

export const metadata: Metadata = { title: 'Geräte anlegen' };

export default async function NewDevicesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('stock:manage');
  const { id } = await params;
  const [article, nextTag, locationList] = await Promise.all([
    articles.get(user, id),
    devices.nextTag(user, id),
    locations.list(user),
  ]);
  if (article?.kind !== 'device') notFound();
  return (
    <>
      <div className="app-head">
        <BackLink href={`/lager/material/${id}`}>{article.name}</BackLink>
        <h1 className="cs-title-1">Geräte anlegen</h1>
      </div>
      <NewDevicesForm
        id={id}
        nextTag={nextTag}
        deviceCount={article.devices.length}
        locations={locationOptions(locationList)}
        showValue={can(user.roles, 'purchase:manage')}
        today={today()}
      />
    </>
  );
}
