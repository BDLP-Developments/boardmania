CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE plays (
  position INTEGER PRIMARY KEY AUTOINCREMENT, -- The order games were logged in.
  group_id TEXT NOT NULL REFERENCES groups (id),
  id TEXT NOT NULL,
  details TEXT NOT NULL, -- JSON: the game, date, players and result.
  UNIQUE (group_id, id)
);
