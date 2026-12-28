ALTER TABLE "label_templates" ADD COLUMN "is_cable_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "label_templates_cable_default_unique" ON "label_templates" USING btree ("company_id") WHERE "label_templates"."is_cable_default";
--> statement-breakpoint

-- Die mitgelieferten Etiketten für Geräte und Kabel sind neu gestaltet und gelten ab jetzt als Standard.
-- Firmen ohne gespeicherte Vorlagen bekommen sie von selbst. Bei allen anderen ersetzt die neue Fassung
-- die mitgelieferte, wenn niemand sie verändert hat, sonst kommt sie dazu. Eigene Vorlagen bleiben.
-- Das hat niemand von Hand getan, deshalb pausiert der Protokoll-Trigger. Zum Lesen der Kennungen wird
-- die Firmentrennung kurz gelockert, innerhalb derselben Transaktion.
DROP TRIGGER audit ON label_templates;
--> statement-breakpoint
ALTER TABLE companies NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE
  company uuid;
  device_id uuid;
  cable_id uuid;
  device_blocks jsonb := '[{"size":5,"align":"left","font":"funnel","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"head","id":"1","type":"logo"},{"size":9,"align":"left","font":"archivo","bold":true,"lines":1,"caption":"Eigentum von","captionAt":"none","push":false,"badge":false,"text":"","place":"head","id":"2","type":"company"},{"size":6,"align":"right","font":"mono","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":true,"text":"","place":"head","id":"3","type":"group"},{"size":11,"align":"left","font":"archivo","bold":true,"lines":2,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"main","id":"4","type":"title"},{"size":7,"align":"left","font":"archivo","bold":false,"lines":2,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"main","id":"5","type":"description"},{"size":0,"align":"left","font":"funnel","bold":false,"lines":1,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"main","id":"6","type":"line"},{"size":13,"align":"left","font":"funnel","bold":false,"lines":1,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"side","id":"7","type":"code"},{"size":9.5,"align":"left","font":"mono","bold":true,"lines":1,"caption":"GERÄTE-ID","captionAt":"above","push":false,"badge":false,"text":"","place":"foot","id":"8","type":"tag"},{"size":6.5,"align":"right","font":"mono","bold":true,"lines":1,"caption":"EIGENTUM · BEI FUND","captionAt":"above","push":false,"badge":false,"text":"","place":"foot","id":"9","type":"phone"}]'::jsonb;
  cable_blocks jsonb := '[{"size":3,"align":"left","font":"funnel","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"head","id":"1","type":"logo"},{"size":6.5,"align":"left","font":"archivo","bold":true,"lines":1,"caption":"Eigentum von","captionAt":"none","push":false,"badge":false,"text":"","place":"head","id":"2","type":"company"},{"size":13,"align":"left","font":"archivo","bold":true,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"main","id":"3","type":"length"},{"size":0,"align":"left","font":"funnel","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"side","id":"4","type":"divider"},{"size":8.5,"align":"left","font":"archivo","bold":true,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"side","id":"5","type":"title"},{"size":7,"align":"left","font":"mono","bold":true,"lines":1,"caption":"GERÄTE-ID","captionAt":"none","push":true,"badge":false,"text":"","place":"side","id":"6","type":"tag"},{"size":0,"align":"left","font":"funnel","bold":false,"lines":1,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"foot","id":"7","type":"line"},{"size":7,"align":"left","font":"mono","bold":true,"lines":1,"caption":"Bei Fund:","captionAt":"none","push":false,"badge":false,"text":"","place":"foot","id":"8","type":"phone"}]'::jsonb;
BEGIN
  FOR company IN SELECT id FROM public.companies LOOP
    PERFORM set_config('app.company_id', company::text, true);
    CONTINUE WHEN NOT EXISTS (SELECT FROM public.label_templates);
    device_id := NULL;
    cable_id := NULL;

    -- Nur die Auflösung darf anders sein als damals mitgeliefert.
    SELECT id INTO device_id FROM public.label_templates
     WHERE name = 'Gerät' AND width = 50 AND height = 30 AND margin = 2
       AND blocks = '[{"size":5.5,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"head","id":"1","type":"logo"},{"size":9,"align":"left","bold":true,"lines":2,"caption":"Eigentum von","captionAt":"above","push":false,"badge":false,"text":"","place":"head","id":"2","type":"company"},{"size":6.5,"align":"right","bold":true,"lines":1,"caption":"","captionAt":"none","push":false,"badge":true,"text":"","place":"head","id":"3","type":"group"},{"size":11,"align":"left","bold":true,"lines":3,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"main","id":"4","type":"title"},{"size":7,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"main","id":"5","type":"description"},{"size":0,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"main","id":"6","type":"line"},{"size":12,"align":"left","bold":true,"lines":1,"caption":"GERÄTE-ID","captionAt":"above","push":false,"badge":false,"text":"","place":"main","id":"7","type":"tag"},{"size":7,"align":"left","bold":false,"lines":1,"caption":"Bei Fund:","captionAt":"before","push":false,"badge":false,"text":"","place":"main","id":"8","type":"phone"},{"size":14.5,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"side","id":"9","type":"code"}]'::jsonb
     ORDER BY id LIMIT 1;
    IF device_id IS NULL THEN
      INSERT INTO public.label_templates (company_id, name, width, height, margin, dpi, blocks)
      VALUES (company, 'Gerät mit QR-Code', 50, 30, 1.5, 300, device_blocks)
      RETURNING id INTO device_id;
    ELSE
      UPDATE public.label_templates
         SET margin = 1.5, dpi = 300, blocks = device_blocks, updated_at = now()
       WHERE id = device_id;
    END IF;

    SELECT id INTO cable_id FROM public.label_templates
     WHERE name = 'Kabel' AND width = 30 AND height = 15
       AND ((margin = 1.2 AND blocks = '[{"size":7.5,"align":"left","bold":true,"lines":1,"caption":"GERÄTE-ID","captionAt":"none","push":false,"badge":false,"text":"","place":"main","id":"1","type":"tag"},{"size":7.5,"align":"left","bold":true,"lines":3,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"main","id":"2","type":"title"},{"size":12.5,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"side","id":"3","type":"code"}]'::jsonb)
         OR (margin = 1 AND blocks = '[{"size":3,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"head","id":"1","type":"logo"},{"size":7,"align":"left","bold":true,"lines":1,"caption":"Eigentum von","captionAt":"none","push":false,"badge":false,"text":"","place":"head","id":"2","type":"company"},{"size":15,"align":"left","bold":true,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"main","id":"3","type":"length"},{"size":0,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"side","id":"4","type":"divider"},{"size":8.5,"align":"left","bold":true,"lines":1,"caption":"","captionAt":"none","push":false,"badge":false,"text":"","place":"side","id":"5","type":"title"},{"size":7.5,"align":"left","bold":true,"lines":1,"caption":"GERÄTE-ID","captionAt":"none","push":true,"badge":false,"text":"","place":"side","id":"6","type":"tag"},{"size":0,"align":"left","bold":false,"lines":1,"caption":"","captionAt":"none","push":true,"badge":false,"text":"","place":"foot","id":"7","type":"line"},{"size":7,"align":"left","bold":true,"lines":1,"caption":"Bei Fund:","captionAt":"none","push":false,"badge":false,"text":"","place":"foot","id":"8","type":"phone"}]'::jsonb))
     ORDER BY id LIMIT 1;
    IF cable_id IS NULL THEN
      INSERT INTO public.label_templates (company_id, name, width, height, margin, dpi, blocks)
      VALUES (company, 'Kabel ohne QR-Code', 30, 15, 1, 300, cable_blocks)
      RETURNING id INTO cable_id;
    ELSE
      UPDATE public.label_templates
         SET margin = 1, dpi = 300, blocks = cable_blocks, updated_at = now()
       WHERE id = cable_id;
    END IF;

    UPDATE public.label_templates SET is_default = false WHERE is_default AND id <> device_id;
    UPDATE public.label_templates SET is_default = true WHERE id = device_id;
    UPDATE public.label_templates SET is_cable_default = true WHERE id = cable_id;
  END LOOP;
  PERFORM set_config('app.company_id', '', true);
END
$$;
--> statement-breakpoint
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON label_templates
  FOR EACH ROW EXECUTE FUNCTION app.write_audit_log();
