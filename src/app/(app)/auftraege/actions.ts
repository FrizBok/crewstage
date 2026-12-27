'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { type FormState, handleForm } from '../../../server/form.ts';
import { InputError } from '../../../server/input.ts';
import type { ItemType } from '../../../server/orders/availability.ts';
import type { ScanResult } from '../../../server/orders/loading.ts';
import type { OrderStatus } from '../../../server/orders/shared.ts';
import { can, type Permission } from '../../../server/permissions.ts';
import {
  bookings,
  customers,
  devices,
  loading,
  orders,
  orderVehicles,
} from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import type { Actor } from '../../../server/stock/shared.ts';

/* Aktionen bei den Aufträgen. Jede prüft zuerst das Recht. */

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

/** Ändert etwas und geht danach auf eine andere Seite. */
async function runThen(
  permission: Permission,
  data: FormData,
  change: (user: Actor, input: Record<string, FormDataEntryValue>) => Promise<string>,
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

/* Aufträge */

export async function createOrder(_: FormState, data: FormData): Promise<FormState> {
  return runThen(
    'orders:manage',
    data,
    async (user, input) => `/auftraege/${await orders.create(user, input)}`,
  );
}

export async function updateOrder(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('orders:manage', data, async (user, input) => {
    await orders.update(user, id, input);
    return `/auftraege/${id}`;
  });
}

export async function setOrderStatus(
  id: string,
  status: OrderStatus,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('orders:manage', data, async (user) => {
    await orders.setStatus(user, id, status);
    return {};
  });
}

export async function removeOrder(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('orders:manage', data, async (user) => {
    await orders.remove(user, id);
    return '/auftraege';
  });
}

/* Material und Fahrzeuge buchen */

export interface BookState extends FormState {
  /** Was fehlen würde. Gebucht ist dann noch nichts. */
  short?: { name: string; day: string; missing: number }[];
}

export async function bookItem(
  orderId: string,
  type: ItemType,
  id: string,
  _: BookState,
  data: FormData,
): Promise<BookState> {
  return run<BookState>('orders:manage', data, async (user, input) => {
    const short = await bookings.set(
      user,
      orderId,
      { type, id },
      { quantity: input.quantity, isConfirmed: input.confirmed === '1' },
    );
    if (short.length === 0) return saved;
    return {
      short: short.map(({ name, day, missing }) => ({ name, day, missing })),
      values: { quantity: String(input.quantity) },
    };
  });
}

export async function setDriver(
  orderId: string,
  vehicleId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('orders:manage', data, async (user, input) => {
    await orderVehicles.setDriver(user, orderId, vehicleId, input.driverId);
    return saved;
  });
}

/* Laden und zurücknehmen */

export interface ScanState extends FormState, Omit<ScanResult, 'done'> {
  /** Damit nach der Rückfrage dieselbe Eingabe noch einmal geschickt werden kann. */
  retry?: Record<string, string>;
}

const withRetry = (result: ScanResult, retry: Record<string, string>): ScanState =>
  result.question ? { ...result, retry } : { ...result };

/** Ein Scan oder eine getippte Nummer. Bei Mengen kommt danach die Stückzahl. */
export async function loadItem(orderId: string, _: ScanState, data: FormData): Promise<ScanState> {
  return run<ScanState>('orders:load', data, async (user, input) => {
    const isConfirmed = input.confirmed === '1';
    if (input.articleId) {
      const articleId = String(input.articleId);
      const amount = String(input.amount ?? '');
      return withRetry(
        await loading.loadQuantity(user, orderId, articleId, { amount, isConfirmed }),
        { articleId, amount },
      );
    }
    const text = String(input.text ?? '');
    return withRetry(await loading.load(user, orderId, text, isConfirmed), { text });
  });
}

export async function takeBackItem(
  orderId: string,
  _: ScanState,
  data: FormData,
): Promise<ScanState> {
  return run<ScanState>('orders:load', data, async (user, input) => ({
    ...(input.articleId
      ? await loading.takeBackQuantity(user, orderId, String(input.articleId), input.amount)
      : await loading.takeBack(user, orderId, String(input.text ?? ''))),
  }));
}

export async function unloadPiece(
  orderId: string,
  pieceId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('orders:load', data, async (user, input) => {
    await loading.unload(user, orderId, pieceId, input.amount);
    return {};
  });
}

export async function settlePiece(
  orderId: string,
  pieceId: string,
  as: 'back' | 'open' | 'lost',
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('orders:load', data, async (user) => {
    await loading.settlePiece(user, orderId, pieceId, as);
    return {};
  });
}

export async function takeBackAll(
  orderId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('orders:load', data, async (user) => {
    await loading.takeBackAll(user, orderId);
    return {};
  });
}

export async function markDefective(
  deviceId: string,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  return run('orders:load', data, async (user) => {
    if (!can(user.roles, 'stock:manage')) throw new InputError('form', 'Das darf nur das Lager.');
    await devices.setCondition(user, deviceId, 'defective');
    return { done: 'Als defekt markiert' };
  });
}

/* Kunden */

export async function createCustomer(_: FormState, data: FormData): Promise<FormState> {
  return runThen(
    'customers:manage',
    data,
    async (user, input) => `/auftraege/kunden/${await customers.create(user, input)}`,
  );
}

export async function updateCustomer(id: string, _: FormState, data: FormData): Promise<FormState> {
  return run('customers:manage', data, async (user, input) => {
    await customers.update(user, id, input);
    return saved;
  });
}

export async function removeCustomer(id: string, _: FormState, data: FormData): Promise<FormState> {
  return runThen('customers:manage', data, async (user) => {
    await customers.remove(user, id);
    return '/auftraege/kunden';
  });
}
