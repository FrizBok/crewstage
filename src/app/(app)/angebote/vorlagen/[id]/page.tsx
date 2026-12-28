import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ConfirmButton } from '../../../../../components/confirm.tsx';
import { company, templates } from '../../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../../server/session.ts';
import { isId } from '../../../../../server/stock/shared.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { removeTemplate } from '../../actions.ts';
import { TemplateEditor } from './editor.tsx';

export const metadata: Metadata = { title: 'Vorlage' };

/** „neu“ beginnt mit einer Kopie des Standards, „start“ ist die mitgelieferte Vorlage. */
export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('templates:manage');
  const { id } = await params;
  const [list, { logoFileId }] = await Promise.all([
    templates.list(user),
    company.get(tenantOf(user)),
  ]);
  const standard = list.find((one) => one.isDefault) ?? list[0]!;
  const isNew = id === 'neu';
  const template = isNew
    ? { ...standard, name: '', isDefault: false }
    : list.find((one) => one.id === id);
  if (!template) notFound();
  return (
    <>
      <div className="app-head">
        <BackLink href="/angebote/vorlagen">Vorlagen</BackLink>
        <div className="cs-bar">
          <h1 className="cs-title-1">{isNew ? 'Vorlage anlegen' : template.name}</h1>
          {isId(id) && list.length > 1 && (
            <div className="cs-bar__group">
              <ConfirmButton
                label="Vorlage löschen"
                question={`${template.name} löschen?`}
                confirm="Löschen"
                action={removeTemplate.bind(null, id)}
              >
                Entwürfe mit dieser Vorlage nehmen danach den Standard. Fertige Belege ändern sich
                nicht.
              </ConfirmButton>
            </div>
          )}
        </div>
      </div>
      <TemplateEditor
        key={id}
        id={isId(id) ? id : null}
        template={template}
        logoUrl={logoFileId && `/api/logo/${logoFileId}`}
      />
    </>
  );
}
