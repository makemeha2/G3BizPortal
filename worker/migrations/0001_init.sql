-- Times are UTC text as written by Date.toISOString() ('2027-01-01T00:00:00.000Z'):
-- fixed width, so comparing the text compares the times.
-- `sources` is a JSON array of { title, url? }.
CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  asked_at TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT,
  sources TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('answered', 'not_found', 'blocked', 'error')),
  reused INTEGER NOT NULL CHECK (reused IN (0, 1))
);
CREATE INDEX history_asked_at ON history (asked_at);

-- Answers that can be given again: `visitor` ones age out, `example` ones do not.
CREATE TABLE answers (
  key TEXT NOT NULL,
  version TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  sources TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('visitor', 'example')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (key, version)
);
CREATE INDEX answers_created_at ON answers (created_at);

CREATE TABLE meta (
  name TEXT NOT NULL PRIMARY KEY,
  value TEXT NOT NULL
);
