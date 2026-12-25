CREATE TABLE IF NOT EXISTS luoyang_auto_rong_viet_vouchers (
  serial smallint PRIMARY KEY CHECK (serial IN (1, 2)),
  drop_key text UNIQUE NOT NULL,
  account_id uuid NOT NULL,
  character_name text NOT NULL,
  ground jsonb NOT NULL,
  dropped_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  picked_up_at timestamptz,
  zalo_phone text CHECK (zalo_phone ~ '^0[35789][0-9]{8}$'),
  contact_submitted_at timestamptz,
  CHECK ((zalo_phone IS NULL) = (contact_submitted_at IS NULL)),
  CHECK (zalo_phone IS NULL OR picked_up_at IS NOT NULL)
);

COMMENT ON TABLE luoyang_auto_rong_viet_vouchers IS 'Two lifetime pickups. Unclaimed slots can be reused after the ground drop expires. Keep picked-up rows permanently.';
COMMENT ON COLUMN luoyang_auto_rong_viet_vouchers.zalo_phone IS 'Private winner contact. Excluded from game snapshots, announcements and audit details.';
