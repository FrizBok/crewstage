'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { type FormState, handleForm } from '../../../server/form.ts';
import { InputError } from '../../../server/input.ts';
import type { Permission } from '../../../server/permissions.ts';
import { vehicleEntries, vehicles } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import type { Actor } from '../../../server/stock/shared.ts';
import { uploadFrom } from '../../../server/upload.ts';

/* Aktionen im Fuhrpark. Jede prüft zuerst das Recht. */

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
  data: FormData,
  change: (user: Actor, input: Record<string, FormDataEntryValue>) => Promise<string>,
): Promise<FormState> {
  const user = await requirePermission('fleet:manage');
  let target = '';
  const state = await handleForm<FormState>(data, async () => {
    target = await change(user, Object.fromEntries(data));
    return {};
  });
  if (!state.errors) redirect(target);
  return state;
}

export async function createVehicle(_: FormState, data: FormData): Promise<FormState> {
  return runThen(data, async (user, input) => `/fuhrpark/${await vehicles.create(user, input)}`);
}

export async function updateVehicle(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen(data, async (user, input) => {
    await vehicles.update(user, id, input);
    return `/fuhrpark/${id}`;
  });
}

export async function retireVehicle(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('fleet:manage', data, async (user) => {
    await vehicles.retire(user, id);
    return {};
  });
}

export async function reinstateVehicle(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('fleet:manage', data, async (user) => {
    await vehicles.reinstate(user, id);
    return {};
  });
}

export async function removeVehicle(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen(data, async (user) => {
    await vehicles.remove(user, id);
    return '/fuhrpark';
  });
}

export async function setRegistration(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('fleet:manage', data, async (user) => {
    const file = await uploadFrom(data, 'file');
    if (!file) throw new InputError('file', 'Wähl eine Datei aus.');
    await vehicles.setRegistration(user, id, file);
    return {};
  });
}

export async function removeRegistration(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('fleet:manage', data, async (user) => {
    await vehicles.setRegistration(user, id, null);
    return {};
  });
}

export interface EntryState extends FormState {
  /** Wechselt nur, wenn etwas eingetragen wurde, damit das Formular danach leer ist. */
  savedAt?: number;
}

export async function addEntry(
  vehicleId: string,
  previous: EntryState,
  data: FormData,
): Promise<EntryState> {
  const state = await run('fleet:costs', data, async (user, input) => {
    await vehicleEntries.add(user, vehicleId, input, await uploadFrom(data, 'file'));
    return { done: 'Eingetragen', savedAt: Date.now() } satisfies EntryState;
  });
  // Nach einem Fehler bleibt der alte Wert stehen, sonst wäre der schon gewählte Beleg weg.
  return { savedAt: previous.savedAt, ...state };
}

export async function removeEntry(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('fleet:costs', data, async (user) => {
    await vehicleEntries.remove(user, id);
    return {};
  });
}
