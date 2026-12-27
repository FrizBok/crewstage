SELECT app.protect_table(name) FROM unnest(
  ARRAY['label_templates', 'label_sizes']::regclass[]
) AS name;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON label_templates, label_sizes TO crewstage_app;
