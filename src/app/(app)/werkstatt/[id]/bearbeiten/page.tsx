import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { repairEntries, repairs } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { RepairForm } from '../../_teile/repair-form.tsx';
import { updateRepair } from '../../actions.ts';

export const metadata: Metadata = { title: 'Werkstattauftrag bearbeiten' };

export default async function EditRepairPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('repairs:manage');
  const { id } = await params;
  const [repair, workshops] = await Promise.all([
    repairs.get(user, id),
    repairEntries.knownWorkshops(user),
  ]);
  if (!repair) notFound();
  return (
    <>
      <div className="app-head">
        <BackLink href={`/werkstatt/${id}`}>{repair.title}</BackLink>
        <h1 className="cs-title-1">Werkstattauftrag bearbeiten</h1>
      </div>
      <RepairForm
        action={updateRepair.bind(null, id)}
        repair={repair}
        quantity={
          repair.target.type === 'article' ? { value: repair.quantity, available: null } : undefined
        }
        workshops={workshops}
        submit="Speichern"
        cancelHref={`/werkstatt/${id}`}
      />
    </>
  );
}
