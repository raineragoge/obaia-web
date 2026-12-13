CREATE TABLE IF NOT EXISTS editor_preferences (
 id INTEGER PRIMARY KEY CHECK(id=1),
 default_copy TEXT
);
INSERT OR IGNORE INTO editor_preferences(id) VALUES(1);
UPDATE editor_preferences SET default_copy=(SELECT id FROM editor_copies ORDER BY created DESC,id LIMIT 1)
 WHERE id=1 AND default_copy IS NULL;

CREATE TABLE IF NOT EXISTS editor_media_idle (
 id TEXT PRIMARY KEY REFERENCES editor_media(id) ON DELETE CASCADE,
 since INTEGER NOT NULL
);

CREATE VIEW IF NOT EXISTS editor_used_media AS
WITH snapshots(data) AS (
 SELECT draft FROM editor_state UNION ALL SELECT live FROM editor_state
 UNION ALL SELECT previous FROM editor_state WHERE previous IS NOT NULL
 UNION ALL SELECT data FROM editor_history UNION ALL SELECT data FROM editor_copies
), menus(data) AS (
 SELECT data FROM snapshots UNION ALL
 SELECT json_extract(data,'$.carta') FROM snapshots WHERE json_type(data,'$.carta')='object'
)
SELECT DISTINCT json_extract(item.value,'$.image') AS id
FROM menus, json_each(menus.data) AS field, json_each(field.value) AS item
WHERE field.key IN ('categories','subcategories','products','extras','highlights','seasonal','gallery')
 AND json_extract(item.value,'$.image') LIKE 'upload-%';
