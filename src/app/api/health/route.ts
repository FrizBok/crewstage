import { pingDatabase } from '../../../db/client.ts';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    await pingDatabase();
    return Response.json({ status: 'ok' });
  } catch (error) {
    console.error('Datenbank nicht erreichbar:', error);
    return Response.json({ status: 'unavailable' }, { status: 503 });
  }
}
