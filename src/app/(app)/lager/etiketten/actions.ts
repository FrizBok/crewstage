'use server';

import { refresh } from 'next/cache';
import { labels } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';

export async function markPrinted(ids: string[]): Promise<void> {
  const user = await requirePermission('stock:manage');
  await labels.markPrinted(user, Array.isArray(ids) ? ids : []);
  refresh();
}
