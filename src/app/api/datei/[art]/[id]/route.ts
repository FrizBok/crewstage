import type { Permission } from '../../../../../server/permissions.ts';
import { can } from '../../../../../server/permissions.ts';
import {
  deadlines,
  files,
  people,
  repairEntries,
  repairs,
  vehicleEntries,
  vehicles,
} from '../../../../../server/runtime.ts';
import { currentSession, tenantOf } from '../../../../../server/session.ts';
import type { Actor } from '../../../../../server/stock/shared.ts';

/** Welche Papiere es gibt, wer sie sehen darf und wie man vom Eintrag zur Datei kommt. */
const documents: Record<
  string,
  { permission: Permission; find: (user: Actor, id: string) => Promise<string | null | undefined> }
> = {
  fahrzeugschein: {
    permission: 'fleet:read',
    find: async (user, id) => (await vehicles.get(user, id))?.registrationFileId,
  },
  beleg: { permission: 'fleet:costs', find: vehicleEntries.receipt },
  pruefbericht: { permission: 'deadlines:read', find: deadlines.report },
  qualifikation: { permission: 'staff:manage', find: people.proof },
  werkstattfoto: { permission: 'repairs:read', find: repairs.photo },
  werkstattbeleg: { permission: 'repairs:read', find: repairEntries.receipt },
};

export async function GET(
  _: Request,
  { params }: { params: Promise<{ art: string; id: string }> },
): Promise<Response> {
  const { art, id } = await params;
  const document = Object.hasOwn(documents, art) ? documents[art] : undefined;
  if (!document) return new Response(null, { status: 404 });
  const user = (await currentSession())?.user;
  if (!user || !can(user.roles, document.permission)) return new Response(null, { status: 401 });

  const fileId = await document.find(user, id);
  const file = fileId ? await files.open(tenantOf(user), fileId) : null;
  if (!file) return new Response(null, { status: 404 });

  const ending = file.mimeType.split('/')[1]!.replace('jpeg', 'jpg');
  return new Response(new Uint8Array(file.content), {
    headers: {
      'Content-Type': file.mimeType,
      // Der Name vom Gerät des Nutzers kommt nie in den Kopf der Antwort.
      'Content-Disposition': `inline; filename="${art}.${ending}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
