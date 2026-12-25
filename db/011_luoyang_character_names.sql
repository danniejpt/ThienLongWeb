CREATE UNIQUE INDEX IF NOT EXISTS luoyang_characters_name_key
  ON luoyang_characters (lower(normalize(name, NFKC) COLLATE pg_c_utf8));
