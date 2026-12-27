import type { HoursEntry, PurposeChoices } from '../../../../server/staff/hours.ts';

export interface PurposeOption {
  value: string;
  label: string;
}

/** Auswahl für „Wofür“. Was schon eingetragen ist, steht immer mit drin. */
export function purposeOptions(
  { orders, repairs }: PurposeChoices,
  current: HoursEntry['purpose'] = null,
): PurposeOption[] {
  const options = [
    { value: '', label: 'Allgemein' },
    ...orders.map((one) => ({ value: `order:${one.id}`, label: one.name })),
    ...repairs.map((one) => ({
      value: `repair:${one.id}`,
      label: `Werkstatt Nr. ${one.number}: ${one.name}`,
    })),
  ];
  const value = purposeValue(current);
  if (current && !options.some((one) => one.value === value)) {
    options.push({ value, label: current.name });
  }
  return options;
}

export const purposeValue = (purpose: HoursEntry['purpose']) =>
  purpose ? `${purpose.type}:${purpose.id}` : '';
