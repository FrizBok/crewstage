SELECT app.protect_table(name) FROM unnest(
  ARRAY['services', 'document_templates', 'number_ranges', 'documents']::regclass[]
) AS name;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON services, document_templates, number_ranges, documents
  TO crewstage_app;
