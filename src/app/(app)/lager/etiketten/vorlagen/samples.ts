import type { LabelData, Sender } from '../picture.ts';

/** Erfundene Geräte zum Ausprobieren, mit den Angaben der eigenen Firma. */
export function samplesFor(
  sender: Sender,
  shortCode: string,
  address: string,
): { name: string; data: LabelData }[] {
  const shared = { company: sender.name, phone: sender.phone };
  return [
    {
      name: 'Kurzer Name',
      data: {
        ...shared,
        group: 'Netzwerk',
        title: 'TP-Link POE160S',
        description: 'PoE+-Injector, 30 W',
        tag: `${shortCode}-NW-0011`,
        serial: '2238417004512',
        url: `${address}/e/7k3m9x2q4t`,
      },
    },
    {
      name: 'Langer Name',
      data: {
        ...shared,
        group: 'Ton',
        title: 'Sennheiser EW-DX EM 4 Dante Empfänger, 19 Zoll',
        description: 'Vierfach-Empfänger für Funkmikrofone',
        tag: `${shortCode}-TON-0148`,
        serial: '5011-88-20417',
        url: `${address}/e/p4v8c1n6za`,
      },
    },
    {
      name: 'Case',
      data: {
        ...shared,
        group: 'Case',
        title: 'Funkcase 3',
        description: '',
        tag: 'gfr771m27w',
        tagCaption: 'KENNUNG',
        serial: '',
        url: `${address}/e/gfr771m27w`,
      },
    },
  ];
}
