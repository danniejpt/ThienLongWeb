-- Timestamps are Unix milliseconds. UUIDs are lowercase text. JSON documents are stored as text.
CREATE TABLE auto_rate_limits (
  bucket_key TEXT PRIMARY KEY CHECK (length(bucket_key) BETWEEN 1 AND 160),
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX auto_rate_limits_expiry ON auto_rate_limits (expires_at, bucket_key);

CREATE TABLE luoyang_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 32 AND username NOT GLOB '*[^a-z0-9_.-]*'),
  password_salt BLOB NOT NULL CHECK (length(password_salt) = 16),
  password_hash BLOB NOT NULL CHECK (length(password_hash) = 32),
  session_generation INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (CAST(round(unixepoch('subsec') * 1000) AS INTEGER))
) STRICT;

CREATE TABLE luoyang_characters (
  account_id TEXT PRIMARY KEY REFERENCES luoyang_accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 12),
  -- SQLite only folds ASCII case, so the application writes the NFKC lowercase name here.
  name_key TEXT NOT NULL UNIQUE,
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female')),
  hair_id INTEGER NOT NULL CHECK (hair_id >= 0),
  face_id INTEGER NOT NULL CHECK (face_id >= 0),
  hair_color TEXT NOT NULL,
  avatar_id INTEGER NOT NULL CHECK (avatar_id > 0),
  created_at INTEGER NOT NULL DEFAULT (CAST(round(unixepoch('subsec') * 1000) AS INTEGER))
) STRICT;

CREATE TABLE luoyang_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES luoyang_accounts(id) ON DELETE CASCADE,
  token_digest BLOB NOT NULL UNIQUE CHECK (length(token_digest) = 32),
  generation INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  revoke_reason TEXT,
  UNIQUE (account_id, generation)
) STRICT;
CREATE UNIQUE INDEX luoyang_one_session ON luoyang_sessions (account_id) WHERE revoked_at IS NULL;
CREATE INDEX luoyang_session_expiry ON luoyang_sessions (expires_at);

CREATE TABLE luoyang_game_tickets (
  token_digest BLOB PRIMARY KEY CHECK (length(token_digest) = 32),
  session_id TEXT NOT NULL REFERENCES luoyang_sessions(id) ON DELETE CASCADE,
  tab_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX luoyang_ticket_session ON luoyang_game_tickets (session_id);
CREATE INDEX luoyang_ticket_expiry ON luoyang_game_tickets (expires_at);

CREATE TABLE luoyang_world_state (
  account_id TEXT PRIMARY KEY REFERENCES luoyang_characters(account_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  state TEXT NOT NULL CHECK (json_type(state) = 'object'),
  equipment TEXT NOT NULL CHECK (json_type(equipment) = 'object'),
  writer_id TEXT,
  writer_session_id TEXT,
  writer_tab_id TEXT,
  writer_lease_until INTEGER,
  updated_at INTEGER NOT NULL DEFAULT (CAST(round(unixepoch('subsec') * 1000) AS INTEGER)),
  CHECK ((writer_id IS NULL) = (writer_lease_until IS NULL))
) STRICT;

CREATE TABLE luoyang_action_receipts (
  account_id TEXT NOT NULL REFERENCES luoyang_world_state(account_id) ON DELETE CASCADE,
  command_id TEXT NOT NULL,
  request_digest BLOB NOT NULL CHECK (length(request_digest) = 32),
  result TEXT NOT NULL CHECK (json_valid(result)),
  created_at INTEGER NOT NULL DEFAULT (CAST(round(unixepoch('subsec') * 1000) AS INTEGER)),
  PRIMARY KEY (account_id, command_id)
) STRICT;
CREATE INDEX luoyang_receipt_age ON luoyang_action_receipts (created_at);

CREATE TABLE luoyang_encounters (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES luoyang_characters(account_id) ON DELETE CASCADE,
  character_name TEXT NOT NULL,
  season TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  opening_hp INTEGER NOT NULL CHECK (opening_hp > 0),
  ended_at INTEGER,
  result TEXT CHECK (result IN ('won', 'lost', 'abandoned', 'server_interrupted')),
  total_damage INTEGER NOT NULL DEFAULT 0 CHECK (total_damage >= 0),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND opening_hp),
  score_at INTEGER,
  ranked INTEGER NOT NULL DEFAULT 0 CHECK (ranked IN (0, 1)),
  CHECK ((result IS NULL) = (ended_at IS NULL))
) STRICT;
CREATE UNIQUE INDEX luoyang_one_open_encounter ON luoyang_encounters (account_id) WHERE result IS NULL;
CREATE INDEX luoyang_encounter_account ON luoyang_encounters (account_id, result);
CREATE INDEX luoyang_ranking
  ON luoyang_encounters (season, account_id, score DESC, score_at, ended_at, id) WHERE ranked;

CREATE TABLE luoyang_boss_damage (
  encounter_id TEXT NOT NULL REFERENCES luoyang_encounters(id) ON DELETE CASCADE,
  combat_event_id INTEGER NOT NULL,
  skill_id INTEGER,
  damage INTEGER NOT NULL CHECK (damage > 0),
  hp_before INTEGER NOT NULL,
  hp_after INTEGER NOT NULL CHECK (hp_after >= 0),
  occurred_at INTEGER NOT NULL,
  PRIMARY KEY (encounter_id, combat_event_id),
  CHECK (hp_before - hp_after = damage)
) STRICT;

CREATE TABLE luoyang_audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT,
  session_id TEXT,
  event_type TEXT NOT NULL,
  command_id TEXT,
  entity_id TEXT,
  occurred_at INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  reason TEXT,
  details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details))
) STRICT;
CREATE INDEX luoyang_audit_age ON luoyang_audit_events (occurred_at, id);
CREATE INDEX luoyang_audit_account ON luoyang_audit_events (account_id, occurred_at DESC);
CREATE INDEX luoyang_audit_entity ON luoyang_audit_events (entity_id, occurred_at DESC) WHERE entity_id IS NOT NULL;
CREATE INDEX luoyang_audit_command ON luoyang_audit_events (command_id) WHERE command_id IS NOT NULL;

-- Slots 1 and 2 are for boss drops and can be reused if the drop expires unclaimed. Slot 3 is reserved
-- permanently for the Hoa Dang event when its winning bag spawns. Keep picked-up rows permanently.
CREATE TABLE luoyang_auto_rong_viet_vouchers (
  serial INTEGER PRIMARY KEY CHECK (serial IN (1, 2, 3)),
  drop_key TEXT UNIQUE NOT NULL,
  account_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  ground TEXT NOT NULL CHECK (json_valid(ground)),
  dropped_at INTEGER NOT NULL DEFAULT (CAST(round(unixepoch('subsec') * 1000) AS INTEGER)),
  picked_up_at INTEGER,
  -- Private winner contact. Excluded from game snapshots, announcements and audit details.
  zalo_phone TEXT CHECK (zalo_phone GLOB '0[35789][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  contact_submitted_at INTEGER,
  CHECK ((zalo_phone IS NULL) = (contact_submitted_at IS NULL)),
  CHECK (zalo_phone IS NULL OR picked_up_at IS NOT NULL)
) STRICT;

CREATE TABLE luoyang_hoa_dang_lamps (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  x REAL NOT NULL,
  z REAL NOT NULL,
  flies_at INTEGER NOT NULL,
  protected_until INTEGER NOT NULL DEFAULT 0,
  outcome TEXT CHECK (outcome IN ('flown', 'broken')),
  bag_owner_id TEXT,
  bag_spawned_at INTEGER,
  bag_items TEXT CHECK (json_valid(bag_items)),
  collected INTEGER NOT NULL DEFAULT 0 CHECK (collected IN (0, 1))
) STRICT;
CREATE INDEX luoyang_hoa_dang_lamps_active ON luoyang_hoa_dang_lamps (flies_at) WHERE outcome IS NULL;
CREATE INDEX luoyang_hoa_dang_open_bags
  ON luoyang_hoa_dang_lamps (bag_owner_id, bag_spawned_at DESC) WHERE bag_owner_id IS NOT NULL AND NOT collected;
CREATE INDEX luoyang_hoa_dang_lamps_points
  ON luoyang_hoa_dang_lamps (account_id, flies_at DESC) WHERE outcome = 'flown';
