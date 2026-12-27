'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { DraftInput } from '../../../server/documents/documents.ts';
import {
  type DocumentContent,
  type DocumentKind,
  documentKinds,
} from '../../../server/documents/model.ts';
import { type FormState, handleForm } from '../../../server/form.ts';
import { InputError } from '../../../server/input.ts';
import type { Permission } from '../../../server/permissions.ts';
import { documentMail, documents, services, templates } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import type { Actor } from '../../../server/stock/shared.ts';

/*
 * Aktionen bei den Belegen. Das Recht hängt an der Art des Belegs: Wer keine Angebote sehen darf, für
 * den gibt es sie im Dienst nicht. Lieferscheine darf jeder schreiben, der überhaupt Belege sieht.
 */

type Input = Record<string, FormDataEntryValue>;

async function run(
  permission: Permission,
  data: FormData,
  change: (user: Actor, input: Input) => Promise<FormState | void>,
): Promise<FormState> {
  const user = await requirePermission(permission);
  return handleForm<FormState>(data, async () => {
    const result = await change(user, Object.fromEntries(data));
    refresh();
    return result ?? {};
  });
}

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

/* Belege */

export async function createDocument(
  orderId: string,
  kind: DocumentKind,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen(
    'deliveries:manage',
    data,
    async (user) => `/angebote/${await documents.create(user, orderId, kind)}`,
  );
}

/** Wie createDocument, der Auftrag kommt aus einem Auswahlfeld. */
export async function createForOrder(_: FormState, data: FormData): Promise<FormState> {
  return runThen('deliveries:manage', data, async (user, { orderId, kind }) => {
    const chosen = documentKinds.find((one) => one === kind);
    if (!chosen) throw new InputError('form', 'Wähl, was du anlegen willst.');
    if (!orderId) throw new InputError('orderId', 'Wähl einen Auftrag.');
    return `/angebote/${await documents.create(user, String(orderId), chosen)}`;
  });
}

/** Antwort an die Editoren, die keine gewöhnlichen Formulare sind. */
export type Result<T extends object> = T | { error: string };

async function answer<T extends object>(change: () => Promise<T>): Promise<Result<T>> {
  try {
    return await change();
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    return { error: error.message };
  }
}

export async function saveDraft(
  id: string,
  revision: number,
  input: DraftInput,
): Promise<Result<{ revision: number }>> {
  const user = await requirePermission('deliveries:manage');
  return answer(async () => {
    const next = await documents.save(user, id, revision, input);
    refresh();
    return { revision: next };
  });
}

/** Der Inhalt des Editors, angeglichen an den Auftrag. Gespeichert ist er damit noch nicht. */
export async function adoptOrder(
  id: string,
  content: DocumentContent,
): Promise<Result<{ content: DocumentContent }>> {
  const user = await requirePermission('deliveries:manage');
  return answer(async () => ({ content: await documents.adopt(user, id, content) }));
}

export async function issueDocument(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('deliveries:manage', data, (user) => documents.issue(user, id));
}

export async function removeDraft(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('deliveries:manage', data, async (user) => {
    const document = await documents.get(user, id);
    await documents.remove(user, id);
    return document ? `/auftraege/${document.order.id}` : '/auftraege';
  });
}

export async function createVersion(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen(
    'deliveries:manage',
    data,
    async (user) => `/angebote/${await documents.newVersion(user, id)}`,
  );
}

export async function sendDocument(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('deliveries:manage', data, async (user, { to, greeting }) => {
    await documentMail.send(user, id, { to, greeting });
    return `/angebote/${id}`;
  });
}

export async function acceptQuote(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen(
    'quotes:manage',
    data,
    async (user) => `/angebote/${await documents.accept(user, id)}`,
  );
}

export async function declineQuote(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('quotes:manage', data, (user, { cancelOrder }) =>
    documents.decline(user, id, { cancelOrder: cancelOrder === '1' }),
  );
}

export async function reopenQuote(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('quotes:manage', data, (user) => documents.reopen(user, id));
}

/* Preisliste */

export async function saveService(
  id: string | null,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return runThen('prices:manage', data, async (user, input) => {
    if (id) await services.update(user, id, input);
    else await services.create(user, input);
    return '/angebote/preisliste';
  });
}

export async function removeService(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('prices:manage', data, async (user) => {
    await services.remove(user, id);
    return '/angebote/preisliste';
  });
}

/* Vorlagen */

export async function saveTemplate(
  id: string | null,
  template: unknown,
): Promise<Result<{ id: string }>> {
  const user = await requirePermission('templates:manage');
  return answer(async () => {
    const saved = await templates.save(user, id, template);
    refresh();
    return { id: saved };
  });
}

export async function removeTemplate(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('templates:manage', data, async (user) => {
    await templates.remove(user, id);
    return '/angebote/vorlagen';
  });
}
