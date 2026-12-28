import type { DraftInput } from '../../../../server/documents/documents.ts';
import { documentKinds } from '../../../../server/documents/model.ts';
import { InputError } from '../../../../server/input.ts';
import { can } from '../../../../server/permissions.ts';
import { documents, templates } from '../../../../server/runtime.ts';
import { currentSession } from '../../../../server/session.ts';

const maxBytes = 2_000_000;

/**
 * Ordnet an, was gerade im Editor steht, ohne etwas zu speichern. Mit id ein Entwurf, mit template eine
 * Vorlage an einem Beispiel.
 */
export async function POST(request: Request): Promise<Response> {
  const user = (await currentSession())?.user;
  if (!user || !can(user.roles, 'deliveries:manage')) return new Response(null, { status: 401 });
  const body = await request.text();
  if (body.length > maxBytes) return new Response(null, { status: 413 });
  let input: { id?: unknown; kind?: unknown; template?: unknown } & Partial<DraftInput>;
  try {
    input = JSON.parse(body) as typeof input;
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    const pages = input.template
      ? can(user.roles, 'templates:manage')
        ? await templates.preview(
            user,
            documentKinds.find((one) => one === input.kind) ?? 'quote',
            input.template,
          )
        : null
      : await documents.preview(user, String(input.id), {
          content: input.content,
          templateId: input.templateId,
          userId: input.userId,
          validUntil: input.validUntil,
        });
    if (!pages) return new Response(null, { status: 404 });
    return Response.json(pages, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    return Response.json({ error: error.message }, { status: 422 });
  }
}
