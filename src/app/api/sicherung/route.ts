import { Readable } from 'node:stream';
import { backup } from '../../../server/runtime.ts';
import { currentSession } from '../../../server/session.ts';

/** Die fertige Sicherung mit den Daten aller Firmen, nur für den Betreiber. */
export async function GET(): Promise<Response> {
  const operator = (await currentSession())?.operator;
  if (!operator) return new Response(null, { status: 401 });
  const file = backup.open(operator);
  if (!file) return new Response(null, { status: 404 });
  return new Response(Readable.toWeb(file.content) as ReadableStream, {
    headers: {
      // Mit dem Typ für tar würde Next.js die Datei packen und ihre Größe nicht mehr nennen.
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename="${file.name}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
