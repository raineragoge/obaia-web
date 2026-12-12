CREATE TABLE IF NOT EXISTS editor_state (
 id INTEGER PRIMARY KEY CHECK(id=1),
 draft TEXT NOT NULL, live TEXT NOT NULL, previous TEXT,
 revision INTEGER NOT NULL, operation TEXT NOT NULL DEFAULT '', event TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS editor_history (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
 kind TEXT NOT NULL, created TEXT NOT NULL, data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS editor_copies (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT NOT NULL,
 created TEXT NOT NULL, data TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS editor_copy_labels ON editor_copies(label);
CREATE TABLE IF NOT EXISTS editor_media (
 id TEXT PRIMARY KEY, width INTEGER NOT NULL, height INTEGER NOT NULL, base64 TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_attempts (
 key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS editor_snapshot AFTER UPDATE ON editor_state WHEN new.event <> ''
BEGIN
 INSERT INTO editor_history(id,kind,created,data)
 VALUES(new.operation, new.event, strftime('%Y-%m-%dT%H:%M:%fZ','now'),
 CASE WHEN new.event IN ('Publicación anterior','Antes de deshacer publicación') THEN old.live ELSE old.draft END);
 DELETE FROM editor_history WHERE seq NOT IN (SELECT seq FROM editor_history ORDER BY created DESC,seq DESC LIMIT 50);
END;
