'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { type FormState, handleForm } from '../../../server/form.ts';
import type { Permission } from '../../../server/permissions.ts';
import { absences, hours } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import type { Actor } from '../../../server/stock/shared.ts';

/*
 * Aktionen bei Stunden und Abwesenheiten. Jede prüft zuerst das Recht. Um wen es geht und ob man für
 * ihn entscheiden darf, prüfen die Dienste.
 */

/** Prüft das Recht, führt die Änderung aus und zeigt danach den neuen Stand. */
async function run(
  permission: Permission,
  data: FormData,
  change: (user: Actor, input: Record<string, FormDataEntryValue>) => Promise<FormState>,
): Promise<FormState> {
  const user = await requirePermission(permission);
  return handleForm(data, async () => {
    const result = await change(user, Object.fromEntries(data));
    refresh();
    return result;
  });
}

/** Ändert etwas und geht danach auf eine andere Seite. */
async function runThen(
  target: string,
  data: FormData,
  change: (user: Actor, input: Record<string, FormDataEntryValue>) => Promise<void>,
): Promise<FormState> {
  const user = await requirePermission('hours:own');
  const state = await handleForm<FormState>(data, async () => {
    await change(user, Object.fromEntries(data));
    return {};
  });
  if (!state.errors) redirect(target);
  return state;
}

/* Uhr */

export async function startClock(_: FormState, data: FormData): Promise<FormState> {
  return run('hours:own', data, async (user, input) => {
    await hours.start(user, input.purpose);
    return {};
  });
}

export async function pauseClock(_: FormState, data: FormData): Promise<FormState> {
  return run('hours:own', data, async (user) => {
    await hours.pause(user);
    return {};
  });
}

export async function resumeClock(_: FormState, data: FormData): Promise<FormState> {
  return run('hours:own', data, async (user) => {
    await hours.resume(user);
    return {};
  });
}

export async function stopClock(_: FormState, data: FormData): Promise<FormState> {
  return run('hours:own', data, async (user) => {
    await hours.stop(user);
    return {};
  });
}

/* Einträge */

export async function addHours(userId: string, _: FormState, data: FormData): Promise<FormState> {
  return run('hours:own', data, async (user, input) => {
    await hours.create(user, userId, input);
    return { done: 'Eingetragen' };
  });
}

export async function updateHours(
  id: string,
  back: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen(back, data, (user, input) => hours.update(user, id, input));
}

export async function removeHours(
  id: string,
  back: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen(back, data, (user) => hours.remove(user, id));
}

export async function approveHours(_: FormState, data: FormData): Promise<FormState> {
  return run('hours:approve', data, async (user) => {
    await hours.approve(user, data.getAll('seen'));
    return {};
  });
}

export async function withdrawApproval(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('hours:approve', data, async (user) => {
    await hours.withdraw(user, id);
    return {};
  });
}

/* Abwesenheiten */

export async function requestAbsence(_: FormState, data: FormData): Promise<FormState> {
  return run('hours:own', data, async (user, input) => {
    await absences.request(user, String(input.userId || user.id), input);
    return { done: 'Gespeichert' };
  });
}

export async function decideAbsence(
  id: string,
  status: 'approved' | 'rejected',
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('hours:approve', data, async (user, input) => {
    await absences.decide(user, id, status, input.answer);
    return {};
  });
}

export async function removeAbsence(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('hours:own', data, async (user) => {
    await absences.remove(user, id);
    return {};
  });
}
