ALTER TABLE "categories" ADD COLUMN "number_digits" smallint DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_number_digits_check" CHECK ("categories"."number_digits" between 3 and 6);--> statement-breakpoint
-- Sortiert Zahlen nach ihrem Wert (5 m vor 10 m) und Umlaute wie im Deutschen. Passt zu byName im Code.
CREATE COLLATION app.natural_order (provider = icu, locale = 'de-u-kn-true');
