-- What each player earned in the last Tống Liêu match, kept until the player has come back for it.
CREATE TABLE luoyang_tonglieu_rewards (
  account_id TEXT PRIMARY KEY REFERENCES luoyang_accounts(id) ON DELETE CASCADE,
  won_at INTEGER NOT NULL,
  reward TEXT NOT NULL CHECK (json_type(reward) = 'object')
) STRICT;
