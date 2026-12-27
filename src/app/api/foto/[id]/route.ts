import { articles, files } from '../../../../server/runtime.ts';
import { can } from '../../../../server/permissions.ts';
import { currentSession, tenantOf } from '../../../../server/session.ts';

/** Fotos von Material der eigenen Firma. Die Kennung ist die des Materials, nicht die der Datei. */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = (await currentSession())?.user;
  if (!user || !can(user.roles, 'stock:read')) return new Response(null, { status: 401 });

  const fileId = (await articles.get(user, (await params).id))?.photoFileId;
  const photo = fileId ? await files.open(tenantOf(user), fileId) : null;
  if (!photo) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(photo.content), {
    headers: {
      'Content-Type': photo.mimeType,
      // Die Seite hängt die Kennung der Datei an die Adresse; ein neues Foto hat also eine neue.
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
}
