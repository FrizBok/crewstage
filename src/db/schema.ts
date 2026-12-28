import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgSchema,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { DocumentContent, Layout, TemplateTexts } from '../server/documents/model.ts';
import type { Block } from '../server/stock/label-model.ts';

/*
 * Firmentrennung, Protokoll und Rechte stehen nicht hier, sondern in den Migrationen
 * (app.protect_table und grant). Regeln für neue Tabellen: docs/plaene/phase-1-fundament.md
 */

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
};

export const userRole = pgEnum('user_role', ['chef', 'buero', 'lager', 'techniker']);

/** Wer im Absender steht, wenn die Firma an Kunden schreibt. */
export const mailSender = pgEnum('mail_sender', ['crewstage', 'own']);

/** Bestimmt, ob Mietpreise netto sind und wie viel Umsatzsteuer dazukommt, siehe src/server/taxation.ts */
export const taxation = pgEnum('taxation', ['standard', 'small_business']);

export const companies = pgTable(
  'companies',
  {
    id: id(),
    name: text().notNull(),
    street: text().notNull().default(''),
    postalCode: text().notNull().default(''),
    city: text().notNull().default(''),
    /** Antworten auf Mails der Firma gehen hierhin. */
    email: text().notNull().default(''),
    /** Steht auf den Etiketten, damit sich Finder melden können. */
    phone: text().notNull().default(''),
    /** Anfang der Geräte-IDs, siehe src/server/stock/tags.ts */
    shortCode: text().notNull().default(''),
    /** Aufbau neuer Geräte-IDs, siehe src/server/stock/tag-pattern.ts */
    tagPattern: text().notNull().default('%Kürzelfirma%-%Gewerkkürzel%-%Gerätenummer%'),
    taxation: taxation().notNull().default('standard'),
    /* Für die Fußzeile der Belege, siehe docs/plaene/phase-7-angebote.md */
    website: text().notNull().default(''),
    /** Inhaber oder Geschäftsführung. */
    owners: text().notNull().default(''),
    /** Registergericht und Nummer. */
    registerEntry: text().notNull().default(''),
    taxNumber: text().notNull().default(''),
    vatId: text().notNull().default(''),
    bankName: text().notNull().default(''),
    iban: text().notNull().default(''),
    bic: text().notNull().default(''),
    mailSender: mailSender().notNull().default('crewstage'),
    logoFileId: uuid(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'companies_logo_fk',
      columns: [t.id, t.logoFileId],
      foreignColumns: [files.companyId, files.id],
    }),
  ],
);

/** Verzeichnis der Dateien. Der Inhalt liegt außerhalb der Datenbank, siehe src/server/files.ts */
export const files = pgTable(
  'files',
  {
    id: id(),
    companyId: uuid()
      .notNull()
      .references((): AnyPgColumn => companies.id),
    name: text().notNull(),
    mimeType: text().notNull(),
    size: integer().notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [unique('files_company_id_id_unique').on(t.companyId, t.id)],
);

export const users = pgTable(
  'users',
  {
    id: id(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    name: text().notNull(),
    // Über alle Firmen eindeutig, weil ein Zugang zu genau einer Firma gehört.
    email: text().notNull().unique(),
    roles: userRole().array().notNull(),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    unique('users_company_id_id_unique').on(t.companyId, t.id),
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check('users_roles_not_empty', sql`cardinality(${t.roles}) > 0`),
  ],
);

export const mailSecurity = pgEnum('mail_security', ['tls', 'starttls']);

const smtpAccess = {
  host: text().notNull(),
  port: integer().notNull(),
  security: mailSecurity().notNull(),
  username: text().notNull(),
  passwordEncrypted: text().notNull(),
  fromName: text().notNull(),
  fromAddress: text().notNull(),
};

/** Eigener SMTP-Zugang einer Firma, höchstens einer. Das Protokoll maskiert Spalten auf _encrypted. */
export const mailSettings = pgTable('mail_settings', {
  id: id(),
  companyId: uuid()
    .notNull()
    .unique()
    .references(() => companies.id),
  ...smtpAccess,
  ...timestamps,
});

export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Ohne Fremdschlüssel: Der Eintrag überlebt den Nutzer. Leer bei Verwaltungsbefehlen.
    actorUserId: uuid(),
    tableName: text().notNull(),
    rowId: uuid().notNull(),
    action: text({ enum: ['insert', 'update', 'delete'] }).notNull(),
    oldValues: jsonb().$type<Record<string, unknown>>(),
    newValues: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [index().on(t.companyId, t.tableName, t.rowId, t.at)],
);

/* Lager, siehe docs/plaene/phase-2-lager.md */

const companyId = () =>
  uuid()
    .notNull()
    .references(() => companies.id);

/** Steht im QR-Code des Etiketts. Zufällig, damit sich Kennungen nicht erraten lassen. */
const code = () => text().notNull();

export const categories = pgTable(
  'categories',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    /** Mittelteil der Geräte-IDs, siehe src/server/stock/tags.ts */
    shortCode: text().notNull().default(''),
    /** So viele Stellen hat die laufende Nummer neuer Geräte-IDs mindestens. */
    numberDigits: smallint().notNull().default(4),
    position: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    unique('categories_company_id_id_unique').on(t.companyId, t.id),
    uniqueIndex('categories_name_unique').on(t.companyId, sql`lower(${t.name})`),
    check('categories_number_digits_check', sql`${t.numberDigits} between 3 and 6`),
  ],
);

export const locations = pgTable(
  'locations',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    parentId: uuid(),
    ...timestamps,
  },
  (t) => [
    unique('locations_company_id_id_unique').on(t.companyId, t.id),
    foreignKey({
      name: 'locations_parent_fk',
      columns: [t.companyId, t.parentId],
      foreignColumns: [t.companyId, t.id],
    }),
    // Ohne übergeordneten Ort zählt die Firma als solcher, sonst wären zwei „Halle 1“ möglich.
    uniqueIndex('locations_name_unique').on(
      t.companyId,
      sql`coalesce(${t.parentId}, ${t.companyId})`,
      sql`lower(${t.name})`,
    ),
  ],
);

/** device: jedes Stück einzeln in devices. quantity: nur eine Stückzahl. */
export const articleKind = pgEnum('article_kind', ['device', 'quantity']);

/** Mietpreis über mehrere Tage: Tagespreis mal Tage oder nach der Staffel der Firma. */
export const pricing = pgEnum('pricing', ['daily', 'scale']);

export const articles = pgTable(
  'articles',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    description: text().notNull().default(''),
    note: text().notNull().default(''),
    kind: articleKind().notNull(),
    categoryId: uuid().notNull(),
    locationId: uuid(),
    /** Nur bei Mengen. Bei Einzelgeräten zählen die Geräte. */
    quantity: integer().notNull().default(0),
    minStock: integer(),
    /** Einzelgeräte mit eigener Nummer, bei denen im Verleih nur die Anzahl zählt, etwa Kabel. */
    countedOnly: boolean().notNull().default(false),
    /** Bei Einzelgeräten: so viele fehlen, ohne dass die Nummer feststeht. */
    missing: integer().notNull().default(0),
    /** Ohne Umsatzsteuer, siehe companies.taxation. Leer heißt: noch kein Preis. */
    dailyPriceCents: integer(),
    pricing: pricing().notNull().default('daily'),
    photoFileId: uuid(),
    code: code(),
    /** Ausgelistetes Material verschwindet aus den Listen, bleibt aber für alte Aufträge erhalten. */
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    unique('articles_company_id_id_unique').on(t.companyId, t.id),
    unique('articles_code_unique').on(t.companyId, t.code),
    uniqueIndex('articles_name_unique').on(t.companyId, sql`lower(${t.name})`),
    foreignKey({
      name: 'articles_category_fk',
      columns: [t.companyId, t.categoryId],
      foreignColumns: [categories.companyId, categories.id],
    }),
    foreignKey({
      name: 'articles_location_fk',
      columns: [t.companyId, t.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    foreignKey({
      name: 'articles_photo_fk',
      columns: [t.companyId, t.photoFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    check(
      'articles_quantity',
      sql`${t.quantity} >= 0 and (${t.kind} = 'quantity' or ${t.quantity} = 0)`,
    ),
    check(
      'articles_counted',
      sql`${t.missing} >= 0 and (${t.kind} = 'device' or (not ${t.countedOnly} and ${t.missing} = 0))`,
    ),
    check('articles_min_stock', sql`${t.minStock} is null or ${t.minStock} > 0`),
    check('articles_daily_price', sql`${t.dailyPriceCents} is null or ${t.dailyPriceCents} >= 0`),
  ],
);

export const cases = pgTable(
  'cases',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    note: text().notNull().default(''),
    locationId: uuid(),
    code: code(),
    labelPrinted: boolean().notNull().default(false),
    /** Aufgelöst wird ein Case, das in Aufträgen steht. Dort bleibt sein Name lesbar. */
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    unique('cases_company_id_id_unique').on(t.companyId, t.id),
    unique('cases_code_unique').on(t.companyId, t.code),
    uniqueIndex('cases_name_unique')
      .on(t.companyId, sql`lower(${t.name})`)
      .where(sql`${t.active}`),
    foreignKey({
      name: 'cases_location_fk',
      columns: [t.companyId, t.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
  ],
);

export const deviceCondition = pgEnum('device_condition', ['ok', 'defective', 'retired']);

export const devices = pgTable(
  'devices',
  {
    id: id(),
    companyId: companyId(),
    articleId: uuid().notNull(),
    /** Fortlaufend je Firma. Steht auf dem Etikett, solange das Gerät keine eigene ID hat. */
    inventoryNumber: integer().notNull(),
    /** Geräte-ID der Firma, zum Beispiel ABC-TON-0001. Leer heißt: keine. */
    tag: text().notNull().default(''),
    serialNumber: text().notNull().default(''),
    condition: deviceCondition().notNull().default('ok'),
    /** Leer heißt: dort, wo das Material liegt. Steckt das Gerät in einem Case, gilt dessen Ort. */
    locationId: uuid(),
    caseId: uuid(),
    purchasedOn: date(),
    purchaseValueCents: integer(),
    note: text().notNull().default(''),
    code: code(),
    labelPrinted: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique('devices_company_id_id_unique').on(t.companyId, t.id),
    unique('devices_code_unique').on(t.companyId, t.code),
    unique('devices_inventory_number_unique').on(t.companyId, t.inventoryNumber),
    uniqueIndex('devices_tag_unique')
      .on(t.companyId, sql`lower(${t.tag})`)
      .where(sql`${t.tag} <> ''`),
    uniqueIndex('devices_serial_number_unique')
      .on(t.companyId, t.articleId, sql`lower(${t.serialNumber})`)
      .where(sql`${t.serialNumber} <> ''`),
    index().on(t.companyId, t.caseId),
    foreignKey({
      name: 'devices_article_fk',
      columns: [t.companyId, t.articleId],
      foreignColumns: [articles.companyId, articles.id],
    }),
    foreignKey({
      name: 'devices_location_fk',
      columns: [t.companyId, t.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    foreignKey({
      name: 'devices_case_fk',
      columns: [t.companyId, t.caseId],
      foreignColumns: [cases.companyId, cases.id],
    }),
    check(
      'devices_purchase_value',
      sql`${t.purchaseValueCents} is null or ${t.purchaseValueCents} >= 0`,
    ),
    check('devices_retired_without_case', sql`${t.condition} <> 'retired' or ${t.caseId} is null`),
  ],
);

/** Mengenartikel in einem Case. Einzelgeräte verweisen selbst auf ihr Case. */
export const caseItems = pgTable(
  'case_items',
  {
    id: id(),
    companyId: companyId(),
    caseId: uuid().notNull(),
    articleId: uuid().notNull(),
    quantity: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    unique('case_items_article_unique').on(t.companyId, t.caseId, t.articleId),
    index().on(t.companyId, t.articleId),
    foreignKey({
      name: 'case_items_case_fk',
      columns: [t.companyId, t.caseId],
      foreignColumns: [cases.companyId, cases.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'case_items_article_fk',
      columns: [t.companyId, t.articleId],
      foreignColumns: [articles.companyId, articles.id],
    }),
    check('case_items_quantity', sql`${t.quantity} > 0`),
  ],
);

/** Mietstaffel einer Firma, höchstens eine. Fehlt sie, gilt der Vorschlag aus stock/pricing.ts. */
export const priceScales = pgTable('price_scales', {
  id: id(),
  companyId: companyId().unique(),
  /** Stelle 1: Faktor für einen Miettag, Stelle 2: für zwei Miettage und so weiter. */
  factors: numeric({ precision: 6, scale: 2, mode: 'number' }).array().notNull(),
  /** Kommt für jeden Tag hinzu, der über die Liste hinausgeht. */
  extraDayFactor: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
  ...timestamps,
});

const millimetres = () => numeric({ precision: 4, scale: 1, mode: 'number' }).notNull();

/** Selbst gestaltete Etiketten. Fehlen sie, gelten die Vorlagen aus stock/label-model.ts. */
export const labelTemplates = pgTable(
  'label_templates',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    width: millimetres(),
    height: millimetres(),
    margin: millimetres(),
    /** Auflösung des Druckers in Punkten je Zoll. */
    dpi: integer().notNull(),
    blocks: jsonb().$type<Block[]>().notNull(),
    isDefault: boolean().notNull().default(false),
    isCableDefault: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index().on(t.companyId),
    uniqueIndex('label_templates_default_unique')
      .on(t.companyId)
      .where(sql`${t.isDefault}`),
    uniqueIndex('label_templates_cable_default_unique')
      .on(t.companyId)
      .where(sql`${t.isCableDefault}`),
  ],
);

/** Eigene Etikettengrößen zum Auswählen in den Vorlagen. */
export const labelSizes = pgTable(
  'label_sizes',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    width: millimetres(),
    height: millimetres(),
    ...timestamps,
  },
  (t) => [index().on(t.companyId)],
);

/* Aufträge, siehe docs/plaene/phase-3-auftraege.md */

export const customers = pgTable(
  'customers',
  {
    id: id(),
    companyId: companyId(),
    /** Firma oder Person. */
    name: text().notNull(),
    contact: text().notNull().default(''),
    email: text().notNull().default(''),
    phone: text().notNull().default(''),
    street: text().notNull().default(''),
    postalCode: text().notNull().default(''),
    city: text().notNull().default(''),
    note: text().notNull().default(''),
    ...timestamps,
  },
  (t) => [
    unique('customers_company_id_id_unique').on(t.companyId, t.id),
    uniqueIndex('customers_name_unique').on(t.companyId, sql`lower(${t.name})`),
  ],
);

export const orderKind = pgEnum('order_kind', ['event', 'rental']);

/** Gilt für alles, was am Auftrag hängt. Unterwegs und zurück ergeben sich aus issued_items. */
export const orderStatus = pgEnum('order_status', ['tentative', 'confirmed', 'cancelled']);

export const orders = pgTable(
  'orders',
  {
    id: id(),
    companyId: companyId(),
    /** Fortlaufend je Firma. */
    number: integer().notNull(),
    name: text().notNull(),
    kind: orderKind().notNull(),
    status: orderStatus().notNull().default('tentative'),
    customerId: uuid(),
    place: text().notNull().default(''),
    note: text().notNull().default(''),
    /** Abfahrt oder Abholung. Ortszeit ohne Zeitzone, denn gerechnet wird nur in ganzen Tagen. */
    startsOn: date().notNull(),
    startsAt: time().notNull(),
    /** Rückkehr oder Rückgabe. */
    endsOn: date().notNull(),
    endsAt: time().notNull(),
    ...timestamps,
  },
  (t) => [
    unique('orders_company_id_id_unique').on(t.companyId, t.id),
    unique('orders_number_unique').on(t.companyId, t.number),
    index().on(t.companyId, t.endsOn),
    foreignKey({
      name: 'orders_customer_fk',
      columns: [t.companyId, t.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    check('orders_period', sql`(${t.startsOn}, ${t.startsAt}) <= (${t.endsOn}, ${t.endsAt})`),
  ],
);

/** Was ein Auftrag braucht: ein Material mit Stückzahl, ein ganzes Case, ein Fahrzeug oder eine Person. */
export const bookings = pgTable(
  'bookings',
  {
    id: id(),
    companyId: companyId(),
    orderId: uuid().notNull(),
    articleId: uuid(),
    caseId: uuid(),
    vehicleId: uuid(),
    /** Wer das Fahrzeug fährt. Leer heißt: steht noch nicht fest. */
    driverId: uuid(),
    /** Wer eingeplant ist. */
    userId: uuid(),
    /** Aufgabe der eingeplanten Person, zum Beispiel „Licht“. */
    job: text().notNull().default(''),
    quantity: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    unique('bookings_article_unique').on(t.companyId, t.orderId, t.articleId),
    unique('bookings_case_unique').on(t.companyId, t.orderId, t.caseId),
    unique('bookings_vehicle_unique').on(t.companyId, t.orderId, t.vehicleId),
    unique('bookings_user_unique').on(t.companyId, t.orderId, t.userId),
    index().on(t.companyId, t.articleId),
    index().on(t.companyId, t.caseId),
    index().on(t.companyId, t.vehicleId),
    index().on(t.companyId, t.userId),
    foreignKey({
      name: 'bookings_order_fk',
      columns: [t.companyId, t.orderId],
      foreignColumns: [orders.companyId, orders.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'bookings_article_fk',
      columns: [t.companyId, t.articleId],
      foreignColumns: [articles.companyId, articles.id],
    }),
    foreignKey({
      name: 'bookings_case_fk',
      columns: [t.companyId, t.caseId],
      foreignColumns: [cases.companyId, cases.id],
    }),
    foreignKey({
      name: 'bookings_vehicle_fk',
      columns: [t.companyId, t.vehicleId],
      foreignColumns: [vehicles.companyId, vehicles.id],
    }),
    foreignKey({
      name: 'bookings_driver_fk',
      columns: [t.companyId, t.driverId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: 'bookings_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    check(
      'bookings_target',
      sql`num_nonnulls(${t.articleId}, ${t.caseId}, ${t.vehicleId}, ${t.userId}) = 1
        and (${t.driverId} is null or ${t.vehicleId} is not null)
        and (${t.job} = '' or ${t.userId} is not null)`,
    ),
    check(
      'bookings_quantity',
      sql`${t.quantity} > 0 and (${t.articleId} is not null or ${t.quantity} = 1)`,
    ),
  ],
);

/**
 * Was ein Auftrag wirklich mitgenommen hat. Jede Zeile ist ein Gerät, eine Menge oder ein Case;
 * der Inhalt eines Case hat eigene Zeilen, die über in_case_id auf das Case zeigen.
 */
export const issuedItems = pgTable(
  'issued_items',
  {
    id: id(),
    companyId: companyId(),
    orderId: uuid().notNull(),
    articleId: uuid(),
    deviceId: uuid(),
    caseId: uuid(),
    inCaseId: uuid(),
    quantity: integer().notNull().default(1),
    returned: integer().notNull().default(0),
    lost: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique('issued_items_device_unique').on(t.companyId, t.orderId, t.deviceId),
    unique('issued_items_case_unique').on(t.companyId, t.orderId, t.caseId),
    uniqueIndex('issued_items_quantity_unique')
      .on(t.companyId, t.orderId, t.articleId, sql`coalesce(${t.inCaseId}, ${t.orderId})`)
      .where(sql`${t.deviceId} is null and ${t.articleId} is not null`),
    // Unterwegs ist jedes Gerät und jedes Case höchstens auf einem Auftrag.
    uniqueIndex('issued_items_device_out')
      .on(t.companyId, t.deviceId)
      .where(sql`${t.returned} + ${t.lost} < ${t.quantity}`),
    uniqueIndex('issued_items_case_out')
      .on(t.companyId, t.caseId)
      .where(sql`${t.returned} + ${t.lost} < ${t.quantity}`),
    index().on(t.companyId, t.articleId),
    foreignKey({
      name: 'issued_items_order_fk',
      columns: [t.companyId, t.orderId],
      foreignColumns: [orders.companyId, orders.id],
    }),
    foreignKey({
      name: 'issued_items_article_fk',
      columns: [t.companyId, t.articleId],
      foreignColumns: [articles.companyId, articles.id],
    }),
    foreignKey({
      name: 'issued_items_device_fk',
      columns: [t.companyId, t.deviceId],
      foreignColumns: [devices.companyId, devices.id],
    }),
    foreignKey({
      name: 'issued_items_case_fk',
      columns: [t.companyId, t.caseId],
      foreignColumns: [cases.companyId, cases.id],
    }),
    foreignKey({
      name: 'issued_items_in_case_fk',
      columns: [t.companyId, t.inCaseId],
      foreignColumns: [cases.companyId, cases.id],
    }),
    check(
      'issued_items_target',
      sql`num_nonnulls(${t.articleId}, ${t.caseId}) = 1
        and (${t.deviceId} is null or ${t.articleId} is not null)
        and (${t.inCaseId} is null or ${t.caseId} is null)`,
    ),
    check(
      'issued_items_quantity',
      sql`${t.quantity} > 0 and ${t.returned} >= 0 and ${t.lost} >= 0
        and ${t.returned} + ${t.lost} <= ${t.quantity}
        and (${t.quantity} = 1 or num_nonnulls(${t.deviceId}, ${t.caseId}) = 0)`,
    ),
  ],
);

/* Fuhrpark und Fristen, siehe docs/plaene/phase-4-fuhrpark.md */

export const vehicleKind = pgEnum('vehicle_kind', ['car', 'van', 'truck', 'trailer', 'other']);
export const vehicleOwnership = pgEnum('vehicle_ownership', ['own', 'leased', 'rented']);

export const vehicles = pgTable(
  'vehicles',
  {
    id: id(),
    companyId: companyId(),
    /** So heißt das Fahrzeug im Alltag, zum Beispiel „Sprinter 1“. */
    name: text().notNull(),
    licensePlate: text().notNull().default(''),
    kind: vehicleKind().notNull(),
    ownership: vehicleOwnership().notNull().default('own'),
    condition: deviceCondition().notNull().default('ok'),
    payloadKg: integer(),
    loadLengthCm: integer(),
    loadWidthCm: integer(),
    loadHeightCm: integer(),
    /** Nötige Führerscheinklasse, siehe src/server/fleet/vehicles.ts */
    licenseClass: text().notNull().default(''),
    note: text().notNull().default(''),
    /** Fahrzeugschein als Bild oder PDF. */
    registrationFileId: uuid(),
    ...timestamps,
  },
  (t) => [
    unique('vehicles_company_id_id_unique').on(t.companyId, t.id),
    // Der Nachfolger eines ausgemusterten Fahrzeugs darf wieder so heißen.
    uniqueIndex('vehicles_name_unique')
      .on(t.companyId, sql`lower(${t.name})`)
      .where(sql`${t.condition} <> 'retired'`),
    uniqueIndex('vehicles_license_plate_unique')
      .on(t.companyId, t.licensePlate)
      .where(sql`${t.licensePlate} <> '' and ${t.condition} <> 'retired'`),
    foreignKey({
      name: 'vehicles_registration_fk',
      columns: [t.companyId, t.registrationFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    check(
      'vehicles_measures',
      sql`least(${t.payloadKg}, ${t.loadLengthCm}, ${t.loadWidthCm}, ${t.loadHeightCm}) > 0`,
    ),
  ],
);

/** odometer: nur abgelesen. Alles andere sind Kosten, bei denen der Kilometerstand dabeistehen kann. */
export const vehicleEntryKind = pgEnum('vehicle_entry_kind', [
  'odometer',
  'fuel',
  'repair',
  'insurance',
  'tax',
  'toll',
  'leasing',
  'other',
]);

export const vehicleEntries = pgTable(
  'vehicle_entries',
  {
    id: id(),
    companyId: companyId(),
    vehicleId: uuid().notNull(),
    kind: vehicleEntryKind().notNull(),
    enteredOn: date().notNull(),
    odometerKm: integer(),
    /** Brutto, wie auf dem Beleg. */
    amountCents: integer(),
    liters: numeric({ precision: 7, scale: 2, mode: 'number' }),
    note: text().notNull().default(''),
    receiptFileId: uuid(),
    ...timestamps,
  },
  (t) => [
    unique('vehicle_entries_company_id_id_unique').on(t.companyId, t.id),
    index().on(t.companyId, t.vehicleId, t.enteredOn),
    foreignKey({
      name: 'vehicle_entries_vehicle_fk',
      columns: [t.companyId, t.vehicleId],
      foreignColumns: [vehicles.companyId, vehicles.id],
    }),
    foreignKey({
      name: 'vehicle_entries_receipt_fk',
      columns: [t.companyId, t.receiptFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    check(
      'vehicle_entries_values',
      sql`(${t.kind} = 'odometer') = (${t.amountCents} is null)
        and (${t.kind} <> 'odometer' or ${t.odometerKm} is not null)
        and (${t.liters} is null or (${t.kind} = 'fuel' and ${t.liters} > 0))
        and (${t.amountCents} is null or ${t.amountCents} >= 0)
        and (${t.odometerKm} is null or ${t.odometerKm} >= 0)`,
    ),
  ],
);

/** Bezeichnungen und übliche Abstände stehen in src/server/deadlines/kinds.ts */
export const deadlineKind = pgEnum('deadline_kind', [
  'hu',
  'sp',
  'uvv',
  'service',
  'tires',
  'insurance',
  'leasing_end',
  'rental_end',
  'electrical',
  'rigging',
  'maintenance',
  'other',
  'license_check',
  'briefing',
  'certificate',
]);

/** Etwas, das bis zu einem Tag erledigt sein muss, meist wiederkehrend. */
export const deadlines = pgTable(
  'deadlines',
  {
    id: id(),
    companyId: companyId(),
    vehicleId: uuid(),
    deviceId: uuid(),
    /** Nur bei Mengen. Bei Einzelgeräten hat jedes Gerät seine eigene Frist. */
    articleId: uuid(),
    userId: uuid(),
    /** Bei Personen: die Qualifikation, die an diesem Tag abläuft. */
    qualificationId: uuid(),
    kind: deadlineKind().notNull(),
    /** Eigene Bezeichnung, bei „other“ und „certificate“. */
    title: text().notNull().default(''),
    dueOn: date().notNull(),
    /** Leer heißt: einmalig. */
    intervalMonths: integer(),
    /** So viele Tage vorher gilt die Frist als bald fällig. */
    remindDays: integer().notNull(),
    note: text().notNull().default(''),
    /** Abgeschlossen: einmalig erledigt oder beendet. */
    closedOn: date(),
    ...timestamps,
  },
  (t) => [
    unique('deadlines_company_id_id_unique').on(t.companyId, t.id),
    uniqueIndex('deadlines_open_unique')
      .on(
        t.companyId,
        sql`coalesce(${t.vehicleId}, ${t.deviceId}, ${t.articleId}, ${t.userId})`,
        t.kind,
        sql`lower(${t.title})`,
      )
      .where(sql`${t.closedOn} is null`),
    index().on(t.companyId, t.dueOn),
    foreignKey({
      name: 'deadlines_vehicle_fk',
      columns: [t.companyId, t.vehicleId],
      foreignColumns: [vehicles.companyId, vehicles.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'deadlines_device_fk',
      columns: [t.companyId, t.deviceId],
      foreignColumns: [devices.companyId, devices.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'deadlines_article_fk',
      columns: [t.companyId, t.articleId],
      foreignColumns: [articles.companyId, articles.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'deadlines_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    // Mit der Person, damit eine Frist nie an der Qualifikation von jemand anderem hängt.
    foreignKey({
      name: 'deadlines_qualification_fk',
      columns: [t.companyId, t.userId, t.qualificationId],
      foreignColumns: [qualifications.companyId, qualifications.userId, qualifications.id],
    }).onDelete('cascade'),
    check(
      'deadlines_target',
      sql`num_nonnulls(${t.vehicleId}, ${t.deviceId}, ${t.articleId}, ${t.userId}) = 1
        and (${t.qualificationId} is null or ${t.userId} is not null)`,
    ),
    check('deadlines_title', sql`${t.kind} <> 'other' or ${t.title} <> ''`),
    check('deadlines_interval', sql`${t.intervalMonths} > 0 and ${t.remindDays} >= 0`),
  ],
);

/** Nachweis: Eine Frist wurde erledigt oder eine Prüfung nicht bestanden. */
export const deadlineChecks = pgTable(
  'deadline_checks',
  {
    id: id(),
    companyId: companyId(),
    deadlineId: uuid().notNull(),
    /** Wann es fällig war. Beim Zurücknehmen gilt das wieder. */
    dueOn: date().notNull(),
    doneOn: date().notNull(),
    passed: boolean().notNull(),
    /** Wer geprüft hat, auch von außerhalb. */
    inspector: text().notNull().default(''),
    note: text().notNull().default(''),
    /** Ein Prüfbericht kann für viele Geräte gelten. */
    reportFileId: uuid(),
    ...timestamps,
  },
  (t) => [
    unique('deadline_checks_company_id_id_unique').on(t.companyId, t.id),
    index().on(t.companyId, t.deadlineId),
    index().on(t.companyId, t.reportFileId),
    // Ohne „cascade“: Was dokumentiert ist, verhindert das Löschen.
    foreignKey({
      name: 'deadline_checks_deadline_fk',
      columns: [t.companyId, t.deadlineId],
      foreignColumns: [deadlines.companyId, deadlines.id],
    }),
    foreignKey({
      name: 'deadline_checks_report_fk',
      columns: [t.companyId, t.reportFileId],
      foreignColumns: [files.companyId, files.id],
    }),
  ],
);

/* Werkstatt, siehe docs/plaene/phase-5-werkstatt.md */

/** Die letzten beiden schließen den Auftrag: freigegeben oder nicht zu retten. */
export const repairStatus = pgEnum('repair_status', [
  'reported',
  'in_progress',
  'waiting',
  'done',
  'released',
  'scrapped',
]);

/** Werkstattauftrag für ein Fahrzeug, ein Gerät oder eine Stückzahl eines Mengenartikels. */
export const repairs = pgTable(
  'repairs',
  {
    id: id(),
    companyId: companyId(),
    /** Fortlaufend je Firma. */
    number: integer().notNull(),
    vehicleId: uuid(),
    deviceId: uuid(),
    articleId: uuid(),
    quantity: integer().notNull().default(1),
    /** Was kaputt oder zu tun ist, in wenigen Worten. */
    title: text().notNull(),
    description: text().notNull().default(''),
    status: repairStatus().notNull().default('reported'),
    /** Nicht einsatzfähig: gesperrt bis zur Freigabe, siehe src/server/workshop/blocking.ts */
    blocksUse: boolean().notNull(),
    /** Fremde Werkstatt. Leer heißt: im eigenen Haus. */
    workshop: text().notNull().default(''),
    /** Der Auftrag, bei dem es aufgefallen ist. */
    orderId: uuid(),
    /** Die Prüfung oder Wartung, aus der er entstanden ist. */
    deadlineId: uuid(),
    photoFileId: uuid(),
    reportedOn: date().notNull(),
    /** Leer bei allem, was schon vor den Werkstattaufträgen defekt war. */
    reportedBy: uuid(),
    closedOn: date(),
    ...timestamps,
  },
  (t) => [
    unique('repairs_company_id_id_unique').on(t.companyId, t.id),
    unique('repairs_number_unique').on(t.companyId, t.number),
    index().on(t.companyId, t.closedOn),
    index().on(t.companyId, t.vehicleId),
    index().on(t.companyId, t.deviceId),
    index().on(t.companyId, t.articleId),
    index().on(t.companyId, t.orderId),
    index().on(t.companyId, t.deadlineId),
    // Ohne „cascade“: Was in der Werkstatt war, verhindert das Löschen.
    foreignKey({
      name: 'repairs_vehicle_fk',
      columns: [t.companyId, t.vehicleId],
      foreignColumns: [vehicles.companyId, vehicles.id],
    }),
    foreignKey({
      name: 'repairs_device_fk',
      columns: [t.companyId, t.deviceId],
      foreignColumns: [devices.companyId, devices.id],
    }),
    foreignKey({
      name: 'repairs_article_fk',
      columns: [t.companyId, t.articleId],
      foreignColumns: [articles.companyId, articles.id],
    }),
    foreignKey({
      name: 'repairs_order_fk',
      columns: [t.companyId, t.orderId],
      foreignColumns: [orders.companyId, orders.id],
    }),
    foreignKey({
      name: 'repairs_deadline_fk',
      columns: [t.companyId, t.deadlineId],
      foreignColumns: [deadlines.companyId, deadlines.id],
    }),
    foreignKey({
      name: 'repairs_photo_fk',
      columns: [t.companyId, t.photoFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: 'repairs_reported_by_fk',
      columns: [t.companyId, t.reportedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    check('repairs_target', sql`num_nonnulls(${t.vehicleId}, ${t.deviceId}, ${t.articleId}) = 1`),
    check(
      'repairs_quantity',
      sql`${t.quantity} > 0 and (${t.articleId} is not null or ${t.quantity} = 1)`,
    ),
    check(
      'repairs_closed',
      sql`(${t.closedOn} is not null) = (${t.status} in ('released', 'scrapped'))`,
    ),
  ],
);

/** labor: Arbeitszeit in Minuten. Alles andere sind Kosten. */
export const repairEntryKind = pgEnum('repair_entry_kind', ['labor', 'part', 'service', 'other']);

export const repairEntries = pgTable(
  'repair_entries',
  {
    id: id(),
    companyId: companyId(),
    repairId: uuid().notNull(),
    kind: repairEntryKind().notNull(),
    enteredOn: date().notNull(),
    minutes: integer(),
    /** Brutto, wie auf dem Beleg. */
    amountCents: integer(),
    note: text().notNull().default(''),
    /** Wer es eingetragen hat, bei Arbeitszeit also, wer gearbeitet hat. */
    userId: uuid().notNull(),
    receiptFileId: uuid(),
    ...timestamps,
  },
  (t) => [
    unique('repair_entries_company_id_id_unique').on(t.companyId, t.id),
    index().on(t.companyId, t.repairId),
    foreignKey({
      name: 'repair_entries_repair_fk',
      columns: [t.companyId, t.repairId],
      foreignColumns: [repairs.companyId, repairs.id],
    }),
    foreignKey({
      name: 'repair_entries_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: 'repair_entries_receipt_fk',
      columns: [t.companyId, t.receiptFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    check(
      'repair_entries_values',
      sql`(${t.kind} = 'labor') = (${t.minutes} is not null)
        and (${t.kind} = 'labor') = (${t.amountCents} is null)
        and (${t.minutes} is null or ${t.minutes} > 0)
        and (${t.amountCents} is null or ${t.amountCents} >= 0)`,
    ),
  ],
);

/* Personal und Stunden, siehe docs/plaene/phase-6-personal.md */

export const employmentKind = pgEnum('employment_kind', ['employee', 'temporary', 'freelance']);
export const rateUnit = pgEnum('rate_unit', ['hour', 'day']);

/** Angaben zur Person, höchstens eine Zeile je Nutzer. Fehlt sie, ist noch nichts eingetragen. */
export const employees = pgTable(
  'employees',
  {
    id: id(),
    companyId: companyId(),
    userId: uuid().notNull(),
    employment: employmentKind().notNull().default('employee'),
    phone: text().notNull().default(''),
    street: text().notNull().default(''),
    postalCode: text().notNull().default(''),
    city: text().notNull().default(''),
    /** Name und Telefon für den Notfall. */
    emergencyContact: text().notNull().default(''),
    startedOn: date(),
    endedOn: date(),
    /** Klassen aus src/server/fleet/vehicles.ts */
    licenseClasses: text().array().notNull().default([]),
    /** Interner Satz, nur für den Chef sichtbar. */
    rateCents: integer(),
    rateUnit: rateUnit().notNull().default('hour'),
    note: text().notNull().default(''),
    ...timestamps,
  },
  (t) => [
    unique('employees_user_unique').on(t.companyId, t.userId),
    foreignKey({
      name: 'employees_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    check('employees_rate', sql`${t.rateCents} >= 0`),
    check('employees_period', sql`${t.startedOn} <= ${t.endedOn}`),
  ],
);

/** Was jemand nachweislich kann. Läuft es ab, hängt daran eine Frist. */
export const qualifications = pgTable(
  'qualifications',
  {
    id: id(),
    companyId: companyId(),
    userId: uuid().notNull(),
    name: text().notNull(),
    /** Nachweis als Bild oder PDF. */
    fileId: uuid(),
    ...timestamps,
  },
  (t) => [
    unique('qualifications_user_id_unique').on(t.companyId, t.userId, t.id),
    uniqueIndex('qualifications_name_unique').on(t.companyId, t.userId, sql`lower(${t.name})`),
    foreignKey({
      name: 'qualifications_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: 'qualifications_file_fk',
      columns: [t.companyId, t.fileId],
      foreignColumns: [files.companyId, files.id],
    }),
  ],
);

export const absenceKind = pgEnum('absence_kind', ['vacation', 'sick', 'other']);
export const absenceStatus = pgEnum('absence_status', ['requested', 'approved', 'rejected']);

export const absences = pgTable(
  'absences',
  {
    id: id(),
    companyId: companyId(),
    userId: uuid().notNull(),
    kind: absenceKind().notNull(),
    status: absenceStatus().notNull(),
    startsOn: date().notNull(),
    endsOn: date().notNull(),
    note: text().notNull().default(''),
    /** Wer genehmigt oder abgelehnt hat. Leer bei Krankmeldungen, die ohne Genehmigung gelten. */
    decidedBy: uuid(),
    /** Antwort dazu, meist der Grund einer Ablehnung. */
    answer: text().notNull().default(''),
    ...timestamps,
  },
  (t) => [
    index().on(t.companyId, t.userId, t.startsOn),
    index().on(t.companyId, t.endsOn),
    foreignKey({
      name: 'absences_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: 'absences_decided_by_fk',
      columns: [t.companyId, t.decidedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    check('absences_period', sql`${t.startsOn} <= ${t.endsOn}`),
  ],
);

/** Gearbeitete Zeit. Zeitpunkte statt Uhrzeiten, damit die Dauer auch bei der Zeitumstellung stimmt. */
export const timeEntries = pgTable(
  'time_entries',
  {
    id: id(),
    companyId: companyId(),
    userId: uuid().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    /** Leer heißt: Die Uhr läuft noch. */
    endedAt: timestamp({ withTimezone: true }),
    breakMinutes: integer().notNull().default(0),
    /** Gesetzt, solange bei laufender Uhr Pause ist. */
    pausedAt: timestamp({ withTimezone: true }),
    orderId: uuid(),
    repairId: uuid(),
    note: text().notNull().default(''),
    /** Freigegebene Einträge sind gesperrt. */
    approvedAt: timestamp({ withTimezone: true }),
    approvedBy: uuid(),
    ...timestamps,
  },
  (t) => [
    index().on(t.companyId, t.userId, t.startedAt),
    index().on(t.companyId, t.orderId),
    index().on(t.companyId, t.repairId),
    uniqueIndex('time_entries_running_unique')
      .on(t.companyId, t.userId)
      .where(sql`${t.endedAt} is null`),
    foreignKey({
      name: 'time_entries_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    // Ohne „cascade“: Wofür schon gearbeitet wurde, lässt sich nicht löschen.
    foreignKey({
      name: 'time_entries_order_fk',
      columns: [t.companyId, t.orderId],
      foreignColumns: [orders.companyId, orders.id],
    }),
    foreignKey({
      name: 'time_entries_repair_fk',
      columns: [t.companyId, t.repairId],
      foreignColumns: [repairs.companyId, repairs.id],
    }),
    foreignKey({
      name: 'time_entries_approved_by_fk',
      columns: [t.companyId, t.approvedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    check(
      'time_entries_period',
      sql`${t.endedAt} > ${t.startedAt} and ${t.breakMinutes} >= 0
        and make_interval(mins => ${t.breakMinutes}) < ${t.endedAt} - ${t.startedAt}`,
    ),
    check('time_entries_paused', sql`${t.pausedAt} is null or ${t.endedAt} is null`),
    check('time_entries_purpose', sql`num_nonnulls(${t.orderId}, ${t.repairId}) <= 1`),
    check(
      'time_entries_approved',
      sql`(${t.approvedAt} is null) = (${t.approvedBy} is null)
        and (${t.approvedAt} is null or ${t.endedAt} is not null)`,
    ),
  ],
);

/*
 * Schema "auth": alles, was keiner Firma gehört, also die Anmeldung und der Versand von CrewStage
 * selbst. Nur die Datenbankrolle crewstage_auth kommt heran, die Anwendungsrolle nicht.
 * Zugriff nur über src/server/auth.ts und src/server/mail.ts
 */
export const auth = pgSchema('auth');

/**
 * Ein Login. Meist gehört er zu einem Nutzer einer Firma, dann stehen Name und E-Mail dort. Ein
 * Betreiber von CrewStage gehört zu keiner Firma und hat beides hier. Legt er seine eigene Firma an,
 * verweist user_id zusätzlich auf seinen Zugang dort: ein Login für beides.
 */
export const accounts = auth.table(
  'accounts',
  {
    id: id(),
    userId: uuid()
      .unique()
      .references(() => users.id),
    operatorName: text(),
    operatorEmail: text().unique(),
    /** Leer, bis die Einladung angenommen ist. */
    passwordHash: text(),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [
    check('accounts_owner', sql`${t.userId} is not null or ${t.operatorEmail} is not null`),
    check('accounts_operator', sql`(${t.operatorName} is null) = (${t.operatorEmail} is null)`),
    check('accounts_email_lowercase', sql`${t.operatorEmail} = lower(${t.operatorEmail})`),
  ],
);

const accountId = () => uuid().references(() => accounts.id, { onDelete: 'cascade' });

/** Gespeichert wird nur der Hash des Tokens. Wer die Datenbank liest, kann sich damit nicht anmelden. */
export const sessions = auth.table(
  'sessions',
  {
    tokenHash: text().primaryKey(),
    accountId: accountId().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.accountId)],
);

/** Link zum Setzen des Passworts, für Einladung und vergessenes Passwort. Höchstens einer je Login. */
export const passwordLinks = auth.table('password_links', {
  accountId: accountId().primaryKey(),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

/** Zählt Anmeldeversuche je Schlüssel (E-Mail, Adresse) in einem Zeitfenster. */
export const loginAttempts = auth.table('login_attempts', {
  key: text().primaryKey(),
  count: integer().notNull(),
  windowStart: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Zentraler SMTP-Zugang von CrewStage. Die feste Kennung lässt nur eine Zeile zu. */
export const systemMail = auth.table(
  'system_mail',
  {
    id: integer().primaryKey().default(1),
    ...smtpAccess,
    /** Wer CrewStage betreibt, mit Anschrift. Steht am Ende jeder Mail von CrewStage. */
    imprint: text().notNull().default(''),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [check('system_mail_single', sql`${t.id} = 1`)],
);

/** Wer wann eine Sicherung heruntergeladen hat, siehe src/server/backup.ts */
export const backupDownloads = auth.table('backup_downloads', {
  id: id(),
  accountId: accountId().notNull(),
  at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  size: bigint({ mode: 'number' }).notNull(),
});

/* Angebote und Belege, siehe docs/plaene/phase-7-angebote.md */

export const serviceUnit = pgEnum('service_unit', ['hour', 'day', 'flat', 'kilometre', 'piece']);

/** Preisliste für alles, was kein Material ist: Personal, Transport und so weiter. */
export const services = pgTable(
  'services',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    /** Steht auf dem Beleg unter dem Namen. */
    description: text().notNull().default(''),
    unit: serviceUnit().notNull(),
    /** Je Einheit, ohne Umsatzsteuer, siehe companies.taxation. */
    priceCents: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('services_name_unique').on(t.companyId, sql`lower(${t.name})`),
    check('services_price', sql`${t.priceCents} >= 0`),
  ],
);

/** Aussehen und Texte der Belege. Fehlt eine eigene, gilt die Vorlage aus documents/model.ts. */
export const documentTemplates = pgTable(
  'document_templates',
  {
    id: id(),
    companyId: companyId(),
    name: text().notNull(),
    layout: jsonb().$type<Layout>().notNull(),
    texts: jsonb().$type<TemplateTexts>().notNull(),
    /** So viele Tage gilt ein neues Angebot. */
    validDays: integer().notNull(),
    isDefault: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique('document_templates_company_id_id_unique').on(t.companyId, t.id),
    uniqueIndex('document_templates_name_unique').on(t.companyId, sql`lower(${t.name})`),
    uniqueIndex('document_templates_default_unique')
      .on(t.companyId)
      .where(sql`${t.isDefault}`),
  ],
);

export const documentKind = pgEnum('document_kind', ['quote', 'confirmation', 'delivery']);

/** Eigene Nummern je Belegart. Fehlt die Zeile, gilt das Muster aus documents/numbers.ts. */
export const numberRanges = pgTable(
  'number_ranges',
  {
    id: id(),
    companyId: companyId(),
    kind: documentKind().notNull(),
    pattern: text().notNull(),
    /** Die nächste Nummer ist mindestens diese. Steht das Jahr im Muster, gilt sie nur in startYear. */
    startNumber: integer().notNull(),
    startYear: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    unique('number_ranges_kind_unique').on(t.companyId, t.kind),
    check('number_ranges_start', sql`${t.startNumber} > 0`),
  ],
);

/** Angenommen und abgelehnt gibt es nur bei Angeboten. replaced: Es gibt eine neuere fertige Version. */
export const documentStatus = pgEnum('document_status', [
  'draft',
  'issued',
  'accepted',
  'declined',
  'replaced',
]);

/** Angebot, Auftragsbestätigung oder Lieferschein. Nach dem Entwurf ändert sich nur noch der Stand. */
export const documents = pgTable(
  'documents',
  {
    id: id(),
    companyId: companyId(),
    orderId: uuid().notNull(),
    kind: documentKind().notNull(),
    status: documentStatus().notNull().default('draft'),
    number: text().notNull(),
    /** Laufende Nummer und Jahr, aus denen number entstanden ist. */
    sequence: integer().notNull(),
    sequenceYear: integer().notNull(),
    /** Alle Versionen haben dieselbe Nummer. */
    version: integer().notNull().default(1),
    /** Das angenommene Angebot, aus dem eine Auftragsbestätigung entstanden ist. */
    quoteId: uuid(),
    /** Leer heißt: die Standardvorlage. */
    templateId: uuid(),
    /** Ansprechpartner auf dem Beleg. */
    userId: uuid().notNull(),
    content: jsonb().$type<DocumentContent>().notNull(),
    /** Nur bei Angeboten. */
    validUntil: date(),
    /** Im Entwurf leer: Dann gilt die Einstellung der Firma. Sonst steht fest, womit gerechnet ist. */
    taxation: taxation(),
    issuedOn: date(),
    pdfFileId: uuid(),
    /** Die Seiten für den Bildschirm, genau so angeordnet wie im PDF. */
    pagesFileId: uuid(),
    sentAt: timestamp({ withTimezone: true }),
    sentTo: text().notNull().default(''),
    decidedOn: date(),
    /** Zählt jedes Speichern, damit zwei Leute sich nicht gegenseitig überschreiben. */
    revision: integer().notNull().default(1),
    ...timestamps,
  },
  (t) => [
    unique('documents_company_id_id_unique').on(t.companyId, t.id),
    unique('documents_number_unique').on(t.companyId, t.kind, t.number, t.version),
    index().on(t.companyId, t.orderId),
    foreignKey({
      name: 'documents_order_fk',
      columns: [t.companyId, t.orderId],
      foreignColumns: [orders.companyId, orders.id],
    }),
    foreignKey({
      name: 'documents_quote_fk',
      columns: [t.companyId, t.quoteId],
      foreignColumns: [t.companyId, t.id],
    }),
    foreignKey({
      name: 'documents_template_fk',
      columns: [t.companyId, t.templateId],
      foreignColumns: [documentTemplates.companyId, documentTemplates.id],
    }),
    foreignKey({
      name: 'documents_user_fk',
      columns: [t.companyId, t.userId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: 'documents_pdf_fk',
      columns: [t.companyId, t.pdfFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: 'documents_pages_fk',
      columns: [t.companyId, t.pagesFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    check(
      'documents_finished',
      sql`(${t.status} = 'draft') = (${t.issuedOn} is null)
        and (${t.status} = 'draft') = (${t.pdfFileId} is null)
        and (${t.status} = 'draft') = (${t.pagesFileId} is null)
        and (${t.status} = 'draft' or ${t.taxation} is not null)`,
    ),
    check(
      'documents_quote_only',
      sql`${t.kind} = 'quote'
        or (${t.status} not in ('accepted', 'declined') and ${t.validUntil} is null)`,
    ),
    check(
      'documents_decided',
      sql`(${t.status} in ('accepted', 'declined')) = (${t.decidedOn} is not null)`,
    ),
  ],
);
