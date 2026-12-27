'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { RepairTarget } from '../../../server/workshop/blocking.ts';
import { type FormState, handleForm } from '../../../server/form.ts';
import { InputError } from '../../../server/input.ts';
import { can, type Permission } from '../../../server/permissions.ts';
import { repairEntries, repairs } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import type { Actor } from '../../../server/stock/shared.ts';
import { uploadFrom } from '../../../server/upload.ts';
import type { EntryState } from '../fuhrpark/actions.ts';

/* Aktionen in der Werkstatt. Jede prüft zuerst das Recht. */

type Input = Record<string, FormDataEntryValue>;

/** Prüft das Recht, führt die Änderung aus und zeigt danach den neuen Stand. */
async function run<T extends FormState>(
  permission: Permission,
  data: FormData,
  change: (user: Actor, input: Input) => Promise<T | void>,
): Promise<T> {
  const user = await requirePermission(permission);
  return handleForm(data, async () => {
    const result = await change(user, Object.fromEntries(data));
    refresh();
    return result ?? ({} as T);
  });
}

/** Ändert etwas und geht danach auf eine andere Seite. */
async function runThen(
  permission: Permission,
  data: FormData,
  change: (user: Actor, input: Input) => Promise<string>,
): Promise<FormState> {
  const user = await requirePermission(permission);
  let target = '';
  const state = await handleForm<FormState>(data, async () => {
    target = await change(user, Object.fromEntries(data));
    return {};
  });
  if (!state.errors) redirect(target);
  return state;
}

/** Wer Werkstattaufträge nicht lesen darf, meldet nur und wählt keine fremde Werkstatt. */
const reported = (user: Actor, input: Input) =>
  can(user.roles, 'repairs:read') ? input : { ...input, workshop: '' };

/** back: Seite nach dem Melden. Ohne Angabe ist es der neue Auftrag. */
export async function reportRepair(
  target: RepairTarget,
  links: { orderId: string | null; deadlineId: string | null },
  back: string | null,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen('repairs:report', data, async (user, input) => {
    const id = await repairs.report(
      user,
      target,
      { ...reported(user, input), ...links },
      await uploadFrom(data, 'photo'),
    );
    return back ?? `/werkstatt/${id}`;
  });
}

/** Direkt nach dem Zurückscannen, ohne die Seite zu verlassen. */
export async function reportReturned(
  target: RepairTarget,
  orderId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('repairs:report', data, async (user, input) => {
    await repairs.report(user, target, { title: input.title, blocksUse: '1', orderId });
    return { done: 'Defekt gemeldet' };
  });
}

export async function updateRepair(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('repairs:manage', data, async (user, input) => {
    await repairs.update(user, id, input);
    return `/werkstatt/${id}`;
  });
}

export async function setRepairStatus(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('repairs:manage', data, (user, input) => repairs.setStatus(user, id, input.status));
}

export async function releaseRepair(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('repairs:manage', data, (user) => repairs.release(user, id));
}

export async function reopenRepair(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('repairs:manage', data, (user) => repairs.reopen(user, id));
}

export async function scrapRepair(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('repairs:manage', data, (user) => repairs.scrap(user, id));
}

export async function removeRepair(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('repairs:manage', data, async (user) => {
    await repairs.remove(user, id);
    return '/werkstatt';
  });
}

export async function setRepairPhoto(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('repairs:manage', data, async (user) => {
    const photo = await uploadFrom(data, 'photo');
    if (!photo) throw new InputError('photo', 'Wähl ein Foto aus.');
    await repairs.setPhoto(user, id, photo);
  });
}

export async function removeRepairPhoto(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('repairs:manage', data, (user) => repairs.setPhoto(user, id, null));
}

export async function addRepairEntry(
  repairId: string,
  previous: EntryState,
  data: FormData,
): Promise<EntryState> {
  const state = await run<EntryState>('repairs:costs', data, async (user, input) => {
    await repairEntries.add(user, repairId, input, await uploadFrom(data, 'file'));
    return { done: 'Eingetragen', savedAt: Date.now() };
  });
  // Nach einem Fehler bleibt der alte Wert stehen, sonst wäre der schon gewählte Beleg weg.
  return { savedAt: previous.savedAt, ...state };
}

export async function removeRepairEntry(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('repairs:costs', data, (user) => repairEntries.remove(user, id));
}
