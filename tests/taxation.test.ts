import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditChanges } from '../src/server/audit-texts.ts';
import type { AuditEntry } from '../src/server/audit.ts';
import { withVat } from '../src/server/taxation.ts';
import { companyInput, type Stock, stockCompany, stockServices } from './setup/stock.ts';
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

describe('Umsatzsteuer', () => {
  it.each([
    [450_00, 85_50, 535_50],
    [0, 0, 0],
    // 0,475 € werden aufgerundet, 0,095 € ebenso.
    [2_50, 48, 2_98],
    [50, 10, 60],
  ])('kommt bei normaler Besteuerung mit 19 %% auf %i Cent', (net, vat, gross) => {
    expect(withVat(net, 'standard')).toEqual({ vatCents: vat, totalCents: gross });
  });

  it('entfällt bei Kleinunternehmern', () => {
    expect(withVat(450_00, 'small_business')).toEqual({ vatCents: 0, totalCents: 450_00 });
  });
});

describe('Besteuerung der Firma', () => {
  it('ist normal, bis die Firma etwas anderes wählt', async () => {
    const { tenant } = await stockCompany(owner, stock);
    expect((await stock.company.get(tenant)).taxation).toBe('standard');
  });

  it('lässt sich umstellen, ohne eingetragene Preise zu ändern', async () => {
    const { chef, tenant, devicesOf } = await stockCompany(owner, stock);
    const other = await stockCompany(owner, stock);
    const lamp = await devicesOf('Robe Spiider', { dailyPrice: '75', purchaseValue: '1290' });
    const amounts = async () => {
      const article = (await stock.articles.get(chef, lamp))!;
      const device = (await stock.devices.get(chef, article.devices[0]!.id))!;
      return [article.dailyPriceCents, device.purchaseValueCents];
    };
    for (const taxation of ['small_business', 'standard']) {
      await stock.company.update(tenant, companyInput({ taxation }));
      expect((await stock.company.get(tenant)).taxation).toBe(taxation);
      expect(await amounts()).toEqual([75_00, 1290_00]);
    }
    await stock.company.update(tenant, companyInput({ taxation: 'small_business' }));
    expect((await stock.company.get(other.tenant)).taxation).toBe('standard');
  });

  it.each([null, '', '7'])('weist %j ab', async (taxation) => {
    const { tenant } = await stockCompany(owner, stock);
    await expect(stock.company.update(tenant, companyInput({ taxation }))).rejects.toMatchObject({
      field: 'taxation',
    });
  });

  it('steht verständlich im Protokoll', () => {
    const entry = {
      table: 'companies',
      action: 'update',
      oldValues: { taxation: 'standard' },
      newValues: { taxation: 'small_business' },
    } as unknown as AuditEntry;
    expect(auditChanges(entry)).toEqual([
      'Besteuerung: Normale Besteuerung (19 %) → Kleinunternehmerregelung (0 %)',
    ]);
  });
});
