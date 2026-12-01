CREATE TABLE IF NOT EXISTS checkpoint (
  key TEXT PRIMARY KEY,
  block INTEGER NOT NULL,
  hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS indexed_events (
  chain INTEGER NOT NULL,
  factory TEXT NOT NULL,
  block INTEGER NOT NULL,
  tx TEXT NOT NULL,
  log_index INTEGER NOT NULL,
  event TEXT NOT NULL,
  owner TEXT,
  asset TEXT,
  vault TEXT NOT NULL,
  amount TEXT,
  PRIMARY KEY(chain, factory, tx, log_index)
);
CREATE INDEX IF NOT EXISTS owner_vaults ON indexed_events(chain, factory, owner, event, block);
CREATE INDEX IF NOT EXISTS scoped_block ON indexed_events(chain, factory, block);
CREATE TABLE IF NOT EXISTS heartbeat (key TEXT PRIMARY KEY, checked_at TEXT NOT NULL, payload TEXT NOT NULL);
