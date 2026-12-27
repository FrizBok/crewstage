'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Target } from '../../../server/deadlines/deadlines.ts';
import { type FormState, handleForm } from '../../../server/form.ts';
import { deadlines } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import type { Actor } from '../../../server/stock/shared.ts';
import { uploadFrom } from '../../../server/upload.ts';
import { reportHref } from '../werkstatt/_teile/links.ts';
import { targetHref } from './_teile/links.ts';

/* Aktionen bei den Fristen. Jede prüft zuerst das Recht. */

/** Ändert etwas und geht danach auf eine andere Seite, die der Server bestimmt. */
async function runThen(
  data: FormData,
  change: (user: Actor, input: Record<string, FormDataEntryValue>) => Promise<string>,
): Promise<FormState> {
  const user = await requirePermission('deadlines:manage');
  let target = '';
  const state = await handleForm<FormState>(data, async () => {
    target = await change(user, Object.fromEntries(data));
    return {};
  });
  if (!state.errors) redirect(target);
  return state;
}

/** Vor der Änderung gelesen: Danach kann die Frist abgeschlossen oder gelöscht sein. */
async function wayBack(user: Actor, id: string, toList: boolean): Promise<string> {
  const found = toList ? null : await deadlines.get(user, id);
  if (!found) return '/fristen';
  const { type, targetId } = found.deadline;
  return targetHref({ type, id: targetId });
}

export async function createDeadline(
  target: Target,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen(data, async (user, input) => {
    await deadlines.create(user, target, input);
    return targetHref(target);
  });
}

export async function updateDeadline(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen(data, async (user, input) => {
    const back = await wayBack(user, id, false);
    await deadlines.update(user, id, input, { wholeGroup: input.wholeGroup === '1' });
    return back;
  });
}

export async function removeDeadline(
  id: string,
  wholeGroup: boolean,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen(data, async (user) => {
    const back = await wayBack(user, id, false);
    await deadlines.remove(user, id, { wholeGroup });
    return back;
  });
}

export async function checkDeadlines(
  id: string,
  toList: boolean,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen(data, async (user, input) => {
    const back = await wayBack(user, id, toList);
    const checked = await deadlines.get(user, id);
    await deadlines.check(
      user,
      { ...input, seen: data.getAll('seen') },
      await uploadFrom(data, 'file'),
    );
    // Bei Geräten und Fahrzeugen ist der Werkstattauftrag schon da. Bei Mengen fehlt die Stückzahl.
    if (input.result === 'failed' && checked?.deadline.type === 'article') {
      const { targetId } = checked.deadline;
      return reportHref(
        { type: 'article', id: targetId },
        { frist: id, ergebnis: 'durchgefallen' },
      );
    }
    return back;
  });
}

export async function undoCheck(checkId: string, _: FormState, data: FormData): Promise<FormState> {
  const user = await requirePermission('deadlines:manage');
  return handleForm(data, async () => {
    await deadlines.undoCheck(user, checkId);
    refresh();
    return {};
  });
}
