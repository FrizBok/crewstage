SELECT app.protect_table(name) FROM unnest(
  ARRAY['categories', 'locations', 'articles', 'cases', 'devices', 'case_items', 'price_scales']::regclass[]
) AS name;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE
  ON categories, locations, articles, cases, devices, case_items, price_scales TO crewstage_app;
--> statement-breakpoint

-- Jede Firma beginnt mit den üblichen Gewerken und ändert sie selbst. Läuft mit den Rechten dessen,
-- der die Firma anlegt; die Firma ist dabei schon gesetzt.
CREATE FUNCTION app.add_default_categories() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  INSERT INTO public.categories (company_id, name, position)
  SELECT NEW.id, name, position
    FROM unnest(ARRAY['Ton', 'Licht', 'Video', 'Bühne', 'Strom']) WITH ORDINALITY AS t (name, position);
  RETURN NULL;
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.add_default_categories() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER default_categories AFTER INSERT ON companies
  FOR EACH ROW EXECUTE FUNCTION app.add_default_categories();
--> statement-breakpoint
-- Die vorbelegten Gewerke hat niemand angelegt, sie gehören nicht ins Protokoll. Deshalb
-- pausiert der Protokoll-Trigger, bis die bestehenden Firmen versorgt sind. Bei neuen Firmen entstehen
-- die Gewerke im Trigger darüber, also eine Ebene tiefer als alles, was ein Mensch ändert.
DROP TRIGGER audit ON categories;
--> statement-breakpoint

-- Firmen, die es schon gibt. Die Firmentrennung gilt auch für den Besitzer der Tabellen; nur für das
-- Lesen der Kennungen wird sie hier kurz gelockert, innerhalb derselben Transaktion.
ALTER TABLE companies NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE
  company uuid;
BEGIN
  FOR company IN SELECT id FROM public.companies LOOP
    PERFORM set_config('app.company_id', company::text, true);
    INSERT INTO public.categories (company_id, name, position)
    SELECT company, name, position
      FROM unnest(ARRAY['Ton', 'Licht', 'Video', 'Bühne', 'Strom']) WITH ORDINALITY AS t (name, position);
  END LOOP;
  PERFORM set_config('app.company_id', '', true);
END
$$;
--> statement-breakpoint
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON categories
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION app.write_audit_log();
