SELECT app.protect_table(name) FROM unnest(
  ARRAY['vehicles', 'vehicle_entries', 'deadlines', 'deadline_checks']::regclass[]
) AS name;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE
  ON vehicles, vehicle_entries, deadlines, deadline_checks TO crewstage_app;
