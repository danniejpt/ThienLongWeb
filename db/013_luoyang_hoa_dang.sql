ALTER TABLE luoyang_auto_rong_viet_vouchers DROP CONSTRAINT IF EXISTS luoyang_auto_rong_viet_vouchers_serial_check;
ALTER TABLE luoyang_auto_rong_viet_vouchers ADD CONSTRAINT luoyang_auto_rong_viet_vouchers_serial_check
  CHECK (serial IN (1, 2, 3));
COMMENT ON TABLE luoyang_auto_rong_viet_vouchers IS
  'Slots 1 and 2 are for boss drops and can be reused if the drop expires unclaimed. Slot 3 is reserved permanently for the Hoa Dang event when its winning bag spawns.';

CREATE TABLE IF NOT EXISTS luoyang_hoa_dang_lamps (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  character_name text NOT NULL,
  x double precision NOT NULL,
  z double precision NOT NULL,
  flies_at bigint NOT NULL,
  protected_until bigint NOT NULL DEFAULT 0,
  outcome text CHECK (outcome IN ('flown', 'broken')),
  bag_items jsonb,
  collected boolean NOT NULL DEFAULT false
);

ALTER TABLE luoyang_hoa_dang_lamps
  ADD COLUMN IF NOT EXISTS bag_owner_id uuid,
  ADD COLUMN IF NOT EXISTS bag_spawned_at bigint;

UPDATE luoyang_hoa_dang_lamps SET bag_owner_id = account_id, bag_spawned_at = flies_at
  WHERE outcome = 'flown' AND bag_owner_id IS NULL;

CREATE INDEX IF NOT EXISTS luoyang_hoa_dang_lamps_active
  ON luoyang_hoa_dang_lamps(flies_at) WHERE outcome IS NULL;
CREATE INDEX IF NOT EXISTS luoyang_hoa_dang_open_bags
  ON luoyang_hoa_dang_lamps(bag_owner_id, bag_spawned_at DESC) WHERE bag_owner_id IS NOT NULL AND NOT collected;
CREATE INDEX IF NOT EXISTS luoyang_hoa_dang_lamps_points
  ON luoyang_hoa_dang_lamps(account_id, flies_at DESC) WHERE outcome = 'flown';
