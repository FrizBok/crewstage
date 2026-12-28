import { can } from '../../../../../server/permissions.ts';
import { documents } from '../../../../../server/runtime.ts';
import { currentSession } from '../../../../../server/session.ts';

/** Das PDF eines fertigen Belegs. Mit ?laden=1 lädt der Browser es herunter, statt es zu zeigen. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = (await currentSession())?.user;
  if (!user || !can(user.roles, 'deliveries:manage')) return new Response(null, { status: 401 });
  const { id } = await params;
  const file = await documents.file(user, id, 'pdf');
  if (!file) return new Response(null, { status: 404 });
  const isDownload = new URL(request.url).searchParams.has('laden');
  return new Response(new Uint8Array(file.content), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${isDownload ? 'attachment' : 'inline'}; filename="Beleg.pdf"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'Cache-Control': 'private, no-store',
    },
  });
}
