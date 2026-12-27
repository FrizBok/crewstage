SELECT app.protect_table(name) FROM unnest(
  ARRAY['customers', 'orders', 'bookings', 'issued_items']::regclass[]
) AS name;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON customers, orders, bookings, issued_items TO crewstage_app;
