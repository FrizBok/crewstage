'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { type FormState, handleForm } from '../../../server/form.ts';
import { InputError } from '../../../server/input.ts';
import type { Permission } from '../../../server/permissions.ts';
import {
  articles,
  cases,
  categories,
  devices,
  locations,
  priceScale,
} from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import type { Actor } from '../../../server/stock/shared.ts';
import { uploadFrom } from '../../../server/upload.ts';

/*
 * Aktionen im Lager. Jede prüft zuerst das Recht; was Preise angeht, prüfen die Dienste noch einmal
 * je Angabe. Kennungen kommen gebunden aus der Seite und sind trotzdem nicht vertrauenswürdig.
 */

const saved: FormState = { done: 'Gespeichert' };

/** Prüft das Recht, führt die Änderung aus und zeigt danach den neuen Stand. */
async function run<T extends FormState>(
  permission: Permission,
  data: FormData,
  change: (user: Actor, input: Record<string, FormDataEntryValue>) => Promise<T>,
): Promise<T> {
  const user = await requirePermission(permission);
  return handleForm(data, async () => {
    const result = await change(user, Object.fromEntries(data));
    refresh();
    return result;
  });
}

const photoFrom = (data: FormData) => uploadFrom(data, 'photo');

/** Eine unveränderte Vorschlags-ID heißt: die nächste freie. Die steht erst beim Speichern fest. */
const withoutProposal = (input: Record<string, FormDataEntryValue>) =>
  input.firstTag === input.proposedTag ? { ...input, firstTag: '' } : input;

/* Material */

export interface CreateState extends FormState {
  created?: {
    id: string;
    name: string;
    pieces: number;
    kind: string;
    /** „ABC-K-0001 bis ABC-K-0010“ */
    tags: string;
  };
}

/** Schnellerfassung: Gewerk, Art und Ort bleiben für das nächste Teil stehen. */
export async function createArticle(_: CreateState, data: FormData): Promise<CreateState> {
  return run('stock:manage', data, async (user, input) => {
    const id = await articles.create(user, withoutProposal(input), await photoFrom(data));
    const created = (await articles.get(user, id))!;
    const tags = input.tags ? [] : created.devices.map((one) => one.tag).filter(Boolean);
    return {
      created: {
        id,
        name: created.name,
        pieces: created.stock,
        kind: created.kind,
        tags: [...new Set([tags[0], tags.at(-1)])].filter(Boolean).join(' bis '),
      },
      values: {
        kind: created.kind,
        categoryId: created.categoryId,
        locationId: created.locationId ?? '',
        pricing: created.pricing,
        ...(created.countedOnly && { countedOnly: '1' }),
      },
    };
  });
}

export async function updateArticle(id: string, _: FormState, data: FormData): Promise<FormState> {
  const state = await run<FormState>('stock:manage', data, async (user, input) => {
    await articles.update(user, id, input);
    return {};
  });
  if (!state.errors) redirect(`/lager/material/${id}`);
  return state;
}

export async function setPhoto(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    const photo = await photoFrom(data);
    if (!photo) throw new InputError('photo', 'Wähl ein Bild aus.');
    await articles.setPhoto(user, id, photo);
    return { done: 'Foto gespeichert' };
  });
}

export async function removePhoto(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await articles.setPhoto(user, id, null);
    return {};
  });
}

export async function setPrice(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('prices:manage', data, async (user, input) => {
    await articles.setPrice(user, id, input);
    return saved;
  });
}

const stockModes = { add: 'Zugang gebucht', take: 'Entnahme gebucht', count: 'Zählung übernommen' };

export async function changeStock(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => {
    const mode = (Object.keys(stockModes) as (keyof typeof stockModes)[]).find(
      (one) => one === input.mode,
    );
    if (!mode) throw new InputError('amount', 'Wähl Zugang, Entnahme oder Zählung.');
    const stock = await articles.changeStock(user, id, { mode, amount: input.amount });
    return { done: `${stockModes[mode]}, jetzt ${stock.toLocaleString('de-DE')} Stück` };
  });
}

export async function setArticleActive(
  id: string,
  active: boolean,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await articles.setActive(user, id, active);
    return {};
  });
}

export async function foundMissing(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await articles.found(user, id);
    return {};
  });
}

export async function removeArticle(id: string, _: FormState, data: FormData): Promise<FormState> {
  return removeThen('/lager', data, (user) => articles.remove(user, id));
}

/* Geräte */

export async function addDevices(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => {
    const count = await devices.add(user, id, withoutProposal(input));
    return { done: count === 1 ? '1 Gerät angelegt' : `${count} Geräte angelegt` };
  });
}

export async function assignTags(_: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await devices.assignTags(user);
    return {};
  });
}

export async function updateDevice(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => {
    await devices.update(user, id, input);
    return saved;
  });
}

export async function retireDevice(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await devices.retire(user, id);
    return {};
  });
}

export async function reinstateDevice(
  id: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await devices.reinstate(user, id);
    return {};
  });
}

export async function removeDevice(
  id: string,
  articleId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return removeThen(`/lager/material/${articleId}`, data, (user) => devices.remove(user, id));
}

/* Cases */

export async function createCase(_: FormState, data: FormData): Promise<FormState> {
  let id = '';
  const state = await run('stock:manage', data, async (user, input) => {
    id = await cases.create(user, input);
    return {};
  });
  if (id) redirect(`/lager/cases/${id}`);
  return state;
}

export async function updateCase(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => {
    await cases.update(user, id, input);
    return saved;
  });
}

export async function removeCase(id: string, _: FormState, data: FormData): Promise<FormState> {
  return removeThen('/lager/cases', data, (user) => cases.remove(user, id));
}

export async function packDevice(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => ({
    done: `${await cases.addDevice(user, id, String(input.text ?? ''))} eingepackt`,
  }));
}

export async function unpackDevice(
  id: string,
  deviceId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await cases.removeDevice(user, id, deviceId);
    return {};
  });
}

export async function packQuantity(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => {
    await cases.setQuantity(user, id, { articleId: input.articleId, quantity: input.quantity });
    return saved;
  });
}

export async function unpackQuantity(
  id: string,
  articleId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('stock:manage', data, async (user) => {
    await cases.setQuantity(user, id, { articleId, quantity: '0' });
    return {};
  });
}

/* Lagerorte, Gewerke, Mietstaffel */

export async function createLocation(_: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, { name, parentId }) => {
    await locations.create(user, { name, parentId });
    // „Liegt in“ bleibt stehen: Regale legt man selten einzeln an.
    return { done: 'Lagerort angelegt', values: { parentId: String(parentId ?? '') } };
  });
}

export async function updateLocation(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, { name, parentId }) => {
    await locations.update(user, id, { name, parentId });
    return saved;
  });
}

export async function removeLocation(id: string, _: FormState, data: FormData): Promise<FormState> {
  return removeThen('/lager/orte', data, (user) => locations.remove(user, id));
}

export async function createCategory(_: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => {
    const { name, shortCode, numberDigits } = input;
    await categories.create(user, { name, shortCode, numberDigits });
    return { done: 'Gewerk angelegt' };
  });
}

export async function updateCategory(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('stock:manage', data, async (user, input) => {
    const { name, shortCode, numberDigits } = input;
    await categories.update(user, id, { name, shortCode, numberDigits });
    return saved;
  });
}

export async function removeCategory(id: string, _: FormState, data: FormData): Promise<FormState> {
  return removeThen('/lager/gewerke', data, (user) => categories.remove(user, id));
}

export async function saveScale(_: FormState, data: FormData): Promise<FormState> {
  return run('prices:manage', data, async (user, input) => {
    const factors = [];
    for (let day = 1; `factor-${day}` in input; day++) factors.push(input[`factor-${day}`]);
    await priceScale.save(user, { factors, extraDayFactor: input.extraDayFactor });
    return saved;
  });
}

/** Löscht und geht danach weg von der Seite, die es nicht mehr gibt. */
async function removeThen(
  target: string,
  data: FormData,
  remove: (user: Actor) => Promise<void>,
): Promise<FormState> {
  const user = await requirePermission('stock:manage');
  const state = await handleForm<FormState>(data, async () => {
    await remove(user);
    return {};
  });
  if (!state.errors) redirect(target);
  return state;
}
