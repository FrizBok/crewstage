'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { type FormState, handleForm } from '../../../server/form.ts';
import { people } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { uploadFrom } from '../../../server/upload.ts';

/* Aktionen beim Personal. Jede prüft zuerst das Recht. */

export async function updatePerson(id: string, _: FormState, data: FormData): Promise<FormState> {
  const user = await requirePermission('staff:manage');
  const state = await handleForm<FormState>(data, async () => {
    await people.update(user, id, {
      ...Object.fromEntries(data),
      licenseClasses: data.getAll('licenseClasses'),
    });
    return {};
  });
  if (!state.errors) redirect(`/personal/${id}`);
  return state;
}

export interface QualificationState extends FormState {
  /** Ändert sich mit jedem Speichern, damit das Formular wieder leer beginnt. */
  savedAt?: number;
}

export async function addQualification(
  userId: string,
  _: QualificationState,
  data: FormData,
): Promise<QualificationState> {
  const user = await requirePermission('staff:manage');
  return handleForm<QualificationState>(data, async () => {
    await people.addQualification(
      user,
      userId,
      { name: data.get('name'), validUntil: data.get('validUntil') },
      await uploadFrom(data, 'file'),
    );
    refresh();
    return { done: 'Eingetragen', savedAt: Date.now() };
  });
}

export async function removeQualification(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  const user = await requirePermission('staff:manage');
  return handleForm<FormState>(data, async () => {
    await people.removeQualification(user, id);
    refresh();
    return {};
  });
}
