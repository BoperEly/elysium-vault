CREATE TABLE discovery_observations (
  venue TEXT PRIMARY KEY,
  block INTEGER NOT NULL,
  block_hash TEXT NOT NULL,
  observed_at INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source = 'elysium-rpc'),
  payload TEXT NOT NULL
);
