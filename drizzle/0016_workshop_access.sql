-- Was schon als defekt markiert ist, bekommt einen Werkstattauftrag, sonst ließe es sich nicht mehr
-- freigeben. Das hat niemand von Hand getan, deshalb läuft es vor dem Einschalten des Protokolls.
-- Zum Lesen der Kennungen wird die Firmentrennung kurz gelockert, innerhalb derselben Transaktion.
ALTER TABLE companies NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE
  company uuid;
BEGIN
  FOR company IN SELECT id FROM public.companies LOOP
    PERFORM set_config('app.company_id', company::text, true);
    INSERT INTO public.repairs
      (company_id, number, vehicle_id, device_id, title, blocks_use, reported_on)
    SELECT company, row_number() OVER (ORDER BY broken.position, broken.id), vehicle_id, device_id,
           'Defekt, Grund nicht eingetragen', true, (now() AT TIME ZONE 'Europe/Berlin')::date
      FROM (
        SELECT 1 AS position, id, id AS vehicle_id, NULL::uuid AS device_id
          FROM public.vehicles WHERE condition = 'defective'
        UNION ALL
        SELECT 2, id, NULL, id FROM public.devices WHERE condition = 'defective'
      ) AS broken;
  END LOOP;
  PERFORM set_config('app.company_id', '', true);
END
$$;
--> statement-breakpoint
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
SELECT app.protect_table(name) FROM unnest(
  ARRAY['repairs', 'repair_entries']::regclass[]
) AS name;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON repairs, repair_entries TO crewstage_app;
