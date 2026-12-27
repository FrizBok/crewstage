import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import { createWithTenant } from '../../src/db/tenant.ts';
import { createAuditService } from '../../src/server/audit.ts';
import { createFileService } from '../../src/server/files.ts';
import type { Role } from '../../src/server/permissions.ts';
import { createArticleService } from '../../src/server/stock/articles.ts';
import { createCaseService } from '../../src/server/stock/cases.ts';
import { createDeviceService } from '../../src/server/stock/devices.ts';
import { createLabelService } from '../../src/server/stock/labels.ts';
import { createLookupService } from '../../src/server/stock/lookup.ts';
import { createCategoryService, createLocationService } from '../../src/server/stock/places.ts';
import { createScaleService } from '../../src/server/stock/scale.ts';
import type { Actor } from '../../src/server/stock/shared.ts';
import { newCompany } from './tenants.ts';

export async function stockServices(app: Pool) {
  const directory = await mkdtemp(path.join(tmpdir(), 'crewstage-stock-'));
  const withTenant = createWithTenant(app);
  const files = createFileService({ withTenant, directory });
  return {
    directory,
    files,
    audit: createAuditService({ withTenant }),
    articles: createArticleService({ withTenant, files }),
    devices: createDeviceService({ withTenant }),
    cases: createCaseService({ withTenant }),
    locations: createLocationService({ withTenant }),
    categories: createCategoryService({ withTenant }),
    scale: createScaleService({ withTenant }),
    labels: createLabelService({ withTenant }),
    lookup: createLookupService({ withTenant }),
  };
}

export type Stock = Awaited<ReturnType<typeof stockServices>>;

/** Neue Firma mit einem Chef und dem ersten Gewerk (Ton). */
export async function stockCompany(owner: Pool, stock: Stock) {
  const { companyId, userId } = await newCompany(owner);
  const as = (...roles: Role[]): Actor => ({ id: userId, companyId, roles });
  const chef = as('chef');
  const categoryId = (await stock.categories.list(chef))[0]!.id;
  const devicesOf = (name: string, more: Record<string, unknown> = {}) =>
    stock.articles.create(chef, { kind: 'device', name, categoryId, ...more });
  const quantityOf = (name: string, quantity: number, more: Record<string, unknown> = {}) =>
    stock.articles.create(chef, {
      kind: 'quantity',
      name,
      categoryId,
      quantity: String(quantity),
      ...more,
    });
  return { chef, as, categoryId, devicesOf, quantityOf };
}
