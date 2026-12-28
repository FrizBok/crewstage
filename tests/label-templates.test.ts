import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWithTenant } from '../src/db/tenant.ts';
import { auditChanges, auditTitle } from '../src/server/audit-texts.ts';
import {
  checkedTemplate,
  type LabelSize,
  type LabelTemplate,
  startTemplates,
} from '../src/server/stock/label-model.ts';
import type { Actor } from '../src/server/stock/shared.ts';
import { type Stock, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, ownerPool } from './setup/tenants.ts';

let owner: Pool;
let app: Pool;
let stock: Stock;

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  stock = await stockServices(app);
});
afterAll(() => Promise.all([owner.end(), app.end()]));

const [device, small, cable, tall] = startTemplates as [
  LabelTemplate,
  LabelTemplate,
  LabelTemplate,
  LabelTemplate,
];
const save = (
  actor: Actor,
  changes: Partial<{
    templates: LabelTemplate[];
    removedTemplates: string[];
    sizes: LabelSize[];
    removedSizes: string[];
  }>,
) =>
  stock.labelTemplates.save(actor, {
    templates: [],
    removedTemplates: [],
    sizes: [],
    removedSizes: [],
    ...changes,
  });
const templatesOf = async (actor: Actor) => (await stock.labelTemplates.get(actor)).templates;
const defaultsOf = async (actor: Actor) =>
  (await templatesOf(actor)).filter((one) => one.isDefault).map((one) => one.name);

describe('Etiketten-Vorlagen', () => {
  it('beginnen mit den mitgelieferten, die jede Prüfung bestehen', async () => {
    const { chef } = await stockCompany(owner, stock);
    expect(await templatesOf(chef)).toEqual(startTemplates);
    for (const { id, ...template } of startTemplates) {
      expect([id, checkedTemplate(template)]).toEqual([id, template]);
    }
  });

  it('kommen so zurück, wie sie gespeichert wurden, unter einer eigenen Kennung', async () => {
    const { chef } = await stockCompany(owner, stock);
    const ids = await save(chef, { templates: [device, small, cable, tall] });
    expect(await templatesOf(chef)).toEqual(
      startTemplates.map((one) => ({ ...one, id: ids[one.id] })),
    );

    const [first] = await templatesOf(chef);
    const wider = { ...first!, name: 'Breit', width: 62.5, blocks: first!.blocks.slice(1) };
    expect(await save(chef, { templates: [wider] })).toEqual({});
    expect((await templatesOf(chef))[0]).toEqual(wider);
  });

  it('haben immer genau einen Standard', async () => {
    const { chef } = await stockCompany(owner, stock);
    await save(chef, { templates: [device, small, tall] });
    const [first, second] = await templatesOf(chef);
    await save(chef, {
      templates: [
        { ...first!, isDefault: false },
        { ...second!, isDefault: true },
      ],
    });
    expect(await defaultsOf(chef)).toEqual([second!.name]);
    await save(chef, { removedTemplates: [second!.id] });
    expect(await defaultsOf(chef)).toEqual([first!.name]);
    await expect(
      save(chef, { templates: [device, { ...small, isDefault: true }] }),
    ).rejects.toMatchObject({ field: 'form' });
  });

  it('haben einen eigenen Standard für Kabel, höchstens einen', async () => {
    const { chef } = await stockCompany(owner, stock);
    const cableDefaults = async () =>
      (await templatesOf(chef)).filter((one) => one.isCableDefault).map((one) => one.name);
    await save(chef, { templates: [device, small, cable] });
    expect(await cableDefaults()).toEqual([cable.name]);
    const second = (await templatesOf(chef))[1]!;
    await save(chef, { templates: [{ ...second, isCableDefault: true }] });
    expect(await cableDefaults()).toEqual([second.name]);
    expect(await defaultsOf(chef)).toEqual([device.name]);
    await expect(save(chef, { templates: [cable, { ...cable, id: 'b' }] })).rejects.toMatchObject({
      field: 'form',
    });
    await save(chef, { removedTemplates: [second.id] });
    expect(await cableDefaults()).toEqual([]);
  });

  it('kommen auch aus der Zeit vor der Schriftwahl vollständig zurück', async () => {
    const { chef } = await stockCompany(owner, stock);
    await save(chef, { templates: [device] });
    await createWithTenant(owner)({ companyId: chef.companyId, userId: null }, (tx) =>
      tx.execute(sql`update label_templates set blocks =
        (select jsonb_agg(block - 'font') from jsonb_array_elements(blocks) as block)`),
    );
    expect((await templatesOf(chef))[0]!.blocks.map((block) => block.font)).toEqual(
      device.blocks.map(() => 'funnel'),
    );
  });

  it('überschreiben nicht, was andere inzwischen an anderen Vorlagen geändert haben', async () => {
    const { chef, as } = await stockCompany(owner, stock);
    await save(chef, { templates: [device, small] });
    const [first, second] = await templatesOf(chef);
    await save(as('lager'), { templates: [{ ...first!, name: 'Von der Lagerleitung' }] });
    await save(chef, { templates: [{ ...second!, name: 'Vom Chef' }] });
    expect((await templatesOf(chef)).map((one) => one.name)).toEqual([
      'Von der Lagerleitung',
      'Vom Chef',
    ]);
    // Gelöscht, während noch jemand daran arbeitet: Die Arbeit bleibt erhalten.
    await save(as('lager'), { removedTemplates: [second!.id] });
    await save(chef, { templates: [{ ...second!, name: 'Doch noch da' }] });
    expect((await templatesOf(chef)).map((one) => one.name)).toContain('Doch noch da');
  });

  it.each<[string, unknown]>([
    ['kein Name', { name: ' ' }],
    ['zu breit', { width: 151 }],
    ['keine Zahl', { height: '30' }],
    ['unbekannter Drucker', { dpi: 72 }],
    ['unbekannter Baustein', { blocks: [{ ...device.blocks[0], type: 'preis' }] }],
    ['zu große Schrift', { blocks: [{ ...device.blocks[3], size: 200 }] }],
    ['doppelte Kennung', { blocks: [device.blocks[0], device.blocks[0]] }],
    ['zu viele Bausteine', { blocks: Array(41).fill(device.blocks[0]) }],
  ])('lehnen Unsinn ab: %s', async (_, change) => {
    const { chef } = await stockCompany(owner, stock);
    await expect(
      save(chef, { templates: [{ ...device, ...(change as object) }] }),
    ).rejects.toMatchObject({ field: 'form' });
    expect(await templatesOf(chef)).toEqual(startTemplates);
  });

  it('merken sich eigene Etikettengrößen', async () => {
    const { chef } = await stockCompany(owner, stock);
    const roll = { id: 'neu', name: 'Kabelrolle', width: 62.5, height: 25 };
    const ids = await save(chef, { sizes: [roll] });
    const saved = { ...roll, id: ids.neu! };
    expect((await stock.labelTemplates.get(chef)).sizes).toEqual([saved]);
    await save(chef, { removedSizes: [saved.id] });
    expect((await stock.labelTemplates.get(chef)).sizes).toEqual([]);
  });

  it('bleiben in der eigenen Firma', async () => {
    const a = await stockCompany(owner, stock);
    const b = await stockCompany(owner, stock);
    await save(a.chef, { templates: [device] });
    const [foreign] = await templatesOf(a.chef);
    expect(await templatesOf(b.chef)).toEqual(startTemplates);
    await save(b.chef, { removedTemplates: [foreign!.id] });
    await save(b.chef, { templates: [{ ...foreign!, name: 'Übernommen' }] });
    expect(await templatesOf(a.chef)).toEqual([foreign]);
  });

  it('stehen lesbar im Protokoll', async () => {
    const { chef } = await stockCompany(owner, stock);
    await save(chef, { templates: [device] });
    const [first] = await templatesOf(chef);
    await save(chef, { templates: [{ ...first!, width: 62.5, blocks: [] }] });
    const { entries } = await stock.audit.list({ companyId: chef.companyId, userId: chef.id }, {});
    const change = entries.find((one) => one.table === 'label_templates' && one.newValues.blocks)!;
    expect(auditTitle(change)).toMatch(/ hat die Etiketten-Vorlage Gerät geändert$/);
    expect(auditChanges(change).sort()).toEqual(['Bausteine geändert', 'Breite: 50 mm → 62,5 mm']);
  });
});
