-- The admin page writes what it wants here. The game server reads it and reports back.
CREATE TABLE luoyang_bot_control (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  config TEXT NOT NULL,
  boss_calls INTEGER NOT NULL DEFAULT 0,
  status TEXT,
  status_at INTEGER
) STRICT;
