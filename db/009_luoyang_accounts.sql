CREATE TABLE IF NOT EXISTS luoyang_accounts (
  id uuid PRIMARY KEY,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.-]{3,32}$'),
  password_salt bytea NOT NULL CHECK (octet_length(password_salt) = 16),
  password_hash bytea NOT NULL CHECK (octet_length(password_hash) = 32),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS luoyang_characters (
  account_id uuid PRIMARY KEY REFERENCES luoyang_accounts(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 12),
  gender text NOT NULL CHECK (gender IN ('male', 'female')),
  hair_id integer NOT NULL CHECK (hair_id >= 0),
  face_id integer NOT NULL CHECK (face_id >= 0),
  hair_color text NOT NULL,
  avatar_id integer NOT NULL CHECK (avatar_id > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
