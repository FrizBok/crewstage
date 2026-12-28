import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import { createWithTenant } from '../../src/db/tenant.ts';
import { createAuditService } from '../../src/server/audit.ts';
import { type CompanyInput, createCompanyService } from '../../src/server/company.ts';
import { createDeadlineService } from '../../src/server/deadlines/deadlines.ts';
import { createDocumentService } from '../../src/server/documents/documents.ts';
import { createLogoLoader } from '../../src/server/documents/logo.ts';
import { createNumberService } from '../../src/server/documents/numbers.ts';
import { createServiceService } from '../../src/server/documents/services.ts';
import { createTemplateService } from '../../src/server/documents/templates.ts';
import { createFileService } from '../../src/server/files.ts';
import { createEntryService } from '../../src/server/fleet/entries.ts';
import { createVehicleService } from '../../src/server/fleet/vehicles.ts';
import type { Role } from '../../src/server/permissions.ts';
import { createBookingService } from '../../src/server/orders/bookings.ts';
import { createCustomerService } from '../../src/server/orders/customers.ts';
import { createLoadingService } from '../../src/server/orders/loading.ts';
import { createOrderService } from '../../src/server/orders/orders.ts';
import { createOrderVehicleService } from '../../src/server/orders/vehicles.ts';
import { createArticleService } from '../../src/server/stock/articles.ts';
import { createCaseService } from '../../src/server/stock/cases.ts';
import { createDeviceService } from '../../src/server/stock/devices.ts';
import { createLabelTemplateService } from '../../src/server/stock/label-templates.ts';
import { createLabelService } from '../../src/server/stock/labels.ts';
import { createLookupService } from '../../src/server/stock/lookup.ts';
import { createCategoryService, createLocationService } from '../../src/server/stock/places.ts';
import { createScaleService } from '../../src/server/stock/scale.ts';
import type { Actor } from '../../src/server/stock/shared.ts';
import { createRepairEntryService } from '../../src/server/workshop/entries.ts';
import { createRepairService } from '../../src/server/workshop/repairs.ts';
import { createAbsenceService } from '../../src/server/staff/absences.ts';
import { createHoursService } from '../../src/server/staff/hours.ts';
import { createPeopleService } from '../../src/server/staff/people.ts';
import { instantAt } from '../../src/server/staff/worktime.ts';
import { createCrewService } from '../../src/server/orders/crew.ts';
import { newCompany, newMember } from './tenants.ts';

/** Alle Dienste. today: der Tag, an dem der Test spielt; now: der Zeitpunkt, sonst mittags. */
export async function stockServices(
  app: Pool,
  today: () => string = () => '2027-01-04',
  now: () => Date = () => instantAt(today(), '12:00'),
) {
  const directory = await mkdtemp(path.join(tmpdir(), 'crewstage-stock-'));
  const withTenant = createWithTenant(app);
  const files = createFileService({ withTenant, directory });
  const loadLogo = createLogoLoader({ withTenant, files });
  return {
    loadLogo,
    services: createServiceService({ withTenant }),
    templates: createTemplateService({ withTenant, today, loadLogo }),
    numbers: createNumberService({ withTenant, today }),
    documents: createDocumentService({ withTenant, today, files, loadLogo }),
    directory,
    files,
    company: createCompanyService({ withTenant }),
    audit: createAuditService({ withTenant }),
    articles: createArticleService({ withTenant, files }),
    devices: createDeviceService({ withTenant, today }),
    cases: createCaseService({ withTenant, today }),
    locations: createLocationService({ withTenant }),
    categories: createCategoryService({ withTenant }),
    scale: createScaleService({ withTenant }),
    labels: createLabelService({ withTenant }),
    labelTemplates: createLabelTemplateService({ withTenant }),
    lookup: createLookupService({ withTenant }),
    customers: createCustomerService({ withTenant }),
    orders: createOrderService({ withTenant, today }),
    bookings: createBookingService({ withTenant, today }),
    loading: createLoadingService({ withTenant, today }),
    orderVehicles: createOrderVehicleService({ withTenant, today }),
    vehicles: createVehicleService({ withTenant, today, files }),
    entries: createEntryService({ withTenant, today, files }),
    deadlines: createDeadlineService({ withTenant, today, files }),
    repairs: createRepairService({ withTenant, today, files }),
    repairEntries: createRepairEntryService({ withTenant, today, files }),
    crew: createCrewService({ withTenant, today }),
    people: createPeopleService({ withTenant, today, files }),
    absences: createAbsenceService({ withTenant, today }),
    hours: createHoursService({ withTenant, now }),
  };
}

export type Stock = Awaited<ReturnType<typeof stockServices>>;

/** Was das Formular mit den Firmendaten abschickt. */
export const companyInput = (more: Partial<CompanyInput> = {}): CompanyInput => ({
  name: 'Testfirma',
  street: '',
  postalCode: '',
  city: '',
  email: '',
  phone: '',
  shortCode: '',
  taxation: 'standard',
  ...more,
});

/** Neue Firma mit einem Chef und dem ersten Gewerk (Ton). */
export async function stockCompany(owner: Pool, stock: Stock) {
  const tenant = await newCompany(owner);
  const { companyId, userId } = tenant;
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
  /** Kürzel für Firma und erstes Gewerk, danach vergibt CrewStage Geräte-IDs. */
  const useShortCodes = async (company: string, category: string, tagPattern?: string) => {
    await stock.company.update(tenant, companyInput({ shortCode: company, tagPattern }));
    await stock.categories.update(chef, categoryId, { name: 'Ton', shortCode: category });
  };
  const member = (name: string, ...roles: Role[]) => newMember(owner, companyId, name, roles);
  return { tenant, chef, as, member, categoryId, devicesOf, quantityOf, useShortCodes };
}
