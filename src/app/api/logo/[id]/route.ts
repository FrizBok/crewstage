import { company, files } from '../../../../server/runtime.ts';
import { currentSession, tenantOf } from '../../../../server/session.ts';

/**
 * Nur das Logo der eigenen Firma, das alle Rollen sehen dürfen. Andere Dateien, etwa zu Personen,
 * bekommen eigene Wege mit eigener Rechteprüfung.
 */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = (await currentSession())?.user;
  if (!user) return new Response(null, { status: 401 });

  const { id } = await params;
  const tenant = tenantOf(user);
  const { logoFileId } = await company.get(tenant);
  const logo = id === logoFileId ? await files.open(tenant, id) : null;
  if (!logo) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(logo.content), {
    headers: {
      'Content-Type': logo.mimeType,
      // Ein neues Logo bekommt eine neue Kennung, deshalb darf der Browser es behalten.
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
}
