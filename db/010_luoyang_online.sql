ALTER TABLE luoyang_accounts ADD COLUMN IF NOT EXISTS session_generation bigint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS luoyang_sessions (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES luoyang_accounts(id) ON DELETE CASCADE,
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  generation bigint NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoke_reason text,
  UNIQUE (account_id, generation)
);
CREATE UNIQUE INDEX IF NOT EXISTS luoyang_one_session
  ON luoyang_sessions (account_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS luoyang_session_expiry ON luoyang_sessions (expires_at);

CREATE TABLE IF NOT EXISTS luoyang_game_tickets (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
  session_id uuid NOT NULL REFERENCES luoyang_sessions(id) ON DELETE CASCADE,
  tab_id uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS luoyang_ticket_expiry ON luoyang_game_tickets (expires_at);

CREATE TABLE IF NOT EXISTS luoyang_world_state (
  account_id uuid PRIMARY KEY REFERENCES luoyang_characters(account_id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object'),
  equipment jsonb NOT NULL CHECK (jsonb_typeof(equipment) = 'object'),
  writer_id uuid,
  writer_session_id uuid,
  writer_tab_id uuid,
  writer_lease_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((writer_id IS NULL) = (writer_lease_until IS NULL))
);

CREATE TABLE IF NOT EXISTS luoyang_action_receipts (
  account_id uuid NOT NULL REFERENCES luoyang_world_state(account_id) ON DELETE CASCADE,
  command_id uuid NOT NULL,
  request_digest bytea NOT NULL CHECK (octet_length(request_digest) = 32),
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, command_id)
);
CREATE INDEX IF NOT EXISTS luoyang_receipt_age ON luoyang_action_receipts (created_at);

CREATE TABLE IF NOT EXISTS luoyang_encounters (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES luoyang_characters(account_id) ON DELETE CASCADE,
  character_name text NOT NULL,
  season text NOT NULL,
  started_at timestamptz NOT NULL,
  opening_hp integer NOT NULL CHECK (opening_hp > 0),
  ended_at timestamptz,
  result text CHECK (result IN ('won', 'lost', 'abandoned', 'server_interrupted')),
  total_damage bigint NOT NULL DEFAULT 0 CHECK (total_damage >= 0),
  score integer NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND opening_hp),
  score_at timestamptz,
  ranked boolean NOT NULL DEFAULT false,
  CHECK ((result IS NULL) = (ended_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS luoyang_one_open_encounter
  ON luoyang_encounters (account_id) WHERE result IS NULL;
CREATE INDEX IF NOT EXISTS luoyang_ranking
  ON luoyang_encounters (season, account_id, score DESC, score_at, ended_at, id) WHERE ranked;

CREATE TABLE IF NOT EXISTS luoyang_boss_damage (
  encounter_id uuid NOT NULL REFERENCES luoyang_encounters(id) ON DELETE CASCADE,
  combat_event_id bigint NOT NULL,
  skill_id integer,
  damage integer NOT NULL CHECK (damage > 0),
  hp_before integer NOT NULL,
  hp_after integer NOT NULL CHECK (hp_after >= 0),
  occurred_at timestamptz NOT NULL,
  PRIMARY KEY (encounter_id, combat_event_id),
  CHECK (hp_before - hp_after = damage)
);

CREATE TABLE IF NOT EXISTS luoyang_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid,
  session_id uuid,
  event_type text NOT NULL,
  command_id uuid,
  entity_id text,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outcome text NOT NULL,
  reason text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS luoyang_audit_age ON luoyang_audit_events (occurred_at, id);
CREATE INDEX IF NOT EXISTS luoyang_audit_account ON luoyang_audit_events (account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS luoyang_audit_entity ON luoyang_audit_events (entity_id, occurred_at DESC) WHERE entity_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS luoyang_audit_command ON luoyang_audit_events (command_id) WHERE command_id IS NOT NULL;
