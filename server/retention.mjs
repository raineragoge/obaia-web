export const versionLimit = 7;
export const currentPhotoLimit = 20 * 1024 * 1024;
export const storedPhotoLimit = 200 * 1024 * 1024;
export const graceSeconds = 7 * 24 * 60 * 60;

export async function sweepPhotos(db, now = Math.floor(Date.now() / 1000)) {
 const [, , removed] = await db.batch([
  db.prepare('DELETE FROM editor_media_idle WHERE id IN (SELECT id FROM editor_used_media)'),
  db.prepare(`INSERT OR IGNORE INTO editor_media_idle(id,since)
   SELECT id,? FROM editor_media WHERE id NOT IN (SELECT id FROM editor_used_media)`).bind(now),
  db.prepare(`DELETE FROM editor_media WHERE id IN (
   SELECT id FROM editor_media_idle WHERE since<=? AND id NOT IN (SELECT id FROM editor_used_media)
  )`).bind(now-graceSeconds),
  db.prepare('DELETE FROM editor_media_idle WHERE id NOT IN (SELECT id FROM editor_media)')
 ]);
 return removed.meta.changes;
}
