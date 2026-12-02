CREATE TABLE discovery_history (
  venue TEXT NOT NULL,
  block INTEGER NOT NULL,
  block_hash TEXT NOT NULL,
  observed_at INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (venue, block_hash)
);
CREATE INDEX discovery_history_window ON discovery_history (venue, observed_at);
